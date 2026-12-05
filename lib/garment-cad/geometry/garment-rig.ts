import * as THREE from 'three';
import type { GarmentCADParams } from '../core/types';
import type { CompiledGarmentMesh } from '../meshing/seam-sampler';
import { compileBodySDF, buildMannequinPreviewBuffers } from '../physics/body-sdf';
import type { ClothSolveResult } from '../physics/xpbd-solver';
import type { GarmentMaterialSuite } from '../materials/garment-materials';
import {
  computeVertexNormals,
  finalizeGarmentGeometry,
  type FinalizedGarmentBuffers,
} from './post-finalize';

export interface Garment3DRig {
  readonly root: THREE.Group;
  readonly finalized: FinalizedGarmentBuffers;
  readonly bounds: THREE.Box3;
  /** Scrub smoothly between `0.0` (Flat 2D Pattern Sheet) and `1.0` (Final Solidified 3D Garment) at 60 FPS! */
  setSewProgress(progress: number): void;
  setDiagnosticOptions(opts: {
    showWireframe?: boolean;
    showSeams?: boolean;
    showMannequin?: boolean;
    diagnosticPieceColors?: boolean;
  }): void;
  dispose(): void;
}

/**
 * Build a Zero-CPU 60 FPS Three.js Garment Rig from ANY compiled blueprint + XPBD cloth solve.
 *
 * Notice how there is ZERO garment-specific code here — the exact same rig mounts Crewneck Tee,
 * Raglan Sports Jersey, Polo, Hoodie, or Shorts seamlessly!
 */
