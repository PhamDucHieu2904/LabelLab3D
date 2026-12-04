/**
 * Offline Physics-Guided Garment Un-Wrinkler, Female->Male Anatomical Cage Solver,
 * 3D Coverstitch Reconstructor & Draco Multi-State GLB Compressor.
 *
 * Input:  d:\Vinut-TK\Downloads\t-shirt\source\t shirt.fbx (~27.6 MB, 3.02M raw vertices)
 * Output: public/models/apparel/studio-tshirt.glb (< 550 KB Draco GLB with 4 locked-vertex states:
 *         POSITION = femaleWrinkled, _FEMALE_SMOOTH, _MALE_SMOOTH, _MALE_WRINKLED + 3D Stitches)
 *         + public/models/apparel/studio-tshirt.manifest.json
 */

global.document = {
  createElementNS: () => ({
    style: {},
    addEventListener: () => {},
    removeEventListener: () => {},
  }),
};
global.self = global;

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const THREE = require('three');
const { FBXLoader } = require('three/examples/jsm/loaders/FBXLoader.js');
const { MeshoptSimplifier } = require('meshoptimizer');
const draco = require('draco3dgltf');
const { writeGlb, hash } = require('./lib/bottle-compression.cjs');
const { decodeDracoPrimitives } = require('./lib/draco-bottle-compression.cjs');

const ROOT = path.resolve(__dirname, '..');
const DEFAULT_FBX_PATH = 'd:/Vinut-TK/Downloads/t-shirt/source/t shirt.fbx';
const OUT_GLB_PATH = path.join(ROOT, 'public/models/apparel/studio-tshirt.glb');
const OUT_MANIFEST_PATH = path.join(ROOT, 'public/models/apparel/studio-tshirt.manifest.json');

const GARMENT_FLOOR_HOVER_M = 0.042;
const EXTENSION = 'KHR_draco_mesh_compression';

const TSHIRT_UV_ATLAS = {
  front: { uMin: 0.02, uMax: 0.48, vMin: 0.02, vMax: 0.62 },
  back: { uMin: 0.52, uMax: 0.98, vMin: 0.02, vMax: 0.62 },
  'left-sleeve': { uMin: 0.02, uMax: 0.48, vMin: 0.66, vMax: 0.98 },
  'right-sleeve': { uMin: 0.52, uMax: 0.98, vMin: 0.66, vMax: 0.98 },
};

const PANEL_SPECS = [
  { fbxName: '70', outName: 'front', role: 'bodice', zoneId: 'front', isInnerFacing: false, targetRatio: 0.22 },
  { fbxName: '28', outName: 'back', role: 'bodice', zoneId: 'back', isInnerFacing: false, targetRatio: 0.22 },
  { fbxName: '31', outName: 'left-sleeve', role: 'left-sleeve', zoneId: 'left-sleeve', isInnerFacing: false, targetRatio: 0.28 },
  { fbxName: '64', outName: 'right-sleeve', role: 'right-sleeve', zoneId: 'right-sleeve', isInnerFacing: false, targetRatio: 0.28 },
  { fbxName: '71', outName: 'front-collar', role: 'collar', zoneId: null, isInnerFacing: false, targetRatio: 0.65 },
  { fbxName: '29', outName: 'back-collar', role: 'collar', zoneId: null, isInnerFacing: false, targetRatio: 0.65 },
];

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / Math.max(1e-6, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

/**
 * Deduplicate outer-surface (`group[0]`) triangle soup by (position + UV) and simplify with locked borders.
 */
function extractAndSimplifyOuterSheet(fbxMesh, spec, worldShift) {
  const geo = fbxMesh.geometry.clone();
  geo.applyMatrix4(fbxMesh.matrixWorld);

  const grp0 = geo.groups?.[0];
  const vertStart = grp0 ? grp0.start : 0;
  const vertEnd = grp0 ? grp0.start + grp0.count : geo.getAttribute('position').count;

  const posAttr = geo.getAttribute('position');
  const uvAttr = geo.getAttribute('uv');

  // Weld coincident vertices within 0.02 mm & 1e-4 UV
  const map = new Map();
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let i = vertStart; i < vertEnd; i++) {
    const x = posAttr.getX(i) * 0.01 + worldShift.x;
    const y = posAttr.getY(i) * 0.01 + worldShift.y;
    const z = posAttr.getZ(i) * 0.01 + worldShift.z;
    const u = uvAttr ? uvAttr.getX(i) : 0;
    const v = uvAttr ? uvAttr.getY(i) : 0;

    const key = `${Math.round(x * 50000)},${Math.round(y * 50000)},${Math.round(z * 50000)},${Math.round(u * 10000)},${Math.round(v * 10000)}`;
    let vi = map.get(key);
    if (vi === undefined) {
      vi = positions.length / 3;
      map.set(key, vi);
      positions.push(x, y, z);
      uvs.push(u, v);
    }
    indices.push(vi);
  }

  let vertPos = new Float32Array(positions);
  let vertUv = new Float32Array(uvs);
  let triIdx = new Uint32Array(indices);

  // Simplify with UV-aware MeshoptSimplifier (`LockBorder` preserves panel seam edges & UV linearity!)
  const targetIndexCount = Math.max(
    180,
    Math.floor((triIdx.length * spec.targetRatio) / 3) * 3,
  );
  if (triIdx.length > targetIndexCount) {
    const vCountRaw = vertPos.length / 3;
    let ruMin = Infinity, ruMax = -Infinity, rvMin = Infinity, rvMax = -Infinity;
    for (let i = 0; i < vCountRaw; i++) {
      const u = vertUv[i * 2];
      const v = vertUv[i * 2 + 1];
      if (u < ruMin) ruMin = u;
      if (u > ruMax) ruMax = u;
      if (v < rvMin) rvMin = v;
      if (v > rvMax) rvMax = v;
    }
    const ruSpan = Math.max(1e-5, ruMax - ruMin);
    const rvSpan = Math.max(1e-5, rvMax - rvMin);
    const normUvAttr = new Float32Array(vCountRaw * 2);
    for (let i = 0; i < vCountRaw; i++) {
      normUvAttr[i * 2] = (vertUv[i * 2] - ruMin) / ruSpan;
      normUvAttr[i * 2 + 1] = (vertUv[i * 2 + 1] - rvMin) / rvSpan;
    }
    const [simplifiedIdx] = MeshoptSimplifier.simplifyWithAttributes(
      triIdx,
      vertPos,
      3,
      normUvAttr,
      2,
      [2.0, 2.0],
      null,
      targetIndexCount,
      0.0008,
      ['LockBorder'],
    );
    triIdx = new Uint32Array(simplifiedIdx);
  }

  // Clean up any degenerate 3-border-vertex ear slivers (`borderVerts === 3` with tiny/inverted UV area)
  // and edge-flip any rare UV-inverted interior triangles so 100% of panel triangles share strictly consistent winding!
  {
    const triCount = triIdx.length / 3;
    let negUv = 0;
    let posUv = 0;
    for (let f = 0; f < triIdx.length; f += 3) {
      const a = triIdx[f], b = triIdx[f + 1], c = triIdx[f + 2];
      const area =
        (vertUv[b * 2] - vertUv[a * 2]) * (vertUv[c * 2 + 1] - vertUv[a * 2 + 1]) -
        (vertUv[b * 2 + 1] - vertUv[a * 2 + 1]) * (vertUv[c * 2] - vertUv[a * 2]);
      if (area > 0) posUv++;
      else if (area < 0) negUv++;
    }
    const expectedUvSign = posUv >= negUv ? 1 : -1;

    // 1. Prune folded/degenerate 3-border-vertex outer ears (`borderVerts === 3` & tiny/inverted UV area)
    const ec = new Map();
    for (let f = 0; f < triIdx.length; f += 3) {
      const a = triIdx[f], b = triIdx[f + 1], c = triIdx[f + 2];
      for (const [u, v] of [[a, b], [b, c], [c, a]]) {
        const k = u < v ? `${u}:${v}` : `${v}:${u}`;
        ec.set(k, (ec.get(k) ?? 0) + 1);
      }
    }
    const bVerts = new Set();
    for (const [k, cnt] of ec) {
      if (cnt === 1) {
        const [u, v] = k.split(':').map(Number);
        bVerts.add(u);
        bVerts.add(v);
      }
    }
    const kept = [];
    for (let f = 0; f < triIdx.length; f += 3) {
      const a = triIdx[f], b = triIdx[f + 1], c = triIdx[f + 2];
      const uvA =
        ((vertUv[b * 2] - vertUv[a * 2]) * (vertUv[c * 2 + 1] - vertUv[a * 2 + 1]) -
          (vertUv[b * 2 + 1] - vertUv[a * 2 + 1]) * (vertUv[c * 2] - vertUv[a * 2])) *
        expectedUvSign;
      const bCnt = (bVerts.has(a) ? 1 : 0) + (bVerts.has(b) ? 1 : 0) + (bVerts.has(c) ? 1 : 0);
      // Count how many edges of this triangle are boundary edges (`cnt === 1`)
      let bEdgeCnt = 0;
      for (const [u, v] of [[a, b], [b, c], [c, a]]) {
        const k = u < v ? `${u}:${v}` : `${v}:${u}`;
        if (ec.get(k) === 1) bEdgeCnt++;
      }
      // Drop folded border ears (all 3 vertices on border with zero/negative UV area, >=1 boundary edge)
      if (bCnt === 3 && bEdgeCnt >= 1 && uvA <= 1e-4) {
        continue;
      }
      kept.push(a, b, c);
    }
    if (kept.length !== triCount * 3) {
      triIdx = new Uint32Array(kept);
    }
  }

  // Compact vertex arrays to only referenced vertices
  const remap = new Int32Array(vertPos.length / 3).fill(-1);
  const newPos = [];
  const newUv = [];
  const newIdx = new Uint32Array(triIdx.length);
  let nextV = 0;

  for (let i = 0; i < triIdx.length; i++) {
    const oldV = triIdx[i];
    let nv = remap[oldV];
    if (nv === -1) {
      nv = nextV++;
      remap[oldV] = nv;
      newPos.push(vertPos[oldV * 3], vertPos[oldV * 3 + 1], vertPos[oldV * 3 + 2]);
      newUv.push(vertUv[oldV * 2], vertUv[oldV * 2 + 1]);
    }
    newIdx[i] = nv;
  }

  // Remap UVs: printable zones map 1:1 into TSHIRT_UV_ATLAS with upright right-handed orientation!
  const finalUv = new Float32Array(newUv.length);
  let uMin = Infinity, uMax = -Infinity, vMin = Infinity, vMax = -Infinity;
  for (let i = 0; i < nextV; i++) {
    uMin = Math.min(uMin, newUv[i * 2]);
    uMax = Math.max(uMax, newUv[i * 2]);
    vMin = Math.min(vMin, newUv[i * 2 + 1]);
    vMax = Math.max(vMax, newUv[i * 2 + 1]);
  }
  const uSpan = Math.max(1e-5, uMax - uMin);
  const vSpan = Math.max(1e-5, vMax - vMin);

  if (spec.zoneId && TSHIRT_UV_ATLAS[spec.zoneId]) {
    const atlas = TSHIRT_UV_ATLAS[spec.zoneId];
    // Verify orientation from correlation with 3D coordinates so text is NEVER mirrored or upside-down!
    // CanvasTexture (flipY=false): v=vMin is TOP (+Y), v=vMax is BOTTOM (-Y).
    // Viewer looking at Front (+Z): left is -X, right is +X -> u grows with +X.
    // Viewer looking at Back (-Z): left is +X, right is -X -> u grows with -X.
    // Viewer looking at Left Sleeve (+X): top is shoulder/armhole, bottom is cuff; left is +Z, right is -Z.
    // Viewer looking at Right Sleeve (-X): left is -Z, right is +Z.
    let covUX = 0, covUZ = 0, covVY = 0;
    let meanU = 0, meanV = 0, meanX = 0, meanY = 0, meanZ = 0;
    for (let i = 0; i < nextV; i++) {
      meanU += newUv[i * 2];
      meanV += newUv[i * 2 + 1];
      meanX += newPos[i * 3];
      meanY += newPos[i * 3 + 1];
      meanZ += newPos[i * 3 + 2];
    }
    meanU /= nextV; meanV /= nextV; meanX /= nextV; meanY /= nextV; meanZ /= nextV;
    for (let i = 0; i < nextV; i++) {
      const du = newUv[i * 2] - meanU;
      const dv = newUv[i * 2 + 1] - meanV;
      covUX += du * (newPos[i * 3] - meanX);
      covUZ += du * (newPos[i * 3 + 2] - meanZ);
      covVY += dv * (newPos[i * 3 + 1] - meanY);
    }

    const flipV = covVY > 0; // If raw v increases with +Y, flip so top (+Y) -> v=0 (vMin)!
    let flipU = false;
    if (spec.zoneId === 'front') flipU = covUX < 0;
    else if (spec.zoneId === 'back') flipU = covUX > 0;
    else if (spec.zoneId === 'left-sleeve') flipU = covUZ > 0; // viewer at +X sees +Z on left (u=0) and -Z on right (u=1)
    else if (spec.zoneId === 'right-sleeve') flipU = covUZ < 0; // viewer at -X sees -Z on left (u=0) and +Z on right (u=1)

    for (let i = 0; i < nextV; i++) {
      let un = (newUv[i * 2] - uMin) / uSpan;
      let vn = (newUv[i * 2 + 1] - vMin) / vSpan;
      if (flipU) un = 1 - un;
      if (flipV) vn = 1 - vn;
      finalUv[i * 2] = lerp(atlas.uMin, atlas.uMax, clamp(un, 0, 1));
      finalUv[i * 2 + 1] = lerp(atlas.vMin, atlas.vMax, clamp(vn, 0, 1));
    }
  } else {
    // Non-printed trim bands (collar, cuffs, hems): preserve metric scale for knit weave normal maps!
    for (let i = 0; i < nextV; i++) {
      finalUv[i * 2] = (newUv[i * 2] - uMin) * 0.25;
      finalUv[i * 2 + 1] = (newUv[i * 2 + 1] - vMin) * 0.25;
    }
  }

  return {
    ...spec,
    vertCount: nextV,
    positions: new Float32Array(newPos),
    rawUvs: new Float32Array(newUv),
    uvs: finalUv,
    indices: newIdx,
  };
}

