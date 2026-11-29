/**
 * Deterministic generator & Draco compressor for HyperMockup's realistic
 * 35 x 154 mm (18-20g) 3-in-1 Coffee Stick Pack.
 *
 * Produces:
 * - public/models/pouches/stick-pack-18g.glb (Draco-compressed glTF 2.0)
 * - public/models/pouches/stick-pack-18g.manifest.json (SHA-256 + compression proof)
 * - public/assets/dielines/pouch-stick-18g.svg (1:1 mm flat rectangular 70 x 154 mm guide)
 */

const fs = require('node:fs');
const path = require('node:path');
const { writeGlb, hash } = require('./lib/bottle-compression.cjs');
const { compressDraco } = require('./lib/draco-bottle-compression.cjs');

const ROOT = path.resolve(__dirname, '..');
const OUT_GLB = path.join(ROOT, 'public/models/pouches/stick-pack-18g.glb');
const OUT_MANIFEST = path.join(ROOT, 'public/models/pouches/stick-pack-18g.manifest.json');
const OUT_SVG = path.join(ROOT, 'public/assets/dielines/pouch-stick-18g.svg');

// Physical specifications (mm) — realistic plump 18-20g 3-in-1 stick pack
const W_FLAT = 35.0;          // Flat heat-sealed end width (mm)
const PERIMETER = W_FLAT * 2; // 70.0 mm constant inextensible film circumference
const H_TOTAL = 154.0;        // Tip-to-tip height (mm)
const SEAL_H = 11.8;          // Outer peak to inner heat-seal boundary (mm)
const CRIMP_OUTER_Y = 1.95;   // Crimp grooves begin right behind zig-zag valleys
const CRIMP_INNER_Y = 11.1;   // Inner border of vertical crimp ribs
const TOOTH_COUNT = 17;       // 17 crisp zig-zag teeth across 35 mm width
const TOOTH_DEPTH = 1.60;     // Peak-to-valley serration depth (mm)
const RIB_COUNT = 30;         // Parallel vertical heat-seal grooves
const RIB_AMP = 0.21;         // Crisp 3D ridge relief per side (mm)
const FOIL_HALF_T = 0.13;     // Half thickness of fused double foil at crimped ends
const BELLY_HALF_D = 6.15;    // Plump powder-filled half-thickness (~13.7 mm total, waisted ~28.7 mm wide)
const FIN_WIDTH = 7.4;        // Width of back center fin seal flap folded flat to -X (mm)
const FIN_HALF_T = 0.125;     // Half thickness of folded fin flap (0.25 mm total)

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const smoothstep = (e0, e1, x) => {
  const t = clamp((x - e0) / Math.max(1e-8, e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

function zigZagInset(xFrac) {
  const phase = xFrac * TOOTH_COUNT;
  const f = phase - Math.floor(phase);
  const tri = 1 - Math.abs(2 * f - 1);
  const rounded = tri > 0.93 ? 0.93 + 0.07 * Math.sin(((tri - 0.93) / 0.07) * (Math.PI / 2)) : tri;
  return TOOTH_DEPTH * (1 - rounded);
}

const QUAD_SAMPLES = 96;
function quadrantPerimeter(a, b, n) {
  const exp = 2 / n;
  let sum = 0;
  let px = a, pz = 0;
  for (let i = 1; i <= QUAD_SAMPLES; i++) {
    const t = (i / QUAD_SAMPLES) * (Math.PI / 2);
    const x = a * Math.pow(Math.max(0, Math.cos(t)), exp);
    const z = b * Math.pow(Math.max(0, Math.sin(t)), exp);
    sum += Math.hypot(x - px, z - pz);
    px = x; pz = z;
  }
  return sum;
}

function solveHalfWidthForPerimeter(b, n, targetPerim = PERIMETER) {
  const targetQ = targetPerim / 4;
  let lo = Math.max(0.5, targetQ - b * 1.6);
  let hi = targetQ;
  for (let iter = 0; iter < 24; iter++) {
    const mid = (lo + hi) * 0.5;
    if (quadrantPerimeter(mid, b, n) < targetQ) lo = mid;
    else hi = mid;
  }
  return (lo + hi) * 0.5;
}

function sampleCrossSectionByArcLength(a, b, n, nCirc) {
  const exp = 2 / n;
  const FINE = 256;
  const qx = new Float64Array(FINE + 1);
  const qz = new Float64Array(FINE + 1);
  const qs = new Float64Array(FINE + 1);
  qx[0] = 0; qz[0] = b; qs[0] = 0;
  for (let i = 1; i <= FINE; i++) {
    const t = ((FINE - i) / FINE) * (Math.PI / 2);
    const x = a * Math.pow(Math.max(0, Math.cos(t)), exp);
    const z = b * Math.pow(Math.max(0, Math.sin(t)), exp);
    qx[i] = x; qz[i] = z;
    qs[i] = qs[i - 1] + Math.hypot(x - qx[i - 1], z - qz[i - 1]);
  }
  const qLen = qs[FINE];

  function evalQuad(frac) {
    const target = clamp(frac, 0, 1) * qLen;
    let lo = 0, hi = FINE;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (qs[mid] <= target) lo = mid;
      else hi = mid;
    }
    const seg = Math.max(1e-12, qs[hi] - qs[lo]);
    const w = (target - qs[lo]) / seg;
    return [qx[lo] + (qx[hi] - qx[lo]) * w, qz[lo] + (qz[hi] - qz[lo]) * w];
  }

  const pts = new Array(nCirc + 1);
  for (let col = 0; col <= nCirc; col++) {
    const u = col / nCirc;
    let x, z;
    if (u <= 0.25) {
      const [px, pz] = evalQuad(u / 0.25);
      x = -px; z = -pz;
    } else if (u <= 0.5) {
      const [px, pz] = evalQuad((0.5 - u) / 0.25);
      x = -px; z = pz;
    } else if (u <= 0.75) {
      const [px, pz] = evalQuad((u - 0.5) / 0.25);
      x = px; z = pz;
    } else {
      const [px, pz] = evalQuad((1.0 - u) / 0.25);
      x = px; z = -pz;
    }
    pts[col] = [x, z];
  }
  return pts;
}

function evaluateSliceProfile(yMm) {
  const distBot = yMm;
  const distTop = H_TOTAL - yMm;
  const distEnd = Math.min(distBot, distTop);

  const openRaw = smoothstep(SEAL_H - 0.35, SEAL_H + 19.5, distEnd);
  const openShape = Math.pow(openRaw, 0.70);

  const yMidFrac = clamp((yMm - SEAL_H) / (H_TOTAL - 2 * SEAL_H), 0, 1);
  const gravityBias = 1.0 + 0.055 * Math.sin(yMidFrac * Math.PI * 1.12 + 0.25);
  const organicWave = 1.0 + 0.015 * Math.sin(yMm * 0.12 + 0.6) + 0.009 * Math.cos(yMm * 0.25 - 0.3);

  const b = FOIL_HALF_T + (BELLY_HALF_D * gravityBias * organicWave - FOIL_HALF_T) * openShape;
  const nTransition = smoothstep(SEAL_H - 0.2, SEAL_H + 17.0, distEnd);
  const n = 8.5 * (1 - nTransition) + 2.08 * nTransition;
  const a = solveHalfWidthForPerimeter(b, n, PERIMETER);

  const yCentered = (yMm / H_TOTAL) * 2 - 1;
  const zBow = 0.62 * (1 - yCentered * yCentered) * (0.85 + 0.15 * yCentered);

  const botCrimp = smoothstep(CRIMP_OUTER_Y - 0.3, CRIMP_OUTER_Y + 0.35, distBot)
    * (1 - smoothstep(CRIMP_INNER_Y - 0.35, CRIMP_INNER_Y + 0.25, distBot));
  const topCrimp = smoothstep(CRIMP_OUTER_Y - 0.3, CRIMP_OUTER_Y + 0.35, distTop)
    * (1 - smoothstep(CRIMP_INNER_Y - 0.35, CRIMP_INNER_Y + 0.25, distTop));
  const crimpMask = Math.max(botCrimp, topCrimp);

  const jawBarBot = Math.exp(-Math.pow((distBot - (SEAL_H - 0.25)) / 0.55, 2));
  const jawBarTop = Math.exp(-Math.pow((distTop - (SEAL_H - 0.25)) / 0.55, 2));
  const jawBar = Math.max(jawBarBot, jawBarTop);

  const botPinch = smoothstep(SEAL_H - 0.2, SEAL_H + 3.2, distBot) * (1 - smoothstep(SEAL_H + 7.5, SEAL_H + 28.0, distBot));
  const topPinch = smoothstep(SEAL_H - 0.2, SEAL_H + 3.2, distTop) * (1 - smoothstep(SEAL_H + 7.5, SEAL_H + 28.0, distTop));

  return { yMm, distBot, distTop, distEnd, a, b, n, zBow, openShape, crimpMask, jawBar, botPinch, topPinch };
}

function surfaceDetailDisplacement(xMm, zSign, prof) {
  const xNorm = xMm / Math.max(1, prof.a);
  const absX = Math.abs(xNorm);
  let dz = 0;

  if (prof.crimpMask > 1e-4) {
    const edgeFade = 1 - smoothstep(0.93, 0.996, absX);
    const ribPhase = ((xMm + W_FLAT * 0.5) / W_FLAT) * RIB_COUNT * Math.PI * 2;
    const s = Math.sin(ribPhase);
    const rib = Math.sign(s) * Math.pow(Math.abs(s), 0.65);
    dz += zSign * prof.crimpMask * edgeFade * RIB_AMP * rib;
  }

  if (prof.jawBar > 1e-4) {
    const edgeFade = 1 - smoothstep(0.94, 1.0, absX);
    dz -= zSign * prof.jawBar * edgeFade * 0.13;
  }

  const applyPinchFolds = (env, dFromSeal, asym) => {
    if (env <= 1e-4) return 0;
    const d = Math.max(0, dFromSeal);
    const diagL = (xNorm + 0.56) - 0.016 * d;
    const diagR = (xNorm - 0.56) + 0.016 * d;
    const foldL = Math.exp(-Math.pow(diagL / 0.16, 2)) - 0.45 * Math.exp(-Math.pow((diagL - 0.22) / 0.14, 2));
    const foldR = Math.exp(-Math.pow(diagR / 0.16, 2)) - 0.45 * Math.exp(-Math.pow((diagR + 0.22) / 0.14, 2));
    const fineCorner = Math.sin((xNorm * 6.5 + asym) * Math.PI) * Math.exp(-Math.pow(absX - 0.72, 2) / 0.05);
    const centerCheek = -0.18 * Math.exp(-Math.pow((xNorm - asym * 0.15) / 0.34, 2))
      * smoothstep(0, 4.5, d) * (1 - smoothstep(5.5, 16.5, d));
    const faceFade = smoothstep(0.05, 0.22, 1 - absX);
    return env * faceFade * (0.31 * (foldL + foldR) + 0.11 * fineCorner + centerCheek);
  };
  dz += zSign * applyPinchFolds(prof.botPinch, prof.distBot - SEAL_H, 0.09 * zSign);
  dz += zSign * applyPinchFolds(prof.topPinch, prof.distTop - SEAL_H, -0.07 * zSign);

  if (prof.openShape > 0.18) {
    const faceFade = 1 - smoothstep(0.76, 0.98, absX);
    const micro =
      0.08 * Math.sin(prof.yMm * 0.15 + xMm * 0.19 + (zSign > 0 ? 0.4 : 2.1)) +
      0.04 * Math.cos(prof.yMm * 0.29 - xMm * 0.27 + (zSign > 0 ? 1.2 : -0.6));
    dz += zSign * prof.openShape * faceFade * micro;
  }

  if (zSign < 0) {
    const seamGroove = Math.exp(-Math.pow(xMm / 0.6, 2));
    dz += seamGroove * (0.14 + 0.14 * prof.openShape);
  }

  return dz;
}

function buildAdaptiveYRows() {
  const ys = [];
  const pushLin = (y0, y1, steps, includeStart = false) => {
    for (let i = includeStart ? 0 : 1; i <= steps; i++) {
      ys.push(y0 + ((y1 - y0) * i) / steps);
    }
  };
  pushLin(0, CRIMP_OUTER_Y, 3, true);
  pushLin(CRIMP_OUTER_Y, CRIMP_INNER_Y, 9);
  pushLin(CRIMP_INNER_Y, SEAL_H + 1.4, 5);
  pushLin(SEAL_H + 1.4, 33.0, 14);
  pushLin(33.0, H_TOTAL - 33.0, 28);
  pushLin(H_TOTAL - 33.0, H_TOTAL - SEAL_H - 1.4, 14);
  pushLin(H_TOTAL - SEAL_H - 1.4, H_TOTAL - CRIMP_INNER_Y, 5);
  pushLin(H_TOTAL - CRIMP_INNER_Y, H_TOTAL - CRIMP_OUTER_Y, 9);
  pushLin(H_TOTAL - CRIMP_OUTER_Y, H_TOTAL, 3);
  return ys;
}

function computeSmoothNormals(pos, indices, weldSeamPairs = []) {
  const norm = new Float32Array(pos.length);
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i] * 3;
    const b = indices[i + 1] * 3;
    const c = indices[i + 2] * 3;
    const abx = pos[b] - pos[a], aby = pos[b + 1] - pos[a + 1], abz = pos[b + 2] - pos[a + 2];
    const acx = pos[c] - pos[a], acy = pos[c + 1] - pos[a + 1], acz = pos[c + 2] - pos[a + 2];
    const nx = aby * acz - abz * acy;
    const ny = abz * acx - abx * acz;
    const nz = abx * acy - aby * acx;
    norm[a] += nx; norm[a + 1] += ny; norm[a + 2] += nz;
    norm[b] += nx; norm[b + 1] += ny; norm[b + 2] += nz;
    norm[c] += nx; norm[c + 1] += ny; norm[c + 2] += nz;
  }
  for (const [i0, i1] of weldSeamPairs) {
    const a = i0 * 3, b = i1 * 3;
    const nx = norm[a] + norm[b];
    const ny = norm[a + 1] + norm[b + 1];
    const nz = norm[a + 2] + norm[b + 2];
    norm[a] = norm[b] = nx;
    norm[a + 1] = norm[b + 1] = ny;
    norm[a + 2] = norm[b + 2] = nz;
  }
  for (let i = 0; i < norm.length; i += 3) {
    const l = Math.hypot(norm[i], norm[i + 1], norm[i + 2]) || 1;
    norm[i] /= l; norm[i + 1] /= l; norm[i + 2] /= l;
  }
  return norm;
}

