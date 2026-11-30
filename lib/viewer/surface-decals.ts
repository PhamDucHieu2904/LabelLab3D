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

function hitMatchesSlot(
  hit: THREE.Intersection,
  allowedNames: ReadonlySet<string>,
): boolean {
  const mesh = hit.object as THREE.Mesh;
  if (allowedNames.has(mesh.name)) return true;
  const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  const mat = mats[hit.face?.materialIndex ?? 0] ?? mats[0];
  return Boolean(mat && allowedNames.has(mat.name));
}

function firstSlotHit(
  raycaster: THREE.Raycaster,
  meshes: THREE.Mesh[],
  allowedNames: ReadonlySet<string>,
): THREE.Intersection | null {
  const hits = raycaster.intersectObjects(meshes, false);
  for (const hit of hits) {
    if (hitMatchesSlot(hit, allowedNames)) return hit;
  }
  return null;
}

function withDoubleSidedRaycast<T>(meshes: readonly THREE.Mesh[], fn: () => T): T {
  const saved: Array<{ material: THREE.Material; side: THREE.Side }> = [];
  const seen = new Set<THREE.Material>();
  for (const mesh of meshes) {
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of mats) {
      if (!mat || seen.has(mat)) continue;
      seen.add(mat);
      if (mat.side !== THREE.DoubleSide) {
        saved.push({ material: mat, side: mat.side });
        mat.side = THREE.DoubleSide;
      }
    }
  }
  try {
    return fn();
  } finally {
    for (const entry of saved) {
      entry.material.side = entry.side;
    }
  }
}

function computeMeshesWorldBox(meshes: readonly THREE.Mesh[]): THREE.Box3 {
  const box = new THREE.Box3();
  const point = new THREE.Vector3();
  for (const mesh of meshes) {
    const pos = mesh.geometry.getAttribute('position');
    if (!pos) continue;
    for (let i = 0; i < pos.count; i += 1) {
      point.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
      if (Number.isFinite(point.x) && Number.isFinite(point.y) && Number.isFinite(point.z)) {
        box.expandByPoint(point);
      }
    }
  }
  return box;
}

function worldFaceNormal(hit: THREE.Intersection, targetSignY: 1 | -1, out = new THREE.Vector3()): THREE.Vector3 {
  if (hit.face) {
    out.copy(hit.face.normal).transformDirection(hit.object.matrixWorld).normalize();
    if (out.y * targetSignY < 0) out.negate();
  } else {
    out.set(0, targetSignY, 0);
  }
  if (!Number.isFinite(out.x) || !Number.isFinite(out.y) || !Number.isFinite(out.z) || out.lengthSq() < 1e-6) {
    out.set(0, targetSignY, 0);
  }
  return out;
}

/**
 * Measure the clean printable cap-top circle (center XZ and radius) on a bottle cap.
 * Anchors near the bottle axis first so eccentric pull-cap rings do not shift the disc center,
 * and measures drop relative to the cap-top center hit so recessed-rim caps (e.g. PP bottles)
 * and embossed lug caps (e.g. wide glass latte caps) resolve cleanly.
 */
