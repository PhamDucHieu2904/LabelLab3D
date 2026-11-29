const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { writeGlb, hash } = require('./lib/bottle-compression.cjs');
const { compressDraco } = require('./lib/draco-bottle-compression.cjs');

const ROOT = path.resolve(__dirname, '..');
const DEFAULT_SOURCE = 'C:/Users/duchi/Downloads/cup-obj/cup1.obj';
const OUT_GLB = path.join(ROOT, 'public/models/cups/paper-cup-2.glb');
const OUT_MANIFEST = path.join(ROOT, 'public/models/cups/paper-cup-2.manifest.json');
const DIELINE_DIR = path.join(ROOT, 'public/assets/dielines');

/**
 * Paper Cup Style 2 (ergonomic sloped sip lid with recessed triangular top).
 * Same 10 standard commercial capacities (4 oz -> 22 oz), authored at 12 oz base
 * and morphed smoothly at runtime. Lid skirt drops ~6.2 mm below the cup rim.
 */
const BASE_SPEC = {
  topDiameterMm: 90,
  bottomDiameterMm: 60,
  heightMm: 112,
  labelBottomMm: 2.0,
  labelTopMm: 109.0,
  lidSkirtDropMm: 6.2,
};

const PAPER_CUP_2_SPECS = [
  { id: 'cup-paper-2-4oz',  oz: 4,  volumeMl: 120, topDiameterMm: 62, bottomDiameterMm: 45, heightMm: 61 },
  { id: 'cup-paper-2-6oz',  oz: 6,  volumeMl: 180, topDiameterMm: 72, bottomDiameterMm: 52, heightMm: 78 },
  { id: 'cup-paper-2-8oz',  oz: 8,  volumeMl: 240, topDiameterMm: 80, bottomDiameterMm: 56, heightMm: 93 },
  { id: 'cup-paper-2-9oz',  oz: 9,  volumeMl: 270, topDiameterMm: 78, bottomDiameterMm: 54, heightMm: 95 },
  { id: 'cup-paper-2-10oz', oz: 10, volumeMl: 300, topDiameterMm: 84, bottomDiameterMm: 56, heightMm: 100 },
  { id: 'cup-paper-2-12oz', oz: 12, volumeMl: 360, topDiameterMm: 90, bottomDiameterMm: 60, heightMm: 112 },
  { id: 'cup-paper-2-14oz', oz: 14, volumeMl: 420, topDiameterMm: 90, bottomDiameterMm: 60, heightMm: 120 },
  { id: 'cup-paper-2-16oz', oz: 16, volumeMl: 480, topDiameterMm: 90, bottomDiameterMm: 60, heightMm: 135 },
  { id: 'cup-paper-2-20oz', oz: 20, volumeMl: 600, topDiameterMm: 90, bottomDiameterMm: 59, heightMm: 158 },
  { id: 'cup-paper-2-22oz', oz: 22, volumeMl: 650, topDiameterMm: 90, bottomDiameterMm: 62, heightMm: 165 },
];

function computeCupLabelMetrics(spec) {
  const sXZ = spec.topDiameterMm / BASE_SPEC.topDiameterMm;
  const sY = 0.72 + 0.28 * sXZ;
  const labelBottomMm = spec.heightMm <= 95 ? 1.5 : 2.0;
  const labelTopMm = Number((spec.heightMm - 3.0 * sY).toFixed(2));
  const lidEdgeMm = Number((spec.heightMm - BASE_SPEC.lidSkirtDropMm * sY).toFixed(2));
  const rBottom = spec.bottomDiameterMm / 2;
  const rTop = spec.topDiameterMm / 2;
  const rAtY = (y) => rBottom + (rTop - rBottom) * (y / spec.heightMm);
  const rLabelBot = rAtY(labelBottomMm);
  const rLabelTop = rAtY(labelTopMm);
  const hLabel = labelTopMm - labelBottomMm;
  const dr = rLabelTop - rLabelBot;
  const slant = Math.hypot(hLabel, dr);
  const rOut = (rLabelTop * slant) / dr;
  const rIn = (rLabelBot * slant) / dr;
  const theta = (2 * Math.PI * dr) / slant;
  const half = theta / 2;
  const frameWidthMm = Number((Math.ceil(2 * rOut * Math.sin(half) * 10) / 10).toFixed(1));
  const rawHeightMm = rOut - rIn * Math.cos(half);
  const frameHeightMm = Number((Math.ceil(rawHeightMm * 10) / 10).toFixed(1));
  const topPadMm = (frameHeightMm - rawHeightMm) / 2;
  const lidSafeFrac = Math.max(0, Math.min(1, (labelTopMm - lidEdgeMm) / hLabel));
  const rLidSafe = rOut - lidSafeFrac * slant;
  return {
    sXZ, sY, labelBottomMm, labelTopMm, lidEdgeMm,
    rBottom, rTop, rLabelBot, rLabelTop, hLabel,
    slant, rOut, rIn, rLidSafe, theta, half, topPadMm,
    sweepDeg: Number(((theta * 180) / Math.PI).toFixed(1)),
    frameWidthMm, frameHeightMm,
  };
}