function buildStickBodyMesh() {
  // 272 circum columns = 136 front cols = exact 8 cols/tooth across 17 teeth -> razor-sharp serration + smooth crimp!
  const N_CIRC = 272;
  const yRows = buildAdaptiveYRows();
  const N_ROWS = yRows.length - 1;
  const stride = N_CIRC + 1;

  const posList = [];
  const uvList = [];
  const idxList = [];
  const seamPairs = [];
  const rowCache = [];

  for (let row = 0; row <= N_ROWS; row++) {
    const yBase = yRows[row];
    const prof = evaluateSliceProfile(yBase);
    const pts = sampleCrossSectionByArcLength(prof.a, prof.b, prof.n, N_CIRC);

    const botZigWeight = 1 - smoothstep(0, CRIMP_OUTER_Y + 0.5, yBase);
    const topZigWeight = 1 - smoothstep(0, CRIMP_OUTER_Y + 0.5, H_TOTAL - yBase);
    const backSampler = [];

    for (let col = 0; col <= N_CIRC; col++) {
      const u = col / N_CIRC;
      const [xMm, zBaseMm] = pts[col];
      const zSign = (u > 0.25 && u < 0.75) ? 1 : (u === 0.25 || u === 0.75) ? 0 : -1;

      const xFrac = clamp((xMm + prof.a) / Math.max(1e-4, 2 * prof.a), 0, 1);
      const inset = zigZagInset(xFrac);

      let yMm = yBase;
      if (botZigWeight > 0) yMm += botZigWeight * inset;
      if (topZigWeight > 0) yMm -= topZigWeight * inset;

      const dz = zSign === 0 ? 0 : surfaceDetailDisplacement(xMm, zSign, prof);
      const zMm = zBaseMm + dz + prof.zBow;

      posList.push(xMm / 1000, yMm / 1000, zMm / 1000);
      uvList.push(u, 1 - yMm / H_TOTAL);

      if (u <= 0.25) backSampler.push({ xMm, yMm, zMm });
    }
    seamPairs.push([row * stride, row * stride + N_CIRC]);
    rowCache.push({ yBase, prof, backSampler });
  }

  for (let row = 0; row < N_ROWS; row++) {
    for (let col = 0; col < N_CIRC; col++) {
      const a = row * stride + col;
      const b = a + 1;
      const c = (row + 1) * stride + col;
      const d = c + 1;
      idxList.push(a, b, d, a, d, c);
    }
  }

  const halfC = N_CIRC / 2;
  const qC = N_CIRC / 4;
  function stitchEndCap(rowIdx, isTop) {
    const rowStart = rowIdx * stride;
    const frontVerts = [], backVerts = [];
    for (let k = 0; k <= halfC; k++) {
      const fCol = qC + k;
      const bCol = k <= qC ? (qC - k) : (N_CIRC + qC - k);
      const fi = (rowStart + fCol) * 3;
      const bi = (rowStart + bCol) * 3;
      const fIdx = posList.length / 3;
      posList.push(posList[fi], posList[fi + 1], posList[fi + 2]);
      uvList.push(fCol / N_CIRC, isTop ? 0 : 1);
      frontVerts.push(fIdx);

      const bIdx = posList.length / 3;
      posList.push(posList[bi], posList[bi + 1], posList[bi + 2]);
      uvList.push(bCol / N_CIRC, isTop ? 0 : 1);
      backVerts.push(bIdx);
    }
    for (let k = 0; k < halfC; k++) {
      const f0 = frontVerts[k], f1 = frontVerts[k + 1];
      const b0 = backVerts[k], b1 = backVerts[k + 1];
      // At k=0 (left edge), f0==b0; at k=halfC-1 (right edge), f1==b1 -> emit 1 non-degenerate triangle
      if (k === 0) {
        if (isTop) idxList.push(f0, f1, b1);
        else idxList.push(f0, b1, f1);
      } else if (k === halfC - 1) {
        if (isTop) idxList.push(f0, f1, b0);
        else idxList.push(f0, b0, f1);
      } else if (isTop) {
        idxList.push(f0, f1, b1, f0, b1, b0);
      } else {
        idxList.push(f0, b1, f1, f0, b0, b1);
      }
    }
  }
  stitchEndCap(0, false);
  stitchEndCap(N_ROWS, true);

  const pos = new Float32Array(posList);
  const uv = new Float32Array(uvList);
  const indices = new Uint32Array(idxList);
  const norm = computeSmoothNormals(pos, indices, seamPairs);
  return { mesh: { name: 'StickBody', pos, norm, uv, indices }, rowCache };
}