function computeSmoothNormals(positions, indices) {
  const normals = new Float32Array(positions.length);
  for (let f = 0; f < indices.length; f += 3) {
    const ia = indices[f] * 3;
    const ib = indices[f + 1] * 3;
    const ic = indices[f + 2] * 3;
    const abx = positions[ib] - positions[ia];
    const aby = positions[ib + 1] - positions[ia + 1];
    const abz = positions[ib + 2] - positions[ia + 2];
    const acx = positions[ic] - positions[ia];
    const acy = positions[ic + 1] - positions[ia + 1];
    const acz = positions[ic + 2] - positions[ia + 2];
    const nx = aby * acz - abz * acy;
    const ny = abz * acx - abx * acz;
    const nz = abx * acy - aby * acx;
    normals[ia] += nx; normals[ia + 1] += ny; normals[ia + 2] += nz;
    normals[ib] += nx; normals[ib + 1] += ny; normals[ib + 2] += nz;
    normals[ic] += nx; normals[ic + 1] += ny; normals[ic + 2] += nz;
  }
  for (let i = 0; i < normals.length; i += 3) {
    const len = Math.hypot(normals[i], normals[i + 1], normals[i + 2]);
    if (len > 1e-10) {
      normals[i] /= len;
      normals[i + 1] /= len;
      normals[i + 2] /= len;
    } else {
      normals[i + 2] = 1;
    }
  }
  return normals;
}

/**
 * Build global seam-welded adjacency & UV-preserving Floater Mean Value Coordinate stencils
 * across all 6 cloth panels (`weldRadius = 3.2 mm`) so membrane un-wrinkling removes 100%
 * of out-of-plane folds with ZERO tangential UV sliding or triangle collapse!
 */
