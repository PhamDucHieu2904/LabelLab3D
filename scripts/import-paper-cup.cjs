const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { writeGlb, hash } = require('./lib/bottle-compression.cjs');
const { compressDraco } = require('./lib/draco-bottle-compression.cjs');

const ROOT = path.resolve(__dirname, '..');
const DEFAULT_SOURCE = 'C:/Users/duchi/Downloads/cup-obj (2)/cup.obj';
const OUT_GLB = path.join(ROOT, 'public/models/cups/paper-cup.glb');
const OUT_MANIFEST = path.join(ROOT, 'public/models/cups/paper-cup.manifest.json');
const DIELINE_DIR = path.join(ROOT, 'public/assets/dielines');

/**
 * 10 standard commercial paper coffee cup sizes (4 oz -> 22 oz).
 * Dimensions follow industry single-wall rim/bottom/height standards in mm.
 * Base GLB is authored at 12 oz (90 x 60 x 112 mm) and morphed smoothly at runtime.
 */
const BASE_SPEC = {
  topDiameterMm: 90,
  bottomDiameterMm: 60,
  heightMm: 112,
  labelBottomMm: 2.0,
  labelTopMm: 108.0,
  lidSkirtDropMm: 10.4,
};

const PAPER_CUP_SPECS = [
  { id: 'cup-paper-4oz',  oz: 4,  volumeMl: 120, topDiameterMm: 62, bottomDiameterMm: 45, heightMm: 61 },
  { id: 'cup-paper-6oz',  oz: 6,  volumeMl: 180, topDiameterMm: 72, bottomDiameterMm: 52, heightMm: 78 },
  { id: 'cup-paper-8oz',  oz: 8,  volumeMl: 240, topDiameterMm: 80, bottomDiameterMm: 56, heightMm: 93 },
  { id: 'cup-paper-9oz',  oz: 9,  volumeMl: 270, topDiameterMm: 78, bottomDiameterMm: 54, heightMm: 95 },
  { id: 'cup-paper-10oz', oz: 10, volumeMl: 300, topDiameterMm: 84, bottomDiameterMm: 56, heightMm: 100 },
  { id: 'cup-paper-12oz', oz: 12, volumeMl: 360, topDiameterMm: 90, bottomDiameterMm: 60, heightMm: 112 },
  { id: 'cup-paper-14oz', oz: 14, volumeMl: 420, topDiameterMm: 90, bottomDiameterMm: 60, heightMm: 120 },
  { id: 'cup-paper-16oz', oz: 16, volumeMl: 480, topDiameterMm: 90, bottomDiameterMm: 60, heightMm: 135 },
  { id: 'cup-paper-20oz', oz: 20, volumeMl: 600, topDiameterMm: 90, bottomDiameterMm: 59, heightMm: 158 },
  { id: 'cup-paper-22oz', oz: 22, volumeMl: 650, topDiameterMm: 90, bottomDiameterMm: 62, heightMm: 165 },
];

function computeCupLabelMetrics(spec) {
  const sXZ = spec.topDiameterMm / BASE_SPEC.topDiameterMm;
  const sY = 0.72 + 0.28 * sXZ;
  const labelBottomMm = spec.heightMm <= 95 ? 1.5 : 2.0;
  const labelTopMm = Number((spec.heightMm - 4.0 * sY).toFixed(2));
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
  const frameHeightMm = Number((Math.ceil((rOut - rIn * Math.cos(half)) * 10) / 10).toFixed(1));
  const lidSafeFrac = Math.max(0, Math.min(1, (labelTopMm - lidEdgeMm) / hLabel));
  const rLidSafe = rOut - lidSafeFrac * slant;
  return {
    sXZ, sY, labelBottomMm, labelTopMm, lidEdgeMm,
    rBottom, rTop, rLabelBot, rLabelTop, hLabel,
    slant, rOut, rIn, rLidSafe, theta, half,
    sweepDeg: Number(((theta * 180) / Math.PI).toFixed(1)),
    frameWidthMm, frameHeightMm,
  };
}

