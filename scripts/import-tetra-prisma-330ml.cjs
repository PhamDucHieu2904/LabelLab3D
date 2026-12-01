/**
 * Precision 3D CAD Generator for:
 * Tetra Prisma® Aseptic 330 Square with DreamCap™ 26 Pro (PLH25 HoE, Keyline no: 1706)
 *
 * 100% Family-Synchronized with Tetra Prisma 1000mL:
 * - Identical units (meters, 1 mm = 0.001 m), +Y up, standing flat at Y = 0.000 m
 * - Front (Panel#3 + DreamCap™ 26 Pro) facing +Z, Back (Panel#1/#5 + longitudinal overlap) facing -Z
 * - Identical PBR materials (`Carton` + 512x512 duplex paperboard micro-normal, `CartonCutEdge`, `PlasticCap`)
 * - Exact 1:1 UV registration to Page 2 (`Cropped_Design`: 202.000 x 190.000 mm) of `TPA_330_Sq_PLH25_HOE.pdf`
 * - True 3D Over-The-Edge (`PLH25 HoE`) saddle flange + sculpted front spout nose + 6.0°-tilted 32-rib DreamCap™ 26 Pro
 */

const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const { hash } = require('./lib/bottle-compression.cjs');
const { compressDraco } = require('./lib/draco-bottle-compression.cjs');

const ROOT = path.resolve(__dirname, '..');
const OUT_GLB = path.join(ROOT, 'public/models/cartons/tetra-prisma-330ml.glb');
const OUT_MANIFEST = path.join(ROOT, 'public/models/cartons/tetra-prisma-330ml.manifest.json');
const OUT_SVG = path.join(ROOT, 'public/assets/dielines/tetra-prisma-330ml.svg');

// ============================================================================
// 1. OFFICIAL TETRA PAK KEYLINE CONSTANTS (mm, Page 2 Cropped_Design: 202x190)
// ============================================================================
const DL_W = 202.000;          // Cropped_Design artboard width (mm)
const DL_H = 190.000;          // Cropped_Design artboard height (mm)
const PERIM = 196.000;         // Folded carton circumference (mm)

const S_C1 = 27.750;           // Panel#1/2 center (Back-Left, -X, -Z)
const S_C2 = 76.250;           // Panel#2/3 center (Front-Left, -X, +Z)
const S_C3 = 125.750;          // Panel#3/4 center (Front-Right, +X, +Z)
const S_C4 = 174.250;          // Panel#4/5 center (Back-Right, +X, -Z)
const S_FRONT = 101.000;       // Panel#3 center & DreamCap 26 Pro center (+Z)
const S_LEFT = 52.000;         // Panel#2 center (-X)
const S_RIGHT = 150.000;       // Panel#4 center (+X)
const X_BACK_SEAM = 3.000;     // S_C1 - HALF_W_RECT = 27.750 - 24.750 = +3.000 mm

const YDL_BOT_FIN = 8.000;     // Bottom transverse seal crease (8.000 mm fin)
const YDL_BASE = 32.250;       // Bottom base rectangle crease (24.250 mm = D/2)
const YDL_OCT_BOT = 62.250;    // Bottom of octagonal prism (30.000 mm transition)
const YDL_OCT_TOP = 127.750;   // Top of octagonal prism (65.500 mm vertical waist)
const YDL_SHOULDER = 157.750;  // Top horizontal shoulder crease (125.500 mm from base)
const YDL_CAP_HOLE = 166.503;  // Center of PLH25 HoE Ø25mm hole on flat sheet
const YDL_TOP_SEAL = 182.000;  // Top transverse roof seal crease (24.250 mm = D/2)
const YDL_TOP_EDGE = 190.000;  // Top cut edge (8.000 mm top fin)

const W_RECT = 49.500;         // Top/bottom width (X: -24.750 .. +24.750 mm)
const D_RECT = 48.500;         // Top/bottom depth (Z: -24.250 .. +24.250 mm)
const HALF_W_RECT = W_RECT / 2;// 24.750 mm
const HALF_D_RECT = D_RECT / 2;// 24.250 mm
const CHAMFER_HALF_DL = 12.375;// 24.750 mm / 2
const CHAMFER_PROJ = 24.750 / Math.SQRT2; // 17.50089 mm
const OCT_OUT_DELTA = CHAMFER_PROJ - CHAMFER_HALF_DL; // +5.12589 mm outward waist