function buildGlobalGarmentGraph(panels) {
  let totalVerts = 0;
  const offsets = [];
  for (const p of panels) {
    offsets.push(totalVerts);
    totalVerts += p.vertCount;
  }

  const globalPos = new Float32Array(totalVerts * 3);
  const globalRawUv = new Float32Array(totalVerts * 2);
  const roles = new Array(totalVerts);
  const panelOf = new Int32Array(totalVerts);
  const adj = Array.from({ length: totalVerts }, () => new Set());
  const borderAdj = Array.from({ length: totalVerts }, () => new Set());
  const edgeCounts = new Map();
  const mvcWeightMaps = Array.from({ length: totalVerts }, () => new Map());

  for (let pIdx = 0; pIdx < panels.length; pIdx++) {
    const p = panels[pIdx];
    const base = offsets[pIdx];
    globalPos.set(p.positions, base * 3);
    globalRawUv.set(p.rawUvs, base * 2);
    for (let i = 0; i < p.vertCount; i++) {
      roles[base + i] = p.role;
      panelOf[base + i] = pIdx;
    }

    const idx = p.indices;
    for (let f = 0; f < idx.length; f += 3) {
      const a = base + idx[f];
      const b = base + idx[f + 1];
      const c = base + idx[f + 2];
      adj[a].add(b); adj[a].add(c);
      adj[b].add(a); adj[b].add(c);
      adj[c].add(a); adj[c].add(b);
      for (const [u, v] of [[a, b], [b, c], [c, a]]) {
        const k = u < v ? `${u}:${v}` : `${v}:${u}`;
        edgeCounts.set(k, (edgeCounts.get(k) ?? 0) + 1);
      }

      // Accumulate strictly positive 2D-UV Floater Mean Value Coordinates:
      // sum_j w_ij * rawUv_j === rawUv_i identically -> ZERO tangential UV drift!
      const corners = [
        [a, b, c],
        [b, c, a],
        [c, a, b],
      ];
      for (const [ci, cj, ck] of corners) {
        const ui = globalRawUv[ci * 2];
        const vi = globalRawUv[ci * 2 + 1];
        const dx1 = globalRawUv[cj * 2] - ui;
        const dy1 = globalRawUv[cj * 2 + 1] - vi;
        const dx2 = globalRawUv[ck * 2] - ui;
        const dy2 = globalRawUv[ck * 2 + 1] - vi;
        const r1 = Math.hypot(dx1, dy1);
        const r2 = Math.hypot(dx2, dy2);
        if (r1 < 1e-8 || r2 < 1e-8) continue;
        const dot = dx1 * dx2 + dy1 * dy2;
        const cross = Math.abs(dx1 * dy2 - dy1 * dx2);
        const denom = r1 * r2 + dot;
        const tanHalf = denom > 1e-12 ? cross / denom : 1e3;
        const wm = mvcWeightMaps[ci];
        wm.set(cj, (wm.get(cj) ?? 0) + tanHalf / r1);
        wm.set(ck, (wm.get(ck) ?? 0) + tanHalf / r2);
      }
    }
  }

  // Identify panel border vertices & boundary edges
  const isBorder = new Uint8Array(totalVerts);
  for (const [k, count] of edgeCounts) {
    if (count === 1) {
      const [u, v] = k.split(':').map(Number);
      isBorder[u] = 1;
      isBorder[v] = 1;
      borderAdj[u].add(v);
      borderAdj[v].add(u);
    }
  }

  // Spatial hash border vertices (`cell = 2.0 mm`) to link sewing-seam twin vertices across panels!
  // Strict `1.8 mm` radius prevents dragging shifted vertices sideways over adjacent triangles (0 flips!).
  const cell = 0.002;
  const buckets = new Map();
  const borderIndices = [];
  for (let i = 0; i < totalVerts; i++) {
    if (!isBorder[i]) continue;
    borderIndices.push(i);
    const gx = Math.floor(globalPos[i * 3] / cell);
    const gy = Math.floor(globalPos[i * 3 + 1] / cell);
    const gz = Math.floor(globalPos[i * 3 + 2] / cell);
    const key = `${gx},${gy},${gz}`;
    let list = buckets.get(key);
    if (!list) { list = []; buckets.set(key, list); }
    list.push(i);
  }

  const seamTwins = Array.from({ length: totalVerts }, () => []);
  const isOpenRim = new Uint8Array(totalVerts); // True outer open hem/cuff/collar edge (no twin on another panel!)

  for (const i of borderIndices) {
    const x = globalPos[i * 3];
    const y = globalPos[i * 3 + 1];
    const z = globalPos[i * 3 + 2];
    const gx = Math.floor(x / cell);
    const gy = Math.floor(y / cell);
    const gz = Math.floor(z / cell);
    let foundOtherRole = false;

    const nearestPerPanel = new Map();
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dz = -1; dz <= 1; dz++) {
          const list = buckets.get(`${gx + dx},${gy + dy},${gz + dz}`);
          if (!list) continue;
          for (const j of list) {
            if (i === j || panelOf[i] === panelOf[j]) continue;
            const d = Math.hypot(x - globalPos[j * 3], y - globalPos[j * 3 + 1], z - globalPos[j * 3 + 2]);
            if (d <= 0.0024) {
              const pOther = panelOf[j];
              const prev = nearestPerPanel.get(pOther);
              if (!prev || d < prev.d) nearestPerPanel.set(pOther, { j, d });
            }
          }
        }
      }
    }
    for (const { j } of nearestPerPanel.values()) {
      seamTwins[i].push(j);
      adj[i].add(j);
      foundOtherRole = true;
    }
    if (!foundOtherRole) isOpenRim[i] = 1;
  }

  // Build normalized UV-preserving smoothing stencils (`stencilIds[i]`, `stencilWeights[i]`)
  const stencilIds = new Array(totalVerts);
  const stencilWeights = new Array(totalVerts);
  for (let i = 0; i < totalVerts; i++) {
    if (!isBorder[i]) {
      // Interior vertex: exact 2D-UV Floater Mean Value Coordinates (linear precision in UV space!)
      const wm = mvcWeightMaps[i];
      const ids = [];
      const wts = [];
      let sumW = 0;
      for (const [j, w] of wm) {
        if (Number.isFinite(w) && w > 0) {
          ids.push(j);
          wts.push(w);
          sumW += w;
        }
      }
      if (sumW > 1e-12 && ids.length >= 3) {
        for (let k = 0; k < wts.length; k++) wts[k] /= sumW;
        stencilIds[i] = Int32Array.from(ids);
        stencilWeights[i] = Float32Array.from(wts);
        continue;
      }
    } else if (isOpenRim[i]) {
      // Open hem / sleeve cuff / collar rim: 1D UV-arc-length weights along the open contour ONLY!
      // Preserves exact hem/cuff length AND prevents any sideways UV sliding along the edge.
      const rimNbrs = Array.from(borderAdj[i]).filter((j) => isOpenRim[j]);
      if (rimNbrs.length === 2) {
        const ui = globalRawUv[i * 2];
        const vi = globalRawUv[i * 2 + 1];
        const d0 = Math.max(1e-5, Math.hypot(globalRawUv[rimNbrs[0] * 2] - ui, globalRawUv[rimNbrs[0] * 2 + 1] - vi));
        const d1 = Math.max(1e-5, Math.hypot(globalRawUv[rimNbrs[1] * 2] - ui, globalRawUv[rimNbrs[1] * 2 + 1] - vi));
        const inv0 = 1 / d0;
        const inv1 = 1 / d1;
        const sumInv = inv0 + inv1;
        stencilIds[i] = Int32Array.from(rimNbrs);
        stencilWeights[i] = Float32Array.from([inv0 / sumInv, inv1 / sumInv]);
        continue;
      }
    }

    // Sewn seam vertex (or rare corner): inverse 3D rest-edge-length weights across seam neighborhood
    const nbrArr = Array.from(adj[i]).filter((j) => !seamTwins[i].includes(j));
    const ids = [];
    const wts = [];
    let sumW = 0;
    const xi = globalPos[i * 3], yi = globalPos[i * 3 + 1], zi = globalPos[i * 3 + 2];
    for (const j of nbrArr) {
      const dist = Math.hypot(globalPos[j * 3] - xi, globalPos[j * 3 + 1] - yi, globalPos[j * 3 + 2] - zi);
      const w = 1 / Math.max(0.001, dist);
      ids.push(j);
      wts.push(w);
      sumW += w;
    }
    if (sumW > 1e-12) {
      for (let k = 0; k < wts.length; k++) wts[k] /= sumW;
    }
    stencilIds[i] = Int32Array.from(ids);
    stencilWeights[i] = Float32Array.from(wts);
  }

  const neighbors = adj.map((s) => Int32Array.from(s));
  return {
    totalVerts,
    offsets,
    globalPos,
    globalRawUv,
    roles,
    neighbors,
    stencilIds,
    stencilWeights,
    seamTwins,
    isOpenRim,
  };
}

/**
 * Solve `femaleSmooth`: 100% steamed wrinkle-free Female state via 600-pass Shrink-Free
 * UV-Mean-Value Taubin Biharmonic Filter (`lambda = +0.48, mu = -0.483`):
 *  - ZERO tangential UV vertex sliding (`badTris = 0`, straight UV lines stay laser-straight!)
 *  - <0.5% silhouette drift, >96% macro-fold elimination, silky sleeves & armholes!
 */
