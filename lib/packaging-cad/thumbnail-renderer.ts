import * as THREE from 'three';
import { buildEnvironmentPresetTexture } from '../mockup/environment-presets';
import { createPackagingMaterialSet, type PackagingMaterialSet } from './materials/corrugated-materials';
import { buildPackagingRig } from './kinematics/rig-builder';
import {
  createDefaultPackagingParams,
  PACKAGING_TEMPLATES,
  solvePackagingTemplate,
} from './templates/registry';
import type { PackagingTemplateDefinition } from './types';

interface ThumbnailPose {
  readonly yawDeg: number;
  readonly pitchDeg: number;
  readonly foldProgress?: number;
  readonly fill?: number;
}

/** Curated commercial 3/4 angles so each box silhouette & opening style reads at a glance. */
const TEMPLATE_THUMBNAIL_POSES: Readonly<Record<string, ThumbnailPose>> = {
  'fefco-0421-tray': { yawDeg: 34, pitchDeg: 33, foldProgress: 1.0, fill: 0.88 },
  'fefco-0427-mailer': { yawDeg: -34, pitchDeg: 25, foldProgress: 0.69, fill: 0.87 },
  'ecma-a10-seal-end': { yawDeg: 34, pitchDeg: 26, foldProgress: 0.9, fill: 0.87 },
  'ecma-a21-snap-lock': { yawDeg: 32, pitchDeg: 24, foldProgress: 0.84, fill: 0.87 },
  'fefco-0201e-beer-case': { yawDeg: 40, pitchDeg: 25, foldProgress: 0.91, fill: 0.88 },
  'fefco-0201-rsc': { yawDeg: 36, pitchDeg: 29, foldProgress: 0.89, fill: 0.87 },
  'rigid-lid-base': { yawDeg: 36, pitchDeg: 27, foldProgress: 0.78, fill: 0.86 },
};

const THUMB_SIZE = 256;
const cachedThumbnails = new Map<string, string>();
const thumbnailListeners = new Set<(snapshot: Record<string, string>) => void>();
let activeIncrementalRun: Promise<void> | null = null;

/**
 * Synchronously read any already-rendered packaging thumbnails from the session cache (0 ms).
 * Used as initial React state so switching back to Templates never flashes empty placeholders.
 */
export function getCachedPackagingThumbnails(
  templates: readonly PackagingTemplateDefinition[] = PACKAGING_TEMPLATES,
): Record<string, string> {
  const result: Record<string, string> = {};
  for (const tpl of templates) {
    const existing = cachedThumbnails.get(tpl.id);
    if (existing) result[tpl.id] = existing;
  }
  return result;
}

function notifyThumbnailListeners(templates: readonly PackagingTemplateDefinition[]) {
  if (!thumbnailListeners.size) return;
  const snapshot = getCachedPackagingThumbnails(templates);
  for (const listener of thumbnailListeners) {
    listener(snapshot);
  }
}

/**
 * Fit a perspective camera tightly around an arbitrary 3D Box3 from a spherical `(yaw, pitch)` angle
 * by projecting all 8 corners onto the camera's local right/up/depth basis.
 */