/** Generate exact 1:1 mm magenta conical fan SVG dieline guide (matching Studio ArtworkEditor convention). */
function buildCupDielineSvg(spec) {
  const m = computeCupLabelMetrics(spec);
  const W = m.frameWidthMm;
  const H = m.frameHeightMm;
  const cx = W / 2;
  const rawH = m.rOut - m.rIn * Math.cos(m.half);
  const topPad = (H - rawH) / 2;
  const cy = m.rOut + topPad; // Cone apex sits at (cx, rOut + topPad) in SVG +Y-down coordinates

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

  // Outer conical fan cut path (exact match to CupLabel UV [0..1]x[0..1])
  // Plus subtle dashed safe-line indicating where the plastic lid skirt edge sits.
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

/** Build the smooth outer conical label mesh (96x20 grid, isometric conical fan UV centered at +Z). */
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
    const t = row / ROWS; // 0 = bottom, 1 = top
    const yMm = m.labelBottomMm + t * m.hLabel;
    const rMm = m.rLabelBot + t * (m.rLabelTop - m.rLabelBot);
    const rCone = m.rIn + t * m.slant;
    const y = yMm / 1000;
    const r = rMm / 1000;

    for (let col = 0; col <= RADIAL; col++) {
      // phi = -PI at col=0 (back seam -Z), 0 at col=RADIAL/2 (front +Z), +PI at col=RADIAL (back seam -Z)
      const phi = -Math.PI + (col / RADIAL) * 2 * Math.PI;
      const sinP = Math.sin(phi);
      const cosP = Math.cos(phi);

      pos[vi * 3] = r * sinP;
      pos[vi * 3 + 1] = y;
      pos[vi * 3 + 2] = r * cosP;

      norm[vi * 3] = cosBeta * sinP;
      norm[vi * 3 + 1] = sinBeta;
      norm[vi * 3 + 2] = cosBeta * cosP;

      const psi = (phi / (2 * Math.PI)) * m.theta; // [-half .. +half]
      const xSvg = m.frameWidthMm / 2 + rCone * Math.sin(psi);
      const ySvg = m.rOut - rCone * Math.cos(psi);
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
      // CCW winding when viewed from outside (+radial):
      // As col increases, phi moves -PI -> 0 -> +PI (left -> right when facing +Z from outside),
      // so (a -> b) goes right (+tangent), (a -> c) goes up (+Y). Right × Up = Outward!
      indices.push(a, b, d, a, d, c);
    }
  }

  return {
    name: 'CupLabel',
    pos,
    norm,
    uv,
    indices: new Uint32Array(indices),
  };
}

/**
 * Build the unprinted paper cup body (bottom foot skirt, recessed base disc,
 * smooth rolled top rim, and inner paper wall) as a clean 96-segment revolution.
 */
