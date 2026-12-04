/**
 * Deterministic importer, Catmull-Clark smoother, 1:1 mm 5-panel UV repacker & Draco
 * compressor for LabelLab3D's Specialty Side-Gusset / Quad-Seal Coffee Bag.
 *
 * Source geometry: C:\Users\duchi\Downloads\coffee-bag-obj\coffee-bag.obj
 * (100% watertight 2-manifold pure-quad mesh with 5 clean UV panel islands).
 *
 * Industry-standard specialty coffee roaster capacities (W x H x G mm):
 * - 100 g  (~350 mL):   70 x 200 x 45 mm  (Sample / Tasting pack)
 * - 250 g  (~900 mL):   90 x 250 x 60 mm  (Standard retail — Base GLB)
 * - 340 g  (~1.25 L):  100 x 285 x 65 mm  (12 oz North American specialty standard)
 * - 500 g  (~1.80 L):  110 x 310 x 70 mm  (Retail family / subscription standard)
 * - 1 kg   (~3.40 L):  130 x 410 x 80 mm  (Wholesale / café standard)
 *
 * Produces:
 * - public/models/pouches/coffee-bag-gusset.glb (Draco-compressed glTF 2.0, 5 semantic panels)
 * - public/models/pouches/coffee-bag-gusset.manifest.json (5-size specs + SHA-256 proof)
 * - public/assets/dielines/pouch-coffee-gusset-{100g,250g,340g,500g,1kg}.svg (1:1 mm 5-panel SVGs)
 */

const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { parseGlb, writeGlb, hash } = require('./lib/bottle-compression.cjs');
const { compressDraco, decodeDracoPrimitives } = require('./lib/draco-bottle-compression.cjs');

const ROOT = path.resolve(__dirname, '..');
const SOURCE_OBJ =
  process.env.COFFEE_BAG_OBJ || 'C:\\Users\\duchi\\Downloads\\coffee-bag-obj\\coffee-bag.obj';
const OUT_GLB = path.join(ROOT, 'public/models/pouches/coffee-bag-gusset.glb');
const OUT_MANIFEST = path.join(ROOT, 'public/models/pouches/coffee-bag-gusset.manifest.json');
const DIELINE_DIR = path.join(ROOT, 'public/assets/dielines');

/**
 * 5 standard commercial Side-Gusset / Quad-Seal Specialty Coffee Bag capacities.
 * Dimensions follow global & Vietnamese specialty roaster benchmarks (W x H x G mm).
 */
const COFFEE_BAG_SPECS = [
  {
    id: 'pouch-coffee-gusset-100g',
    weightGrams: 100,
    weightLabel: '100 g',
    volumeMl: 350,
    widthMm: 70,
    heightMm: 200,
    gussetMm: 45,
    sideSealMm: 4.5,
    bottomSealMm: 5.0,
    topSealMm: 15.0,
    shoulderHeightMm: 24.0,
  },
  {
    id: 'pouch-coffee-gusset-250g',
    weightGrams: 250,
    weightLabel: '250 g',
    volumeMl: 900,
    widthMm: 90,
    heightMm: 250,
    gussetMm: 60,
    sideSealMm: 5.0,
    bottomSealMm: 5.5,
    topSealMm: 16.0,
    shoulderHeightMm: 30.0,
    popular: true,
  },
  {
    id: 'pouch-coffee-gusset-340g',
    weightGrams: 340,
    weightLabel: '340 g',
    volumeMl: 1250,
    widthMm: 100,
    heightMm: 285,
    gussetMm: 65,
    sideSealMm: 5.0,
    bottomSealMm: 6.0,
    topSealMm: 17.0,
    shoulderHeightMm: 34.0,
    popular: true,
  },
  {
    id: 'pouch-coffee-gusset-500g',
    weightGrams: 500,
    weightLabel: '500 g',
    volumeMl: 1800,
    widthMm: 110,
    heightMm: 310,
    gussetMm: 70,
    sideSealMm: 5.5,
    bottomSealMm: 6.0,
    topSealMm: 18.0,
    shoulderHeightMm: 37.0,
    popular: true,
  },
  {
    id: 'pouch-coffee-gusset-1kg',
    weightGrams: 1000,
    weightLabel: '1 kg',
    volumeMl: 3400,
    widthMm: 130,
    heightMm: 410,
    gussetMm: 80,
    sideSealMm: 6.0,
    bottomSealMm: 6.5,
    topSealMm: 20.0,
    shoulderHeightMm: 44.0,
    popular: true,
  },
];

const BASE_SPEC = COFFEE_BAG_SPECS.find((s) => s.id === 'pouch-coffee-gusset-250g');
const SUBDIV_LEVEL = 1; // 2,382 quads -> 9,528 quads (19,056 silky-smooth Catmull-Clark triangles, ~74 KB Draco!)

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const smoothstep = (e0, e1, x) => {
  const denom = e1 - e0;
  if (Math.abs(denom) < 1e-8) return x < e0 ? 0 : 1;
  const t = clamp((x - e0) / denom, 0, 1);
  return t * t * (3 - 2 * t);
};

function computeDielineMetrics(spec) {
  const frameWidthMm = Number((2 * spec.widthMm + 2 * spec.gussetMm).toFixed(1));
  const frameHeightMm = Number((spec.heightMm + spec.gussetMm).toFixed(1));
  return {
    frameWidthMm,
    frameHeightMm,
    leftGussetX0: 0,
    frontX0: spec.gussetMm,
    rightGussetX0: spec.gussetMm + spec.widthMm,
    backX0: 2 * spec.gussetMm + spec.widthMm,
    bottomY0: spec.heightMm,
  };
}

function parseObj(filePath) {
  const txt = fs.readFileSync(filePath, 'utf8');
  const verts = [];
  const uvs = [];
  const quads = []; // Each quad: { v: [v0,v1,v2,v3], t: [t0,t1,t2,t3] } (0-based)
  for (const raw of txt.split(/\r?\n/)) {
    const line = raw.trim();
    if (line.startsWith('v ')) {
      const p = line.split(/\s+/).slice(1).map(Number);
      verts.push([p[0], p[1], p[2]]);
    } else if (line.startsWith('vt ')) {
      const p = line.split(/\s+/).slice(1).map(Number);
      uvs.push([p[0], p[1]]);
    } else if (line.startsWith('f ')) {
      const toks = line.split(/\s+/).slice(1);
      assert.equal(toks.length, 4, 'Expected pure quad mesh in coffee-bag.obj');
      const v = [];
      const t = [];
      for (const tok of toks) {
        const parts = tok.split('/');
        v.push(Number(parts[0]) - 1);
        t.push(Number(parts[1]) - 1);
      }
      quads.push({ v, t });
    }
  }
  return { verts, uvs, quads };
}

/**
 * Classify the 5 connected UV islands into semantic panels:
 * CoffeeBagBottom, CoffeeBagFront, CoffeeBagBack, CoffeeBagLeftGusset, CoffeeBagRightGusset.
 */
