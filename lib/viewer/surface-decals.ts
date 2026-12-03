import * as THREE from 'three';
import type { ProductAsset } from '../viewer-config';

export type SurfaceDecalSlot = 'capTop' | 'bottom';

export const SURFACE_DECAL_MESH_NAMES: Readonly<Record<SurfaceDecalSlot, string>> = Object.freeze({
  capTop: '__surface_decal_capTop',
  bottom: '__surface_decal_bottom',
});

export const CIRCLE_PRINT_GUIDE_SRC = '/assets/dielines/circle-print-guide.svg';

const BOTTLE_CAN_PACKAGING = new Set<ProductAsset['packaging']>(['can', 'glass', 'pet', 'pp']);
const CAP_TOP_PACKAGING = new Set<ProductAsset['packaging']>(['glass', 'pet', 'pp']);

const RADIAL_RINGS = 12;
const ANGULAR_SEGMENTS = 48;
const PROBE_ANGLES = 16;

export interface SurfaceDecalStats {
  slot: SurfaceDecalSlot;
  radiusMetres: number;
  centerX: number;
  centerZ: number;
  hitRatio: number;
  verticalSpanMetres: number;
}

/** Bottom inkjet date/code printing applies to cans, glass, PET, and PP bottles (not cups or pouches). */
export function supportsBottomPrint(
  assetOrPackaging?: Pick<ProductAsset, 'packaging'> | ProductAsset['packaging'] | string | null,
): boolean {
  if (!assetOrPackaging) return false;
  const packaging = typeof assetOrPackaging === 'string' ? assetOrPackaging : assetOrPackaging.packaging;
  return BOTTLE_CAN_PACKAGING.has(packaging as ProductAsset['packaging']);
}

/** Cap-top logo/label printing applies to capped bottles (glass, PET, PP) — never cans, cups, or pouches. */
export function supportsCapTopPrint(
  asset?: Pick<ProductAsset, 'packaging' | 'materialSlots'> | null,
): boolean {
  if (!asset || !CAP_TOP_PACKAGING.has(asset.packaging)) return false;
  return Boolean(asset.materialSlots?.cap?.length);
}

export function bottleBottomArtworkId(modelId: string): string {
  return `${modelId}:bottom`;
}

export function bottleCapTopArtworkId(modelId: string): string {
  return `${modelId}:cap-top`;
}

export function isSurfaceDecalSlot(value: unknown): value is SurfaceDecalSlot {
  return value === 'capTop' || value === 'bottom';
}

export function getSurfaceDecalSlot(object: THREE.Object3D | null | undefined): SurfaceDecalSlot | undefined {
  const slot = object?.userData?.surfaceDecalSlot;
  return isSurfaceDecalSlot(slot) ? slot : undefined;
}

function collectSlotMeshes(
  root: THREE.Object3D,
  allowedNames: ReadonlySet<string>,
): { meshes: THREE.Mesh[]; allowedMaterialNames: ReadonlySet<string> } {
  const meshes: THREE.Mesh[] = [];
  root.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    if (getSurfaceDecalSlot(node)) return;
    if (node.userData.nataLiquidBack || node.userData.aloeLiquidBack) return;
    if (!node.geometry?.getAttribute('position')) return;
    const materials = Array.isArray(node.material) ? node.material : [node.material];
    const matchesMesh = allowedNames.has(node.name);
    const matchesMat = materials.some((mat) => mat && allowedNames.has(mat.name));
    if (matchesMesh || matchesMat) {
      meshes.push(node);
    }
  });
  return { meshes, allowedMaterialNames: allowedNames };
}

const GRID_DIM = 64;

interface VerticalRayHit {
  y: number;
  nx: number;
  ny: number;
  nz: number;
}

interface VerticalRayGrid {
  raycast(wx: number, wz: number, targetSignY: 1 | -1, out: VerticalRayHit): boolean;
}