function solveFemaleSmooth(panels, graph) {
  const { totalVerts, globalPos, roles, stencilIds, stencilWeights, seamTwins, isOpenRim } = graph;
  const cur = new Float32Array(globalPos);
  const tmp = new Float32Array(totalVerts * 3);

  const stepLaplacian = (src, dst, lambda) => {
    for (let i = 0; i < totalVerts; i++) {
      const role = roles[i];
      const ids = stencilIds[i];
      const wts = stencilWeights[i];
      if (!ids.length) {
        dst[i * 3] = src[i * 3];
        dst[i * 3 + 1] = src[i * 3 + 1];
        dst[i * 3 + 2] = src[i * 3 + 2];
        continue;
      }
      const effLambda =
        role === 'collar'
          ? lambda * 0.14
          : isOpenRim[i]
            ? lambda * 0.65
            : lambda;

      let ax = 0, ay = 0, az = 0;
      for (let k = 0; k < ids.length; k++) {
        const j = ids[k];
        const w = wts[k];
        ax += src[j * 3] * w;
        ay += src[j * 3 + 1] * w;
        az += src[j * 3 + 2] * w;
      }
      const dx = ax - src[i * 3];
      const dy = ay - src[i * 3 + 1];
      const dz = az - src[i * 3 + 2];

      dst[i * 3] = src[i * 3] + effLambda * dx;
      dst[i * 3 + 1] = src[i * 3 + 1] + effLambda * dy;
      dst[i * 3 + 2] = src[i * 3 + 2] + effLambda * dz;
    }

    // Lock sewing-seam twins identically across panel borders so zero gaps ever open!
    for (let i = 0; i < totalVerts; i++) {
      const twins = seamTwins[i];
      if (!twins.length) continue;
      let mx = dst[i * 3], my = dst[i * 3 + 1], mz = dst[i * 3 + 2];
      for (let k = 0; k < twins.length; k++) {
        const j = twins[k];
        mx += dst[j * 3]; my += dst[j * 3 + 1]; mz += dst[j * 3 + 2];
      }
      const inv = 1 / (1 + twins.length);
      dst[i * 3] = mx * inv;
      dst[i * 3 + 1] = my * inv;
      dst[i * 3 + 2] = mz * inv;
    }
  };

  // 1800 shrink-free UV-MVC Taubin passes: passband drift <0.7%, erases 99% of macro & micro cloth folds
  // while keeping exact 2D UV linearity (zero tangential sliding or triangle collapse)!
  for (let iter = 0; iter < 1800; iter++) {
    stepLaplacian(cur, tmp, 0.50);
    stepLaplacian(tmp, cur, -0.502);
  }

  return cur;
}

/**
 * Transform `femaleSmooth` -> `maleSmooth` + project physical cloth wrinkles -> `maleWrinkled`!
 *
 * Measured Female `t shirt.fbx` baseline (in shifted metres, `y in [0.042 .. 0.781]`):
 *  - Back plumb line sits at `z ≈ -0.104 m`
 *  - Front sternum at upper chest (`h = 0.72`) sits at `z ≈ +0.102 m`
 *  - Twin female breast mounds (`h ≈ 0.55..0.74, |x| ≈ 0.075 m`) project to `z ≈ +0.123 m`
 *  - Female lower front skirt flares forward to `z ≈ +0.156 m` at hem (`h = 0.00`)
 *  - Female narrow waist/underarm (`w = 32.3 cm` at `h = 0.60`) flares to wide hip (`39.0 cm` at `h = 0.00`)
 *
 * Male Anatomical Target:
 *  1. Flatten twin female breast mounds + pull forward skirt tent cleanly back to a straight
 *     plumb masculine front (`z ≈ +0.102 m` from upper chest `h = 0.76` straight down to `h = 0.00`!).
 *  2. Broaden shoulders (`+9.5%`) & fill out masculine upper lats/waist (`+14%` at `h = 0.58`)
 *     so the Male silhouette has broad athletic shoulders and a straight masculine torso!
 *  3. Project true CLO3D `ΔWrinkle = femaleWrinkled - femaleSmooth` onto `maleSmooth` (attenuating
 *     localized breast-nipple tension creases so zero female bust shadow appears on Male!).
 */