function fitCameraToBox3(
  camera: THREE.PerspectiveCamera,
  box: THREE.Box3,
  yawDeg: number,
  pitchDeg: number,
  fill = 0.86,
) {
  const center = box.getCenter(new THREE.Vector3());
  const min = box.min;
  const max = box.max;
  const corners = [
    new THREE.Vector3(min.x, min.y, min.z),
    new THREE.Vector3(min.x, min.y, max.z),
    new THREE.Vector3(min.x, max.y, min.z),
    new THREE.Vector3(min.x, max.y, max.z),
    new THREE.Vector3(max.x, min.y, min.z),
    new THREE.Vector3(max.x, min.y, max.z),
    new THREE.Vector3(max.x, max.y, min.z),
    new THREE.Vector3(max.x, max.y, max.z),
  ];

  const yaw = THREE.MathUtils.degToRad(yawDeg);
  const pitch = THREE.MathUtils.degToRad(pitchDeg);
  const viewDir = new THREE.Vector3(
    Math.sin(yaw) * Math.cos(pitch),
    Math.sin(pitch),
    Math.cos(yaw) * Math.cos(pitch),
  ).normalize();

  const worldUp = new THREE.Vector3(0, 1, 0);
  const right = new THREE.Vector3().crossVectors(worldUp, viewDir).normalize();
  const up = new THREE.Vector3().crossVectors(viewDir, right).normalize();

  const tanHalfFov = Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5));
  const safeFill = Math.max(0.4, Math.min(0.95, fill));

  let requiredDist = 0.25;
  const rel = new THREE.Vector3();
  for (const corner of corners) {
    rel.subVectors(corner, center);
    const xProj = Math.abs(rel.dot(right));
    const yProj = Math.abs(rel.dot(up));
    const zDepth = rel.dot(viewDir);
    const dX = zDepth + xProj / (tanHalfFov * camera.aspect * safeFill);
    const dY = zDepth + yProj / (tanHalfFov * safeFill);
    requiredDist = Math.max(requiredDist, dX, dY);
  }

  camera.position.copy(center).addScaledVector(viewDir, requiredDist);
  camera.lookAt(center);
  camera.near = Math.max(0.005, requiredDist * 0.05);
  camera.far = Math.max(10, requiredDist * 10);
  camera.updateProjectionMatrix();
}

interface OffscreenThumbnailStage {
  canvas: HTMLCanvasElement;
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  key: THREE.DirectionalLight;
  renderOne(tpl: PackagingTemplateDefinition): void;
  dispose(): void;
}