function classifyIslands(verts, uvs, quads) {
  const adj = new Map();
  for (const q of quads) {
    for (let i = 0; i < 4; i++) {
      const a = q.t[i];
      const b = q.t[(i + 1) % 4];
      if (!adj.has(a)) adj.set(a, []);
      if (!adj.has(b)) adj.set(b, []);
      adj.get(a).push(b);
      adj.get(b).push(a);
    }
  }
  const visited = new Set();
  const vtToIsland = new Map();
  let islandCount = 0;
  for (const id of adj.keys()) {
    if (visited.has(id)) continue;
    const stack = [id];
    visited.add(id);
    while (stack.length) {
      const cur = stack.pop();
      vtToIsland.set(cur, islandCount);
      for (const nb of adj.get(cur)) {
        if (!visited.has(nb)) {
          visited.add(nb);
          stack.push(nb);
        }
      }
    }
    islandCount++;
  }
  assert.equal(islandCount, 5, `Expected 5 UV islands, got ${islandCount}`);

  const info = Array.from({ length: 5 }, (_, id) => ({
    id,
    avgX: 0,
    avgY: 0,
    avgZ: 0,
    minU: Infinity,
    maxU: -Infinity,
    minV: Infinity,
    maxV: -Infinity,
    count: 0,
  }));

  for (const q of quads) {
    const id = vtToIsland.get(q.t[0]);
    const st = info[id];
    for (let i = 0; i < 4; i++) {
      const [x, y, z] = verts[q.v[i]];
      const [u, v] = uvs[q.t[i]];
      st.avgX += x;
      st.avgY += y;
      st.avgZ += z;
      if (u < st.minU) st.minU = u;
      if (u > st.maxU) st.maxU = u;
      if (v < st.minV) st.minV = v;
      if (v > st.maxV) st.maxV = v;
      st.count++;
    }
  }
  for (const st of info) {
    st.avgX /= st.count;
    st.avgY /= st.count;
    st.avgZ /= st.count;
  }

  // Assign deterministic semantic names based on 3D centroid
  const islandNames = new Array(5);
  const byY = [...info].sort((a, b) => a.avgY - b.avgY);
  islandNames[byY[0].id] = 'CoffeeBagBottom';
  const vertical = byY.slice(1);
  const byZ = [...vertical].sort((a, b) => a.avgZ - b.avgZ);
  islandNames[byZ[0].id] = 'CoffeeBagBack';
  islandNames[byZ[byZ.length - 1].id] = 'CoffeeBagFront';
  const sides = vertical.filter((s) => !islandNames[s.id]).sort((a, b) => a.avgX - b.avgX);
  islandNames[sides[0].id] = 'CoffeeBagLeftGusset';
  islandNames[sides[1].id] = 'CoffeeBagRightGusset';

  const islandBounds = {};
  for (const st of info) {
    islandBounds[islandNames[st.id]] = {
      minU: st.minU,
      maxU: st.maxU,
      minV: st.minV,
      maxV: st.maxV,
    };
  }

  const quadPanels = quads.map((q) => islandNames[vtToIsland.get(q.t[0])]);
  return { quadPanels, islandBounds };
}

/**
 * One exact Catmull-Clark subdivision step on a closed 2-manifold pure-quad mesh,
 * preserving UV island boundaries cleanly (linear UV boundary subdivision, zero bleed!)
 * and pinning the flat bottom plane strictly on Y = 0.
 */
function catmullClarkSubdivide(verts, uvs, quads, quadPanels) {
  const nV = verts.length;
  const nF = quads.length;

  // 1. Face points (3D)
  const facePts = quads.map((q) => {
    const p0 = verts[q.v[0]], p1 = verts[q.v[1]], p2 = verts[q.v[2]], p3 = verts[q.v[3]];
    return [
      (p0[0] + p1[0] + p2[0] + p3[0]) * 0.25,
      (p0[1] + p1[1] + p2[1] + p3[1]) * 0.25,
      (p0[2] + p1[2] + p2[2] + p3[2]) * 0.25,
    ];
  });

  // 2. Build 3D edge map & vertex adjacency
  const edgeMap = new Map();
  const vertFaces = Array.from({ length: nV }, () => []);
  const vertEdges = Array.from({ length: nV }, () => new Set());

  const edgeKey = (a, b) => (a < b ? `${a}_${b}` : `${b}_${a}`);

  for (let fi = 0; fi < nF; fi++) {
    const q = quads[fi];
    for (let i = 0; i < 4; i++) {
      const a = q.v[i];
      const b = q.v[(i + 1) % 4];
      vertFaces[a].push(fi);
      const k = edgeKey(a, b);
      let e = edgeMap.get(k);
      if (!e) {
        e = { a: Math.min(a, b), b: Math.max(a, b), faces: [], idx: -1 };
        edgeMap.set(k, e);
      }
      e.faces.push(fi);
      vertEdges[a].add(k);
      vertEdges[b].add(k);
    }
  }

  // 3. New 3D vertices: [updated original verts..., face points..., edge points...]
  const newVerts = new Array(nV);
  for (let vi = 0; vi < nV; vi++) {
    const P = verts[vi];
    const adjF = vertFaces[vi];
    const adjE = Array.from(vertEdges[vi]);
    const n = adjF.length;
    if (n === 0 || adjE.length !== n) {
      newVerts[vi] = [...P];
      continue;
    }
    let fx = 0, fy = 0, fz = 0;
    for (const fi of adjF) {
      fx += facePts[fi][0];
      fy += facePts[fi][1];
      fz += facePts[fi][2];
    }
    fx /= n; fy /= n; fz /= n;

    let rx = 0, ry = 0, rz = 0;
    for (const k of adjE) {
      const e = edgeMap.get(k);
      const pa = verts[e.a];
      const pb = verts[e.b];
      rx += (pa[0] + pb[0]) * 0.5;
      ry += (pa[1] + pb[1]) * 0.5;
      rz += (pa[2] + pb[2]) * 0.5;
    }
    rx /= n; ry /= n; rz /= n;

    // Keep exact flat bottom vertices dead flush on Y = 0 without collapsing the 0.1 mm rim!
    const isFloor = P[1] < 0.00001;
    newVerts[vi] = [
      (fx + 2 * rx + (n - 3) * P[0]) / n,
      isFloor ? 0 : (fy + 2 * ry + (n - 3) * P[1]) / n,
      (fz + 2 * rz + (n - 3) * P[2]) / n,
    ];
  }

  const faceVertStart = newVerts.length;
  for (let fi = 0; fi < nF; fi++) {
    const q = quads[fi];
    const allFloor = q.v.every((vi) => verts[vi][1] < 0.00001);
    newVerts.push([facePts[fi][0], allFloor ? 0 : facePts[fi][1], facePts[fi][2]]);
  }

  for (const e of edgeMap.values()) {
    const pa = verts[e.a];
    const pb = verts[e.b];
    const bothFloor = pa[1] < 0.00001 && pb[1] < 0.00001;
    if (e.faces.length === 2) {
      const f0 = facePts[e.faces[0]];
      const f1 = facePts[e.faces[1]];
      e.idx = newVerts.length;
      newVerts.push([
        (pa[0] + pb[0] + f0[0] + f1[0]) * 0.25,
        bothFloor ? 0 : (pa[1] + pb[1] + f0[1] + f1[1]) * 0.25,
        (pa[2] + pb[2] + f0[2] + f1[2]) * 0.25,
      ]);
    } else {
      e.idx = newVerts.length;
      newVerts.push([
        (pa[0] + pb[0]) * 0.5,
        bothFloor ? 0 : (pa[1] + pb[1]) * 0.5,
        (pa[2] + pb[2]) * 0.5,
      ]);
    }
  }

  // 4. Linear bilinear UV subdivision (strictly preserves UV island boundaries & exact 1:1 panel UVs!)
  const newUvs = uvs.map((t) => [t[0], t[1]]);
  const uvEdgeMid = new Map();
  const getUvMid = (ta, tb) => {
    const k = ta < tb ? `${ta}_${tb}` : `${tb}_${ta}`;
    let idx = uvEdgeMid.get(k);
    if (idx === undefined) {
      idx = newUvs.length;
      newUvs.push([(uvs[ta][0] + uvs[tb][0]) * 0.5, (uvs[ta][1] + uvs[tb][1]) * 0.5]);
      uvEdgeMid.set(k, idx);
    }
    return idx;
  };

  // 5. Emit 4 child quads per parent quad
  const newQuads = [];
  const newPanels = [];
  for (let fi = 0; fi < nF; fi++) {
    const q = quads[fi];
    const panel = quadPanels[fi];
    const fv = faceVertStart + fi;
    const ev = [
      edgeMap.get(edgeKey(q.v[0], q.v[1])).idx,
      edgeMap.get(edgeKey(q.v[1], q.v[2])).idx,
      edgeMap.get(edgeKey(q.v[2], q.v[3])).idx,
      edgeMap.get(edgeKey(q.v[3], q.v[0])).idx,
    ];
    const ft = newUvs.length;
    newUvs.push([
      (uvs[q.t[0]][0] + uvs[q.t[1]][0] + uvs[q.t[2]][0] + uvs[q.t[3]][0]) * 0.25,
      (uvs[q.t[0]][1] + uvs[q.t[1]][1] + uvs[q.t[2]][1] + uvs[q.t[3]][1]) * 0.25,
    ]);
    const et = [
      getUvMid(q.t[0], q.t[1]),
      getUvMid(q.t[1], q.t[2]),
      getUvMid(q.t[2], q.t[3]),
      getUvMid(q.t[3], q.t[0]),
    ];

    for (let i = 0; i < 4; i++) {
      const prev = (i + 3) % 4;
      newQuads.push({
        v: [q.v[i], ev[i], fv, ev[prev]],
        t: [q.t[i], et[i], ft, et[prev]],
      });
      newPanels.push(panel);
    }
  }

  return { verts: newVerts, uvs: newUvs, quads: newQuads, quadPanels: newPanels };
}