export function buildGarment3DRig(
  compiled: CompiledGarmentMesh,
  solved: ClothSolveResult,
  materials: GarmentMaterialSuite,
  params: GarmentCADParams,
): Garment3DRig {
  const root = new THREE.Group();
  root.name = `garment-cad-rig:${compiled.blueprint.templateId}`;

  const finalized = finalizeGarmentGeometry(compiled, solved);
  const ownedGeos: THREE.BufferGeometry[] = [];

  // Shared dynamic vertex buffers for the outer cloth (supports zero-alloc Sew-Up scrubbing!)
  const livePos = new Float32Array(finalized.positions);
  const liveNorm = new Float32Array(finalized.normals);
  const liveColor = new Float32Array(finalized.outerColors);

  const posAttr = new THREE.BufferAttribute(livePos, 3);
  const normAttr = new THREE.BufferAttribute(liveNorm, 3);
  const uvAttr = new THREE.BufferAttribute(finalized.uvs, 2);
  const colorAttr = new THREE.BufferAttribute(liveColor, 3);
  const pinAttr = new THREE.BufferAttribute(finalized.pinWeights, 1);

  const outerMeshes: THREE.Mesh[] = [];
  for (const grp of finalized.outerRoleGroups) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', posAttr);
    geo.setAttribute('normal', normAttr);
    geo.setAttribute('uv', uvAttr);
    geo.setAttribute('color', colorAttr);
    geo.setAttribute('aPinWeight', pinAttr);
    geo.setIndex(new THREE.BufferAttribute(grp.indices, 1));
    ownedGeos.push(geo);

    const mesh = new THREE.Mesh(geo, materials.getMaterialForRole(grp.role));
    mesh.name = `garment-outer-${grp.role}`;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    outerMeshes.push(mesh);
    root.add(mesh);
  }

  // Interior solid lining meshes grouped by material role (navy collar inside, blue sleeve inside, body inside!)
  const innerPosAttr = new THREE.BufferAttribute(finalized.innerPositions, 3);
  const innerNormAttr = new THREE.BufferAttribute(finalized.innerNormals, 3);
  const innerColorAttr = new THREE.BufferAttribute(finalized.innerColors, 3);
  const innerMeshes: THREE.Mesh[] = [];
  for (const grp of finalized.innerRoleGroups) {
    const innerGeo = new THREE.BufferGeometry();
    innerGeo.setAttribute('position', innerPosAttr);
    innerGeo.setAttribute('normal', innerNormAttr);
    innerGeo.setAttribute('uv', uvAttr);
    innerGeo.setAttribute('color', innerColorAttr);
    innerGeo.setIndex(new THREE.BufferAttribute(grp.indices, 1));
    ownedGeos.push(innerGeo);
    const im = new THREE.Mesh(innerGeo, materials.getInteriorMaterialForRole(grp.role));
    im.name = `garment-interior-${grp.role}`;
    im.castShadow = false;
    im.receiveShadow = true;
    innerMeshes.push(im);
    root.add(im);
  }

  // Rounded open rim bevels grouped by piece role (collar rim = collarRib, cuffs = sleeve, hem = body!)
  const rimPosAttr = new THREE.BufferAttribute(finalized.rimPositions, 3);
  const rimNormAttr = new THREE.BufferAttribute(finalized.rimNormals, 3);
  const rimUvAttr = new THREE.BufferAttribute(finalized.rimUvs, 2);
  const rimColorAttr = new THREE.BufferAttribute(finalized.rimColors, 3);
  const rimMeshes: THREE.Mesh[] = [];
  for (const grp of finalized.rimRoleGroups) {
    const rimGeo = new THREE.BufferGeometry();
    rimGeo.setAttribute('position', rimPosAttr);
    rimGeo.setAttribute('normal', rimNormAttr);
    rimGeo.setAttribute('uv', rimUvAttr);
    rimGeo.setAttribute('color', rimColorAttr);
    rimGeo.setIndex(new THREE.BufferAttribute(grp.indices, 1));
    ownedGeos.push(rimGeo);
    const rm = new THREE.Mesh(rimGeo, materials.getMaterialForRole(grp.role));
    rm.name = `garment-open-rims-${grp.role}`;
    rm.castShadow = true;
    rm.receiveShadow = true;
    rimMeshes.push(rm);
    root.add(rm);
  }

  // Optional CAD Wireframe overlay (shares live posAttr so wireframe follows Sew-Up animation too!)
  const wireGeo = new THREE.BufferGeometry();
  wireGeo.setAttribute('position', posAttr);
  wireGeo.setIndex(new THREE.BufferAttribute(finalized.allOuterIndices, 1));
  ownedGeos.push(wireGeo);
  const wireMesh = new THREE.Mesh(wireGeo, materials.wireframe);
  wireMesh.name = 'garment-wireframe';
  wireMesh.visible = false;
  root.add(wireMesh);

  // Optional 3D Seam Line overlay
  const seamGeo = new THREE.BufferGeometry();
  seamGeo.setAttribute('position', new THREE.BufferAttribute(finalized.seamLinePositions, 3));
  ownedGeos.push(seamGeo);
  const seamLinesMesh = new THREE.LineSegments(seamGeo, materials.seamLines);
  seamLinesMesh.name = 'garment-seams-3d';
  seamLinesMesh.visible = false;
  root.add(seamLinesMesh);

  // Optional Translucent Analytical Ghost-Mannequin SDF Preview Mesh
  const bodySdf = compileBodySDF(compiled.blueprint.body);
  const mannequinBufs = buildMannequinPreviewBuffers(bodySdf);
  const mannequinGeo = new THREE.BufferGeometry();
  mannequinGeo.setAttribute('position', new THREE.BufferAttribute(mannequinBufs.positions, 3));
  mannequinGeo.setIndex(new THREE.BufferAttribute(mannequinBufs.indices, 1));
  mannequinGeo.computeVertexNormals();
  ownedGeos.push(mannequinGeo);
  const mannequinMesh = new THREE.Mesh(mannequinGeo, materials.mannequinDebug);
  mannequinMesh.name = 'garment-mannequin-sdf';
  mannequinMesh.visible = false;
  root.add(mannequinMesh);

  const bounds = new THREE.Box3(
    new THREE.Vector3(finalized.bounds[0], finalized.bounds[1], finalized.bounds[2]),
    new THREE.Vector3(finalized.bounds[3], finalized.bounds[4], finalized.bounds[5]),
  );

  let currentSew = 1.0;
  let currentDiagColors = false;
  let showSeamsRequested = false;

  const keyframes = solved.sewKeyframes;
  const maxKf = Math.max(0, keyframes.length - 1);

  return {
    root,
    finalized,
    bounds,
    setSewProgress(rawProgress: number) {
      const p = Math.max(0, Math.min(1, rawProgress));
      currentSew = p;
      const isSolid = p >= 0.995;

      for (const im of innerMeshes) im.visible = isSolid;
      for (const rm of rimMeshes) rm.visible = isSolid;
      seamLinesMesh.visible = isSolid && showSeamsRequested;
      materials.sync(params, {
        diagnosticPieceColors: currentDiagColors,
        doubleSided: !isSolid,
      });

      if (isSolid || maxKf === 0) {
        livePos.set(finalized.positions);
        liveNorm.set(finalized.normals);
      } else {
        const scaled = p * maxKf;
        const k0 = Math.min(maxKf, Math.floor(scaled));
        const k1 = Math.min(maxKf, k0 + 1);
        const f = scaled - k0;
        const a = keyframes[k0];
        const b = keyframes[k1];
        for (let i = 0; i < livePos.length; i++) {
          livePos[i] = a[i] + (b[i] - a[i]) * f;
        }
        const n = computeVertexNormals(livePos, finalized.allOuterIndices);
        liveNorm.set(n);
      }

      posAttr.needsUpdate = true;
      normAttr.needsUpdate = true;
    },
    setDiagnosticOptions(opts) {
      if (opts.showWireframe !== undefined) wireMesh.visible = opts.showWireframe;
      if (opts.showSeams !== undefined) {
        showSeamsRequested = opts.showSeams;
        seamLinesMesh.visible = currentSew >= 0.995 && showSeamsRequested;
      }
      if (opts.showMannequin !== undefined) mannequinMesh.visible = opts.showMannequin;
      if (opts.diagnosticPieceColors !== undefined && opts.diagnosticPieceColors !== currentDiagColors) {
        currentDiagColors = opts.diagnosticPieceColors;
        liveColor.set(currentDiagColors ? finalized.diagnosticColors : finalized.outerColors);
        colorAttr.needsUpdate = true;
        materials.sync(params, {
          diagnosticPieceColors: currentDiagColors,
          doubleSided: currentSew < 0.995,
        });
      }
    },
    dispose() {
      for (const g of ownedGeos) g.dispose();
    },
  };
}