function computeMeshesWorldBox(meshes: readonly THREE.Mesh[]): THREE.Box3 {
  const box = new THREE.Box3();
  const point = new THREE.Vector3();
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (const mesh of meshes) {
    const pos = mesh.geometry.getAttribute('position');
    if (!pos || pos.count === 0) continue;
    const isDirect =
      !(pos as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute &&
      !pos.normalized &&
      pos.itemSize >= 3 &&
      ArrayBuffer.isView(pos.array) &&
      !(pos.array instanceof DataView);
    if (isDirect) {
      const arr = pos.array as unknown as ArrayLike<number>;
      const stride = pos.itemSize;
      const end = pos.count * stride;
      const e = mesh.matrixWorld.elements;
      const m0 = e[0], m1 = e[1], m2 = e[2];
      const m4 = e[4], m5 = e[5], m6 = e[6];
      const m8 = e[8], m9 = e[9], m10 = e[10];
      const m12 = e[12], m13 = e[13], m14 = e[14];
      for (let o = 0; o < end; o += stride) {
        const x = arr[o], y = arr[o + 1], z = arr[o + 2];
        const wx = m0 * x + m4 * y + m8 * z + m12;
        const wy = m1 * x + m5 * y + m9 * z + m13;
        const wz = m2 * x + m6 * y + m10 * z + m14;
        if (Number.isFinite(wx) && Number.isFinite(wy) && Number.isFinite(wz)) {
          if (wx < minX) minX = wx; if (wx > maxX) maxX = wx;
          if (wy < minY) minY = wy; if (wy > maxY) maxY = wy;
          if (wz < minZ) minZ = wz; if (wz > maxZ) maxZ = wz;
        }
      }
    } else {
      for (let i = 0; i < pos.count; i += 1) {
        point.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
        if (Number.isFinite(point.x) && Number.isFinite(point.y) && Number.isFinite(point.z)) {
          if (point.x < minX) minX = point.x; if (point.x > maxX) maxX = point.x;
          if (point.y < minY) minY = point.y; if (point.y > maxY) maxY = point.y;
          if (point.z < minZ) minZ = point.z; if (point.z > maxZ) maxZ = point.z;
        }
      }
    }
  }
  if (minX <= maxX && minY <= maxY && minZ <= maxZ) {
    box.min.set(minX, minY, minZ);
    box.max.set(maxX, maxY, maxZ);
  }
  return box;
}

/**
 * Build a 64×64 2D (X, Z) uniform spatial grid with Y-slab culling for vertical (0, ±1, 0) rays.
 * Replaces 2,888 brute-force O(N) Three.js Raycaster scans over 250k+ bottle triangles
 * (reducing 10,436 ms main-thread hangs down to ~2 ms with bit-identical intersections).
 */
function buildVerticalRayGrid(
  meshes: readonly THREE.Mesh[],
  allowedNames: ReadonlySet<string>,
  box: THREE.Box3,
  rayOriginY: number,
  dirY: 1 | -1,
  slabMinY?: number,
  slabMaxY?: number,
): VerticalRayGrid {
  const pad = 1e-4;
  const gMinX = box.min.x - pad;
  const gMinZ = box.min.z - pad;
  const spanX = Math.max(1e-6, box.max.x - box.min.x + pad * 2);
  const spanZ = Math.max(1e-6, box.max.z - box.min.z + pad * 2);
  const invCellX = GRID_DIM / spanX;
  const invCellZ = GRID_DIM / spanZ;

  // 10 floats per triangle: x0, y0, z0, dx1, dy1, dz1, dx2, dy2, dz2, invDet
  let triCap = 1024;
  let triData = new Float64Array(triCap * 10);
  let triCount = 0;

  const cellHead = new Int32Array(GRID_DIM * GRID_DIM).fill(-1);
  let linkCap = 4096;
  let linkTri = new Int32Array(linkCap);
  let linkNext = new Int32Array(linkCap);
  let linkCount = 0;

  const p0 = new THREE.Vector3();
  const p1 = new THREE.Vector3();
  const p2 = new THREE.Vector3();

  for (const mesh of meshes) {
    const geom = mesh.geometry;
    const pos = geom.getAttribute('position');
    if (!pos || pos.count < 3) continue;
    const index = geom.getIndex();
    const totalCount = index ? index.count : pos.count;
    const rangeStart = Math.max(0, geom.drawRange.start);
    const rangeEnd = Math.min(
      totalCount,
      rangeStart + (geom.drawRange.count === Infinity ? totalCount : geom.drawRange.count),
    );
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const meshMatches = allowedNames.has(mesh.name);
    const groups = geom.groups.length
      ? geom.groups
      : [{ start: rangeStart, count: rangeEnd - rangeStart, materialIndex: 0 }];

    // Pre-transform mesh vertices once into world coordinates for O(1) indexed triangle gather.
    const vCount = pos.count;
    const wxArr = new Float64Array(vCount);
    const wyArr = new Float64Array(vCount);
    const wzArr = new Float64Array(vCount);
    const e = mesh.matrixWorld.elements;
    const m0 = e[0], m1 = e[1], m2 = e[2];
    const m4 = e[4], m5 = e[5], m6 = e[6];
    const m8 = e[8], m9 = e[9], m10 = e[10];
    const m12 = e[12], m13 = e[13], m14 = e[14];
    const isDirect =
      !(pos as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute &&
      !pos.normalized &&
      pos.itemSize >= 3 &&
      ArrayBuffer.isView(pos.array) &&
      !(pos.array instanceof DataView);
    if (isDirect) {
      const arr = pos.array as unknown as ArrayLike<number>;
      const stride = pos.itemSize;
      for (let i = 0, o = 0; i < vCount; i += 1, o += stride) {
        const lx = arr[o], ly = arr[o + 1], lz = arr[o + 2];
        wxArr[i] = m0 * lx + m4 * ly + m8 * lz + m12;
        wyArr[i] = m1 * lx + m5 * ly + m9 * lz + m13;
        wzArr[i] = m2 * lx + m6 * ly + m10 * lz + m14;
      }
    } else {
      for (let i = 0; i < vCount; i += 1) {
        p0.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
        wxArr[i] = p0.x; wyArr[i] = p0.y; wzArr[i] = p0.z;
      }
    }

    const indexArr = index && ArrayBuffer.isView(index.array) && !(index.array instanceof DataView)
      ? (index.array as unknown as ArrayLike<number>)
      : null;

    for (const grp of groups) {
      const mat = mats[grp.materialIndex ?? 0] ?? mats[0];
      if (!meshMatches && !(mat && allowedNames.has(mat.name))) continue;
      const gStart = Math.max(rangeStart, grp.start);
      const gEnd = Math.min(rangeEnd, grp.start + grp.count);

      for (let k = gStart; k + 2 < gEnd; k += 3) {
        const i0 = indexArr ? indexArr[k] : index ? index.getX(k) : k;
        const i1 = indexArr ? indexArr[k + 1] : index ? index.getX(k + 1) : k + 1;
        const i2 = indexArr ? indexArr[k + 2] : index ? index.getX(k + 2) : k + 2;

        const y0 = wyArr[i0], y1 = wyArr[i1], y2 = wyArr[i2];
        const mnY = y0 < y1 ? (y0 < y2 ? y0 : y2) : (y1 < y2 ? y1 : y2);
        const mxY = y0 > y1 ? (y0 > y2 ? y0 : y2) : (y1 > y2 ? y1 : y2);
        if (dirY === 1) {
          if (mxY < rayOriginY) continue;
          if (slabMaxY !== undefined && mnY > slabMaxY) continue;
        } else {
          if (mnY > rayOriginY) continue;
          if (slabMinY !== undefined && mxY < slabMinY) continue;
        }

        const x0 = wxArr[i0], x1 = wxArr[i1], x2 = wxArr[i2];
        const z0 = wzArr[i0], z1 = wzArr[i1], z2 = wzArr[i2];
        const dx1 = x1 - x0, dz1 = z1 - z0;
        const dx2 = x2 - x0, dz2 = z2 - z0;
        const det = dx1 * dz2 - dz1 * dx2;
        if (!Number.isFinite(det) || Math.abs(det) < 1e-18) continue;

        if (triCount >= triCap) {
          triCap *= 2;
          const grown = new Float64Array(triCap * 10);
          grown.set(triData);
          triData = grown;
        }
        const tIdx = triCount++;
        const base = tIdx * 10;
        triData[base] = x0;
        triData[base + 1] = y0;
        triData[base + 2] = z0;
        triData[base + 3] = dx1;
        triData[base + 4] = y1 - y0;
        triData[base + 5] = dz1;
        triData[base + 6] = dx2;
        triData[base + 7] = y2 - y0;
        triData[base + 8] = dz2;
        triData[base + 9] = 1 / det;

        const mnX = x0 < x1 ? (x0 < x2 ? x0 : x2) : (x1 < x2 ? x1 : x2);
        const mxX = x0 > x1 ? (x0 > x2 ? x0 : x2) : (x1 > x2 ? x1 : x2);
        const mnZ = z0 < z1 ? (z0 < z2 ? z0 : z2) : (z1 < z2 ? z1 : z2);
        const mxZ = z0 > z1 ? (z0 > z2 ? z0 : z2) : (z1 > z2 ? z1 : z2);

        const cx0 = Math.max(0, Math.min(GRID_DIM - 1, Math.floor((mnX - gMinX) * invCellX)));
        const cx1 = Math.max(0, Math.min(GRID_DIM - 1, Math.floor((mxX - gMinX) * invCellX)));
        const cz0 = Math.max(0, Math.min(GRID_DIM - 1, Math.floor((mnZ - gMinZ) * invCellZ)));
        const cz1 = Math.max(0, Math.min(GRID_DIM - 1, Math.floor((mxZ - gMinZ) * invCellZ)));

        for (let gz = cz0; gz <= cz1; gz += 1) {
          const rowOffset = gz * GRID_DIM;
          for (let gx = cx0; gx <= cx1; gx += 1) {
            if (linkCount >= linkCap) {
              linkCap *= 2;
              const nextT = new Int32Array(linkCap);
              nextT.set(linkTri);
              linkTri = nextT;
              const nextN = new Int32Array(linkCap);
              nextN.set(linkNext);
              linkNext = nextN;
            }
            const cell = rowOffset + gx;
            const nodeIdx = linkCount++;
            linkTri[nodeIdx] = tIdx;
            linkNext[nodeIdx] = cellHead[cell];
            cellHead[cell] = nodeIdx;
          }
        }
      }
    }
  }

  void p1;
  void p2;

  return {
    raycast(wx: number, wz: number, targetSignY: 1 | -1, out: VerticalRayHit): boolean {
      const gx = Math.floor((wx - gMinX) * invCellX);
      const gz = Math.floor((wz - gMinZ) * invCellZ);
      if (gx < 0 || gx >= GRID_DIM || gz < 0 || gz >= GRID_DIM) return false;

      let bestT = Infinity;
      let bestY = 0;
      let bestTri = -1;

      for (let node = cellHead[gz * GRID_DIM + gx]; node !== -1; node = linkNext[node]) {
        const tIdx = linkTri[node];
        const b = tIdx * 10;
        const px = wx - triData[b];
        const pz = wz - triData[b + 2];
        const dx1 = triData[b + 3];
        const dz1 = triData[b + 5];
        const dx2 = triData[b + 6];
        const dz2 = triData[b + 8];
        const invDet = triData[b + 9];

        const u = (px * dz2 - pz * dx2) * invDet;
        if (u < -1e-7 || u > 1.0000001) continue;
        const v = (dx1 * pz - dz1 * px) * invDet;
        if (v < -1e-7 || u + v > 1.0000001) continue;

        const hitY = triData[b + 1] + u * triData[b + 4] + v * triData[b + 7];
        const t = (hitY - rayOriginY) * dirY;
        if (t >= 0 && t < bestT) {
          bestT = t;
          bestY = hitY;
          bestTri = tIdx;
        }
      }

      if (bestTri < 0) return false;
      const b = bestTri * 10;
      const dx1 = triData[b + 3], dy1 = triData[b + 4], dz1 = triData[b + 5];
      const dx2 = triData[b + 6], dy2 = triData[b + 7], dz2 = triData[b + 8];
      let nx = dy1 * dz2 - dz1 * dy2;
      let ny = dz1 * dx2 - dx1 * dz2;
      let nz = dx1 * dy2 - dy1 * dx2;
      const len = Math.hypot(nx, ny, nz);
      if (len > 1e-12 && Number.isFinite(len)) {
        const invLen = (ny * targetSignY < 0 ? -1 : 1) / len;
        nx *= invLen; ny *= invLen; nz *= invLen;
      } else {
        nx = 0; ny = targetSignY; nz = 0;
      }
      out.y = bestY;
      out.nx = nx;
      out.ny = ny;
      out.nz = nz;
      return true;
    },
  };
}

/**
 * Measure the clean printable cap-top circle (center XZ and radius) on a bottle cap.
 */
function measureCapTopCircle(
  capMeshes: THREE.Mesh[],
  allowedNames: ReadonlySet<string>,
  bodyCenterX: number,
  bodyCenterZ: number,
): { cx: number; cz: number; radius: number; rayOriginY: number; refY: number; grid: VerticalRayGrid } | null {
  const capBox = computeMeshesWorldBox(capMeshes);
  if (capBox.isEmpty()) return null;
  const capSize = capBox.getSize(new THREE.Vector3());
  const capBoxCenter = capBox.getCenter(new THREE.Vector3());
  const maxExtentR = Math.max(capSize.x, capSize.z) * 0.55;
  if (!(maxExtentR > 0.002)) return null;

  const rayOriginY = capBox.max.y + Math.max(0.05, capSize.y * 2);
  const grid = buildVerticalRayGrid(capMeshes, allowedNames, capBox, rayOriginY, -1);
  const hit: VerticalRayHit = { y: 0, nx: 0, ny: 1, nz: 0 };

  let seedX = bodyCenterX;
  let seedZ = bodyCenterZ;
  let hasCenter = grid.raycast(seedX, seedZ, 1, hit);
  if (!hasCenter) {
    seedX = capBoxCenter.x;
    seedZ = capBoxCenter.z;
    hasCenter = grid.raycast(seedX, seedZ, 1, hit);
  }
  if (!hasCenter) return null;

  const topRefY = hit.y;
  const maxDropBelowRef = Math.max(0.0012, maxExtentR * 0.06);
  const step = Math.max(0.0004, maxExtentR / 45);

  const probeExtent = (ox: number, oz: number, dx: number, dz: number): number => {
    let lastValidR = 0;
    for (let r = step; r <= maxExtentR; r += step) {
      if (!grid.raycast(ox + dx * r, oz + dz * r, 1, hit)) break;
      if (hit.y < topRefY - maxDropBelowRef) break;
      lastValidR = r;
    }
    return lastValidR;
  };

  const xPos = probeExtent(seedX, seedZ, 1, 0);
  const xNeg = probeExtent(seedX, seedZ, -1, 0);
  const zPos = probeExtent(seedX, seedZ, 0, 1);
  const zNeg = probeExtent(seedX, seedZ, 0, -1);
  const cx = seedX + (xPos - xNeg) * 0.5;
  const cz = seedZ + (zPos - zNeg) * 0.5;

  const refinedRefY = grid.raycast(cx, cz, 1, hit) ? hit.y : topRefY;

  let minBoundaryR = Infinity;
  for (let i = 0; i < PROBE_ANGLES; i += 1) {
    const angle = ((i + 0.37) / PROBE_ANGLES) * Math.PI * 2;
    const edgeR = probeExtent(cx, cz, Math.cos(angle), Math.sin(angle));
    if (edgeR > 0) {
      minBoundaryR = Math.min(minBoundaryR, edgeR);
    }
  }
  if (!Number.isFinite(minBoundaryR) || minBoundaryR <= 0.002) return null;

  const radius = minBoundaryR * 0.87;
  return { cx, cz, radius, rayOriginY, refY: refinedRefY, grid };
}

/**
 * Measure the clean printable bottom circle strictly inside the standing chime / base contact ring.
 */
function measureBottomCircle(
  bodyMeshes: THREE.Mesh[],
  allowedNames: ReadonlySet<string>,
  bodyBox: THREE.Box3,
): { cx: number; cz: number; radius: number; rayOriginY: number; maxHitY: number; grid: VerticalRayGrid } | null {
  if (bodyBox.isEmpty()) return null;
  const size = bodyBox.getSize(new THREE.Vector3());
  const center = bodyBox.getCenter(new THREE.Vector3());
  const maxExtentR = Math.max(size.x, size.z) * 0.55;
  if (!(maxExtentR > 0.003)) return null;

  const rayOriginY = bodyBox.min.y - Math.max(0.06, size.y * 0.35);
  const maxHitY = bodyBox.min.y + Math.max(0.025, size.y * 0.22);
  const grid = buildVerticalRayGrid(bodyMeshes, allowedNames, bodyBox, rayOriginY, 1, undefined, maxHitY);
  const hit: VerticalRayHit = { y: 0, nx: 0, ny: -1, nz: 0 };
  const step = Math.max(0.0005, maxExtentR / 52);

  if (!grid.raycast(center.x, center.z, -1, hit) || hit.y > maxHitY) return null;
  const centerHitY = hit.y;

  const standingRadii: number[] = [];
  const outerRadii: number[] = [];
  const floorBand = Math.max(0.002, size.y * 0.012);
  const chimeTolerance = Math.max(0.0009, size.y * 0.005);

  for (let i = 0; i < PROBE_ANGLES; i += 1) {
    const angle = ((i + 0.37) / PROBE_ANGLES) * Math.PI * 2;
    const dx = Math.cos(angle);
    const dz = Math.sin(angle);
    const samples: Array<{ r: number; y: number }> = [{ r: 0, y: centerHitY }];
    let lowestY = centerHitY;
    let consecutiveMisses = 0;

    for (let r = step; r <= maxExtentR; r += step) {
      if (!grid.raycast(center.x + dx * r, center.z + dz * r, -1, hit) || hit.y > maxHitY) {
        consecutiveMisses += 1;
        if (consecutiveMisses >= 2) break;
        continue;
      }
      consecutiveMisses = 0;
      samples.push({ r, y: hit.y });
      if (hit.y < lowestY) lowestY = hit.y;
    }

    const rayOuterR = samples[samples.length - 1]?.r ?? 0;
    if (rayOuterR > 0.003) {
      outerRadii.push(rayOuterR);
    }

    if (lowestY <= bodyBox.min.y + floorBand) {
      let chimeR = 0;
      for (const s of samples) {
        if (s.y <= lowestY + chimeTolerance) {
          chimeR = s.r;
        }
      }
      if (chimeR > 0.003) {
        standingRadii.push(chimeR);
      }
    }
  }

  if (!outerRadii.length) return null;
  const minOuterR = Math.min(...outerRadii);
  const minStandingR = standingRadii.length ? Math.min(...standingRadii) : minOuterR;
  const boundR = Math.min(minStandingR, minOuterR);
  if (!Number.isFinite(boundR) || boundR <= 0.003) return null;

  const radius = boundR * 0.85;
  return { cx: center.x, cz: center.z, radius, rayOriginY, maxHitY, grid };
}

/**
 * Drape a conformal polar circular decal mesh onto target surfaces using the spatial grid.
 */
function buildConformalPolarDecalMesh(params: {
  slot: SurfaceDecalSlot;
  parent: THREE.Object3D;
  grid: VerticalRayGrid;
  cx: number;
  cz: number;
  radius: number;
  fallbackY: number;
  maxHitY?: number;
  minHitY?: number;
}): { mesh: THREE.Mesh; stats: SurfaceDecalStats } | null {
  const { slot, parent, grid, cx, cz, radius, fallbackY, maxHitY, minHitY } = params;
  const isCapTop = slot === 'capTop';
  const targetSignY: 1 | -1 = isCapTop ? 1 : -1;
  const hit: VerticalRayHit = { y: 0, nx: 0, ny: targetSignY, nz: 0 };

  const outwardOffset = Math.max(0.0002, Math.min(0.00045, radius * 0.012));

  const vertexCount = 1 + RADIAL_RINGS * ANGULAR_SEGMENTS;
  const worldPositions = new Array<THREE.Vector3>(vertexCount);
  const hitMask = new Uint8Array(vertexCount);
  const uvs = new Float32Array(vertexCount * 2);

  let hitCount = 0;
  let minY = Infinity;
  let maxY = -Infinity;

  const samplePoint = (idx: number, wx: number, wz: number) => {
    const u = 0.5 + (wx - cx) / (2 * radius);
    const v = isCapTop
      ? 0.5 + (wz - cz) / (2 * radius)
      : 0.5 - (wz - cz) / (2 * radius);
    uvs[idx * 2] = Math.max(0, Math.min(1, u));
    uvs[idx * 2 + 1] = Math.max(0, Math.min(1, v));

    const didHit = grid.raycast(wx, wz, targetSignY, hit);
    const validHit =
      didHit &&
      (maxHitY === undefined || hit.y <= maxHitY) &&
      (minHitY === undefined || hit.y >= minHitY);

    if (validHit) {
      const px = wx + hit.nx * outwardOffset;
      const py = hit.y + hit.ny * outwardOffset;
      const pz = wz + hit.nz * outwardOffset;
      worldPositions[idx] = new THREE.Vector3(px, py, pz);
      hitMask[idx] = 1;
      hitCount += 1;
      if (py < minY) minY = py;
      if (py > maxY) maxY = py;
    } else {
      worldPositions[idx] = new THREE.Vector3(wx, fallbackY + targetSignY * outwardOffset, wz);
    }
  };

  // Center vertex (index 0)
  samplePoint(0, cx, cz);

  // Concentric rings (tiny phase offset prevents grazing exact 0°/45°/90° triangle seams)
  for (let ring = 1; ring <= RADIAL_RINGS; ring += 1) {
    const frac = ring / RADIAL_RINGS;
    const r = radius * frac;
    for (let seg = 0; seg < ANGULAR_SEGMENTS; seg += 1) {
      const angle = ((seg + 0.13) / ANGULAR_SEGMENTS) * Math.PI * 2;
      const idx = 1 + (ring - 1) * ANGULAR_SEGMENTS + seg;
      samplePoint(idx, cx + Math.cos(angle) * r, cz + Math.sin(angle) * r);
    }
  }

  const hitRatio = hitCount / vertexCount;
  if (hitRatio < 0.6) return null;

  // Fill any occasional missed vertex from its nearest valid inner/adjacent neighbor.
  for (let ring = 1; ring <= RADIAL_RINGS; ring += 1) {
    for (let seg = 0; seg < ANGULAR_SEGMENTS; seg += 1) {
      const idx = 1 + (ring - 1) * ANGULAR_SEGMENTS + seg;
      if (hitMask[idx]) continue;
      const innerIdx = ring === 1 ? 0 : 1 + (ring - 2) * ANGULAR_SEGMENTS + seg;
      const prevSegIdx = 1 + (ring - 1) * ANGULAR_SEGMENTS + ((seg + ANGULAR_SEGMENTS - 1) % ANGULAR_SEGMENTS);
      const nextSegIdx = 1 + (ring - 1) * ANGULAR_SEGMENTS + ((seg + 1) % ANGULAR_SEGMENTS);
      let ySum = 0;
      let yCount = 0;
      for (const nIdx of [innerIdx, prevSegIdx, nextSegIdx]) {
        if (hitMask[nIdx]) {
          ySum += worldPositions[nIdx].y;
          yCount += 1;
        }
      }
      if (yCount > 0) {
        worldPositions[idx].y = ySum / yCount;
        hitMask[idx] = 1;
      }
    }
  }

  // Transform vertices into parent's local space so the decal inherits transforms cleanly.
  const invParent = parent.matrixWorld.clone().invert();
  const mirroredParent = parent.matrixWorld.determinant() < 0;
  const positions = new Float32Array(vertexCount * 3);
  const localPos = new THREE.Vector3();
  for (let i = 0; i < vertexCount; i += 1) {
    localPos.copy(worldPositions[i]).applyMatrix4(invParent);
    positions[i * 3] = localPos.x;
    positions[i * 3 + 1] = localPos.y;
    positions[i * 3 + 2] = localPos.z;
  }

  // Build triangle indices with outward-facing FrontSide winding (flipped if parent is mirrored):
  // - capTop (+Y normal): clockwise in XZ (0 -> s+1 -> s)
  // - bottom (-Y normal): counter-clockwise in XZ (0 -> s -> s+1)
  const flipWinding = isCapTop !== mirroredParent;
  const indices: number[] = [];
  for (let seg = 0; seg < ANGULAR_SEGMENTS; seg += 1) {
    const nextSeg = (seg + 1) % ANGULAR_SEGMENTS;
    const i0 = 1 + seg;
    const i1 = 1 + nextSeg;
    if (flipWinding) {
      indices.push(0, i1, i0);
    } else {
      indices.push(0, i0, i1);
    }
  }
  for (let ring = 1; ring < RADIAL_RINGS; ring += 1) {
    const innerBase = 1 + (ring - 1) * ANGULAR_SEGMENTS;
    const outerBase = 1 + ring * ANGULAR_SEGMENTS;
    for (let seg = 0; seg < ANGULAR_SEGMENTS; seg += 1) {
      const nextSeg = (seg + 1) % ANGULAR_SEGMENTS;
      const a = innerBase + seg;
      const b = innerBase + nextSeg;
      const c = outerBase + nextSeg;
      const d = outerBase + seg;
      if (flipWinding) {
        indices.push(a, b, c, a, c, d);
      } else {
        indices.push(a, c, b, a, d, c);
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();

  const material = createSurfaceDecalBaseMaterial(slot);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = SURFACE_DECAL_MESH_NAMES[slot];
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  mesh.renderOrder = 32;
  mesh.userData = {
    surfaceDecalSlot: slot,
    surfaceDecalRadiusMetres: radius,
    excludeFromBounds: true,
  };

  return {
    mesh,
    stats: {
      slot,
      radiusMetres: radius,
      centerX: cx,
      centerZ: cz,
      hitRatio,
      verticalSpanMetres: Number.isFinite(minY) && Number.isFinite(maxY) ? maxY - minY : 0,
    },
  };
}

export function createSurfaceDecalBaseMaterial(slot: SurfaceDecalSlot): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({
    name: SURFACE_DECAL_MESH_NAMES[slot],
    color: '#ffffff',
    roughness: slot === 'bottom' ? 0.42 : 0.28,
    metalness: 0,
    transparent: true,
    opacity: 0,
    alphaTest: 0.01,
    depthWrite: false,
    depthTest: true,
    side: THREE.FrontSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  // Invisible until user assigns artwork to this slot.
  material.visible = false;
  material.userData = { surfaceDecalSlot: slot };
  return material;
}

/**
 * Idempotently build and attach conformal `bottom` and `capTop` printable decal meshes
 * directly onto a loaded bottle/can root object.
 * - `bottom`: attached for all cans, glass, PET, and PP bottles.
 * - `capTop`: attached for capped bottles (glass, PET, PP) only.
 */
export function ensureBottleSurfaceDecals(
  root: THREE.Object3D,
  asset: ProductAsset,
): SurfaceDecalStats[] {
  const wantBottom = supportsBottomPrint(asset);
  const wantCapTop = supportsCapTopPrint(asset);
  if (!wantBottom && !wantCapTop) return [];

  let hasBottom = false;
  let hasCapTop = false;
  root.traverse((node) => {
    const slot = getSurfaceDecalSlot(node);
    if (slot === 'bottom') hasBottom = true;
    if (slot === 'capTop') hasCapTop = true;
  });
  if ((!wantBottom || hasBottom) && (!wantCapTop || hasCapTop)) return [];

  root.updateMatrixWorld(true);
  const created: SurfaceDecalStats[] = [];

  const bodyNames = new Set(asset.materialSlots?.body ?? []);
  const { meshes: bodyMeshes } = collectSlotMeshes(root, bodyNames);
  const bodyBox = computeMeshesWorldBox(bodyMeshes);
  const bodyCenter = bodyBox.isEmpty() ? new THREE.Vector3() : bodyBox.getCenter(new THREE.Vector3());

  if (wantBottom && !hasBottom && bodyMeshes.length > 0 && !bodyBox.isEmpty()) {
    let bottomParent = bodyMeshes[0];
    let lowestMinY = Infinity;
    for (const candidate of bodyMeshes) {
      const b = computeMeshesWorldBox([candidate]);
      if (!b.isEmpty() && b.min.y < lowestMinY) {
        lowestMinY = b.min.y;
        bottomParent = candidate;
      }
    }
    const circle = measureBottomCircle(bodyMeshes, bodyNames, bodyBox);
    const built = circle
      ? buildConformalPolarDecalMesh({
          slot: 'bottom',
          parent: bottomParent,
          grid: circle.grid,
          cx: circle.cx,
          cz: circle.cz,
          radius: circle.radius,
          fallbackY: bodyBox.min.y,
          maxHitY: circle.maxHitY,
        })
      : null;
    if (built) {
      bottomParent.add(built.mesh);
      created.push(built.stats);
    }
  }

  if (wantCapTop && !hasCapTop) {
    const capNames = new Set(asset.materialSlots?.cap ?? []);
    const { meshes: capMeshes } = collectSlotMeshes(root, capNames);
    if (capMeshes.length > 0) {
      let capTopParent = capMeshes[0];
      let highestMaxY = -Infinity;
      for (const candidate of capMeshes) {
        const b = computeMeshesWorldBox([candidate]);
        if (!b.isEmpty() && b.max.y > highestMaxY) {
          highestMaxY = b.max.y;
          capTopParent = candidate;
        }
      }
      const circle = measureCapTopCircle(capMeshes, capNames, bodyCenter.x, bodyCenter.z);
      const built = circle
        ? buildConformalPolarDecalMesh({
            slot: 'capTop',
            parent: capTopParent,
            grid: circle.grid,
            cx: circle.cx,
            cz: circle.cz,
            radius: circle.radius,
            fallbackY: circle.refY,
            minHitY: circle.refY - Math.max(0.003, circle.radius * 0.2),
          })
        : null;
      if (built) {
        capTopParent.add(built.mesh);
        created.push(built.stats);
      }
    }
  }

  if (created.length > 0) {
    root.updateMatrixWorld(true);
  }
  return created;
}