/**
 * Normalize & piecewise-fit subdivided source coffee-bag vertices to exact BASE_SPEC (250g: 90x250x60 mm):
 * - Centered on X=0, Z=0; stands flush on Y=0
 * - Exact outer width = 90.0 mm, height = 250.0 mm, gusset depth = 60.0 mm
 * - Preserves realistic non-squashed top heat-seal thickness (~2.5 mm) & exact topSealMm / shoulderHeightMm zones
 */
function normalizeToBaseSpec(verts, spec) {
  let minX = Infinity, maxX = -Infinity;
  let minY = Infinity, maxY = -Infinity;
  let minZ = Infinity, maxZ = -Infinity;
  for (const [x, y, z] of verts) {
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
  }
  const cx = (minX + maxX) * 0.5;
  const cz = (minZ + maxZ) * 0.5;
  const spanXMm = (maxX - minX) * 1000;
  const spanYMm = (maxY - minY) * 1000;
  const spanZMm = (maxZ - minZ) * 1000;

  // Source physical height landmarks in coffee-bag.obj (mm)
  const srcTopSealBot = spanYMm - 20.14;     // ~265 mm (top heat seal pinch line)
  const srcShoulderStart = spanYMm - 60.0;   // ~225 mm (shoulder fold start)

  // Target physical height landmarks on BASE_SPEC (mm)
  const dstTopSealBot = spec.heightMm - spec.topSealMm;
  const dstShoulderStart = dstTopSealBot - spec.shoulderHeightMm;

  const scaleX = spec.widthMm / spanXMm;
  const scaleZ = spec.gussetMm / spanZMm;

  return verts.map(([x, y, z]) => {
    const xMm = (x - cx) * 1000;
    const yMm = Math.max(0, (y - minY) * 1000);
    const zMm = (z - cz) * 1000;

    let yOut;
    if (yMm <= srcShoulderStart) {
      yOut = (yMm / srcShoulderStart) * dstShoulderStart;
    } else if (yMm <= srcTopSealBot) {
      const t = (yMm - srcShoulderStart) / Math.max(1e-4, srcTopSealBot - srcShoulderStart);
      yOut = dstShoulderStart + t * (dstTopSealBot - dstShoulderStart);
    } else {
      const t = (yMm - srcTopSealBot) / Math.max(1e-4, spanYMm - srcTopSealBot);
      yOut = dstTopSealBot + t * (spec.heightMm - dstTopSealBot);
    }

    // Keep top heat-seal fin thickness clean (~2.5 mm total) rather than over-thinning when scaling Z
    const topFinBlend = smoothstep(dstTopSealBot - 3.0, dstTopSealBot + 4.0, yOut);
    const zScaleEff = scaleZ * (1 - topFinBlend) + Math.max(scaleZ, 0.72) * topFinBlend;

    return [(xMm * scaleX) / 1000, yOut / 1000, (zMm * zScaleEff) / 1000];
  });
}

/**
 * Compute welded smooth 3D vertex normals across the whole closed bag BEFORE splitting into
 * the 5 UV-island primitives so there is ZERO visible shading seam along any corner fold!
 */
function computeWeldedNormals(verts, quads) {
  const norm = verts.map(() => [0, 0, 0]);
  const addTri = (ia, ib, ic) => {
    const a = verts[ia], b = verts[ib], c = verts[ic];
    const abx = b[0] - a[0], aby = b[1] - a[1], abz = b[2] - a[2];
    const acx = c[0] - a[0], acy = c[1] - a[1], acz = c[2] - a[2];
    const nx = aby * acz - abz * acy;
    const ny = abz * acx - abx * acz;
    const nz = abx * acy - aby * acx;
    for (const idx of [ia, ib, ic]) {
      norm[idx][0] += nx;
      norm[idx][1] += ny;
      norm[idx][2] += nz;
    }
  };
  for (const q of quads) {
    addTri(q.v[0], q.v[1], q.v[2]);
    addTri(q.v[0], q.v[2], q.v[3]);
  }
  for (const n of norm) {
    const l = Math.hypot(n[0], n[1], n[2]) || 1;
    n[0] /= l;
    n[1] /= l;
    n[2] /= l;
  }
  return norm;
}

/**
 * Remap raw OBJ UV (v=1 top, v=0 bottom) for each of the 5 semantic panels directly into
 * exact 1:1 mm glTF UV coordinates (v=0 top, v=1 bottom) matching the 5-panel SVG dieline:
 *   Top row (0..H):   [LeftGusset (0..G) | Front (G..G+W) | RightGusset (G+W..2G+W) | Back (2G+W..2G+2W)]
 *   Bottom row (H..H+G): under Front [G..G+W]
 */
function mapPanelUvToDieline(uRaw, vRaw, panelName, islandBounds, spec) {
  const b = islandBounds[panelName];
  const m = computeDielineMetrics(spec);
  const uNorm = clamp((uRaw - b.minU) / Math.max(1e-6, b.maxU - b.minU), 0, 1);
  // Flip V from OBJ (bottom-up) to glTF/SVG (top-down: 0=top, 1=bottom)
  const vNormTopDown = clamp(1 - (vRaw - b.minV) / Math.max(1e-6, b.maxV - b.minV), 0, 1);

  let xMm;
  let yMm;
  if (panelName === 'CoffeeBagLeftGusset') {
    xMm = m.leftGussetX0 + uNorm * spec.gussetMm;
    yMm = spec.topSealMm + vNormTopDown * (spec.heightMm - spec.topSealMm);
  } else if (panelName === 'CoffeeBagFront') {
    xMm = m.frontX0 + uNorm * spec.widthMm;
    yMm = vNormTopDown * spec.heightMm;
  } else if (panelName === 'CoffeeBagRightGusset') {
    xMm = m.rightGussetX0 + uNorm * spec.gussetMm;
    yMm = spec.topSealMm + vNormTopDown * (spec.heightMm - spec.topSealMm);
  } else if (panelName === 'CoffeeBagBack') {
    xMm = m.backX0 + uNorm * spec.widthMm;
    yMm = vNormTopDown * spec.heightMm;
  } else {
    // CoffeeBagBottom directly below Front (Z=+halfG at top edge yMm = H joining Front bottom)
    xMm = m.frontX0 + uNorm * spec.widthMm;
    yMm = m.bottomY0 + vNormTopDown * spec.gussetMm;
  }

  return [xMm / m.frameWidthMm, yMm / m.frameHeightMm];
}