const SLEEVE_BOTTOM_FRAC = 0.166;
const SLEEVE_TOP_FRAC = 0.707;
const SLEEVE_INNER_GAP_MM = 0.22;
const SLEEVE_OUTER_OFFSET_MM = 1.45;
const SLEEVE_BEVEL_MM = 0.35;

function computeCupSleeveMetrics(spec) {
  const rBottom = spec.bottomDiameterMm / 2;
  const rTop = spec.topDiameterMm / 2;
  const rAtY = (y) => rBottom + (rTop - rBottom) * (y / spec.heightMm);
  const sleeveBottomMm = Number((spec.heightMm * SLEEVE_BOTTOM_FRAC).toFixed(2));
  const sleeveTopMm = Number((spec.heightMm * SLEEVE_TOP_FRAC).toFixed(2));
  const yBotPrint = Number((sleeveBottomMm + SLEEVE_BEVEL_MM).toFixed(2));
  const yTopPrint = Number((sleeveTopMm - SLEEVE_BEVEL_MM).toFixed(2));
  const rPrintBot = rAtY(yBotPrint) + SLEEVE_OUTER_OFFSET_MM;
  const rPrintTop = rAtY(yTopPrint) + SLEEVE_OUTER_OFFSET_MM;
  const hPrint = yTopPrint - yBotPrint;
  const dr = rPrintTop - rPrintBot;
  const slant = Math.hypot(hPrint, dr);
  const rOut = (rPrintTop * slant) / dr;
  const rIn = (rPrintBot * slant) / dr;
  const theta = (2 * Math.PI * dr) / slant;
  const half = theta / 2;
  const frameWidthMm = Number((Math.ceil(2 * rOut * Math.sin(half) * 10) / 10).toFixed(1));
  const rawHeightMm = rOut - rIn * Math.cos(half);
  const frameHeightMm = Number((Math.ceil(rawHeightMm * 10) / 10).toFixed(1));
  const topPadMm = (frameHeightMm - rawHeightMm) / 2;
  return {
    rBottom, rTop, sleeveBottomMm, sleeveTopMm, yBotPrint, yTopPrint,
    rPrintBot, rPrintTop, hPrint, slant, rOut, rIn, theta, half, topPadMm,
    sweepDeg: Number(((theta * 180) / Math.PI).toFixed(1)),
    frameWidthMm, frameHeightMm,
  };
}

function buildCupSleeveDielineSvg(spec) {
  const m = computeCupSleeveMetrics(spec);
  const W = m.frameWidthMm;
  const H = m.frameHeightMm;
  const cx = W / 2;
  const cy = m.rOut + m.topPadMm;
  const pt = (r, angle) => [
    (cx + r * Math.sin(angle)).toFixed(2),
    (cy - r * Math.cos(angle)).toFixed(2),
  ];
  const [tlx, tly] = pt(m.rOut, -m.half);
  const [trx, try_] = pt(m.rOut, m.half);
  const [brx, bry] = pt(m.rIn, m.half);
  const [blx, bly] = pt(m.rIn, -m.half);
  const rOutStr = m.rOut.toFixed(2);
  const rInStr = m.rIn.toFixed(2);
  const cutPath = [
    `M${tlx},${tly}`,
    `A${rOutStr},${rOutStr} 0 0,1 ${trx},${try_}`,
    `L${brx},${bry}`,
    `A${rInStr},${rInStr} 0 0,0 ${blx},${bly}`,
    'Z',
  ].join(' ');
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" preserveAspectRatio="none" viewBox="0 0 ${W} ${H}">`,
    '<defs><style>',
    '.cut{fill:none;stroke:#ff0080;stroke-miterlimit:10;stroke-width:0.65px;}',
    '</style></defs>',
    `<path class="cut" d="${cutPath}"/>`,
    '</svg>',
  ].join('');
}

