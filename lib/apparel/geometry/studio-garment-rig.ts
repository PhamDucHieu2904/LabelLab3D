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
  type GarmentDimensionOverlay3D,
  type TShirt3DDimensionAnchors,
} from './tshirt-mesh-builder';

export interface OpenRimEdge {
  readonly a: number;
  readonly b: number;
  readonly c: number;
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

    // For sleeves: compute C∞ harmonic `sleeveAlongT` (0 strictly on armhole -> 1 strictly on open cuff rim)
    // AND harmonic 3D `sleeveRestOffset` (0 at armhole -> exact rest span vector along sleeve drape for 0-flip shortening!).
    // Underarm self-seam twins are averaged each pass so front & back inseam move identically!
    let sleeveAlongT: Float32Array | null = null;
    let sleeveRestOffset: Float32Array | null = null;
    if ((rp.role === 'left-sleeve' || rp.role === 'right-sleeve') && openRimEdges.length > 0) {
      sleeveAlongT = new Float32Array(vertCount);
      sleeveRestOffset = new Float32Array(vertCount * 3);
      const cuffVerts = new Set<number>();
      for (const e of openRimEdges) {
        cuffVerts.add(e.a);
        cuffVerts.add(e.b);
      }

      // Match underarm self-seam twin pairs (`|u_a - u_b| > 0.22`) purely for synchronizing harmonic `sleeveAlongT`
      const selfSeamArr = Array.from(selfSeamVerts);
      const selfTwin = new Int32Array(vertCount).fill(-1);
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
      femaleSmoothNormals: computeArrayNormals(rp.femaleSmooth, rp.indices),
      maleSmoothNormals: computeArrayNormals(rp.maleSmooth, rp.indices),
      uvs: rp.uvs,
      indices: rp.indices,
      openRimEdges,
      collarFreeEdgeWeight,
      collarNeighbors,
      collarIsSeamVert,
      sleeveAlongT,
      sleeveRestOffset,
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
    readonly outerGeo: THREE.BufferGeometry;
    readonly outerPos: THREE.BufferAttribute;
    readonly outerColor: THREE.BufferAttribute;
    readonly innerGeo: THREE.BufferGeometry | null;
    readonly innerPos: THREE.BufferAttribute | null;
    readonly rimGeo: THREE.BufferGeometry | null;
    readonly rimPos: THREE.BufferAttribute | null;
    readonly rimNorm: THREE.BufferAttribute | null;
  }

  const runtimeParts: RuntimePart[] = [];
  let stitchMesh: THREE.Mesh | null = null;