function buildPanelParts(verts, norms, uvs, quads, quadPanels, islandBounds, spec) {
  const panelOrder = [
    'CoffeeBagFront',
    'CoffeeBagBack',
    'CoffeeBagLeftGusset',
    'CoffeeBagRightGusset',
    'CoffeeBagBottom',
  ];

  const byPanel = new Map(panelOrder.map((name) => [name, []]));
  for (let i = 0; i < quads.length; i++) {
    byPanel.get(quadPanels[i]).push(quads[i]);
  }

  const parts = [];
  for (const name of panelOrder) {
    const pQuads = byPanel.get(name);
    const keyToIdx = new Map();
    const posList = [];
    const normList = [];
    const uvList = [];
    const idxList = [];

    const addVert = (vi, ti) => {
      const key = `${vi}_${ti}`;
      let idx = keyToIdx.get(key);
      if (idx === undefined) {
        idx = posList.length / 3;
        keyToIdx.set(key, idx);
        const p = verts[vi];
        const n = norms[vi];
        const [u, v] = mapPanelUvToDieline(uvs[ti][0], uvs[ti][1], name, islandBounds, spec);
        posList.push(p[0], p[1], p[2]);
        normList.push(n[0], n[1], n[2]);
        uvList.push(u, v);
      }
      return idx;
    };

    for (const q of pQuads) {
      const a = addVert(q.v[0], q.t[0]);
      const b = addVert(q.v[1], q.t[1]);
      const c = addVert(q.v[2], q.t[2]);
      const d = addVert(q.v[3], q.t[3]);
      idxList.push(a, b, c, a, c, d);
    }

    parts.push({
      name,
      pos: new Float32Array(posList),
      norm: new Float32Array(normList),
      uv: new Float32Array(uvList),
      indices: new Uint32Array(idxList),
    });
  }
  return parts;
}

/**
 * Generate exact 1:1 mm 5-panel Side-Gusset / Quad-Seal Coffee Bag SVG dieline
 * matching the studio artwork frame (2W + 2G) x (H + G) mm.
 */
function buildCoffeeBagDielineSvg(spec) {
  const m = computeDielineMetrics(spec);
  const W = spec.widthMm;
  const H = spec.heightMm;
  const G = spec.gussetMm;
  const sv = spec.sideSealMm;
  const sb = spec.bottomSealMm;
  const st = spec.topSealMm;
  const sh = spec.shoulderHeightMm;
  const FW = m.frameWidthMm;
  const FH = m.frameHeightMm;
  const yShoulder = st + sh;

  // Outer cut path (matches 5-panel T-layout: 4 full vertical panels + bottom panel below Front)
  const cutPath = [
    `M0.3,${st.toFixed(2)}`,
    `L${m.frontX0.toFixed(2)},${st.toFixed(2)}`,
    `L${m.frontX0.toFixed(2)},0.3`,
    `L${m.rightGussetX0.toFixed(2)},0.3`,
    `L${m.rightGussetX0.toFixed(2)},${st.toFixed(2)}`,
    `L${m.backX0.toFixed(2)},${st.toFixed(2)}`,
    `L${m.backX0.toFixed(2)},0.3`,
    `L${(FW - 0.3).toFixed(2)},0.3`,
    `L${(FW - 0.3).toFixed(2)},${H.toFixed(2)}`,
    `L${m.rightGussetX0.toFixed(2)},${H.toFixed(2)}`,
    `L${m.rightGussetX0.toFixed(2)},${(FH - 0.3).toFixed(2)}`,
    `L${m.frontX0.toFixed(2)},${(FH - 0.3).toFixed(2)}`,
    `L${m.frontX0.toFixed(2)},${H.toFixed(2)}`,
    `L0.3,${H.toFixed(2)}`,
    'Z',
  ].join(' ');

  const foldLines = [
    // 4 vertical corner quad-seal boundaries
    `<line class="fold" x1="${m.frontX0}" y1="${st}" x2="${m.frontX0}" y2="${H}"/>`,
    `<line class="fold" x1="${m.rightGussetX0}" y1="${st}" x2="${m.rightGussetX0}" y2="${H}"/>`,
    `<line class="fold" x1="${m.backX0}" y1="${st}" x2="${m.backX0}" y2="${H}"/>`,
    `<line class="fold" x1="${m.frontX0}" y1="${H}" x2="${m.rightGussetX0}" y2="${H}"/>`,
    // Side gusset center inward-fold creases + upper peak triangles tapering into top heat seal
    `<line class="crease" x1="${(G * 0.5).toFixed(2)}" y1="${st}" x2="${(G * 0.5).toFixed(2)}" y2="${H}"/>`,
    `<line class="crease" x1="0" y1="${yShoulder.toFixed(2)}" x2="${(G * 0.5).toFixed(2)}" y2="${st}"/>`,
    `<line class="crease" x1="${G}" y1="${yShoulder.toFixed(2)}" x2="${(G * 0.5).toFixed(2)}" y2="${st}"/>`,
    `<line class="crease" x1="${(m.rightGussetX0 + G * 0.5).toFixed(2)}" y1="${st}" x2="${(m.rightGussetX0 + G * 0.5).toFixed(2)}" y2="${H}"/>`,
    `<line class="crease" x1="${m.rightGussetX0}" y1="${yShoulder.toFixed(2)}" x2="${(m.rightGussetX0 + G * 0.5).toFixed(2)}" y2="${st}"/>`,
    `<line class="crease" x1="${m.backX0}" y1="${yShoulder.toFixed(2)}" x2="${(m.rightGussetX0 + G * 0.5).toFixed(2)}" y2="${st}"/>`,
    // Upper shoulder fold guides across Front & Back
    `<line class="crease" x1="${m.frontX0}" y1="${yShoulder.toFixed(2)}" x2="${m.rightGussetX0}" y2="${yShoulder.toFixed(2)}"/>`,
    `<line class="crease" x1="${m.backX0}" y1="${yShoulder.toFixed(2)}" x2="${FW}" y2="${yShoulder.toFixed(2)}"/>`,
    // Bottom fold creases
    `<line class="crease" x1="${m.frontX0}" y1="${H}" x2="${(m.frontX0 + G * 0.5).toFixed(2)}" y2="${(H + G * 0.5).toFixed(2)}"/>`,
    `<line class="crease" x1="${m.frontX0}" y1="${FH}" x2="${(m.frontX0 + G * 0.5).toFixed(2)}" y2="${(H + G * 0.5).toFixed(2)}"/>`,
    `<line class="crease" x1="${m.rightGussetX0}" y1="${H}" x2="${(m.rightGussetX0 - G * 0.5).toFixed(2)}" y2="${(H + G * 0.5).toFixed(2)}"/>`,
    `<line class="crease" x1="${m.rightGussetX0}" y1="${FH}" x2="${(m.rightGussetX0 - G * 0.5).toFixed(2)}" y2="${(H + G * 0.5).toFixed(2)}"/>`,
    `<line class="crease" x1="${(m.frontX0 + G * 0.5).toFixed(2)}" y1="${(H + G * 0.5).toFixed(2)}" x2="${(m.rightGussetX0 - G * 0.5).toFixed(2)}" y2="${(H + G * 0.5).toFixed(2)}"/>`,
  ];

  // Top fin seal, bottom rim seal, folded bottom center fin & 4 vertical corner quad-seal zones
  const bottomFinH = Number((G * 0.143).toFixed(2));
  const bottomFinY = Number((H + G * 0.5 - bottomFinH * 0.16).toFixed(2));
  const sealZones = [
    `<rect class="seal" x="${m.frontX0}" y="0" width="${W}" height="${st}"/>`,
    `<rect class="seal" x="${m.backX0}" y="0" width="${W}" height="${st}"/>`,
    `<rect class="seal" x="0" y="${(H - sb).toFixed(2)}" width="${FW}" height="${sb}"/>`,
    `<rect class="seal" x="${(m.frontX0 + sv).toFixed(2)}" y="${bottomFinY}" width="${(W - 2 * sv).toFixed(2)}" height="${bottomFinH}"/>`,
    `<rect class="seal" x="${m.frontX0}" y="0" width="${sv}" height="${H}"/>`,
    `<rect class="seal" x="${(m.rightGussetX0 - sv).toFixed(2)}" y="0" width="${sv}" height="${H}"/>`,
    `<rect class="seal" x="${m.backX0}" y="0" width="${sv}" height="${H}"/>`,
    `<rect class="seal" x="${(FW - sv).toFixed(2)}" y="0" width="${sv}" height="${H}"/>`,
  ];

  // Optional one-way degassing valve reference zone on upper center of Front (standard specialty coffee spec)
  const valveCx = m.frontX0 + W * 0.5;
  const valveCy = Math.min(yShoulder + 22, st + 58);
  const valveGuide = `<circle class="valve" cx="${valveCx.toFixed(2)}" cy="${valveCy.toFixed(2)}" r="10.5"/>`;

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${FW}" height="${FH}" preserveAspectRatio="none" viewBox="0 0 ${FW} ${FH}">`,
    '<defs><style>',
    '.cut{fill:none;stroke:#ff0080;stroke-miterlimit:10;stroke-width:0.65px;}',
    '.seal{fill:#ff0080;fill-opacity:0.06;stroke:#ff0080;stroke-opacity:0.42;stroke-dasharray:2.5 2;stroke-width:0.42px;}',
    '.fold{fill:none;stroke:#ff0080;stroke-opacity:0.62;stroke-dasharray:3.5 2;stroke-width:0.5px;}',
    '.crease{fill:none;stroke:#ff0080;stroke-opacity:0.38;stroke-dasharray:2 2.5;stroke-width:0.4px;}',
    '.valve{fill:none;stroke:#ff0080;stroke-opacity:0.45;stroke-dasharray:1.8 1.8;stroke-width:0.42px;}',
    '</style></defs>',
    ...sealZones,
    ...foldLines,
    valveGuide,
    `<path class="cut" d="${cutPath}"/>`,
    '</svg>',
  ].join('');
}