function buildCupSleevePrimitive(spec) {
  const m = computeCupSleeveMetrics(spec);
  const RADIAL = 96;
  const ROWS = 12;
  const vertCount = (RADIAL + 1) * (ROWS + 1);
  const pos = new Float32Array(vertCount * 3);
  const norm = new Float32Array(vertCount * 3);
  const uv = new Float32Array(vertCount * 2);
  const cosBeta = m.hPrint / m.slant;
  const sinBeta = -(m.rPrintTop - m.rPrintBot) / m.slant;
  let vi = 0;
  for (let row = 0; row <= ROWS; row++) {
    const t = row / ROWS;
    const yMm = m.yBotPrint + t * m.hPrint;
    const rMm = m.rPrintBot + t * (m.rPrintTop - m.rPrintBot);
    const rCone = m.rIn + t * m.slant;
    const y = yMm / 1000;
    const r = rMm / 1000;
    for (let col = 0; col <= RADIAL; col++) {
      const phi = -Math.PI + (col / RADIAL) * 2 * Math.PI;
      const sinP = Math.sin(phi);
      const cosP = Math.cos(phi);
      pos[vi * 3] = r * sinP;
      pos[vi * 3 + 1] = y;
      pos[vi * 3 + 2] = r * cosP;
      norm[vi * 3] = cosBeta * sinP;
      norm[vi * 3 + 1] = sinBeta;
      norm[vi * 3 + 2] = cosBeta * cosP;
      const psi = (phi / (2 * Math.PI)) * m.theta;
      const xSvg = m.frameWidthMm / 2 + rCone * Math.sin(psi);
      const ySvg = m.rOut + m.topPadMm - rCone * Math.cos(psi);
      uv[vi * 2] = xSvg / m.frameWidthMm;
      uv[vi * 2 + 1] = ySvg / m.frameHeightMm;
      vi++;
    }
  }
  const indices = [];
  const stride = RADIAL + 1;
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < RADIAL; col++) {
      const a = row * stride + col;
      const b = a + 1;
      const c = (row + 1) * stride + col;
      const d = c + 1;
      indices.push(a, b, d, a, d, c);
    }
  }
  return { name: 'CupSleeve', pos, norm, uv, indices: new Uint32Array(indices) };
}

function buildCupSleeveEdgePrimitive(spec) {
  const m = computeCupSleeveMetrics(spec);
  const RADIAL = 96;
  const rAtY = (y) => m.rBottom + (m.rTop - m.rBottom) * (y / spec.heightMm);
  const rMidTop = rAtY(m.sleeveTopMm) + (SLEEVE_INNER_GAP_MM + SLEEVE_OUTER_OFFSET_MM) * 0.5;
  const rMidBot = rAtY(m.sleeveBottomMm) + (SLEEVE_INNER_GAP_MM + SLEEVE_OUTER_OFFSET_MM) * 0.5;
  const halfThick = (SLEEVE_OUTER_OFFSET_MM - SLEEVE_INNER_GAP_MM) * 0.5;

  // Closed bevel + inner wall strip walking outer-top -> over top -> down inner wall -> under bottom -> outer-bottom
  const profile = [
    [rAtY(m.yTopPrint) + SLEEVE_OUTER_OFFSET_MM, m.yTopPrint],
    [rMidTop + halfThick * 0.82, m.sleeveTopMm - SLEEVE_BEVEL_MM * 0.28],
    [rMidTop, m.sleeveTopMm],
    [rMidTop - halfThick * 0.82, m.sleeveTopMm - SLEEVE_BEVEL_MM * 0.28],
    [rAtY(m.yTopPrint) + SLEEVE_INNER_GAP_MM, m.yTopPrint],
    [rAtY((m.yTopPrint + m.yBotPrint) * 0.5) + SLEEVE_INNER_GAP_MM, (m.yTopPrint + m.yBotPrint) * 0.5],
    [rAtY(m.yBotPrint) + SLEEVE_INNER_GAP_MM, m.yBotPrint],
    [rMidBot - halfThick * 0.82, m.sleeveBottomMm + SLEEVE_BEVEL_MM * 0.28],
    [rMidBot, m.sleeveBottomMm],
    [rMidBot + halfThick * 0.82, m.sleeveBottomMm + SLEEVE_BEVEL_MM * 0.28],
    [rAtY(m.yBotPrint) + SLEEVE_OUTER_OFFSET_MM, m.yBotPrint],
  ];

  const posList = [], normList = [], uvList = [], idxList = [];
  const P = profile.length;
  const profNormals = [];
  for (let i = 0; i < P; i++) {
    let nr = 0, ny = 0;
    if (i > 0) {
      const dr = profile[i][0] - profile[i - 1][0];
      const dy = profile[i][1] - profile[i - 1][1];
      const l = Math.hypot(dr, dy) || 1;
      nr += dy / l;
      ny += -dr / l;
    }
    if (i < P - 1) {
      const dr = profile[i + 1][0] - profile[i][0];
      const dy = profile[i + 1][1] - profile[i][1];
      const l = Math.hypot(dr, dy) || 1;
      nr += dy / l;
      ny += -dr / l;
    }
    const nl = Math.hypot(nr, ny) || 1;
    profNormals.push([nr / nl, ny / nl]);
  }
  for (let i = 0; i < P; i++) {
    const r = profile[i][0] / 1000;
    const y = profile[i][1] / 1000;
    const [nr, ny] = profNormals[i];
    for (let col = 0; col <= RADIAL; col++) {
      const phi = -Math.PI + (col / RADIAL) * 2 * Math.PI;
      const sinP = Math.sin(phi), cosP = Math.cos(phi);
      posList.push(r * sinP, y, r * cosP);
      normList.push(nr * sinP, ny, nr * cosP);
      uvList.push(col / RADIAL, i / (P - 1));
    }
  }
  const stride = RADIAL + 1;
  for (let i = 0; i < P - 1; i++) {
    for (let col = 0; col < RADIAL; col++) {
      const a = i * stride + col;
      const b = a + 1;
      const c = (i + 1) * stride + col;
      const d = c + 1;
      idxList.push(a, b, d, a, d, c);
    }
  }
  return {
    name: 'CupSleeveEdge',
    pos: new Float32Array(posList),
    norm: new Float32Array(normList),
    uv: new Float32Array(uvList),
    indices: new Uint32Array(idxList),
  };
}

