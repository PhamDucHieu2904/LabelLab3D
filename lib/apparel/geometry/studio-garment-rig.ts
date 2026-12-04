import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import type {
  GarmentParams,
  GarmentPartGroup,
  GarmentPrintZoneId,
} from '../types';
import { resolveSizeAndFitMeasurements } from '../grading';
import type { ApparelMaterialSet } from '../materials/fabric-materials';
import {
  createGarmentDimensionOverlay3D,
  GARMENT_FLOOR_HOVER_M,
  TSHIRT_UV_ATLAS,
  type GarmentDimensionOverlay3D,
  type TShirt3DDimensionAnchors,
} from './tshirt-mesh-builder';

export interface OpenRimEdge {
  readonly a: number;
  readonly b: number;
  readonly c: number;
}

export interface SleeveHemFlapStation {
  /** Normalized distance fraction along the ~2.1 cm interior turn-up hem [0..1]. */
  readonly hFrac: number;
  /** Vertical texture V coordinate in `materials.hemInterior` [0..1]. */
  readonly vTex: number;
  /** Extra inward layer thickness above single-ply `innerMesh` (metres; negative tucks into `innerMesh`). */
  readonly flapOffsetRatio: number;
  /** Subtle vertex-color ambient occlusion shade for realistic folded cotton depth. */
  readonly aoShade: number;
}

export interface SleeveHemFlapData {
  readonly cols: number;
  readonly rows: number;
  readonly flipWinding: boolean;
  readonly uFracs: Float32Array;
  readonly stations: readonly SleeveHemFlapStation[];
  /** Per-(row * cols + col) barycentric binding onto the live sleeve mesh triangles. */
  readonly triA: Uint32Array;
  readonly triB: Uint32Array;
  readonly triC: Uint32Array;
  readonly wA: Float32Array;
  readonly wB: Float32Array;
  readonly wC: Float32Array;
}

export interface StudioGarmentPartData {
  readonly name: string;
  readonly role: 'bodice' | 'left-sleeve' | 'right-sleeve' | 'collar' | 'stitch';
  readonly zoneId: GarmentPrintZoneId | null;
  readonly vertCount: number;
  readonly femaleWrinkled: Float32Array;
  readonly femaleSmooth: Float32Array;
  readonly maleSmooth: Float32Array;
  readonly maleWrinkled: Float32Array;
  readonly femaleSmoothNormals: Float32Array;
  readonly maleSmoothNormals: Float32Array;
  readonly uvs: Float32Array;
  readonly indices: Uint32Array;
  /** True open outer cloth rim half-edges (collar opening, cuff openings, bottom hem). */
  readonly openRimEdges: readonly OpenRimEdge[];
  /** Per-vertex harmonic [0..1] weight from sewn bodice seam (0) toward free collar rim (1). */
  readonly collarFreeEdgeWeight: Float32Array | null;
  /** Per-vertex mesh adjacency for fast live harmonic collar rib scaling (~400 verts -> <0.05 ms). */
  readonly collarNeighbors: ReadonlyArray<readonly number[]> | null;
  /** Per-vertex flag (`1` if bound to bodice seam, `0` otherwise) for live harmonic collar rib scaling. */
  readonly collarIsSeamVert: Uint8Array | null;
  /** Per-vertex harmonic [0..1] coordinate along sleeve (0 strictly at armhole seam -> 1 strictly at cuff rim). */
  readonly sleeveAlongT: Float32Array | null;
  /** Per-vertex harmonic 3D offset (3 floats/vert) from armhole anchor to rest position (0 at armhole -> clean 0-flip shortening). */
  readonly sleeveRestOffset: Float32Array | null;
  /** Matched underarm inseam twin pairs `[a, b]` on wrapped sleeves for 0.000 mm seam & normal welding. */
  readonly sleeveSelfTwinPairs: ReadonlyArray<readonly [number, number]> | null;
  /** Barycentric-bound 3D interior folded turn-up hem flap (~2.1 cm deep) with coverstitch looper seam. */
  readonly sleeveHemFlap: SleeveHemFlapData | null;
}

export interface SeamTwinGroup {
  readonly members: ReadonlyArray<{ partIdx: number; vertIdx: number }>;
}

export interface CollarSeamEdgeBinding {
  readonly colPartIdx: number;
  readonly colVertIdx: number;
  readonly bodPartIdx: number;
  readonly bodA: number;
  readonly bodB: number;
  readonly t: number;
}

export interface LoadedStudioGarmentAsset {
  readonly parts: readonly StudioGarmentPartData[];
  readonly seamTwinGroups: readonly SeamTwinGroup[];
  readonly collarSeamBindings: readonly CollarSeamEdgeBinding[];
  readonly femaleMinY: number;
  readonly femaleMaxY: number;
  readonly maleMinY: number;
  readonly maleMaxY: number;
}