function measureCapTopCircle(
  capMeshes: THREE.Mesh[],
  allowedNames: ReadonlySet<string>,
  bodyCenterX: number,
  bodyCenterZ: number,
): { cx: number; cz: number; radius: number; rayOriginY: number; refY: number } | null {
  const capBox = computeMeshesWorldBox(capMeshes);
  if (capBox.isEmpty()) return null;
  const capSize = capBox.getSize(new THREE.Vector3());
  const capBoxCenter = capBox.getCenter(new THREE.Vector3());
  const maxExtentR = Math.max(capSize.x, capSize.z) * 0.55;
  if (!(maxExtentR > 0.002)) return null;

  const rayOriginY = capBox.max.y + Math.max(0.05, capSize.y * 2);
  const down = new THREE.Vector3(0, -1, 0);
  const origin = new THREE.Vector3();
  const raycaster = new THREE.Raycaster();

  // Prefer bottle axis XZ when it lands on the cap top (keeps pull-caps centered on the disc).
  let seedX = bodyCenterX;
  let seedZ = bodyCenterZ;
  origin.set(seedX, rayOriginY, seedZ);
  raycaster.set(origin, down);
  let centerHit = firstSlotHit(raycaster, capMeshes, allowedNames);
  if (!centerHit) {
    seedX = capBoxCenter.x;
    seedZ = capBoxCenter.z;
    origin.set(seedX, rayOriginY, seedZ);
    raycaster.set(origin, down);
    centerHit = firstSlotHit(raycaster, capMeshes, allowedNames);
  }
  if (!centerHit) return null;

  const topRefY = centerHit.point.y;
  const maxDropBelowRef = Math.max(0.0012, maxExtentR * 0.06);
  const step = Math.max(0.0004, maxExtentR / 45);

  const probeExtent = (ox: number, oz: number, dx: number, dz: number): number => {
    let lastValidR = 0;
    for (let r = step; r <= maxExtentR; r += step) {
      origin.set(ox + dx * r, rayOriginY, oz + dz * r);
      raycaster.set(origin, down);
      const hit = firstSlotHit(raycaster, capMeshes, allowedNames);
      if (!hit) break;
      // Stop once we plunge down the cap side skirt below the top plateau.
      if (hit.point.y < topRefY - maxDropBelowRef) break;
      lastValidR = r;
    }
    return lastValidR;
  };

  // Refine center along X and Z to eliminate any minor mesh offset.
  const xPos = probeExtent(seedX, seedZ, 1, 0);
  const xNeg = probeExtent(seedX, seedZ, -1, 0);
  const zPos = probeExtent(seedX, seedZ, 0, 1);
  const zNeg = probeExtent(seedX, seedZ, 0, -1);
  const cx = seedX + (xPos - xNeg) * 0.5;
  const cz = seedZ + (zPos - zNeg) * 0.5;

  // Re-probe 16 angles around the refined center to find the inscribed flat top radius.
  origin.set(cx, rayOriginY, cz);
  raycaster.set(origin, down);
  const refinedCenterHit = firstSlotHit(raycaster, capMeshes, allowedNames) ?? centerHit;
  const refinedRefY = refinedCenterHit.point.y;

  let minBoundaryR = Infinity;
  for (let i = 0; i < PROBE_ANGLES; i += 1) {
    // Small phase offset avoids grazing exact 0°/45°/90° radial mesh seams.
    const angle = ((i + 0.37) / PROBE_ANGLES) * Math.PI * 2;
    const dx = Math.cos(angle);
    const dz = Math.sin(angle);
    const edgeR = probeExtent(cx, cz, dx, dz);
    if (edgeR > 0) {
      minBoundaryR = Math.min(minBoundaryR, edgeR);
    }
  }
  if (!Number.isFinite(minBoundaryR) || minBoundaryR <= 0.002) return null;

  // Inset slightly inside the outer bevel/chamfer so round logos never wrap over the edge.
  const radius = minBoundaryR * 0.87;
  return { cx, cz, radius, rayOriginY, refY: refinedRefY };
}

/**
 * Measure the clean printable bottom circle strictly inside the standing chime / base contact ring.
 * Works uniformly across concave aluminum can domes, glass punts, PET bases, and PP bases.
 */