function buildCupDielineSvg(spec) {
  const m = computeCupLabelMetrics(spec);
  const W = m.frameWidthMm;
  const H = m.frameHeightMm;
  const cx = W / 2;
  const cy = m.rOut + m.topPadMm;

  const pt = (r, angle) => [
    (cx + r * Math.sin(angle)).toFixed(2),
    (cy - r * Math.cos(angle)).toFixed(2),
  ];

  const [tlx, tly] = pt(m.rOut, -m.half);
  const [trx, try_] = pt(m.rOut, m.half);
  const [brx, bry] = pt(m.rIn, m.half);
  const [blx, bly] = pt(m.rIn, -m.half);
  const [slx, sly] = pt(m.rLidSafe, -m.half);
  const [srx, sry] = pt(m.rLidSafe, m.half);

  const rOutStr = m.rOut.toFixed(2);
  const rInStr = m.rIn.toFixed(2);
  const rSafeStr = m.rLidSafe.toFixed(2);

  const cutPath = [
    `M${tlx},${tly}`,
    `A${rOutStr},${rOutStr} 0 0,1 ${trx},${try_}`,
    `L${brx},${bry}`,
    `A${rInStr},${rInStr} 0 0,0 ${blx},${bly}`,
    'Z',
  ].join(' ');
  const lidGuidePath = `M${slx},${sly} A${rSafeStr},${rSafeStr} 0 0,1 ${srx},${sry}`;

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" preserveAspectRatio="none" viewBox="0 0 ${W} ${H}">`,
    '<defs><style>',
    '.cut{fill:none;stroke:#ff0080;stroke-miterlimit:10;stroke-width:0.65px;}',
    '.lid{fill:none;stroke:#ff0080;stroke-opacity:0.4;stroke-dasharray:3 2.5;stroke-width:0.45px;}',
    '</style></defs>',
    `<path class="cut" d="${cutPath}"/>`,
    `<path class="lid" d="${lidGuidePath}"/>`,
    '</svg>',
  ].join('');
}

function buildCupLabelPrimitive(spec) {
  const m = computeCupLabelMetrics(spec);
  const RADIAL = 96;
  const ROWS = 20;
  const vertCount = (RADIAL + 1) * (ROWS + 1);
  const pos = new Float32Array(vertCount * 3);
  const norm = new Float32Array(vertCount * 3);
  const uv = new Float32Array(vertCount * 2);

  const cosBeta = m.hLabel / m.slant;
  const sinBeta = -(m.rLabelTop - m.rLabelBot) / m.slant;

  let vi = 0;
  for (let row = 0; row <= ROWS; row++) {
    const t = row / ROWS;
    const yMm = m.labelBottomMm + t * m.hLabel;
    const rMm = m.rLabelBot + t * (m.rLabelTop - m.rLabelBot);
    const rCone = m.rIn + t * m.slant;
    const y = yMm / 1000;
    const r = rMm / 1000;

    for (let col = 0; col <= RADIAL; col++) {
      const phi = -Math.PI + (col / RADIAL) * 2 * Math.PI;
      const sinP = Math.sin(phi);
      const cosP = Math.cos(phi);

      pos[vi * 3] = r * sinP;
      pos[vi * 3 + 1] = y;
      pos[vi * 3 + 2] = r * cosP;

      norm[vi * 3] = cosBeta * sinP;
      norm[vi * 3 + 1] = sinBeta;
      norm[vi * 3 + 2] = cosBeta * cosP;

      const psi = (phi / (2 * Math.PI)) * m.theta;
      const xSvg = m.frameWidthMm / 2 + rCone * Math.sin(psi);
      const ySvg = m.rOut + m.topPadMm - rCone * Math.cos(psi);
      uv[vi * 2] = xSvg / m.frameWidthMm;
      uv[vi * 2 + 1] = ySvg / m.frameHeightMm;
      vi++;
    }
  }

  const indices = [];
  const stride = RADIAL + 1;
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < RADIAL; col++) {
      const a = row * stride + col;
      const b = a + 1;
      const c = (row + 1) * stride + col;
      const d = c + 1;
      indices.push(a, b, d, a, d, c);
    }
  }

  return { name: 'CupLabel', pos, norm, uv, indices: new Uint32Array(indices) };
}