function buildCupBodyPrimitive(spec) {
  const m = computeCupLabelMetrics(spec);
  const RADIAL = 96;
  const rAtY = (y) => m.rBottom + (m.rTop - m.rBottom) * (y / spec.heightMm);
  const wallThick = 1.15;

  // Profile polyline (rMm, yMm) traced along the surface so right-hand normal points OUTWARD!
  // Let's trace from center of underside base disc -> outer bottom foot -> up outer skirt to labelBottom
  // -> (jump over CupLabel via separate strip) -> rolled rim lip -> down inner wall -> inner floor center!
  const strip1 = []; // Bottom base & outer foot skirt (y = 0 .. labelBottomMm)
  // Underside recessed bottom disc center -> edge
  strip1.push([0.001, 7.2]);
  strip1.push([m.rBottom - 3.5, 7.2]);
  strip1.push([m.rBottom - 1.5, 7.0]);
  strip1.push([m.rBottom - 1.2, 5.5]);
  // Inner face of bottom skirt down to bottom rounded foot
  strip1.push([m.rBottom - 1.15, 0.8]);
  strip1.push([m.rBottom - 0.85, 0.15]);
  strip1.push([m.rBottom - 0.35, 0.0]);
  strip1.push([m.rBottom + 0.1, 0.25]);
  // Outer skirt up to CupLabel bottom edge (slight 0.02mm inset so CupLabel sits cleanly)
  strip1.push([rAtY(m.labelBottomMm) - 0.02, m.labelBottomMm]);

  const strip2 = []; // Top rolled rim + inner wall + inner floor (tucked cleanly inside CupLid rim cavity)
  const rimR = 1.15; // Rolled paper lip tube radius (mm)
  const rimCenterR = m.rTop - 1.1; // Max outer radius = rTop + 0.05 mm, cleanly inside lid step
  const rimCenterY = spec.heightMm - rimR - 1.0;
  // Start tucked slightly behind CupLabel top
  strip2.push([rAtY(m.labelTopMm) - 0.02, m.labelTopMm]);
  // Smooth rolled lip arc (from outer wall up over top and into inside wall)
  const RIM_STEPS = 12;
  for (let i = 0; i <= RIM_STEPS; i++) {
    const a = -0.35 * Math.PI + (i / RIM_STEPS) * (1.35 * Math.PI);
    const rr = rimCenterR + Math.cos(a) * rimR;
    const yy = rimCenterY + Math.sin(a) * rimR;
    strip2.push([rr, yy]);
  }
  // Inner wall going down to inner floor
  strip2.push([m.rTop - wallThick, spec.heightMm - 6.0]);
  strip2.push([rAtY(spec.heightMm * 0.5) - wallThick, spec.heightMm * 0.5]);
  strip2.push([m.rBottom - wallThick, 10.5]);
  strip2.push([m.rBottom - wallThick - 1.0, 9.0]);
  strip2.push([0.001, 9.0]);

  const posList = [];
  const normList = [];
  const uvList = [];
  const idxList = [];

  function addRevolutionStrip(profile) {
    const baseV = posList.length / 3;
    const P = profile.length;
    // Compute smooth 2D outward normals along profile (as we walk p[i] -> p[i+1],
    // in (r, y) plane with angle increasing CCW around +Y: tangent_phi = (+cos, 0, -sin) Wait:
    // x = r sin(phi), z = r cos(phi), so dP/dphi = (r cos(phi), 0, -r sin(phi))!
    // Wait: let's verify cross((dP/dphi), (dP/ds))!
    // At phi = 0 (+Z): dP/dphi = (+r, 0, 0) = +X.
    // Along outer wall going UP: dP/ds = (0, +1, dr/ds) = +Y.
    // (+X) × (+Y) = +Z (OUTWARD!!).
    // So if we walk along strip1 from center (r=0, y=7.2) -> right (r=R_b, y=7.2) -> down (y=0) -> up outer wall (y=labelBot):
    //   - On underside disc going +r: dP/ds = (0, 0, +1) -> (+X) × (+Z) = -Y (DOWNWARD = OUTWARD!).
    //   - On inner skirt going -y: dP/ds = (0, -1, 0) -> (+X) × (-Y) = -Z (INWARD toward center = OUTWARD from wall!).
    //   - On outer skirt going +y: dP/ds = (0, +1, 0) -> (+X) × (+Y) = +Z (OUTWARD!).
    // And on strip2 going up outer lip -> over top (-r) -> down inner wall (-y) -> center (-r):
    //   - Over top going -r: (+X) × (-Z) = +Y (UPWARD = OUTWARD!).
    //   - Down inner wall going -y: (+X) × (-Y) = -Z (INWARD into cup = VISIBLE INNER WALL!).
    //   - Inner floor going -r: (+X) × (-Z) = +Y (UPWARD = VISIBLE INNER FLOOR!).
    // EVERY SINGLE SEGMENT HAS AUTOMATICALLY PERFECT OUTWARD WINDING!!
    const profNormals = [];
    for (let i = 0; i < P; i++) {
      let nr = 0, ny = 0;
      if (i > 0) {
        const dr = profile[i][0] - profile[i - 1][0];
        const dy = profile[i][1] - profile[i - 1][1];
        const l = Math.hypot(dr, dy) || 1;
        // Normal = (+dy, -dr) in (r, y) plane! Check: going +r (dr>0,dy=0) -> (0,-1)=-Y; going +y (dr=0,dy>0) -> (+1,0)=+r!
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
        const sinP = Math.sin(phi);
        const cosP = Math.cos(phi);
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

/** Extract & cleanly normalize the sculpted sip lid (`cover`) from cup.obj, seated on BASE_SPEC 12 oz rim. */
function buildCupLidFromObj(objPath) {
  const txt = fs.readFileSync(objPath, 'utf8');
  const lines = txt.split(/\r?\n/);
  const verts = [];
  const uvs = [];
  const norms = [];
  const coverFaces = [];
  let curO = '';
  for (const raw of lines) {
    const l = raw.trim();
    if (l.startsWith('v ')) verts.push(l.split(/\s+/).slice(1).map(Number));
    else if (l.startsWith('vt ')) uvs.push(l.split(/\s+/).slice(1).map(Number));
    else if (l.startsWith('vn ')) norms.push(l.split(/\s+/).slice(1).map(Number));
    else if (l.startsWith('o ')) curO = l.slice(2).trim();
    else if (l.startsWith('f ') && curO === 'cover') {
      coverFaces.push(l.split(/\s+/).slice(1).map((tok) => {
        const parts = tok.split('/');
        return [
          parseInt(parts[0], 10) - 1,
          parts[1] ? parseInt(parts[1], 10) - 1 : -1,
          parts[2] ? parseInt(parts[2], 10) - 1 : -1,
        ];
      }));
    }
  }

  // Original cup.obj had rim top at y = 110.19mm, outer lid skirt r = 47.43mm (matching Ø90mm standard rim).
  // Shift lid Y so its rim groove seats flush on our BASE_SPEC 12 oz rim (y = 112.0mm).
  const ORIG_RIM_Y_M = 0.11019;
  const TARGET_RIM_Y_M = BASE_SPEC.heightMm / 1000;
  const deltaY = TARGET_RIM_Y_M - ORIG_RIM_Y_M;

  // Deduplicate exact (vi, ti, ni) vertex tuples and triangulate quads
  const keyMap = new Map();
  const posList = [];
  const normList = [];
  const uvList = [];
  const idxList = [];

  function getVert(vi, ti, ni) {
    const key = `${vi}/${ti}/${ni}`;
    let idx = keyMap.get(key);
    if (idx !== undefined) return idx;
    idx = keyMap.size;
    keyMap.set(key, idx);
    const p = verts[vi];
    posList.push(p[0], p[1] + deltaY, p[2]);
    if (ni >= 0 && norms[ni]) {
      const n = norms[ni];
      const nl = Math.hypot(n[0], n[1], n[2]) || 1;
      normList.push(n[0] / nl, n[1] / nl, n[2] / nl);
    } else {
      normList.push(0, 1, 0);
    }
    if (ti >= 0 && uvs[ti]) {
      uvList.push(uvs[ti][0], 1 - uvs[ti][1]);
    } else {
      uvList.push(0, 0);
    }
    return idx;
  }

  for (const face of coverFaces) {
    const v0 = getVert(...face[0]);
    for (let i = 1; i < face.length - 1; i++) {
      const v1 = getVert(...face[i]);
      const v2 = getVert(...face[i + 1]);
      idxList.push(v0, v1, v2);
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
  const chunks = [];
  const bufferViews = [];
  const accessors = [];
  const meshes = [];
  const nodes = [];
  const materials = [];
  let offset = 0;

  function appendBuffer(typedArray, target) {
    const raw = Buffer.from(typedArray.buffer, typedArray.byteOffset, typedArray.byteLength);
    const padLen = Math.ceil(raw.length / 4) * 4;
    const padded = padLen === raw.length ? raw : Buffer.concat([raw, Buffer.alloc(padLen - raw.length)]);
    const viewIndex = bufferViews.length;
    bufferViews.push({
      buffer: 0,
      byteOffset: offset,
      byteLength: raw.length,
      ...(target ? { target } : {}),
    });
    chunks.push(padded);
    offset += padded.length;
    return viewIndex;
  }

  function boundsVec3(arr) {
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < arr.length; i += 3) {
      for (let c = 0; c < 3; c++) {
        if (arr[i + c] < min[c]) min[c] = arr[i + c];
        if (arr[i + c] > max[c]) max[c] = arr[i + c];
      }
    }
    return { min, max };
  }

  const materialDefs = {
    CupLabel: {
      name: 'CupLabel',
      pbrMetallicRoughness: {
        baseColorFactor: [1, 1, 1, 1],
        metallicFactor: 0,
        roughnessFactor: 0.58,
      },
    },
    CupBody: {
      name: 'CupBody',
      pbrMetallicRoughness: {
        baseColorFactor: [0.97, 0.96, 0.94, 1],
        metallicFactor: 0,
        roughnessFactor: 0.72,
      },
    },
    CupLid: {
      name: 'CupLid',
      doubleSided: true,
      pbrMetallicRoughness: {
        baseColorFactor: [0.14, 0.145, 0.155, 1],
        metallicFactor: 0,
        roughnessFactor: 0.34,
      },
    },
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
      primitives: [{
        attributes: { POSITION: posAcc, NORMAL: normAcc, TEXCOORD_0: uvAcc },
        indices: idxAcc,
        material: matIdx,
      }],
    });
    nodes.push({ name: part.name, mesh: meshIdx });
  }

  const document = {
    asset: { version: '2.0', generator: 'HyperMockup Paper Cup Importer' },
    scene: 0,
    scenes: [{ name: 'PaperCup', nodes: nodes.map((_, i) => i) }],
    nodes,
    meshes,
    materials,
    accessors,
    bufferViews,
    buffers: [{ byteLength: offset }],
  };

  return writeGlb(document, Buffer.concat(chunks));
}

async function main() {
  const sourcePath = process.argv[2] || DEFAULT_SOURCE;
  assert.ok(fs.existsSync(sourcePath), `Missing source OBJ: ${sourcePath}`);

  console.log(`Reading lid geometry from ${sourcePath}...`);
  const cupLabel = buildCupLabelPrimitive(BASE_SPEC);
  const cupBody = buildCupBodyPrimitive(BASE_SPEC);
  const cupLid = buildCupLidFromObj(sourcePath);

  console.log('Part triangle counts:', {
    CupLabel: cupLabel.indices.length / 3,
    CupBody: cupBody.indices.length / 3,
    CupLid: cupLid.indices.length / 3,
    total: (cupLabel.indices.length + cupBody.indices.length + cupLid.indices.length) / 3,
  });

  const uncompressed = assembleUncompressedGlb([cupLabel, cupBody, cupLid]);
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

  // Write all 10 conical fan SVG dielines
  fs.mkdirSync(DIELINE_DIR, { recursive: true });
  const dielinesSummary = {};
  for (const spec of PAPER_CUP_SPECS) {
    const svg = buildCupDielineSvg(spec);
    const svgFile = path.join(DIELINE_DIR, `${spec.id}.svg`);
    fs.writeFileSync(svgFile, svg, 'utf8');
    const m = computeCupLabelMetrics(spec);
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
    };
  }
  console.log(`Generated ${PAPER_CUP_SPECS.length} conical fan SVG dielines in ${DIELINE_DIR}`);

  const manifest = {
    id: 'paper-cup',
    src: '/models/cups/paper-cup.glb',
    poster: '/models/cups/paper-cup-poster.webp',
    bytes: packed.bytes.length,
    sha256: hash(packed.bytes),
    baseSpec: BASE_SPEC,
    materialSlots: {
      label: ['CupLabel'],
      body: ['CupBody'],
      cap: ['CupLid'],
    },
    sizes: dielinesSummary,
    compression: packed.compression,
  };
  fs.writeFileSync(OUT_MANIFEST, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  console.log(`Manifest written: ${OUT_MANIFEST}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