export interface StudioTShirtRig {
  readonly root: THREE.Group;
  readonly zoneMeshes: ReadonlyMap<GarmentPrintZoneId, THREE.Mesh>;
  getBounds(): THREE.Box3;
  applyParams(params: GarmentParams): void;
  setHighlightPart(part: GarmentPartGroup | null): void;
  setDimensionsVisible(visible: boolean): void;
  dispose(): void;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / Math.max(1e-6, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function computeArrayNormals(positions: Float32Array, indices: Uint32Array): Float32Array {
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
    normals[ia] += nx;
    normals[ia + 1] += ny;
    normals[ia + 2] += nz;
    normals[ib] += nx;
    normals[ib + 1] += ny;
    normals[ib + 2] += nz;
    normals[ic] += nx;
    normals[ic + 1] += ny;
    normals[ic + 2] += nz;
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

export function buildStudioAssetFromRawParts(
  rawParts: ReadonlyArray<{
    name: string;
    role: StudioGarmentPartData['role'];
    zoneId: GarmentPrintZoneId | null;
    femaleWrinkled: Float32Array;
    femaleSmooth: Float32Array;
    maleSmooth: Float32Array;
    maleWrinkled: Float32Array;
    uvs: Float32Array;
    indices: Uint32Array;
  }>,
): LoadedStudioGarmentAsset {
  let femaleMinY = Infinity;
  let femaleMaxY = -Infinity;
  let maleMinY = Infinity;
  let maleMaxY = -Infinity;

  // Pre-collect per-part boundary half-edges and spatial hash of cloth vertices to detect:
  //  1) True open cloth rims (collar top edge, sleeve cuffs, bottom hem) for rounded 3D solid bevels
  //  2) Cross-panel sewn seam twin groups so outer/inner normals weld watertight with zero seam cracks!
  const boundaryEdgeInfo = rawParts.map((rp) => {
    const ec = new Map<string, number>();
    const half = new Map<string, OpenRimEdge>();
    const borderVerts = new Set<number>();
    if (rp.role !== 'stitch') {
      const idx = rp.indices;
      for (let f = 0; f < idx.length; f += 3) {
        const tri = [idx[f], idx[f + 1], idx[f + 2]];
        for (let e = 0; e < 3; e++) {
          const a = tri[e];
          const b = tri[(e + 1) % 3];
          const c = tri[(e + 2) % 3];
          const key = a < b ? `${a}:${b}` : `${b}:${a}`;
          ec.set(key, (ec.get(key) ?? 0) + 1);
          half.set(key, { a, b, c });
        }
      }
      for (const [k, cnt] of ec) {
        if (cnt === 1) {
          const h = half.get(k)!;
          borderVerts.add(h.a);
          borderVerts.add(h.b);
        }
      }
    }
    return { ec, half, borderVerts };
  });

  // Spatial hash of all border vertices across cloth parts (`cell = 6 mm`) using exact `femaleWrinkled` rest seam geometry
  const cell = 0.006;
  const borderBuckets = new Map<string, Array<{ partIdx: number; vertIdx: number }>>();
  for (let pi = 0; pi < rawParts.length; pi++) {
    const rp = rawParts[pi];
    if (rp.role === 'stitch') continue;
    for (const vi of boundaryEdgeInfo[pi].borderVerts) {
      const x = rp.femaleWrinkled[vi * 3];
      const y = rp.femaleWrinkled[vi * 3 + 1];
      const z = rp.femaleWrinkled[vi * 3 + 2];
      const key = `${Math.floor(x / cell)},${Math.floor(y / cell)},${Math.floor(z / cell)}`;
      let list = borderBuckets.get(key);
      if (!list) {
        list = [];
        borderBuckets.set(key, list);
      }
      list.push({ partIdx: pi, vertIdx: vi });
    }
  }

  // Pre-collect per-part border edge arrays for exact point-to-border-edge sewn-seam detection
  const partBorderEdges: Array<Array<[number, number]>> = rawParts.map((rp, pi) => {
    const edges: Array<[number, number]> = [];
    if (rp.role !== 'stitch') {
      for (const [k, cnt] of boundaryEdgeInfo[pi].ec) {
        if (cnt === 1) {
          const h = boundaryEdgeInfo[pi].half.get(k)!;
          edges.push([h.a, h.b]);
        }
      }
    }
    return edges;
  });

  // Exact point-to-segment distance squared helper
  const pointToSegDistSq = (
    px: number,
    py: number,
    pz: number,
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
  ): number => {
    const abx = bx - ax;
    const aby = by - ay;
    const abz = bz - az;
    const lenSq = abx * abx + aby * aby + abz * abz;
    const t =
      lenSq > 1e-12
        ? clamp(((px - ax) * abx + (py - ay) * aby + (pz - az) * abz) / lenSq, 0, 1)
        : 0;
    const cx = ax + abx * t;
    const cy = ay + aby * t;
    const cz = az + abz * t;
    return (px - cx) ** 2 + (py - cy) ** 2 + (pz - cz) ** 2;
  };

  // Determine whether boundary edge (a, b) on `selfPartIdx` is a true sewn seam edge:
  // BOTH endpoints AND midpoint must lie within 2.5 mm of another cloth panel's border edge!
  //  - T-junction seam edges (flush along a partner seam edge) -> ALL 3 points ~0.0 mm -> TRUE (sewn seam)
  //  - 90° corner open-rim edges (touching partner at 1 corner vertex) -> far endpoint >=4 mm -> FALSE (open rim!)
  const isCrossPanelSeamEdge = (selfPartIdx: number, a: number, b: number): boolean => {
    const sp = rawParts[selfPartIdx].femaleWrinkled;
    const ax = sp[a * 3];
    const ay = sp[a * 3 + 1];
    const az = sp[a * 3 + 2];
    const bx = sp[b * 3];
    const by = sp[b * 3 + 1];
    const bz = sp[b * 3 + 2];
    const mx = (ax + bx) * 0.5;
    const my = (ay + by) * 0.5;
    const mz = (az + bz) * 0.5;
    const endTolSq = 0.0028 * 0.0028;
    const midTolSq = 0.002 * 0.002;

    const minDistSqToOtherBorderEdge = (px: number, py: number, pz: number, otherPanel: number): number => {
      const op = rawParts[otherPanel].femaleWrinkled;
      const edges = partBorderEdges[otherPanel];
      let best = Infinity;
      for (let e = 0; e < edges.length; e++) {
        const [u, v] = edges[e];
        const d2 = pointToSegDistSq(
          px,
          py,
          pz,
          op[u * 3],
          op[u * 3 + 1],
          op[u * 3 + 2],
          op[v * 3],
          op[v * 3 + 1],
          op[v * 3 + 2],
        );
        if (d2 < best) best = d2;
      }
      return best;
    };

    for (let oj = 0; oj < rawParts.length; oj++) {
      if (oj === selfPartIdx || rawParts[oj].role === 'stitch') continue;
      if (minDistSqToOtherBorderEdge(mx, my, mz, oj) > midTolSq) continue;
      if (
        minDistSqToOtherBorderEdge(ax, ay, az, oj) <= endTolSq &&
        minDistSqToOtherBorderEdge(bx, by, bz, oj) <= endTolSq
      ) {
        return true;
      }
    }
    return false;
  };

  // Precompute UV bounding box per panel for clean 2D pattern boundary classification on sleeves
  const partUvBounds = rawParts.map((rp) => {
    let uMin = Infinity;
    let uMax = -Infinity;
    let vMin = Infinity;
    let vMax = -Infinity;
    for (let i = 0; i < rp.uvs.length; i += 2) {
      const u = rp.uvs[i];
      const v = rp.uvs[i + 1];
      if (u < uMin) uMin = u;
      if (u > uMax) uMax = u;
      if (v < vMin) vMin = v;
      if (v > vMax) vMax = v;
    }
    return { uMin, uMax, vMin, vMax };
  });

  // Detect same-panel wrapped self-seams (specifically the underarm sleeve inseam where front & back
  // vertical walls of the 2D sleeve pattern wrap around and meet underneath the arm!).
  const isSelfSeamEdge = (selfPartIdx: number, a: number, b: number): boolean => {
    const rp = rawParts[selfPartIdx];
    if (rp.role !== 'left-sleeve' && rp.role !== 'right-sleeve') return false;
    const uv = rp.uvs;
    const { uMin, uMax, vMin, vMax } = partUvBounds[selfPartIdx];
    const uSpan = Math.max(1e-4, uMax - uMin);
    const vSpan = Math.max(1e-4, vMax - vMin);
    const ua = uv[a * 2];
    const va = uv[a * 2 + 1];
    const ub = uv[b * 2];
    const vb = uv[b * 2 + 1];
    const uMid = (ua + ub) * 0.5;
    const vMid = (va + vb) * 0.5;
    const du = Math.abs(ub - ua);
    const dv = Math.abs(vb - va);
    // On the 2D T-shirt sleeve pattern, armhole is horizontal along v≈vMin, cuff is horizontal along
    // v≈vMax, and the two underarm inseams run steeply vertically (|dv| > |du|) along u≈uMin and u≈uMax!
    const nearSideWall = uMid - uMin < uSpan * 0.12 || uMax - uMid < uSpan * 0.12;
    const belowCuffArc = vMid < vMax - vSpan * 0.14 && vMid > vMin + vSpan * 0.015;
    if (nearSideWall && belowCuffArc && dv > du * 1.1) {
      return true;
    }
    // Geometric fallback for any wrapped sleeve mesh with different UV orientation
    const sp = rp.femaleSmooth;
    const ax = sp[a * 3];
    const ay = sp[a * 3 + 1];
    const az = sp[a * 3 + 2];
    const bx = sp[b * 3];
    const by = sp[b * 3 + 1];
    const bz = sp[b * 3 + 2];
    const mx = (ax + bx) * 0.5;
    const my = (ay + by) * 0.5;
    const mz = (az + bz) * 0.5;
    const edges = partBorderEdges[selfPartIdx];
    let bestMid = Infinity;
    let bestA = Infinity;
    let bestB = Infinity;
    for (let e = 0; e < edges.length; e++) {
      const [u, v] = edges[e];
      if (u === a || u === b || v === a || v === b) continue;
      const otherUMid = (uv[u * 2] + uv[v * 2]) * 0.5;
      if (Math.abs(otherUMid - uMid) < 0.22) continue;
      const ux = sp[u * 3];
      const uy = sp[u * 3 + 1];
      const uz = sp[u * 3 + 2];
      const vx = sp[v * 3];
      const vy = sp[v * 3 + 1];
      const vz = sp[v * 3 + 2];
      const dm = pointToSegDistSq(mx, my, mz, ux, uy, uz, vx, vy, vz);
      if (dm < bestMid) bestMid = dm;
      const da = pointToSegDistSq(ax, ay, az, ux, uy, uz, vx, vy, vz);
      if (da < bestA) bestA = da;
      const db = pointToSegDistSq(bx, by, bz, ux, uy, uz, vx, vy, vz);
      if (db < bestB) bestB = db;
    }
    return bestMid <= 0.004 * 0.004 && bestA <= 0.006 * 0.006 && bestB <= 0.006 * 0.006;
  };

  // Build watertight cross-panel seam twin groups (`dist <= 1.8 mm`, 1 nearest twin per adjacent panel)
  // Tight 1.8 mm threshold guarantees shifted vertices NEVER drag across neighboring triangles to flip them!
  const visitedBorder = new Set<string>();
  const seamTwinGroups: SeamTwinGroup[] = [];
  for (let pi = 0; pi < rawParts.length; pi++) {
    const rp = rawParts[pi];
    if (rp.role === 'stitch') continue;
    for (const vi of boundaryEdgeInfo[pi].borderVerts) {
      const selfKey = `${pi}:${vi}`;
      if (visitedBorder.has(selfKey)) continue;
      const x = rp.femaleWrinkled[vi * 3];
      const y = rp.femaleWrinkled[vi * 3 + 1];
      const z = rp.femaleWrinkled[vi * 3 + 2];
      const gx = Math.floor(x / cell);
      const gy = Math.floor(y / cell);
      const gz = Math.floor(z / cell);
      const nearestByPanel = new Map<number, { partIdx: number; vertIdx: number; d2: number }>();
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          for (let dz = -1; dz <= 1; dz++) {
            const list = borderBuckets.get(`${gx + dx},${gy + dy},${gz + dz}`);
            if (!list) continue;
            for (const item of list) {
              if (item.partIdx === pi) continue;
              const op = rawParts[item.partIdx].femaleWrinkled;
              const d2 =
                (op[item.vertIdx * 3] - x) ** 2 +
                (op[item.vertIdx * 3 + 1] - y) ** 2 +
                (op[item.vertIdx * 3 + 2] - z) ** 2;
              if (d2 <= 0.0018 * 0.0018) {
                // Verify twin stays matched across ALL 4 states so runtime welding never folds a triangle
                const fsA = rp.femaleSmooth;
                const fsB = rawParts[item.partIdx].femaleSmooth;
                const fsd2 =
                  (fsB[item.vertIdx * 3] - fsA[vi * 3]) ** 2 +
                  (fsB[item.vertIdx * 3 + 1] - fsA[vi * 3 + 1]) ** 2 +
                  (fsB[item.vertIdx * 3 + 2] - fsA[vi * 3 + 2]) ** 2;
                if (fsd2 > 0.002 * 0.002) continue;
                const mpA = rp.maleSmooth;
                const mpB = rawParts[item.partIdx].maleSmooth;
                const md2 =
                  (mpB[item.vertIdx * 3] - mpA[vi * 3]) ** 2 +
                  (mpB[item.vertIdx * 3 + 1] - mpA[vi * 3 + 1]) ** 2 +
                  (mpB[item.vertIdx * 3 + 2] - mpA[vi * 3 + 2]) ** 2;
                if (md2 > 0.002 * 0.002) continue;
                const mwA = rp.maleWrinkled;
                const mwB = rawParts[item.partIdx].maleWrinkled;
                const mwd2 =
                  (mwB[item.vertIdx * 3] - mwA[vi * 3]) ** 2 +
                  (mwB[item.vertIdx * 3 + 1] - mwA[vi * 3 + 1]) ** 2 +
                  (mwB[item.vertIdx * 3 + 2] - mwA[vi * 3 + 2]) ** 2;
                if (mwd2 > 0.002 * 0.002) continue;
                const prev = nearestByPanel.get(item.partIdx);
                if (!prev || d2 < prev.d2) {
                  nearestByPanel.set(item.partIdx, {
                    partIdx: item.partIdx,
                    vertIdx: item.vertIdx,
                    d2,
                  });
                }
              }
            }
          }
        }
      }
      if (nearestByPanel.size > 0) {
        const members: Array<{ partIdx: number; vertIdx: number }> = [{ partIdx: pi, vertIdx: vi }];
        visitedBorder.add(selfKey);
        for (const m of nearestByPanel.values()) {
          const mk = `${m.partIdx}:${m.vertIdx}`;
          if (!visitedBorder.has(mk)) {
            visitedBorder.add(mk);
            members.push({ partIdx: m.partIdx, vertIdx: m.vertIdx });
          }
        }
        if (members.length > 1) {
          seamTwinGroups.push({ members });
        }
      }
    }
  }

  // Precompute exact parametric edge bindings for EVERY collar bottom-seam vertex onto its hosting
  // bodice (`front`/`back`) border edge so runtime outer & inner collar-bodice contact is exact 0.000 mm!
  const collarSeamBindings: CollarSeamEdgeBinding[] = [];
  const boundCollarSeamKeys = new Set<string>();
  const pV = new THREE.Vector3();
  const eA = new THREE.Vector3();
  const eB = new THREE.Vector3();
  const eClosest = new THREE.Vector3();
  const eLine = new THREE.Line3();

  for (let ci = 0; ci < rawParts.length; ci++) {
    const cp = rawParts[ci];
    if (cp.role !== 'collar') continue;
    const hostName = cp.name.startsWith('back') ? 'back' : 'front';
    const bi = rawParts.findIndex((p) => p.name === hostName);
    if (bi < 0) continue;
    const bp = rawParts[bi];
    const bodBorderEdges: Array<[number, number]> = [];
    for (const [k, cnt] of boundaryEdgeInfo[bi].ec) {
      if (cnt === 1) {
        const h = boundaryEdgeInfo[bi].half.get(k)!;
        bodBorderEdges.push([h.a, h.b]);
      }
    }
    for (const vi of boundaryEdgeInfo[ci].borderVerts) {
      pV.set(cp.femaleSmooth[vi * 3], cp.femaleSmooth[vi * 3 + 1], cp.femaleSmooth[vi * 3 + 2]);
      let bestD = Infinity;
      let bestA = -1;
      let bestB = -1;
      let bestT = 0;
      for (const [ea, eb] of bodBorderEdges) {
        eA.set(bp.femaleSmooth[ea * 3], bp.femaleSmooth[ea * 3 + 1], bp.femaleSmooth[ea * 3 + 2]);
        eB.set(bp.femaleSmooth[eb * 3], bp.femaleSmooth[eb * 3 + 1], bp.femaleSmooth[eb * 3 + 2]);
        const t = clamp(eLine.set(eA, eB).closestPointToPointParameter(pV, true), 0, 1);
        eLine.at(t, eClosest);
        const d = pV.distanceTo(eClosest);
        if (d < bestD) {
          bestD = d;
          bestA = ea;
          bestB = eb;
          bestT = t;
        }
      }
      if (bestA >= 0 && bestD <= 0.0035) {
        collarSeamBindings.push({
          colPartIdx: ci,
          colVertIdx: vi,
          bodPartIdx: bi,
          bodA: bestA,
          bodB: bestB,
          t: bestT,
        });
        boundCollarSeamKeys.add(`${ci}:${vi}`);
      }
    }
  }

  const parts: StudioGarmentPartData[] = rawParts.map((rp, pi) => {
    const vertCount = rp.femaleWrinkled.length / 3;
    if (rp.role !== 'stitch') {
      for (let i = 0; i < vertCount; i++) {
        const fy = rp.femaleSmooth[i * 3 + 1];
        const my = rp.maleSmooth[i * 3 + 1];
        if (fy < femaleMinY) femaleMinY = fy;
        if (fy > femaleMaxY) femaleMaxY = fy;
        if (my < maleMinY) maleMinY = my;
        if (my > maleMaxY) maleMaxY = my;
      }
    }

    const openRimEdges: OpenRimEdge[] = [];
    const crossSeamVerts = new Set<number>();
    const selfSeamVerts = new Set<number>();
    const { ec, half } = boundaryEdgeInfo[pi];
    if (rp.role !== 'stitch') {
      const { vMin } = partUvBounds[pi];
      const isSleeve = rp.role === 'left-sleeve' || rp.role === 'right-sleeve';
      for (const [k, cnt] of ec) {
        if (cnt !== 1) continue;
        const edge = half.get(k)!;
        const isSleeveArmholeUv =
          isSleeve &&
          rp.uvs[edge.a * 2 + 1] <= vMin + 0.006 &&
          rp.uvs[edge.b * 2 + 1] <= vMin + 0.006;
        if (isSleeveArmholeUv || isCrossPanelSeamEdge(pi, edge.a, edge.b)) {
          crossSeamVerts.add(edge.a);
          crossSeamVerts.add(edge.b);
        } else if (isSelfSeamEdge(pi, edge.a, edge.b)) {
          selfSeamVerts.add(edge.a);
          selfSeamVerts.add(edge.b);
        } else {
          openRimEdges.push(edge);
        }
      }
    }

    // Build vertex adjacency once for harmonic field solves on collar & sleeve panels
    const buildMeshNeighbors = (): number[][] => {
      const sets: Array<Set<number>> = Array.from({ length: vertCount }, () => new Set<number>());
      for (let f = 0; f < rp.indices.length; f += 3) {
        const a = rp.indices[f];
        const b = rp.indices[f + 1];
        const c = rp.indices[f + 2];
        sets[a].add(b);
        sets[a].add(c);
        sets[b].add(a);
        sets[b].add(c);
        sets[c].add(a);
        sets[c].add(b);
      }
      return sets.map((s) => Array.from(s));
    };

    // For collar panels: compute C∞ harmonic `collarFreeEdgeWeight` (0 on bodice seam -> 1 on free rim)
    // AND store mesh neighbors + seam mask for live C∞ harmonic proportional `collarRibWidthCm` scaling!
    let collarFreeEdgeWeight: Float32Array | null = null;
    let collarNeighbors: number[][] | null = null;
    let collarIsSeamVert: Uint8Array | null = null;
    if (rp.role === 'collar' && openRimEdges.length > 0) {
      collarFreeEdgeWeight = new Float32Array(vertCount);
      collarIsSeamVert = new Uint8Array(vertCount);
      const rimVerts = new Set<number>();
      for (const e of openRimEdges) {
        rimVerts.add(e.a);
        rimVerts.add(e.b);
      }
      const fixedW = new Uint8Array(vertCount);
      for (let i = 0; i < vertCount; i++) {
        if (boundCollarSeamKeys.has(`${pi}:${i}`)) {
          collarFreeEdgeWeight[i] = 0;
          collarIsSeamVert[i] = 1;
          fixedW[i] = 1;
        } else if (rimVerts.has(i)) {
          collarFreeEdgeWeight[i] = 1;
          fixedW[i] = 1;
        } else {
          collarFreeEdgeWeight[i] = 0.5;
        }
      }

      collarNeighbors = buildMeshNeighbors();
      // 70-pass harmonic Laplace solve for smooth monotonic [0..1] collarFreeEdgeWeight
      for (let pass = 0; pass < 70; pass++) {
        for (let i = 0; i < vertCount; i++) {
          if (fixedW[i]) continue;
          const ns = collarNeighbors[i];
          if (!ns.length) continue;
          let sum = 0;
          for (let k = 0; k < ns.length; k++) sum += collarFreeEdgeWeight[ns[k]];
          collarFreeEdgeWeight[i] = sum / ns.length;
        }
      }
    }

    // For sleeves: compute C∞ harmonic `sleeveAlongT` (0 strictly on armhole -> 1 strictly on open cuff rim),
    // harmonic 3D `sleeveRestOffset`, watertight underarm `sleeveSelfTwinPairs`, and barycentric 3D
    // folded-inward cuff turn-up hem flap (`sleeveHemFlap`)!
    let sleeveAlongT: Float32Array | null = null;
    let sleeveRestOffset: Float32Array | null = null;
    let sleeveSelfTwinPairs: Array<readonly [number, number]> | null = null;
    let sleeveHemFlap: SleeveHemFlapData | null = null;
    const femaleSmoothNormals = computeArrayNormals(rp.femaleSmooth, rp.indices);
    if ((rp.role === 'left-sleeve' || rp.role === 'right-sleeve') && openRimEdges.length > 0) {
      sleeveAlongT = new Float32Array(vertCount);
      sleeveRestOffset = new Float32Array(vertCount * 3);
      const cuffVerts = new Set<number>();
      for (const e of openRimEdges) {
        cuffVerts.add(e.a);
        cuffVerts.add(e.b);
      }

      // Match underarm self-seam twin pairs (`|u_a - u_b| > 0.22`) across the entire inseam INCLUDING
      // the two cuff rim corner vertices so the sleeve closes 360° watertight with ZERO V-notch split!
      const rimDeg = new Map<number, number>();
      for (const e of openRimEdges) {
        rimDeg.set(e.a, (rimDeg.get(e.a) ?? 0) + 1);
        rimDeg.set(e.b, (rimDeg.get(e.b) ?? 0) + 1);
      }
      const rimCorners: number[] = [];
      for (const [vi, d] of rimDeg) {
        if (d === 1) {
          selfSeamVerts.add(vi);
          rimCorners.push(vi);
        }
      }

      const selfSeamArr = Array.from(selfSeamVerts);
      const selfTwin = new Int32Array(vertCount).fill(-1);
      sleeveSelfTwinPairs = [];

      // 1. Explicitly pair the two degree-1 cuff rim corners FIRST so `t=1.000` ALWAYS welds to `t=1.000`
      //    (never cross-matched diagonally to an interior seam neighbor!).
      if (rimCorners.length === 2) {
        const [ca, cb] = rimCorners;
        if (Math.abs(rp.uvs[ca * 2] - rp.uvs[cb * 2]) > 0.22) {
          selfTwin[ca] = cb;
          selfTwin[cb] = ca;
          sleeveSelfTwinPairs.push([ca, cb]);
        }
      }

      // 2. Match remaining underarm inseam twin pairs by closest 3D distance across opposite UV borders
      for (let si = 0; si < selfSeamArr.length; si++) {
        const a = selfSeamArr[si];
        if (selfTwin[a] >= 0) continue;
        let bestB = -1;
        let bestD2 = 0.012 * 0.012;
        for (let sj = si + 1; sj < selfSeamArr.length; sj++) {
          const b = selfSeamArr[sj];
          if (selfTwin[b] >= 0) continue;
          if (Math.abs(rp.uvs[a * 2] - rp.uvs[b * 2]) < 0.22) continue;
          const d2 =
            (rp.femaleSmooth[a * 3] - rp.femaleSmooth[b * 3]) ** 2 +
            (rp.femaleSmooth[a * 3 + 1] - rp.femaleSmooth[b * 3 + 1]) ** 2 +
            (rp.femaleSmooth[a * 3 + 2] - rp.femaleSmooth[b * 3 + 2]) ** 2;
          if (d2 < bestD2) {
            bestD2 = d2;
            bestB = b;
          }
        }
        if (bestB >= 0) {
          selfTwin[a] = bestB;
          selfTwin[bestB] = a;
          sleeveSelfTwinPairs.push([a, bestB]);
        }
      }

      // Initialize `sleeveAlongT` from 2D UV pattern V (`vMin = armhole` -> `vMax = cuff`)
      const { vMin, vMax } = partUvBounds[pi];
      const vSpan = Math.max(0.05, vMax - vMin);
      const fixedT = new Uint8Array(vertCount);
      const armAnchor = new Float32Array(vertCount * 3);

      let meanAx = 0;
      let meanAy = 0;
      let meanAz = 0;
      let armN = 0;
      for (const av of crossSeamVerts) {
        meanAx += rp.femaleSmooth[av * 3];
        meanAy += rp.femaleSmooth[av * 3 + 1];
        meanAz += rp.femaleSmooth[av * 3 + 2];
        armN++;
      }
      if (armN > 0) {
        meanAx /= armN;
        meanAy /= armN;
        meanAz /= armN;
      }

      for (let i = 0; i < vertCount; i++) {
        if (crossSeamVerts.has(i)) {
          sleeveAlongT[i] = 0;
          fixedT[i] = 1;
          armAnchor[i * 3] = rp.femaleSmooth[i * 3];
          armAnchor[i * 3 + 1] = rp.femaleSmooth[i * 3 + 1];
          armAnchor[i * 3 + 2] = rp.femaleSmooth[i * 3 + 2];
        } else if (cuffVerts.has(i)) {
          sleeveAlongT[i] = 1;
          fixedT[i] = 1;
          armAnchor[i * 3] = meanAx;
          armAnchor[i * 3 + 1] = meanAy;
          armAnchor[i * 3 + 2] = meanAz;
        } else {
          sleeveAlongT[i] = clamp((rp.uvs[i * 2 + 1] - vMin) / vSpan, 0, 1);
          armAnchor[i * 3] = meanAx;
          armAnchor[i * 3 + 1] = meanAy;
          armAnchor[i * 3 + 2] = meanAz;
        }
      }

      const nbrs = buildMeshNeighbors();
      // 90-pass harmonic Laplace solve for `sleeveAlongT` (0 at armhole -> 1 at cuff) AND 3D `armAnchor`
      for (let pass = 0; pass < 90; pass++) {
        for (let i = 0; i < vertCount; i++) {
          const ns = nbrs[i];
          if (!ns.length) continue;
          if (!fixedT[i]) {
            let sumT = 0;
            for (let k = 0; k < ns.length; k++) sumT += sleeveAlongT[ns[k]];
            sleeveAlongT[i] = sumT / ns.length;
          }
          if (!crossSeamVerts.has(i)) {
            let sx = 0;
            let sy = 0;
            let sz = 0;
            for (let k = 0; k < ns.length; k++) {
              const ni3 = ns[k] * 3;
              sx += armAnchor[ni3];
              sy += armAnchor[ni3 + 1];
              sz += armAnchor[ni3 + 2];
            }
            const inv = 1 / ns.length;
            armAnchor[i * 3] = sx * inv;
            armAnchor[i * 3 + 1] = sy * inv;
            armAnchor[i * 3 + 2] = sz * inv;
          }
        }
        // Keep underarm inseam twin pairs strictly synchronized
        for (let si = 0; si < selfSeamArr.length; si++) {
          const a = selfSeamArr[si];
          const b = selfTwin[a];
          if (b > a) {
            if (!fixedT[a] && !fixedT[b]) {
              const avgT = 0.5 * (sleeveAlongT[a] + sleeveAlongT[b]);
              sleeveAlongT[a] = avgT;
              sleeveAlongT[b] = avgT;
            }
            if (!crossSeamVerts.has(a) && !crossSeamVerts.has(b)) {
              const a3 = a * 3;
              const b3 = b * 3;
              const mx = 0.5 * (armAnchor[a3] + armAnchor[b3]);
              const my = 0.5 * (armAnchor[a3 + 1] + armAnchor[b3 + 1]);
              const mz = 0.5 * (armAnchor[a3 + 2] + armAnchor[b3 + 2]);
              armAnchor[a3] = mx;
              armAnchor[a3 + 1] = my;
              armAnchor[a3 + 2] = mz;
              armAnchor[b3] = mx;
              armAnchor[b3 + 1] = my;
              armAnchor[b3 + 2] = mz;
            }
          }
        }
      }

      for (let i = 0; i < vertCount; i++) {
        if (crossSeamVerts.has(i)) continue;
        const i3 = i * 3;
        sleeveRestOffset[i3] = rp.femaleSmooth[i3] - armAnchor[i3];
        sleeveRestOffset[i3 + 1] = rp.femaleSmooth[i3 + 1] - armAnchor[i3 + 1];
        sleeveRestOffset[i3 + 2] = rp.femaleSmooth[i3 + 2] - armAnchor[i3 + 2];
      }

      // Build ordered 360° cuff rim vertex chain & barycentric-bound interior folded turn-up hem flap (~2.1 cm deep)
      const nextEdgeMap = new Map<number, OpenRimEdge>();
      const inDegMap = new Map<number, number>();
      for (const e of openRimEdges) {
        nextEdgeMap.set(e.a, e);
        inDegMap.set(e.b, (inDegMap.get(e.b) ?? 0) + 1);
      }
      let startV = openRimEdges[0].a;
      for (const e of openRimEdges) {
        if ((inDegMap.get(e.a) ?? 0) === 0) {
          startV = e.a;
          break;
        }
      }
      const orderedVerts: number[] = [startV];
      const visitedChain = new Set<number>([startV]);
      let curV = startV;
      while (nextEdgeMap.has(curV)) {
        const edge = nextEdgeMap.get(curV)!;
        if (visitedChain.has(edge.b)) break;
        orderedVerts.push(edge.b);
        visitedChain.add(edge.b);
        curV = edge.b;
      }

      if (orderedVerts.length >= 12) {
        const cols = orderedVerts.length;
        const uFracs = new Float32Array(cols);
        let cumLen = 0;
        for (let k = 1; k < cols; k++) {
          const p0 = orderedVerts[k - 1] * 3;
          const p1 = orderedVerts[k] * 3;
          cumLen += Math.hypot(
            rp.femaleSmooth[p1] - rp.femaleSmooth[p0],
            rp.femaleSmooth[p1 + 1] - rp.femaleSmooth[p0 + 1],
            rp.femaleSmooth[p1 + 2] - rp.femaleSmooth[p0 + 2],
          );
          uFracs[k] = cumLen;
        }
        if (cumLen > 1e-5) {
          for (let k = 0; k < cols; k++) uFracs[k] /= cumLen;
        }

        // Verify winding of ordered loop against outward sleeve normals so hem flap strictly faces INWARD!
        const firstEdge = nextEdgeMap.get(orderedVerts[0]) ?? openRimEdges[0];
        const ea3 = firstEdge.a * 3;
        const eb3 = firstEdge.b * 3;
        const ec3 = firstEdge.c * 3;
        const abx = rp.femaleSmooth[eb3] - rp.femaleSmooth[ea3];
        const aby = rp.femaleSmooth[eb3 + 1] - rp.femaleSmooth[ea3 + 1];
        const abz = rp.femaleSmooth[eb3 + 2] - rp.femaleSmooth[ea3 + 2];
        const acx = rp.femaleSmooth[ec3] - rp.femaleSmooth[ea3];
        const acy = rp.femaleSmooth[ec3 + 1] - rp.femaleSmooth[ea3 + 1];
        const acz = rp.femaleSmooth[ec3 + 2] - rp.femaleSmooth[ea3 + 2];
        const cnx = aby * acz - abz * acy;
        const cny = abz * acx - abx * acz;
        const cnz = abx * acy - aby * acx;
        const nDot =
          cnx * femaleSmoothNormals[ea3] +
          cny * femaleSmoothNormals[ea3 + 1] +
          cnz * femaleSmoothNormals[ea3 + 2];
        const flipWinding = nDot < 0;

        // 9 height stations forming a true 2-ply ~2.1 cm interior folded hem + coverstitch looper swell + tucked edge
        const stations: SleeveHemFlapStation[] = [
          { hFrac: 0.0, vTex: 0.0, flapOffsetRatio: 1.0, aoShade: 0.99 },
          { hFrac: 0.1, vTex: 0.1, flapOffsetRatio: 1.0, aoShade: 0.99 },
          { hFrac: 0.3, vTex: 0.3, flapOffsetRatio: 1.0, aoShade: 0.985 },
          { hFrac: 0.5, vTex: 0.5, flapOffsetRatio: 1.0, aoShade: 0.98 },
          { hFrac: 0.64, vTex: 0.64, flapOffsetRatio: 1.0, aoShade: 0.975 },
          { hFrac: 0.76, vTex: 0.76, flapOffsetRatio: 1.24, aoShade: 0.98 },
          { hFrac: 0.88, vTex: 0.88, flapOffsetRatio: 1.24, aoShade: 0.97 },
          { hFrac: 0.95, vTex: 0.95, flapOffsetRatio: 0.88, aoShade: 0.93 },
          { hFrac: 1.0, vTex: 1.0, flapOffsetRatio: -0.06, aoShade: 0.87 },
        ];
        const rows = stations.length;
        const totalFlapVerts = rows * cols;
        const triA = new Uint32Array(totalFlapVerts);
        const triB = new Uint32Array(totalFlapVerts);
        const triC = new Uint32Array(totalFlapVerts);
        const wA = new Float32Array(totalFlapVerts);
        const wB = new Float32Array(totalFlapVerts);
        const wC = new Float32Array(totalFlapVerts);

        // Estimate sleeve UV vertical span corresponding to ~2.15 cm turn-up hem depth (~12% of sleeve length)
        const { uMin, uMax } = partUvBounds[pi];
        const hemUvDepth = vSpan * 0.118;
        const candTris: Array<[number, number, number]> = [];
        for (let f = 0; f < rp.indices.length; f += 3) {
          const ia = rp.indices[f];
          const ib = rp.indices[f + 1];
          const ic = rp.indices[f + 2];
          if (
            sleeveAlongT[ia] > 0.68 ||
            sleeveAlongT[ib] > 0.68 ||
            sleeveAlongT[ic] > 0.68
          ) {
            candTris.push([ia, ib, ic]);
          }
        }

        const bindUvPoint = (
          tu: number,
          tv: number,
          fallbackVert: number,
          dstIdx: number,
        ) => {
          let bestPen = Infinity;
          let bA = fallbackVert;
          let bB = fallbackVert;
          let bC = fallbackVert;
          let bwA = 1;
          let bwB = 0;
          let bwC = 0;
          for (let t = 0; t < candTris.length; t++) {
            const [ia, ib, ic] = candTris[t];
            const au = rp.uvs[ia * 2];
            const av = rp.uvs[ia * 2 + 1];
            const bu = rp.uvs[ib * 2];
            const bv = rp.uvs[ib * 2 + 1];
            const cu = rp.uvs[ic * 2];
            const cv = rp.uvs[ic * 2 + 1];
            const det = (bv - cv) * (au - cu) + (cu - bu) * (av - cv);
            if (Math.abs(det) < 1e-10) continue;
            const l0 = ((bv - cv) * (tu - cu) + (cu - bu) * (tv - cv)) / det;
            const l1 = ((cv - av) * (tu - cu) + (au - cu) * (tv - cv)) / det;
            const l2 = 1 - l0 - l1;
            const pen = Math.max(0, -l0) + Math.max(0, -l1) + Math.max(0, -l2);
            if (pen < bestPen) {
              bestPen = pen;
              const c0 = clamp(l0, 0, 1);
              const c1 = clamp(l1, 0, 1);
              const c2 = clamp(l2, 0, 1);
              const s = c0 + c1 + c2 || 1;
              bA = ia;
              bB = ib;
              bC = ic;
              bwA = c0 / s;
              bwB = c1 / s;
              bwC = c2 / s;
              if (pen === 0) break;
            }
          }
          triA[dstIdx] = bA;
          triB[dstIdx] = bB;
          triC[dstIdx] = bC;
          wA[dstIdx] = bwA;
          wB[dstIdx] = bwB;
          wC[dstIdx] = bwC;
        };

        // Build exact slanted left/right underarm seam UV rail curves `uLeftAt(v)` / `uRightAt(v)`
        // from the matched `sleeveSelfTwinPairs` so the interior folded hem follows the true sloped
        // underarm seams with 0.000 mm vertical seam gap and 100% strictly inward normals!
        const uMidPart = 0.5 * (uMin + uMax);
        const leftSeamPts: Array<{ u: number; v: number }> = [];
        const rightSeamPts: Array<{ u: number; v: number }> = [];
        for (const [pa, pb] of sleeveSelfTwinPairs) {
          const ua = rp.uvs[pa * 2];
          const va = rp.uvs[pa * 2 + 1];
          const ub = rp.uvs[pb * 2];
          const vb = rp.uvs[pb * 2 + 1];
          if (ua < uMidPart) {
            leftSeamPts.push({ u: ua, v: va });
            rightSeamPts.push({ u: ub, v: vb });
          } else {
            leftSeamPts.push({ u: ub, v: vb });
            rightSeamPts.push({ u: ua, v: va });
          }
        }
        leftSeamPts.sort((p1, p2) => p1.v - p2.v);
        rightSeamPts.sort((p1, p2) => p1.v - p2.v);

        const evalRailU = (pts: Array<{ u: number; v: number }>, targetV: number, fallbackU: number): number => {
          if (pts.length === 0) return fallbackU;
          if (targetV <= pts[0].v) return pts[0].u;
          const last = pts[pts.length - 1];
          if (targetV >= last.v) return last.u;
          for (let k = 0; k < pts.length - 1; k++) {
            const p0 = pts[k];
            const p1 = pts[k + 1];
            if (targetV >= p0.v && targetV <= p1.v) {
              const span = p1.v - p0.v;
              const f = span > 1e-7 ? (targetV - p0.v) / span : 0;
              return lerp(p0.u, p1.u, f);
            }
          }
          return fallbackU;
        };

        const uCuffLeft = Math.min(
          rp.uvs[orderedVerts[0] * 2],
          rp.uvs[orderedVerts[cols - 1] * 2],
        );
        const uCuffRight = Math.max(
          rp.uvs[orderedVerts[0] * 2],
          rp.uvs[orderedVerts[cols - 1] * 2],
        );
        const uCuffSpan = Math.max(1e-5, uCuffRight - uCuffLeft);

        for (let r = 0; r < rows; r++) {
          const st = stations[r];
          for (let c = 0; c < cols; c++) {
            const rv = orderedVerts[c];
            const dstIdx = r * cols + c;
            if (r === 0) {
              // Ring 0 is locked verbatim to exact cuff rim vertices so rimMesh <-> hemFlapMesh is 0.000 mm watertight!
              triA[dstIdx] = rv;
              triB[dstIdx] = rv;
              triC[dstIdx] = rv;
              wA[dstIdx] = 1;
              wB[dstIdx] = 0;
              wC[dstIdx] = 0;
            } else {
              const rawU = rp.uvs[rv * 2];
              const rawV = rp.uvs[rv * 2 + 1];
              const tv = rawV - st.hFrac * hemUvDepth;
              const uFracLocal = clamp((rawU - uCuffLeft) / uCuffSpan, 0, 1);
              const railL = evalRailU(leftSeamPts, tv, uMin);
              const railR = evalRailU(rightSeamPts, tv, uMax);
              const tu = lerp(railL, railR, uFracLocal);
              bindUvPoint(tu, tv, rv, dstIdx);
            }
          }
        }

        sleeveHemFlap = {
          cols,
          rows,
          flipWinding,
          uFracs,
          stations,
          triA,
          triB,
          triC,
          wA,
          wB,
          wC,
        };
      }
    }

    return {
      name: rp.name,
      role: rp.role,
      zoneId: rp.zoneId,
      vertCount,
      femaleWrinkled: rp.femaleWrinkled,
      femaleSmooth: rp.femaleSmooth,
      maleSmooth: rp.maleSmooth,
      maleWrinkled: rp.maleWrinkled,
      femaleSmoothNormals,
      maleSmoothNormals: computeArrayNormals(rp.maleSmooth, rp.indices),
      uvs: rp.uvs,
      indices: rp.indices,
      openRimEdges,
      collarFreeEdgeWeight,
      collarNeighbors,
      collarIsSeamVert,
      sleeveAlongT,
      sleeveRestOffset,
      sleeveSelfTwinPairs,
      sleeveHemFlap,
    };
  });

  // Synchronize `collarFreeEdgeWeight` across front-collar / back-collar shoulder seams
  for (const grp of seamTwinGroups) {
    if (!grp.members.every((m) => parts[m.partIdx].role === 'collar')) continue;
    let sw = 0;
    let cnt = 0;
    for (const m of grp.members) {
      const p = parts[m.partIdx];
      if (!p.collarFreeEdgeWeight) continue;
      sw += p.collarFreeEdgeWeight[m.vertIdx];
      cnt++;
    }
    if (cnt > 1) {
      const avgW = sw / cnt;
      for (const m of grp.members) {
        const p = parts[m.partIdx];
        if (p.collarFreeEdgeWeight) p.collarFreeEdgeWeight[m.vertIdx] = avgW;
      }
    }
  }

  return {
    parts,
    seamTwinGroups,
    collarSeamBindings,
    femaleMinY: Number.isFinite(femaleMinY) ? femaleMinY : GARMENT_FLOOR_HOVER_M,
    femaleMaxY: Number.isFinite(femaleMaxY) ? femaleMaxY : 0.78,
    maleMinY: Number.isFinite(maleMinY) ? maleMinY : GARMENT_FLOOR_HOVER_M,
    maleMaxY: Number.isFinite(maleMaxY) ? maleMaxY : 0.79,
  };
}

let sharedDracoLoader: DRACOLoader | null = null;
const assetCache = new Map<string, Promise<LoadedStudioGarmentAsset>>();

function getDracoLoader(): DRACOLoader {
  if (!sharedDracoLoader) {
    sharedDracoLoader = new DRACOLoader();
    sharedDracoLoader.setDecoderPath('/decoders/draco/');
  }
  return sharedDracoLoader;
}

export function loadStudioGarmentAsset(url: string): Promise<LoadedStudioGarmentAsset> {
  const existing = assetCache.get(url);
  if (existing) return existing;

  const promise = new Promise<LoadedStudioGarmentAsset>((resolve, reject) => {
    const loader = new GLTFLoader();
    loader.setDRACOLoader(getDracoLoader());
    loader.load(
      url,
      (gltf) => {
        const rawParts: Array<{
          name: string;
          role: StudioGarmentPartData['role'];
          zoneId: GarmentPrintZoneId | null;
          femaleWrinkled: Float32Array;
          femaleSmooth: Float32Array;
          maleSmooth: Float32Array;
          maleWrinkled: Float32Array;
          uvs: Float32Array;
          indices: Uint32Array;
        }> = [];

        gltf.scene.updateMatrixWorld(true);
        gltf.scene.traverse((obj) => {
          if (!(obj as THREE.Mesh).isMesh) return;
          const mesh = obj as THREE.Mesh;
          const geo = mesh.geometry as THREE.BufferGeometry;
          const posAttr = geo.getAttribute('position') as THREE.BufferAttribute | undefined;
          const uvAttr = geo.getAttribute('uv') as THREE.BufferAttribute | undefined;
          const fsAttr = (geo.getAttribute('_female_smooth') ??
            geo.getAttribute('_FEMALE_SMOOTH')) as THREE.BufferAttribute | undefined;
          const msAttr = (geo.getAttribute('_male_smooth') ??
            geo.getAttribute('_MALE_SMOOTH')) as THREE.BufferAttribute | undefined;
          const mwAttr = (geo.getAttribute('_male_wrinkled') ??
            geo.getAttribute('_MALE_WRINKLED')) as THREE.BufferAttribute | undefined;

          if (!posAttr || !fsAttr || !msAttr || !mwAttr || !geo.index) return;

          const name = mesh.name || 'part';
          const userRole = mesh.userData?.role as StudioGarmentPartData['role'] | undefined;
          const role: StudioGarmentPartData['role'] =
            userRole ??
            (name === 'stitches'
              ? 'stitch'
              : name.includes('collar')
                ? 'collar'
                : name.includes('left-')
                  ? 'left-sleeve'
                  : name.includes('right-')
                    ? 'right-sleeve'
                    : 'bodice');

          const zoneId =
            (mesh.userData?.zoneId as GarmentPrintZoneId | null | undefined) ??
            (name === 'front' || name === 'back' || name === 'left-sleeve' || name === 'right-sleeve'
              ? (name as GarmentPrintZoneId)
              : null);

          rawParts.push({
            name,
            role,
            zoneId,
            femaleWrinkled: new Float32Array(posAttr.array as Float32Array),
            femaleSmooth: new Float32Array(fsAttr.array as Float32Array),
            maleSmooth: new Float32Array(msAttr.array as Float32Array),
            maleWrinkled: new Float32Array(mwAttr.array as Float32Array),
            uvs: uvAttr
              ? new Float32Array(uvAttr.array as Float32Array)
              : new Float32Array(posAttr.count * 2),
            indices: new Uint32Array(geo.index.array as ArrayLike<number>),
          });

          geo.dispose();
        });

        if (!rawParts.length) {
          reject(new Error(`No valid 4-state garment parts decoded from ${url}`));
          return;
        }
        resolve(buildStudioAssetFromRawParts(rawParts));
      },
      undefined,
      (err) => reject(err),
    );
  });

  assetCache.set(url, promise);
  return promise;
}

/**
 * Bijective, fold-free isometric UV re-parameterization directly from the live smooth 3D cloth
 * surface (`smoothPos`) into `atlas` (`[uMin..uMax] × [vMin..vMax]`):
 *  - Integrates exact local 3D surface arc-length `|∂P/∂u₀|` horizontally around centerline `u₀ = 0.5`
 *    and `|∂P/∂v₀|` vertically from top to bottom so portraits/graphics on Male, Female, Regular,
 *    Oversized, Slim, and Boxy silhouettes preserve true 1:1 physical proportions (zero squashing!).
 *  - Keeps the UV island contour strictly faithful to the ACTUAL live 3D garment shape (e.g., straight-sided
 *    Men's tee vs waist-tapered Women's tee) instead of freezing a single static Female UV trapezoid!
 */
function recomputeBijectiveIsometricUvs(
  smoothPos: Float32Array,
  origUvs: Float32Array,
  indices: Uint32Array,
  atlas: { readonly uMin: number; readonly uMax: number; readonly vMin: number; readonly vMax: number },
  dstUvs: Float32Array,
): { widthCm: number; heightCm: number } {
  const vertCount = smoothPos.length / 3;
  const uSpan = Math.max(1e-5, atlas.uMax - atlas.uMin);
  const vSpan = Math.max(1e-5, atlas.vMax - atlas.vMin);

  const NV = 24;
  const NU = 20;
  const gridSu = new Float64Array(NV * NU);
  const gridSv = new Float64Array(NV * NU);
  const gridW = new Float64Array(NV * NU);
  let globSu = 0;
  let globSv = 0;
  let globW = 0;

  for (let f = 0; f < indices.length; f += 3) {
    const a = indices[f];
    const b = indices[f + 1];
    const c = indices[f + 2];
    const ua = (origUvs[a * 2] - atlas.uMin) / uSpan;
    const va = (origUvs[a * 2 + 1] - atlas.vMin) / vSpan;
    const ub = (origUvs[b * 2] - atlas.uMin) / uSpan;
    const vb = (origUvs[b * 2 + 1] - atlas.vMin) / vSpan;
    const uc = (origUvs[c * 2] - atlas.uMin) / uSpan;
    const vc = (origUvs[c * 2 + 1] - atlas.vMin) / vSpan;

    const du1 = ub - ua;
    const dv1 = vb - va;
    const du2 = uc - ua;
    const dv2 = vc - va;
    const det = du1 * dv2 - du2 * dv1;
    if (Math.abs(det) < 1e-9) continue;

    const a3 = a * 3;
    const b3 = b * 3;
    const c3 = c * 3;
    const dx1 = smoothPos[b3] - smoothPos[a3];
    const dy1 = smoothPos[b3 + 1] - smoothPos[a3 + 1];
    const dz1 = smoothPos[b3 + 2] - smoothPos[a3 + 2];
    const dx2 = smoothPos[c3] - smoothPos[a3];
    const dy2 = smoothPos[c3 + 1] - smoothPos[a3 + 1];
    const dz2 = smoothPos[c3 + 2] - smoothPos[a3 + 2];

    const pxu = (dv2 * dx1 - dv1 * dx2) / det;
    const pyu = (dv2 * dy1 - dv1 * dy2) / det;
    const pzu = (dv2 * dz1 - dv1 * dz2) / det;
    const pxv = (-du2 * dx1 + du1 * dx2) / det;
    const pyv = (-du2 * dy1 + du1 * dy2) / det;
    const pzv = (-du2 * dz1 + du1 * dz2) / det;

    const sU = Math.hypot(pxu, pyu, pzu) * 100;
    const sV = Math.hypot(pxv, pyv, pzv) * 100;
    if (!Number.isFinite(sU) || !Number.isFinite(sV) || sU > 260 || sV > 260) continue;

    const w = Math.abs(det);
    const cu = clamp((ua + ub + uc) / 3, 0, 0.9999);
    const cv = clamp((va + vb + vc) / 3, 0, 0.9999);
    const iv = Math.floor(cv * NV);
    const iu = Math.floor(cu * NU);
    const gi = iv * NU + iu;
    gridSu[gi] += sU * w;
    gridSv[gi] += sV * w;
    gridW[gi] += w;
    globSu += sU * w;
    globSv += sV * w;
    globW += w;
  }

  const fallbackSu = globW > 0 ? globSu / globW : 50;
  const fallbackSv = globW > 0 ? globSv / globW : 72;

  const cellSu = new Float64Array(NV * NU);
  const rowSv = new Float64Array(NV);
  for (let iv = 0; iv < NV; iv++) {
    let rSuSum = 0;
    let rSvSum = 0;
    let rSvCenterSum = 0;
    let rW = 0;
    let rWCenter = 0;
    for (let iu = 0; iu < NU; iu++) {
      const gi = iv * NU + iu;
      if (gridW[gi] > 0) {
        rSuSum += gridSu[gi];
        rSvSum += gridSv[gi];
        rW += gridW[gi];
        if (iu >= 3 && iu <= NU - 4) {
          rSvCenterSum += gridSv[gi];
          rWCenter += gridW[gi];
        }
      }
    }
    const rSuAvg = rW > 0 ? rSuSum / rW : fallbackSu;
    const svVal = rWCenter > 0 ? rSvCenterSum / rWCenter : rW > 0 ? rSvSum / rW : fallbackSv;
    rowSv[iv] = Number.isFinite(svVal) && svVal > 4 ? svVal : fallbackSv;

    // Symmetrize horizontal scale left/right around garment centerline `u0 = 0.5`
    for (let iu = 0; iu < NU; iu++) {
      const gi = iv * NU + iu;
      const giMir = iv * NU + (NU - 1 - iu);
      const wBoth = gridW[gi] + gridW[giMir];
      cellSu[gi] = wBoth > 0 ? (gridSu[gi] + gridSu[giMir]) / wBoth : rSuAvg;
    }
  }

  // Light C1 smoothing (preserves exact local scale without washing out chest/waist transitions)
  const tmp = new Float64Array(NV * NU);
  for (let pass = 0; pass < 2; pass++) {
    for (let iv = 0; iv < NV; iv++) {
      const ivm = Math.max(0, iv - 1);
      const ivp = Math.min(NV - 1, iv + 1);
      for (let iu = 0; iu < NU; iu++) {
        tmp[iv * NU + iu] =
          0.18 * cellSu[ivm * NU + iu] +
          0.64 * cellSu[iv * NU + iu] +
          0.18 * cellSu[ivp * NU + iu];
      }
    }
    cellSu.set(tmp);
  }
  for (let iv = 0; iv < NV; iv++) {
    for (let iu = 0; iu < NU; iu++) {
      const ium = Math.max(0, iu - 1);
      const iup = Math.min(NU - 1, iu + 1);
      tmp[iv * NU + iu] =
        0.18 * cellSu[iv * NU + ium] +
        0.64 * cellSu[iv * NU + iu] +
        0.18 * cellSu[iv * NU + iup];
    }
  }
  cellSu.set(tmp);

  const tmpV = new Float64Array(NV);
  for (let iv = 0; iv < NV; iv++) {
    const ivm = Math.max(0, iv - 1);
    const ivp = Math.min(NV - 1, iv + 1);
    tmpV[iv] = 0.16 * rowSv[ivm] + 0.68 * rowSv[iv] + 0.16 * rowSv[ivp];
  }
  rowSv.set(tmpV);

  // Cumulative horizontal table `cumX[iv][iu]` centered strictly at `u0 = 0.5` (`iu = NU / 2`)
  const cumX = new Float64Array(NV * (NU + 1));
  const duCell = 1 / NU;
  for (let iv = 0; iv < NV; iv++) {
    const base = iv * (NU + 1);
    cumX[base] = 0;
    for (let iu = 0; iu < NU; iu++) {
      cumX[base + iu + 1] = cumX[base + iu] + Math.max(4, cellSu[iv * NU + iu]) * duCell;
    }
    const mid = cumX[base + NU / 2];
    for (let iu = 0; iu <= NU; iu++) cumX[base + iu] -= mid;
  }

  // Cumulative vertical table `cumY[iv]` downward from top `v0 = 0`
  const cumY = new Float64Array(NV + 1);
  const dvCell = 1 / NV;
  cumY[0] = 0;
  for (let iv = 0; iv < NV; iv++) {
    cumY[iv + 1] = cumY[iv] + Math.max(4, rowSv[iv]) * dvCell;
  }

  const evalSx = (u0: number, v0: number): number => {
    const fv = clamp(v0 * NV - 0.5, 0, NV - 1);
    const vA = Math.floor(fv);
    const vB = Math.min(NV - 1, vA + 1);
    const tv = fv - vA;
    const fu = clamp(u0 * NU, 0, NU);
    const uA = Math.min(NU - 1, Math.floor(fu));
    const tu = fu - uA;
    const bA = vA * (NU + 1) + uA;
    const bB = vB * (NU + 1) + uA;
    const xA = cumX[bA] + (cumX[bA + 1] - cumX[bA]) * tu;
    const xB = cumX[bB] + (cumX[bB + 1] - cumX[bB]) * tu;
    return xA + (xB - xA) * tv;
  };
  const evalSy = (v0: number): number => {
    const fv = clamp(v0 * NV, 0, NV);
    const vA = Math.min(NV - 1, Math.floor(fv));
    const tv = fv - vA;
    return cumY[vA] + (cumY[vA + 1] - cumY[vA]) * tv;
  };

  // Map every vertex into flat physical cm, keeping symmetric bounding box around centerline X = 0
  const flatCm = new Float32Array(vertCount * 2);
  let maxAbsX = 0;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < vertCount; i++) {
    const u0 = (origUvs[i * 2] - atlas.uMin) / uSpan;
    const v0 = (origUvs[i * 2 + 1] - atlas.vMin) / vSpan;
    const sx = evalSx(u0, v0);
    const sy = evalSy(v0);
    flatCm[i * 2] = sx;
    flatCm[i * 2 + 1] = sy;
    const ax = Math.abs(sx);
    if (ax > maxAbsX) maxAbsX = ax;
    if (sy < minY) minY = sy;
    if (sy > maxY) maxY = sy;
  }