function buildCupBodyPrimitive(spec) {
  const m = computeCupLabelMetrics(spec);
  const RADIAL = 96;
  const rAtY = (y) => m.rBottom + (m.rTop - m.rBottom) * (y / spec.heightMm);
  const wallThick = 1.15;

  const strip1 = [
    [0.001, 7.2],
    [m.rBottom - 3.5, 7.2],
    [m.rBottom - 1.5, 7.0],
    [m.rBottom - 1.2, 5.5],
    [m.rBottom - 1.15, 0.8],
    [m.rBottom - 0.85, 0.15],
    [m.rBottom - 0.35, 0.0],
    [m.rBottom + 0.1, 0.25],
    [rAtY(m.labelBottomMm) - 0.02, m.labelBottomMm],
  ];

  // Tucked cleanly inside Cup 2 lid's inner rim cavity (max outer r = rTop - 0.5mm, top y = heightMm - 0.8mm)
  const strip2 = [];
  const rimR = 1.05;
  const rimCenterR = m.rTop - 1.6;
  const rimCenterY = spec.heightMm - rimR - 0.9;
  strip2.push([rAtY(m.labelTopMm) - 0.02, m.labelTopMm]);
  const RIM_STEPS = 12;
  for (let i = 0; i <= RIM_STEPS; i++) {
    const a = -0.35 * Math.PI + (i / RIM_STEPS) * (1.35 * Math.PI);
    strip2.push([rimCenterR + Math.cos(a) * rimR, rimCenterY + Math.sin(a) * rimR]);
  }
  strip2.push([m.rTop - wallThick - 0.5, spec.heightMm - 6.0]);
  strip2.push([rAtY(spec.heightMm * 0.5) - wallThick, spec.heightMm * 0.5]);
  strip2.push([m.rBottom - wallThick, 10.5]);
  strip2.push([m.rBottom - wallThick - 1.0, 9.0]);
  strip2.push([0.001, 9.0]);

  const posList = [], normList = [], uvList = [], idxList = [];

  function addRevolutionStrip(profile) {
    const baseV = posList.length / 3;
    const P = profile.length;
    const profNormals = [];
    for (let i = 0; i < P; i++) {
      let nr = 0, ny = 0;
      if (i > 0) {
        const dr = profile[i][0] - profile[i - 1][0];
        const dy = profile[i][1] - profile[i - 1][1];
        const l = Math.hypot(dr, dy) || 1;
        nr += dy / l;
        ny += -dr / l;
      }
      if (i < P - 1) {
        const dr = profile[i + 1][0] - profile[i][0];
        const dy = profile[i + 1][1] - profile[i][1];
        const l = Math.hypot(dr, dy) || 1;
        nr += dy / l;
        ny += -dr / l;
      }
      const nl = Math.hypot(nr, ny) || 1;
      profNormals.push([nr / nl, ny / nl]);
    }
    for (let i = 0; i < P; i++) {
      const r = profile[i][0] / 1000;
      const y = profile[i][1] / 1000;
      const [nr, ny] = profNormals[i];
      for (let col = 0; col <= RADIAL; col++) {
        const phi = -Math.PI + (col / RADIAL) * 2 * Math.PI;
        const sinP = Math.sin(phi), cosP = Math.cos(phi);
        posList.push(r * sinP, y, r * cosP);
        normList.push(nr * sinP, ny, nr * cosP);
        uvList.push(col / RADIAL, i / (P - 1));
      }
    }
    const stride = RADIAL + 1;
    for (let i = 0; i < P - 1; i++) {
      for (let col = 0; col < RADIAL; col++) {
        const a = baseV + i * stride + col;
        const b = a + 1;
        const c = baseV + (i + 1) * stride + col;
        const d = c + 1;
        idxList.push(a, b, d, a, d, c);
      }
    }
  }

  addRevolutionStrip(strip1);
  addRevolutionStrip(strip2);
  return {
    name: 'CupBody',
    pos: new Float32Array(posList),
    norm: new Float32Array(normList),
    uv: new Float32Array(uvList),
    indices: new Uint32Array(idxList),
  };
}

/**
 * Extract the sculpted ergonomic lid component from cup1.obj,
 * center X/Z, rotate -21.28° around Y so the sip hole faces +Z front,
 * scale cleanly to fit the Ø90mm 12 oz base rim, and seat flush at y = 112mm.
 */
