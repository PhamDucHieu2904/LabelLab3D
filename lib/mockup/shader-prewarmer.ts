import * as THREE from 'three';
import { createBottleMaterialContext } from '../viewer/bottle-materials';
import { createBasilWebBottleMaterialContext, prepareBasilWebLayers } from '../viewer/basil-web-materials';
import { createGlass280MaterialContext } from '../viewer/glass-280-materials';
import { configureGlass300Base } from '../viewer/glass-300-base';
import { createGlassNeckMaterialContext } from '../viewer/glass-neck-material';
import { createPetRingMaterialContext } from '../viewer/pet-ring-context';
import { createPackagingMaterialSet } from '../packaging-cad/materials/corrugated-materials';
import { createDefaultPackagingParams, solvePackagingTemplate } from '../packaging-cad/templates/registry';

/**
 * Non-blockingly poll KHR_parallel_shader_compile across animation frames until all
 * WebGLPrograms attached to `root`'s materials have finished compiling on GPU driver threads.
 * Prevents gl.useProgram / gl.getProgramParameter(LINK_STATUS) from freezing the main thread.
 */
export async function awaitParallelShaderCompile(
  renderer: THREE.WebGLRenderer,
  root: THREE.Object3D,
  isAlive: () => boolean,
  maxWaitMs = 3500,
): Promise<void> {
  const gl = renderer.getContext();
  const ext = gl.getExtension('KHR_parallel_shader_compile');
  if (!ext) {
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    return;
  }

  const programs = new Set<WebGLProgram>();
  root.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    const mats = Array.isArray(node.material) ? node.material : [node.material];
    for (const mat of mats) {
      if (!mat) continue;
      const props = renderer.properties.get(mat) as {
        programs?: Map<string, { program?: WebGLProgram }>;
        currentProgram?: { program?: WebGLProgram };
      };
      if (props?.currentProgram?.program) {
        programs.add(props.currentProgram.program);
      }
      if (props?.programs) {
        for (const p of props.programs.values()) {
          if (p?.program) programs.add(p.program);
        }
      }
    }
  });

  if (programs.size === 0) return;

  const startedAt = performance.now();
  while (isAlive() && performance.now() - startedAt < maxWaitMs) {
    let allDone = true;
    for (const prog of programs) {
      if (gl.isProgram(prog) && !gl.getProgramParameter(prog, ext.COMPLETION_STATUS_KHR)) {
        allDone = false;
        break;
      }
    }
    if (allDone) break;
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  }
}

export interface PrewarmShadersOptions {
  simplifiedOptics: boolean;
  isAlive: () => boolean;
  onProgress?: (completed: number, total: number) => void;
}

/**
 * Compile every distinct 3D optical shader archetype (Standard/Clearcoat PBR, Glass 280/300,
 * Basil 290 Volume + Seeds, Hollow Glass Pull-Cap BVH Raytracer, PET Collar Ring BVH Raytracer +
 * Nata/Aloe Scattering, and Corrugated/Foil Packaging CAD) once on tiny 12-triangle proxy meshes
 * against the live `previewTarget` and `scene` environment.
 *
 * Three.js caches compiled WebGLPrograms inside `renderer` by shader code + defines + cacheKey,
 * so clicking ANY model afterwards skips shader compilation completely!
 */