function buildBackFinSealMesh(rowCache) {
  const N_ROWS = rowCache.length - 1;
  const N_FLAP = 12;
  const ringCols = N_FLAP * 2 + 2;
  const stride = ringCols + 1;

  const posList = [];
  const uvList = [];
  const idxList = [];
  const seamPairs = [];

  function sampleBackAtX(backSampler, targetXMm) {
    let lo = 0, hi = backSampler.length - 1;
    for (let i = 0; i < backSampler.length - 1; i++) {
      if (targetXMm <= backSampler[i].xMm && targetXMm >= backSampler[i + 1].xMm) {
        lo = i; hi = i + 1; break;
      }
    }
    const p0 = backSampler[lo], p1 = backSampler[hi];
    const span = p1.xMm - p0.xMm;
    const t = Math.abs(span) > 1e-6 ? clamp((targetXMm - p0.xMm) / span, 0, 1) : 0;
    return {
      yMm: p0.yMm + (p1.yMm - p0.yMm) * t,
      zMm: p0.zMm + (p1.zMm - p0.zMm) * t,
    };
  }

  for (let row = 0; row <= N_ROWS; row++) {
    const { yBase, prof, backSampler } = rowCache[row];
    const botZigWeight = 1 - smoothstep(0, CRIMP_OUTER_Y + 0.5, yBase);
    const topZigWeight = 1 - smoothstep(0, CRIMP_OUTER_Y + 0.5, H_TOTAL - yBase);

    const ring = [];
    for (let i = 0; i <= N_FLAP; i++) {
      const f = i / N_FLAP;
      const xMm = -f * FIN_WIDTH;
      const back = sampleBackAtX(backSampler, xMm);
      const lift = 0.05 + (0.06 + 0.44 * Math.pow(f, 1.25)) * prof.openShape;

      let ribRelief = 0;
      if (prof.crimpMask > 1e-4) {
        const ribPhase = ((xMm + W_FLAT * 0.5) / W_FLAT) * RIB_COUNT * Math.PI * 2;
        ribRelief += prof.crimpMask * RIB_AMP * 0.72 * Math.sin(ribPhase);
      } else {
        const finWeldZone = smoothstep(0.28, 0.42, f) * (1 - smoothstep(0.90, 0.98, f));
        ribRelief += finWeldZone * 0.045 * Math.sin(yBase * 3.6);
      }

      const xFrac = clamp((xMm + prof.a) / Math.max(1e-4, 2 * prof.a), 0, 1);
      const inset = zigZagInset(xFrac);
      let yMm = yBase;
      if (botZigWeight > 0) yMm += botZigWeight * inset;
      if (topZigWeight > 0) yMm -= topZigWeight * inset;

      const zOuter = back.zMm - lift - FIN_HALF_T * 2 - ribRelief;
      const zInner = back.zMm - lift;
      ring.push({ xMm, yMm, zOuter, zInner, f });
    }

    const loopPts = [];
    for (let i = 0; i <= N_FLAP; i++) {
      const p = ring[i];
      loopPts.push([p.xMm, p.yMm, p.zOuter, p.f * (FIN_WIDTH / PERIMETER)]);
    }
    for (let i = N_FLAP; i >= 0; i--) {
      const p = ring[i];
      loopPts.push([p.xMm, p.yMm, p.zInner, p.f * (FIN_WIDTH / PERIMETER)]);
    }
    loopPts.push(loopPts[0]);

    for (let c = 0; c <= ringCols; c++) {
      const [xMm, yMm, zMm, uFin] = loopPts[c];
      posList.push(xMm / 1000, yMm / 1000, zMm / 1000);
      uvList.push(uFin, 1 - yMm / H_TOTAL);
    }
    seamPairs.push([row * stride, row * stride + ringCols]);
  }

  for (let row = 0; row < N_ROWS; row++) {
    for (let col = 0; col < ringCols; col++) {
      const a = row * stride + col;
      const b = a + 1;
      const c = (row + 1) * stride + col;
      const d = c + 1;
      idxList.push(a, b, d, a, d, c);
    }
  }

  function capFinEnd(rowIdx, isTop) {
    const rowStart = rowIdx * stride;
    const outerV = [], innerV = [];
    for (let i = 0; i <= N_FLAP; i++) {
      const oi = (rowStart + i) * 3;
      const ii = (rowStart + (ringCols - 1 - i)) * 3;
      const oIdx = posList.length / 3;
      posList.push(posList[oi], posList[oi + 1], posList[oi + 2]);
      uvList.push(0, isTop ? 0 : 1);
      outerV.push(oIdx);

      const iIdx = posList.length / 3;
      posList.push(posList[ii], posList[ii + 1], posList[ii + 2]);
      uvList.push(0, isTop ? 0 : 1);
      innerV.push(iIdx);
    }
    for (let i = 0; i < N_FLAP; i++) {
      const o0 = outerV[i], o1 = outerV[i + 1];
      const i0 = innerV[i], i1 = innerV[i + 1];
      if (isTop) idxList.push(o0, o1, i1, o0, i1, i0);
      else idxList.push(o0, i1, o1, o0, i0, i1);
    }
  }
  capFinEnd(0, false);
  capFinEnd(N_ROWS, true);

  const pos = new Float32Array(posList);
  const uv = new Float32Array(uvList);
  const indices = new Uint32Array(idxList);
  const norm = computeSmoothNormals(pos, indices, seamPairs);
  return { name: 'StickBackFin', pos, norm, uv, indices };
}