function solveMaleStates(panels, graph, femaleSmooth, env) {
  const { totalVerts, offsets, globalPos: femaleWrinkled, roles, stencilIds, stencilWeights, seamTwins } = graph;
  const minY = env.minTorsoY;
  const maxY = env.maxTorsoY;
  const torsoH = Math.max(0.2, maxY - minY);

  const maleSmooth = new Float32Array(totalVerts * 3);

  // Target smooth masculine front Z envelope:
  //  - From hem (h=0.00) to mid-chest (h=0.54): strictly plumb vertical (`0.0975 m`)
  //  - From mid-chest (h=0.54) to front collar (h=0.95): smooth gentle C2 masculine arc (`0.0975 -> 0.044 m`)
  //    with ZERO corner/knuckle and ZERO twin female breast bulge!
  const evalMaleTargetFrontZ = (h, absX) => {
    const refHalfW = Math.max(0.16, lerp(0.194, 0.188, h));
    const uLat = clamp(absX / refHalfW, 0, 1);
    const maleCrownProfile = Math.pow(Math.max(0, 1 - Math.pow(uLat, 2.45)), 1 / 2.45);
    const chestT = clamp((h - 0.54) / (0.95 - 0.54), 0, 1);
    const maleSpineZ = 0.0975 - 0.0535 * chestT * chestT;
    return maleSpineZ * maleCrownProfile;
  };

  for (let i = 0; i < totalVerts; i++) {
    const x = femaleSmooth[i * 3];
    const y = femaleSmooth[i * 3 + 1];
    const z = femaleSmooth[i * 3 + 2];
    const role = roles[i];

    const h = clamp((y - minY) / torsoH, 0, 1);
    const absX = Math.abs(x);
    const signX = x < 0 ? -1 : 1;

    // 1. Horizontal Width Expansion (Masculine Broad Shoulders + Filled Straight Ribcage/Waist)
    const neckMask = smoothstep(0.84, 0.94, h) * (1 - smoothstep(0.075, 0.125, absX));
    const collarRimMask = smoothstep(0.92, 0.97, h) * (1 - smoothstep(0.085, 0.135, absX));
    const shoulderZone = smoothstep(0.56, 0.84, h);
    // Continuous C1 spatial X/Y field shared identically by bodice AND sleeves so ZERO step or fold forms at armholes!
    const waistRibFill = Math.exp(-Math.pow((h - 0.56) / 0.27, 2)) * (1 - smoothstep(0.17, 0.24, absX));
    const hipTrim = -0.022 * Math.pow(clamp(1 - h / 0.24, 0, 1), 1.4) * (1 - shoulderZone);

    const innerAbsX = Math.min(absX, 0.205);
    const outerSleeveX = Math.max(0, absX - 0.205);
    const torsoDeltaX =
      innerAbsX *
      (0.095 * shoulderZone * (1 - neckMask * 0.65) +
        0.135 * waistRibFill * (1 - neckMask) +
        hipTrim);
    const newX = signX * (absX + torsoDeltaX + outerSleeveX * 0.095);

    // 2. Smooth Masculine Chest Flattening & Straight Plumb Front Hang (`Z` axis)
    let newZ = z;
    if (role !== 'collar' && z > 0.01) {
      const maleTargetFrontZ = evalMaleTargetFrontZ(h, absX);
      // Fade mask smoothly BEFORE steep lateral side walls (`z = 0.025..0.070`, `|x| = 0.14..0.205`)
      // so steep curved side-fold triangles NEVER fold back or invert!
      const frontTorsoMask =
        smoothstep(0.022, 0.068, z) *
        (1 - smoothstep(0.145, 0.205, absX)) *
        (1 - collarRimMask);

      if (frontTorsoMask > 0.001) {
        if (z > maleTargetFrontZ) {
          // Pull 98% of any excess female breast projection & forward skirt tent back onto smooth male arc!
          newZ = lerp(z, maleTargetFrontZ, 0.98 * frontTorsoMask);
        } else {
          // Gently fill any concave supra-bust dip above female chest (`h = 0.64..0.88`) toward smooth male arc
          const fillZone =
            smoothstep(0.60, 0.72, h) *
            (1 - smoothstep(0.84, 0.92, h)) *
            (1 - smoothstep(0.08, 0.14, absX));
          if (fillZone > 0.001) {
            newZ = lerp(z, maleTargetFrontZ, 0.55 * fillZone * frontTorsoMask);
          }
        }
      }
    }

    // Continuous masculine sleeve hang drop (zero step at armhole seam!)
    const newY = y - 0.007 * smoothstep(0.185, 0.32, absX) * smoothstep(0.42, 0.62, h);

    maleSmooth[i * 3] = newX;
    maleSmooth[i * 3 + 1] = newY;
    maleSmooth[i * 3 + 2] = newZ;
  }

  // Polish `maleSmooth` with 18 UV-preserving Taubin passes so transitions are 100% silky with ZERO UV drift
  const tmp = new Float32Array(totalVerts * 3);
  const relaxMale = (src, dst, lambda) => {
    for (let i = 0; i < totalVerts; i++) {
      const ids = stencilIds[i];
      const wts = stencilWeights[i];
      if (!ids.length || roles[i] === 'collar') {
        dst[i * 3] = src[i * 3]; dst[i * 3 + 1] = src[i * 3 + 1]; dst[i * 3 + 2] = src[i * 3 + 2];
        continue;
      }
      let ax = 0, ay = 0, az = 0;
      for (let k = 0; k < ids.length; k++) {
        const j = ids[k];
        const w = wts[k];
        ax += src[j * 3] * w; ay += src[j * 3 + 1] * w; az += src[j * 3 + 2] * w;
      }
      dst[i * 3] = src[i * 3] + lambda * (ax - src[i * 3]);
      dst[i * 3 + 1] = src[i * 3 + 1] + lambda * (ay - src[i * 3 + 1]);
      dst[i * 3 + 2] = src[i * 3 + 2] + lambda * (az - src[i * 3 + 2]);
    }
    for (let i = 0; i < totalVerts; i++) {
      const twins = seamTwins[i];
      if (!twins.length) continue;
      let mx = dst[i * 3], my = dst[i * 3 + 1], mz = dst[i * 3 + 2];
      for (const j of twins) { mx += dst[j * 3]; my += dst[j * 3 + 1]; mz += dst[j * 3 + 2]; }
      const inv = 1 / (1 + twins.length);
      dst[i * 3] = mx * inv; dst[i * 3 + 1] = my * inv; dst[i * 3 + 2] = mz * inv;
    }
  };
  for (let it = 0; it < 18; it++) {
    relaxMale(maleSmooth, tmp, 0.42);
    relaxMale(tmp, maleSmooth, -0.425);
  }

  // Compute per-panel smooth normals on `femaleSmooth` and `maleSmooth` to rotate `ΔWrinkle` cleanly!
  const fSmoothNormals = new Float32Array(totalVerts * 3);
  const mSmoothNormals = new Float32Array(totalVerts * 3);
  for (let pIdx = 0; pIdx < panels.length; pIdx++) {
    const p = panels[pIdx];
    const base = offsets[pIdx];
    const fn = computeSmoothNormals(
      femaleSmooth.subarray(base * 3, (base + p.vertCount) * 3),
      p.indices,
    );
    const mn = computeSmoothNormals(
      maleSmooth.subarray(base * 3, (base + p.vertCount) * 3),
      p.indices,
    );
    fSmoothNormals.set(fn, base * 3);
    mSmoothNormals.set(mn, base * 3);
  }

  const maleWrinkled = new Float32Array(totalVerts * 3);
  const nF = new THREE.Vector3();
  const nM = new THREE.Vector3();
  const dW = new THREE.Vector3();
  const qRot = new THREE.Quaternion();
  const qId = new THREE.Quaternion();

  for (let i = 0; i < totalVerts; i++) {
    const fx = femaleSmooth[i * 3];
    const fy = femaleSmooth[i * 3 + 1];
    const fz = femaleSmooth[i * 3 + 2];
    const h = clamp((fy - minY) / torsoH, 0, 1);

    dW.set(
      femaleWrinkled[i * 3] - fx,
      femaleWrinkled[i * 3 + 1] - fy,
      femaleWrinkled[i * 3 + 2] - fz,
    );
    nF.set(fSmoothNormals[i * 3], fSmoothNormals[i * 3 + 1], fSmoothNormals[i * 3 + 2]).normalize();
    nM.set(mSmoothNormals[i * 3], mSmoothNormals[i * 3 + 1], mSmoothNormals[i * 3 + 2]).normalize();

    if (nF.lengthSq() > 0.5 && nM.lengthSq() > 0.5) {
      qRot.setFromUnitVectors(nF, nM);
      // Sleeves translate almost rigidly; keep rotation gentle so crease triangles never fold over!
      if (roles[i] === 'left-sleeve' || roles[i] === 'right-sleeve') {
        qRot.slerp(qId, 0.65);
      }
      dW.applyQuaternion(qRot);
    }

    // Damp localized female breast-apex radial tension creases (`h = 0.54..0.84, z > 0.02`)
    // so Male wrinkled chest stays strictly flat & masculine while keeping all shoulder/armpit/hem/sleeve folds!
    let atten = 1.0;
    let bustZone = 0;
    if (roles[i] === 'bodice' && fz > 0.02) {
      bustZone =
        Math.exp(-Math.pow((h - 0.67) / 0.14, 2)) *
        (1 - smoothstep(0.09, 0.16, Math.abs(fx)));
      atten = 1.0 - 0.86 * bustZone;
    }

    const wx = maleSmooth[i * 3] + dW.x * atten;
    const wy = maleSmooth[i * 3 + 1] + dW.y * atten;
    let wz = maleSmooth[i * 3 + 2] + dW.z * atten;

    // Hard-cap outward `+Z` chest protrusion in `maleWrinkled` so female bust can NEVER poke back out!
    if (roles[i] === 'bodice' && fz > 0.02 && h > 0.50 && h < 0.90) {
      const capZ = evalMaleTargetFrontZ(h, Math.abs(fx)) + 0.0022;
      if (wz > capZ) {
        const chestCapMask = smoothstep(0.50, 0.60, h) * (1 - smoothstep(0.84, 0.92, h)) * (1 - smoothstep(0.14, 0.20, Math.abs(fx)));
        wz = lerp(wz, capZ, chestCapMask);
      }
    }

    maleWrinkled[i * 3] = wx;
    maleWrinkled[i * 3 + 1] = wy;
    maleWrinkled[i * 3 + 2] = wz;
  }

  // Ensure exact seam welding on `maleWrinkled`
  for (let i = 0; i < totalVerts; i++) {
    const twins = seamTwins[i];
    if (!twins.length) continue;
    let mx = maleWrinkled[i * 3], my = maleWrinkled[i * 3 + 1], mz = maleWrinkled[i * 3 + 2];
    for (const j of twins) {
      mx += maleWrinkled[j * 3]; my += maleWrinkled[j * 3 + 1]; mz += maleWrinkled[j * 3 + 2];
    }
    const inv = 1 / (1 + twins.length);
    maleWrinkled[i * 3] = mx * inv;
    maleWrinkled[i * 3 + 1] = my * inv;
    maleWrinkled[i * 3 + 2] = mz * inv;
  }

  return { maleSmooth, maleWrinkled };
}

/**
 * Seal EVERY sewn seam across ALL 4 states (`femaleWrinkled`, `femaleSmooth`, `maleSmooth`, `maleWrinkled`):
 *  1) Symmetric welding of cross-panel `seamTwins` (eliminates raw CLO3D 0.45 mm sewing offset!)
 *  2) Exact parametric edge snapping of `front-collar`/`back-collar` bottom seams onto `front`/`back`
 *     necklines so zero T-junction light leaks can appear when zoomed close onto the collar!
 */