function measureBottomCircle(
  bodyMeshes: THREE.Mesh[],
  allowedNames: ReadonlySet<string>,
  bodyBox: THREE.Box3,
): { cx: number; cz: number; radius: number; rayOriginY: number; maxHitY: number } | null {
  if (bodyBox.isEmpty()) return null;
  const size = bodyBox.getSize(new THREE.Vector3());
  const center = bodyBox.getCenter(new THREE.Vector3());
  const maxExtentR = Math.max(size.x, size.z) * 0.55;
  if (!(maxExtentR > 0.003)) return null;

  const rayOriginY = bodyBox.min.y - Math.max(0.06, size.y * 0.35);
  // Allow concave can/PET domes up to 22% of total height (covers even 18mm deep 1.5L PET punts).
  const maxHitY = bodyBox.min.y + Math.max(0.025, size.y * 0.22);
  const up = new THREE.Vector3(0, 1, 0);
  const origin = new THREE.Vector3();
  const raycaster = new THREE.Raycaster();
  const step = Math.max(0.0005, maxExtentR / 52);

  origin.set(center.x, rayOriginY, center.z);
  raycaster.set(origin, up);
  const centerHit = firstSlotHit(raycaster, bodyMeshes, allowedNames);
  if (!centerHit || centerHit.point.y > maxHitY) return null;

  const standingRadii: number[] = [];
  const outerRadii: number[] = [];
  const floorBand = Math.max(0.002, size.y * 0.012);
  const chimeTolerance = Math.max(0.0009, size.y * 0.005);

  for (let i = 0; i < PROBE_ANGLES; i += 1) {
    // Small angular phase offset avoids grazing exact radial mesh edges (e.g. 45° seams on cans).
    const angle = ((i + 0.37) / PROBE_ANGLES) * Math.PI * 2;
    const dx = Math.cos(angle);
    const dz = Math.sin(angle);
    const samples: Array<{ r: number; y: number }> = [{ r: 0, y: centerHit.point.y }];
    let lowestY = centerHit.point.y;
    let consecutiveMisses = 0;

    for (let r = step; r <= maxExtentR; r += step) {
      origin.set(center.x + dx * r, rayOriginY, center.z + dz * r);
      raycaster.set(origin, up);
      const hit = firstSlotHit(raycaster, bodyMeshes, allowedNames);
      if (!hit || hit.point.y > maxHitY) {
        consecutiveMisses += 1;
        if (consecutiveMisses >= 2) break;
        continue;
      }
      consecutiveMisses = 0;
      samples.push({ r, y: hit.point.y });
      if (hit.point.y < lowestY) lowestY = hit.point.y;
    }

    const rayOuterR = samples[samples.length - 1]?.r ?? 0;
    if (rayOuterR > 0.003) {
      outerRadii.push(rayOuterR);
    }

    // Only rays that touch near the standing contact plane define the chime/foot ring.
    // On petaloid PET bottles this skips valleys between feet while rectangular bases
    // still touch the floor along both short and long axes.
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

  // Keep inkjet date printing neatly inside the standing chime/foot ring.
  const radius = boundR * 0.85;
  return { cx: center.x, cz: center.z, radius, rayOriginY, maxHitY };
}

/**
 * Drape a conformal polar circular decal mesh onto target surfaces using vertical raycasts.
 * UVs use glTF `flipY = false` orientation so artwork reads upright and non-mirrored:
 * - capTop (looking down from front +Z): +X -> +U, +Z -> +V.
 * - bottom (tilting bottom up from front +Z): +X -> +U, +Z -> -V.
 */
function buildConformalPolarDecalMesh(params: {
  slot: SurfaceDecalSlot;
  parent: THREE.Object3D;
  targetMeshes: THREE.Mesh[];
  allowedNames: ReadonlySet<string>;
  cx: number;
  cz: number;
  radius: number;
  rayOriginY: number;
  fallbackY: number;
  maxHitY?: number;
  minHitY?: number;
}): { mesh: THREE.Mesh; stats: SurfaceDecalStats } | null {
  const { slot, parent, targetMeshes, allowedNames, cx, cz, radius, rayOriginY, fallbackY, maxHitY, minHitY } = params;
  const isCapTop = slot === 'capTop';
  const targetSignY: 1 | -1 = isCapTop ? 1 : -1;
  const rayDir = new THREE.Vector3(0, isCapTop ? -1 : 1, 0);
  const raycaster = new THREE.Raycaster();
  const origin = new THREE.Vector3();
  const normalTmp = new THREE.Vector3();

  // Subtle outward clearance above curved/domed shells to eliminate depth-buffer clipping.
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

    origin.set(wx, rayOriginY, wz);
    raycaster.set(origin, rayDir);
    const hit = firstSlotHit(raycaster, targetMeshes, allowedNames);
    const validHit =
      hit &&
      (maxHitY === undefined || hit.point.y <= maxHitY) &&
      (minHitY === undefined || hit.point.y >= minHitY);

    if (validHit && hit) {
      worldFaceNormal(hit, targetSignY, normalTmp);
      const pos = hit.point.clone().addScaledVector(normalTmp, outwardOffset);
      worldPositions[idx] = pos;
      hitMask[idx] = 1;
      hitCount += 1;
      if (pos.y < minY) minY = pos.y;
      if (pos.y > maxY) maxY = pos.y;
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
    // Attach under the lowest body/base mesh so root.children stays unchanged for tests & pools.
    let bottomParent = bodyMeshes[0];
    let lowestMinY = Infinity;
    for (const candidate of bodyMeshes) {
      const b = computeMeshesWorldBox([candidate]);
      if (!b.isEmpty() && b.min.y < lowestMinY) {
        lowestMinY = b.min.y;
        bottomParent = candidate;
      }
    }
    const built = withDoubleSidedRaycast(bodyMeshes, () => {
      const circle = measureBottomCircle(bodyMeshes, bodyNames, bodyBox);
      if (!circle) return null;
      return buildConformalPolarDecalMesh({
        slot: 'bottom',
        parent: bottomParent,
        targetMeshes: bodyMeshes,
        allowedNames: bodyNames,
        cx: circle.cx,
        cz: circle.cz,
        radius: circle.radius,
        rayOriginY: circle.rayOriginY,
        fallbackY: bodyBox.min.y,
        maxHitY: circle.maxHitY,
      });
    });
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
      const built = withDoubleSidedRaycast(capMeshes, () => {
        const circle = measureCapTopCircle(capMeshes, capNames, bodyCenter.x, bodyCenter.z);
        if (!circle) return null;
        return buildConformalPolarDecalMesh({
          slot: 'capTop',
          parent: capTopParent,
          targetMeshes: capMeshes,
          allowedNames: capNames,
          cx: circle.cx,
          cz: circle.cz,
          radius: circle.radius,
          rayOriginY: circle.rayOriginY,
          fallbackY: circle.refY,
          minHitY: circle.refY - Math.max(0.003, circle.radius * 0.2),
        });
      });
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
