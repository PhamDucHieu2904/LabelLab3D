import * as THREE from 'three';
import { buildEnvironmentPresetTexture } from '../mockup/environment-presets';
import { getFabricPreset } from './fabric-presets';
import { createApparelMaterialSet } from './materials/fabric-materials';
import {
  buildParametricTShirtRig,
  GARMENT_FLOOR_HOVER_M,
} from './geometry/tshirt-mesh-builder';
import {
  buildStudioTShirtRig,
  loadStudioGarmentAsset,
} from './geometry/studio-garment-rig';
import {
  APPAREL_TEMPLATES,
  createDefaultGarmentParams,
} from './templates/registry';
import type { GarmentParams, GarmentTemplateDefinition } from './types';

const THUMB_WIDTH = 320;
const THUMB_HEIGHT = 364;
const cachedThumbnails = new Map<string, string>();
const listeners = new Set<(snapshot: Record<string, string>) => void>();
let activeRun: Promise<void> | null = null;

function getHexLuma(hex: string): number {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return 0.5;
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function resolveApparelThumbnailParams(
  tpl: Pick<GarmentTemplateDefinition, 'id' | 'modelSrc'>,
): GarmentParams {
  const defaults = createDefaultGarmentParams(tpl.id);
  const isNearWhite = getHexLuma(defaults.baseColor) > 0.88;
  return {
    ...defaults,
    // Keep near-white shirts subtly tinted (#e6e8ec) so they separate cleanly from the white card well,
    // while dark/colored defaults like #1d1e22 render in their exact true color!
    baseColor: isNearWhite ? '#e6e8ec' : defaults.baseColor,
    wrinkleMode: 'wrinkled',
    wrinkleIntensity: tpl.modelSrc ? 0.85 : 0.72,
    showDimensions: false,
    showPrintGuides: false,
  };
}

export function getCachedApparelThumbnails(
  templates: readonly GarmentTemplateDefinition[] = APPAREL_TEMPLATES,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const tpl of templates) {
    const url = cachedThumbnails.get(tpl.id);
    if (url) out[tpl.id] = url;
  }
  return out;
}

function notifyListeners(templates: readonly GarmentTemplateDefinition[]) {
  if (!listeners.size) return;
  const snapshot = getCachedApparelThumbnails(templates);
  for (const fn of listeners) fn(snapshot);
}

function fitCameraToBox(
  camera: THREE.PerspectiveCamera,
  box: THREE.Box3,
  yawDeg: number,
  pitchDeg: number,
  fill = 0.84,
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
  const dir = new THREE.Vector3(
    Math.sin(yaw) * Math.cos(pitch),
    Math.sin(pitch),
    Math.cos(yaw) * Math.cos(pitch),
  ).normalize();

  const worldUp = new THREE.Vector3(0, 1, 0);
  const right = new THREE.Vector3().crossVectors(worldUp, dir).normalize();
  const up = new THREE.Vector3().crossVectors(dir, right).normalize();

  let maxH = 0.01;
  let maxV = 0.01;
  let maxDepth = 0.01;
  for (const c of corners) {
    const rel = c.clone().sub(center);
    maxH = Math.max(maxH, Math.abs(rel.dot(right)));
    maxV = Math.max(maxV, Math.abs(rel.dot(up)));
    maxDepth = Math.max(maxDepth, Math.abs(rel.dot(dir)));
  }

  const vFov = THREE.MathUtils.degToRad(camera.fov);
  const tanV = Math.tan(vFov * 0.5);
  const tanH = tanV * camera.aspect;
  const distV = maxV / (tanV * fill);
  const distH = maxH / (tanH * fill);
  const dist = Math.max(distV, distH) + maxDepth * 0.72;

  camera.position.copy(center).addScaledVector(dir, dist);
  camera.lookAt(center);
  camera.near = Math.max(0.01, dist - maxDepth * 3);
  camera.far = dist + maxDepth * 6 + 2;
  camera.updateProjectionMatrix();
}