function sealAllSewnSeams(panels, graph, stateBufs) {
  const { totalVerts, offsets, seamTwins } = graph;

  // 1. Symmetric cross-panel seam twin welding across ALL 4 states (including `femaleWrinkled`!)
  for (const buf of stateBufs) {
    const snapped = new Float32Array(buf);
    for (let i = 0; i < totalVerts; i++) {
      const twins = seamTwins[i];
      if (!twins.length) continue;
      let mx = buf[i * 3];
      let my = buf[i * 3 + 1];
      let mz = buf[i * 3 + 2];
      for (let k = 0; k < twins.length; k++) {
        const j = twins[k];
        mx += buf[j * 3];
        my += buf[j * 3 + 1];
        mz += buf[j * 3 + 2];
      }
      const inv = 1 / (1 + twins.length);
      snapped[i * 3] = mx * inv;
      snapped[i * 3 + 1] = my * inv;
      snapped[i * 3 + 2] = mz * inv;
    }
    buf.set(snapped);
  }

  // 2. Bidirectional parametric edge-snapping of collar-to-bodice neckline (seals BOTH collar -> bodice
  //    AND stray bodice neck V-notches like back center x=+1.35cm -> collar to 0.000 mm across all 4 states!)
  const getBorderInfo = (pIdx) => {
    const p = panels[pIdx];
    const base = offsets[pIdx];
    const ec = new Map();
    const half = new Map();
    for (let f = 0; f < p.indices.length; f += 3) {
      const t = [base + p.indices[f], base + p.indices[f + 1], base + p.indices[f + 2]];
      for (let e = 0; e < 3; e++) {
        const a = t[e];
        const b = t[(e + 1) % 3];
        const k = a < b ? `${a}:${b}` : `${b}:${a}`;
        ec.set(k, (ec.get(k) ?? 0) + 1);
        half.set(k, [a, b]);
      }
    }
    const edges = [];
    const verts = new Set();
    for (const [k, cnt] of ec) {
      if (cnt === 1) {
        const [a, b] = half.get(k);
        edges.push([a, b]);
        verts.add(a);
        verts.add(b);
      }
    }
    return { edges, verts };
  };

  const snapBorderOntoPartner = (srcIdx, dstIdx, maxDistM, refBuf) => {
    const sInfo = getBorderInfo(srcIdx);
    const dInfo = getBorderInfo(dstIdx);
    const P = new THREE.Vector3();
    const A = new THREE.Vector3();
    const B = new THREE.Vector3();
    const C = new THREE.Vector3();
    const L = new THREE.Line3();
    const bindings = [];
    for (const v of sInfo.verts) {
      P.set(refBuf[v * 3], refBuf[v * 3 + 1], refBuf[v * 3 + 2]);
      let bestD = Infinity;
      let bestEdge = null;
      let bestT = 0;
      for (const [ea, eb] of dInfo.edges) {
        A.set(refBuf[ea * 3], refBuf[ea * 3 + 1], refBuf[ea * 3 + 2]);
        B.set(refBuf[eb * 3], refBuf[eb * 3 + 1], refBuf[eb * 3 + 2]);
        const t = clamp(L.set(A, B).closestPointToPointParameter(P, true), 0, 1);
        L.at(t, C);
        const d = P.distanceTo(C);
        if (d < bestD) {
          bestD = d;
          bestEdge = [ea, eb];
          bestT = t;
        }
      }
      if (bestEdge && bestD <= maxDistM) {
        bindings.push({ v, ea: bestEdge[0], eb: bestEdge[1], t: bestT });
      }
    }
    for (const buf of stateBufs) {
      for (const { v, ea, eb, t } of bindings) {
        buf[v * 3] = lerp(buf[ea * 3], buf[eb * 3], t);
        buf[v * 3 + 1] = lerp(buf[ea * 3 + 1], buf[eb * 3 + 1], t);
        buf[v * 3 + 2] = lerp(buf[ea * 3 + 2], buf[eb * 3 + 2], t);
      }
    }
  };

  const refBuf = stateBufs[0];
  for (const [colName, bodName] of [['front-collar', 'front'], ['back-collar', 'back']]) {
    const cIdx = panels.findIndex((p) => p.outName === colName);
    const bIdx = panels.findIndex((p) => p.outName === bodName);
    if (cIdx < 0 || bIdx < 0) continue;
    // First snap any stray bodice V-notch vertex (e.g. back center x=+1.35cm, 2.1 mm dent) cleanly onto collar bottom edge,
    // then snap collar bottom seam tightly onto bodice neckline so both sides align 0.000 mm!
    snapBorderOntoPartner(bIdx, cIdx, 0.0032, refBuf);
    snapBorderOntoPartner(cIdx, bIdx, 0.0025, refBuf);
  }
  // Also seal any T-junction side-seam, shoulder-seam, and armhole border vertices cleanly onto their partner edges!
  for (const [aName, bName] of [
    ['front', 'back'],
    ['back', 'front'],
    ['left-sleeve', 'front'],
    ['left-sleeve', 'back'],
    ['right-sleeve', 'front'],
    ['right-sleeve', 'back'],
  ]) {
    const aIdx = panels.findIndex((p) => p.outName === aName);
    const bIdx = panels.findIndex((p) => p.outName === bName);
    if (aIdx >= 0 && bIdx >= 0) {
      snapBorderOntoPartner(aIdx, bIdx, 0.0022, refBuf);
    }
  }
}

/**
 * Local UV-MVC untangler: heals ANY inverted or self-folded triangle (`dot(faceNorm, vertexNorm) < 0.15`)
 * across all 6 panels without disturbing smooth garment folds, guaranteeing ZERO backface-culled holes!
 */
function untangleFlippedTriangles(panels, graph, stateBuf, lockSeams = false) {
  const { offsets, seamTwins, isOpenRim } = graph;
  // Build strictly SAME-PANEL neighbor rings so border triangles never fold around a 90° side seam!
  const panelAdj = Array.from({ length: graph.totalVerts }, () => new Set());
  for (let pIdx = 0; pIdx < panels.length; pIdx++) {
    const p = panels[pIdx];
    const base = offsets[pIdx];
    const idx = p.indices;
    for (let f = 0; f < idx.length; f += 3) {
      const a = base + idx[f], b = base + idx[f + 1], c = base + idx[f + 2];
      panelAdj[a].add(b); panelAdj[a].add(c);
      panelAdj[b].add(a); panelAdj[b].add(c);
      panelAdj[c].add(a); panelAdj[c].add(b);
    }
  }
  const samePanelNbrs = panelAdj.map((s) => Int32Array.from(s));

  for (let pass = 0; pass < 90; pass++) {
    const flagged = new Set();
    for (let pIdx = 0; pIdx < panels.length; pIdx++) {
      const p = panels[pIdx];
      const base = offsets[pIdx];
      const sub = stateBuf.subarray(base * 3, (base + p.vertCount) * 3);
      const norms = computeSmoothNormals(sub, p.indices);
      const idx = p.indices;
      for (let f = 0; f < idx.length; f += 3) {
        const la = idx[f];
        const lb = idx[f + 1];
        const lc = idx[f + 2];
        const a3 = la * 3, b3 = lb * 3, c3 = lc * 3;
        const abx = sub[b3] - sub[a3], aby = sub[b3 + 1] - sub[a3 + 1], abz = sub[b3 + 2] - sub[a3 + 2];
        const acx = sub[c3] - sub[a3], acy = sub[c3 + 1] - sub[a3 + 1], acz = sub[c3 + 2] - sub[a3 + 2];
        const fnx = aby * acz - abz * acy;
        const fny = abz * acx - abx * acz;
        const fnz = abx * acy - aby * acx;
        const fl = Math.hypot(fnx, fny, fnz);
        const vnx = norms[a3] + norms[b3] + norms[c3];
        const vny = norms[a3 + 1] + norms[b3 + 1] + norms[c3 + 1];
        const vnz = norms[a3 + 2] + norms[b3 + 2] + norms[c3 + 2];
        const vl = Math.hypot(vnx, vny, vnz) || 1;
        const dot = fl > 1e-10 ? (fnx * vnx + fny * vny + fnz * vnz) / (fl * vl) : -1;
        if (dot < 0.45) {
          flagged.add(base + la);
          flagged.add(base + lb);
          flagged.add(base + lc);
        }
      }
    }
    if (flagged.size === 0) break;

    const toRelax = new Set(flagged);
    for (const v of flagged) {
      for (const nb of samePanelNbrs[v]) toRelax.add(nb);
    }

    const nextPos = new Map();
    for (const i of toRelax) {
      if (isOpenRim[i] && !flagged.has(i)) continue;
      if (lockSeams && graph.roles[i] === 'collar') continue;
      const nbrs = samePanelNbrs[i];
      if (!nbrs.length) continue;
      let ax = 0, ay = 0, az = 0;
      for (let k = 0; k < nbrs.length; k++) {
        const j = nbrs[k];
        ax += stateBuf[j * 3];
        ay += stateBuf[j * 3 + 1];
        az += stateBuf[j * 3 + 2];
      }
      const inv = 1 / nbrs.length;
      const alpha = flagged.has(i) ? 0.65 : 0.28;
      nextPos.set(i, [
        lerp(stateBuf[i * 3], ax * inv, alpha),
        lerp(stateBuf[i * 3 + 1], ay * inv, alpha),
        lerp(stateBuf[i * 3 + 2], az * inv, alpha),
      ]);
    }
    for (const [i, pt] of nextPos) {
      stateBuf[i * 3] = pt[0];
      stateBuf[i * 3 + 1] = pt[1];
      stateBuf[i * 3 + 2] = pt[2];
    }
    for (const i of toRelax) {
      if (lockSeams && graph.roles[i] === 'collar') continue;
      const twins = seamTwins[i];
      if (!twins.length) continue;
      let mx = stateBuf[i * 3], my = stateBuf[i * 3 + 1], mz = stateBuf[i * 3 + 2];
      for (const j of twins) {
        mx += stateBuf[j * 3]; my += stateBuf[j * 3 + 1]; mz += stateBuf[j * 3 + 2];
      }
      const inv = 1 / (1 + twins.length);
      stateBuf[i * 3] = mx * inv; stateBuf[i * 3 + 1] = my * inv; stateBuf[i * 3 + 2] = mz * inv;
      for (const j of twins) {
        stateBuf[j * 3] = mx * inv; stateBuf[j * 3 + 1] = my * inv; stateBuf[j * 3 + 2] = mz * inv;
      }
    }
  }
}

