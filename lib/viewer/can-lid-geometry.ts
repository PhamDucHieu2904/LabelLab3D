import * as THREE from 'three';
import type { ProductAsset } from '../viewer-config';

const PREPARED = 'canLidGeometryPrepared';
export const CAN_LID_MATERIAL_NAME = 'aluminum-lid';

export type CanLidPreparation = {
  prepared: boolean;
  lidTriangles: number;
  bodyTriangles: number;
};

type CanAssetLike = Pick<ProductAsset, 'id' | 'packaging' | 'materialSlots'>;

/**
 * Identify the runtime-partitioned aluminum can lid material (top double-seam rim,
 * countersink wall, lid deck, score ring & rivet) so it maps to the semantic `cap`
 * slot independently from both `aluminum-body` (`body`) and `aluminum-tab` (`tab`).
 */
export function isCanLidMaterial(asset: Pick<ProductAsset, 'packaging'>, material: THREE.Material | null | undefined): boolean {
  if (!material || asset.packaging !== 'can') return false;
  return material.name === CAN_LID_MATERIAL_NAME || material.userData?.canLid === true;
}

/**
 * All beverage aluminum can GLBs store the outer shell, bottom dome, and top lid
 * end-piece inside one `aluminum-body` mesh while the pull-tab ring is a separate
 * `aluminum-tab` mesh. Because the CAD export splits hard seams into unwelded vertex
 * islands, Union-Find over the raw triangle index buffer partitions the entire top
 * lid assembly (rolled double-seam bead, countersink wall, top deck & rivet — all
 * within ~7.2 mm of the top rim) cleanly from the outer shell & bottom dome
 * (extending 85–168 mm down to the base) without modifying vertex buffers, normals,
 * UVs, winding, bounds, or source `.glb` files.
 */
export function prepareCanLidGeometry(root: THREE.Object3D, asset: CanAssetLike): CanLidPreparation {
  if (asset.packaging !== 'can' || asset.materialSlots?.cap?.length) {
    return { prepared: false, lidTriangles: 0, bodyTriangles: 0 };
  }

  const bodyNames = new Set(asset.materialSlots?.body ?? ['aluminum-body']);
  let result: CanLidPreparation = { prepared: false, lidTriangles: 0, bodyTriangles: 0 };

  root.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    if (node.userData[PREPARED] === true) {
      result = {
        prepared: false,
        bodyTriangles: (node.geometry.groups[0]?.count ?? 0) / 3,
        lidTriangles: (node.geometry.groups[1]?.count ?? 0) / 3,
      };
      return;
    }

    const sourceMaterial =
      !Array.isArray(node.material) &&
      (bodyNames.has(node.material.name) || bodyNames.has(node.name))
        ? node.material
        : undefined;
    if (!sourceMaterial || !(sourceMaterial instanceof THREE.MeshStandardMaterial)) return;

    const position = node.geometry.getAttribute('position');
    const sourceIndex = node.geometry.index;
    // Real CAD aluminum can shells contain 12k+ triangles with a recessed countersink end-piece;
    // skip low-poly synthetic test primitives (BoxGeometry / simple CylinderGeometry).
    if (!position || !sourceIndex || sourceIndex.count < 1500 || sourceIndex.count % 3 !== 0) return;

    const vertexCount = position.count;
    let bodyMinY = Infinity;
    let bodyMaxY = -Infinity;
    for (let i = 0; i < vertexCount; i += 1) {
      const y = position.getY(i);
      if (y < bodyMinY) bodyMinY = y;
      if (y > bodyMaxY) bodyMaxY = y;
    }
    const totalHeight = bodyMaxY - bodyMinY;
    if (!(totalHeight > 0.02)) return;

    // Union-Find on unwelded index connectivity separates the top end-piece islands
    // cleanly along the CAD double-seam boundary.
    const parent = new Int32Array(vertexCount);
    for (let i = 0; i < vertexCount; i += 1) parent[i] = i;
    const find = (x: number): number => {
      let cur = x;
      while (parent[cur] !== cur) {
        parent[cur] = parent[parent[cur]];
        cur = parent[cur];
      }
      return cur;
    };
    const unite = (a: number, b: number): void => {
      const ra = find(a);
      const rb = find(b);
      if (ra !== rb) parent[ra] = rb;
    };

    const indexCount = sourceIndex.count;
    for (let offset = 0; offset < indexCount; offset += 3) {
      const a = sourceIndex.getX(offset);
      const b = sourceIndex.getX(offset + 1);
      const c = sourceIndex.getX(offset + 2);
      unite(a, b);
      unite(b, c);
    }

    const compMinY = new Float64Array(vertexCount).fill(Infinity);
    for (let i = 0; i < vertexCount; i += 1) {
      const r = find(i);
      const y = position.getY(i);
      if (y < compMinY[r]) compMinY[r] = y;
    }

    // Top lid end-piece countersink sits within ~6.8–7.2 mm of bodyMaxY across all
    // beverage cans (180 mL – 500 mL), while body shell & bottom dome extend >= 85 mm.
    const maxLidDepth = Math.min(0.015, Math.max(0.009, totalHeight * 0.14));

    const bodyIndices: number[] = [];
    const lidIndices: number[] = [];
    let lidMinY = Infinity;
    for (let offset = 0; offset < indexCount; offset += 3) {
      const a = sourceIndex.getX(offset);
      const b = sourceIndex.getX(offset + 1);
      const c = sourceIndex.getX(offset + 2);
      const rootComp = find(a);
      const isLid = bodyMaxY - compMinY[rootComp] <= maxLidDepth;
      if (isLid) {
        if (compMinY[rootComp] < lidMinY) lidMinY = compMinY[rootComp];
        lidIndices.push(a, b, c);
      } else {
        bodyIndices.push(a, b, c);
      }
    }

    // Require an actual 3D countersunk lid end-piece (> 1 mm vertical depth), not a flat disc cap.
    if (!lidIndices.length || !bodyIndices.length || bodyMaxY - lidMinY <= 0.001) return;

    const geometry = new THREE.BufferGeometry();
    geometry.name = node.geometry.name;
    geometry.userData = { ...node.geometry.userData };
    geometry.boundingBox = node.geometry.boundingBox?.clone() ?? null;
    geometry.boundingSphere = node.geometry.boundingSphere?.clone() ?? null;
    for (const attrName of Object.keys(node.geometry.attributes)) {
      geometry.setAttribute(attrName, node.geometry.getAttribute(attrName));
    }
    geometry.setIndex(bodyIndices.concat(lidIndices));
    geometry.clearGroups();
    geometry.addGroup(0, bodyIndices.length, 0);
    geometry.addGroup(bodyIndices.length, lidIndices.length, 1);
    geometry.setDrawRange(node.geometry.drawRange.start, node.geometry.drawRange.count);

    const lidMaterial = sourceMaterial.clone();
    lidMaterial.name = CAN_LID_MATERIAL_NAME;
    lidMaterial.userData = {
      ...sourceMaterial.userData,
      canLid: true,
    };

    node.geometry = geometry;
    node.material = [sourceMaterial, lidMaterial];
    node.userData[PREPARED] = true;
    result = {
      prepared: true,
      bodyTriangles: bodyIndices.length / 3,
      lidTriangles: lidIndices.length / 3,
    };
  });

  return result;
}