function buildCup2LidFromObj(objPath) {
  const txt = fs.readFileSync(objPath, 'utf8');
  const verts = [], uvs = [], norms = [], faces = [];
  for (const raw of txt.split(/\r?\n/)) {
    const l = raw.trim();
    if (l.startsWith('v ')) verts.push(l.split(/\s+/).slice(1).map(Number));
    else if (l.startsWith('vt ')) uvs.push(l.split(/\s+/).slice(1).map(Number));
    else if (l.startsWith('vn ')) norms.push(l.split(/\s+/).slice(1).map(Number));
    else if (l.startsWith('f ')) {
      faces.push(l.split(/\s+/).slice(1).map((tok) => {
        const p = tok.split('/');
        return [
          parseInt(p[0], 10) - 1,
          p[1] ? parseInt(p[1], 10) - 1 : -1,
          p[2] ? parseInt(p[2], 10) - 1 : -1,
        ];
      }));
    }
  }

  // Isolate connected component corresponding to the lid (yMin > 0.10m, yMax > 0.12m)
  const parent = Int32Array.from({ length: verts.length }, (_, i) => i);
  const find = (x) => { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; };
  const union = (a, b) => { const ra = find(a), rb = find(b); if (ra !== rb) parent[ra] = rb; };
  for (const f of faces) for (let i = 1; i < f.length; i++) union(f[0][0], f[i][0]);

  const compFaces = new Map();
  for (const f of faces) {
    const r = find(f[0][0]);
    if (!compFaces.has(r)) compFaces.set(r, []);
    compFaces.get(r).push(f);
  }
  let lidFaces = null;
  for (const list of compFaces.values()) {
    let yMin = Infinity, yMax = -Infinity;
    for (const f of list) for (const [vi] of f) { const y = verts[vi][1]; if (y < yMin) yMin = y; if (y > yMax) yMax = y; }
    if (yMin > 0.10 && yMax > 0.12) { lidFaces = list; break; }
  }
  assert.ok(lidFaces && lidFaces.length > 1000, 'Could not isolate lid component in cup1.obj');

  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const f of lidFaces) {
    for (const [vi] of f) {
      const [x, , z] = verts[vi];
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
    }
  }
  const cx0 = (minX + maxX) / 2;
  const cz0 = (minZ + maxZ) / 2;
  const rawDiaMm = (maxX - minX) * 1000;

  // Align sip hole from +21.28° to 0° (+Z front)
  const rotRad = (-21.28 * Math.PI) / 180;
  const ca = Math.cos(rotRad), sa = Math.sin(rotRad);
  const scaleXZ = 94.6 / rawDiaMm;
  const scaleY = 1.06;
  const ORIG_RIM_Y = 0.11266;
  const TARGET_RIM_Y = BASE_SPEC.heightMm / 1000;
  const invSXZ = 1 / scaleXZ;
  const invSY = 1 / scaleY;

  const keyMap = new Map();
  const posList = [], normList = [], uvList = [], idxList = [];

  function getVert(vi, ti, ni) {
    const key = `${vi}/${ti}/${ni}`;
    let idx = keyMap.get(key);
    if (idx !== undefined) return idx;
    idx = keyMap.size;
    keyMap.set(key, idx);

    const p = verts[vi];
    const dx = p[0] - cx0;
    const dz = p[2] - cz0;
    const rx = (dx * ca + dz * sa) * scaleXZ;
    const rz = (-dx * sa + dz * ca) * scaleXZ;
    const ry = TARGET_RIM_Y + (p[1] - ORIG_RIM_Y) * scaleY;
    posList.push(rx, ry, rz);

    if (ni >= 0 && norms[ni]) {
      const n = norms[ni];
      const nrx = (n[0] * ca + n[2] * sa) * invSXZ;
      const nrz = (-n[0] * sa + n[2] * ca) * invSXZ;
      const nry = n[1] * invSY;
      const nl = Math.hypot(nrx, nry, nrz) || 1;
      normList.push(nrx / nl, nry / nl, nrz / nl);
    } else {
      normList.push(0, 1, 0);
    }
    if (ti >= 0 && uvs[ti]) uvList.push(uvs[ti][0], 1 - uvs[ti][1]);
    else uvList.push(0, 0);
    return idx;
  }

  for (const face of lidFaces) {
    const v0 = getVert(...face[0]);
    for (let i = 1; i < face.length - 1; i++) {
      idxList.push(v0, getVert(...face[i]), getVert(...face[i + 1]));
    }
  }

  // Seal the underside snap-fit cavity between the cup wall and the lid's outer overhang lip
  // so looking straight up from underneath the cup never shows any gap or background bleed.
  const SEAL_RADIAL = 96;
  const sealProfile = [
    [43.2 / 1000, 107.6 / 1000, 0, -1],
    [46.25 / 1000, 107.6 / 1000, 0, -1],
    [46.30 / 1000, 106.7 / 1000, -1, 0],
  ];
  const sealBase = posList.length / 3;
  for (let p = 0; p < sealProfile.length; p++) {
    const [r, y, nr, ny] = sealProfile[p];
    for (let col = 0; col <= SEAL_RADIAL; col++) {
      const phi = -Math.PI + (col / SEAL_RADIAL) * 2 * Math.PI;
      const sinP = Math.sin(phi), cosP = Math.cos(phi);
      posList.push(r * sinP, y, r * cosP);
      normList.push(nr * sinP, ny, nr * cosP);
      uvList.push(col / SEAL_RADIAL, p / (sealProfile.length - 1));
    }
  }
  const sealStride = SEAL_RADIAL + 1;
  for (let p = 0; p < sealProfile.length - 1; p++) {
    for (let col = 0; col < SEAL_RADIAL; col++) {
      const a = sealBase + p * sealStride + col;
      const b = a + 1;
      const c = sealBase + (p + 1) * sealStride + col;
      const d = c + 1;
      // Walking +r then -y gives downward (-Y) then inward (-R) normals with CCW winding
      idxList.push(a, b, d, a, d, c);
    }
  }

  return {
    name: 'CupLid',
    pos: new Float32Array(posList),
    norm: new Float32Array(normList),
    uv: new Float32Array(uvList),
    indices: new Uint32Array(idxList),
  };
}