function assembleUncompressedGlb(parts) {
  const chunks = [];
  const bufferViews = [];
  const accessors = [];
  const meshes = [];
  const nodes = [];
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

  // Clean matte white specialty coffee bag finish (users can recolor freely to kraft, matte black, foil, etc.)
  const materials = [
    {
      name: 'CoffeeBagSurface',
      pbrMetallicRoughness: {
        baseColorFactor: [0.949, 0.949, 0.941, 1], // #f2f2f0 clean matte white specialty coffee bag
        metallicFactor: 0.0,
        roughnessFactor: 0.78,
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

  return writeGlb(
    {
      asset: { version: '2.0', generator: 'LabelLab3D Side-Gusset Coffee Bag Importer v1' },
      scene: 0,
      scenes: [{ name: 'CoffeeBagGusset_250g_90x250x60mm', nodes: nodes.map((_, i) => i) }],
      nodes,
      meshes,
      materials,
      accessors,
      bufferViews,
      buffers: [{ byteLength: offset }],
    },
    Buffer.concat(chunks),
  );
}

function sdRoundedRect(x, z, hx, hz, r) {
  const qx = Math.abs(x) - (hx - r);
  const qz = Math.abs(z) - (hz - r);
  return Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - r;
}

/**
 * Extract the exact ordered outer boundary loop of CoffeeBagBottom starting from the
 * Back-Left corner (-X, -Z) and going Back -> Right -> Front -> Left (matching outward -Y winding).
 */
function extractBottomBoundaryLoop(pos, norm, uv, indices) {
  const edgeCount = new Map();
  const nextMap = new Map();
  for (let i = 0; i < indices.length; i += 3) {
    const tri = [indices[i], indices[i + 1], indices[i + 2]];
    for (let k = 0; k < 3; k++) {
      const a = tri[k];
      const b = tri[(k + 1) % 3];
      const key = a < b ? `${a}_${b}` : `${b}_${a}`;
      edgeCount.set(key, (edgeCount.get(key) || 0) + 1);
    }
  }
  for (let i = 0; i < indices.length; i += 3) {
    const tri = [indices[i], indices[i + 1], indices[i + 2]];
    for (let k = 0; k < 3; k++) {
      const a = tri[k];
      const b = tri[(k + 1) % 3];
      const key = a < b ? `${a}_${b}` : `${b}_${a}`;
      if (edgeCount.get(key) === 1) nextMap.set(a, b);
    }
  }

  const startRaw = nextMap.keys().next().value;
  const rawLoop = [];
  let cur = startRaw;
  while (rawLoop.length < nextMap.size + 4) {
    rawLoop.push(cur);
    cur = nextMap.get(cur);
    if (cur === startRaw || cur === undefined) break;
  }
  assert.equal(cur, startRaw, 'CoffeeBagBottom outer boundary loop must be closed');

  // Rotate to start cleanly at the Back-Left (-X, -Z) 45° corner vertex
  let bestCornerIdx = 0;
  let bestScore = Infinity;
  for (let i = 0; i < rawLoop.length; i++) {
    const vi = rawLoop[i];
    const x = pos[vi * 3] * 1000;
    const z = pos[vi * 3 + 2] * 1000;
    const score = x / 42.5 + z / 30.0;
    if (score < bestScore) {
      bestScore = score;
      bestCornerIdx = i;
    }
  }

  const ordered = [];
  for (let i = 0; i < rawLoop.length; i++) {
    const vi = rawLoop[(bestCornerIdx + i) % rawLoop.length];
    ordered.push({
      x: pos[vi * 3] * 1000,
      y: pos[vi * 3 + 1] * 1000,
      z: pos[vi * 3 + 2] * 1000,
      nx: norm[vi * 3],
      ny: norm[vi * 3 + 1],
      nz: norm[vi * 3 + 2],
      u: uv[vi * 2],
      v: uv[vi * 2 + 1],
    });
  }

  const dx = ordered[4].x - ordered[0].x;
  assert.ok(dx > 0, `Expected Back edge to progress +X, got dx=${dx}`);

  const findCorner = (sx, sz) => {
    let bi = 0;
    let bs = -Infinity;
    for (let i = 0; i < ordered.length; i++) {
      const s = (ordered[i].x / 42.5) * sx + (ordered[i].z / 30.0) * sz;
      if (s > bs) {
        bs = s;
        bi = i;
      }
    }
    return bi;
  };
  return { ordered, corners: [0, findCorner(1, -1), findCorner(1, 1), findCorner(-1, 1)] };
}

/**
 * Evaluate authentic folded laminated coffee-bag bottom relief yMm (mm) at (xMm, zMm):
 * - Smooth standing perimeter heat-seal rim resting flush at Y = 0.000 mm with a subtle continuous
 *   thermal weld border impression line.
 * - Soft-beveled ~1.35 mm folded recess into the block-bottom cavity (strictly inside body walls).
 * - Four crisp 45° diagonal gusset folds separating overlapping Front/Back trapezoidal panels from
 *   tucked Left/Right triangular side-gusset ears, plus subtle filled-bag pillowing.
 * - Authentic folded horizontal center heat-seal fin (~8.6 mm wide, ~0.62 mm multi-layer thickness)
 *   spanning cleanly across the cavity with crisp fold hinge, overhanging cut-edge lip, and fine
 *   transverse thermal heat-seal crimp ribs.
 */
function evaluateSculptedBottomY(xMm, zMm, geomCtx) {
  const { cx, cz, cavHx, cavHz, cavR } = geomCtx;
  const xl = xMm - cx;
  const zl = zMm - cz;

  const sdCav = sdRoundedRect(xl, zl, cavHx, cavHz, cavR);
  const recessFrac = smoothstep(0.75, -1.15, sdCav);

  // Smooth standing perimeter heat-seal rim (dead flush on Y = 0.000 mm) + thermal weld line
  const rimWeldLine = 0.14 * Math.exp(-Math.pow((sdCav - 1.25) / 0.42, 2));
  const rimFlatBand = 0.05 * smoothstep(1.6, 2.8, sdCav) * (1 - smoothstep(3.6, 4.6, sdCav));
  const yRim = rimWeldLine + rimFlatBand;

  if (recessFrac <= 1e-5) {
    return yRim;
  }

  // Folded block-bottom cavity geometry (exact 45° gusset corner folds to (±xJ, 0))
  const hxEff = cavHx - 0.6;
  const hzEff = cavHz - 0.6;
  const xJ = Math.max(4.0, hxEff - hzEff);

  const triCoord = Math.abs(xl) - xJ - Math.abs(zl);
  const dDiag = triCoord * Math.SQRT1_2;

  const wallFade = smoothstep(-0.25, -2.2, sdCav);
  const diagActive = smoothstep(xJ - 2.0, xJ + 0.6, Math.abs(xl)) * wallFade;

  const flapLayerStep =
    0.48 *
    smoothstep(-0.55, 0.55, dDiag) *
    smoothstep(xJ - 1.4, xJ + 1.2, Math.abs(xl));
  const diagTuckGroove = 0.44 * Math.exp(-Math.pow((dDiag - 0.24) / 0.52, 2)) * diagActive;
  const diagEdgeRoll = -0.18 * Math.exp(-Math.pow((dDiag + 0.88) / 1.15, 2)) * diagActive;

  const triInteriorMask = smoothstep(xJ - 0.4, xJ + 2.8, Math.abs(xl)) * wallFade;
  const earCenterCrease = 0.38 * Math.exp(-Math.pow(zl / 0.65, 2)) * triInteriorMask;

  // Gentle filled-bag weight pillowing & flexible film relaxation on Front/Back trapezoids
  const fbMask = 1 - smoothstep(-1.0, 0.9, dDiag);
  const nx = clamp(xl / hxEff, -1, 1);
  const nz = clamp(zl / hzEff, -1, 1);
  const pillow =
    -0.42 *
    fbMask *
    Math.pow(Math.max(0, 1 - nx * nx), 0.72) *
    Math.pow(Math.max(0, 1 - nz * nz), 0.72) *
    wallFade;
  const softFilmWave =
    wallFade *
    fbMask *
    (0.08 * Math.sin(xl * 0.21 + (zl > 0 ? 0.5 : -0.7)) * Math.cos(zl * 0.24) +
      0.04 * Math.sin(xl * 0.38 - zl * 0.30));

  const yFloor =
    1.36 +
    flapLayerStep +
    diagTuckGroove +
    diagEdgeRoll +
    earCenterCrease +
    pillow +
    softFilmWave;

  // Folded transverse center heat-seal fin (hinge at +1.4 mm, cut edge at -7.2 mm -> 8.6 mm width)
  const zHinge = 1.4;
  const zCut = -7.2;
  const finBackProgress = clamp((zHinge - zl) / Math.max(1e-4, zHinge - zCut), 0, 1);
  const xFinHalfAtZ = 36.8 - 3.4 * finBackProgress;

  const maskX = 1 - smoothstep(xFinHalfAtZ - 0.55, xFinHalfAtZ + 0.35, Math.abs(xl));
  const maskZFront = 1 - smoothstep(zHinge - 0.55, zHinge + 0.35, zl);
  const maskZBack = smoothstep(zCut - 0.22, zCut + 0.35, zl);
  const finMask = maskX * maskZFront * maskZBack * smoothstep(-0.05, -0.95, sdCav);

  const finSpanX = 1 - smoothstep(xFinHalfAtZ - 0.1, xFinHalfAtZ + 1.4, Math.abs(xl));
  const hingeCrease = 0.50 * Math.exp(-Math.pow((zl - (zHinge + 0.48)) / 0.50, 2)) * finSpanX * wallFade;
  const cutEdgeShadow = 0.36 * Math.exp(-Math.pow((zl - (zCut - 0.46)) / 0.55, 2)) * finSpanX * wallFade;
  const endBandZ =
    smoothstep(zCut - 0.40, zCut + 0.40, zl) *
    (1 - smoothstep(zHinge - 0.30, zHinge + 0.40, zl));
  const endShadow =
    0.26 * Math.exp(-Math.pow((Math.abs(xl) - (xFinHalfAtZ + 0.42)) / 0.52, 2)) * endBandZ * wallFade;

  const finFoldCrown = -0.10 * Math.exp(-Math.pow((zl - (zHinge - 0.55)) / 0.68, 2));
  const finOrganicRelax = 0.05 * Math.sin(xl * 0.13 + 0.4) * (1 - smoothstep(26, 35, Math.abs(xl)));

  // Fine industrial transverse thermal heat-seal crimp ribs across the folded fin face
  const finCrimpEnvZ =
    smoothstep(zCut + 0.45, zCut + 1.05, zl) *
    (1 - smoothstep(zHinge - 1.40, zHinge - 0.75, zl));
  const finCrimpEnvX = 1 - smoothstep(xFinHalfAtZ - 1.8, xFinHalfAtZ - 0.6, Math.abs(xl));
  const finPitch = 2.2;
  const finRib = Math.pow(0.5 * (1 - Math.cos((xl * Math.PI * 2) / finPitch)), 0.90);
  const finBorderLine =
    0.10 * Math.exp(-Math.pow((zl - (zCut + 0.72)) / 0.25, 2)) +
    0.10 * Math.exp(-Math.pow((zl - (zHinge - 1.15)) / 0.25, 2));
  const backTubeStep = 0.09 * smoothstep(-0.50, 0.50, xl) * (1 - smoothstep(14, 28, Math.abs(xl)));

  const yFinSurface =
    0.56 +
    finFoldCrown +
    finOrganicRelax +
    0.18 * finRib * finCrimpEnvZ * finCrimpEnvX +
    finBorderLine * finCrimpEnvX +
    backTubeStep;

  const yCavityWithCreases = yFloor + hingeCrease + cutEdgeShadow + endShadow;
  const yCavity = yCavityWithCreases * (1 - finMask) + yFinSurface * finMask;

  return Math.max(0, yRim * (1 - recessFrac) + yCavity * recessFrac);
}

function buildAdaptiveCoords(stops) {
  const out = [];
  for (let s = 0; s < stops.length - 1; s++) {
    const [a, count] = stops[s];
    const [b] = stops[s + 1];
    for (let i = s === 0 ? 0 : 1; i <= count; i++) {
      out.push(a + ((b - a) * i) / count);
    }
  }
  return out;
}

/**
 * Rebuild CoffeeBagBottom with a 100% watertight, high-resolution sculpted folded bottom mesh
 * stitched bit-for-bit to the exact 112 outer perimeter vertices of the base coffee bag.
 */
function buildSculptedCoffeeBagBottom(origBottom, spec) {
  const m = computeDielineMetrics(spec);
  const { ordered: loop0, corners } = extractBottomBoundaryLoop(
    origBottom.pos,
    origBottom.norm,
    origBottom.uv,
    origBottom.indices,
  );
  const N0 = loop0.length;
  const [cBL, cBR, cFR, cFL] = corners;
  const nBack0 = cBR - cBL;
  const nRight0 = cFR - cBR;
  const nFront0 = cFL - cFR;
  const nLeft0 = N0 - cFL;
  assert.equal(nBack0, nFront0, 'Symmetric Back/Front boundary segments');
  assert.equal(nRight0, nLeft0, 'Symmetric Left/Right boundary segments');

  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const p of loop0) {
    if (p.x < minX) minX = p.x; if (p.x > maxX) maxX = p.x;
    if (p.z < minZ) minZ = p.z; if (p.z > maxZ) maxZ = p.z;
  }
  const cx = 0.5 * (minX + maxX);
  const cz = 0.5 * (minZ + maxZ);

  const geomCtx = {
    cx,
    cz,
    cavHx: 37.3,
    cavHz: 23.5,
    cavR: 3.0,
  };

  const evalUv = (xMm, zMm) => {
    const uNorm = clamp((xMm - minX) / Math.max(1e-4, maxX - minX), 0, 1);
    const vNorm = clamp((maxZ - zMm) / Math.max(1e-4, maxZ - minZ), 0, 1);
    return [
      (m.frontX0 + uNorm * spec.widthMm) / m.frameWidthMm,
      (m.bottomY0 + vNorm * spec.gussetMm) / m.frameHeightMm,
    ];
  };

  const inNorm0 = loop0.map((p, i) => {
    const prev = loop0[(i - 1 + N0) % N0];
    const next = loop0[(i + 1) % N0];
    const tx = next.x - prev.x;
    const tz = next.z - prev.z;
    let nx = -tz;
    let nz = tx;
    const len = Math.hypot(nx, nz) || 1;
    return [nx / len, nz / len];
  });

  const multX = 4;
  const multZ = 3;
  const NX = nBack0 * multX;
  const NZ = nRight0 * multZ;
  const NHi = 2 * (NX + NZ);

  const gridHx = 37.9;
  const gridHz = 24.1;

  const xs = buildAdaptiveCoords([
    [cx - gridHx, 5],
    [cx - 35.5, 110],
    [cx + 35.5, 5],
    [cx + gridHx, 0],
  ]);
  assert.equal(xs.length, NX + 1);

  const zs = buildAdaptiveCoords([
    [cz - gridHz, 5],
    [cz - 21.5, 14],
    [cz - 8.8, 12],
    [cz - 5.6, 12],
    [cz - 0.2, 12],
    [cz + 3.0, 18],
    [cz + 21.5, 5],
    [cz + gridHz, 0],
  ]);
  assert.equal(zs.length, NZ + 1);

  const posList = [];
  const uvList = [];
  const idxList = [];
  const addV = (xMm, yMm, zMm, u, v) => {
    const id = posList.length / 3;
    posList.push(xMm / 1000, yMm / 1000, zMm / 1000);
    uvList.push(u, v);
    return id;
  };

  // Ring 0: exact 112 outer boundary vertices stitched to the 4 body panels
  const ring0Ids = [];
  for (let i = 0; i < N0; i++) {
    const p = loop0[i];
    ring0Ids.push(addV(p.x, p.y, p.z, p.u, p.v));
  }

  // Ring 0b & Ring 1: authentic convex rounded outer rim lip (+0.06 mm outward crown) curving down to flat Y = 0.000 mm
  const ring0bIds = [];
  for (let i = 0; i < N0; i++) {
    const p = loop0[i];
    const [inx, inz] = inNorm0[i];
    const x = p.x - inx * 0.06;
    const z = p.z - inz * 0.06;
    const [u, v] = evalUv(x, z);
    ring0bIds.push(addV(x, p.y * 0.45, z, u, v));
  }

  const ring1Pts = [];
  const ring1Ids = [];
  for (let i = 0; i < N0; i++) {
    const p = loop0[i];
    const [inx, inz] = inNorm0[i];
    const x = p.x + inx * 0.22;
    const z = p.z + inz * 0.22;
    const [u, v] = evalUv(x, z);
    ring1Pts.push({ x, z, u, v });
    ring1Ids.push(addV(x, 0.0, z, u, v));
  }

  const stitchSameCountRings = (outerIds, innerIds) => {
    const n = outerIds.length;
    for (let i = 0; i < n; i++) {
      const ni = (i + 1) % n;
      const a = outerIds[i];
      const b = outerIds[ni];
      const ai = innerIds[i];
      const bi = innerIds[ni];
      idxList.push(a, b, bi, a, bi, ai);
    }
  };
  stitchSameCountRings(ring0Ids, ring0bIds);
  stitchSameCountRings(ring0bIds, ring1Ids);

  const gridPerimCoords = [];
  for (let ix = 0; ix < NX; ix++) gridPerimCoords.push([xs[ix], zs[0]]);
  for (let iz = 0; iz < NZ; iz++) gridPerimCoords.push([xs[NX], zs[iz]]);
  for (let ix = NX; ix > 0; ix--) gridPerimCoords.push([xs[ix], zs[NZ]]);
  for (let iz = NZ; iz > 0; iz--) gridPerimCoords.push([xs[0], zs[iz]]);

  const sideMults = [
    { start: cBL, count: nBack0, mult: multX },
    { start: cBR, count: nRight0, mult: multZ },
    { start: cFR, count: nFront0, mult: multX },
    { start: cFL, count: nLeft0, mult: multZ },
  ];
  const outerSubPts = [];
  const hiToRing1Edge = [];
  for (const seg of sideMults) {
    for (let k = 0; k < seg.count; k++) {
      const iA = (seg.start + k) % N0;
      const iB = (seg.start + k + 1) % N0;
      const pA = ring1Pts[iA];
      const pB = ring1Pts[iB];
      hiToRing1Edge.push({ iA, iB, hiStart: outerSubPts.length, mult: seg.mult });
      for (let mStep = 0; mStep < seg.mult; mStep++) {
        const f = mStep / seg.mult;
        outerSubPts.push([pA.x + (pB.x - pA.x) * f, pA.z + (pB.z - pA.z) * f]);
      }
    }
  }

  const rimT = [0.14, 0.32, 0.50, 0.66, 0.78, 0.88, 0.95];
  const rimRingIds = [];
  for (const t of rimT) {
    const ids = [];
    for (let i = 0; i < NHi; i++) {
      const [ox, oz] = outerSubPts[i];
      const [gx, gz] = gridPerimCoords[i];
      const x = ox + (gx - ox) * t;
      const z = oz + (gz - oz) * t;
      const y = t <= 0.15 ? 0.0 : evaluateSculptedBottomY(x, z, geomCtx);
      const [u, v] = evalUv(x, z);
      ids.push(addV(x, y, z, u, v));
    }
    rimRingIds.push(ids);
  }

  // Planar 1->3/4 transition strictly on flat Y = 0 standing rim
  const ring2Ids = rimRingIds[0];
  for (const e of hiToRing1Edge) {
    const a = ring1Ids[e.iA];
    const b = ring1Ids[e.iB];
    const mid = Math.floor(e.mult / 2);
    for (let s = 0; s < mid; s++) {
      const i0 = ring2Ids[(e.hiStart + s) % NHi];
      const i1 = ring2Ids[(e.hiStart + s + 1) % NHi];
      idxList.push(a, i1, i0);
    }
    const iMid = ring2Ids[(e.hiStart + mid) % NHi];
    idxList.push(a, b, iMid);
    for (let s = mid; s < e.mult; s++) {
      const i0 = ring2Ids[(e.hiStart + s) % NHi];
      const i1 = ring2Ids[(e.hiStart + s + 1) % NHi];
      idxList.push(b, i1, i0);
    }
  }

  for (let r = 0; r < rimRingIds.length - 1; r++) {
    stitchSameCountRings(rimRingIds[r], rimRingIds[r + 1]);
  }

  // High-resolution interior Cartesian grid aligned with 45° diagonal creases & horizontal center fin
  const stride = NX + 1;
  const gridBase = posList.length / 3;
  for (let iz = 0; iz <= NZ; iz++) {
    const z = zs[iz];
    for (let ix = 0; ix <= NX; ix++) {
      const x = xs[ix];
      const y = evaluateSculptedBottomY(x, z, geomCtx);
      const [u, v] = evalUv(x, z);
      addV(x, y, z, u, v);
    }
  }

  const gridPerimIds = [];
  for (let ix = 0; ix < NX; ix++) gridPerimIds.push(gridBase + 0 * stride + ix);
  for (let iz = 0; iz < NZ; iz++) gridPerimIds.push(gridBase + iz * stride + NX);
  for (let ix = NX; ix > 0; ix--) gridPerimIds.push(gridBase + NZ * stride + ix);
  for (let iz = NZ; iz > 0; iz--) gridPerimIds.push(gridBase + iz * stride + 0);

  stitchSameCountRings(rimRingIds[rimRingIds.length - 1], gridPerimIds);

  for (let iz = 0; iz < NZ; iz++) {
    for (let ix = 0; ix < NX; ix++) {
      const a = gridBase + iz * stride + ix;
      const b = a + 1;
      const c = gridBase + (iz + 1) * stride + ix;
      const d = c + 1;
      const cellX = 0.5 * (xs[ix] + xs[ix + 1]) - cx;
      const cellZ = 0.5 * (zs[iz] + zs[iz + 1]) - cz;
      if (cellX * cellZ >= 0) {
        idxList.push(a, b, d, a, d, c);
      } else {
        idxList.push(a, b, c, b, d, c);
      }
    }
  }

  const pos = new Float32Array(posList);
  const uv = new Float32Array(uvList);
  const indices = new Uint32Array(idxList);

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
  for (let i = 0; i < norm.length; i += 3) {
    const l = Math.hypot(norm[i], norm[i + 1], norm[i + 2]) || 1;
    norm[i] /= l;
    norm[i + 1] /= l;
    norm[i + 2] /= l;
  }

  // Preserve exact original welded seam normals on Ring 0 so outer rim edge stays 100% seamless
  for (let i = 0; i < N0; i++) {
    const vi = ring0Ids[i] * 3;
    norm[vi] = loop0[i].nx;
    norm[vi + 1] = loop0[i].ny;
    norm[vi + 2] = loop0[i].nz;
  }

  // Watertightness & wall-clearance invariants
  const ec = new Map();
  for (let i = 0; i < indices.length; i += 3) {
    const t = [indices[i], indices[i + 1], indices[i + 2]];
    for (let k = 0; k < 3; k++) {
      const a = t[k];
      const b = t[(k + 1) % 3];
      const key = a < b ? `${a}_${b}` : `${b}_${a}`;
      ec.set(key, (ec.get(key) || 0) + 1);
    }
  }
  let boundaryEdges = 0;
  let nonManifold = 0;
  for (const c of ec.values()) {
    if (c === 1) boundaryEdges++;
    else if (c > 2) nonManifold++;
  }
  assert.equal(boundaryEdges, N0, `Sculpted bottom must remain watertight (${N0} boundary edges)`);
  assert.equal(nonManifold, 0, 'Sculpted bottom must have zero non-manifold edges');

  return { name: 'CoffeeBagBottom', pos, norm, uv, indices };
}

async function main() {
  let parts;
  if (fs.existsSync(SOURCE_OBJ)) {
    console.log(`Importing & subdividing ${SOURCE_OBJ} (Catmull-Clark level ${SUBDIV_LEVEL})...`);

    const parsed = parseObj(SOURCE_OBJ);
    const { quadPanels: initPanels, islandBounds } = classifyIslands(parsed.verts, parsed.uvs, parsed.quads);

    let mesh = {
      verts: parsed.verts,
      uvs: parsed.uvs,
      quads: parsed.quads,
      quadPanels: initPanels,
    };
    for (let s = 0; s < SUBDIV_LEVEL; s++) {
      mesh = catmullClarkSubdivide(mesh.verts, mesh.uvs, mesh.quads, mesh.quadPanels);
    }
    console.log(`Subdivided mesh: ${mesh.verts.length} verts, ${mesh.quads.length} quads (${mesh.quads.length * 2} tris)`);

    const normVerts = normalizeToBaseSpec(mesh.verts, BASE_SPEC);
    const weldedNorms = computeWeldedNormals(normVerts, mesh.quads);
    parts = buildPanelParts(
      normVerts,
      weldedNorms,
      mesh.uvs,
      mesh.quads,
      mesh.quadPanels,
      islandBounds,
      BASE_SPEC,
    );
  } else {
    assert.ok(fs.existsSync(OUT_GLB), `Neither source OBJ (${SOURCE_OBJ}) nor existing base GLB (${OUT_GLB}) found`);
    console.log(`Source OBJ not found locally; rebuilding sculpted bottom deterministically from ${OUT_GLB}...`);
    const existingBytes = fs.readFileSync(OUT_GLB);
    const { document } = parseGlb(existingBytes);
    const decoded = await decodeDracoPrimitives(existingBytes);
    parts = decoded.map((d) => ({
      name: document.nodes[d.mi].name,
      pos: new Float32Array(d.attributes.POSITION),
      norm: new Float32Array(d.attributes.NORMAL),
      uv: new Float32Array(d.attributes.TEXCOORD_0),
      indices: new Uint32Array(d.indices),
    }));
  }

  // Upgrade CoffeeBagBottom with authentic sculpted standing heat-seal rim, 45° gusset folds & folded center fin
  const bottomIdx = parts.findIndex((p) => p.name === 'CoffeeBagBottom');
  assert.ok(bottomIdx >= 0, 'CoffeeBagBottom panel must exist');
  parts[bottomIdx] = buildSculptedCoffeeBagBottom(parts[bottomIdx], BASE_SPEC);
  console.log(
    `Sculpted CoffeeBagBottom: ${parts[bottomIdx].pos.length / 3} verts, ${parts[bottomIdx].indices.length / 3} tris`,
  );

  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const part of parts) {
    for (let i = 0; i < part.pos.length; i += 3) {
      const x = part.pos[i], y = part.pos[i + 1], z = part.pos[i + 2];
      assert.ok(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z), `Finite vertex in ${part.name}`);
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
      if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
    }
  }
  const spanX = (maxX - minX) * 1000;
  const spanY = (maxY - minY) * 1000;
  const spanZ = (maxZ - minZ) * 1000;
  console.log('Base 250g Coffee Bag measured bounds (mm):', {
    widthX: Number(spanX.toFixed(2)),
    heightY: Number(spanY.toFixed(2)),
    depthZ: Number(spanZ.toFixed(2)),
    minY_mm: Number((minY * 1000).toFixed(4)),
  });
  assert.ok(Math.abs(minY * 1000) < 1e-3, 'Stands flush on Y=0');
  assert.ok(Math.abs(spanX - BASE_SPEC.widthMm) < 0.05, 'Exact base width');
  assert.ok(Math.abs(spanY - BASE_SPEC.heightMm) < 0.05, 'Exact base height');
  assert.ok(Math.abs(spanZ - BASE_SPEC.gussetMm) < 0.05, 'Exact base depth');

  const uncompressed = assembleUncompressedGlb(parts);
  console.log(`Uncompressed GLB: ${(uncompressed.length / 1024).toFixed(1)} KB`);

  const packed = await compressDraco(uncompressed, {
    positionBits: 18,
    normalBits: 14,
    uvBits: 16,
    method: 'edgebreaker',
  });

  fs.mkdirSync(path.dirname(OUT_GLB), { recursive: true });
  fs.writeFileSync(OUT_GLB, packed.bytes);
  console.log(`Draco GLB written: ${OUT_GLB} (${(packed.bytes.length / 1024).toFixed(1)} KB, saved ${packed.compression.savedPercent}%)`);

  fs.mkdirSync(DIELINE_DIR, { recursive: true });
  const sizesManifest = {};
  for (const spec of COFFEE_BAG_SPECS) {
    const m = computeDielineMetrics(spec);
    const guideSrc = `/assets/dielines/${spec.id}.svg`;
    fs.writeFileSync(path.join(ROOT, 'public', guideSrc), buildCoffeeBagDielineSvg(spec), 'utf8');
    sizesManifest[spec.id] = {
      weightGrams: spec.weightGrams,
      weightLabel: spec.weightLabel,
      volumeMl: spec.volumeMl,
      widthMm: spec.widthMm,
      heightMm: spec.heightMm,
      gussetMm: spec.gussetMm,
      maxDepthMm: spec.gussetMm,
      sideSealMm: spec.sideSealMm,
      bottomSealMm: spec.bottomSealMm,
      topSealMm: spec.topSealMm,
      shoulderHeightMm: spec.shoulderHeightMm,
      zipFromTopMm: 0,
      notchFromTopMm: 0,
      frameWidthMm: m.frameWidthMm,
      frameHeightMm: m.frameHeightMm,
      guideSrc,
      ...(spec.popular ? { popular: true } : {}),
    };
  }
  console.log(`Generated ${COFFEE_BAG_SPECS.length} exact 1:1 mm Coffee Bag SVG dielines in ${DIELINE_DIR}`);

  const manifest = {
    id: 'coffee-bag-gusset',
    src: '/models/pouches/coffee-bag-gusset.glb',
    poster: '/models/pouches/coffee-bag-gusset-poster.webp',
    bytes: packed.bytes.length,
    sha256: hash(packed.bytes),
    baseSpec: {
      id: BASE_SPEC.id,
      weightGrams: BASE_SPEC.weightGrams,
      widthMm: BASE_SPEC.widthMm,
      heightMm: BASE_SPEC.heightMm,
      gussetMm: BASE_SPEC.gussetMm,
      sideSealMm: BASE_SPEC.sideSealMm,
      bottomSealMm: BASE_SPEC.bottomSealMm,
      topSealMm: BASE_SPEC.topSealMm,
      shoulderHeightMm: BASE_SPEC.shoulderHeightMm,
      zipFromTopMm: 0,
      notchFromTopMm: 0,
    },
    materialSlots: {
      label: ['CoffeeBagSurface'],
    },
    sizes: sizesManifest,
    compression: packed.compression,
  };
  fs.writeFileSync(OUT_MANIFEST, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  console.log(`Manifest written: ${OUT_MANIFEST}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