function assembleUncompressedGlb(parts) {
  const chunks = [], bufferViews = [], accessors = [], meshes = [], nodes = [];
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

  const materials = [
    {
      name: 'StickPackFoil',
      pbrMetallicRoughness: {
        baseColorFactor: [0.965, 0.96, 0.95, 1],
        metallicFactor: 0.08,
        roughnessFactor: 0.26,
      },
      extensions: {
        KHR_materials_clearcoat: {
          clearcoatFactor: 0.30,
          clearcoatRoughnessFactor: 0.20,
        },
      },
    },
  ];

  for (const part of parts) {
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
      primitives: [{ attributes: { POSITION: posAcc, NORMAL: normAcc, TEXCOORD_0: uvAcc }, indices: idxAcc, material: 0 }],
    });
    nodes.push({ name: part.name, mesh: meshIdx });
  }

  return writeGlb({
    asset: { version: '2.0', generator: 'HyperMockup Coffee Stick Pack Importer' },
    extensionsUsed: ['KHR_materials_clearcoat'],
    scene: 0,
    scenes: [{ name: 'CoffeeStickPack_35x154mm', nodes: nodes.map((_, i) => i) }],
    nodes, meshes, materials, accessors, bufferViews,
    buffers: [{ byteLength: offset }],
  }, Buffer.concat(chunks));
}