function createOffscreenThumbnailStage(): OffscreenThumbnailStage {
  const canvas = document.createElement('canvas');
  canvas.width = THUMB_SIZE;
  canvas.height = THUMB_SIZE;

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    powerPreference: 'default',
    preserveDrawingBuffer: true,
  });
  renderer.setPixelRatio(1);
  renderer.setSize(THUMB_SIZE, THUMB_SIZE, false);
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.environmentIntensity = 0.72;

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const envSourceTex = buildEnvironmentPresetTexture('studio-bright');
  const envTarget = pmrem.fromEquirectangular(envSourceTex);
  scene.environment = envTarget.texture;

  const hemi = new THREE.HemisphereLight('#ffffff', '#ddd3ca', 0.88);
  scene.add(hemi);

  const key = new THREE.DirectionalLight('#fffdf8', 1.55);
  key.castShadow = true;
  key.shadow.mapSize.set(512, 512);
  key.shadow.bias = -0.0005;
  key.shadow.normalBias = 0.008;
  key.shadow.radius = 4;
  scene.add(key);
  scene.add(key.target);

  const fillLight = new THREE.DirectionalLight('#f2f6ff', 0.45);
  fillLight.position.set(-2.2, 1.4, 1.8);
  scene.add(fillLight);

  const rim = new THREE.DirectionalLight('#fff4e8', 0.52);
  rim.position.set(-1.6, 2.2, -2.6);
  scene.add(rim);

  const floorGeo = new THREE.PlaneGeometry(4, 4);
  const floorMat = new THREE.ShadowMaterial({ opacity: 0.16 });
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.rotation.x = -Math.PI * 0.5;
  floor.receiveShadow = true;
  scene.add(floor);

  const camera = new THREE.PerspectiveCamera(28, 1, 0.01, 20);
  // Share ONE PackagingMaterialSet across all templates so custom corrugated GLSL shaders
  // compile once instead of 7 times!
  let sharedMaterials: PackagingMaterialSet | null = null;

  return {
    canvas,
    renderer,
    scene,
    camera,
    key,
    renderOne(tpl: PackagingTemplateDefinition) {
      const pose = TEMPLATE_THUMBNAIL_POSES[tpl.id] ?? {
        yawDeg: 35,
        pitchDeg: 28,
        foldProgress: tpl.heroFold,
        fill: 0.86,
      };
      const params = {
        ...createDefaultPackagingParams(tpl.id),
        foldProgress: pose.foldProgress ?? tpl.heroFold,
        showDimensions: false,
        showCreaseLines: false,
        showFaceLabels: false,
      };
      const solved = solvePackagingTemplate(params);
      if (!sharedMaterials) {
        sharedMaterials = createPackagingMaterialSet(solved.params, solved.material);
      } else {
        sharedMaterials.sync(solved.params, solved.material);
      }
      sharedMaterials.syncDieline(solved);
      sharedMaterials.updateFoldProgress(solved.params.foldProgress);

      const rig = buildPackagingRig(solved, sharedMaterials, { creaseSegments: 3 });
      rig.setFoldProgress(solved.params.foldProgress);
      rig.setCreaseLinesVisible(false);

      rig.root.position.set(0, 0, 0);
      rig.root.updateMatrixWorld(true);
      const rawBounds = rig.measureBounds();
      const rawCenter = rawBounds.getCenter(new THREE.Vector3());
      rig.root.position.set(-rawCenter.x, -rawBounds.min.y, -rawCenter.z);
      rig.root.updateMatrixWorld(true);

      const grounded = rawBounds.clone().translate(new THREE.Vector3(-rawCenter.x, -rawBounds.min.y, -rawCenter.z));
      const boxCenter = grounded.getCenter(new THREE.Vector3());
      const sphereRadius = Math.max(0.05, grounded.getBoundingSphere(new THREE.Sphere()).radius);

      const frustum = sphereRadius * 1.9;
      key.position.set(boxCenter.x + sphereRadius * 2.2, boxCenter.y + sphereRadius * 3.8, boxCenter.z + sphereRadius * 2.4);
      key.target.position.copy(boxCenter);
      key.target.updateMatrixWorld();
      key.shadow.camera.left = -frustum;
      key.shadow.camera.right = frustum;
      key.shadow.camera.top = frustum;
      key.shadow.camera.bottom = -frustum;
      key.shadow.camera.near = sphereRadius * 0.2;
      key.shadow.camera.far = sphereRadius * 12;
      key.shadow.camera.updateProjectionMatrix();

      const framedBounds = grounded.clone();
      framedBounds.min.y -= sphereRadius * 0.08;

      scene.add(rig.root);
      fitCameraToBox3(camera, framedBounds, pose.yawDeg, pose.pitchDeg, pose.fill ?? 0.86);
      renderer.render(scene, camera);
      scene.remove(rig.root);
      rig.dispose();
    },
    dispose() {
      sharedMaterials?.dispose();
      floorGeo.dispose();
      floorMat.dispose();
      envSourceTex.dispose();
      envTarget.dispose();
      pmrem.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}

function encodeCanvasAsync(canvas: HTMLCanvasElement): Promise<string> {
  if (typeof canvas.toBlob === 'function' && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
    return new Promise<string>(resolve => {
      canvas.toBlob(
        blob => {
          if (blob) {
            resolve(URL.createObjectURL(blob));
            return;
          }
          const dataUrl = canvas.toDataURL('image/webp', 0.88);
          resolve(dataUrl.startsWith('data:image/webp') ? dataUrl : canvas.toDataURL('image/png'));
        },
        'image/webp',
        0.88,
      );
    });
  }
  const dataUrl = canvas.toDataURL('image/webp', 0.88);
  return Promise.resolve(dataUrl.startsWith('data:image/webp') ? dataUrl : canvas.toDataURL('image/png'));
}

function waitNextSlice(lowPriority: boolean): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (lowPriority && typeof window.requestIdleCallback === 'function') {
    return new Promise<void>(resolve => {
      window.requestIdleCallback(() => resolve(), { timeout: 600 });
    });
  }
  return new Promise<void>(resolve => {
    requestAnimationFrame(() => resolve());
  });
}