const H_TRANS = Math.sqrt(30.000 * 30.000 - OCT_OUT_DELTA * OCT_OUT_DELTA); // 29.5588 mm
const H_MID = 65.500;          // Middle vertical section height (mm)
const Y3D_OCT_BOT = H_TRANS;   // 29.5588 mm
const Y3D_OCT_TOP = H_TRANS + H_MID; // 95.0588 mm
const Y3D_ROOF = H_TRANS + H_MID + H_TRANS; // 124.6177 mm

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (e0, e1, x) => {
  const t = clamp((x - e0) / Math.max(1e-8, e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

// ============================================================================
// 2. MESH BUILDER WITH INDEXED CREASE-ANGLE NORMAL SPLITTER
// ============================================================================
class MeshBuilder {
  constructor(name, materialIndex = 0) {
    this.name = name;
    this.materialIndex = materialIndex;
    this.pos = [];
    this.uv = [];
    this.indices = [];
    this.seamPairs = [];
  }

  addVert(xMm, yMm, zMm, u, v) {
    const idx = this.pos.length / 3;
    this.pos.push(xMm / 1000, Math.max(0, yMm) / 1000, zMm / 1000);
    this.uv.push(u, v);
    return idx;
  }

  addVertDL(xMm, yMm, zMm, xDl, yDl) {
    return this.addVert(xMm, yMm, zMm, xDl / DL_W, 1 - yDl / DL_H);
  }

  addTri(a, b, c) {
    this.indices.push(a, b, c);
  }

  addQuad(a, b, c, d) {
    this.indices.push(a, b, c, a, c, d);
  }

  buildSmooth() {
    const pos = new Float32Array(this.pos);
    const uv = new Float32Array(this.uv);
    const indices = new Uint32Array(this.indices);
    const norm = computeSmoothNormals(pos, indices, this.seamPairs);
    return { name: this.name, materialIndex: this.materialIndex, pos, norm, uv, indices };
  }

  buildAutoSmoothIndexed(maxSmoothAngleDeg = 42) {
    const cosThresh = Math.cos((maxSmoothAngleDeg * Math.PI) / 180);
    const triCount = this.indices.length / 3;
    const faceNormals = new Float32Array(triCount * 3);
    const vertTris = Array.from({ length: this.pos.length / 3 }, () => []);

    for (let t = 0; t < triCount; t++) {
      const i0 = this.indices[t * 3], i1 = this.indices[t * 3 + 1], i2 = this.indices[t * 3 + 2];
      const a = i0 * 3, b = i1 * 3, c = i2 * 3;
      const abx = this.pos[b] - this.pos[a], aby = this.pos[b + 1] - this.pos[a + 1], abz = this.pos[b + 2] - this.pos[a + 2];
      const acx = this.pos[c] - this.pos[a], acy = this.pos[c + 1] - this.pos[a + 1], acz = this.pos[c + 2] - this.pos[a + 2];
      let nx = aby * acz - abz * acy;
      let ny = abz * acx - abx * acz;
      let nz = abx * acy - aby * acx;
      const len = Math.hypot(nx, ny, nz);
      if (len > 1e-14) { nx /= len; ny /= len; nz /= len; }
      else { ny = 1; }
      faceNormals[t * 3] = nx; faceNormals[t * 3 + 1] = ny; faceNormals[t * 3 + 2] = nz;
      vertTris[i0].push(t); vertTris[i1].push(t); vertTris[i2].push(t);
    }

    for (const [vA, vB] of this.seamPairs) {
      const merged = vertTris[vA].concat(vertTris[vB]);
      vertTris[vA] = merged;
      vertTris[vB] = merged;
    }

    const outPos = [], outNorm = [], outUv = [], outIdx = [];
    const dedupMap = new Map();
    const q = (val, scale) => Math.round(val * scale);

    for (let t = 0; t < triCount; t++) {
      const fnx = faceNormals[t * 3], fny = faceNormals[t * 3 + 1], fnz = faceNormals[t * 3 + 2];
      for (let k = 0; k < 3; k++) {
        const origV = this.indices[t * 3 + k];
        let sx = 0, sy = 0, sz = 0;
        const adj = vertTris[origV];
        for (let j = 0; j < adj.length; j++) {
          const ot = adj[j] * 3;
          const dot = fnx * faceNormals[ot] + fny * faceNormals[ot + 1] + fnz * faceNormals[ot + 2];
          if (dot >= cosThresh) {
            sx += faceNormals[ot]; sy += faceNormals[ot + 1]; sz += faceNormals[ot + 2];
          }
        }
        const sl = Math.hypot(sx, sy, sz) || 1;
        const nx = sx / sl, ny = sy / sl, nz = sz / sl;
        const px = this.pos[origV * 3], py = this.pos[origV * 3 + 1], pz = this.pos[origV * 3 + 2];
        const u = this.uv[origV * 2], v = this.uv[origV * 2 + 1];

        const key = `${origV}_${q(nx, 2000)}_${q(ny, 2000)}_${q(nz, 2000)}`;
        let newIdx = dedupMap.get(key);
        if (newIdx === undefined) {
          newIdx = outPos.length / 3;
          outPos.push(px, py, pz);
          outNorm.push(nx, ny, nz);
          outUv.push(u, v);
          dedupMap.set(key, newIdx);
        }
        outIdx.push(newIdx);
      }
    }

    return {
      name: this.name,
      materialIndex: this.materialIndex,
      pos: new Float32Array(outPos),
      norm: new Float32Array(outNorm),
      uv: new Float32Array(outUv),
      indices: new Uint32Array(outIdx),
    };
  }
}

function computeSmoothNormals(pos, indices, weldSeamPairs = []) {
  const norm = new Float32Array(pos.length);
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i] * 3, b = indices[i + 1] * 3, c = indices[i + 2] * 3;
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
    const nx = norm[a] + norm[b], ny = norm[a + 1] + norm[b + 1], nz = norm[a + 2] + norm[b + 2];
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

// ============================================================================
// 3. EXACT ROUNDED-CREASE PRISMATIC CROSS-SECTION
// ============================================================================
function buildFilletedPolygonSampler(corners, radii) {
  const N = corners.length;
  const segs = [];
  let totalLen = 0;
  const trims = [];

  for (let i = 0; i < N; i++) {
    const prev = corners[(i - 1 + N) % N];
    const curr = corners[i];
    const next = corners[(i + 1) % N];
    const vInX = curr[0] - prev[0], vInZ = curr[1] - prev[1];
    const lenIn = Math.hypot(vInX, vInZ);
    const uInX = vInX / lenIn, uInZ = vInZ / lenIn;

    const vOutX = next[0] - curr[0], vOutZ = next[1] - curr[1];
    const lenOut = Math.hypot(vOutX, vOutZ);
    const uOutX = vOutX / lenOut, uOutZ = vOutZ / lenOut;

    const dot = clamp(uInX * uOutX + uInZ * uOutZ, -0.9999, 0.9999);
    const turnAngle = Math.acos(dot);
    const rMax = Math.min(lenIn * 0.46, lenOut * 0.46) / Math.max(1e-4, Math.tan(turnAngle / 2));
    const r = Math.min(radii[i], rMax);
    const tangentDist = r * Math.tan(turnAngle / 2);

    const pStart = [curr[0] - uInX * tangentDist, curr[1] - uInZ * tangentDist];
    const pEnd = [curr[0] + uOutX * tangentDist, curr[1] + uOutZ * tangentDist];

    const cross = uInX * uOutZ - uInZ * uOutX;
    let center = curr, a0 = 0, a1 = 0, arcLen = 0;
    if (r > 1e-5 && turnAngle > 1e-4) {
      const sign = cross >= 0 ? 1 : -1;
      const nInX = -sign * uInZ, nInZ = sign * uInX;
      center = [pStart[0] + nInX * r, pStart[1] + nInZ * r];
      a0 = Math.atan2(pStart[1] - center[1], pStart[0] - center[0]);
      a1 = a0 + sign * turnAngle;
      arcLen = r * turnAngle;
    }
    trims.push({ pStart, pEnd, center, r, a0, a1, arcLen });
  }

  for (let i = 0; i < N; i++) {
    const tCurr = trims[i];
    const tNext = trims[(i + 1) % N];
    if (tCurr.arcLen > 1e-6) {
      segs.push({ type: 'arc', s0: totalLen, len: tCurr.arcLen, ...tCurr });
      totalLen += tCurr.arcLen;
    }
    const dx = tNext.pStart[0] - tCurr.pEnd[0];
    const dz = tNext.pStart[1] - tCurr.pEnd[1];
    const lineLen = Math.hypot(dx, dz);
    if (lineLen > 1e-6) {
      segs.push({ type: 'line', s0: totalLen, len: lineLen, p0: tCurr.pEnd, p1: tNext.pStart });
      totalLen += lineLen;
    }
  }

  function sampleAtFraction(frac) {
    let f = frac % 1;
    if (f < 0) f += 1;
    const target = f * totalLen;
    let seg = segs[segs.length - 1];
    for (let i = 0; i < segs.length; i++) {
      if (target <= segs[i].s0 + segs[i].len + 1e-9) {
        seg = segs[i];
        break;
      }
    }
    const u = clamp((target - seg.s0) / Math.max(1e-9, seg.len), 0, 1);
    if (seg.type === 'line') {
      return [lerp(seg.p0[0], seg.p1[0], u), lerp(seg.p0[1], seg.p1[1], u)];
    }
    const ang = lerp(seg.a0, seg.a1, u);
    return [seg.center[0] + seg.r * Math.cos(ang), seg.center[1] + seg.r * Math.sin(ang)];
  }

  return { totalLen, sampleAtFraction, trims };
}

function buildPrismCrossSection(alpha, yMm) {
  const aEff = Math.max(0.004, alpha);
  const aFb = HALF_W_RECT - CHAMFER_HALF_DL * aEff;
  const aLr = HALF_D_RECT - CHAMFER_HALF_DL * aEff;
  const xWall = HALF_W_RECT + OCT_OUT_DELTA * aEff;
  const zWall = HALF_D_RECT + OCT_OUT_DELTA * aEff;

  const corners = [
    [-aFb, -zWall],
    [-xWall, -aLr],
    [-xWall, +aLr],
    [-aFb, +zWall],
    [+aFb, +zWall],
    [+xWall, +aLr],
    [+xWall, -aLr],
    [+aFb, -zWall],
  ];
  const radii = new Array(8).fill(0.95);
  const poly = buildFilletedPolygonSampler(corners, radii);

  const sCorner0 = S_C1 - CHAMFER_HALF_DL * aEff;
  const corner0MidS = poly.trims[0].arcLen * 0.5;
  const polyOffsetAtS0 = corner0MidS - (sCorner0 / PERIM) * poly.totalLen;

  // Subtle internal liquid cushion ONLY in the middle vertical body
  const midFillEnv = Math.sin(clamp((yMm - Y3D_OCT_BOT) / H_MID, 0, 1) * Math.PI);

  function evalAtS(sDl) {
    const frac = (polyOffsetAtS0 / poly.totalLen) + (sDl / PERIM);
    let [x, z] = poly.sampleAtFraction(frac);

    if (midFillEnv > 0.01) {
      const minCornerDist = Math.min(
        Math.abs(sDl - S_C1), Math.abs(sDl - S_C2),
        Math.abs(sDl - S_C3), Math.abs(sDl - S_C4)
      );
      const creaseHalf = CHAMFER_HALF_DL * aEff + 1.6;
      const flatMask = smoothstep(creaseHalf, creaseHalf + 7.5, minCornerDist);
      if (flatMask > 0) {
        const len = Math.hypot(x, z) || 1;
        const bulge = 0.16 * midFillEnv * flatMask;
        x += (x / len) * bulge;
        z += (z / len) * bulge;
      }
    }

    // Crisp 0.38 mm longitudinal back overlap step where Panel#1 (s in [0..6.0]) laps over Panel#5!
    if (sDl < 6.0) {
      const step = 0.38 * (1 - smoothstep(4.6, 6.0, sDl));
      z -= step;
    }

    return [x, z];
  }

  return { evalAtS, aEff, xWall, zWall };
}

function buildCreaseAlignedSRow(alpha) {
  const aEff = clamp(alpha, 0.035, 1.0);
  const h = CHAMFER_HALF_DL * aEff;
  const stops = [
    0.0,
    S_C1 - h, S_C1 + h,
    S_C2 - h, S_C2 + h,
    S_C3 - h, S_C3 + h,
    S_C4 - h, S_C4 + h,
    PERIM,
  ];
  const counts = [14, 14, 18, 14, 34, 14, 18, 14, 12];
  const sValues = [0.0];
  for (let seg = 0; seg < stops.length - 1; seg++) {
    const s0 = stops[seg], s1 = stops[seg + 1];
    const n = counts[seg];
    const isPanel = (seg % 2 === 0);
    for (let i = 1; i <= n; i++) {
      let t = i / n;
      if (i < n) {
        const tEase = 0.5 - 0.5 * Math.cos(t * Math.PI);
        t = lerp(t, tEase, isPanel ? 0.38 : 0.48);
      }
      sValues.push(lerp(s0, s1, t));
    }
  }
  return sValues;
}

// ============================================================================
// 4. BUILD WATERTIGHT CARTON BODY + HORIZONTAL TOP ROOF + RECESSED BASE
// ============================================================================
function buildCartonBodyAndRoof() {
  const mb = new MeshBuilder('CartonBody', 0);

  const vSpec = [];
  const pushRows = (yDl0, yDl1, steps, includeStart = false) => {
    for (let i = includeStart ? 0 : 1; i <= steps; i++) {
      vSpec.push(lerp(yDl0, yDl1, i / steps));
    }
  };

  vSpec.push(YDL_BASE - 1.25); // Y = 0.000 mm flat standing base perimeter!
  vSpec.push(YDL_BASE - 0.58);
  pushRows(YDL_BASE, YDL_BASE + 2.0, 4, true);
  pushRows(YDL_BASE + 2.0, YDL_OCT_BOT - 2.0, 14);
  pushRows(YDL_OCT_BOT - 2.0, YDL_OCT_BOT + 2.0, 6);
  pushRows(YDL_OCT_BOT + 2.0, YDL_OCT_TOP - 2.0, 20);
  pushRows(YDL_OCT_TOP - 2.0, YDL_OCT_TOP + 2.0, 6);
  pushRows(YDL_OCT_TOP + 2.0, YDL_SHOULDER - 1.5, 14);
  pushRows(YDL_SHOULDER - 1.5, YDL_SHOULDER, 5);

  const nRows = vSpec.length - 1;
  const sTemplate = buildCreaseAlignedSRow(1.0);
  const nCols = sTemplate.length - 1;
  const stride = nCols + 1;

  const topRimVerts = [];
  const botRimVerts = [];

  for (let r = 0; r <= nRows; r++) {
    const yDlRaw = vSpec[r];
    let alpha = 0, y3dBase = 0, bottomInset = 0;

    if (yDlRaw < YDL_BASE) {
      alpha = 0;
      const uBot = clamp((YDL_BASE - yDlRaw) / 1.25, 0, 1);
      y3dBase = 0.88 * (1 - Math.sin(uBot * Math.PI * 0.5));
      bottomInset = 0.88 * (1 - Math.cos(uBot * Math.PI * 0.5));
    } else if (yDlRaw <= YDL_OCT_BOT) {
      alpha = (yDlRaw - YDL_BASE) / (YDL_OCT_BOT - YDL_BASE);
      y3dBase = lerp(0.88, Y3D_OCT_BOT, alpha);
    } else if (yDlRaw <= YDL_OCT_TOP) {
      alpha = 1.0;
      y3dBase = lerp(Y3D_OCT_BOT, Y3D_OCT_TOP, (yDlRaw - YDL_OCT_BOT) / H_MID);
    } else {
      const t = (yDlRaw - YDL_OCT_TOP) / (YDL_SHOULDER - YDL_OCT_TOP);
      alpha = 1.0 - t;
      y3dBase = lerp(Y3D_OCT_TOP, Y3D_ROOF, t);
    }

    const sRow = buildCreaseAlignedSRow(alpha);
    const slice = buildPrismCrossSection(alpha, y3dBase);

    for (let c = 0; c <= nCols; c++) {
      const s = sRow[c];
      let [x, z] = slice.evalAtS(s);
      const y3d = y3dBase;

      if (bottomInset > 0) {
        const len = Math.hypot(x, z) || 1;
        x -= (x / len) * bottomInset;
        z -= (z / len) * bottomInset;
      }

      const vIdx = mb.addVertDL(x, y3d, z, s, yDlRaw);
      if (r === nRows) topRimVerts.push({ vIdx, x, y: y3d, z, s, yDl: yDlRaw });
      if (r === 0) botRimVerts.push({ vIdx, x, y: y3d, z, s, yDl: yDlRaw });
    }
  }

  const backSeamPts = [];
  for (let r = 0; r <= nRows; r++) {
    const p1 = r * stride;
    const p5 = r * stride + nCols;
    backSeamPts.push({
      xOut: mb.pos[p1 * 3] * 1000,
      yOut: mb.pos[p1 * 3 + 1] * 1000,
      zOut: mb.pos[p1 * 3 + 2] * 1000,
      xIn:  mb.pos[p5 * 3] * 1000,
      yIn:  mb.pos[p5 * 3 + 1] * 1000,
      zIn:  mb.pos[p5 * 3 + 2] * 1000,
    });
  }

  for (let r = 0; r < nRows; r++) {
    for (let c = 0; c < nCols; c++) {
      const a = r * stride + c;
      const b = a + 1;
      const d = (r + 1) * stride + c;
      const e = d + 1;
      mb.addQuad(a, b, e, d);
    }
    const p1Bot = r * stride, p1Top = (r + 1) * stride;
    const p5Bot = r * stride + nCols, p5Top = (r + 1) * stride + nCols;
    const sA = mb.addVertDL(mb.pos[p1Bot * 3] * 1000, mb.pos[p1Bot * 3 + 1] * 1000, mb.pos[p1Bot * 3 + 2] * 1000, 0.2, vSpec[r]);
    const sB = mb.addVertDL(mb.pos[p5Bot * 3] * 1000, mb.pos[p5Bot * 3 + 1] * 1000, mb.pos[p5Bot * 3 + 2] * 1000, 0.4, vSpec[r]);
    const sC = mb.addVertDL(mb.pos[p5Top * 3] * 1000, mb.pos[p5Top * 3 + 1] * 1000, mb.pos[p5Top * 3 + 2] * 1000, 0.4, vSpec[r + 1]);
    const sD = mb.addVertDL(mb.pos[p1Top * 3] * 1000, mb.pos[p1Top * 3 + 1] * 1000, mb.pos[p1Top * 3 + 2] * 1000, 0.2, vSpec[r + 1]);
    mb.addQuad(sA, sD, sC, sB);
  }

  buildWatertightHorizontalRoof(mb, topRimVerts);
  buildFoldedBottomSurface(mb, botRimVerts);

  return { mesh: mb.buildSmooth(), backSeamPts };
}

function buildWatertightHorizontalRoof(mb, topRimVerts) {
  function sampleRimAtS(targetS) {
    const sClamped = clamp(targetS, 0, PERIM);
    let lo = 0, hi = topRimVerts.length - 1;
    for (let i = 0; i < topRimVerts.length - 1; i++) {
      if (sClamped >= topRimVerts[i].s && sClamped <= topRimVerts[i + 1].s) {
        lo = i; hi = i + 1; break;
      }
    }
    const p0 = topRimVerts[lo], p1 = topRimVerts[hi];
    const t = Math.abs(p1.s - p0.s) > 1e-6 ? (sClamped - p0.s) / (p1.s - p0.s) : 0;
    return {
      vIdx: t < 0.5 ? p0.vIdx : p1.vIdx,
      x: lerp(p0.x, p1.x, t),
      y: lerp(p0.y, p1.y, t),
      z: lerp(p0.z, p1.z, t),
      s: sClamped,
      yDl: lerp(p0.yDl, p1.yDl, t),
    };
  }

  const xSet = new Set([-HALF_W_RECT, -16.5, -8.5, 0.0, X_BACK_SEAM - 0.04, X_BACK_SEAM + 0.04, 8.5, 16.5, HALF_W_RECT]);
  for (const tv of topRimVerts) {
    if (tv.s >= S_C2 - 0.4 && tv.s <= S_C3 + 0.4) {
      xSet.add(clamp(tv.s - S_FRONT, -HALF_W_RECT, HALF_W_RECT));
    }
  }
  const xCols = Array.from(xSet).sort((a, b) => a - b);
  const nX = xCols.length - 1;
  const fStride = nX + 1;

  function sealXForCol(x) {
    // Clamp seal X to actual left/right rim X at S_LEFT/S_RIGHT so zero overhang exists at corners!
    const leftRimX = sampleRimAtS(S_C2).x;
    const rightRimX = sampleRimAtS(S_C3).x;
    return clamp(x, leftRimX, rightRimX);
  }

  // 1) Front Roof Grid (exact shared vertices along topRimVerts [S_C2 .. S_C3] -> zero corner slivers!)
  const NZ_FRONT = 18;
  const fStart = mb.pos.length / 3;
  for (let rz = 0; rz <= NZ_FRONT; rz++) {
    const uZ = rz / NZ_FRONT;
    for (let cx = 0; cx <= nX; cx++) {
      const x = xCols[cx];
      const rim = sampleRimAtS(S_FRONT + x);
      const sx = sealXForCol(x);
      const px = lerp(rim.x, sx, uZ);
      const py = lerp(rim.y, Y3D_ROOF, uZ);
      const pz = lerp(rim.z, 0.0, uZ);
      mb.addVertDL(px, py, pz, S_FRONT + x, lerp(rim.yDl, YDL_TOP_SEAL, uZ));
    }
  }
  for (let rz = 0; rz < NZ_FRONT; rz++) {
    for (let cx = 0; cx < nX; cx++) {
      const a = fStart + rz * fStride + cx;
      const b = a + 1;
      const d = fStart + (rz + 1) * fStride + cx;
      const e = d + 1;
      mb.addQuad(a, b, e, d);
    }
  }

  // 2) Back Roof Grid (exact shared seal line at rz = 0 and exact topRimVerts at rz = NZ_BACK!)
  const NZ_BACK = 16;
  const bStart = mb.pos.length / 3;
  for (let rz = 0; rz <= NZ_BACK; rz++) {
    const uZ = rz / NZ_BACK;
    for (let cx = 0; cx <= nX; cx++) {
      const x = xCols[cx];
      const sx = sealXForCol(x);
      const isPanel1 = x <= X_BACK_SEAM;
      const rimS = isPanel1
        ? clamp(X_BACK_SEAM - x, 0, S_C1)
        : clamp(PERIM - (x - X_BACK_SEAM), S_C4, PERIM);
      const rim = sampleRimAtS(rimS);

      const px = lerp(sx, rim.x, uZ);
      const stepY = isPanel1 ? 0.34 * smoothstep(-3.0, -0.5, x) * smoothstep(0.0, 0.14, uZ) * (1 - smoothstep(0.88, 1.0, uZ)) : 0.0;
      const py = lerp(Y3D_ROOF, rim.y, uZ) + stepY;
      const pz = lerp(0.0, rim.z, uZ);
      mb.addVertDL(px, py, pz, rimS, lerp(YDL_TOP_SEAL, rim.yDl, uZ));
    }
  }
  for (let rz = 0; rz < NZ_BACK; rz++) {
    for (let cx = 0; cx < nX; cx++) {
      const a = bStart + rz * fStride + cx;
      const b = a + 1;
      const d = bStart + (rz + 1) * fStride + cx;
      const e = d + 1;
      mb.addQuad(a, b, e, d);
    }
  }

  // 3) Left (-X) & Right (+X) Side Shoulder Closure Fans (watertight join along [S_C1..S_C2] and [S_C3..S_C4])
  function capSideShoulder(sStart, sEnd, xSign) {
    const N = 22;
    const sx = sealXForCol(xSign * HALF_W_RECT);
    const centerIdx = mb.addVertDL(sx, Y3D_ROOF, 0.0, xSign < 0 ? S_LEFT : S_RIGHT, YDL_TOP_SEAL);
    let prevIdx = -1;
    for (let i = 0; i <= N; i++) {
      const s = lerp(sStart, sEnd, i / N);
      const rim = sampleRimAtS(s);
      const idx = mb.addVertDL(rim.x, rim.y, rim.z, s, rim.yDl);
      if (i > 0) {
        if (xSign < 0) mb.addTri(centerIdx, prevIdx, idx);
        else mb.addTri(centerIdx, idx, prevIdx);
      }
      prevIdx = idx;
    }
  }
  capSideShoulder(S_C1, S_C2, -1);
  capSideShoulder(S_C3, S_C4, +1);
}

function buildFoldedBottomSurface(mb, botRimVerts) {
  void botRimVerts;
  const NX = 26, NZ = 24;
  const bStart = mb.pos.length / 3;
  const stride = NX + 1;

  for (let rz = 0; rz <= NZ; rz++) {
    const vZ = rz / NZ;
    const zBase = lerp(-HALF_D_RECT + 0.88, HALF_D_RECT - 0.88, vZ);
    for (let cx = 0; cx <= NX; cx++) {
      const uX = cx / NX;
      const xBase = lerp(-HALF_W_RECT + 0.88, HALF_W_RECT - 0.88, uX);

      const dxEdge = HALF_W_RECT - 0.88 - Math.abs(xBase);
      const dzEdge = HALF_D_RECT - 0.88 - Math.abs(zBase);
      const dEdge = Math.max(0, Math.min(dxEdge, dzEdge));
      const innerMask = smoothstep(0.4, 4.0, dEdge);

      let y = 0.95 * smoothstep(0, 4.8, dEdge);

      const inLeftTri = (HALF_W_RECT - Math.abs(xBase)) <= (HALF_D_RECT - Math.abs(zBase)) + 0.4 && xBase < 0;
      const inRightTri = (HALF_W_RECT - Math.abs(xBase)) <= (HALF_D_RECT - Math.abs(zBase)) + 0.4 && xBase > 0;
      if (inLeftTri || inRightTri) y -= 0.26 * innerMask;
      if (zBase >= -8.0 && zBase <= 0.2) {
        y -= 0.20 * innerMask * smoothstep(-8.2, -7.4, zBase) * (1 - smoothstep(-0.3, 0.4, zBase));
      }
      y = Math.max(0.0, y);

      let xDl, yDl;
      if (inLeftTri) {
        const depthIn = clamp((HALF_W_RECT + xBase) / HALF_D_RECT, 0, 1);
        xDl = S_LEFT + zBase;
        yDl = lerp(YDL_BASE, YDL_BOT_FIN, depthIn);
      } else if (inRightTri) {
        const depthIn = clamp((HALF_W_RECT - xBase) / HALF_D_RECT, 0, 1);
        xDl = S_RIGHT - zBase;
        yDl = lerp(YDL_BASE, YDL_BOT_FIN, depthIn);
      } else if (zBase >= 0) {
        xDl = S_FRONT + xBase;
        yDl = lerp(YDL_BOT_FIN, YDL_BASE, zBase / HALF_D_RECT);
      } else {
        const isP1 = xBase <= X_BACK_SEAM;
        xDl = isP1 ? clamp(X_BACK_SEAM - xBase, 0, S_C1) : clamp(PERIM - (xBase - X_BACK_SEAM), S_C4, PERIM);
        yDl = lerp(YDL_BOT_FIN, YDL_BASE, -zBase / HALF_D_RECT);
      }

      mb.addVertDL(xBase, y, zBase, xDl, yDl);
    }
  }
  for (let rz = 0; rz < NZ; rz++) {
    for (let cx = 0; cx < NX; cx++) {
      const a = bStart + rz * stride + cx;
      const b = a + 1;
      const d = bStart + (rz + 1) * stride + cx;
      const e = d + 1;
      mb.addQuad(a, b, e, d);
    }
  }
}

// ============================================================================
// 5. TOP FOLDED TRANSVERSE FIN + CRISP 4-PLY SIDE EAR FLAPS + 8MM FIN RIBBON
// ============================================================================
function buildTopFinAndSideEars(backSeamPts) {
  const mbCarton = new MeshBuilder('CartonTopFinAndEars', 0);
  const mbEdge = new MeshBuilder('CartonCutEdges', 1);

  const FIN_W = 8.000;
  const EAR_DROP = HALF_D_RECT; // Exact 24.250 mm side ear fold drop!

  // 5A. Top Transverse Folded Fin across the horizontal roof (Z: +0.16 -> -8.00 mm)
  {
    const NX = 44, NZ = 8;
    const stride = NX + 1;
    const topStart = mbCarton.pos.length / 3;
    const xMin = -HALF_W_RECT + 0.15, xMax = HALF_W_RECT - 0.15;

    for (let rz = 0; rz <= NZ; rz++) {
      const v = rz / NZ;
      for (let cx = 0; cx <= NX; cx++) {
        const x = lerp(xMin, xMax, cx / NX);
        const z = lerp(0.16, -FIN_W, v);
        const y = (Y3D_ROOF - 0.10) + 0.58 * smoothstep(0.0, 0.22, v);

        const xDl = S_FRONT + clamp(x, -HALF_W_RECT, HALF_W_RECT);
        const yDl = lerp(YDL_TOP_SEAL + 0.20, YDL_TOP_EDGE - 0.55, v);
        mbCarton.addVertDL(x, y, z, xDl, yDl);
      }
    }
    for (let rz = 0; rz < NZ; rz++) {
      for (let cx = 0; cx < NX; cx++) {
        const a = topStart + rz * stride + cx;
        const b = a + 1;
        const d = topStart + (rz + 1) * stride + cx;
        const e = d + 1;
        mbCarton.addQuad(a, b, e, d);
      }
    }

    // Crisp vertical raw cut step at Z = -8.00 mm down onto the Back roof!
    const edgeStart = mbEdge.pos.length / 3;
    for (let cx = 0; cx <= NX; cx++) {
      const x = lerp(xMin, xMax, cx / NX);
      mbEdge.addVert(x, Y3D_ROOF + 0.48, -FIN_W, cx / NX, 0);
      mbEdge.addVert(x, Y3D_ROOF - 0.08, -FIN_W, cx / NX, 1);
    }
    for (let cx = 0; cx < NX; cx++) {
      const a = edgeStart + cx * 2;
      mbEdge.addQuad(a, a + 2, a + 3, a + 1);
    }
  }

  // 5A-2. Crisp Longitudinal Back Overlap Raw-Cut Edge (`Panel#1` overlapping `Panel#5` at X = +3.00 mm)
  if (backSeamPts && backSeamPts.length > 1) {
    const s0 = mbEdge.pos.length / 3;
    for (let i = 0; i < backSeamPts.length; i++) {
      const p = backSeamPts[i];
      // Angled 45-deg raw duplex paperboard edge so it catches realistic shadow/rim in Back View (`crop330-back-top.png`)!
      mbEdge.addVert(p.xOut, p.yOut, p.zOut - 0.04, 0, i / (backSeamPts.length - 1));
      mbEdge.addVert(p.xIn + 0.24, p.yIn, p.zIn + 0.04, 1, i / (backSeamPts.length - 1));
    }
    for (let i = 0; i < backSeamPts.length - 1; i++) {
      const a = s0 + i * 2;
      // Normal points (+X, 0, -Z) -> visible from both Back (-Z) and Right (+X)!
      mbEdge.addQuad(a, a + 2, a + 3, a + 1);
    }

    // Back roof overlap edge from Z = -8.00 mm to Z = -HALF_D_RECT
    const r0 = mbEdge.pos.length / 3;
    const NR_BACK = 10;
    for (let i = 0; i <= NR_BACK; i++) {
      const u = i / NR_BACK;
      const z = lerp(-FIN_W, -HALF_D_RECT + 0.25, u);
      const h = 0.34 * (1 - smoothstep(0.82, 1.0, u));
      mbEdge.addVert(X_BACK_SEAM, Y3D_ROOF + h, z, 0, u);
      mbEdge.addVert(X_BACK_SEAM + 0.20, Y3D_ROOF - 0.02, z, 1, u);
    }
    for (let i = 0; i < NR_BACK; i++) {
      const a = r0 + i * 2;
      mbEdge.addQuad(a, a + 1, a + 3, a + 2);
    }
  }

  // 5B. Left (-X, Panel#2) & Right (+X, Panel#4) Folded Triangular Side Ears + 8.00 mm Vertical Fin Ribbon
  function buildSingleSideEar(xSign) {
    const isLeft = xSign < 0;
    function sideWallAbsX(y3d) {
      const t = clamp((Y3D_ROOF - y3d) / (Y3D_ROOF - Y3D_OCT_TOP), 0, 1);
      return HALF_W_RECT + OCT_OUT_DELTA * t;
    }

    const N_DROP = 26, N_Z = 26;
    const stride = N_Z + 1;
    const earStart = mbCarton.pos.length / 3;
    const leftEdgePts = [], rightEdgePts = [];

    for (let r = 0; r <= N_DROP; r++) {
      let dMm, standOff, liftY;
      if (r <= 6) {
        // True 180-deg roof-to-side-wall fold hinge: starts seated -0.60 mm inside roof (Y3D_ROOF - 0.08),
        // arches smoothly up (+0.32 mm) over the shoulder corner, and wraps down onto the side wall (+0.72 mm)!
        const uH = r / 6;
        const ang = uH * Math.PI; // 0 (seated in roof) -> PI/2 (top of fold) -> PI (side wall)
        dMm = Math.max(0, (uH - 0.35) / 0.65) * 0.85;
        liftY = -0.08 * (1 - uH) + 0.34 * Math.sin(ang);
        standOff = lerp(-0.60, 0.72, 0.5 - 0.5 * Math.cos(ang));
      } else {
        const u = (r - 6) / (N_DROP - 6);
        dMm = lerp(0.85, EAR_DROP - 0.45, u);
        liftY = 0;
        standOff = 0.72 + 0.30 * Math.pow(u, 1.25);
      }

      const y3d = Y3D_ROOF - dMm + liftY;
      const halfSpanZ = Math.max(0.40, HALF_D_RECT - dMm - 0.40);
      const xOut = xSign * (sideWallAbsX(Y3D_ROOF - dMm) + standOff);

      for (let cz = 0; cz <= N_Z; cz++) {
        const z = lerp(-halfSpanZ, +halfSpanZ, cz / N_Z);
        let xDl, yDl;
        if (isLeft) {
          xDl = z >= 0 ? (S_C2 - dMm) : (S_C1 + dMm);
          yDl = YDL_TOP_SEAL - Math.abs(z);
        } else {
          xDl = z >= 0 ? (S_C3 + dMm) : (S_C4 - dMm);
          yDl = YDL_TOP_SEAL - Math.abs(z);
        }
        mbCarton.addVertDL(xOut, y3d, z, xDl, yDl);
        if (cz === 0) leftEdgePts.push({ x: xOut, y: y3d, z, xDl, yDl });
        if (cz === N_Z) rightEdgePts.push({ x: xOut, y: y3d, z, xDl, yDl });
      }
    }

    for (let r = 0; r < N_DROP; r++) {
      for (let cz = 0; cz < N_Z; cz++) {
        const a = earStart + r * stride + cz;
        const b = a + 1;
        const d = earStart + (r + 1) * stride + cz;
        const e = d + 1;
        if (xSign > 0) mbCarton.addQuad(a, b, e, d);
        else mbCarton.addQuad(a, d, e, b);
      }
    }

    // 180-deg folded laminate diagonal creases (`Carton` material, auto-oriented outward!)
    function emitFoldedEarDiagonal(pts, zOutSign) {
      const s0 = mbCarton.pos.length / 3;
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        const xWallIn = xSign * (sideWallAbsX(Math.min(Y3D_ROOF, p.y)) - 0.04);
        const xMid = lerp(p.x, xWallIn, 0.5);
        mbCarton.addVertDL(p.x, p.y, p.z, p.xDl, p.yDl);
        mbCarton.addVertDL(xMid, p.y - 0.04, p.z + zOutSign * 0.04, p.xDl, p.yDl);
        mbCarton.addVertDL(xWallIn, p.y - 0.02, p.z, p.xDl, p.yDl);
      }
      for (let i = 0; i < pts.length - 1; i++) {
        const a = s0 + i * 3;
        for (let sub = 0; sub < 2; sub++) {
          const v0 = a + sub, v1 = a + sub + 1, v2 = a + 3 + sub, v3 = a + 3 + sub + 1;
          const ax = mbCarton.pos[v0 * 3], ay = mbCarton.pos[v0 * 3 + 1], az = mbCarton.pos[v0 * 3 + 2];
          const bx = mbCarton.pos[v1 * 3] - ax, by = mbCarton.pos[v1 * 3 + 1] - ay, bz = mbCarton.pos[v1 * 3 + 2] - az;
          const cx = mbCarton.pos[v2 * 3] - ax, cy = mbCarton.pos[v2 * 3 + 1] - ay, cz = mbCarton.pos[v2 * 3 + 2] - az;
          const ny = bz * cx - bx * cz;
          const nz = bx * cy - by * cx;
          if (ny < 0 || nz * zOutSign > 0) mbCarton.addQuad(v0, v1, v3, v2);
          else mbCarton.addQuad(v0, v2, v3, v1);
        }
      }
    }
    emitFoldedEarDiagonal(leftEdgePts, -1);
    emitFoldedEarDiagonal(rightEdgePts, +1);

    // Dedicated Crisp Vertical 8.00 mm Top-Fin Ribbon running down center-back of the ear (z in [-8.00 .. +0.20])
    {
      const NR = 24, NC = 10;
      const rStride = NC + 1;
      const ribStart = mbCarton.pos.length / 3;
      const backStepPts = [], botTipPts = [];

      for (let r = 0; r <= NR; r++) {
        let dMm, liftY, baseStand;
        if (r <= 6) {
          const uH = r / 6;
          const ang = uH * Math.PI;
          dMm = Math.max(0, (uH - 0.35) / 0.65) * 0.85;
          liftY = 0.38 * (1 - uH) + 0.24 * Math.sin(ang);
          baseStand = lerp(-0.55, 1.08, 0.5 - 0.5 * Math.cos(ang));
        } else {
          const u = (r - 6) / (NR - 6);
          dMm = lerp(0.85, EAR_DROP, u);
          liftY = 0;
          baseStand = 1.08 + 0.30 * Math.pow(u, 1.25);
        }

        const y3d = Y3D_ROOF - dMm + liftY;
        const wallX = sideWallAbsX(Y3D_ROOF - dMm);
        const zBack = -FIN_W;
        const zFront = 0.20;

        for (let c = 0; c <= NC; c++) {
          const u = c / NC;
          const z = lerp(zBack, zFront, u);
          const mergeFront = (1 - smoothstep(EAR_DROP - 1.85, EAR_DROP - 0.15, dMm)) * smoothstep(0.75, 1.0, u);
          const uEar = clamp((dMm - 0.85) / (EAR_DROP - 1.30), 0, 1);
          const earSurf = 0.72 + 0.30 * Math.pow(uEar, 1.25);
          const stand = lerp(baseStand, earSurf + 0.02, mergeFront);
          const x = xSign * (wallX + stand);

          const xDl = isLeft ? (S_LEFT + dMm * 0.2) : (S_RIGHT - dMm * 0.2);
          const yDl = lerp(YDL_TOP_EDGE - 0.55, YDL_TOP_SEAL + 0.20, u);
          mbCarton.addVertDL(x, y3d, z, xDl, yDl);

          if (c === 0) backStepPts.push({ x, y: y3d, z, wallY: Y3D_ROOF - dMm });
          if (r === NR) botTipPts.push({ x, y: y3d, z, wallY: Y3D_ROOF - dMm });
        }
      }

      for (let r = 0; r < NR; r++) {
        for (let c = 0; c < NC; c++) {
          const a = ribStart + r * rStride + c;
          const b = a + 1;
          const d = ribStart + (r + 1) * rStride + c;
          const e = d + 1;
          if (xSign > 0) mbCarton.addQuad(a, b, e, d);
          else mbCarton.addQuad(a, d, e, b);
        }
      }

      // Vertical raw cut step along z = -8.00 mm (facing -Z)
      {
        const s0 = mbEdge.pos.length / 3;
        const backDiagCrossD = EAR_DROP - FIN_W - 0.40;
        for (let i = 0; i < backStepPts.length; i++) {
          const p = backStepPts[i];
          const dEst = Y3D_ROOF - p.wallY;
          const uEar = clamp((dEst - 0.85) / (EAR_DROP - 1.30), 0, 1);
          const innerStand = dEst < backDiagCrossD ? (0.72 + 0.30 * Math.pow(uEar, 1.25)) : -0.02;
          const xIn = xSign * (sideWallAbsX(p.wallY) + innerStand);
          mbEdge.addVert(p.x, p.y, p.z, 0, i / backStepPts.length);
          mbEdge.addVert(xIn, p.y, p.z, 1, i / backStepPts.length);
        }
        for (let i = 0; i < backStepPts.length - 1; i++) {
          const a = s0 + i * 2;
          const ax = mbEdge.pos[a * 3], ay = mbEdge.pos[a * 3 + 1], az = mbEdge.pos[a * 3 + 2];
          const bx = mbEdge.pos[(a + 1) * 3] - ax, by = mbEdge.pos[(a + 1) * 3 + 1] - ay, bz = mbEdge.pos[(a + 1) * 3 + 2] - az;
          const cx = mbEdge.pos[(a + 2) * 3] - ax, cy = mbEdge.pos[(a + 2) * 3 + 1] - ay, cz = mbEdge.pos[(a + 2) * 3 + 2] - az;
          const nz = bx * cy - by * cx;
          if (nz < 0) mbEdge.addQuad(a, a + 1, a + 3, a + 2);
          else mbEdge.addQuad(a, a + 2, a + 3, a + 1);
        }
      }

      // Horizontal bottom cut tip wall at Y = Y3D_ROOF - 24.250 mm (z in [-8.00 .. +0.20], facing -Y)
      {
        const s0 = mbEdge.pos.length / 3;
        for (let i = 0; i < botTipPts.length; i++) {
          const p = botTipPts[i];
          const xIn = xSign * (sideWallAbsX(p.wallY) - 0.02);
          mbEdge.addVert(p.x, p.y, p.z, i / botTipPts.length, 0);
          mbEdge.addVert(xIn, p.y, p.z, i / botTipPts.length, 1);
        }
        for (let i = 0; i < botTipPts.length - 1; i++) {
          const a = s0 + i * 2;
          const ax = mbEdge.pos[a * 3], ay = mbEdge.pos[a * 3 + 1], az = mbEdge.pos[a * 3 + 2];
          const bx = mbEdge.pos[(a + 1) * 3] - ax, by = mbEdge.pos[(a + 1) * 3 + 1] - ay, bz = mbEdge.pos[(a + 1) * 3 + 2] - az;
          const cx = mbEdge.pos[(a + 2) * 3] - ax, cy = mbEdge.pos[(a + 2) * 3 + 1] - ay, cz = mbEdge.pos[(a + 2) * 3 + 2] - az;
          const ny = bz * cx - bx * cz;
          if (ny < 0) mbEdge.addQuad(a, a + 1, a + 3, a + 2);
          else mbEdge.addQuad(a, a + 2, a + 3, a + 1);
        }
      }
    }
  }

  buildSingleSideEar(-1);
  buildSingleSideEar(+1);

  return [mbCarton.buildAutoSmoothIndexed(48), mbEdge.buildAutoSmoothIndexed(35)];
}

// ============================================================================
// 6. DREAMCAP™ 26 PRO + PLH25 HoE OVER-THE-EDGE SADDLE FLANGE & RECESSED POCKET
// ============================================================================
function buildDreamCap26Pro() {
  const mb = new MeshBuilder('DreamCap26Pro', 2);

  // --------------------------------------------------------------------------
  // 6A. Exact Over-The-Edge (`PLH25 HoE`) Saddle Flange + Polar-Arc U-Bib + Recessed Spout Pocket
  // --------------------------------------------------------------------------
  const Z_FLANGE_REAR = 0.22;
  const THETA_WALL = Math.atan2(OCT_OUT_DELTA, H_TRANS); // 9.837 deg front panel outward slope
  const DELTA_BEND = Math.PI * 0.5 - THETA_WALL;         // 80.163 deg bend over shoulder
  const R_BEND = 0.85;
  const TAN_HALF = Math.tan(DELTA_BEND * 0.5);
  const Z_BEND_START = HALF_D_RECT - R_BEND * TAN_HALF;
  const L_ROOF = Z_BEND_START - Z_FLANGE_REAR;
  const L_BEND = R_BEND * DELTA_BEND;
  const S_SHOULDER_MID = L_ROOF + L_BEND * 0.52;
  const T_FLANGE = 0.80; // Dead-flat 0.80 mm roof flange -> straight horizontal top silhouette in Front View!

  function evalCartonCarrier(s) {
    if (s <= L_ROOF) {
      return { y: Y3D_ROOF, z: Z_FLANGE_REAR + s, ny: 1.0, nz: 0.0 };
    }
    if (s <= L_ROOF + L_BEND) {
      const beta = (s - L_ROOF) / R_BEND;
      const yc = Y3D_ROOF - R_BEND;
      const zc = Z_BEND_START;
      return {
        y: yc + R_BEND * Math.cos(beta),
        z: zc + R_BEND * Math.sin(beta),
        ny: Math.cos(beta),
        nz: Math.sin(beta),
      };
    }
    const d = s - (L_ROOF + L_BEND);
    const yEnd = (Y3D_ROOF - R_BEND) + R_BEND * Math.cos(DELTA_BEND);
    const zEnd = Z_BEND_START + R_BEND * Math.sin(DELTA_BEND);
    return {
      y: yEnd - d * Math.cos(THETA_WALL),
      z: zEnd + d * Math.sin(THETA_WALL),
      ny: Math.sin(THETA_WALL),
      nz: Math.cos(THETA_WALL),
    };
  }

  // Shared radial station mapper `mapWingT(tRaw)` (tRaw in [0..1] -> inner crease to outer bevelled perimeter)
  function evalWingProfile(tRaw) {
    const tMapped = tRaw < 0.72
      ? (tRaw / 0.72) * 0.86
      : lerp(0.86, 1.00, (tRaw - 0.72) / 0.28);
    const bevelU = clamp((tMapped - 0.86) / 0.14, 0, 1);
    const edgeProfile = Math.cos(bevelU * Math.PI * 0.5);
    return { tMapped, edgeProfile };
  }

  const N_RAD_IN = 14;
  const N_RAD_OUT = 14;
  const N_RAD = N_RAD_IN + N_RAD_OUT; // 28 radial rings from center to perimeter!
  const W_POCKET_SHOULDER = 9.15;     // ±9.15 mm = 18.30 mm inner V-pocket width at shoulder
  const W_OUTER_SHOULDER = 16.30;     // ±16.30 mm = 32.60 mm at shoulder (33.00 mm max on roof)

  // PART 1: Horizontal Roof Horseshoe Half (`s in [0 .. S_SHOULDER_MID]`, dead-flat top + front crescent trough)
  {
    const N_COLS = 2 * N_RAD;
    const stride = N_COLS + 1;
    const rStart = mb.pos.length / 3;

    const sRoofRows = [];
    const pushSR = (s0, s1, n, inc0 = false) => {
      for (let i = inc0 ? 0 : 1; i <= n; i++) sRoofRows.push(lerp(s0, s1, i / n));
    };
    pushSR(0.0, 0.9, 4, true);
    pushSR(0.9, L_ROOF - 2.2, 18);
    pushSR(L_ROOF - 2.2, S_SHOULDER_MID, 10);

    for (let rs = 0; rs < sRoofRows.length; rs++) {
      const s = sRoofRows[rs];
      const carrier = evalCartonCarrier(s);
      const rearBevel = smoothstep(0.0, 0.50, s);

      let wOuter;
      if (s < 12.2) {
        const u = clamp(s / 12.2, 0, 1);
        wOuter = lerp(8.35, 16.50, 1 - Math.pow(1 - u, 2.35));
      } else {
        const u = clamp((s - 12.2) / (S_SHOULDER_MID - 12.2), 0, 1);
        wOuter = lerp(16.50, W_OUTER_SHOULDER, u * u);
      }
      const wIn = lerp(4.5, W_POCKET_SHOULDER, smoothstep(2.0, S_SHOULDER_MID, s));
      // Recessed concave crescent right in front of the spout neck (`s in [21.0 .. S_SHOULDER_MID]`, matching crop330-top-34.png!)
      const pocketDepthRoof = -0.82 * smoothstep(21.0, S_SHOULDER_MID, s);

      for (let c = 0; c <= N_COLS; c++) {
        const uSym = (c / N_RAD) - 1.0; // -1 .. +1
        const signX = uSym < 0 ? -1 : 1;
        const absU = Math.abs(uSym);

        let absX, edgeProfile = 1.0, recess = 0.0;
        if (absU <= 0.5) {
          const tIn = absU / 0.5;
          absX = tIn * wIn;
          recess = pocketDepthRoof * (1 - Math.pow(tIn, 1.8));
        } else {
          const { tMapped, edgeProfile: ep } = evalWingProfile((absU - 0.5) / 0.5);
          absX = lerp(wIn, wOuter, tMapped);
          edgeProfile = ep;
        }

        const x = signX * absX;
        const hTotal = lerp(-0.14, T_FLANGE, edgeProfile * rearBevel) + recess * rearBevel;
        mb.addVert(
          x,
          carrier.y + carrier.ny * hTotal,
          carrier.z + carrier.nz * hTotal,
          c / N_COLS,
          (rs / (sRoofRows.length - 1)) * 0.5
        );
      }
    }

    for (let rs = 0; rs < sRoofRows.length - 1; rs++) {
      for (let c = 0; c < N_COLS; c++) {
        const a = rStart + rs * stride + c;
        const b = a + 1;
        const d = rStart + (rs + 1) * stride + c;
        const e = d + 1;
        mb.addQuad(a, d, e, b);
      }
    }
  }

  // PART 2: Polar-Arc Front U-Bib & Recessed Conical Spout Pocket (`phi in [-PI/2 .. +PI/2]` around `(0, S_SHOULDER_MID)`)
  // Guarantees a 100% smooth circular curve around the entire U-bib tip and inner V-pocket with ZERO flat chords!
  {
    const N_PHI = 64;
    const pStride = N_RAD + 1;
    const pStart = mb.pos.length / 3;
    const DS_INNER_MAX = 9.05;  // Inner recessed V-pocket drop (~8.85 mm vertical on Panel#3)
    const DS_OUTER_MAX = 14.05; // Outer U-bib drop (~13.70 mm vertical on Panel#3)

    for (let ip = 0; ip <= N_PHI; ip++) {
      const phi = lerp(-Math.PI * 0.5, Math.PI * 0.5, ip / N_PHI); // -90 deg (left shoulder) -> 0 (tip) -> +90 deg (right shoulder)
      const sinP = Math.sin(phi);
      const cosP = Math.cos(phi);

      // Smooth parabolic-elliptic U-contours with horizontal tangent at phi = 0!
      const xInEnd = W_POCKET_SHOULDER * sinP * (1 - 0.14 * cosP * cosP);
      const dsInEnd = DS_INNER_MAX * cosP;

      const xOutEnd = W_OUTER_SHOULDER * sinP * (1 - 0.18 * cosP * cosP);
      const dsOutEnd = DS_OUTER_MAX * cosP;

      for (let ir = 0; ir <= N_RAD; ir++) {
        const uRad = ir / N_RAD; // 0 at (0, S_SHOULDER_MID), 0.5 at inner V-pocket ridge, 1.0 at outer U-bib perimeter
        let x, ds, edgeProfile = 1.0, recess = 0.0;

        if (uRad <= 0.5) {
          const tIn = uRad / 0.5;
          x = tIn * xInEnd;
          ds = tIn * dsInEnd;
          // Recessed conical pocket: -0.82 mm at center shoulder (tIn=0), rising smoothly to 0.00 mm at the V-ridge (tIn=1)!
          // Produces the exact straight horizontal top line + crisp bright V-ridge + shaded grey pocket in crop330-front-top.png!
          recess = -0.82 * (1 - Math.pow(tIn, 1.65));
        } else {
          const { tMapped, edgeProfile: ep } = evalWingProfile((uRad - 0.5) / 0.5);
          x = lerp(xInEnd, xOutEnd, tMapped);
          ds = lerp(dsInEnd, dsOutEnd, tMapped);
          edgeProfile = ep;
        }

        const carrier = evalCartonCarrier(S_SHOULDER_MID + ds);
        const hTotal = lerp(-0.14, T_FLANGE, edgeProfile) + recess;
        mb.addVert(
          x,
          carrier.y + carrier.ny * hTotal,
          carrier.z + carrier.nz * hTotal,
          ip / N_PHI,
          0.5 + uRad * 0.5
        );
      }
    }

    for (let ip = 0; ip < N_PHI; ip++) {
      for (let ir = 0; ir < N_RAD; ir++) {
        const a = pStart + ip * pStride + ir;
        const b = a + 1;
        const d = pStart + (ip + 1) * pStride + ir;
        const e = d + 1;
        if (ir === 0) {
          // Center fan triangles around (0, S_SHOULDER_MID)
          mb.addTri(a, b, e);
        } else {
          mb.addQuad(a, b, e, d);
        }
      }
    }
  }

  // --------------------------------------------------------------------------
  // 6B. Tilted 32-Rib DreamCap™ 26 Pro Closure (6.0° Forward Tilt toward +Z)
  // --------------------------------------------------------------------------
  const capOriginX = 0.0;
  const capOriginY = Y3D_ROOF + 0.78;
  const capOriginZ = 12.40;
  const TILT_RAD = (6.0 * Math.PI) / 180; // Exact 6.0 deg forward tilt measured in Side View!
  // Local +y_cap tilts forward (+Z): uY = cos(tilt), uZ = +sin(tilt)
  // Local +z_cap points forward (+Z) tilted slightly down (-Y): fY = -sin(tilt), fZ = cos(tilt)
  const uY = Math.cos(TILT_RAD), uZ = Math.sin(TILT_RAD);
  const fY = -Math.sin(TILT_RAD), fZ = Math.cos(TILT_RAD);

  function addCapVert(lx, ly, lz, u = 0.5, v = 0.5) {
    const wx = capOriginX + lx;
    const wy = capOriginY + ly * uY + lz * fY;
    const wz = capOriginZ + ly * uZ + lz * fZ;
    return mb.addVert(wx, wy, wz, u, v);
  }

  const N_CIRC = 384; // 12 columns per spline for 32 crisp vertical grip ribs!

  // Inner Spout Neck Cylinder (sinks -1.8 mm down into the sculpted flange dome so zero gap exists at any tilt!)
  {
    const sStart = mb.pos.length / 3;
    const stride = N_CIRC + 1;
    const spoutRows = [
      { y: -1.80, r: 11.28, lugs: false },
      { y: 0.40,  r: 11.28, lugs: true },
      { y: 1.85,  r: 11.28, lugs: true },
      { y: 1.92,  r: 11.05, lugs: false },
      { y: 13.60, r: 11.05, lugs: false },
    ];
    for (let r = 0; r < spoutRows.length; r++) {
      const spec = spoutRows[r];
      for (let c = 0; c <= N_CIRC; c++) {
        const phi = (c / N_CIRC) * Math.PI * 2; // phi = 0 is +Z (Front), phi = PI is -Z (Back)
        const lug = spec.lugs ? 0.32 * smoothstep(0.25, 0.40, Math.cos(phi * 3)) : 0;
        const rad = spec.r + lug;
        addCapVert(rad * Math.sin(phi), spec.y, rad * Math.cos(phi), c / N_CIRC, r / 4);
      }
      mb.seamPairs.push([sStart + r * stride, sStart + r * stride + N_CIRC]);
    }
    for (let r = 0; r < spoutRows.length - 1; r++) {
      for (let c = 0; c < N_CIRC; c++) {
        const a = sStart + r * stride + c;
        const b = a + 1;
        const d = sStart + (r + 1) * stride + c;
        const e = d + 1;
        mb.addQuad(a, b, e, d);
      }
    }
  }

  // Watertight ring shell helper (strictly monotonic rings — zero degenerate zero-area quads!)
  function buildCrispRingShell(yBotFn, yTopFn, rEvalFn, nY = 6) {
    const start = mb.pos.length / 3;
    const stride = N_CIRC + 1;
    const vSteps = [{ mode: 'inBot' }];
    for (let i = 0; i <= nY; i++) vSteps.push({ mode: 'wall', t: i / nY });
    vSteps.push({ mode: 'inTop' });

    for (let r = 0; r < vSteps.length; r++) {
      const step = vSteps[r];
      for (let c = 0; c <= N_CIRC; c++) {
        const phi = (c / N_CIRC) * Math.PI * 2;
        const yB = yBotFn(phi), yT = yTopFn(phi);
        let y, rad;
        if (step.mode === 'inBot')     { y = yB; rad = 11.05; }
        else if (step.mode === 'wall') { y = lerp(yB, yT, step.t); rad = rEvalFn(phi, step.t); }
        else                           { y = yT; rad = 11.05; }
        addCapVert(rad * Math.sin(phi), y, rad * Math.cos(phi), c / N_CIRC, r / (vSteps.length - 1));
      }
      mb.seamPairs.push([start + r * stride, start + r * stride + N_CIRC]);
    }
    for (let r = 0; r < vSteps.length - 1; r++) {
      for (let c = 0; c < N_CIRC; c++) {
        const a = start + r * stride + c;
        const b = a + 1;
        const d = start + (r + 1) * stride + c;
        const e = d + 1;
        mb.addQuad(a, b, e, d);
      }
    }
  }

  // 1) Lower Smooth Snap-Retaining Collar (y = 1.85 .. 3.38 mm, with periodic bottom mold notches)
  buildCrispRingShell(
    (phi) => 1.85 + 0.30 * smoothstep(0.35, 0.48, Math.cos(phi * 4 + 0.4)),
    () => 3.38,
    (phi, t) => {
      const bevel = 1 - 0.08 * (1 - smoothstep(0.0, 0.18, t)) - 0.06 * smoothstep(0.84, 1.0, t);
      return 13.08 * bevel;
    },
    4
  );

  // 2) Signature Stepped M-Profile Rear Cam & Tether Arch (`crop330-side-top.png` & `crop330-back-top.png`!)
  function rearDreamCapArchLift(phi) {
    const dBack = Math.abs(((phi - Math.PI + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
    const archOuter = 1.02; // ~58.4 deg from -Z: sleek 42-deg diagonal side ramp!
    if (dBack >= archOuter) return 0.0;
    const archPeak = 0.35;  // ~20.0 deg from -Z: peak of diagonal cam ramp (+5.45 mm)!
    if (dBack >= archPeak) {
      const u = 1 - (dBack - archPeak) / (archOuter - archPeak);
      return 5.45 * (u * u * (3 - 2 * u));
    }
    const stepDown = smoothstep(0.29, 0.34, dBack);
    return lerp(2.65, 5.45, stepDown);
  }

  // 3) Lower 32-Rib Tamper-Evident Band (y = 3.92 .. 8.05 + rearDreamCapArchLift(phi))
  buildCrispRingShell(
    () => 3.92,
    (phi) => 8.05 + rearDreamCapArchLift(phi),
    (phi, t) => {
      const railMask = (1 - smoothstep(0.11, 0.15, t)) + smoothstep(0.86, 0.90, t);
      // Subtle horizontal step ring near lower third (visible at y=640 in crop330-front-top.png!)
      const midGroove = (1 - smoothstep(0.24, 0.28, Math.abs(t - 0.28))) * 0.14;
      const rib = 0.40 * smoothstep(0.04, 0.22, Math.cos(phi * 32));
      return 12.82 - midGroove + Math.max(rib, 0.34 * clamp(railMask, 0, 1));
    },
    10
  );

  // 4) Frangible Tamper Bridges across both slits
  function addTamperBridges(count, y0Fn, y1Fn, phaseOffset = 0) {
    for (let i = 0; i < count; i++) {
      const phiC = (i / count) * Math.PI * 2 + phaseOffset;
      const dPhi = 0.022;
      const y0 = y0Fn(phiC) - 0.04, y1 = y1Fn(phiC) + 0.04;
      const rIn = 11.05, rOut = 12.78;
      const p = [
        [rOut * Math.sin(phiC - dPhi), rOut * Math.cos(phiC - dPhi)],
        [rOut * Math.sin(phiC + dPhi), rOut * Math.cos(phiC + dPhi)],
        [rIn * Math.sin(phiC + dPhi),  rIn * Math.cos(phiC + dPhi)],
        [rIn * Math.sin(phiC - dPhi),  rIn * Math.cos(phiC - dPhi)],
      ];
      const b0 = mb.pos.length / 3;
      for (const [lx, lz] of p) addCapVert(lx, y0, lz);
      for (const [lx, lz] of p) addCapVert(lx, y1, lz);
      mb.addQuad(b0 + 0, b0 + 1, b0 + 5, b0 + 4);
      mb.addQuad(b0 + 1, b0 + 2, b0 + 6, b0 + 5);
      mb.addQuad(b0 + 3, b0 + 0, b0 + 4, b0 + 7);
    }
  }
  addTamperBridges(12, () => 3.38, () => 3.92, 0.12);
  addTamperBridges(14, (phi) => 8.05 + rearDreamCapArchLift(phi), (phi) => 8.72 + rearDreamCapArchLift(phi), 0.0);

  // 5) Upper 32-Rib Twist Cap + Front Pill Slot + Rear Hinge Pockets + Top Recessed Well
  {
    const cStart = mb.pos.length / 3;
    const stride = N_CIRC + 1;
    const NY_WALL = 16;

    const rows = [{ kind: 'skirtIn' }];
    for (let i = 0; i <= NY_WALL; i++) rows.push({ kind: 'wall', t: i / NY_WALL });
    const lidProfile = [
      [10.25, 15.48],
      [10.15, 15.42],
      [9.62,  14.18],
      [9.52,  14.14],
      [5.20,  14.14],
      [1.38,  14.14],
      [1.15,  14.20],
      [0.82,  14.10],
      [0.00,  14.10],
    ];
    for (let i = 0; i < lidProfile.length; i++) {
      rows.push({ kind: 'lid', rLid: lidProfile[i][0], yLid: lidProfile[i][1], isCenter: i === lidProfile.length - 1 });
    }

    for (let r = 0; r < rows.length; r++) {
      const spec = rows[r];
      for (let c = 0; c <= N_CIRC; c++) {
        const phi = (c / N_CIRC) * Math.PI * 2;
        const archLift = rearDreamCapArchLift(phi);
        const yB = 8.72 + archLift;
        const yT = 15.48;

        let rad, y;
        if (spec.kind === 'skirtIn') {
          rad = 11.05;
          y = yB;
        } else if (spec.kind === 'wall') {
          y = lerp(yB, yT, spec.t);
          // 32 crisp rectangular-top grip splines aligned in phase with lower tamper band!
          let ribH = 0.44 * smoothstep(0.04, 0.22, Math.cos(phi * 32));
          const topBevelT = smoothstep(14.82, 15.48, y);
          ribH *= (1 - 0.85 * topBevelT);
          let rootR = lerp(12.84, 12.35, topBevelT);

          // Front horizontal pill-shaped thumb/lip indicator slot (`crop330-front-top.png`!)
          const dFront = Math.abs(((phi + Math.PI) % (Math.PI * 2)) - Math.PI);
          const inFrontSlot = (1 - smoothstep(0.185, 0.215, dFront))
            * smoothstep(9.95, 10.12, y) * (1 - smoothstep(10.82, 10.98, y));

          // Rear symmetrical hinge blocks & center latch inside |dBack| < 0.30 (`crop330-back-top.png`!)
          const dBack = Math.abs(((phi - Math.PI + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
          const inRearWindow = (1 - smoothstep(0.27, 0.30, dBack)) * (1 - smoothstep(14.55, 14.75, y));
          let rearMod = 0.0;
          if (inRearWindow > 0.01) {
            ribH *= (1 - inRearWindow);
            // Center recess (dBack < 0.08) flanked by two smooth angled hinge blocks (0.09 .. 0.25)
            const centerPocket = 1 - smoothstep(0.07, 0.09, dBack);
            rearMod = -0.55 * centerPocket * inRearWindow + 0.18 * (1 - centerPocket) * inRearWindow;
          }

          rad = rootR + ribH * (1 - 0.95 * inFrontSlot) - 0.32 * inFrontSlot + rearMod;
        } else {
          rad = spec.rLid;
          y = spec.yLid;
        }
        addCapVert(rad * Math.sin(phi), y, rad * Math.cos(phi), c / N_CIRC, r / rows.length);
      }
      mb.seamPairs.push([cStart + r * stride, cStart + r * stride + N_CIRC]);
    }

    for (let r = 0; r < rows.length - 1; r++) {
      const nextIsCenter = rows[r + 1].isCenter;
      for (let c = 0; c < N_CIRC; c++) {
        const a = cStart + r * stride + c;
        const b = a + 1;
        const d = cStart + (r + 1) * stride + c;
        const e = d + 1;
        if (nextIsCenter) mb.addTri(a, b, d);
        else mb.addQuad(a, b, e, d);
      }
    }
  }

  return mb.buildAutoSmoothIndexed(38);
}

// ============================================================================
// 7. HIGH-RES 512x512 DUPLEX PAPERBOARD MICRO-GRAIN NORMAL MAP + EXPORTERS
// ============================================================================
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}

function buildPaperboardNormalMapPng() {
  const SIZE = 128;
  function hash2(ix, iy) {
    let h = (ix * 374761393 + iy * 668265263) ^ 0x5bf03635;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  }
  function smoothNoise(fx, fy, freq) {
    const px = fx * freq, py = fy * freq;
    const ix = Math.floor(px), iy = Math.floor(py);
    const tx = px - ix, ty = py - iy;
    const ux = tx * tx * (3 - 2 * tx), uy = ty * ty * (3 - 2 * ty);
    const wrap = (v) => ((v % freq) + freq) % freq;
    const h = (x, y) => hash2(wrap(x), wrap(y));
    return lerp(lerp(h(ix, iy), h(ix + 1, iy), ux), lerp(h(ix, iy + 1), h(ix + 1, iy + 1), ux), uy);
  }

  const heightField = new Float32Array(SIZE * SIZE);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const u = x / SIZE, v = y / SIZE;
      heightField[y * SIZE + x] =
        0.45 * smoothNoise(u, v, 16) +
        0.35 * smoothNoise(u, v, 32) +
        0.20 * smoothNoise(u, v, 64);
    }
  }

  const raw = Buffer.alloc(SIZE * (1 + SIZE * 3));
  const strength = 0.80;
  for (let y = 0; y < SIZE; y++) {
    const rowOff = y * (1 + SIZE * 3);
    raw[rowOff] = 0;
    const ym = (y - 1 + SIZE) % SIZE, yp = (y + 1) % SIZE;
    for (let x = 0; x < SIZE; x++) {
      const xm = (x - 1 + SIZE) % SIZE, xp = (x + 1) % SIZE;
      const dx = (heightField[y * SIZE + xp] - heightField[y * SIZE + xm]) * strength;
      const dy = (heightField[yp * SIZE + x] - heightField[ym * SIZE + x]) * strength;
      let nx = -dx, ny = -dy, nz = 1.0;
      const l = Math.hypot(nx, ny, nz);
      nx /= l; ny /= l; nz /= l;
      const di = rowOff + 1 + x * 3;
      raw[di]     = Math.round((nx * 0.5 + 0.5) * 255);
      raw[di + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      raw[di + 2] = Math.round((nz * 0.5 + 0.5) * 255);
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(SIZE, 0);
  ihdr.writeUInt32BE(SIZE, 4);
  ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function assembleGlb(parts, normalPngBytes) {
  const chunks = [], bufferViews = [], accessors = [], meshes = [], nodes = [];
  let offset = 0;

  function appendBytes(rawBuf, target) {
    const padLen = Math.ceil(rawBuf.length / 4) * 4;
    const padded = padLen === rawBuf.length ? rawBuf : Buffer.concat([rawBuf, Buffer.alloc(padLen - rawBuf.length)]);
    const viewIndex = bufferViews.length;
    bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: rawBuf.length, ...(target ? { target } : {}) });
    chunks.push(padded);
    offset += padded.length;
    return viewIndex;
  }

  function appendTyped(typedArray, target) {
    return appendBytes(Buffer.from(typedArray.buffer, typedArray.byteOffset, typedArray.byteLength), target);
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

  const normalImgView = appendBytes(normalPngBytes);
  const images = [{ bufferView: normalImgView, mimeType: 'image/png', name: 'PaperboardMicroNormal' }];
  const samplers = [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }];
  const textures = [{ sampler: 0, source: 0, name: 'PaperboardMicroNormalTex' }];

  const materials = [
    {
      name: 'Carton',
      pbrMetallicRoughness: {
        baseColorFactor: [0.985, 0.985, 0.982, 1],
        metallicFactor: 0.0,
        roughnessFactor: 0.42,
      },
      normalTexture: { index: 0, scale: 0.18 },
      extensions: {
        KHR_materials_clearcoat: {
          clearcoatFactor: 0.14,
          clearcoatRoughnessFactor: 0.36,
        },
      },
    },
    {
      name: 'CartonCutEdge',
      pbrMetallicRoughness: {
        baseColorFactor: [0.855, 0.815, 0.755, 1],
        metallicFactor: 0.0,
        roughnessFactor: 0.80,
      },
    },
    {
      name: 'PlasticCap',
      pbrMetallicRoughness: {
        baseColorFactor: [0.968, 0.970, 0.972, 1],
        metallicFactor: 0.0,
        roughnessFactor: 0.28,
      },
      extensions: {
        KHR_materials_clearcoat: {
          clearcoatFactor: 0.18,
          clearcoatRoughnessFactor: 0.22,
        },
      },
    },
  ];

  for (const part of parts) {
    const posView = appendTyped(part.pos, 34962);
    const normView = appendTyped(part.norm, 34962);
    const uvView = appendTyped(part.uv, 34962);
    const idxView = appendTyped(part.indices, 34963);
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
        material: part.materialIndex,
      }],
    });
    nodes.push({ name: part.name, mesh: meshIdx });
  }

  const gltfJson = {
    asset: { version: '2.0', generator: 'LabelLab3D Tetra Prisma 330mL DreamCap 26 Pro Modeler' },
    extensionsUsed: ['KHR_materials_clearcoat'],
    scene: 0,
    scenes: [{ name: 'TetraPrisma_Square_330mL_DreamCap26Pro', nodes: nodes.map((_, i) => i) }],
    nodes, meshes, materials, textures, samplers, images, accessors, bufferViews,
    buffers: [{ byteLength: offset }],
  };

  const jsonBuf = Buffer.from(JSON.stringify(gltfJson), 'utf8');
  const jsonPad = (4 - (jsonBuf.length % 4)) % 4;
  const jsonChunk = jsonPad ? Buffer.concat([jsonBuf, Buffer.alloc(jsonPad, 0x20)]) : jsonBuf;
  const binChunk = Buffer.concat(chunks);

  const totalLen = 12 + 8 + jsonChunk.length + 8 + binChunk.length;
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(totalLen, 8);

  const jHdr = Buffer.alloc(8);
  jHdr.writeUInt32LE(jsonChunk.length, 0);
  jHdr.writeUInt32LE(0x4e4f534a, 4);

  const bHdr = Buffer.alloc(8);
  bHdr.writeUInt32LE(binChunk.length, 0);
  bHdr.writeUInt32LE(0x004e4942, 4);

  return Buffer.concat([header, jHdr, jsonChunk, bHdr, binChunk]);
}

function buildStudioDielineSvg() {
  const Y = (yDl) => (DL_H - yDl).toFixed(2);
  const seg = (x1, y1, x2, y2, cls = 'fold') =>
    `<line class="${cls}" x1="${x1.toFixed(2)}" y1="${Y(y1)}" x2="${x2.toFixed(2)}" y2="${Y(y2)}"/>`;

  const innerFlangePath = [
    `M 109.15 ${Y(182.00)}`,
    `C 109.95 ${Y(181.45)} 110.70 ${Y(180.83)} 111.40 ${Y(180.15)}`,
    `C 115.12 ${Y(176.55)} 117.30 ${Y(171.66)} 117.49 ${Y(166.48)}`,
    `C 117.51 ${Y(165.85)} 117.48 ${Y(165.22)} 117.41 ${Y(164.61)}`,
    `C 116.45 ${Y(156.63)} 111.52 ${Y(149.68)} 104.31 ${Y(146.13)}`,
    `C 102.22 ${Y(145.11)} 99.78 ${Y(145.11)} 97.69 ${Y(146.13)}`,
    `C 90.48 ${Y(149.68)} 85.55 ${Y(156.63)} 84.59 ${Y(164.61)}`,
    `C 84.51 ${Y(165.22)} 84.49 ${Y(165.85)} 84.51 ${Y(166.48)}`,
    `C 84.70 ${Y(171.66)} 86.88 ${Y(176.55)} 90.60 ${Y(180.15)}`,
    `C 91.30 ${Y(180.83)} 92.05 ${Y(181.45)} 92.85 ${Y(182.00)} Z`,
  ].join(' ');

  const corners = [S_C1, S_C2, S_C3, S_C4];
  const parts = [
    '<svg xmlns="http://www.w3.org/2000/svg" width="202" height="190" preserveAspectRatio="none" viewBox="0 0 202 190">',
    '<defs><style>',
    '.cut{fill:none;stroke:#ff0080;stroke-miterlimit:10;stroke-width:0.58px;}',
    '.seal{fill:#ff0080;fill-opacity:0.06;stroke:#ff0080;stroke-opacity:0.45;stroke-dasharray:2.4 1.8;stroke-width:0.42px;}',
    '.fold{fill:none;stroke:#ff0080;stroke-opacity:0.55;stroke-dasharray:2.8 1.8;stroke-width:0.42px;}',
    '.cap{fill:#ff0080;fill-opacity:0.08;stroke:#ff0080;stroke-opacity:0.75;stroke-width:0.50px;}',
    '</style></defs>',
    '<rect class="cut" x="0.29" y="0.29" width="201.42" height="189.42"/>',
    '<rect class="seal" x="196" y="0" width="6" height="190"/>',
    `<polygon class="seal" points="27.75,${Y(157.75)} 52.00,${Y(182.00)} 76.25,${Y(157.75)} 52.00,${Y(133.50)}"/>`,
    `<polygon class="seal" points="125.75,${Y(157.75)} 150.00,${Y(182.00)} 174.25,${Y(157.75)} 150.00,${Y(133.50)}"/>`,
    `<path class="cap" d="${innerFlangePath}"/>`,
    `<circle class="cap" cx="101" cy="${Y(YDL_CAP_HOLE)}" r="12.5"/>`,
    seg(0, YDL_TOP_SEAL, 196, YDL_TOP_SEAL),
    seg(0, YDL_SHOULDER, 196, YDL_SHOULDER),
    seg(0, YDL_BASE, 196, YDL_BASE),
    seg(0, YDL_BOT_FIN, 196, YDL_BOT_FIN),
  ];

  for (const sc of corners) {
    const sL = sc - CHAMFER_HALF_DL, sR = sc + CHAMFER_HALF_DL;
    parts.push(seg(sL, YDL_OCT_BOT, sL, YDL_OCT_TOP));
    parts.push(seg(sR, YDL_OCT_BOT, sR, YDL_OCT_TOP));
    parts.push(seg(sc, YDL_BASE, sL, YDL_OCT_BOT));
    parts.push(seg(sc, YDL_BASE, sR, YDL_OCT_BOT));
    parts.push(seg(sc, YDL_SHOULDER, sL, YDL_OCT_TOP));
    parts.push(seg(sc, YDL_SHOULDER, sR, YDL_OCT_TOP));
  }
  parts.push(seg(27.75, YDL_BASE, 52.00, YDL_BOT_FIN));
  parts.push(seg(76.25, YDL_BASE, 52.00, YDL_BOT_FIN));
  parts.push(seg(125.75, YDL_BASE, 150.00, YDL_BOT_FIN));
  parts.push(seg(174.25, YDL_BASE, 150.00, YDL_BOT_FIN));
  parts.push('</svg>');
  return parts.join('');
}

async function main() {
  console.log('Generating & Draco-compressing Tetra Prisma 300ml (330mL Square PLH25 HoE) for web...');
  const { mesh: cartonBody, backSeamPts } = buildCartonBodyAndRoof();
  const [topFinAndEars, cutEdges] = buildTopFinAndSideEars(backSeamPts);
  const dreamCap = buildDreamCap26Pro();
  const parts = [cartonBody, topFinAndEars, cutEdges, dreamCap];

  console.log('Part triangle & vertex counts:', parts.map((p) => ({
    name: p.name,
    verts: p.pos.length / 3,
    tris: p.indices.length / 3,
  })));

  const normalPng = buildPaperboardNormalMapPng();
  console.log(`Embedded paperboard micro-normal PNG: ${(normalPng.length / 1024).toFixed(1)} KB`);

  const uncompressed = assembleGlb(parts, normalPng);
  console.log(`Uncompressed indexed GLB: ${(uncompressed.length / 1024).toFixed(1)} KB`);

  const packed = await compressDraco(uncompressed, {
    positionBits: 18,
    normalBits: 14,
    uvBits: 16,
    method: 'edgebreaker',
  });

  fs.mkdirSync(path.dirname(OUT_GLB), { recursive: true });
  fs.writeFileSync(OUT_GLB, packed.bytes);
  console.log(`Draco GLB written: ${OUT_GLB} (${(packed.bytes.length / 1024).toFixed(1)} KB, saved ${packed.compression.savedPercent}% vs uncompressed!)`);
  console.log('Draco accuracy proof:', {
    triangles: packed.compression.triangles,
    maxPositionErrorMeters: packed.compression.maxPositionErrorMeters,
    maxNormalAngleDegrees: packed.compression.maxNormalAngleDegrees,
    maxUvErrorAt4096px: packed.compression.maxUvErrorAt4096px,
  });

  fs.mkdirSync(path.dirname(OUT_SVG), { recursive: true });
  fs.writeFileSync(OUT_SVG, buildStudioDielineSvg(), 'utf8');
  console.log(`Dieline SVG written: ${OUT_SVG}`);

  const manifest = {
    id: 'tetra-prisma-330ml',
    src: '/models/cartons/tetra-prisma-330ml.glb',
    poster: '/models/cartons/tetra-prisma-330ml-poster.webp',
    bytes: packed.bytes.length,
    sha256: hash(packed.bytes),
    keyline: 'TPA_330_Sq_PLH25_HOE (Keyline no: 1706)',
    dimensionsMm: {
      baseWidthMm: W_RECT,
      baseDepthMm: D_RECT,
      waistWidthMm: 60.7,
      waistDepthMm: 59.5,
      bodyHeightMm: Number((Y3D_ROOF).toFixed(2)),
      totalHeightMm: 142.09,
      perimeterMm: PERIM,
      capDiameterMm: 26.6,
    },
    materialSlots: {
      label: ['Carton'],
      cap: ['PlasticCap'],
    },
    dieline: {
      widthMm: DL_W,
      heightMm: DL_H,
      guideSrc: '/assets/dielines/tetra-prisma-330ml.svg',
    },
    compression: packed.compression,
  };
  fs.writeFileSync(OUT_MANIFEST, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  console.log(`Manifest written: ${OUT_MANIFEST}`);
}

main().catch((err) => { console.error(err); process.exit(1); });