async function renderAllApparelThumbnails(
  templates: readonly GarmentTemplateDefinition[],
): Promise<void> {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const missing = templates.filter((t) => !cachedThumbnails.has(t.id));
  if (!missing.length) return;

  let renderer: THREE.WebGLRenderer | null = null;
  let pmrem: THREE.PMREMGenerator | null = null;
  let envTarget: THREE.WebGLRenderTarget | null = null;

  try {
    const canvas = document.createElement('canvas');
    canvas.width = THUMB_WIDTH;
    canvas.height = THUMB_HEIGHT;
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
      powerPreference: 'default',
    });
    renderer.setPixelRatio(1);
    renderer.setSize(THUMB_WIDTH, THUMB_HEIGHT, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;

    const scene = new THREE.Scene();
    scene.background = null;

    pmrem = new THREE.PMREMGenerator(renderer);
    const rawEnv = buildEnvironmentPresetTexture('studio-original');
    envTarget = pmrem.fromEquirectangular(rawEnv);
    rawEnv.dispose();
    scene.environment = envTarget.texture;
    scene.environmentIntensity = 0.75;

    const hemi = new THREE.HemisphereLight('#ffffff', '#d8dce3', 0.95);
    const key = new THREE.DirectionalLight('#fffdf8', 1.45);
    key.position.set(1.5, 2.0, 2.4);
    const rim = new THREE.DirectionalLight('#eef4ff', 0.65);
    rim.position.set(-1.8, 1.3, -1.2);
    const fill = new THREE.DirectionalLight('#f4f7ff', 0.25);
    fill.position.set(-1.4, 0.7, 1.8);
    scene.add(hemi, key, rim, fill);

    const camera = new THREE.PerspectiveCamera(26, THUMB_WIDTH / THUMB_HEIGHT, 0.05, 20);

    for (const tpl of missing) {
      const params = resolveApparelThumbnailParams(tpl);
      const isDarkGarment = getHexLuma(params.baseColor) < 0.28;
      // Sculpt dark garments (e.g. #1d1e22 Jet Black) with stronger 3-point softbox lighting so
      // authentic cloth folds, drop-shoulder drape & ribbed collar pop cleanly on the white card well!
      scene.environmentIntensity = isDarkGarment ? 1.05 : 0.75;
      hemi.intensity = isDarkGarment ? 1.25 : 0.95;
      key.intensity = isDarkGarment ? 2.25 : 1.45;
      rim.intensity = isDarkGarment ? 1.35 : 0.65;
      fill.intensity = isDarkGarment ? 0.65 : 0.25;

      const mats = createApparelMaterialSet(params);
      mats.sync(params, getFabricPreset(params.fabricPresetId));

      let rigRoot: THREE.Group;
      let rigBox: THREE.Box3;
      let disposeRig: () => void;

      if (tpl.modelSrc) {
        const asset = await loadStudioGarmentAsset(tpl.modelSrc);
        const sRig = buildStudioTShirtRig(asset, params, mats);
        rigRoot = sRig.root;
        rigBox = sRig.getBounds();
        disposeRig = () => sRig.dispose();
      } else {
        const pRig = buildParametricTShirtRig(params, mats, { interactive: false });
        rigRoot = pRig.root;
        rigBox = pRig.bounds.clone();
        disposeRig = () => pRig.dispose();
      }

      scene.add(rigRoot);
      rigBox.min.y = GARMENT_FLOOR_HOVER_M;
      fitCameraToBox(camera, rigBox, 14, 6, 0.87);
      renderer.render(scene, camera);

      const blob = await new Promise<Blob | null>((resolve) => {
        canvas.toBlob((b) => resolve(b), 'image/webp', 0.94);
      });
      if (blob) {
        const url = URL.createObjectURL(blob);
        cachedThumbnails.set(tpl.id, url);
        notifyListeners(templates);
      }

      rigRoot.removeFromParent();
      disposeRig();
      mats.dispose();
    }
  } catch {
    // Gracefully skip if WebGL context unavailable
  } finally {
    envTarget?.dispose();
    pmrem?.dispose();
    renderer?.dispose();
  }
}

export function subscribeApparelTemplateThumbnails(
  listener: (snapshot: Record<string, string>) => void,
  templates: readonly GarmentTemplateDefinition[] = APPAREL_TEMPLATES,
): () => void {
  listeners.add(listener);
  listener(getCachedApparelThumbnails(templates));
  if (!activeRun) {
    activeRun = renderAllApparelThumbnails(templates).finally(() => {
      activeRun = null;
    });
  }
  return () => {
    listeners.delete(listener);
  };
}