function startSharedIncrementalThumbnails(
  templates: readonly PackagingTemplateDefinition[],
  lowPriority: boolean,
): Promise<void> {
  if (typeof document === 'undefined') return Promise.resolve();
  const missing = templates.filter(tpl => !cachedThumbnails.has(tpl.id));
  if (!missing.length) return Promise.resolve();
  if (activeIncrementalRun) return activeIncrementalRun;

  activeIncrementalRun = (async () => {
    let stage: OffscreenThumbnailStage | null = null;
    try {
      await waitNextSlice(lowPriority);
      const stillMissing = templates.filter(tpl => !cachedThumbnails.has(tpl.id));
      if (!stillMissing.length) return;
      stage = createOffscreenThumbnailStage();
      for (let i = 0; i < stillMissing.length; i++) {
        const tpl = stillMissing[i];
        if (!cachedThumbnails.has(tpl.id)) {
          stage.renderOne(tpl);
          const url = await encodeCanvasAsync(stage.canvas);
          cachedThumbnails.set(tpl.id, url);
          notifyThumbnailListeners(templates);
        }
        if (i < stillMissing.length - 1) {
          // Yield to browser input/animation between every single template!
          await waitNextSlice(lowPriority && thumbnailListeners.size === 0);
        }
      }
    } catch {
      // Gracefully keep any already rendered entries; UI falls back to clean card placeholder.
    } finally {
      stage?.dispose();
      activeIncrementalRun = null;
    }
  })();

  return activeIncrementalRun;
}

/**
 * Subscribe to progressive non-blocking 3D thumbnail generation (1 template per frame slice,
 * async WebP Blob encoding, shared material shader program). Eliminates 500–1,500 ms UI freezes
 * when clicking "Boxes & Trays" or "Templates".
 */
export function subscribePackagingTemplateThumbnails(
  onUpdate: (thumbnails: Record<string, string>) => void,
  templates: readonly PackagingTemplateDefinition[] = PACKAGING_TEMPLATES,
): () => void {
  if (typeof document === 'undefined') return () => {};
  const initial = getCachedPackagingThumbnails(templates);
  if (Object.keys(initial).length > 0) {
    onUpdate(initial);
  }
  if (templates.every(tpl => cachedThumbnails.has(tpl.id))) {
    return () => {};
  }
  thumbnailListeners.add(onUpdate);
  void startSharedIncrementalThumbnails(templates, false);
  return () => {
    thumbnailListeners.delete(onUpdate);
  };
}

/**
 * Pre-warm packaging 3D template thumbnails quietly during browser idle slices so opening
 * "Boxes & Trays" or the "Templates" rail tab later is 0 ms instant.
 */
export function warmPackagingTemplateThumbnailsIdle(
  templates: readonly PackagingTemplateDefinition[] = PACKAGING_TEMPLATES,
): () => void {
  if (typeof window === 'undefined') return () => {};
  if (templates.every(tpl => cachedThumbnails.has(tpl.id))) return () => {};
  const timer = globalThis.setTimeout(() => {
    if (!document.hidden) {
      void startSharedIncrementalThumbnails(templates, true);
    }
  }, 1100);
  return () => clearTimeout(timer);
}

/**
 * Render photorealistic finished-3D studio thumbnails synchronously for callers/tests that
 * expect an immediate map, reusing a single shared PackagingMaterialSet across all templates.
 */
export function renderPackagingTemplateThumbnails(
  templates: readonly PackagingTemplateDefinition[] = PACKAGING_TEMPLATES,
): Record<string, string> {
  const result = getCachedPackagingThumbnails(templates);
  if (typeof document === 'undefined') return result;

  const missing = templates.filter(tpl => !cachedThumbnails.has(tpl.id));
  if (!missing.length) return result;

  let stage: OffscreenThumbnailStage | null = null;
  try {
    stage = createOffscreenThumbnailStage();
    for (const tpl of missing) {
      stage.renderOne(tpl);
      const dataUrl = stage.canvas.toDataURL('image/webp', 0.88);
      const finalUrl = dataUrl.startsWith('data:image/webp') ? dataUrl : stage.canvas.toDataURL('image/png');
      cachedThumbnails.set(tpl.id, finalUrl);
      result[tpl.id] = finalUrl;
    }
  } catch {
    // Gracefully return any already rendered entries; caller can fall back to placeholder.
  } finally {
    stage?.dispose();
  }

  return result;
}