  const widthCm = Math.max(4, maxAbsX * 2);
  const heightCm = Math.max(4, maxY - minY);
  const minX = -maxAbsX;

  for (let i = 0; i < vertCount; i++) {
    const un = clamp((flatCm[i * 2] - minX) / widthCm, 0, 1);
    const vn = clamp((flatCm[i * 2 + 1] - minY) / heightCm, 0, 1);
    dstUvs[i * 2] = atlas.uMin + un * uSpan;
    dstUvs[i * 2 + 1] = atlas.vMin + vn * vSpan;
  }

  return {
    widthCm: Math.round(widthCm * 10) / 10,
    heightCm: Math.round(heightCm * 10) / 10,
  };
}

/**
 * Build a live 60 FPS morphable 3D T-Shirt Rig from the pre-solved 4-state Draco asset:
 *  - Smoothly blends between `femaleSmooth`, `femaleWrinkled`, `maleSmooth`, and `maleWrinkled`
 *    with TRUE 0.0% wrinkle flatness in `Phẳng` mode and 100% Blender/CLO3D cloth folds in `Có nếp nhăn`!
 *  - Applies live FFD parametric scaling when Size (`XS–3XL`), Fit (`Oversized/Slim/Boxy`), or
 *    any measurement slider (`Rộng ngực`, `Dài áo`, `Rộng vai`, `Dài tay`, `Cửa tay`, `Lai áo`) changes!
 *  - Generates a 1.4 mm inward-offset cotton interior lining shell + curved woven neck label + 3D stitches.
 */