export async function prewarmAllStudioShaders(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  previewTarget: THREE.WebGLRenderTarget | null,
  options: PrewarmShadersOptions,
): Promise<void> {
  const { simplifiedOptics, isAlive, onProgress } = options;
  const disposables: Array<{ dispose(): void }> = [];
  const sharedCyl = new THREE.CylinderGeometry(0.018, 0.018, 0.05, 8, 1);
  const sharedOpenCyl = new THREE.CylinderGeometry(0.014, 0.016, 0.022, 8, 1, true);
  const sharedLathe = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.01, 0),
      new THREE.Vector2(0.014, 0),
      new THREE.Vector2(0.014, 0.002),
      new THREE.Vector2(0.01, 0.002),
    ],
    10,
  );
  disposables.push(sharedCyl, sharedOpenCyl, sharedLathe);

  const compileGroup = async (group: THREE.Group) => {
    if (!isAlive()) return;
    group.updateMatrixWorld(true);
    scene.add(group);
    const prevTarget = renderer.getRenderTarget();
    try {
      renderer.setRenderTarget(previewTarget);
      renderer.compile(group, camera, scene);
    } finally {
      renderer.setRenderTarget(prevTarget);
      scene.remove(group);
    }
    await awaitParallelShaderCompile(renderer, group, isAlive);
  };

  const builders: Array<() => Promise<void>> = [
    // 1. Standard & Clearcoat Can / Cup / Carton / Label PBR
    async () => {
      const g = new THREE.Group();
      const std = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.28, metalness: 0 });
      const metal = new THREE.MeshStandardMaterial({ color: '#d4d8de', roughness: 0.18, metalness: 1 });
      const clearcoat = new THREE.MeshPhysicalMaterial({
        color: '#ffffff',
        roughness: 0.15,
        metalness: 0,
        clearcoat: 0.35,
      });
      disposables.push(std, metal, clearcoat);
      g.add(new THREE.Mesh(sharedCyl, std), new THREE.Mesh(sharedCyl, metal), new THREE.Mesh(sharedCyl, clearcoat));
      await compileGroup(g);
    },

    // 2. Glass 280 Metric Transmission Shell + Glass 300/485 Molded Base
    async () => {
      const g = new THREE.Group();
      const waterMat = new THREE.MeshStandardMaterial({ name: 'Water', color: '#dcc29e' });
      waterMat.userData.bottleProfile = 'glass-280-v1';
      const bodyMat = new THREE.MeshPhysicalMaterial({ name: 'Body', transmission: 1, roughness: 0.042, ior: 1.52 });
      bodyMat.userData.bottleProfile = 'glass-280-v1';
      const baseMat = new THREE.MeshPhysicalMaterial({ name: 'GlassBase', transmission: 1, roughness: 0.042, ior: 1.52 });
      disposables.push(waterMat, bodyMat, baseMat);

      const water = new THREE.Mesh(sharedCyl, waterMat);
      water.name = 'Water';
      const body = new THREE.Mesh(sharedCyl, bodyMat);
      body.name = 'Body';
      const base = new THREE.Mesh(sharedCyl, baseMat);
      base.name = 'Base';
      g.add(water, body, base);
      g.updateMatrixWorld(true);

      const ctx280 = createGlass280MaterialContext(
        g,
        {
          id: 'glass-280-latte',
          name: 'Glass 280',
          src: '/models/bottles/glass-280-latte.glb',
          packaging: 'glass',
          materialSlots: { body: ['Body'], liquid: ['Water'] },
        },
        { simplifiedOptics: true },
      );
      ctx280?.configure(bodyMat, body, 'body');
      configureGlass300Base(baseMat, base, new THREE.Matrix4());
      if (ctx280?.dispose) disposables.push({ dispose: ctx280.dispose });
      await compileGroup(g);
    },

    // 3. Basil / Chia Glass 290 Volume Absorption
    async () => {
      const g = new THREE.Group();
      const waterMat = new THREE.MeshPhysicalMaterial({ name: 'Water', color: '#f14e78' });
      waterMat.userData.basilProfile = 'basil-web-v1';
      const outerMat = new THREE.MeshPhysicalMaterial({
        name: 'basil-web-outer',
        transmission: 1,
        roughness: 0.042,
        ior: 1.52,
      });
      outerMat.userData.basilProfile = 'basil-web-v1';
      disposables.push(waterMat, outerMat);

      const water = new THREE.Mesh(sharedCyl, waterMat);
      water.name = 'Water';
      water.userData.basilProfile = 'basil-web-v1';
      const outer = new THREE.Mesh(sharedCyl, outerMat);
      outer.name = 'basil-web-outer';
      outer.userData.basilProfile = 'basil-web-v1';
      g.add(water, outer);

      const asset = {
        id: 'glass-290-milk',
        name: 'Glass 290',
        src: '/models/bottles/glass-290-milk.glb',
        packaging: 'glass' as const,
        materialSlots: { body: ['basil-web-outer'], liquid: ['Water'] },
      };
      prepareBasilWebLayers(g, asset);
      const ctx = createBasilWebBottleMaterialContext(g, asset, { simplifiedOptics: true });
      ctx?.configure(waterMat, water, 'liquid');
      ctx?.configure(outerMat, outer, 'body');
      if (ctx?.dispose) disposables.push({ dispose: ctx.dispose });
      await compileGroup(g);
    },

    // 4. Corrugated + Foil Parametric Packaging CAD Shaders
    async () => {
      const g = new THREE.Group();
      const kraftSolved = solvePackagingTemplate(createDefaultPackagingParams('fefco-0421-tray'));
      const kraftMats = createPackagingMaterialSet(kraftSolved.params, kraftSolved.material);
      kraftMats.syncDieline(kraftSolved);

      const foilParams = {
        ...createDefaultPackagingParams('rigid-lid-base', 'white-e'),
        finishMode: 'gold-foil' as const,
      };
      const foilSolved = solvePackagingTemplate(foilParams);
      const foilMats = createPackagingMaterialSet(foilSolved.params, foilSolved.material);
      foilMats.syncDieline(foilSolved);

      disposables.push(kraftMats, foilMats);
      g.add(
        new THREE.Mesh(sharedCyl, kraftMats.outside),
        new THREE.Mesh(sharedCyl, kraftMats.inside),
        new THREE.Mesh(sharedCyl, kraftMats.edge),
        new THREE.Mesh(sharedCyl, foilMats.outside),
      );
      await compileGroup(g);
    },
  ];

  if (!simplifiedOptics) {
    // 5. Hollow Glass Pull-Cap Neck BVH Raytracer (GLASS_NECK_OPTICS_GLSL)
    builders.push(async () => {
      const g = new THREE.Group();
      const neckMat = new THREE.MeshPhysicalMaterial({ name: 'Neck', roughness: 0.042 });
      const capMat = new THREE.MeshStandardMaterial({ name: 'Cap', color: '#c0c0c0', metalness: 1, roughness: 0.55 });
      disposables.push(neckMat, capMat);
      const neck = new THREE.Mesh(sharedOpenCyl, neckMat);
      const cap = new THREE.Mesh(sharedCyl, capMat);
      cap.position.y = 0.02;
      g.add(neck, cap);
      g.updateMatrixWorld(true);

      const neckCtx = createGlassNeckMaterialContext(g, (_m, mat) => (mat === neckMat ? 1 : 3));
      neckCtx.registerOpaque(capMat, 3);
      neckCtx.configure(neckMat, neck);
      disposables.push(neckCtx);
      await compileGroup(g);
    });

    // 6. PET Collar Ring BVH Raytracer + Nata/Aloe Volume Scattering
    builders.push(async () => {
      const g = new THREE.Group();
      const ringMat = new THREE.MeshPhysicalMaterial({ name: 'Ring', roughness: 0.075 });
      const capMat = new THREE.MeshStandardMaterial({ name: 'Cap', color: '#ffffff', roughness: 0.29 });
      const waterMat = new THREE.MeshPhysicalMaterial({ name: 'Water', color: '#f4c552' });
      waterMat.userData.bottleProfile = 'nata-pet-v1';
      const petBodyMat = new THREE.MeshPhysicalMaterial({
        name: 'Body',
        transmission: 1,
        roughness: 0.05,
        ior: 1.57,
      });
      petBodyMat.userData.bottleProfile = 'nata-pet-v1';
      disposables.push(ringMat, capMat, waterMat, petBodyMat);

      const ring = new THREE.Mesh(sharedLathe, ringMat);
      const cap = new THREE.Mesh(sharedCyl, capMat);
      cap.position.y = 0.005;
      const water = new THREE.Mesh(sharedCyl, waterMat);
      water.name = 'Water';
      water.userData.bottleProfile = 'nata-pet-v1';
      const body = new THREE.Mesh(sharedCyl, petBodyMat);
      body.name = 'Body';
      body.userData.bottleProfile = 'nata-pet-v1';
      g.add(ring, cap, water, body);
      g.updateMatrixWorld(true);

      const petAsset = {
        id: 'pet-320-nata',
        name: 'PET 320',
        src: '/models/bottles/pet-320-nata.glb',
        packaging: 'pet' as const,
        materialSlots: { body: ['Body'], ring: ['Ring'], cap: ['Cap'], liquid: ['Water'] },
      };
      const ringCtx = createPetRingMaterialContext(g, petAsset);
      if (ringCtx) {
        ringCtx.registerCap(capMat);
        ringCtx.configure(ringMat, ring);
        disposables.push(ringCtx);
      }
      const bottleCtx = createBottleMaterialContext(g, petAsset, { simplifiedOptics: false });
      bottleCtx?.configure(waterMat, water, 'liquid');
      bottleCtx?.configure(petBodyMat, body, 'body');
      if (bottleCtx?.dispose) disposables.push({ dispose: bottleCtx.dispose });
      await compileGroup(g);
    });
  }

  const total = builders.length;
  onProgress?.(0, total);
  try {
    for (let i = 0; i < total; i += 1) {
      if (!isAlive()) break;
      await builders[i]();
      onProgress?.(i + 1, total);
      // Yield one frame so the % progress bar animates at 60 FPS!
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    }
  } finally {
    for (const item of disposables) {
      try {
        item.dispose();
      } catch {
        // Ignore cleanup errors on already-disposed temporary proxies.
      }
    }
  }
}