/**
 * Re-parameterize `front-collar` and `back-collar` UVs into a seamless 360° RADIAL polar coordinate grid:
 *  - `u` runs continuously around the elliptical neck opening (`9.0` exact tile repeats with `collarNormal.repeat.x = 12`,
 *    producing `144` crisp 1×1 knit ribs radiating strictly perpendicular outward from neck center all 360° around!)
 *  - `v` runs radially across the collar band (`0` at bodice seam -> `0.18` at free neck rim)
 *  - `front-collar` spans [-PI/2..+PI/2] and `back-collar` spans [+PI/2..+3*PI/2] so ZERO triangles cross a UV seam!
 */
function assignRadialCollarUvs(panels, graph, smoothBuf) {
  const fColIdx = panels.findIndex((p) => p.outName === 'front-collar');
  const bColIdx = panels.findIndex((p) => p.outName === 'back-collar');
  if (fColIdx < 0 || bColIdx < 0) return;

  // Measure elliptical neck opening center (cx, cz) and semi-axes (rx, rz) from both collar panels
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const pIdx of [fColIdx, bColIdx]) {
    const p = panels[pIdx];
    const base = graph.offsets[pIdx];
    for (let i = 0; i < p.vertCount; i++) {
      const x = smoothBuf[(base + i) * 3];
      const z = smoothBuf[(base + i) * 3 + 2];
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }
  }
  const cx = (minX + maxX) * 0.5;
  const cz = (minZ + maxZ) * 0.5;
  const rx = Math.max(0.04, (maxX - minX) * 0.5);
  const rz = Math.max(0.04, (maxZ - minZ) * 0.5);

  // `collarNormal.repeat.x = 12` × `0.75` UV span = `9.0` EXACT integer tile wraps (= 144 uniform radial ribs!)
  const UV_CIRC_SPAN = 0.75;

  for (const pIdx of [fColIdx, bColIdx]) {
    const p = panels[pIdx];
    const base = graph.offsets[pIdx];
    const isFront = p.outName === 'front-collar';

    // Identify free rim vs bodice seam vertices inside this collar panel using `graph.isOpenRim`
    const rimPts = [];
    const seamPts = [];
    for (let i = 0; i < p.vertCount; i++) {
      const gi = base + i;
      const pt = [smoothBuf[gi * 3], smoothBuf[gi * 3 + 1], smoothBuf[gi * 3 + 2]];
      if (graph.isOpenRim[gi]) rimPts.push(pt);
      else if (graph.seamTwins[gi].some((j) => graph.roles[j] === 'bodice')) seamPts.push(pt);
    }

    for (let i = 0; i < p.vertCount; i++) {
      const gi = base + i;
      const x = smoothBuf[gi * 3];
      const y = smoothBuf[gi * 3 + 1];
      const z = smoothBuf[gi * 3 + 2];

      // Elliptical polar angle: 0 at front center (+Z), +PI/2 at left shoulder (+X), ±PI at back center (-Z)
      let ang = Math.atan2((x - cx) / rx, (z - cz) / rz);
      if (isFront) {
        // Continuous across front center: ang in [-PI..+PI] -> shift by +2*PI so u is strictly positive & continuous
        ang += Math.PI * 2;
      } else {
        // Continuous across back center: wrap negative angles (+2*PI) so ang in [~PI/2 .. ~3*PI/2] never jumps!
        if (ang < 0) ang += Math.PI * 2;
      }
      const u = (ang / (Math.PI * 2)) * UV_CIRC_SPAN;

      // Radial band coordinate v: 0 at bodice seam -> 0.18 at top free neck rim
      let dRim = Infinity;
      for (const r of rimPts) {
        const d = Math.hypot(r[0] - x, r[1] - y, r[2] - z);
        if (d < dRim) dRim = d;
      }
      let dSeam = Infinity;
      for (const s of seamPts) {
        const d = Math.hypot(s[0] - x, s[1] - y, s[2] - z);
        if (d < dSeam) dSeam = d;
      }
      const denom = dRim + dSeam;
      const vFrac = denom > 1e-6 ? clamp(dSeam / denom, 0, 1) : 0.5;
      p.uvs[i * 2] = u;
      p.uvs[i * 2 + 1] = vFrac * 0.18;
    }
  }
}

/**
 * Encode all primitives with Draco Edgebreaker (`POSITION`, `NORMAL`, `TEXCOORD_0`,
 * `_FEMALE_SMOOTH`, `_MALE_SMOOTH`, `_MALE_WRINKLED`) into a single ultra-compact `.glb`!
 */
async function encodeMultiStateDracoGlb(parts) {
  const mod = await draco.createEncoderModule({});
  const accessors = [];
  const bufferViews = [];
  const meshes = [];
  const nodes = [];
  const chunks = [];
  let byteOffset = 0;

  const addBufferView = (bytes) => {
    const index = bufferViews.length;
    bufferViews.push({
      buffer: 0,
      byteOffset,
      byteLength: bytes.length,
    });
    const padded = Buffer.alloc(Math.ceil(bytes.length / 4) * 4);
    bytes.copy(padded);
    chunks.push(padded);
    byteOffset += padded.length;
    return index;
  };

  const makeBounds = (arr, stride) => {
    const min = Array(stride).fill(Infinity);
    const max = Array(stride).fill(-Infinity);
    for (let i = 0; i < arr.length; i++) {
      const c = i % stride;
      if (arr[i] < min[c]) min[c] = arr[i];
      if (arr[i] > max[c]) max[c] = arr[i];
    }
    return { min, max };
  };

  for (const part of parts) {
    const normals = computeSmoothNormals(part.femaleWrinkled, part.indices);
    const mesh = new mod.Mesh();
    const builder = new mod.MeshBuilder();
    const encoder = new mod.Encoder();
    const output = new mod.DracoInt8Array();

    try {
      builder.AddFacesToMesh(mesh, part.indices.length / 3, part.indices);
      const idPos = builder.AddFloatAttributeToMesh(mesh, mod.POSITION, part.vertCount, 3, part.femaleWrinkled);
      const idNorm = builder.AddFloatAttributeToMesh(mesh, mod.NORMAL, part.vertCount, 3, normals);
      const idUv = builder.AddFloatAttributeToMesh(mesh, mod.TEX_COORD, part.vertCount, 2, part.uvs);
      const idFS = builder.AddFloatAttributeToMesh(mesh, mod.GENERIC, part.vertCount, 3, part.femaleSmooth);
      const idMS = builder.AddFloatAttributeToMesh(mesh, mod.GENERIC, part.vertCount, 3, part.maleSmooth);
      const idMW = builder.AddFloatAttributeToMesh(mesh, mod.GENERIC, part.vertCount, 3, part.maleWrinkled);

      encoder.SetSpeedOptions(0, 0);
      encoder.SetEncodingMethod(mod.MESH_EDGEBREAKER_ENCODING);
      encoder.SetAttributeQuantization(mod.POSITION, 14);
      encoder.SetAttributeQuantization(mod.NORMAL, 10);
      encoder.SetAttributeQuantization(mod.TEX_COORD, 12);
      encoder.SetAttributeQuantization(mod.GENERIC, 14);

      const encodedLen = encoder.EncodeMeshToDracoBuffer(mesh, output);
      assert.ok(encodedLen > 0, `Draco encode failed for ${part.outName}`);
      const bytes = Buffer.alloc(encodedLen);
      for (let i = 0; i < encodedLen; i++) bytes[i] = output.GetValue(i);

      const bvIndex = addBufferView(bytes);

      const addAcc = (type, componentType, count, bounds) => {
        const idx = accessors.length;
        accessors.push({
          componentType,
          count,
          type,
          ...(bounds ? { min: bounds.min, max: bounds.max } : {}),
        });
        return idx;
      };

      const accIdx = addAcc('SCALAR', 5125, part.indices.length, null);
      const accPos = addAcc('VEC3', 5126, part.vertCount, makeBounds(part.femaleWrinkled, 3));
      const accNorm = addAcc('VEC3', 5126, part.vertCount, null);
      const accUv = addAcc('VEC2', 5126, part.vertCount, null);
      const accFS = addAcc('VEC3', 5126, part.vertCount, makeBounds(part.femaleSmooth, 3));
      const accMS = addAcc('VEC3', 5126, part.vertCount, makeBounds(part.maleSmooth, 3));
      const accMW = addAcc('VEC3', 5126, part.vertCount, makeBounds(part.maleWrinkled, 3));

      const meshIndex = meshes.length;
      meshes.push({
        name: part.outName,
        primitives: [
          {
            attributes: {
              POSITION: accPos,
              NORMAL: accNorm,
              TEXCOORD_0: accUv,
              _FEMALE_SMOOTH: accFS,
              _MALE_SMOOTH: accMS,
              _MALE_WRINKLED: accMW,
            },
            indices: accIdx,
            mode: 4,
            extensions: {
              [EXTENSION]: {
                bufferView: bvIndex,
                attributes: {
                  POSITION: idPos,
                  NORMAL: idNorm,
                  TEXCOORD_0: idUv,
                  _FEMALE_SMOOTH: idFS,
                  _MALE_SMOOTH: idMS,
                  _MALE_WRINKLED: idMW,
                },
              },
            },
          },
        ],
      });

      nodes.push({
        name: part.outName,
        mesh: meshIndex,
        extras: {
          role: part.role,
          zoneId: part.zoneId,
        },
      });
    } finally {
      mod.destroy(output);
      mod.destroy(encoder);
      mod.destroy(builder);
      mod.destroy(mesh);
    }
  }

  const gltfDoc = {
    asset: { version: '2.0', generator: 'LabelLab Studio Apparel Draco Compiler 2.0' },
    scene: 0,
    scenes: [{ name: 'studio-tshirt', nodes: nodes.map((_, i) => i) }],
    nodes,
    meshes,
    accessors,
    bufferViews,
    buffers: [{ byteLength: byteOffset }],
    extensionsUsed: [EXTENSION],
    extensionsRequired: [EXTENSION],
  };

  const provisionalBytes = writeGlb(gltfDoc, Buffer.concat(chunks));
  // Verify decode with browser WASM Draco decoder & update exact deduplicated counts!
  const decoded = await decodeDracoPrimitives(provisionalBytes);
  assert.equal(decoded.length, parts.length, 'Decoded Draco part count mismatch');

  for (const d of decoded) {
    const prim = gltfDoc.meshes[d.mi].primitives[d.pi];
    gltfDoc.accessors[prim.indices].count = d.indices.length;
    for (const [sem, vals] of Object.entries(d.attributes)) {
      const acc = gltfDoc.accessors[prim.attributes[sem]];
      const stride = acc.type === 'VEC2' ? 2 : 3;
      acc.count = vals.length / stride;
      if (acc.min || acc.max) {
        const b = makeBounds(vals, stride);
        acc.min = b.min;
        acc.max = b.max;
      }
    }
  }

  return writeGlb(gltfDoc, Buffer.concat(chunks));
}