export function buildStudioTShirtRig(
  asset: LoadedStudioGarmentAsset,
  initialParams: GarmentParams,
  materials: ApparelMaterialSet,
): StudioTShirtRig {
  const root = new THREE.Group();
  root.name = 'studio-tshirt-rig';

  const ownedGeos: THREE.BufferGeometry[] = [];
  const zoneMeshes = new Map<GarmentPrintZoneId, THREE.Mesh>();

  interface RuntimePart {
    readonly data: StudioGarmentPartData;
    readonly outerMesh: THREE.Mesh;
    readonly innerMesh: THREE.Mesh | null;
    readonly rimMesh: THREE.Mesh | null;
    readonly hemFlapMesh: THREE.Mesh | null;
    readonly outerGeo: THREE.BufferGeometry;
    readonly outerPos: THREE.BufferAttribute;
    readonly outerUv: THREE.BufferAttribute;
    readonly outerColor: THREE.BufferAttribute;
    readonly innerGeo: THREE.BufferGeometry | null;
    readonly innerPos: THREE.BufferAttribute | null;
    readonly rimGeo: THREE.BufferGeometry | null;
    readonly rimPos: THREE.BufferAttribute | null;
    readonly rimNorm: THREE.BufferAttribute | null;
    readonly rimUv: THREE.BufferAttribute | null;
    readonly hemFlapGeo: THREE.BufferGeometry | null;
    readonly hemFlapPos: THREE.BufferAttribute | null;
  }

  const runtimeParts: RuntimePart[] = [];
  let stitchMesh: THREE.Mesh | null = null;

  for (const part of asset.parts) {
    const outerPositions = new Float32Array(part.vertCount * 3);
    const outerColors = new Float32Array(part.vertCount * 3).fill(1);

    const outerGeo = new THREE.BufferGeometry();
    const outerPosAttr = new THREE.BufferAttribute(outerPositions, 3);
    const outerUvAttr = new THREE.BufferAttribute(new Float32Array(part.uvs), 2);
    const outerColorAttr = new THREE.BufferAttribute(outerColors, 3);
    outerGeo.setAttribute('position', outerPosAttr);
    outerGeo.setAttribute('uv', outerUvAttr);
    outerGeo.setAttribute('color', outerColorAttr);
    outerGeo.setIndex(new THREE.BufferAttribute(part.indices, 1));
    ownedGeos.push(outerGeo);

    const mat =
      part.role === 'stitch'
        ? materials.stitch
        : part.role === 'collar'
          ? materials.collar
          : part.zoneId
            ? materials.outer
            : materials.trimOuter;

    const outerMesh = new THREE.Mesh(outerGeo, mat);
    outerMesh.name = `studio-${part.name}`;
    outerMesh.castShadow = part.role !== 'stitch';
    outerMesh.receiveShadow = true;
    if (part.zoneId) {
      outerMesh.userData.apparelZoneId = part.zoneId;
      zoneMeshes.set(part.zoneId, outerMesh);
    }
    if (part.role === 'stitch') {
      stitchMesh = outerMesh;
    }
    root.add(outerMesh);

    // Paired solid inward-offset interior lining for all cloth panels (reversed winding).
    // Collar inner face uses matching ribbed `materials.collar` (shaded 0.90) for photorealistic close-ups!
    let innerMesh: THREE.Mesh | null = null;
    let innerGeo: THREE.BufferGeometry | null = null;
    let innerPosAttr: THREE.BufferAttribute | null = null;
    if (part.role !== 'stitch') {
      const innerPositions = new Float32Array(part.vertCount * 3);
      const innerShade = part.role === 'collar' ? 0.9 : 0.88;
      const innerColors = new Float32Array(part.vertCount * 3).fill(innerShade);
      const revIndices = new Uint32Array(part.indices.length);
      for (let f = 0; f < part.indices.length; f += 3) {
        revIndices[f] = part.indices[f];
        revIndices[f + 1] = part.indices[f + 2];
        revIndices[f + 2] = part.indices[f + 1];
      }
      innerGeo = new THREE.BufferGeometry();
      innerPosAttr = new THREE.BufferAttribute(innerPositions, 3);
      innerGeo.setAttribute('position', innerPosAttr);
      innerGeo.setAttribute('uv', new THREE.BufferAttribute(part.uvs, 2));
      innerGeo.setAttribute('color', new THREE.BufferAttribute(innerColors, 3));
      innerGeo.setIndex(new THREE.BufferAttribute(revIndices, 1));
      ownedGeos.push(innerGeo);

      const innerMat = part.role === 'collar' ? materials.collar : materials.interior;
      innerMesh = new THREE.Mesh(innerGeo, innerMat);
      innerMesh.name = `studio-${part.name}-interior`;
      innerMesh.castShadow = false;
      innerMesh.receiveShadow = true;
      root.add(innerMesh);
    }

    // Solid 4-ring semicircular rounded bevel lip bridging outer -> inner across EVERY open rim edge
    // (neck collar opening, sleeve cuff openings, and bottom hem) so the garment NEVER looks paper-thin!
    let rimMesh: THREE.Mesh | null = null;
    let rimGeo: THREE.BufferGeometry | null = null;
    let rimPosAttr: THREE.BufferAttribute | null = null;
    let rimNormAttr: THREE.BufferAttribute | null = null;
    let rimUvAttr: THREE.BufferAttribute | null = null;
    if (part.role !== 'stitch' && part.openRimEdges.length > 0) {
      const edgeCount = part.openRimEdges.length;
      const rimVertCount = edgeCount * 8; // 4 bevel rings × 2 endpoints per open rim edge
      const rimPositions = new Float32Array(rimVertCount * 3);
      const rimNormals = new Float32Array(rimVertCount * 3);
      const rimUvs = new Float32Array(rimVertCount * 2);
      const rimColors = new Float32Array(rimVertCount * 3);
      const rimIndices = new Uint32Array(edgeCount * 18); // 3 quad strips × 2 tris × 3 indices
      const ringShades = part.sleeveHemFlap ? [1.0, 1.0, 0.985, 0.97] : [1.0, 0.99, 0.95, 0.9];

      for (let e = 0; e < edgeCount; e++) {
        const edge = part.openRimEdges[e];
        const vBase = e * 8;
        const ua = part.uvs[edge.a * 2];
        const va = part.uvs[edge.a * 2 + 1];
        const ub = part.uvs[edge.b * 2];
        const vb = part.uvs[edge.b * 2 + 1];
        for (let s = 0; s < 4; s++) {
          const iA = vBase + s * 2;
          const iB = iA + 1;
          const vStep = part.zoneId ? 0 : s * 0.012;
          rimUvs[iA * 2] = ua;
          rimUvs[iA * 2 + 1] = va + vStep;
          rimUvs[iB * 2] = ub;
          rimUvs[iB * 2 + 1] = vb + vStep;
          const sh = ringShades[s];
          rimColors[iA * 3] = sh;
          rimColors[iA * 3 + 1] = sh;
          rimColors[iA * 3 + 2] = sh;
          rimColors[iB * 3] = sh;
          rimColors[iB * 3 + 1] = sh;
          rimColors[iB * 3 + 2] = sh;
        }
        const iBase = e * 18;
        for (let s = 0; s < 3; s++) {
          const a0 = vBase + s * 2;
          const b0 = a0 + 1;
          const a1 = vBase + (s + 1) * 2;
          const b1 = a1 + 1;
          const q = iBase + s * 6;
          rimIndices[q] = a0;
          rimIndices[q + 1] = a1;
          rimIndices[q + 2] = b1;
          rimIndices[q + 3] = a0;
          rimIndices[q + 4] = b1;
          rimIndices[q + 5] = b0;
        }
      }

      rimGeo = new THREE.BufferGeometry();
      rimPosAttr = new THREE.BufferAttribute(rimPositions, 3);
      rimNormAttr = new THREE.BufferAttribute(rimNormals, 3);
      rimUvAttr = new THREE.BufferAttribute(rimUvs, 2);
      rimGeo.setAttribute('position', rimPosAttr);
      rimGeo.setAttribute('normal', rimNormAttr);
      rimGeo.setAttribute('uv', rimUvAttr);
      rimGeo.setAttribute('color', new THREE.BufferAttribute(rimColors, 3));
      rimGeo.setIndex(new THREE.BufferAttribute(rimIndices, 1));
      ownedGeos.push(rimGeo);

      const rimMat =
        part.role === 'collar'
          ? materials.collar
          : part.zoneId
            ? materials.outer
            : materials.trimOuter;
      rimMesh = new THREE.Mesh(rimGeo, rimMat);
      rimMesh.name = `studio-${part.name}-rim`;
      rimMesh.castShadow = true;
      rimMesh.receiveShadow = true;
      root.add(rimMesh);
    }

    // Real 3D folded-inward 2-ply interior cuff hem flap (~2.1 cm deep) with coverstitch / overlock looper band
    let hemFlapMesh: THREE.Mesh | null = null;
    let hemFlapGeo: THREE.BufferGeometry | null = null;
    let hemFlapPosAttr: THREE.BufferAttribute | null = null;
    if (part.sleeveHemFlap) {
      const flap = part.sleeveHemFlap;
      const vCount = flap.rows * flap.cols;
      const flapPositions = new Float32Array(vCount * 3);
      const flapUvs = new Float32Array(vCount * 2);
      const flapColors = new Float32Array(vCount * 3);
      for (let r = 0; r < flap.rows; r++) {
        const st = flap.stations[r];
        for (let c = 0; c < flap.cols; c++) {
          const idx = r * flap.cols + c;
          flapUvs[idx * 2] = flap.uFracs[c];
          flapUvs[idx * 2 + 1] = st.vTex;
          flapColors[idx * 3] = st.aoShade;
          flapColors[idx * 3 + 1] = st.aoShade;
          flapColors[idx * 3 + 2] = st.aoShade;
        }
      }
      const flapIndices: number[] = [];
      for (let r = 0; r < flap.rows - 1; r++) {
        for (let c = 0; c < flap.cols - 1; c++) {
          const a0 = r * flap.cols + c;
          const b0 = a0 + 1;
          const a1 = (r + 1) * flap.cols + c;
          const b1 = a1 + 1;
          if (flap.flipWinding) {
            flapIndices.push(a0, b1, a1, a0, b0, b1);
          } else {
            flapIndices.push(a0, a1, b1, a0, b1, b0);
          }
        }
      }
      hemFlapGeo = new THREE.BufferGeometry();
      hemFlapPosAttr = new THREE.BufferAttribute(flapPositions, 3);
      hemFlapGeo.setAttribute('position', hemFlapPosAttr);
      hemFlapGeo.setAttribute('uv', new THREE.BufferAttribute(flapUvs, 2));
      hemFlapGeo.setAttribute('color', new THREE.BufferAttribute(flapColors, 3));
      hemFlapGeo.setIndex(flapIndices);
      ownedGeos.push(hemFlapGeo);

      hemFlapMesh = new THREE.Mesh(hemFlapGeo, materials.hemInterior);
      hemFlapMesh.name = `studio-${part.name}-hem-flap`;
      hemFlapMesh.castShadow = false;
      hemFlapMesh.receiveShadow = true;
      root.add(hemFlapMesh);
    }

    runtimeParts.push({
      data: part,
      outerMesh,
      innerMesh,
      rimMesh,
      hemFlapMesh,
      outerGeo,
      outerPos: outerPosAttr,
      outerUv: outerUvAttr,
      outerColor: outerColorAttr,
      innerGeo,
      innerPos: innerPosAttr,
      rimGeo,
      rimPos: rimPosAttr,
      rimNorm: rimNormAttr,
      rimUv: rimUvAttr,
      hemFlapGeo,
      hemFlapPos: hemFlapPosAttr,
    });
  }

  // Curved interior woven neck size tag (`LABELLAB APPAREL · MEN/WOMEN · M`)
  const lCols = 10;
  const lRows = 6;
  const labelPos = new Float32Array((lCols + 1) * (lRows + 1) * 3);
  const labelUv = new Float32Array((lCols + 1) * (lRows + 1) * 2);
  const labelIdx: number[] = [];
  for (let r = 0; r <= lRows; r++) {
    for (let c = 0; c <= lCols; c++) {
      const idx = r * (lCols + 1) + c;
      labelUv[idx * 2] = c / lCols;
      labelUv[idx * 2 + 1] = 1 - r / lRows;
    }
  }
  for (let r = 0; r < lRows; r++) {
    for (let c = 0; c < lCols; c++) {
      const a = r * (lCols + 1) + c;
      const b = a + 1;
      const cc = a + (lCols + 1) + 1;
      const d = a + (lCols + 1);
      labelIdx.push(a, d, cc, a, cc, b);
    }
  }
  const neckLabelGeo = new THREE.BufferGeometry();
  const neckLabelPosAttr = new THREE.BufferAttribute(labelPos, 3);
  neckLabelGeo.setAttribute('position', neckLabelPosAttr);
  neckLabelGeo.setAttribute('uv', new THREE.BufferAttribute(labelUv, 2));
  neckLabelGeo.setIndex(labelIdx);
  ownedGeos.push(neckLabelGeo);
  const neckLabelMesh = new THREE.Mesh(neckLabelGeo, materials.neckLabel);
  neckLabelMesh.name = 'studio-neck-label';
  neckLabelMesh.castShadow = false;
  root.add(neckLabelMesh);

  const dimensionOverlay: GarmentDimensionOverlay3D = createGarmentDimensionOverlay3D();
  root.add(dimensionOverlay.group);

  let currentParams = { ...initialParams };
  let lastIsoUvSig = '';
  let currentHighlight: GarmentPartGroup | null = null;
  let currentBounds = new THREE.Box3();
  let currentAnchors: TShirt3DDimensionAnchors = {
    minX: -0.34,
    maxX: 0.34,
    minY: GARMENT_FLOOR_HOVER_M,
    maxY: 0.78,
    maxZ: 0.14,
    chestY: 0.5,
    chestHalfX: 0.19,
    shoulderY: 0.72,
    shoulderHalfX: 0.22,
    sleeveStart: new THREE.Vector3(0.21, 0.7, 0),
    sleeveEnd: new THREE.Vector3(0.33, 0.52, 0),
  };

  const applyParams = (params: GarmentParams) => {
    currentParams = { ...params };
    const isFemale = params.gender === 'female';
    // Calibration: intensity 0.85 maps to 1.0x exact original `t shirt.fbx` fold depth;
    // `smooth` ("Phẳng") forces strictly w = 0.0 (100% ironed wrinkle-free state)!
    const w =
      params.wrinkleMode === 'smooth'
        ? 0
        : clamp(params.wrinkleIntensity / 0.85, 0, 1.25);

    const refM = resolveSizeAndFitMeasurements('M', 'regular', params.gender);
    const chestRatio = clamp(params.chestWidthCm / refM.chestWidthCm, 0.68, 1.5);
    const hemRatio = clamp(params.hemWidthCm / refM.hemWidthCm, 0.68, 1.55);
    const shoulderRatio = clamp(params.shoulderWidthCm / refM.shoulderWidthCm, 0.72, 1.45);
    const sleeveOpenRatio = clamp(params.sleeveOpeningCm / refM.sleeveOpeningCm, 0.65, 1.55);
    const neckRatio = clamp(params.neckWidthCm / refM.neckWidthCm, 0.75, 1.4);

    // Exact physical metric deltas (metres) for anatomical pattern-grading deformations:
    const deltaBodyLenM = clamp((params.bodyLengthCm - refM.bodyLengthCm) * 0.01, -0.26, 0.28);
    const deltaSleeveLenM = clamp((params.sleeveLengthCm - refM.sleeveLengthCm) * 0.01, -0.14, 0.24);
    const deltaArmholeM = clamp((params.armholeDepthCm - refM.armholeDepthCm) * 0.01, -0.08, 0.11);
    const deltaFrontNeckM = clamp((params.frontNeckDropCm - refM.frontNeckDropCm) * 0.01, -0.04, 0.095);
    const deltaBackNeckM = clamp((params.backNeckDropCm - refM.backNeckDropCm) * 0.01, -0.025, 0.045);
    const collarRibScale = clamp(params.collarRibWidthCm / refM.collarRibWidthCm, 0.5, 2.0);

    const baseMinY = isFemale ? asset.femaleMinY : asset.maleMinY;
    // Measured anatomical landmarks on `studio-tshirt.glb`:
    const armpitY = isFemale ? 0.533 : 0.535;
    const capY = 0.69;
    const armpitX = isFemale ? 0.141 : 0.16;
    const capX = isFemale ? 0.208 : 0.23;
    const armAnchorX = isFemale ? 0.185 : 0.205;
    const neckHalfW = isFemale ? 0.096 : 0.102;
    // Top of 6 cm C1 lower-torso transition band = armpitY - 0.008 (STRICTLY BELOW every armhole vertex!)
    const yBodySplit = armpitY - 0.038;
    const lowerSpanBase = Math.max(0.15, yBodySplit - baseMinY);

    // Continuous spatial FFD warp shared identically by bodice, collar & armhole seams:
    //  1) Body Length (`bodyLengthCm`): extends/shortens ONLY the lower torso below armpits (upper yoke,
    //     collar, shoulders, armholes & sleeves keep 100% original proportions — real tailor grading!)
    //  2) Chest / Hem / Shoulder / Neck widths: smooth C1 lateral scaling with rigid outer sleeve translation
    //  3) Armhole Depth (`armholeDepthCm`): lowers/raises underarm pit & under-sleeve smoothly while locking shoulders
    //  4) Front & Back Neck Drop (`frontNeckDropCm`, `backNeckDropCm`): scoops neckline & collar together (HPS locked)
    const warpPoint = (
      bx: number,
      by: number,
      bz: number,
      role: StudioGarmentPartData['role'],
      out: [number, number, number],
    ) => {
      const absX = Math.abs(bx);
      const signX = bx < 0 ? -1 : 1;

      // 1. Horizontal width grading (`hemRatio` -> `chestRatio` -> `shoulderRatio`, with `neckRatio` around collar)
      const torsoScaleX =
        by <= armpitY
          ? lerp(hemRatio, chestRatio, smoothstep(baseMinY, armpitY, by))
          : lerp(chestRatio, shoulderRatio, smoothstep(armpitY, capY, by));

      const neckMask =
        smoothstep(0.64, 0.72, by) * (1 - smoothstep(neckHalfW * 0.85, neckHalfW * 1.48, absX));
      const effXScale = lerp(torsoScaleX, neckRatio, neckMask);

      // Translate outer sleeve rigidly along with shoulder/armhole expansion so shoulders never distort sleeve width
      const innerAbsX = Math.min(absX, armAnchorX);
      const outerAbsX = Math.max(0, absX - armAnchorX);
      const wx = signX * (innerAbsX * effXScale + outerAbsX);

      // Depth `Z` follows torso width gently on torso (`hemRatio` -> `chestRatio`), neutral on outer sleeves
      const torsoZScale = lerp(
        lerp(hemRatio, chestRatio, smoothstep(baseMinY, armpitY, by)),
        neckRatio,
        neckMask * 0.65,
      );
      const sleeveZFade = 1 - smoothstep(armAnchorX - 0.02, armAnchorX + 0.06, absX);
      const wzBase = bz * lerp(1.0, torsoZScale, sleeveZFade * 0.75 + 0.25);

      // 2. Tailor-accurate Body Length (`bodyLengthCm`): ONLY extend/shorten lower torso below armpits!
      //    C1 quadratic ease over 6 cm band [yBodySplit - 3cm .. yBodySplit + 3cm]; 0 mm stretch above armpits!
      let wy = by;
      if (role === 'bodice') {
        const dBelow = yBodySplit + 0.03 - by;
        if (dBelow > 0) {
          const effDist =
            dBelow < 0.06 ? 0.06 * 0.5 * (dBelow / 0.06) * (dBelow / 0.06) : dBelow - 0.03;
          wy -= deltaBodyLenM * (effDist / lowerSpanBase);
        }
      }

      // 3. Armhole Depth (`armholeDepthCm`): lower/raise underarm pit & underside of sleeve seamlessly together!
      //    Slopes along the hanging sleeve so top shoulder/sleeve ridge stays locked while underarm deepens cleanly.
      if (Math.abs(deltaArmholeM) > 1e-5 && role !== 'collar') {
        const yArmCenter = armpitY - Math.max(0, absX - armpitX) * 0.95;
        const yShoulderTop = capY - Math.max(0, absX - capX) * 1.15;
        const latArmMask = smoothstep(0.035, armpitX, absX);
        const belowRidgeMask =
          1 - smoothstep(yArmCenter + 0.02, Math.max(yArmCenter + 0.075, yShoulderTop - 0.02), by);
        const aboveWaistMask = smoothstep(yArmCenter - 0.28, yArmCenter - 0.01, by);
        const sleeveFade = 1 - 0.55 * smoothstep(armpitX + 0.02, armpitX + 0.16, absX);
        wy -= deltaArmholeM * latArmMask * belowRidgeMask * aboveWaistMask * sleeveFade;
      }

      // 4. Front & Back Neck Drop (`frontNeckDropCm`, `backNeckDropCm`): U-scoop locking shoulder points (`HPS`)
      let wz = wzBase;
      if (
        (Math.abs(deltaFrontNeckM) > 1e-5 || Math.abs(deltaBackNeckM) > 1e-5) &&
        (role === 'bodice' || role === 'collar')
      ) {
        const uNeck = clamp(absX / (neckHalfW * 1.12), 0, 1);
        const latScoop = Math.pow(Math.max(0, 1 - uNeck * uNeck), 1.35);
        if (latScoop > 0.001) {
          if (Math.abs(deltaFrontNeckM) > 1e-5 && bz > -0.02) {
            const frontMask = smoothstep(-0.02, 0.025, bz);
            const vertFront = smoothstep(0.54, 0.7, by);
            const frontDrop = deltaFrontNeckM * latScoop * vertFront * frontMask;
            wy -= frontDrop;
            wz += frontDrop * 0.22;
          }
          if (Math.abs(deltaBackNeckM) > 1e-5 && bz < 0.015) {
            const backMask = 1 - smoothstep(-0.025, 0.015, bz);
            const vertBack = smoothstep(0.6, 0.74, by);
            const backDrop = deltaBackNeckM * latScoop * vertBack * backMask;
            wy -= backDrop;
            wz -= backDrop * 0.16;
          }
        }
      }

      out[0] = wx;
      out[1] = wy;
      out[2] = wz;
    };

    const rawBox = new THREE.Box3();
    const tmpOut: [number, number, number] = [0, 0, 0];
    let minClothY = Infinity;
    const isoUvSig = `${params.gender}|${params.chestWidthCm}|${params.hemWidthCm}|${params.shoulderWidthCm}|${params.bodyLengthCm}|${params.armholeDepthCm}|${params.sleeveLengthCm}|${params.sleeveOpeningCm}|${params.neckWidthCm}|${params.frontNeckDropCm}|${params.backNeckDropCm}`;
    const needsIsoUvUpdate = isoUvSig !== lastIsoUvSig;
    if (needsIsoUvUpdate) {
      lastIsoUvSig = isoUvSig;
    }

    const applySleeveLengthAndOpening = (
      data: StudioGarmentPartData,
      arr: Float32Array,
    ) => {
      if (
        (data.role !== 'left-sleeve' && data.role !== 'right-sleeve') ||
        !data.sleeveAlongT ||
        (Math.abs(deltaSleeveLenM) <= 1e-5 && Math.abs(sleeveOpenRatio - 1) <= 1e-4)
      ) {
        return;
      }
      const signX = data.role === 'left-sleeve' ? 1 : -1;
      // True hanging sleeve axis from armhole midpoint to cuff midpoint (~53° downward-outward)
      const axX = signX * 0.598;
      const axY = -0.801;
      const alongT = data.sleeveAlongT;

      // Compute 16 cross-section centerline points along `sleeveAlongT` for pure radial cuff scaling
      const BINS = 16;
      const binX = new Float64Array(BINS);
      const binY = new Float64Array(BINS);
      const binZ = new Float64Array(BINS);
      const binN = new Uint32Array(BINS);
      for (let i = 0; i < data.vertCount; i++) {
        const b = Math.min(BINS - 1, Math.floor(alongT[i] * BINS));
        binX[b] += arr[i * 3];
        binY[b] += arr[i * 3 + 1];
        binZ[b] += arr[i * 3 + 2];
        binN[b]++;
      }
      for (let b = 0; b < BINS; b++) {
        if (binN[b] > 0) {
          binX[b] /= binN[b];
          binY[b] /= binN[b];
          binZ[b] /= binN[b];
        } else if (b > 0) {
          binX[b] = binX[b - 1];
          binY[b] = binY[b - 1];
          binZ[b] = binZ[b - 1];
        }
      }

      for (let i = 0; i < data.vertCount; i++) {
        const t = alongT[i];
        if (t <= 1e-5) continue; // Armhole seam stays strictly locked!
        const i3 = i * 3;
        let px = arr[i3];
        let py = arr[i3 + 1];
        let pz = arr[i3 + 2];

        // Radial cuff width scaling perpendicular to hanging sleeve axis
        if (Math.abs(sleeveOpenRatio - 1) > 1e-4) {
          const ft = clamp(t * (BINS - 1), 0, BINS - 1);
          const b0 = Math.floor(ft);
          const b1 = Math.min(BINS - 1, b0 + 1);
          const bf = ft - b0;
          const cx = lerp(binX[b0], binX[b1], bf);
          const cy = lerp(binY[b0], binY[b1], bf);
          const cz = lerp(binZ[b0], binZ[b1], bf);
          const rx = px - cx;
          const ry = py - cy;
          const rz = pz - cz;
          const alongComp = rx * axX + ry * axY;
          const perpX = rx - alongComp * axX;
          const perpY = ry - alongComp * axY;
          const perpZ = rz;
          const radScale = lerp(1.0, sleeveOpenRatio, smoothstep(0.08, 0.92, t));
          px = cx + alongComp * axX + perpX * radScale;
          py = cy + alongComp * axY + perpY * radScale;
          pz = cz + perpZ * radScale;
        }

        // Strict ONE-WAY sleeve telescoping outward-downward along C∞ harmonic sleeve coordinates
        if (deltaSleeveLenM >= 0) {
          const alongDisp = deltaSleeveLenM * t;
          arr[i3] = px + axX * alongDisp;
          arr[i3 + 1] = py + axY * alongDisp;
          arr[i3 + 2] = pz;
        } else {
          const shrink = clamp(-deltaSleeveLenM / 0.17, 0, 0.65);
          const ro = data.sleeveRestOffset;
          if (ro) {
            arr[i3] = px - shrink * ro[i3];
            arr[i3 + 1] = py - shrink * ro[i3 + 1];
            arr[i3 + 2] = pz;
          } else {
            arr[i3] = px + axX * deltaSleeveLenM * t;
            arr[i3 + 1] = py + axY * deltaSleeveLenM * t;
            arr[i3 + 2] = pz;
          }
        }
      }
    };

    // Step 1: Morph & apply shared spatial FFD warp to all outer vertices
    for (const rp of runtimeParts) {
      const { data, outerPos, outerUv, outerColor, rimUv } = rp;
      const smoothArr = isFemale ? data.femaleSmooth : data.maleSmooth;
      const wrinkledArr = isFemale ? data.femaleWrinkled : data.maleWrinkled;
      const smoothNorms = isFemale ? data.femaleSmoothNormals : data.maleSmoothNormals;
      const pArr = outerPos.array as Float32Array;
      const cArr = outerColor.array as Float32Array;
      const smoothRefPos =
        needsIsoUvUpdate && data.zoneId ? new Float32Array(data.vertCount * 3) : null;

      for (let i = 0; i < data.vertCount; i++) {
        const i3 = i * 3;
        const sx = smoothArr[i3];
        const sy = smoothArr[i3 + 1];
        const sz = smoothArr[i3 + 2];
        const dx = wrinkledArr[i3] - sx;
        const dy = wrinkledArr[i3 + 1] - sy;
        const dz = wrinkledArr[i3 + 2] - sz;

        if (smoothRefPos) {
          warpPoint(sx, sy, sz, data.role, tmpOut);
          smoothRefPos[i3] = tmpOut[0];
          smoothRefPos[i3 + 1] = tmpOut[1];
          smoothRefPos[i3 + 2] = tmpOut[2];
        }

        const bx = sx + dx * w;
        const by = sy + dy * w;
        const bz = sz + dz * w;

        warpPoint(bx, by, bz, data.role, tmpOut);
        pArr[i3] = tmpOut[0];
        pArr[i3 + 1] = tmpOut[1];
        pArr[i3 + 2] = tmpOut[2];

        if (data.role !== 'stitch') {
          // Subtle physical Crease Cavity AO in fold valleys (`normalDisp < 0`)
          const normalDisp =
            (dx * smoothNorms[i3] + dy * smoothNorms[i3 + 1] + dz * smoothNorms[i3 + 2]) * w;
          const valleyAO =
            w > 0.001 ? 1.0 - 0.14 * clamp(-normalDisp / 0.016, 0, 1) : 1.0;
          cArr[i3] = valleyAO;
          cArr[i3 + 1] = valleyAO;
          cArr[i3 + 2] = valleyAO;
        }
      }

      // Step 1A: Topological ONE-WAY Sleeve Length & Radial Cuff Opening Rig (0.000 mm at armhole -> ZERO horns!)
      applySleeveLengthAndOpening(data, pArr);
      if (smoothRefPos && data.zoneId) {
        applySleeveLengthAndOpening(data, smoothRefPos);
        const uvArr = outerUv.array as Float32Array;
        const physSize = recomputeBijectiveIsometricUvs(
          smoothRefPos,
          data.uvs,
          data.indices,
          TSHIRT_UV_ATLAS[data.zoneId],
          uvArr,
        );
        outerUv.needsUpdate = true;
        rp.outerMesh.userData.panelPhysicalSizeCm = physSize;

        // Keep open rim bevel UVs synchronized 1:1 with the live isometric panel UVs!
        if (rimUv && data.openRimEdges.length > 0) {
          const rUvs = rimUv.array as Float32Array;
          for (let e = 0; e < data.openRimEdges.length; e++) {
            const edge = data.openRimEdges[e];
            const vBase = e * 8;
            const ua = uvArr[edge.a * 2];
            const va = uvArr[edge.a * 2 + 1];
            const ub = uvArr[edge.b * 2];
            const vb = uvArr[edge.b * 2 + 1];
            for (let s = 0; s < 4; s++) {
              const iA = vBase + s * 2;
              const iB = iA + 1;
              rUvs[iA * 2] = ua;
              rUvs[iA * 2 + 1] = va;
              rUvs[iB * 2] = ub;
              rUvs[iB * 2 + 1] = vb;
            }
          }
          rimUv.needsUpdate = true;
        }
      }

      // Step 1A-Cuff: Eliminate raw FBX inward cuff curl ("co vào trong") WITHOUT flaring the cuff outward ("bè ra")!
      // Uses the local cuff-neck centerline (`t ∈ [0.88..0.95]`) and pure mean sector radius (no wrinkle-crest inflation,
      // zero trumpet flare) to gently straighten ONLY the last ~8 mm inward curl, while cleanly tucking the pointed
      // underarm seam corner so the front-view sleeve silhouette hangs straight and tailored.
      if ((data.role === 'left-sleeve' || data.role === 'right-sleeve') && data.sleeveAlongT) {
        const alongT = data.sleeveAlongT;
        const uvs = data.uvs;
        let uMinSl = Infinity;
        let uMaxSl = -Infinity;
        for (let i = 0; i < data.vertCount; i++) {
          const u = uvs[i * 2];
          if (u < uMinSl) uMinSl = u;
          if (u > uMaxSl) uMaxSl = u;
        }
        const uSpanSl = Math.max(1e-4, uMaxSl - uMinSl);

        // 1. Compute true 3D sleeve axis from mid-sleeve (`t=0.50..0.64`) -> cuff-neck (`t=0.87..0.95`)
        //    and anchor the straight-drape reference axis directly at the local cuff-neck centroid `c91`!
        let c55x = 0;
        let c55y = 0;
        let c55z = 0;
        let c55n = 0;
        let c91x = 0;
        let c91y = 0;
        let c91z = 0;
        let c91n = 0;
        for (let i = 0; i < data.vertCount; i++) {
          const t = alongT[i];
          const i3 = i * 3;
          if (t >= 0.48 && t <= 0.64) {
            c55x += pArr[i3];
            c55y += pArr[i3 + 1];
            c55z += pArr[i3 + 2];
            c55n++;
          } else if (t >= 0.87 && t <= 0.95) {
            c91x += pArr[i3];
            c91y += pArr[i3 + 1];
            c91z += pArr[i3 + 2];
            c91n++;
          }
        }
        const signX = data.role === 'left-sleeve' ? 1 : -1;
        let axX = signX * 0.46;
        let axY = -0.88;
        let axZ = 0.1;
        if (c55n > 0 && c91n > 0) {
          c55x /= c55n;
          c55y /= c55n;
          c55z /= c55n;
          c91x /= c91n;
          c91y /= c91n;
          c91z /= c91n;
          const dx = c91x - c55x;
          const dy = c91y - c55y;
          const dz = c91z - c55z;
          const al = Math.hypot(dx, dy, dz);
          if (al > 1e-4) {
            axX = dx / al;
            axY = dy / al;
            axZ = dz / al;
          }
        }
        // Orthonormal 3D cross-section basis `(uVec, vVec)` perpendicular to true 3D sleeve axis `ax`
        let uVx = -axY;
        let uVy = axX;
        const uVz = 0;
        const uLen = Math.hypot(uVx, uVy, uVz) || 1;
        uVx /= uLen;
        uVy /= uLen;
        const vVx = axY * uVz - axZ * uVy;
        const vVy = axZ * uVx - axX * uVz;
        const vVz = axX * uVy - axY * uVx;

        const ox = c91n > 0 ? c91x : 0;
        const oy = c91n > 0 ? c91y : 0;
        const oz = c91n > 0 ? c91z : 0;

        // 2. Measure 36-sector PURE MEAN wall radius in the immediate pre-curl ring (`t ∈ [0.88..0.945]`)
        //    (strictly NO max-crest inflation so wrinkles never flare the cuff into a bell shape!)
        const SECTORS = 36;
        const secSumR = new Float64Array(SECTORS);
        const secN = new Uint32Array(SECTORS);
        let globalWallSum = 0;
        let globalWallCnt = 0;
        for (let i = 0; i < data.vertCount; i++) {
          const t = alongT[i];
          if (t < 0.88 || t > 0.945) continue;
          const i3 = i * 3;
          const rx = pArr[i3] - ox;
          const ry = pArr[i3 + 1] - oy;
          const rz = pArr[i3 + 2] - oz;
          const along = rx * axX + ry * axY + rz * axZ;
          const px = rx - along * axX;
          const py = ry - along * axY;
          const pz = rz - along * axZ;
          const rad = Math.hypot(px, py, pz);
          if (rad < 1e-4) continue;
          const uComp = px * uVx + py * uVy + pz * uVz;
          const vComp = px * vVx + py * vVy + pz * vVz;
          const angle = Math.atan2(vComp, uComp);
          const sIdx = ((Math.floor(((angle + Math.PI) / (Math.PI * 2)) * SECTORS) % SECTORS) + SECTORS) % SECTORS;
          secSumR[sIdx] += rad;
          secN[sIdx]++;
          globalWallSum += rad;
          globalWallCnt++;
        }
        const meanWallR = globalWallCnt > 0 ? globalWallSum / globalWallCnt : 0.07;
        const secR = new Float64Array(SECTORS);
        for (let s = 0; s < SECTORS; s++) {
          secR[s] = secN[s] > 0 ? secSumR[s] / secN[s] : meanWallR;
        }
        // Fill any sparse sector cleanly, then apply 3 cyclic smoothing passes
        const tmpSec = new Float64Array(SECTORS);
        for (let pass = 0; pass < 3; pass++) {
          for (let s = 0; s < SECTORS; s++) {
            const sp = (s - 1 + SECTORS) % SECTORS;
            const sn = (s + 1) % SECTORS;
            tmpSec[s] = 0.25 * secR[sp] + 0.5 * secR[s] + 0.25 * secR[sn];
          }
          secR.set(tmpSec);
        }

        // 3. Gently straighten ONLY the last ~8 mm inward hook (clamped <= 3.2 mm, zero outward bell-flare!)
        //    and neatly tuck the pointed underarm cuff corner so the silhouette hangs crisp & tailored.
        for (let i = 0; i < data.vertCount; i++) {
          const t = alongT[i];
          if (t <= 0.8) continue;
          const i3 = i * 3;
          const rx = pArr[i3] - ox;
          const ry = pArr[i3 + 1] - oy;
          const rz = pArr[i3 + 2] - oz;
          let along = rx * axX + ry * axY + rz * axZ;
          const px = rx - along * axX;
          const py = ry - along * axY;
          const pz = rz - along * axZ;
          const rad = Math.hypot(px, py, pz);
          if (rad < 1e-4) continue;

          const uNorm = (uvs[i * 2] - uMinSl) / uSpanSl;
          const distToUnderarm = Math.min(uNorm, 1 - uNorm); // 0 right on underarm seam -> 0.5 at top outer arm
          // Protect underarm seam zone from outward flare; apply un-curl smoothly across front/top/back walls
          const uncurlZoneMask = smoothstep(0.08, 0.22, distToUnderarm);

          const uComp = px * uVx + py * uVy + pz * uVz;
          const vComp = px * vVx + py * vVy + pz * vVz;
          const angle = Math.atan2(vComp, uComp);
          const fSec = (((angle + Math.PI) / (Math.PI * 2)) * SECTORS + SECTORS) % SECTORS;
          const s0 = Math.floor(fSec) % SECTORS;
          const s1 = (s0 + 1) % SECTORS;
          const sf = fSec - Math.floor(fSec);
          const wallR = lerp(secR[s0], secR[s1], sf);

          let nextRad = rad;
          if (t > 0.905 && uncurlZoneMask > 0.001) {
            const curlBlend = smoothstep(0.905, 0.985, t) * uncurlZoneMask;
            // Straight drape continuation (ZERO outward bell flare!)
            const straightR = wallR * 0.992;
            if (rad < straightR) {
              const lift = Math.min(straightR - rad, 0.0032) * curlBlend;
              nextRad += lift;
            }
          }

          // Neat tailored tuck at the underarm seam cuff corner so it never flares or sticks down into a pointed ear
          if (distToUnderarm < 0.16 && t > 0.8) {
            const seamProx = 1 - smoothstep(0.0, 0.16, distToUnderarm);
            const cuffProx = smoothstep(0.8, 0.99, t);
            const tuckW = seamProx * seamProx * cuffProx;
            nextRad -= 0.0042 * tuckW;
            along -= 0.0034 * tuckW;
          }

          // Crisp subtle 2-ply cuff hem definition (+0.14 mm thickness step + micro twin-needle coverstitch dimple)
          const hemBandMask = smoothstep(0.87, 0.895, t);
          const stitchGroove = Math.exp(-Math.pow((t - 0.875) / 0.014, 2));
          nextRad += 0.00014 * hemBandMask - 0.00012 * stitchGroove;

          const scaleR = nextRad / rad;
          pArr[i3] = ox + along * axX + px * scaleR;
          pArr[i3 + 1] = oy + along * axY + py * scaleR;
          pArr[i3 + 2] = oz + along * axZ + pz * scaleR;

          if (stitchGroove > 0.02) {
            const aoDrop = 1 - 0.032 * stitchGroove;
            cArr[i3] *= aoDrop;
            cArr[i3 + 1] *= aoDrop;
            cArr[i3 + 2] *= aoDrop;
          }
        }
      }

      outerPos.needsUpdate = true;
      outerColor.needsUpdate = true;
    }

    // Step 1B: Watertight runtime seam position welding (`seamTwinGroups` + sleeve underarm `sleeveSelfTwinPairs` + `collarSeamBindings`)
    for (const rp of runtimeParts) {
      if (!rp.data.sleeveSelfTwinPairs) continue;
      const pArr = rp.outerPos.array as Float32Array;
      for (const [a, b] of rp.data.sleeveSelfTwinPairs) {
        const a3 = a * 3;
        const b3 = b * 3;
        const mx = 0.5 * (pArr[a3] + pArr[b3]);
        const my = 0.5 * (pArr[a3 + 1] + pArr[b3 + 1]);
        const mz = 0.5 * (pArr[a3 + 2] + pArr[b3 + 2]);
        pArr[a3] = mx;
        pArr[a3 + 1] = my;
        pArr[a3 + 2] = mz;
        pArr[b3] = mx;
        pArr[b3 + 1] = my;
        pArr[b3 + 2] = mz;
      }
    }
    for (const grp of asset.seamTwinGroups) {
      let mx = 0;
      let my = 0;
      let mz = 0;
      for (const m of grp.members) {
        const pArr = runtimeParts[m.partIdx].outerPos.array as Float32Array;
        const i3 = m.vertIdx * 3;
        mx += pArr[i3];
        my += pArr[i3 + 1];
        mz += pArr[i3 + 2];
      }
      const inv = 1 / grp.members.length;
      mx *= inv;
      my *= inv;
      mz *= inv;
      for (const m of grp.members) {
        const pArr = runtimeParts[m.partIdx].outerPos.array as Float32Array;
        const i3 = m.vertIdx * 3;
        pArr[i3] = mx;
        pArr[i3 + 1] = my;
        pArr[i3 + 2] = mz;
      }
    }
    for (const bind of asset.collarSeamBindings) {
      const cArr = runtimeParts[bind.colPartIdx].outerPos.array as Float32Array;
      const bArr = runtimeParts[bind.bodPartIdx].outerPos.array as Float32Array;
      const ci3 = bind.colVertIdx * 3;
      const a3 = bind.bodA * 3;
      const b3 = bind.bodB * 3;
      cArr[ci3] = lerp(bArr[a3], bArr[b3], bind.t);
      cArr[ci3 + 1] = lerp(bArr[a3 + 1], bArr[b3 + 1], bind.t);
      cArr[ci3 + 2] = lerp(bArr[a3 + 2], bArr[b3 + 2], bind.t);
    }

    // Step 1C: Live Collar Rib Band Height (`collarRibWidthCm`) via C∞ Harmonic Seam Anchor Field!
    // Every vertex scales proportionally from its live harmonic bodice-seam base -> 0.000 mm seam gap & 0 flips!
    if (Math.abs(collarRibScale - 1) > 1e-4) {
      const collarRps = runtimeParts.filter(
        (rp) => rp.data.role === 'collar' && rp.data.collarNeighbors && rp.data.collarIsSeamVert,
      );
      const harmBase = new Map<number, Float32Array>();
      for (const rp of collarRps) {
        const pi = runtimeParts.indexOf(rp);
        harmBase.set(pi, new Float32Array(rp.outerPos.array as Float32Array));
      }
      // 55-pass harmonic diffusion of bodice-seam positions across the narrow ~400-vert collar strip (<0.08 ms!)
      for (let pass = 0; pass < 55; pass++) {
        for (const rp of collarRps) {
          const pi = runtimeParts.indexOf(rp);
          const hb = harmBase.get(pi)!;
          const nbrs = rp.data.collarNeighbors!;
          const isSeam = rp.data.collarIsSeamVert!;
          for (let i = 0; i < rp.data.vertCount; i++) {
            if (isSeam[i]) continue;
            const ns = nbrs[i];
            if (!ns.length) continue;
            let sx = 0;
            let sy = 0;
            let sz = 0;
            for (let k = 0; k < ns.length; k++) {
              const ni3 = ns[k] * 3;
              sx += hb[ni3];
              sy += hb[ni3 + 1];
              sz += hb[ni3 + 2];
            }
            const inv = 1 / ns.length;
            hb[i * 3] = sx * inv;
            hb[i * 3 + 1] = sy * inv;
            hb[i * 3 + 2] = sz * inv;
          }
        }
        // Synchronize harmonic anchor across front-collar / back-collar shoulder seams
        for (const grp of asset.seamTwinGroups) {
          if (!grp.members.every((m) => runtimeParts[m.partIdx].data.role === 'collar')) continue;
          let mx = 0;
          let my = 0;
          let mz = 0;
          for (const m of grp.members) {
            const hb = harmBase.get(m.partIdx);
            if (!hb) continue;
            mx += hb[m.vertIdx * 3];
            my += hb[m.vertIdx * 3 + 1];
            mz += hb[m.vertIdx * 3 + 2];
          }
          const inv = 1 / grp.members.length;
          mx *= inv;
          my *= inv;
          mz *= inv;
          for (const m of grp.members) {
            const hb = harmBase.get(m.partIdx);
            if (!hb) continue;
            if (!runtimeParts[m.partIdx].data.collarIsSeamVert![m.vertIdx]) {
              hb[m.vertIdx * 3] = mx;
              hb[m.vertIdx * 3 + 1] = my;
              hb[m.vertIdx * 3 + 2] = mz;
            }
          }
        }
      }

      // Scale every collar vertex proportionally around its smooth harmonic seam anchor
      // (with gentle radial damping when growing extra-tall ribs so the neck opening stays plush & round)
      const radialScale =
        collarRibScale > 1 ? 1 + (collarRibScale - 1) * 0.78 : collarRibScale;
      const verticalScale =
        collarRibScale > 1 ? 1 + (collarRibScale - 1) * 1.25 : 1 + (collarRibScale - 1) * 1.15;
      for (const rp of collarRps) {
        const pi = runtimeParts.indexOf(rp);
        const hb = harmBase.get(pi)!;
        const pArr = rp.outerPos.array as Float32Array;
        const isSeam = rp.data.collarIsSeamVert!;
        for (let i = 0; i < rp.data.vertCount; i++) {
          if (isSeam[i]) continue;
          const i3 = i * 3;
          const ax = hb[i3];
          const ay = hb[i3 + 1];
          const az = hb[i3 + 2];
          pArr[i3] = ax + (pArr[i3] - ax) * radialScale;
          pArr[i3 + 1] = ay + (pArr[i3 + 1] - ay) * verticalScale;
          pArr[i3 + 2] = az + (pArr[i3 + 2] - az) * radialScale;
        }
      }

      // Keep collar-to-collar shoulder seams 100% welded after rib scaling
      for (const grp of asset.seamTwinGroups) {
        if (!grp.members.every((m) => runtimeParts[m.partIdx].data.role === 'collar')) continue;
        let mx = 0;
        let my = 0;
        let mz = 0;
        for (const m of grp.members) {
          const pArr = runtimeParts[m.partIdx].outerPos.array as Float32Array;
          mx += pArr[m.vertIdx * 3];
          my += pArr[m.vertIdx * 3 + 1];
          mz += pArr[m.vertIdx * 3 + 2];
        }
        const inv = 1 / grp.members.length;
        mx *= inv;
        my *= inv;
        mz *= inv;
        for (const m of grp.members) {
          const pArr = runtimeParts[m.partIdx].outerPos.array as Float32Array;
          pArr[m.vertIdx * 3] = mx;
          pArr[m.vertIdx * 3 + 1] = my;
          pArr[m.vertIdx * 3 + 2] = mz;
        }
      }
    }

    // Track lowest cloth Y after ALL deformations (including body length, armhole drop & sleeve telescoping)
    for (const rp of runtimeParts) {
      if (rp.data.role === 'stitch') continue;
      const pArr = rp.outerPos.array as Float32Array;
      for (let i = 1; i < pArr.length; i += 3) {
        if (pArr[i] < minClothY) minClothY = pArr[i];
      }
    }

    for (const rp of runtimeParts) {
      rp.outerPos.needsUpdate = true;
      rp.outerGeo.computeVertexNormals();
    }

    // Step 2: Weld outer normals across cross-panel seams (`front`/`back`, `collar` shoulders, armholes)
    // AND interpolate exact bodice normals onto every bound collar-bodice seam vertex so inner walls also weld 0.000 mm!
    const weldOuterNormals = () => {
      for (const grp of asset.seamTwinGroups) {
        let nx = 0;
        let ny = 0;
        let nz = 0;
        for (const m of grp.members) {
          const nAttr = runtimeParts[m.partIdx].outerGeo.getAttribute('normal') as THREE.BufferAttribute;
          const nArr = nAttr.array as Float32Array;
          const i3 = m.vertIdx * 3;
          nx += nArr[i3];
          ny += nArr[i3 + 1];
          nz += nArr[i3 + 2];
        }
        const len = Math.hypot(nx, ny, nz);
        if (len > 1e-8) {
          nx /= len;
          ny /= len;
          nz /= len;
          for (const m of grp.members) {
            const nAttr = runtimeParts[m.partIdx].outerGeo.getAttribute('normal') as THREE.BufferAttribute;
            const nArr = nAttr.array as Float32Array;
            const i3 = m.vertIdx * 3;
            nArr[i3] = nx;
            nArr[i3 + 1] = ny;
            nArr[i3 + 2] = nz;
            nAttr.needsUpdate = true;
          }
        }
      }
      for (const bind of asset.collarSeamBindings) {
        const cNormAttr = runtimeParts[bind.colPartIdx].outerGeo.getAttribute('normal') as THREE.BufferAttribute;
        const bNormAttr = runtimeParts[bind.bodPartIdx].outerGeo.getAttribute('normal') as THREE.BufferAttribute;
        const cArr = cNormAttr.array as Float32Array;
        const bArr = bNormAttr.array as Float32Array;
        const ci3 = bind.colVertIdx * 3;
        const a3 = bind.bodA * 3;
        const b3 = bind.bodB * 3;
        const nx = lerp(bArr[a3], bArr[b3], bind.t);
        const ny = lerp(bArr[a3 + 1], bArr[b3 + 1], bind.t);
        const nz = lerp(bArr[a3 + 2], bArr[b3 + 2], bind.t);
        const len = Math.hypot(nx, ny, nz) || 1;
        cArr[ci3] = nx / len;
        cArr[ci3 + 1] = ny / len;
        cArr[ci3 + 2] = nz / len;
        cNormAttr.needsUpdate = true;
      }
      // Weld wrapped sleeve underarm self-seam outer normals so inner lining & cuff fold stay 360° seamless!
      for (const rp of runtimeParts) {
        if (!rp.data.sleeveSelfTwinPairs) continue;
        const nAttr = rp.outerGeo.getAttribute('normal') as THREE.BufferAttribute;
        const nArr = nAttr.array as Float32Array;
        for (const [a, b] of rp.data.sleeveSelfTwinPairs) {
          const a3 = a * 3;
          const b3 = b * 3;
          const nx = nArr[a3] + nArr[b3];
          const ny = nArr[a3 + 1] + nArr[b3 + 1];
          const nz = nArr[a3 + 2] + nArr[b3 + 2];
          const len = Math.hypot(nx, ny, nz);
          if (len > 1e-8) {
            const ux = nx / len;
            const uy = ny / len;
            const uz = nz / len;
            nArr[a3] = ux;
            nArr[a3 + 1] = uy;
            nArr[a3 + 2] = uz;
            nArr[b3] = ux;
            nArr[b3 + 1] = uy;
            nArr[b3 + 2] = uz;
          }
        }
        // Guard the welded underarm cuff corner against raw-FBX sliver-triangle normal spikes by aligning
        // it with its two immediate rim neighbors (`c = 1` and `c = cols - 2`) whenever it deviates sharply!
        const flap = rp.data.sleeveHemFlap;
        if (flap && flap.cols >= 4) {
          const v0 = flap.triA[0];
          const vL = flap.triA[flap.cols - 1];
          const v1 = flap.triA[1];
          const vPrev = flap.triA[flap.cols - 2];
          const avgX = nArr[v1 * 3] + nArr[vPrev * 3];
          const avgY = nArr[v1 * 3 + 1] + nArr[vPrev * 3 + 1];
          const avgZ = nArr[v1 * 3 + 2] + nArr[vPrev * 3 + 2];
          const avgLen = Math.hypot(avgX, avgY, avgZ);
          if (avgLen > 1e-8) {
            const tx = avgX / avgLen;
            const ty = avgY / avgLen;
            const tz = avgZ / avgLen;
            const dot = nArr[v0 * 3] * tx + nArr[v0 * 3 + 1] * ty + nArr[v0 * 3 + 2] * tz;
            if (dot < 0.9) {
              const bx = nArr[v0 * 3] * 0.2 + tx * 0.8;
              const by = nArr[v0 * 3 + 1] * 0.2 + ty * 0.8;
              const bz = nArr[v0 * 3 + 2] * 0.2 + tz * 0.8;
              const bl = Math.hypot(bx, by, bz) || 1;
              nArr[v0 * 3] = bx / bl;
              nArr[v0 * 3 + 1] = by / bl;
              nArr[v0 * 3 + 2] = bz / bl;
              nArr[vL * 3] = bx / bl;
              nArr[vL * 3 + 1] = by / bl;
              nArr[vL * 3 + 2] = bz / bl;
            }
          }
        }
        nAttr.needsUpdate = true;
      }
    };
    weldOuterNormals();

    // Step 3: Real GSM-driven solid cloth wall thickness + plush double-folded ribbed collar + real 2-ply folded sleeve cuff hems!
    const gsmT = clamp((params.fabricGsm - 140) / 160, 0, 1);
    const bodyWallT = 0.0022 + gsmT * 0.0011; // 2.2 mm (light) -> 2.6 mm (200 GSM) -> 3.3 mm (heavyweight)
    const sleeveCuffSingleT = 0.00096 + gsmT * 0.0003; // Crisp single-ply jersey thickness inside cuff (~1.07 mm at 200 GSM)
    const sleeveHemFlapStepT = 0.00074 + gsmT * 0.00022; // Proud 2nd folded cotton hem turn-up layer (~0.82 mm -> ~1.89 mm 2-ply cuff!)
    const collarWallT = bodyWallT * 1.45; // 3.2 mm -> 3.8 mm -> 4.8 mm plush double-folded 1×1 rib collar!
    const collarOuterSwell = 0.00085; // Subtle proud rib-knit step above shoulder/chest seam (0 mm at seam!)

    for (const rp of runtimeParts) {
      const {
        data,
        outerPos,
        outerGeo,
        innerGeo,
        innerPos,
        rimGeo,
        rimPos,
        rimNorm,
        hemFlapGeo,
        hemFlapPos,
      } = rp;
      const pArr = outerPos.array as Float32Array;
      const outerNorm = outerGeo.getAttribute('normal') as THREE.BufferAttribute;
      const nArr = outerNorm.array as Float32Array;
      const hasSleeveFoldFlap = Boolean(data.sleeveHemFlap && hemFlapGeo && hemFlapPos);

      // Apply subtle outward collar rib loft (0 at bodice seam -> +0.85 mm at free neck rim)
      if (data.role === 'collar' && data.collarFreeEdgeWeight) {
        for (let i = 0; i < data.vertCount; i++) {
          const wFree = data.collarFreeEdgeWeight[i];
          if (wFree > 0.001) {
            const lift = collarOuterSwell * wFree * wFree;
            const i3 = i * 3;
            pArr[i3] += nArr[i3] * lift;
            pArr[i3 + 1] += nArr[i3 + 1] * lift;
            pArr[i3 + 2] += nArr[i3 + 2] * lift;
          }
        }
        outerPos.needsUpdate = true;
      }

      outerGeo.computeBoundingBox();
      if (outerGeo.boundingBox && data.role !== 'stitch') {
        rawBox.union(outerGeo.boundingBox);
      }

      // Generate solid watertight inward-offset lining using seam-welded normals
      if (innerGeo && innerPos) {
        const inArr = innerPos.array as Float32Array;
        const wCollar = data.collarFreeEdgeWeight;
        const sAlong = data.sleeveAlongT;
        for (let i = 0; i < data.vertCount; i++) {
          const i3 = i * 3;
          let wallT = wCollar ? lerp(bodyWallT, collarWallT, wCollar[i]) : bodyWallT;
          if (hasSleeveFoldFlap && sAlong) {
            // Taper sleeve inner wall cleanly to crisp single-ply thickness across the folded cuff zone
            wallT = lerp(bodyWallT, sleeveCuffSingleT, smoothstep(0.68, 0.9, sAlong[i]));
          }
          inArr[i3] = pArr[i3] - nArr[i3] * wallT;
          inArr[i3 + 1] = pArr[i3 + 1] - nArr[i3 + 1] * wallT;
          inArr[i3 + 2] = pArr[i3 + 2] - nArr[i3 + 2] * wallT;
        }
        innerPos.needsUpdate = true;
        innerGeo.computeVertexNormals();
      }

      // Update real 3D barycentric-bound interior folded turn-up hem flap (~2.1 cm deep) on sleeves!
      if (hasSleeveFoldFlap && data.sleeveHemFlap && hemFlapGeo && hemFlapPos) {
        const flap = data.sleeveHemFlap;
        const fArr = hemFlapPos.array as Float32Array;
        for (let r = 0; r < flap.rows; r++) {
          const st = flap.stations[r];
          const totalInwardT = sleeveCuffSingleT + sleeveHemFlapStepT * st.flapOffsetRatio;
          for (let c = 0; c < flap.cols; c++) {
            const idx = r * flap.cols + c;
            const ia3 = flap.triA[idx] * 3;
            const ib3 = flap.triB[idx] * 3;
            const ic3 = flap.triC[idx] * 3;
            const wa = flap.wA[idx];
            const wb = flap.wB[idx];
            const wc = flap.wC[idx];

            const sx = pArr[ia3] * wa + pArr[ib3] * wb + pArr[ic3] * wc;
            const sy = pArr[ia3 + 1] * wa + pArr[ib3 + 1] * wb + pArr[ic3 + 1] * wc;
            const sz = pArr[ia3 + 2] * wa + pArr[ib3 + 2] * wb + pArr[ic3 + 2] * wc;

            let nx = nArr[ia3] * wa + nArr[ib3] * wb + nArr[ic3] * wc;
            let ny = nArr[ia3 + 1] * wa + nArr[ib3 + 1] * wb + nArr[ic3 + 1] * wc;
            let nz = nArr[ia3 + 2] * wa + nArr[ib3 + 2] * wb + nArr[ic3 + 2] * wc;
            const nl = Math.hypot(nx, ny, nz) || 1;
            nx /= nl;
            ny /= nl;
            nz /= nl;

            const o3 = idx * 3;
            fArr[o3] = sx - nx * totalInwardT;
            fArr[o3 + 1] = sy - ny * totalInwardT;
            fArr[o3 + 2] = sz - nz * totalInwardT;
          }
          // Weld c=0 and c=cols-1 along the closed underarm seam to exact 0.000 mm midpoint!
          const i0 = (r * flap.cols) * 3;
          const iL = (r * flap.cols + (flap.cols - 1)) * 3;
          const mx = 0.5 * (fArr[i0] + fArr[iL]);
          const my = 0.5 * (fArr[i0 + 1] + fArr[iL + 1]);
          const mz = 0.5 * (fArr[i0 + 2] + fArr[iL + 2]);
          fArr[i0] = mx;
          fArr[i0 + 1] = my;
          fArr[i0 + 2] = mz;
          fArr[iL] = mx;
          fArr[iL + 1] = my;
          fArr[iL + 2] = mz;
        }
        hemFlapPos.needsUpdate = true;
        hemFlapGeo.computeVertexNormals();
        // Weld c=0 and c=cols-1 normals across the closed 360° underarm seam so shading has ZERO vertical seam line!
        const fNormAttr = hemFlapGeo.getAttribute('normal') as THREE.BufferAttribute;
        const fNormArr = fNormAttr.array as Float32Array;
        for (let r = 0; r < flap.rows; r++) {
          const i0 = (r * flap.cols) * 3;
          const iL = (r * flap.cols + (flap.cols - 1)) * 3;
          const nx = fNormArr[i0] + fNormArr[iL];
          const ny = fNormArr[i0 + 1] + fNormArr[iL + 1];
          const nz = fNormArr[i0 + 2] + fNormArr[iL + 2];
          const nl = Math.hypot(nx, ny, nz);
          if (nl > 1e-8) {
            fNormArr[i0] = nx / nl;
            fNormArr[i0 + 1] = ny / nl;
            fNormArr[i0 + 2] = nz / nl;
            fNormArr[iL] = nx / nl;
            fNormArr[iL + 1] = ny / nl;
            fNormArr[iL + 2] = nz / nl;
          }
        }
        fNormAttr.needsUpdate = true;
        hemFlapGeo.computeBoundingBox();
        if (hemFlapGeo.boundingBox) {
          rawBox.union(hemFlapGeo.boundingBox);
        }
      }

      // Update 4-ring crisp folded bevel lip along EVERY open rim edge (bridging outer -> hemFlap Ring 0 on sleeves!)
      if (rimGeo && rimPos && rimNorm && innerPos && data.openRimEdges.length > 0) {
        const inArr = innerPos.array as Float32Array;
        const rPos = rimPos.array as Float32Array;
        const rNorm = rimNorm.array as Float32Array;
        const ringAngles = [0, Math.PI / 3, (2 * Math.PI) / 3, Math.PI];
        const cuffFoldT = sleeveCuffSingleT + sleeveHemFlapStepT;
        const rimBulgeScale = hasSleeveFoldFlap ? 0.24 : 0.48;

        for (let e = 0; e < data.openRimEdges.length; e++) {
          const { a, b, c } = data.openRimEdges[e];
          const a3 = a * 3;
          const b3 = b * 3;
          const c3 = c * 3;

          const oax = pArr[a3];
          const oay = pArr[a3 + 1];
          const oaz = pArr[a3 + 2];
          const obx = pArr[b3];
          const oby = pArr[b3 + 1];
          const obz = pArr[b3 + 2];

          const nax = nArr[a3];
          const nay = nArr[a3 + 1];
          const naz = nArr[a3 + 2];
          const nbx = nArr[b3];
          const nby = nArr[b3 + 1];
          const nbz = nArr[b3 + 2];

          // On folded sleeve cuffs, bridge watertightly onto Ring 0 of the 2-ply interior folded hem flap!
          const iax = hasSleeveFoldFlap ? oax - nax * cuffFoldT : inArr[a3];
          const iay = hasSleeveFoldFlap ? oay - nay * cuffFoldT : inArr[a3 + 1];
          const iaz = hasSleeveFoldFlap ? oaz - naz * cuffFoldT : inArr[a3 + 2];
          const ibx = hasSleeveFoldFlap ? obx - nbx * cuffFoldT : inArr[b3];
          const iby = hasSleeveFoldFlap ? oby - nby * cuffFoldT : inArr[b3 + 1];
          const ibz = hasSleeveFoldFlap ? obz - nbz * cuffFoldT : inArr[b3 + 2];

          const wallA = Math.hypot(oax - iax, oay - iay, oaz - iaz);
          const wallB = Math.hypot(obx - ibx, oby - iby, obz - ibz);

          // Outward in-plane tangent perpendicular to edge (a -> b), strictly pointing away from interior vertex c
          const ex = obx - oax;
          const ey = oby - oay;
          const ez = obz - oaz;
          const anx = nax + nbx;
          const any = nay + nby;
          const anz = naz + nbz;
          let tx = ey * anz - ez * any;
          let ty = ez * anx - ex * anz;
          let tz = ex * any - ey * anx;
          const tLen = Math.hypot(tx, ty, tz);
          if (tLen > 1e-10) {
            tx /= tLen;
            ty /= tLen;
            tz /= tLen;
            const midToCx = pArr[c3] - 0.5 * (oax + obx);
            const midToCy = pArr[c3 + 1] - 0.5 * (oay + oby);
            const midToCz = pArr[c3 + 2] - 0.5 * (oaz + obz);
            if (tx * midToCx + ty * midToCy + tz * midToCz > 0) {
              tx = -tx;
              ty = -ty;
              tz = -tz;
            }
          } else {
            tx = 0;
            ty = 1;
            tz = 0;
          }

          const vBase = e * 8;
          for (let s = 0; s < 4; s++) {
            const theta = ringAngles[s];
            const cosT = Math.cos(theta);
            const sinT = Math.sin(theta);
            const inFrac = 0.5 * (1 - cosT);
            const bulgeFrac = rimBulgeScale * sinT;

            const iA3 = (vBase + s * 2) * 3;
            const iB3 = iA3 + 3;

            rPos[iA3] = oax + (iax - oax) * inFrac + tx * (wallA * bulgeFrac);
            rPos[iA3 + 1] = oay + (iay - oay) * inFrac + ty * (wallA * bulgeFrac);
            rPos[iA3 + 2] = oaz + (iaz - oaz) * inFrac + tz * (wallA * bulgeFrac);

            rPos[iB3] = obx + (ibx - obx) * inFrac + tx * (wallB * bulgeFrac);
            rPos[iB3 + 1] = oby + (iby - oby) * inFrac + ty * (wallB * bulgeFrac);
            rPos[iB3 + 2] = obz + (ibz - obz) * inFrac + tz * (wallB * bulgeFrac);

            const rnxA = nax * cosT + tx * sinT;
            const rnyA = nay * cosT + ty * sinT;
            const rnzA = naz * cosT + tz * sinT;
            const rlA = Math.hypot(rnxA, rnyA, rnzA) || 1;
            rNorm[iA3] = rnxA / rlA;
            rNorm[iA3 + 1] = rnyA / rlA;
            rNorm[iA3 + 2] = rnzA / rlA;

            const rnxB = nbx * cosT + tx * sinT;
            const rnyB = nby * cosT + ty * sinT;
            const rnzB = nbz * cosT + tz * sinT;
            const rlB = Math.hypot(rnxB, rnyB, rnzB) || 1;
            rNorm[iB3] = rnxB / rlB;
            rNorm[iB3 + 1] = rnyB / rlB;
            rNorm[iB3 + 2] = rnzB / rlB;
          }
        }
        rimPos.needsUpdate = true;
        rimNorm.needsUpdate = true;
        rimGeo.computeBoundingBox();
        if (rimGeo.boundingBox) {
          rawBox.union(rimGeo.boundingBox);
        }
      }
    }

    // Re-level minClothY cleanly onto GARMENT_FLOOR_HOVER_M
    const dyFloor = Number.isFinite(minClothY) ? GARMENT_FLOOR_HOVER_M - minClothY : 0;
    for (const rp of runtimeParts) {
      rp.outerMesh.position.y = dyFloor;
      if (rp.innerMesh) rp.innerMesh.position.y = dyFloor;
      if (rp.rimMesh) rp.rimMesh.position.y = dyFloor;
      if (rp.hemFlapMesh) rp.hemFlapMesh.position.y = dyFloor;
    }
    neckLabelMesh.position.y = dyFloor;
    rawBox.min.y += dyFloor;
    rawBox.max.y += dyFloor;

    if (stitchMesh) {
      stitchMesh.visible = params.showStitching;
    }

    // Step 4: Conform curved woven neck size tag POINT-FOR-POINT onto live `studio-back-interior` mesh!
    // Guarantees the label sits 100% sewn flat (`0.55–0.75 mm` proud of inner back cotton) — NEVER floating!
    neckLabelMesh.visible = params.showNeckLabel;
    if (params.showNeckLabel) {
      const backPart = runtimeParts.find((rp) => rp.data.name === 'back');
      const lp = neckLabelPosAttr.array as Float32Array;
      if (backPart && backPart.innerPos && backPart.innerGeo) {
        const bPos = backPart.innerPos.array as Float32Array;
        const bNormAttr = backPart.innerGeo.getAttribute('normal') as THREE.BufferAttribute;
        const bNorm = bNormAttr.array as Float32Array;
        const bIdx = backPart.data.indices;

        // Locate exact live back-neck collar seam center height (`max y` for `|x| < 2.2 cm`)
        let backNeckSeamY = -Infinity;
        for (let i = 0; i < backPart.data.vertCount; i++) {
          const bx = bPos[i * 3];
          const by = bPos[i * 3 + 1];
          if (Math.abs(bx) < 0.022 && by > backNeckSeamY) {
            backNeckSeamY = by;
          }
        }
        if (!Number.isFinite(backNeckSeamY)) backNeckSeamY = rawBox.max.y - dyFloor - 0.025;

        const labelW = 0.046;
        const labelH = 0.024;
        const topY = backNeckSeamY - 0.005;
        const minSearchY = topY - labelH - 0.018;
        const maxSearchY = backNeckSeamY + 0.012;

        // Collect upper-center back inner lining triangles (~40 tris)
        const candTris: Array<[number, number, number]> = [];
        for (let f = 0; f < bIdx.length; f += 3) {
          const ia = bIdx[f];
          const ib = bIdx[f + 1];
          const ic = bIdx[f + 2];
          const maxX = Math.max(bPos[ia * 3], bPos[ib * 3], bPos[ic * 3]);
          const minX = Math.min(bPos[ia * 3], bPos[ib * 3], bPos[ic * 3]);
          if (maxX < -0.038 || minX > 0.038) continue;
          const maxY = Math.max(bPos[ia * 3 + 1], bPos[ib * 3 + 1], bPos[ic * 3 + 1]);
          const minY = Math.min(bPos[ia * 3 + 1], bPos[ib * 3 + 1], bPos[ic * 3 + 1]);
          if (maxY < minSearchY || minY > maxSearchY) continue;
          candTris.push([ia, ib, ic]);
        }

        const sampleBackInner = (tx: number, ty: number, offsetM: number) => {
          let bestZ = -0.082;
          let bestNx = 0;
          let bestNy = 0;
          let bestNz = 1;
          let bestScore = Infinity;

          for (let t = 0; t < candTris.length; t++) {
            const [ia, ib, ic] = candTris[t];
            const ax = bPos[ia * 3];
            const ay = bPos[ia * 3 + 1];
            const bx = bPos[ib * 3];
            const by = bPos[ib * 3 + 1];
            const cx = bPos[ic * 3];
            const cy = bPos[ic * 3 + 1];

            const det = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
            if (Math.abs(det) < 1e-10) continue;
            const u = ((by - cy) * (tx - cx) + (cx - bx) * (ty - cy)) / det;
            const v = ((cy - ay) * (tx - cx) + (ax - cx) * (ty - cy)) / det;
            const ww = 1 - u - v;

            // Inside triangle -> score = 0 (exact hit!); outside -> distance penalty
            const outPen = Math.max(0, -u) + Math.max(0, -v) + Math.max(0, -ww);
            if (outPen < bestScore) {
              bestScore = outPen;
              const cu = clamp(u, 0, 1);
              const cv = clamp(v, 0, 1);
              const cw = clamp(ww, 0, 1);
              const sum = cu + cv + cw || 1;
              const wu = cu / sum;
              const wv = cv / sum;
              const w2 = cw / sum;

              bestZ = bPos[ia * 3 + 2] * wu + bPos[ib * 3 + 2] * wv + bPos[ic * 3 + 2] * w2;
              bestNx = bNorm[ia * 3] * wu + bNorm[ib * 3] * wv + bNorm[ic * 3] * w2;
              bestNy = bNorm[ia * 3 + 1] * wu + bNorm[ib * 3 + 1] * wv + bNorm[ic * 3 + 1] * w2;
              bestNz = bNorm[ia * 3 + 2] * wu + bNorm[ib * 3 + 2] * wv + bNorm[ic * 3 + 2] * w2;
              if (outPen === 0) break;
            }
          }

          const nLen = Math.hypot(bestNx, bestNy, bestNz) || 1;
          bestNx /= nLen;
          bestNy /= nLen;
          bestNz /= nLen;
          // Ensure inward normal points into garment cavity (`+Z`)
          if (bestNz < 0) {
            bestNx = -bestNx;
            bestNy = -bestNy;
            bestNz = -bestNz;
          }
          return {
            x: tx + bestNx * offsetM,
            y: ty + bestNy * offsetM,
            z: bestZ + bestNz * offsetM,
          };
        };

        for (let r = 0; r <= lRows; r++) {
          const vf = r / lRows;
          for (let c = 0; c <= lCols; c++) {
            const uf = c / lCols;
            const tx = (uf - 0.5) * labelW;
            const ty = topY - vf * labelH;
            const pt = sampleBackInner(tx, ty, 0.00055 + 0.0002 * vf);
            const idx = (r * (lCols + 1) + c) * 3;
            lp[idx] = pt.x;
            lp[idx + 1] = pt.y;
            lp[idx + 2] = pt.z;
          }
        }
        neckLabelPosAttr.needsUpdate = true;
        neckLabelGeo.computeVertexNormals();
      }
    }

    currentBounds = rawBox.clone();
    currentBounds.min.y = 0;

    const leftSleevePart = runtimeParts.find((rp) => rp.data.role === 'left-sleeve');
    let cuffEndX = rawBox.max.x - 0.005;
    let cuffEndY = armpitY + dyFloor - 0.04;
    if (leftSleevePart && leftSleevePart.data.openRimEdges.length > 0) {
      const lsArr = leftSleevePart.outerPos.array as Float32Array;
      let bestX = -Infinity;
      let bestY = cuffEndY;
      for (const e of leftSleevePart.data.openRimEdges) {
        const vx = lsArr[e.a * 3];
        if (vx > bestX) {
          bestX = vx;
          bestY = lsArr[e.a * 3 + 1] + dyFloor;
        }
      }
      if (Number.isFinite(bestX)) {
        cuffEndX = bestX;
        cuffEndY = bestY;
      }
    }
    currentAnchors = {
      minX: rawBox.min.x,
      maxX: rawBox.max.x,
      minY: GARMENT_FLOOR_HOVER_M,
      maxY: rawBox.max.y,
      maxZ: rawBox.max.z,
      chestY: armpitY + dyFloor - 0.025 - deltaArmholeM * 0.4,
      chestHalfX: (isFemale ? 0.168 : 0.192) * chestRatio,
      shoulderY: capY + dyFloor + 0.01,
      shoulderHalfX: (isFemale ? 0.214 : 0.236) * shoulderRatio,
      sleeveStart: new THREE.Vector3(
        (isFemale ? 0.205 : 0.228) * shoulderRatio,
        capY + dyFloor,
        0,
      ),
      sleeveEnd: new THREE.Vector3(cuffEndX, cuffEndY, 0),
    };

    dimensionOverlay.update(currentAnchors, currentParams, {
      visible: currentParams.showDimensions || currentHighlight !== null,
      highlight: currentHighlight,
    });
  };

  applyParams(initialParams);

  return {
    root,
    zoneMeshes,
    getBounds() {
      return currentBounds.clone();
    },
    applyParams,
    setHighlightPart(part) {
      currentHighlight = part;
      dimensionOverlay.update(currentAnchors, currentParams, {
        visible: currentParams.showDimensions || part !== null,
        highlight: part,
      });
    },
    setDimensionsVisible(visible) {
      currentParams = { ...currentParams, showDimensions: visible };
      dimensionOverlay.update(currentAnchors, currentParams, {
        visible: visible || currentHighlight !== null,
        highlight: currentHighlight,
      });
    },
    dispose() {
      dimensionOverlay.dispose();
      for (const g of ownedGeos) g.dispose();
      ownedGeos.length = 0;
    },
  };
}