function assembleUncompressedGlb(parts) {
  const chunks = [], bufferViews = [], accessors = [], meshes = [], nodes = [], materials = [];
  let offset = 0;

  function appendBuffer(typedArray, target) {
    const raw = Buffer.from(typedArray.buffer, typedArray.byteOffset, typedArray.byteLength);
    const padLen = Math.ceil(raw.length / 4) * 4;
    const padded = padLen === raw.length ? raw : Buffer.concat([raw, Buffer.alloc(padLen - raw.length)]);
    const viewIndex = bufferViews.length;
    bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: raw.length, ...(target ? { target } : {}) });
    chunks.push(padded);
    offset += padded.length;
    return viewIndex;
  }

  function boundsVec3(arr) {
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < arr.length; i += 3) {
      for (let c = 0; c < 3; c++) {
        if (arr[i + c] < min[c]) min[c] = arr[i + c];
        if (arr[i + c] > max[c]) max[c] = arr[i + c];
      }
    }
    return { min, max };
  }

  const materialDefs = {
    CupLabel: { name: 'CupLabel', pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 0.58 } },
    CupBody: { name: 'CupBody', pbrMetallicRoughness: { baseColorFactor: [0.97, 0.96, 0.94, 1], metallicFactor: 0, roughnessFactor: 0.72 } },
    CupLid: { name: 'CupLid', doubleSided: true, pbrMetallicRoughness: { baseColorFactor: [0.14, 0.145, 0.155, 1], metallicFactor: 0, roughnessFactor: 0.34 } },
    CupSleeve: { name: 'CupSleeve', pbrMetallicRoughness: { baseColorFactor: [0.784, 0.624, 0.447, 1], metallicFactor: 0, roughnessFactor: 0.80 } },
    CupSleeveEdge: { name: 'CupSleeveEdge', pbrMetallicRoughness: { baseColorFactor: [0.784, 0.624, 0.447, 1], metallicFactor: 0, roughnessFactor: 0.84 } },
  };

  for (const part of parts) {
    const matIdx = materials.length;
    materials.push(materialDefs[part.name]);
    const posView = appendBuffer(part.pos, 34962);
    const normView = appendBuffer(part.norm, 34962);
    const uvView = appendBuffer(part.uv, 34962);
    const idxView = appendBuffer(part.indices, 34963);
    const { min, max } = boundsVec3(part.pos);
    const posAcc = accessors.length;
    accessors.push({ bufferView: posView, componentType: 5126, count: part.pos.length / 3, type: 'VEC3', min, max });
    const normAcc = accessors.length;
    accessors.push({ bufferView: normView, componentType: 5126, count: part.norm.length / 3, type: 'VEC3' });
    const uvAcc = accessors.length;
    accessors.push({ bufferView: uvView, componentType: 5126, count: part.uv.length / 2, type: 'VEC2' });
    const idxAcc = accessors.length;
    accessors.push({ bufferView: idxView, componentType: 5125, count: part.indices.length, type: 'SCALAR' });
    const meshIdx = meshes.length;
    meshes.push({
      name: part.name,
      primitives: [{ attributes: { POSITION: posAcc, NORMAL: normAcc, TEXCOORD_0: uvAcc }, indices: idxAcc, material: matIdx }],
    });
    nodes.push({ name: part.name, mesh: meshIdx });
  }

  return writeGlb({
    asset: { version: '2.0', generator: 'HyperMockup Paper Cup 2 Importer' },
    scene: 0,
    scenes: [{ name: 'PaperCup2', nodes: nodes.map((_, i) => i) }],
    nodes, meshes, materials, accessors, bufferViews,
    buffers: [{ byteLength: offset }],
  }, Buffer.concat(chunks));
}