function buildDielineSvg() {
  const W = PERIMETER; // 70 mm
  const H = H_TOTAL;   // 154 mm
  const xBackL = W * 0.25;  // 17.5 mm
  const xFrontR = W * 0.75; // 52.5 mm
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" preserveAspectRatio="none" viewBox="0 0 ${W} ${H}">`,
    '<defs><style>',
    '.cut{fill:none;stroke:#ff0080;stroke-miterlimit:10;stroke-width:0.55px;}',
    '.seal{fill:none;stroke:#ff0080;stroke-opacity:0.48;stroke-dasharray:2.5 2;stroke-width:0.4px;}',
    '.fold{fill:none;stroke:#ff0080;stroke-opacity:0.28;stroke-dasharray:3 2.5;stroke-width:0.35px;}',
    '</style></defs>',
    `<rect class="cut" x="0.28" y="0.28" width="${(W - 0.56).toFixed(2)}" height="${(H - 0.56).toFixed(2)}"/>`,
    `<line class="seal" x1="0" y1="${SEAL_H}" x2="${W}" y2="${SEAL_H}"/>`,
    `<line class="seal" x1="0" y1="${H - SEAL_H}" x2="${W}" y2="${H - SEAL_H}"/>`,
    `<line class="fold" x1="${xBackL}" y1="0" x2="${xBackL}" y2="${H}"/>`,
    `<line class="fold" x1="${xFrontR}" y1="0" x2="${xFrontR}" y2="${H}"/>`,
    '</svg>',
  ].join('');
}