  for (const part of asset.parts) {
    const outerPositions = new Float32Array(part.vertCount * 3);
    const outerColors = new Float32Array(part.vertCount * 3).fill(1);

    const outerGeo = new THREE.BufferGeometry();
    const outerPosAttr = new THREE.BufferAttribute(outerPositions, 3);
    const outerColorAttr = new THREE.BufferAttribute(outerColors, 3);
    outerGeo.setAttribute('position', outerPosAttr);
    outerGeo.setAttribute('uv', new THREE.BufferAttribute(part.uvs, 2));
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
    if (part.role !== 'stitch' && part.openRimEdges.length > 0) {
      const edgeCount = part.openRimEdges.length;
      const rimVertCount = edgeCount * 8; // 4 bevel rings × 2 endpoints per open rim edge
      const rimPositions = new Float32Array(rimVertCount * 3);
      const rimNormals = new Float32Array(rimVertCount * 3);
      const rimUvs = new Float32Array(rimVertCount * 2);
      const rimColors = new Float32Array(rimVertCount * 3);
      const rimIndices = new Uint32Array(edgeCount * 18); // 3 quad strips × 2 tris × 3 indices
      const ringShades = [1.0, 0.99, 0.95, 0.9];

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
          const vStep = s * 0.012;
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
      rimGeo.setAttribute('position', rimPosAttr);
      rimGeo.setAttribute('normal', rimNormAttr);
      rimGeo.setAttribute('uv', new THREE.BufferAttribute(rimUvs, 2));
      rimGeo.setAttribute('color', new THREE.BufferAttribute(rimColors, 3));
      rimGeo.setIndex(new THREE.BufferAttribute(rimIndices, 1));
      ownedGeos.push(rimGeo);

      const rimMat = part.role === 'collar' ? materials.collar : materials.trimOuter;
      rimMesh = new THREE.Mesh(rimGeo, rimMat);
      rimMesh.name = `studio-${part.name}-rim`;
      rimMesh.castShadow = true;
      rimMesh.receiveShadow = true;
      root.add(rimMesh);
    }

    runtimeParts.push({
      data: part,
      outerMesh,
      innerMesh,
      rimMesh,
      outerGeo,
      outerPos: outerPosAttr,
      outerColor: outerColorAttr,
      innerGeo,
      innerPos: innerPosAttr,
      rimGeo,
      rimPos: rimPosAttr,
      rimNorm: rimNormAttr,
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

    // Step 1: Morph & apply shared spatial FFD warp to all outer vertices
    for (const rp of runtimeParts) {
      const { data, outerPos, outerColor } = rp;
      const smoothArr = isFemale ? data.femaleSmooth : data.maleSmooth;
      const wrinkledArr = isFemale ? data.femaleWrinkled : data.maleWrinkled;
      const smoothNorms = isFemale ? data.femaleSmoothNormals : data.maleSmoothNormals;
      const pArr = outerPos.array as Float32Array;
      const cArr = outerColor.array as Float32Array;

      for (let i = 0; i < data.vertCount; i++) {
        const i3 = i * 3;
        const sx = smoothArr[i3];
        const sy = smoothArr[i3 + 1];
        const sz = smoothArr[i3 + 2];
        const dx = wrinkledArr[i3] - sx;
        const dy = wrinkledArr[i3 + 1] - sy;
        const dz = wrinkledArr[i3 + 2] - sz;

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
      if (
        (data.role === 'left-sleeve' || data.role === 'right-sleeve') &&
        data.sleeveAlongT &&
        (Math.abs(deltaSleeveLenM) > 1e-5 || Math.abs(sleeveOpenRatio - 1) > 1e-4)
      ) {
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
          binX[b] += pArr[i * 3];
          binY[b] += pArr[i * 3 + 1];
          binZ[b] += pArr[i * 3 + 2];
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
          let px = pArr[i3];
          let py = pArr[i3 + 1];
          let pz = pArr[i3 + 2];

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

          // Strict ONE-WAY sleeve telescoping outward-downward along C∞ harmonic sleeve coordinates:
          // - Lengthening (`>= 0`): exact parallel rigid cuff translation (`deltaSleeveLenM * t`)
          // - Shortening (`< 0`): smooth proportional contraction along harmonic 3D `sleeveRestOffset`
          //   (preserving sleeve tube Z-depth and preventing shoulder-cap upward horns or flips!)
          if (deltaSleeveLenM >= 0) {
            const alongDisp = deltaSleeveLenM * t;
            pArr[i3] = px + axX * alongDisp;
            pArr[i3 + 1] = py + axY * alongDisp;
            pArr[i3 + 2] = pz;
          } else {
            const shrink = clamp(-deltaSleeveLenM / 0.17, 0, 0.65);
            const ro = data.sleeveRestOffset;
            if (ro) {
              pArr[i3] = px - shrink * ro[i3];
              pArr[i3 + 1] = py - shrink * ro[i3 + 1];
              pArr[i3 + 2] = pz;
            } else {
              pArr[i3] = px + axX * deltaSleeveLenM * t;
              pArr[i3 + 1] = py + axY * deltaSleeveLenM * t;
              pArr[i3 + 2] = pz;
            }
          }
        }
      }

      outerPos.needsUpdate = true;
      outerColor.needsUpdate = true;
    }

    // Step 1B: Watertight runtime seam position welding (`seamTwinGroups` + exact parametric `collarSeamBindings`)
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
    };
    weldOuterNormals();

    // Step 3: Real GSM-driven solid cloth wall thickness + plush double-folded ribbed collar + 4-ring rounded rims!
    const gsmT = clamp((params.fabricGsm - 140) / 160, 0, 1);
    const bodyWallT = 0.0022 + gsmT * 0.0011; // 2.2 mm (light) -> 2.6 mm (200 GSM) -> 3.3 mm (heavyweight)
    const collarWallT = bodyWallT * 1.45; // 3.2 mm -> 3.8 mm -> 4.8 mm plush double-folded 1×1 rib collar!
    const collarOuterSwell = 0.00085; // Subtle proud rib-knit step above shoulder/chest seam (0 mm at seam!)

    for (const rp of runtimeParts) {
      const { data, outerPos, outerGeo, innerGeo, innerPos, rimGeo, rimPos, rimNorm } = rp;
      const pArr = outerPos.array as Float32Array;
      const outerNorm = outerGeo.getAttribute('normal') as THREE.BufferAttribute;
      const nArr = outerNorm.array as Float32Array;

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
        for (let i = 0; i < data.vertCount; i++) {
          const i3 = i * 3;
          const wallT = wCollar ? lerp(bodyWallT, collarWallT, wCollar[i]) : bodyWallT;
          inArr[i3] = pArr[i3] - nArr[i3] * wallT;
          inArr[i3 + 1] = pArr[i3 + 1] - nArr[i3 + 1] * wallT;
          inArr[i3 + 2] = pArr[i3 + 2] - nArr[i3 + 2] * wallT;
        }
        innerPos.needsUpdate = true;
        innerGeo.computeVertexNormals();
      }

      // Update 4-ring semicircular solid rounded bevel lip along EVERY open rim edge
      if (rimGeo && rimPos && rimNorm && innerPos && data.openRimEdges.length > 0) {
        const inArr = innerPos.array as Float32Array;
        const rPos = rimPos.array as Float32Array;
        const rNorm = rimNorm.array as Float32Array;
        const ringAngles = [0, Math.PI / 3, (2 * Math.PI) / 3, Math.PI];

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

          const iax = inArr[a3];
          const iay = inArr[a3 + 1];
          const iaz = inArr[a3 + 2];
          const ibx = inArr[b3];
          const iby = inArr[b3 + 1];
          const ibz = inArr[b3 + 2];

          const nax = nArr[a3];
          const nay = nArr[a3 + 1];
          const naz = nArr[a3 + 2];
          const nbx = nArr[b3];
          const nby = nArr[b3 + 1];
          const nbz = nArr[b3 + 2];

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
            const bulgeFrac = 0.48 * sinT;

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