async function main() {
  const sourcePath = process.argv[2] || DEFAULT_SOURCE;
  assert.ok(fs.existsSync(sourcePath), `Missing source OBJ: ${sourcePath}`);

  console.log(`Extracting ergonomic lid from ${sourcePath}...`);
  const cupLabel = buildCupLabelPrimitive(BASE_SPEC);
  const cupBody = buildCupBodyPrimitive(BASE_SPEC);
  const cupLid = buildCup2LidFromObj(sourcePath);
  const cupSleeve = buildCupSleevePrimitive(BASE_SPEC);
  const cupSleeveEdge = buildCupSleeveEdgePrimitive(BASE_SPEC);

  console.log('Part triangle counts:', {
    CupLabel: cupLabel.indices.length / 3,
    CupBody: cupBody.indices.length / 3,
    CupLid: cupLid.indices.length / 3,
    CupSleeve: cupSleeve.indices.length / 3,
    CupSleeveEdge: cupSleeveEdge.indices.length / 3,
    total: (cupLabel.indices.length + cupBody.indices.length + cupLid.indices.length + cupSleeve.indices.length + cupSleeveEdge.indices.length) / 3,
  });

  const uncompressed = assembleUncompressedGlb([cupLabel, cupBody, cupLid, cupSleeve, cupSleeveEdge]);
  console.log(`Uncompressed GLB: ${(uncompressed.length / 1024).toFixed(1)} KB`);

  const packed = await compressDraco(uncompressed, {
    positionBits: 18,
    normalBits: 14,
    uvBits: 16,
    method: 'edgebreaker',
  });

  fs.mkdirSync(path.dirname(OUT_GLB), { recursive: true });
  fs.writeFileSync(OUT_GLB, packed.bytes);
  console.log(`Draco GLB written: ${OUT_GLB} (${(packed.bytes.length / 1024).toFixed(1)} KB, saved ${packed.compression.savedPercent}% vs uncompressed GLB, ${(100 * (1 - packed.bytes.length / fs.statSync(sourcePath).size)).toFixed(1)}% vs raw OBJ!)`);

  fs.mkdirSync(DIELINE_DIR, { recursive: true });
  const dielinesSummary = {};
  for (const spec of PAPER_CUP_2_SPECS) {
    const svg = buildCupDielineSvg(spec);
    fs.writeFileSync(path.join(DIELINE_DIR, `${spec.id}.svg`), svg, 'utf8');
    const sleeveSvg = buildCupSleeveDielineSvg(spec);
    fs.writeFileSync(path.join(DIELINE_DIR, `${spec.id}-sleeve.svg`), sleeveSvg, 'utf8');
    const m = computeCupLabelMetrics(spec);
    const sm = computeCupSleeveMetrics(spec);
    dielinesSummary[spec.id] = {
      oz: spec.oz,
      volumeMl: spec.volumeMl,
      topDiameterMm: spec.topDiameterMm,
      bottomDiameterMm: spec.bottomDiameterMm,
      heightMm: spec.heightMm,
      frameWidthMm: m.frameWidthMm,
      frameHeightMm: m.frameHeightMm,
      sweepDeg: m.sweepDeg,
      guideSrc: `/assets/dielines/${spec.id}.svg`,
      sleeve: {
        frameWidthMm: sm.frameWidthMm,
        frameHeightMm: sm.frameHeightMm,
        sweepDeg: sm.sweepDeg,
        guideSrc: `/assets/dielines/${spec.id}-sleeve.svg`,
      },
    };
  }
  console.log(`Generated ${PAPER_CUP_2_SPECS.length} cup label + ${PAPER_CUP_2_SPECS.length} cup sleeve SVG dielines in ${DIELINE_DIR}`);

  const manifest = {
    id: 'paper-cup-2',
    src: '/models/cups/paper-cup-2.glb',
    poster: '/models/cups/paper-cup-2-poster.webp',
    bytes: packed.bytes.length,
    sha256: hash(packed.bytes),
    baseSpec: BASE_SPEC,
    materialSlots: {
      label: ['CupLabel'],
      body: ['CupBody'],
      cap: ['CupLid'],
      sleeve: ['CupSleeve'],
      sleeveEdge: ['CupSleeveEdge'],
    },
    sizes: dielinesSummary,
    compression: packed.compression,
  };
  fs.writeFileSync(OUT_MANIFEST, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  console.log(`Manifest written: ${OUT_MANIFEST}`);
}

main().catch((err) => { console.error(err); process.exit(1); });
