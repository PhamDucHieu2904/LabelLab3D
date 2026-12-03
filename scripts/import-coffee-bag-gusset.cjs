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
const { writeGlb, hash } = require('./lib/bottle-compression.cjs');
const { compressDraco } = require('./lib/draco-bottle-compression.cjs');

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
  const t = clamp((x - e0) / Math.max(1e-8, e1 - e0), 0, 1);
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

  // Top fin seal, bottom rim seal & 4 vertical corner quad-seal zones
  const sealZones = [
    `<rect class="seal" x="${m.frontX0}" y="0" width="${W}" height="${st}"/>`,
    `<rect class="seal" x="${m.backX0}" y="0" width="${W}" height="${st}"/>`,
    `<rect class="seal" x="0" y="${(H - sb).toFixed(2)}" width="${FW}" height="${sb}"/>`,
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

async function main() {
  assert.ok(fs.existsSync(SOURCE_OBJ), `Source OBJ missing: ${SOURCE_OBJ}`);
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
  const parts = buildPanelParts(
    normVerts,
    weldedNorms,
    mesh.uvs,
    mesh.quads,
    mesh.quadPanels,
    islandBounds,
    BASE_SPEC,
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