async function main() {
  console.log('Generating realistic 35 x 154 mm (18g) Coffee Stick Pack for HyperMockup...');
  const { mesh: bodyMesh, rowCache } = buildStickBodyMesh();
  const finMesh = buildBackFinSealMesh(rowCache);

  console.log('Part triangle counts:', {
    StickBody: bodyMesh.indices.length / 3,
    StickBackFin: finMesh.indices.length / 3,
    total: (bodyMesh.indices.length + finMesh.indices.length) / 3,
  });

  const uncompressed = assembleUncompressedGlb([bodyMesh, finMesh]);
  console.log(`Uncompressed GLB: ${(uncompressed.length / 1024).toFixed(1)} KB`);

  const packed = await compressDraco(uncompressed, {
    positionBits: 18,
    normalBits: 14,
    uvBits: 16,
    method: 'edgebreaker',
  });

  fs.mkdirSync(path.dirname(OUT_GLB), { recursive: true });
  fs.writeFileSync(OUT_GLB, packed.bytes);
  console.log(`Draco GLB written: ${OUT_GLB} (${(packed.bytes.length / 1024).toFixed(1)} KB, saved ${packed.compression.savedPercent}% vs uncompressed!)`);

  fs.mkdirSync(path.dirname(OUT_SVG), { recursive: true });
  fs.writeFileSync(OUT_SVG, buildDielineSvg(), 'utf8');
  console.log(`Dieline SVG written: ${OUT_SVG}`);

  const manifest = {
    id: 'stick-pack-18g',
    src: '/models/pouches/stick-pack-18g.glb',
    poster: '/models/pouches/stick-pack-18g-poster.webp',
    bytes: packed.bytes.length,
    sha256: hash(packed.bytes),
    dimensionsMm: {
      flatWidthMm: W_FLAT,
      perimeterMm: PERIMETER,
      heightMm: H_TOTAL,
      sealHeightMm: SEAL_H,
    },
    materialSlots: {
      label: ['StickPackFoil'],
    },
    dieline: {
      widthMm: PERIMETER,
      heightMm: H_TOTAL,
      guideSrc: '/assets/dielines/pouch-stick-18g.svg',
    },
    compression: packed.compression,
  };
  fs.writeFileSync(OUT_MANIFEST, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  console.log(`Manifest written: ${OUT_MANIFEST}`);
}

main().catch((err) => { console.error(err); process.exit(1); });