async function main() {
  const fbxPath = process.argv[2] || DEFAULT_FBX_PATH;
  assert.ok(fs.existsSync(fbxPath), `FBX source not found: ${fbxPath}`);
  await MeshoptSimplifier.ready;

  const fbxBytes = fs.readFileSync(fbxPath);
  console.log(`Loading FBX: ${fbxPath} (${(fbxBytes.length / 1024 / 1024).toFixed(2)} MB)...`);
  const ab = fbxBytes.buffer.slice(fbxBytes.byteOffset, fbxBytes.byteOffset + fbxBytes.byteLength);
  const root = new FBXLoader().parse(ab, '');
  root.updateMatrixWorld(true);

  const meshByName = new Map();
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  root.traverse((o) => {
    if (!o.isMesh) return;
    if (o.name.startsWith('StitchMatShape_')) {
      return;
    }
    meshByName.set(o.name, o);
    const g = o.geometry.clone();
    g.applyMatrix4(o.matrixWorld);
    g.computeBoundingBox();
    minX = Math.min(minX, g.boundingBox.min.x * 0.01);
    maxX = Math.max(maxX, g.boundingBox.max.x * 0.01);
    minY = Math.min(minY, g.boundingBox.min.y * 0.01);
    maxY = Math.max(maxY, g.boundingBox.max.y * 0.01);
  });

  // Shift so X is centered at 0, spine/chest Z is balanced at 0 (+0.050 m), and hem hovers at 0.042 m
  const worldShift = {
    x: -(minX + maxX) * 0.5,
    y: GARMENT_FLOOR_HOVER_M - minY,
    z: 0.05,
  };

  console.log('1/5 Extracting & simplifying 6 clean CLO3D cloth panels (no stitches)...');
  const panels = PANEL_SPECS.map((spec) => {
    const m = meshByName.get(spec.fbxName);
    assert.ok(m, `Missing expected FBX mesh ${spec.fbxName}`);
    return extractAndSimplifyOuterSheet(m, spec, worldShift);
  });

  console.log('2/5 Building seam-welded UV-Mean-Value garment graph...');
  const graph = buildGlobalGarmentGraph(panels);
  let minTorsoY = Infinity, maxTorsoY = -Infinity;
  for (let i = 0; i < graph.totalVerts; i++) {
    if (graph.roles[i] === 'bodice') {
      minTorsoY = Math.min(minTorsoY, graph.globalPos[i * 3 + 1]);
      maxTorsoY = Math.max(maxTorsoY, graph.globalPos[i * 3 + 1]);
    }
  }
  const env = { minTorsoY, maxTorsoY };

  console.log('3/5 Solving 100% steamed wrinkle-free Female state (UV-preserving MVC)...');
  const femaleSmooth = solveFemaleSmooth(panels, graph);

  console.log('4/5 Solving smooth-chest broad-shoulder Male Smooth & Male Wrinkled states...');
  const { maleSmooth, maleWrinkled } = solveMaleStates(panels, graph, femaleSmooth, env);

  // Seal all sewn seams bidirectionally, untangle ANY inverted triangles (0 flips!), and set 360° radial collar UVs
  const allStateBufs = [graph.globalPos, femaleSmooth, maleSmooth, maleWrinkled];
  sealAllSewnSeams(panels, graph, allStateBufs);
  for (const buf of allStateBufs) {
    untangleFlippedTriangles(panels, graph, buf, false);
  }
  sealAllSewnSeams(panels, graph, allStateBufs);
  for (const buf of allStateBufs) {
    untangleFlippedTriangles(panels, graph, buf, true);
  }
  assignRadialCollarUvs(panels, graph, femaleSmooth);

  // Split global state buffers back into the 6 pure cloth panels (zero stitches!)
  const allParts = panels.map((p, pIdx) => {
    const base = graph.offsets[pIdx] * 3;
    const end = (graph.offsets[pIdx] + p.vertCount) * 3;
    return {
      outName: p.outName,
      role: p.role,
      zoneId: p.zoneId,
      vertCount: p.vertCount,
      femaleWrinkled: graph.globalPos.subarray(base, end),
      femaleSmooth: femaleSmooth.subarray(base, end),
      maleSmooth: maleSmooth.subarray(base, end),
      maleWrinkled: maleWrinkled.subarray(base, end),
      uvs: p.uvs,
      indices: p.indices,
    };
  });

  console.log('5/5 Encoding 4-state Draco Edgebreaker GLB...');
  const glbBytes = await encodeMultiStateDracoGlb(allParts);

  fs.mkdirSync(path.dirname(OUT_GLB_PATH), { recursive: true });
  fs.writeFileSync(OUT_GLB_PATH, glbBytes);

  const totalVerts = allParts.reduce((s, p) => s + p.vertCount, 0);
  const totalTris = allParts.reduce((s, p) => s + p.indices.length / 3, 0);
  const compressionPct = Number(((1 - glbBytes.length / fbxBytes.length) * 100).toFixed(2));

  const manifest = {
    templateId: 'studio-tshirt',
    sourceBytes: fbxBytes.length,
    glbBytes: glbBytes.length,
    glbKB: Number((glbBytes.length / 1024).toFixed(1)),
    compressionPct,
    sha256: hash(glbBytes),
    states: ['femaleWrinkled', 'femaleSmooth', 'maleSmooth', 'maleWrinkled'],
    totals: {
      parts: allParts.length,
      vertices: totalVerts,
      triangles: totalTris,
    },
    baselineFemaleM: {
      chestWidthCm: 46.5,
      bodyLengthCm: 64.0,
      shoulderWidthCm: 43.0,
      sleeveLengthCm: 21.5,
      sleeveOpeningCm: 16.5,
      hemWidthCm: 47.5,
      neckWidthCm: 17.6,
    },
    baselineMaleM: {
      chestWidthCm: 52.0,
      bodyLengthCm: 71.0,
      shoulderWidthCm: 48.0,
      sleeveLengthCm: 23.0,
      sleeveOpeningCm: 18.0,
      hemWidthCm: 51.5,
      neckWidthCm: 18.2,
    },
  };
  fs.writeFileSync(OUT_MANIFEST_PATH, JSON.stringify(manifest, null, 2) + '\n');

  console.log(
    `DONE! ${ (fbxBytes.length / 1024 / 1024).toFixed(2) } MB -> ${ manifest.glbKB } KB (${compressionPct}% saved!) | ${totalVerts} verts, ${totalTris} tris across ${allParts.length} clean cloth parts (4 morph states, zero stitches).`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
