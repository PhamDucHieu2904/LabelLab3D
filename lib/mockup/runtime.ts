import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { EXRLoader } from 'three/examples/jsm/loaders/EXRLoader.js';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { OutputShader } from 'three/examples/jsm/shaders/OutputShader.js';
import { publicUrl } from '../public-url';
import { assetUrl, DEFAULT_VIEWER_PRESENTATION, type ProductAppearance, type ProductAsset } from '../viewer-config';
import { disposeProduct } from '../viewer/appearance';
import type { LiveMaterialOverrides } from '../viewer/material-adjustments';
import { createPooledAppearanceHandle, type PooledAppearanceHandle } from '../viewer/pooled-appearance';
import { createResourcePrefetcher } from '../viewer/resource-prefetch';
import { fetchModelArrayBuffer } from '../viewer/model-prefetch';
import { createDaylightEnvironment } from '../viewer/environment';
import { createProductHitRegion, hitVisibleProduct, visibleProductGestureMeshes } from '../viewer/product-hit-region';
import { renderBottleScene } from '../viewer/bottle-materials';
import { getSurfaceDecalSlot } from '../viewer/surface-decals';
import { createEnergyDrinkBubbles, type EnergyBubbleEffect } from '../viewer/energy-bubbles';
import { setBottleBackdrop } from '../viewer/bottle-backdrop';
import { setBasilHighBackdrop } from '../viewer/basil-bottle-materials';
import { isBasilHighAsset, basilHighPresentation } from '../viewer/basil-presentation';
import { authoredMockupCameraFrame, dollyZoomDistanceForFov, fitMockupCamera, mockupCameraDirection, mockupOrbitBounds, mockupShowcaseBounds, normalizeMockupAspect } from './camera';
import { STUDIO_CAMERA_SMOOTH_TIME, studioCameraDestination, smoothDamp, smoothDampAngle, type StudioCameraPresetId } from './camera-presets';
import { updateMockupProductDepthRange } from './depth-range';
import {
  buildEnvironmentPresetTexture,
  getStudioEnvironmentPreset,
  normalizeEnvironmentPresetId,
  sanitizeSpotLightConfig,
  type EnvironmentPresetId,
  type StudioSpotLightConfig,
} from './environment-presets';
import { MOCKUP_FOCAL_FOV } from './focal-length';
import { centeredMockupCrop, createMockupCaptureGate, createMockupTiles, encodeMockupCanvasPng, flipMockupPixels, mockupAbortError, mockupCaptureSize } from './capture';
import { disposeMockupDetachedTextures, neutralizeMockupLabelArtwork } from './appearance';
import { createBasilNeckExport } from './basil-neck-export';
import { createRefractiveBackdrop, type RefractiveBackdropRegion } from './refractive-backdrop';
import { createExportRefractionSession } from './export-refraction';
import { createRefractionAtlas, projectedRefractionRect } from './refraction-atlas';
import { mockupModelKey, mockupSelectionKey } from './selection';
import { applyCupLidHoleSize, applyCupLidVisibility, applyCupSleeveVisibility, morphPaperCupScene } from '../labellab/paper-cup-morph';
import { morphBoxPouchScene } from '../labellab/box-pouch-morph';
import { isBoxPouchModel } from '../labellab/box-pouches';
import { createStudioGround } from '../labellab/studio-ground';
import { measureProductBounds } from '../viewer/framing';
import { renderPaperBackingCapture, disposePaperBackingCapture } from '../viewer/paper-backing-capture';
import { awaitParallelShaderCompile, prewarmAllStudioShaders } from './shader-prewarmer';
import {
  classifySceneWeight,
  detectHardwareTier,
  loadWebglSafeMode,
  markWebglSafeMode,
  parseQualityPreference,
  resolveQualityBudget,
  stepTierDown,
  type QualityPreference,
  type QualityTier,
} from './quality-tier';
import {
  computeHaltonJitterPx,
  computeSoftboxKeyLightPosition,
  resolveSoftboxSampleCount,
} from './progressive-softbox';
import type { InteractivePickTarget, MockupAnimation, MockupBackdropPainter, MockupBackground, MockupCameraPreset, MockupFocalPreset, MockupRuntime, MockupRuntimeOptions, MockupRenderPreviewOptions, MockupStatus, ProceduralSubject } from './contracts';

type LoadedModel = {
  root: THREE.Group; content: THREE.Group; asset: ProductAsset; key: string;
  bounds: THREE.Box3; radius: number; pool: PooledAppearanceHandle;
  simplifiedOptics: boolean;
  recent: (ProductAppearance | undefined)[];
  committedAppearance?: ProductAppearance;
  detachedTextures: Set<THREE.Texture>;
  bubbles?: EnergyBubbleEffect;
};
const modelKey = mockupModelKey;
const safeColor = (color: string | undefined, fallback: string) => color && /^#[0-9a-f]{6}$/i.test(color) ? color : fallback;
type GpuTier = 'discrete' | 'integrated' | 'software';
const cachedEnvironmentData = new Map<string, Promise<THREE.DataTexture>>();
const resolvedEnvironmentData = new Map<string, THREE.DataTexture>();

function readRendererString(renderer: THREE.WebGLRenderer): string {
  try {
    const gl = renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER) ?? '');
  } catch {
    return '';
  }
}

function detectGpuTier(renderer: THREE.WebGLRenderer): GpuTier {
  try {
    const name = readRendererString(renderer);
    if (/swiftshader|llvmpipe|lavapipe|virgl|software|microsoft basic render|warp|subzero/i.test(name)) return 'software';
    if (/nvidia|geforce|rtx|gtx|quadro|radeon\s+rx|radeon\s+pro|arc\(tm\)|intel.*arc/i.test(name)) return 'discrete';
    if (/intel|uhd|iris|hd graphics|radeon\(tm\)\s*graphics|vega|mali|adreno|powervr/i.test(name)) return 'integrated';
    // Apple Silicon and unknown modern GPUs default to discrete-like live budget unless slow frames trigger fallback.
    return renderer.capabilities.maxTextureSize < 4096 ? 'integrated' : 'discrete';
  } catch {
    return 'integrated';
  }
}

function createMockupRenderer(preferSafeOrder = false): THREE.WebGLRenderer {
  // Three logs a console.error before throwing when Chromium has disabled or
  // restricted a GPU adapter. Suppress intermediate fallback noise while trying
  // safer WebGL attributes, and only surface an error if every attempt fails.
  const previousError = console.error;
  console.error = (...args: unknown[]) => {
    const first = args[0];
    if (
      typeof first === 'string' &&
      (first.startsWith('THREE.WebGLRenderer: A WebGL context could not be created.') ||
        first.startsWith('THREE.WebGLRenderer: Error creating WebGL context.'))
    ) {
      return;
    }
    previousError(...args);
  };
  try {
    // Prefer discrete GPU on normal dual-GPU laptops, but after a WebGL context
    // loss (Safe Mode) try low-power / default first to avoid re-triggering a
    // crashed GPU path. Stencil buffer is never used and omitting it also trims
    // Three's internal transmissionRenderTarget memory on constrained GPUs.
    const order: readonly WebGLPowerPreference[] = preferSafeOrder
      ? ['low-power', 'default', 'high-performance']
      : ['high-performance', 'default', 'low-power'];
    let lastError: unknown;
    for (const powerPreference of order) {
      try {
        return new THREE.WebGLRenderer({
          alpha: true,
          antialias: false,
          stencil: false,
          premultipliedAlpha: false,
          powerPreference,
          failIfMajorPerformanceCaveat: false,
        });
      } catch (error) {
        lastError = error;
      }
    }
    // Last-resort minimal context configuration for drivers that reject explicit
    // powerPreference or premultipliedAlpha flags.
    try {
      return new THREE.WebGLRenderer({
        alpha: true,
        antialias: false,
        depth: true,
        stencil: false,
        failIfMajorPerformanceCaveat: false,
      });
    } catch (error) {
      lastError = error;
    }
    previousError('THREE.WebGLRenderer: Failed to create WebGL context across all fallback profiles.', lastError);
    throw lastError;
  } finally {
    console.error = previousError;
  }
}
const abortable = <T>(promise: Promise<T>, signal: AbortSignal, timeoutMs: number): Promise<T> => new Promise((resolve, reject) => {
  const abort = () => finish(undefined, mockupAbortError());
  const timer = setTimeout(() => finish(undefined, new Error('3D operation timed out')), timeoutMs);
  let done = false;
  function finish(value?: T, error?: unknown) {
    if (done) return;
    done = true; clearTimeout(timer); signal.removeEventListener('abort', abort);
    if (error) reject(error); else resolve(value as T);
  }
  signal.addEventListener('abort', abort, { once: true });
  if (signal.aborted) abort();
  promise.then(value => finish(value), error => finish(undefined, error));
});

/**
 * Studio owns its camera and motion. Shared appearance/environment modules own
 * their resources. Showcase shares the homepage pose/input without its decorations.
 */
export function createMockupRuntime(host: HTMLDivElement, options: MockupRuntimeOptions): MockupRuntime {
  let settings = DEFAULT_VIEWER_PRESENTATION;
  const mobile = window.matchMedia('(max-width: 760px)').matches;
  const capacity = mobile ? 3 : 5;
  let safeMode = loadWebglSafeMode();
  const renderer = createMockupRenderer(safeMode);
  const gpuTier = detectGpuTier(renderer);
  const effectiveMaxSamples = gpuTier === 'software' ? 0 : renderer.capabilities.maxSamples;
  const linearType = gpuTier !== 'software' && renderer.extensions.has('EXT_color_buffer_float')
    ? THREE.HalfFloatType
    : THREE.UnsignedByteType;
  const detectedTier: QualityTier = detectHardwareTier({
    rendererName: readRendererString(renderer),
    maxTextureSize: renderer.capabilities.maxTextureSize,
    maxSamples: effectiveMaxSamples,
    hardwareConcurrency: typeof navigator !== 'undefined' ? (navigator.hardwareConcurrency || 4) : 4,
    deviceMemoryGb: typeof navigator !== 'undefined' ? (navigator as Navigator & { deviceMemory?: number }).deviceMemory : undefined,
    isMobile: mobile,
    supportsHalfFloat: linearType === THREE.HalfFloatType,
  });
  let qualityPreference: QualityPreference = parseQualityPreference(options.qualityPreference);
  let autoCalibratedTier: QualityTier = safeMode ? 'low' : detectedTier;
  host.dataset.mockupQuality = linearType === THREE.HalfFloatType ? 'standard' : 'compatible';
  host.dataset.gpuTier = gpuTier;
  host.dataset.detectedQualityTier = detectedTier;
  host.dataset.webglSafeMode = String(safeMode);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = settings.exposure;
  renderer.setClearColor('#000000', 0);
  renderer.autoClear = true;
  // Soft shadow maps are enabled selectively for procedural Packaging CAD subjects
  // with manual dirty-flag caching (0 ms GPU shadow cost while orbiting camera).
  renderer.shadowMap.enabled = false;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  const canvas = renderer.domElement;
  canvas.setAttribute('aria-hidden', 'true');
  Object.assign(canvas.style, { width: '100%', height: '100%', display: 'block', cursor: 'grab' });
  host.appendChild(canvas);
  const scene = new THREE.Scene();
  const initialTier: QualityTier = qualityPreference === 'auto' ? autoCalibratedTier : qualityPreference;
  const initialBudget = resolveQualityBudget(initialTier, 'medium', effectiveMaxSamples);
  scene.userData.opticalMaxBounces = initialBudget.opticalBounces;
  scene.userData.paperBackingScale = initialBudget.paperBackingScale;
  renderer.transmissionResolutionScale = initialBudget.transmissionScale;
  const studioGround = createStudioGround(scene);
  let sceneMode: 'website' | 'studio' = 'website';
  let websiteBackground: MockupBackground = { type: 'white' };
  const camera = new THREE.PerspectiveCamera(30, 1, 0.0001, 100);
  camera.zoom = Number.isFinite(options.displayScale)
    ? THREE.MathUtils.clamp(options.displayScale!, 0.5, 2) : 1;
  camera.updateProjectionMatrix();
  camera.position.set(0, 0.01, 0.4);
  // Three caches transmission buffers per camera ID; reuse one export camera
  // so repeated PNG captures do not retain another full-size buffer each time.
  const captureCamera = camera.clone();
  const thumbnailCamera = camera.clone();
  const thumbnailScratch = document.createElement('canvas');
  let thumbnailCanvas: HTMLCanvasElement | null = null;
  let thumbnailOptions: MockupRenderPreviewOptions = {};
  let thumbnailLinear: THREE.WebGLRenderTarget | null = null;
  let thumbnailOutput: THREE.WebGLRenderTarget | null = null;
  let thumbnailAt = -Infinity;
  const product = new THREE.Group(); scene.add(product);
  const hitRegion = createProductHitRegion(host);
  const rest = new THREE.Quaternion().setFromEuler(new THREE.Euler(...settings.pose, 'YXZ'));
  const pose = new THREE.Quaternion(), targetPose = new THREE.Quaternion();
  const spin = new THREE.Quaternion(), dragStep = new THREE.Quaternion(), candidatePose = new THREE.Quaternion();
  const yawAxis = new THREE.Vector3(0, 1, 0), dragAxis = new THREE.Vector3(), up = new THREE.Vector3();
  const raycaster = new THREE.Raycaster(), pointer = new THREE.Vector2();
  const pointers = new Map<number, { x: number; y: number }>();
  let showcasePinchDist = 0;
  let dragging = false, orbitDragging = false, motionTime = 0, lastInputAt = -Infinity, returnElapsed = 0;
  let returnFrom: THREE.Quaternion | null = null;
  let activeHoverTarget: InteractivePickTarget | null = null;
  let clickCandidate: { pointerId: number; startX: number; startY: number; startTime: number; moved: boolean } | null = null;
  let hoverRaf = 0;
  let hoverPendingCoords: { x: number; y: number } | null = null;
  const singleLabelHoverTint = new THREE.Color('#2563eb');
  const savedSingleLabelMaterials = new Map<THREE.MeshStandardMaterial, { color: THREE.Color; emissive: THREE.Color; emissiveIntensity: number }>();
  const interactivePickingEnabled = Boolean(options.onHoverTarget || options.onPickTarget);
  const fullTouchViewport = options.enableWheelZoom !== false;
  const controls = new OrbitControls(camera, canvas);
  controls.enablePan = false;
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minPolarAngle = 0.04; controls.maxPolarAngle = Math.PI - 0.04;
  controls.rotateSpeed = 0.65; controls.zoomSpeed = 0.8;
  controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
  // Full interactive 3D viewports (Studio & Share Viewer) own 1-finger orbit & 2-finger pinch-zoom
  // so mobile browsers never hijack them for pull-to-refresh or page zoom.
  // Scrollable embeds (`enableWheelZoom: false`) keep page scrolling & browser pinch zoom intact.
  canvas.style.touchAction = fullTouchViewport ? 'none' : 'pan-y pinch-zoom';
  host.style.touchAction = fullTouchViewport ? 'none' : '';
  const lights = settings.lights.map(light => {
    const result = light.type === 'hemisphere' ? new THREE.HemisphereLight(light.color, light.groundColor, light.intensity)
      : new THREE.DirectionalLight(light.color, light.intensity);
    scene.add(result);
    if (result instanceof THREE.DirectionalLight) scene.add(result.target);
    return result;
  });
  const shadowKeyLight = lights[0] instanceof THREE.DirectionalLight ? lights[0] : null;
  const shadowFillLight = lights[1] instanceof THREE.DirectionalLight ? lights[1] : null;
  const shadowHemiLight = lights[2] instanceof THREE.HemisphereLight ? lights[2] : null;
  // Optional user-controlled Studio Spotlight + paired LTC RectAreaLight softbox face.
  // The RectAreaLight gives a true physical area specular reflection on horizontal metallic
  // lids/caps (lifting dark EXR tops into bright brushed silver) with scale-invariant solid angle!
  RectAreaLightUniformsLib.init();
  let spotLightConfig: StudioSpotLightConfig = sanitizeSpotLightConfig(options.spotLight);
  const studioSpotLight = new THREE.SpotLight('#ffffff', 0, 0, THREE.MathUtils.degToRad(36), spotLightConfig.softness, 0);
  studioSpotLight.visible = false;
  scene.add(studioSpotLight);
  scene.add(studioSpotLight.target);
  const studioAreaLight = new THREE.RectAreaLight('#ffffff', 0, 0.35, 0.35);
  studioAreaLight.visible = false;
  scene.add(studioAreaLight);
  let shadowMapDirty = false;
  let currentShadowMapSize = 0;
  const shadowKeyBasePosition = new THREE.Vector3();
  const shadowKeyBaseTarget = new THREE.Vector3();
  let shadowKeyBaseRadius = 0.1;
  let softboxLightDisplaced = false;
  let softboxRaf = 0;
  let softboxActive = false;
  let softboxSampleIndex = 0;
  let softboxTargetSamples = 0;
  let softboxAccumLinear: THREE.WebGLRenderTarget | null = null;
  let softboxAccumMatte: THREE.WebGLRenderTarget | null = null;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const draco = new DRACOLoader().setDecoderPath(publicUrl(settings.decoders.dracoPath)).setWorkerLimit(gpuTier === 'software' ? 1 : 2);
  const basis = new KTX2Loader().setTranscoderPath(publicUrl(settings.decoders.basisPath)).setWorkerLimit(1).detectSupport(renderer);
  const loader = new GLTFLoader().setDRACOLoader(draco).setKTX2Loader(basis).setMeshoptDecoder(MeshoptDecoder);
  const captureGate = createMockupCaptureGate();
  const prefetch = createResourcePrefetcher({ maxCandidates: capacity, onDiagnostics(value) {
    host.dataset.prefetchFiles = String(value.entries); host.dataset.prefetchBytes = String(value.bytes);
  } });
  prefetch.setEnabled(false);
  let disposed = false;
  let contextLost = false;
  let visible = true;
  let pausedAt: number | null = null;
  let revision = 0;
  let readyRevision = -1;
  let active: LoadedModel | null = null;
  let procedural: { subject: ProceduralSubject; bounds: THREE.Box3; radius: number } | null = null;
  const cachedModels: LoadedModel[] = [];
  const maxCachedModels = mobile ? 2 : 12;
  let lastBackgroundSig = '';
  const currentSubjectBounds = () => procedural?.bounds ?? active?.bounds ?? null;
  const currentSubjectRadius = () => procedural?.radius ?? active?.radius ?? 0;
  const hasSubject = () => Boolean(active || procedural);
  const syncGroundToSubject = () => {
    const bounds = currentSubjectBounds();
    if (!bounds) return;
    studioGround.setFloorY(bounds.min.y);
    const footprint = procedural?.subject.getContactFootprint?.();
    if (footprint) {
      studioGround.setContactFootprint(footprint.width, footprint.depth, footprint.shape);
    } else {
      studioGround.setRadius(currentSubjectRadius());
    }
  };
  const resolvePackagingShadowSize = (forceSize?: number) => {
    const cap = Math.min(2048, renderer.capabilities.maxTextureSize || 1024);
    if (forceSize) return Math.min(cap, forceSize);
    const tier = effectiveQualityTier();
    if (tier === 'low') return Math.min(cap, 512);
    if (tier === 'medium') return Math.min(cap, 1024);
    return Math.min(cap, 2048);
  };
  const syncStudioSpotLight = () => {
    if (!spotLightConfig.enabled || spotLightConfig.intensity <= 0.001) {
      studioSpotLight.visible = false;
      studioSpotLight.intensity = 0;
      studioAreaLight.visible = false;
      studioAreaLight.intensity = 0;
      return;
    }
    const bounds = currentSubjectBounds();
    const radius = Math.max(0.04, currentSubjectRadius() || 0.12);
    const center = bounds ? bounds.getCenter(new THREE.Vector3()) : new THREE.Vector3(0, 0, 0);
    const az = THREE.MathUtils.degToRad(spotLightConfig.azimuthDeg);
    const el = THREE.MathUtils.degToRad(spotLightConfig.elevationDeg);
    const dirX = Math.sin(az) * Math.cos(el);
    const dirY = Math.sin(el);
    const dirZ = Math.cos(az) * Math.cos(el);
    const targetY = center.y + radius * 0.16;

    const spotDist = radius * 4.2;
    studioSpotLight.color.set(spotLightConfig.color);
    studioSpotLight.intensity = spotLightConfig.intensity * 0.85;
    studioSpotLight.angle = THREE.MathUtils.degToRad(36);
    studioSpotLight.penumbra = spotLightConfig.softness;
    studioSpotLight.decay = 0;
    studioSpotLight.distance = 0;
    studioSpotLight.position.set(
      center.x + dirX * spotDist,
      center.y + dirY * spotDist,
      center.z + dirZ * spotDist,
    );
    studioSpotLight.target.position.set(center.x, targetY, center.z);
    studioSpotLight.target.updateMatrixWorld();
    studioSpotLight.visible = true;

    // Scale-invariant LTC area light colocated on the spotlight boom for real broad metallic reflections.
    const areaDist = radius * 2.85;
    studioAreaLight.color.set(spotLightConfig.color);
    studioAreaLight.width = radius * 4.6;
    studioAreaLight.height = radius * 3.8;
    studioAreaLight.intensity = spotLightConfig.intensity * 1.45;
    studioAreaLight.position.set(
      center.x + dirX * areaDist,
      center.y + dirY * areaDist,
      center.z + dirZ * areaDist,
    );
    studioAreaLight.lookAt(center.x, targetY, center.z);
    studioAreaLight.visible = true;
  };
  const syncProceduralStudioLighting = (forceShadowSize?: number) => {
    syncStudioSpotLight();
    const isPackaging = Boolean(procedural && !active);
    const usingPresetEnv = settings === DEFAULT_VIEWER_PRESENTATION;
    const activeEnvPreset = getStudioEnvironmentPreset(environmentPresetId);
    if (!isPackaging) {
      renderer.shadowMap.enabled = false;
      if (shadowKeyLight) shadowKeyLight.castShadow = false;
      studioGround.setDynamicShadowActive(false);
      lights.forEach((light, index) => {
        const cfg = settings.lights[index];
        if (!cfg) return;
        light.color.set(cfg.color);
        light.intensity = cfg.intensity;
        if (light instanceof THREE.HemisphereLight && cfg.groundColor) {
          light.groundColor.set(cfg.groundColor);
        }
        if (light instanceof THREE.DirectionalLight) light.target.position.set(0, 0, 0);
      });
      scene.environmentIntensity = usingPresetEnv ? activeEnvPreset.intensity : settings.environment.intensity;
      shadowMapDirty = false;
      return;
    }

    const bounds = procedural!.bounds;
    const radius = Math.max(0.003, procedural!.radius);
    const center = bounds.getCenter(new THREE.Vector3());

    renderer.shadowMap.enabled = true;
    studioGround.setDynamicShadowActive(true);
    scene.environmentIntensity = usingPresetEnv ? activeEnvPreset.packagingIntensity : 0.68;

    if (shadowKeyLight) {
      shadowKeyLight.color.set('#fffdf8');
      shadowKeyLight.intensity = 1.42;
      shadowKeyLight.castShadow = true;
      shadowKeyLight.position.set(
        center.x + radius * 2.15,
        center.y + radius * 3.55,
        center.z + radius * 2.45,
      );
      shadowKeyLight.target.position.copy(center);
      shadowKeyLight.target.updateMatrixWorld();
      shadowKeyBasePosition.copy(shadowKeyLight.position);
      shadowKeyBaseTarget.copy(center);
      shadowKeyBaseRadius = radius;
      softboxLightDisplaced = false;

      const nextSize = resolvePackagingShadowSize(forceShadowSize);
      if (nextSize !== currentShadowMapSize) {
        currentShadowMapSize = nextSize;
        shadowKeyLight.shadow.mapSize.set(nextSize, nextSize);
        shadowKeyLight.shadow.map?.dispose();
        shadowKeyLight.shadow.map = null;
      }

      const extent = Math.max(radius * 1.68, 0.012);
      const dist = shadowKeyLight.position.distanceTo(center);
      const cam = shadowKeyLight.shadow.camera;
      cam.left = -extent;
      cam.right = extent;
      cam.top = extent;
      cam.bottom = -extent;
      cam.near = Math.max(0.001, dist - radius * 2.4);
      cam.far = dist + radius * 3.6;
      cam.updateProjectionMatrix();

      shadowKeyLight.shadow.bias = -0.00018;
      shadowKeyLight.shadow.normalBias = Math.max(0.00008, radius * 0.0022);
      shadowKeyLight.shadow.radius = 4.2;
    }

    if (shadowFillLight) {
      shadowFillLight.color.set('#ecf3ff');
      shadowFillLight.intensity = 0.44;
      shadowFillLight.position.set(
        center.x - radius * 3.0,
        center.y + radius * 2.0,
        center.z + radius * 2.1,
      );
      shadowFillLight.target.position.copy(center);
      shadowFillLight.target.updateMatrixWorld();
    }

    if (shadowHemiLight) {
      shadowHemiLight.color.set('#ffffff');
      shadowHemiLight.groundColor.set('#d4cfc7');
      shadowHemiLight.intensity = 0.34;
      shadowHemiLight.position.set(center.x, center.y + radius * 3, center.z);
    }

    shadowMapDirty = true;
  };
  const candidates = new Set<LoadedModel>();
  const discarded = new WeakSet<LoadedModel>();
  let desired: { asset: ProductAsset; appearance?: ProductAppearance; frontYaw: number } | null = null;
  let queuedSelection: { asset: ProductAsset; appearance?: ProductAppearance; frontYaw: number } | null = null;
  let desiredKey = '';
  let materialOverrides: LiveMaterialOverrides = {};
  let request: AbortController | null = null;
  let exportAbort: AbortController | null = null;
  let aspect = 1;
  let fitDistance = 0.4;
  let animation: MockupAnimation = { mode: 'off', speed: 1, playing: false };
  let focal: MockupFocalPreset = 'standard';
  let cameraTransition: {
    fromPosition: THREE.Vector3;
    fromTarget: THREE.Vector3;
    toPosition: THREE.Vector3;
    toTarget: THREE.Vector3;
    fromFov: number;
    toFov: number;
    startedAt: number;
    duration: number;
    authored?: {
      yaw: number; pitch: number; distance: number;
      toYaw: number; toPitch: number;
      yawVelocity: number; pitchVelocity: number; distanceVelocity: number; fovVelocity: number;
      targetVelocity: THREE.Vector3;
    };
  } | null = null;
  const panInput = new THREE.Vector2(0, 0);
  const panVelocity = new THREE.Vector2(0, 0);
  const PAN_SPEED_SCREEN_HEIGHTS_PER_SEC = 0.55;
  const PAN_ACCEL_RATE = 24;
  const orbitInput = new THREE.Vector2(0, 0);
  const orbitVelocity = new THREE.Vector2(0, 0);
  const ORBIT_SPEED_RAD_PER_SEC = 1.65;
  const ORBIT_ACCEL_RATE = 22;
  const FOV_MIN_DEG = 10;
  const FOV_MAX_DEG = 90;
  const FOV_SPEED_DEG_PER_SEC = 28;
  const FOV_ACCEL_RATE = 20;
  const FOV_TARGET_SMOOTH_RATE = 18;
  let fovInput = 0;
  let fovVelocity = 0;
  let fovTarget: number | null = null;
  let raf = 0;
  let dirty = true;
  let lastTime = performance.now();
  let lastDraw = 0;
  let environmentPresetId: EnvironmentPresetId = normalizeEnvironmentPresetId(options.environmentPreset);
  const presetPmremCache = new Map<EnvironmentPresetId, THREE.WebGLRenderTarget>();
  let environmentTarget: THREE.WebGLRenderTarget | null = null;
  let environmentRevision = 0;
  let previewTarget: THREE.WebGLRenderTarget | null = null;
  let previewTargetSamples = -1;
  let idlePreviewTarget: THREE.WebGLRenderTarget | null = null;
  let idlePreviewTargetSamples = -1;
  let idleRefineTimer: number | null = null;
  let studioMatteTarget: THREE.WebGLRenderTarget | null = null;
  let statusPhase: MockupStatus['phase'] = 'loading-model';
  let renderFrames = 0;
  let lastFrameMs = 0;
  let diagnosticsAt = 0;
  const warmedTextures = new WeakSet<THREE.Texture>();

  // Preview and PNG share one output stage. Scene radiance is linear half float;
  // this final stage applies the runtime's exact tone map and sRGB transfer once.
  // MSAA resolves transparent edges as premultiplied radiance, so unpremultiply
  // before nonlinear tone/color transforms, then compose the chosen background.
  const outputUniforms = {
    ...THREE.UniformsUtils.clone(OutputShader.uniforms),
    backgroundTop: { value: new THREE.Color('#ffffff') },
    backgroundBottom: { value: new THREE.Color('#ffffff') },
    backgroundAlpha: { value: 1 },
    accumInvCount: { value: 1 },
    outputRegion: { value: new THREE.Vector4(0, 0, 1, 1) },
    studioMatte: { value: null as THREE.Texture | null },
    studioMatteEnabled: { value: 0 },
    basilNeckEnabled: { value: 0 },
    basilNeckRadiance: { value: null as THREE.Texture | null },
    basilNeckCoverage: { value: null as THREE.Texture | null },
  };
  const outputMaterial = new THREE.RawShaderMaterial({
    name: 'Mockup PNG output', uniforms: outputUniforms,
    vertexShader: OutputShader.vertexShader,
    fragmentShader: OutputShader.fragmentShader
      .replace('uniform sampler2D tDiffuse;', 'uniform sampler2D tDiffuse;\nuniform sampler2D studioMatte;\nuniform float studioMatteEnabled;\nuniform float accumInvCount;\nuniform vec3 backgroundTop;\nuniform vec3 backgroundBottom;\nuniform float backgroundAlpha;\nuniform vec4 outputRegion;\nuniform float basilNeckEnabled;\nuniform sampler2D basilNeckRadiance;\nuniform sampler2D basilNeckCoverage;')
      .replace('gl_FragColor = texture2D( tDiffuse, vUv );', 'gl_FragColor = texture2D( tDiffuse, vUv ) * accumInvCount;\nif (gl_FragColor.a > 0.00001) gl_FragColor.rgb /= gl_FragColor.a; else gl_FragColor.rgb = vec3(0.0);')
      .replace('// color space', `
        // GlassNeckExportScope: tone radiance first, then reserve its alpha
        // carrier and replace only the visible neck mask in premultiplied space.
        if (basilNeckEnabled > .5) {
          vec4 neck = texture2D(basilNeckRadiance, vUv);
          vec3 radiance = ACESFilmicToneMapping(neck.rgb);
          float carrier = clamp(max(neck.a, max(max(radiance.r, radiance.g), radiance.b)), 0.0, 1.0);
          vec3 mask = texture2D(basilNeckCoverage, vUv).rgb;
          float coverage = clamp(max(max(mask.r, mask.g), mask.b), 0.0, 1.0);
          if (coverage > 1.0 / 255.0) {
            float alpha = mix(gl_FragColor.a, carrier, coverage);
            vec3 premultiplied = mix(gl_FragColor.rgb * gl_FragColor.a, radiance, coverage);
            gl_FragColor = vec4(alpha > .00001 ? premultiplied / alpha : vec3(0.0), alpha);
          }
        }
        // color space`)
      .replace(/\}\s*$/, '\nvec3 backdrop = studioMatteEnabled > .5 ? texture2D(studioMatte, vUv).rgb * accumInvCount : mix(backgroundBottom, backgroundTop, outputRegion.y + vUv.y * outputRegion.w);\n#ifdef SRGB_TRANSFER\nbackdrop = sRGBTransferOETF(vec4(backdrop, 1.0)).rgb;\n#endif\nif (backgroundAlpha > 0.5) { gl_FragColor.rgb = mix(backdrop, gl_FragColor.rgb, gl_FragColor.a); gl_FragColor.a = 1.0; }\n}'),
    defines: { NEUTRAL_TONE_MAPPING: '', SRGB_TRANSFER: '' },
    depthTest: false, depthWrite: false, blending: THREE.NoBlending,
  });
  const outputQuad = new FullScreenQuad(outputMaterial);
  const accumUniforms = { tSrc: { value: null as THREE.Texture | null } };
  const accumMaterial = new THREE.RawShaderMaterial({
    name: 'Progressive Softbox Accumulator',
    uniforms: accumUniforms,
    vertexShader: OutputShader.vertexShader,
    fragmentShader: `
      precision highp float;
      uniform sampler2D tSrc;
      varying vec2 vUv;
      void main() {
        gl_FragColor = texture2D(tSrc, vUv);
      }
    `,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
    blendEquationAlpha: THREE.AddEquation,
    blendSrcAlpha: THREE.OneFactor,
    blendDstAlpha: THREE.OneFactor,
  });
  const accumQuad = new FullScreenQuad(accumMaterial);
  const neckExport = createBasilNeckExport(renderer);
  // Live refraction backdrop is blurred behind curved glass/liquid: 384px at ~8Hz
  // avoids 60Hz DOM reflows + 2.3MB/frame texture uploads while exports stay 1536px.
  const previewBackdrop = createRefractiveBackdrop(384, 120);
  const thumbnailBackdrop = createRefractiveBackdrop(256, 200);
  const captureBackdrop = createRefractiveBackdrop(1536, 0);
  let adaptiveScale = 1;
  let slowFrameStreak = 0;
  let thumbnailBusy = false;
  let frozenCaptureBackdrop: THREE.Texture | null = null;
  const captureBackdropRegion = new THREE.Vector4();
  const sampleDiagnostics = () => {
    host.dataset.renderFrames = String(renderFrames); host.dataset.frameMs = lastFrameMs.toFixed(2);
    host.dataset.cameraNear = String(camera.near); host.dataset.cameraFar = String(camera.far);
    host.dataset.geometryCount = String(renderer.info.memory.geometries); host.dataset.textureCount = String(renderer.info.memory.textures);
    diagnosticsAt = performance.now();
  };
  const emit = (phase: MockupStatus['phase'], error?: MockupStatus['error'], message?: string) => {
    statusPhase = phase; host.dataset.mockupPhase = phase; host.dataset.viewerReady = phase === 'ready' ? 'true' : 'false';
    host.dataset.modelPoolSize = String(Number(Boolean(active)) + cachedModels.length + candidates.size);
    sampleDiagnostics();
    if (!disposed) options.onStatus({ phase, assetId: procedural?.subject.id ?? desired?.asset.id ?? '', appearanceId: desired?.appearance?.id ?? '', selectionKey: desiredKey, revision, hasProduct: hasSubject(), materials: phase === 'ready' ? active?.pool.materialValues?.() : undefined, error, message });
  };
  const isVisible = () => !disposed && !contextLost && visible && !document.hidden && pausedAt === null;
  const isPanning = () => panInput.lengthSq() > 0.0001 || panVelocity.lengthSq() > 0.00001;
  const clearPan = () => { panInput.set(0, 0); panVelocity.set(0, 0); };
  const isOrbitingByKey = () => orbitInput.lengthSq() > 0.0001 || orbitVelocity.lengthSq() > 0.00001;
  const clearOrbit = () => { orbitInput.set(0, 0); orbitVelocity.set(0, 0); };
  const isAdjustingFov = () => {
    if (fovTarget !== null && Math.abs(fovTarget - camera.fov) > 0.005) return true;
    const atMin = camera.fov <= FOV_MIN_DEG + 0.001;
    const atMax = camera.fov >= FOV_MAX_DEG - 0.001;
    if (Math.abs(fovInput) > 0.0001 && ((fovInput < 0 && !atMin) || (fovInput > 0 && !atMax))) return true;
    if (Math.abs(fovVelocity) > 0.0005 && ((fovVelocity < 0 && !atMin) || (fovVelocity > 0 && !atMax))) return true;
    return false;
  };
  const clearFov = () => { fovInput = 0; fovVelocity = 0; fovTarget = null; };
  const moving = () => hasSubject() && !captureGate.busy && (Boolean(cameraTransition)
    || isPanning()
    || isOrbitingByKey()
    || isAdjustingFov()
    || animation.playing && animation.mode !== 'off'
    || animation.mode === 'showcase' && (dragging || Boolean(returnFrom) || pose.angleTo(targetPose) > 0.00001 && Number.isFinite(lastInputAt)));
  const restoreSoftboxKeyLight = () => {
    if (!softboxLightDisplaced) return;
    softboxLightDisplaced = false;
    if (shadowKeyLight) {
      shadowKeyLight.position.copy(shadowKeyBasePosition);
      shadowKeyLight.target.position.copy(shadowKeyBaseTarget);
      shadowKeyLight.target.updateMatrixWorld();
      shadowMapDirty = true;
    }
  };
  const cancelIdleRefine = () => {
    if (idleRefineTimer !== null) {
      clearTimeout(idleRefineTimer);
      idleRefineTimer = null;
    }
    if (softboxRaf) {
      cancelAnimationFrame(softboxRaf);
      softboxRaf = 0;
    }
    if (softboxActive) {
      softboxActive = false;
      softboxSampleIndex = 0;
      softboxTargetSamples = 0;
      camera.clearViewOffset();
      host.dataset.softboxMode = 'interactive';
    }
    restoreSoftboxKeyLight();
  };
  const createAccumTarget = (width: number, height: number) =>
    new THREE.WebGLRenderTarget(width, height, {
      type: linearType,
      format: THREE.RGBAFormat,
      depthBuffer: false,
      stencilBuffer: false,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      generateMipmaps: false,
    });
  const ensureSoftboxAccumTargets = (width: number, height: number) => {
    if (!softboxAccumLinear) softboxAccumLinear = createAccumTarget(width, height);
    else if (softboxAccumLinear.width !== width || softboxAccumLinear.height !== height) {
      softboxAccumLinear.setSize(width, height);
    }
    if (!softboxAccumMatte) softboxAccumMatte = createAccumTarget(width, height);
    else if (softboxAccumMatte.width !== width || softboxAccumMatte.height !== height) {
      softboxAccumMatte.setSize(width, height);
    }
  };
  const addTargetIntoAccum = (src: THREE.Texture, dst: THREE.WebGLRenderTarget) => {
    const prevAutoClear = renderer.autoClear;
    renderer.autoClear = false;
    try {
      accumUniforms.tSrc.value = src;
      renderer.setRenderTarget(dst);
      accumQuad.render(renderer);
    } finally {
      renderer.autoClear = prevAutoClear;
    }
  };
  const requestRender = () => {
    cancelIdleRefine();
    dirty = true;
    if (!raf && isVisible() && !captureGate.busy) raf = requestAnimationFrame(frame);
  };
  const pauseFromInteraction = (manual = true) => {
    const wasPlaying = animation.playing;
    if (animation.mode !== 'showcase') {
      if (wasPlaying) animation = { ...animation, playing: false };
      if (manual || wasPlaying) options.onInteraction?.();
    }
    lastTime = performance.now(); requestRender();
  };
  const createLinearTarget = (width: number, height: number, samples = 0) => new THREE.WebGLRenderTarget(width, height, {
    type: linearType, format: THREE.RGBAFormat, depthBuffer: true,
    samples: Math.min(Math.max(0, samples), effectiveMaxSamples),
  });
  const effectiveQualityTier = (): QualityTier =>
    qualityPreference === 'auto' ? (safeMode ? 'low' : autoCalibratedTier) : qualityPreference;
  const isSimplifiedOptics = (): boolean => safeMode || effectiveQualityTier() === 'low';
  const currentSceneWeight = () => classifySceneWeight(active?.asset, Boolean(procedural && !active));
  const currentQualityBudget = () =>
    resolveQualityBudget(effectiveQualityTier(), currentSceneWeight(), effectiveMaxSamples);
  const reportQuality = () => {
    const budget = currentQualityBudget();
    scene.userData.opticalMaxBounces = budget.opticalBounces;
    scene.userData.paperBackingScale = budget.paperBackingScale;
    renderer.transmissionResolutionScale = budget.transmissionScale;
    host.dataset.qualityPreference = qualityPreference;
    host.dataset.qualityTier = budget.tier;
    host.dataset.sceneWeight = budget.weight;
    host.dataset.simplifiedOptics = String(isSimplifiedOptics());
    host.dataset.webglSafeMode = String(safeMode);
    options.onQualityChange?.({
      preference: qualityPreference,
      detectedTier,
      effectiveTier: budget.tier,
      sceneWeight: budget.weight,
      interactiveMsaa: budget.interactiveMsaa,
      idleMsaa: budget.idleMsaa,
    });
  };
  const resetAdaptiveBudget = () => {
    adaptiveScale = 1;
    slowFrameStreak = 0;
    reportQuality();
  };
  const liveMaxFps = () => {
    const budget = currentQualityBudget();
    if (mobile) return Math.min(30, budget.maxFps);
    return adaptiveScale < 1 ? Math.min(30, budget.maxFps) : budget.maxFps;
  };
  const renderTo = (linear: THREE.WebGLRenderTarget, output: THREE.WebGLRenderTarget | null, view: THREE.PerspectiveCamera, transparent = false,
    backdropSurface = previewBackdrop, paintBackground: MockupBackdropPainter | undefined = options.paintBackground, backdropRegion?: RefractiveBackdropRegion,
    skipOutputPass = false) => {
    outputUniforms.accumInvCount.value = 1;
    const region = outputUniforms.outputRegion.value;
    if (backdropRegion) region.set(backdropRegion.x / backdropRegion.fullWidth,
      (backdropRegion.fullHeight - backdropRegion.y - backdropRegion.height) / backdropRegion.fullHeight,
      backdropRegion.width / backdropRegion.fullWidth, backdropRegion.height / backdropRegion.fullHeight);
    else region.set(0, 0, 1, 1);
    // Each live/thumbnail/export camera needs precision at its current distance,
    // including every frame while an authored preset view is still moving. active.bounds
    // already includes the authored front yaw; only its animated parent remains.
    const subjectBounds = currentSubjectBounds();
    if (subjectBounds) {
      product.updateWorldMatrix(true, false);
      updateMockupProductDepthRange(view, subjectBounds, product.matrixWorld, currentSubjectRadius());
    }
    // Render the display matte separately: white/grid must bypass product HDR
    // exposure and ACES/Neutral curves, including in exported PNGs.
    outputUniforms.studioMatteEnabled.value = 0;
    const previousBackgroundAlpha = outputUniforms.backgroundAlpha.value;
    if (transparent) { outputUniforms.backgroundAlpha.value = 0; studioGround.setVisible(false); }
    const studio = sceneMode === 'studio' && !transparent;
    const background = scene.background;
    const fog = scene.fog;
    if (transparent) { scene.background = null; scene.fog = null; }
    const renderStudioMatte = () => {
      if (!studioMatteTarget) studioMatteTarget = createLinearTarget(linear.width, linear.height);
      else studioMatteTarget.setSize(linear.width, linear.height);
      const previousToneMapping = renderer.toneMapping;
      const productVisible = product.visible;
      const productNear = view.near;
      try {
        studioGround.setVisible(true);
        scene.background = background;
        product.visible = false;
        // The floor extends towards the eye. Give only this separate matte pass
        // its close near plane; the print/glass pass keeps its precise product
        // range. Changing Z clipping leaves camera rays and tile offsets intact.
        view.near = Math.min(productNear, Math.max(0.00001, (currentSubjectRadius() || 0.02) * 0.005));
        if (view.near !== productNear) view.updateProjectionMatrix();
        renderer.toneMapping = THREE.NoToneMapping;
        renderer.shadowMap.needsUpdate = false;
        renderer.setRenderTarget(studioMatteTarget); renderer.clear(); renderer.render(scene, view);
        outputUniforms.studioMatte.value = studioMatteTarget.texture;
        outputUniforms.studioMatteEnabled.value = 1;
      } finally {
        if (view.near !== productNear) { view.near = productNear; view.updateProjectionMatrix(); }
        product.visible = productVisible;
        renderer.toneMapping = previousToneMapping;
      }
      studioGround.setVisible(false);
      scene.background = null;
    };
    const isPackagingShadowPass = Boolean(procedural && !active && renderer.shadowMap.enabled);
    // For refractive bottles/cans, render the studio matte BEFORE the product pass so
    // glass refraction sees the floor. For Packaging CAD, render the product pass FIRST so
    // Three.js natively updates the cached shadow map inside renderer.render(), then render
    // the studio matte so the floor ShadowMaterial immediately reflects the fresh shadow map!
    if (studio && !isPackagingShadowPass) {
      renderStudioMatte();
    } else if (studio) {
      studioGround.setVisible(false);
      scene.background = null;
    }
    try {
    // Enhanced Graphics uses the actual backdrop as the transmitted light
    // reservoir. Without it, Basil's water falls back to opaque white lighting.
    const refractive = active?.asset.packaging === 'glass' || active?.asset.packaging === 'pet';
    const opticalBackdrop = !transparent && refractive
      ? frozenCaptureBackdrop ?? (studio ? studioMatteTarget?.texture ?? null
        : paintBackground ? backdropSurface.update(linear.width, linear.height, paintBackground, backdropRegion) : null
        )
      : null;
    if (frozenCaptureBackdrop && backdropRegion) captureBackdropRegion.copy(region);
    else captureBackdropRegion.set(0, 0, 1, 1);
    setBottleBackdrop(scene, opticalBackdrop, captureBackdropRegion);
    if (backdropSurface === previewBackdrop) host.dataset.backdropRefraction = opticalBackdrop ? 'true' : 'false';
    // The High integrator sees the selected studio matte before the final output pass.
    const solid = outputUniforms.backgroundAlpha.value > .5;
    setBasilHighBackdrop(scene, null, solid ? outputUniforms.backgroundTop.value : null,
      solid ? outputUniforms.backgroundBottom.value : null, !solid);
    const nativeNeck = !solid && isBasilHighAsset(active?.asset);
    const neckMeshes: THREE.Mesh[] = [];
    if (nativeNeck) scene.traverseVisible(node => {
      if (node instanceof THREE.Mesh && (Array.isArray(node.material) ? node.material : [node.material]).some(material => material.name === 'basil-high-neck')) neckMeshes.push(node);
    });
    outputUniforms.basilNeckEnabled.value = 0;
    outputUniforms.basilNeckRadiance.value = null;
    outputUniforms.basilNeckCoverage.value = null;
    if (!nativeNeck) neckExport.release();
    renderer.setRenderTarget(linear); renderer.setClearColor('#000000', 0); renderer.clear();
    if (isPackagingShadowPass && shadowMapDirty) {
      renderer.shadowMap.needsUpdate = true;
    }
    try {
      neckMeshes.forEach(mesh => { mesh.visible = false; });
      renderPaperBackingCapture(renderer, scene, view, () => {
        renderBottleScene(renderer, scene, view);
      });
    } finally {
      if (isPackagingShadowPass && shadowMapDirty) {
        renderer.shadowMap.needsUpdate = false;
        shadowMapDirty = false;
      }
      neckMeshes.forEach(mesh => { mesh.visible = true; });
    }
    if (studio && isPackagingShadowPass) {
      renderStudioMatte();
    }
    if (nativeNeck) {
      const native = neckExport.render(scene, view, linear.width, linear.height);
      if (native) {
        outputUniforms.basilNeckEnabled.value = 1;
        outputUniforms.basilNeckRadiance.value = native.radiance;
        outputUniforms.basilNeckCoverage.value = native.coverage;
      }
    }
    if (!skipOutputPass) {
      outputUniforms.tDiffuse.value = linear.texture;
      outputUniforms.toneMappingExposure.value = renderer.toneMappingExposure;
      outputUniforms.accumInvCount.value = 1;
      renderer.setRenderTarget(output); renderer.clear(); outputQuad.render(renderer);
    }
    } finally {
      if (studio) { studioGround.setVisible(true); scene.background = background; }
      if (transparent) {
        outputUniforms.backgroundAlpha.value = previousBackgroundAlpha;
        scene.background = background; scene.fog = fog;
        studioGround.setVisible(sceneMode === 'studio');
      }
    }
  };

  // This is the same off-axis crop for both the thumbnail and every export tile.
  // Camera position, target, zoom, FOV and product pose are copied without a fit.
  const frameCamera = (view: THREE.PerspectiveCamera, width: number, height: number, targetAspect: number) => {
    const sourceWidth = Math.max(1, host.clientWidth), sourceHeight = Math.max(1, host.clientHeight);
    const crop = centeredMockupCrop(sourceWidth, sourceHeight, targetAspect);
    const scale = height / crop.height;
    view.copy(camera, false);
    view.clearViewOffset();
    // One scale on both axes preserves the camera rays at rounded output sizes.
    const fullWidth = sourceWidth * scale, fullHeight = sourceHeight * scale;
    const offsetX = crop.x * scale + (crop.width * scale - width) / 2;
    return { fullWidth, fullHeight, offsetX, offsetY: crop.y * scale };
  };
  const paintThumbnail = (now: number, force = false) => {
    if (!thumbnailCanvas || !hasSubject() || readyRevision !== revision) return;
    const minInterval = sceneMode === 'studio' && thumbnailOptions.transparent ? 350 : 200;
    if (!force && now - thumbnailAt < minInterval) return;
    const ratio = normalizeMockupAspect(thumbnailOptions.aspect ?? aspect);
    const size = mockupCaptureSize(256, ratio);
    if (thumbnailCanvas.width !== size.width) thumbnailCanvas.width = size.width;
    if (thumbnailCanvas.height !== size.height) thumbnailCanvas.height = size.height;
    const context = thumbnailCanvas.getContext('2d');
    if (!context) return;

    // Fast GPU-to-2D blit path: reuse the main WebGL canvas just rendered in this
    // tick instead of rendering the entire 3D scene a second time and blocking the
    // main thread on synchronous gl.readPixels().
    if (sceneMode !== 'studio' || !thumbnailOptions.transparent) {
      const srcWidth = canvas.width, srcHeight = canvas.height;
      if (srcWidth > 0 && srcHeight > 0) {
        const crop = centeredMockupCrop(srcWidth, srcHeight, ratio);
        context.clearRect(0, 0, size.width, size.height);
        if (!thumbnailOptions.transparent && sceneMode === 'website') {
          thumbnailOptions.paintBackground?.(context, size.width, size.height);
        }
        context.drawImage(canvas, crop.x, crop.y, crop.width, crop.height, 0, 0, size.width, size.height);
        thumbnailAt = now;
        return;
      }
    }

    // Studio mode + transparent preview: render without the white floor and read back
    // asynchronously via WebGL2 PBO so the main thread never stalls on readPixels.
    if (thumbnailBusy) return;
    const scratch = thumbnailScratch.getContext('2d');
    if (!scratch) return;
    if (!thumbnailLinear) thumbnailLinear = createLinearTarget(size.width, size.height);
    else thumbnailLinear.setSize(size.width, size.height);
    if (!thumbnailOutput) thumbnailOutput = new THREE.WebGLRenderTarget(size.width, size.height, { depthBuffer: false });
    else thumbnailOutput.setSize(size.width, size.height);
    const frame = frameCamera(thumbnailCamera, size.width, size.height, ratio);
    thumbnailCamera.setViewOffset(frame.fullWidth, frame.fullHeight, frame.offsetX, frame.offsetY, size.width, size.height);
    const previousTarget = renderer.getRenderTarget();
    const previousViewport = renderer.getViewport(new THREE.Vector4());
    try {
      renderTo(thumbnailLinear, thumbnailOutput, thumbnailCamera, true, thumbnailBackdrop, thumbnailOptions.paintBackground);
    } finally {
      renderer.setViewport(previousViewport); renderer.setRenderTarget(previousTarget);
    }
    thumbnailAt = now;
    thumbnailBusy = true;
    const targetCanvas = thumbnailCanvas;
    const pixels = new Uint8Array(size.width * size.height * 4);
    const targetW = size.width, targetH = size.height;
    void renderer.readRenderTargetPixelsAsync(thumbnailOutput, 0, 0, targetW, targetH, pixels)
      .then(() => {
        if (disposed || thumbnailCanvas !== targetCanvas || targetCanvas.width !== targetW || targetCanvas.height !== targetH) return;
        thumbnailScratch.width = targetW; thumbnailScratch.height = targetH;
        scratch.putImageData(new ImageData(flipMockupPixels(pixels, targetW, targetH), targetW, targetH), 0, 0);
        context.clearRect(0, 0, targetW, targetH);
        context.drawImage(thumbnailScratch, 0, 0);
      })
      .catch(() => {})
      .finally(() => { thumbnailBusy = false; });
  };
  const stepProgressiveSoftbox = () => {
    softboxRaf = 0;
    if (
      !softboxActive ||
      disposed ||
      !isVisible() ||
      captureGate.busy ||
      !procedural ||
      active ||
      dragging ||
      moving() ||
      !shadowKeyLight
    ) {
      cancelIdleRefine();
      return;
    }
    const budget = currentQualityBudget();
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    const targetW = Math.max(1, Math.round(size.x * budget.idleScale));
    const targetH = Math.max(1, Math.round(size.y * budget.idleScale));
    if (!idlePreviewTarget || idlePreviewTargetSamples !== budget.idleMsaa) {
      idlePreviewTarget?.dispose();
      idlePreviewTarget = createLinearTarget(targetW, targetH, budget.idleMsaa);
      idlePreviewTargetSamples = budget.idleMsaa;
    } else if (idlePreviewTarget.width !== targetW || idlePreviewTarget.height !== targetH) {
      idlePreviewTarget.setSize(targetW, targetH);
    }
    ensureSoftboxAccumTargets(targetW, targetH);

    const k = softboxSampleIndex;
    const total = softboxTargetSamples;
    const studio = sceneMode === 'studio';
    if (k === 0) {
      const prevClearCol = renderer.getClearColor(new THREE.Color());
      const prevClearAlpha = renderer.getClearAlpha();
      renderer.setClearColor('#000000', 0);
      renderer.setRenderTarget(softboxAccumLinear!);
      renderer.clear(true, false, false);
      if (studio) {
        renderer.setRenderTarget(softboxAccumMatte!);
        renderer.clear(true, false, false);
      }
      renderer.setClearColor(prevClearCol, prevClearAlpha);
    }

    computeSoftboxKeyLightPosition(
      shadowKeyBasePosition,
      shadowKeyBaseTarget,
      shadowKeyBaseRadius,
      k,
      total,
      shadowKeyLight.position,
    );
    shadowKeyLight.target.position.copy(shadowKeyBaseTarget);
    shadowKeyLight.target.updateMatrixWorld();
    shadowMapDirty = true;
    softboxLightDisplaced = k > 0;

    const [jx, jy] = computeHaltonJitterPx(k, 0.34);
    if (k > 0) {
      camera.setViewOffset(targetW, targetH, jx, jy, targetW, targetH);
    }
    try {
      renderTo(idlePreviewTarget, null, camera, false, previewBackdrop, options.paintBackground, undefined, true);
      addTargetIntoAccum(idlePreviewTarget.texture, softboxAccumLinear!);
      if (studio && studioMatteTarget) {
        addTargetIntoAccum(studioMatteTarget.texture, softboxAccumMatte!);
        outputUniforms.studioMatte.value = softboxAccumMatte!.texture;
        outputUniforms.studioMatteEnabled.value = 1;
      } else {
        outputUniforms.studioMatteEnabled.value = 0;
      }
      outputUniforms.tDiffuse.value = softboxAccumLinear!.texture;
      outputUniforms.toneMappingExposure.value = renderer.toneMappingExposure;
      outputUniforms.accumInvCount.value = 1 / (k + 1);
      renderer.setRenderTarget(null);
      renderer.clear();
      outputQuad.render(renderer);
    } finally {
      camera.clearViewOffset();
      outputUniforms.accumInvCount.value = 1;
    }

    softboxSampleIndex = k + 1;
    renderFrames++;
    const finished = softboxSampleIndex >= total;
    host.dataset.previewMode = finished ? 'softbox-refined' : 'softbox-refining';
    host.dataset.softboxMode = finished ? 'idle-complete' : 'idle-refining';
    host.dataset.softboxSamples = `${softboxSampleIndex}/${total}`;
    host.dataset.previewMsaa = String(budget.idleMsaa);
    host.dataset.previewScale = String(budget.idleScale);

    if (finished) {
      softboxActive = false;
      paintThumbnail(performance.now(), true);
      sampleDiagnostics();
    } else {
      softboxRaf = requestAnimationFrame(stepProgressiveSoftbox);
    }
  };
  const paintIdleSharpFrame = () => {
    idleRefineTimer = null;
    if (disposed || !isVisible() || captureGate.busy || !hasSubject() || dragging || moving()) return;
    if (procedural && !active && shadowKeyLight && renderer.shadowMap.enabled) {
      const sampleCount = resolveSoftboxSampleCount(effectiveQualityTier(), 'idle');
      if (sampleCount > 1) {
        softboxActive = true;
        softboxSampleIndex = 0;
        softboxTargetSamples = sampleCount;
        stepProgressiveSoftbox();
        return;
      }
    }
    const budget = currentQualityBudget();
    if (budget.idleRefineMs <= 0) return;
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    const targetW = Math.max(1, Math.round(size.x * budget.idleScale));
    const targetH = Math.max(1, Math.round(size.y * budget.idleScale));
    if (!idlePreviewTarget || idlePreviewTargetSamples !== budget.idleMsaa) {
      idlePreviewTarget?.dispose();
      idlePreviewTarget = createLinearTarget(targetW, targetH, budget.idleMsaa);
      idlePreviewTargetSamples = budget.idleMsaa;
    } else if (idlePreviewTarget.width !== targetW || idlePreviewTarget.height !== targetH) {
      idlePreviewTarget.setSize(targetW, targetH);
    }
    renderTo(idlePreviewTarget, null, camera);
    paintThumbnail(performance.now(), true);
    renderFrames++;
    host.dataset.previewMode = 'idle-sharp';
    host.dataset.previewMsaa = String(budget.idleMsaa);
    host.dataset.previewScale = String(budget.idleScale);
    sampleDiagnostics();
  };
  const scheduleIdleRefine = () => {
    cancelIdleRefine();
    if (disposed || !isVisible() || captureGate.busy || !hasSubject() || dragging) return;
    const budget = currentQualityBudget();
    const isPackagingSoftbox =
      Boolean(procedural && !active && shadowKeyLight && renderer.shadowMap.enabled) &&
      resolveSoftboxSampleCount(effectiveQualityTier(), 'idle') > 1;
    const effectiveInteractiveScale = Math.max(0.5, budget.interactiveScale * adaptiveScale);
    const needsRefine =
      isPackagingSoftbox ||
      (budget.idleRefineMs > 0 &&
        (budget.idleScale > effectiveInteractiveScale + 0.01 || budget.idleMsaa > budget.interactiveMsaa));
    if (!needsRefine) return;
    const delayMs = isPackagingSoftbox ? Math.max(220, budget.idleRefineMs) : budget.idleRefineMs;
    idleRefineTimer = window.setTimeout(paintIdleSharpFrame, delayMs);
  };
  function frame(now: number) {
    raf = 0;
    if (!isVisible() || captureGate.busy) return;
    const dt = Math.min(0.06, Math.max(0, (now - lastTime) / 1000)); lastTime = now;
    const transitionAtFrame = cameraTransition;
    if (transitionAtFrame) {
      const transition = transitionAtFrame;
      let complete = false;
      if (transition.authored) {
        const state = transition.authored;
        const yaw = smoothDampAngle(state.yaw, state.toYaw, state.yawVelocity, STUDIO_CAMERA_SMOOTH_TIME, dt);
        const pitch = smoothDampAngle(state.pitch, state.toPitch, state.pitchVelocity, STUDIO_CAMERA_SMOOTH_TIME, dt);
        const distance = smoothDamp(state.distance, transition.toPosition.distanceTo(transition.toTarget), state.distanceVelocity, STUDIO_CAMERA_SMOOTH_TIME, dt);
        const lens = smoothDamp(camera.fov, transition.toFov, state.fovVelocity, STUDIO_CAMERA_SMOOTH_TIME, dt);
        state.yaw = yaw.value; state.yawVelocity = yaw.velocity;
        state.pitch = pitch.value; state.pitchVelocity = pitch.velocity;
        state.distance = distance.value; state.distanceVelocity = distance.velocity; state.fovVelocity = lens.velocity;
        for (const axis of ['x', 'y', 'z'] as const) {
          const pan = smoothDamp(controls.target[axis], transition.toTarget[axis], state.targetVelocity[axis], STUDIO_CAMERA_SMOOTH_TIME, dt);
          controls.target[axis] = pan.value; state.targetVelocity[axis] = pan.velocity;
        }
        const yawRadians = THREE.MathUtils.degToRad(state.yaw), pitchRadians = THREE.MathUtils.degToRad(state.pitch);
        camera.position.set(Math.sin(yawRadians) * Math.cos(pitchRadians), Math.sin(pitchRadians), Math.cos(yawRadians) * Math.cos(pitchRadians))
          .multiplyScalar(state.distance).add(controls.target);
        camera.fov = lens.value;
        complete = camera.position.distanceTo(transition.toPosition) < 0.000001
          && controls.target.distanceTo(transition.toTarget) < 0.000001 && Math.abs(camera.fov - transition.toFov) < 0.0001;
        if (complete) {
          camera.position.copy(transition.toPosition); controls.target.copy(transition.toTarget); camera.fov = transition.toFov;
          host.dataset.cameraPresetState = 'settled';
          host.dataset.cameraPosition = JSON.stringify(camera.position.toArray());
          host.dataset.cameraTarget = JSON.stringify(controls.target.toArray());
          host.dataset.productPose = JSON.stringify(product.quaternion.toArray());
        }
        host.dataset.cameraFov = String(camera.fov);
      } else {
        const progress = THREE.MathUtils.clamp((now - transition.startedAt) / transition.duration, 0, 1);
        const eased = progress * progress * (3 - 2 * progress);
        camera.position.lerpVectors(transition.fromPosition, transition.toPosition, eased);
        controls.target.lerpVectors(transition.fromTarget, transition.toTarget, eased);
        camera.fov = THREE.MathUtils.lerp(transition.fromFov, transition.toFov, eased);
        complete = progress >= 1;
      }
      camera.updateProjectionMatrix();
      camera.lookAt(controls.target);
      controls.update();
      dirty = true;
      if (complete) cameraTransition = null;
    }
    let movedCameraByKeyboard = false;
    if (isPanning() && !captureGate.busy) {
      const subjectBounds = currentSubjectBounds();
      if (subjectBounds) {
        const blend = 1 - Math.exp(-dt * PAN_ACCEL_RATE);
        panVelocity.lerp(panInput, blend);
        if (panInput.lengthSq() === 0 && panVelocity.lengthSq() < 0.00002) {
          panVelocity.set(0, 0);
        }
        if (panVelocity.lengthSq() > 0) {
          const liveDistance = Math.max(0.01, camera.position.distanceTo(controls.target));
          const visibleHeight = 2 * liveDistance * Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5));
          const stepScale = visibleHeight * PAN_SPEED_SCREEN_HEIGHTS_PER_SEC * dt;
          const applied = computeClampedPanDelta(
            subjectBounds,
            panVelocity.x * stepScale,
            panVelocity.y * stepScale,
            liveDistance,
          );
          if (applied.lengthSq() > 0) {
            camera.position.add(applied);
            controls.target.add(applied);
            controls.update();
            movedCameraByKeyboard = true;
            dirty = true;
          }
        }
      }
    }
    if (isOrbitingByKey() && !captureGate.busy && hasSubject()) {
      const blend = 1 - Math.exp(-dt * ORBIT_ACCEL_RATE);
      orbitVelocity.lerp(orbitInput, blend);
      if (orbitInput.lengthSq() === 0 && orbitVelocity.lengthSq() < 0.00002) {
        orbitVelocity.set(0, 0);
      }
      if (orbitVelocity.lengthSq() > 0) {
        const yawStep = orbitVelocity.x * ORBIT_SPEED_RAD_PER_SEC * dt;
        const pitchStep = orbitVelocity.y * ORBIT_SPEED_RAD_PER_SEC * dt;
        if (animation.mode === 'showcase') {
          if (Math.abs(yawStep) > 1e-6) {
            pose.premultiply(dragStep.setFromAxisAngle(yawAxis, yawStep)).normalize();
          }
          if (Math.abs(pitchStep) > 1e-6) {
            candidatePose.copy(pose).premultiply(dragStep.setFromAxisAngle(new THREE.Vector3(1, 0, 0), pitchStep)).normalize();
            up.set(0, 1, 0).applyQuaternion(candidatePose);
            if (up.y >= -0.25) pose.copy(candidatePose);
          }
          targetPose.copy(pose);
          product.quaternion.copy(pose);
          lastInputAt = motionTime;
          returnFrom = null;
          dirty = true;
        } else {
          const relative = camera.position.clone().sub(controls.target);
          const spherical = new THREE.Spherical().setFromVector3(relative);
          // Match object-turn direction: positive yaw turns the object right (camera orbits left).
          spherical.theta -= yawStep;
          spherical.phi = THREE.MathUtils.clamp(spherical.phi + pitchStep, controls.minPolarAngle, controls.maxPolarAngle);
          camera.position.copy(controls.target).add(new THREE.Vector3().setFromSpherical(spherical));
          camera.lookAt(controls.target);
          controls.update();
          movedCameraByKeyboard = true;
          dirty = true;
        }
      }
    }
    if (isAdjustingFov() && !captureGate.busy && hasSubject()) {
      let nextFov = camera.fov;
      if (fovTarget !== null) {
        const blend = 1 - Math.exp(-dt * FOV_TARGET_SMOOTH_RATE);
        nextFov = THREE.MathUtils.lerp(camera.fov, fovTarget, blend);
        if (Math.abs(fovTarget - nextFov) <= 0.01) {
          nextFov = fovTarget;
          fovTarget = null;
        }
      } else {
        const blend = 1 - Math.exp(-dt * FOV_ACCEL_RATE);
        fovVelocity = THREE.MathUtils.lerp(fovVelocity, fovInput, blend);
        if (Math.abs(fovInput) < 0.0001 && Math.abs(fovVelocity) < 0.0005) {
          fovVelocity = 0;
        }
        if (Math.abs(fovVelocity) > 0) {
          const candidate = camera.fov + fovVelocity * FOV_SPEED_DEG_PER_SEC * dt;
          if (candidate <= FOV_MIN_DEG) {
            nextFov = FOV_MIN_DEG;
            if (fovVelocity < 0) fovVelocity = 0;
          } else if (candidate >= FOV_MAX_DEG) {
            nextFov = FOV_MAX_DEG;
            if (fovVelocity > 0) fovVelocity = 0;
          } else {
            nextFov = candidate;
          }
        }
      }
      if (applyLiveFov(nextFov)) {
        movedCameraByKeyboard = true;
        dirty = true;
      }
    }
    if (moving()) {
      if (animation.mode === 'showcase') {
        motionTime += dt;
        if (dragging) pose.slerp(targetPose, 1 - Math.exp(-dt * 14));
        else if (returnFrom) {
          returnElapsed += dt;
          const t = Math.min(1, returnElapsed / settings.motion.settleSeconds);
          pose.copy(returnFrom).slerp(rest, t * t * t * (10 + t * (-15 + 6 * t)));
          if (t === 1) { returnFrom = null; lastInputAt = -Infinity; targetPose.copy(pose); }
        } else if (animation.playing && Number.isFinite(lastInputAt) && motionTime - lastInputAt >= settings.motion.returnDelay) {
          returnFrom = pose.clone(); returnElapsed = 0;
        } else if (animation.playing && !Number.isFinite(lastInputAt)) {
          pose.multiply(spin.setFromAxisAngle(yawAxis, dt * animation.speed * settings.motion.idleSpeed));
        } else pose.slerp(targetPose, 1 - Math.exp(-dt * 10));
        product.quaternion.copy(pose);
      } else if (animation.mode === 'turntable' && animation.playing) product.rotation.y = (product.rotation.y + dt * animation.speed * 0.65) % (Math.PI * 2);
      if (procedural && !active) shadowMapDirty = true;
      dirty = true;
    }
    const bubbling = Boolean(active?.bubbles?.animated) && !matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (bubbling) { active!.bubbles!.update(dt); dirty = true; }
    const proceduralAnimating = Boolean(procedural?.subject.update?.(dt));
    if (proceduralAnimating) {
      const nextBounds = procedural!.subject.getBounds();
      procedural!.bounds = nextBounds;
      procedural!.radius = Math.max(0.01, nextBounds.getBoundingSphere(new THREE.Sphere()).radius);
      syncGroundToSubject();
      syncProceduralStudioLighting();
      dirty = true;
    }
    if (dirty && previewTarget && now - lastDraw >= 1000 / liveMaxFps()) {
      const started = performance.now();
      hitRegion.update(!fullTouchViewport && animation.mode === 'showcase' ? (procedural?.subject.root ?? active?.root ?? null) : null, camera, host.clientWidth, host.clientHeight, now, dragging);
      renderTo(previewTarget, null, camera);
      paintThumbnail(now);
      lastFrameMs = performance.now() - started; renderFrames++;
      host.dataset.previewMode = 'interactive';
      if (lastFrameMs > 50 && adaptiveScale > 0.65) {
        slowFrameStreak++;
        if (slowFrameStreak >= 6) {
          adaptiveScale = Math.max(0.65, adaptiveScale - 0.15);
          slowFrameStreak = 0;
          if (qualityPreference === 'auto' && lastFrameMs > 85 && autoCalibratedTier !== 'low') {
            autoCalibratedTier = stepTierDown(autoCalibratedTier);
            reportQuality();
          }
          resize();
        }
      } else {
        slowFrameStreak = 0;
      }
      if (now - diagnosticsAt >= 1000) sampleDiagnostics();
      lastDraw = now; dirty = false;
    }
    // OrbitControls may request a frame from its synchronous change event.
    // Reuse that request instead of starting a second animation chain.
    // The transition branch already synchronizes OrbitControls after moving
    // the camera. Avoid damping it twice in the same frame.
    const controlsMoving = transitionAtFrame || movedCameraByKeyboard ? false : controls.update();
    const stillActive = moving() || bubbling || proceduralAnimating || controlsMoving || dirty;
    if (stillActive && !raf) raf = requestAnimationFrame(frame);
    else if (!stillActive) scheduleIdleRefine();
  }
  const fit = (preset?: MockupCameraPreset, animate = false, targetFov = camera.fov, transitionDuration = 660) => {
    const subjectBounds = currentSubjectBounds();
    const subjectRadius = currentSubjectRadius();
    if (!subjectBounds) return;
    const isProcedural = Boolean(procedural && !active);
    const authored = !isProcedural && preset?.startsWith('view-') ? studioCameraDestination(preset as StudioCameraPresetId) : undefined;
    if (authored) targetFov = authored.fieldOfView;
    const direction = isProcedural && preset === 'three-quarter'
      ? new THREE.Vector3(Math.sin(Math.PI / 5) * Math.cos(0.46), Math.sin(0.46), Math.cos(Math.PI / 5) * Math.cos(0.46))
      : sceneMode === 'studio' && preset === 'three-quarter' ? new THREE.Vector3(Math.sin(Math.PI / 4) * Math.cos(.34), Math.sin(.34), Math.cos(Math.PI / 4) * Math.cos(.34))
      : preset === 'front' && animation.mode === 'showcase' ? new THREE.Vector3(0, 0, 1)
      : preset ? mockupCameraDirection(preset)
      : camera.position.clone().sub(controls.target).normalize();
    const tilted = animation.mode === 'showcase' || Math.abs(product.rotation.x) + Math.abs(product.rotation.z) > 0.00001;
    const bounds = tilted ? mockupShowcaseBounds(subjectBounds, animation.mode === 'showcase' ? rest : product.quaternion) : mockupOrbitBounds(subjectBounds);
    const authoredFrame = authored && active
      ? authoredMockupCameraFrame(active.bounds, active.asset, preset as StudioCameraPresetId, aspect) : undefined;
    const nextDistance = authoredFrame?.distanceMetres ?? (authored ? authored.distanceMetres : fitMockupCamera(bounds, direction, aspect, targetFov, isProcedural ? 0.72 : 0.78));
    const ratio = preset ? 1 : camera.position.distanceTo(controls.target) / Math.max(fitDistance, 0.0001);
    fitDistance = nextDistance;
    const nextTarget = authoredFrame?.target ?? subjectBounds.getCenter(new THREE.Vector3());
    const nextPosition = nextTarget.clone().addScaledVector(direction, nextDistance * Math.min(6, Math.max(0.45, ratio)));
    controls.minDistance = Math.max(subjectRadius * 0.65, nextDistance * 0.25);
    controls.maxDistance = nextDistance * 6;
    // Keep the full 12–20 m ground fade inside the frustum. Actual-metre
    // bottles otherwise fit with a 10 m far plane and expose a hard grid edge.
    camera.far = Math.max(sceneMode === 'studio' ? 30 : 10, nextDistance * 30);
    if (!animate) {
      camera.fov = targetFov;
      camera.updateProjectionMatrix();
    }
    if (animate && (preset || Math.abs(targetFov - camera.fov) > 0.001)) {
      const prior = cameraTransition?.authored;
      const relative = camera.position.clone().sub(controls.target);
      cameraTransition = {
        fromPosition: camera.position.clone(), fromTarget: controls.target.clone(),
        toPosition: nextPosition, toTarget: nextTarget,
        fromFov: camera.fov, toFov: targetFov,
        startedAt: performance.now(), duration: transitionDuration,
        ...(authored ? { authored: {
          yaw: THREE.MathUtils.radToDeg(Math.atan2(relative.x, relative.z)),
          pitch: THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(relative.y / Math.max(relative.length(), 0.000001), -1, 1))),
          distance: relative.length(), toYaw: authored.yawDegrees, toPitch: authored.pitchDegrees,
          yawVelocity: prior?.yawVelocity ?? 0, pitchVelocity: prior?.pitchVelocity ?? 0,
          distanceVelocity: prior?.distanceVelocity ?? 0, fovVelocity: prior?.fovVelocity ?? 0,
          targetVelocity: prior?.targetVelocity.clone() ?? new THREE.Vector3(),
        } } : {}),
      };
    } else {
      cameraTransition = null;
      controls.target.copy(nextTarget); camera.position.copy(nextPosition);
      camera.lookAt(controls.target); controls.update();
    }
    if (authored) {
      host.dataset.cameraPreset = preset;
      host.dataset.cameraPresetState = animate ? 'moving' : 'settled';
      host.dataset.cameraFov = String(camera.fov);
      if (!animate) {
        host.dataset.cameraPosition = JSON.stringify(camera.position.toArray());
        host.dataset.cameraTarget = JSON.stringify(controls.target.toArray());
        host.dataset.productPose = JSON.stringify(product.quaternion.toArray());
      }
    }
    requestRender();
  };
  const resize = () => {
    if (disposed || captureGate.busy) return;
    // The page can keep desktop layout dimensions while CSS zoom scales its
    // surface. Allocate pixels for the displayed canvas, not that larger layout.
    const bounds = host.getBoundingClientRect();
    const width = Math.max(1, Math.round(bounds.width));
    const height = Math.max(1, Math.round(width / aspect));
    const budget = currentQualityBudget();
    const dpr = Math.min(window.devicePixelRatio || 1, mobile ? Math.min(1.5, budget.maxDpr) : budget.maxDpr);
    if (renderer.getPixelRatio() !== dpr) renderer.setPixelRatio(dpr);
    const displaySize = renderer.getSize(new THREE.Vector2());
    if (displaySize.x !== width || displaySize.y !== height) renderer.setSize(width, height, false);
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    const previewScale = Math.max(0.5, budget.interactiveScale * adaptiveScale);
    const targetWidth = Math.max(1, Math.round(size.x * previewScale));
    const targetHeight = Math.max(1, Math.round(size.y * previewScale));
    if (!previewTarget || previewTargetSamples !== budget.interactiveMsaa) {
      previewTarget?.dispose();
      previewTarget = createLinearTarget(targetWidth, targetHeight, budget.interactiveMsaa);
      previewTargetSamples = budget.interactiveMsaa;
    } else if (previewTarget.width !== targetWidth || previewTarget.height !== targetHeight) {
      previewTarget.setSize(targetWidth, targetHeight);
    }
    if (budget.idleRefineMs <= 0 && idlePreviewTarget) {
      idlePreviewTarget.dispose();
      idlePreviewTarget = null;
      idlePreviewTargetSamples = -1;
    }
    host.dataset.previewDpr = String(dpr);
    host.dataset.previewScale = String(previewScale);
    host.dataset.previewMsaa = String(budget.interactiveMsaa);
    // OrbitControls receives display-pixel deltas but divides by clientHeight,
    // which remains in logical CSS pixels inside the scaled page.
    controls.rotateSpeed = 0.65 * (bounds.height > 0 ? host.clientHeight / bounds.height : 1);
    if (Math.abs(camera.aspect - aspect) > 0.0000001) {
      camera.aspect = aspect; camera.updateProjectionMatrix(); fit();
    }
    requestRender();
  };
  const discard = (model: LoadedModel | null) => {
    if (!model || discarded.has(model)) return;
    discarded.add(model);
    candidates.delete(model); model.root.removeFromParent(); model.pool.dispose(); model.bubbles?.dispose(); disposeProduct(model.root); disposeMockupDetachedTextures(model.detachedTextures);
  };
  const recycle = (model: LoadedModel | null) => {
    if (!model) return;
    candidates.delete(model);
    model.root.removeFromParent();
    if (disposed || safeMode) {
      model.pool.dispose();
      model.recent = [];
      discarded.add(model);
      model.bubbles?.dispose();
      disposeProduct(model.root);
      disposeMockupDetachedTextures(model.detachedTextures);
      return;
    }
    // Keep the model's committed base appearance + compiled shaders + BVH warm in LRU memory
    // while trimming extra custom-label variants so revisiting models takes < 4 ms!
    model.pool.park?.();
    model.recent = model.committedAppearance !== undefined ? [model.committedAppearance] : [];
    const existingIdx = cachedModels.indexOf(model);
    if (existingIdx >= 0) cachedModels.splice(existingIdx, 1);
    cachedModels.push(model);
    while (cachedModels.length > maxCachedModels) {
      const oldest = cachedModels.shift();
      if (oldest) discard(oldest);
    }
  };
  const warmup = async (root: THREE.Object3D, isCurrent: () => boolean) => {
    const textures = new Set<THREE.Texture>();
    root.traverse(node => {
      if (!(node instanceof THREE.Mesh)) return;
      for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
        Object.values(material).forEach(value => { if (value instanceof THREE.Texture) textures.add(value); });
      }
    });
    for (const texture of textures) {
      if (disposed || !isCurrent()) return;
      if (!warmedTextures.has(texture)) { renderer.initTexture(texture); warmedTextures.add(texture); }
    }
    if (!disposed && isCurrent()) {
      const previous = renderer.getRenderTarget();
      try { renderer.setRenderTarget(previewTarget); renderer.compile(root, camera, scene); }
      finally { renderer.setRenderTarget(previous); }
      // Poll KHR_parallel_shader_compile across animation frames so background GPU compiler
      // threads never stall the main thread or freeze CSS animations when renderTo() runs.
      await awaitParallelShaderCompile(renderer, root, () => !disposed && isCurrent());
    }
  };
  const createPool = (content: THREE.Group, asset: ProductAsset) => {
    const simplified = isSimplifiedOptics();
    const lowMemory = mobile || simplified;
    return createPooledAppearanceHandle(content, asset, {
      editable: true,
      capacity: lowMemory ? 2 : capacity,
      maxTextureBytes: lowMemory ? 32 * 1024 * 1024 : undefined,
      simplifiedOptics: simplified,
      maxAnisotropy: currentQualityBudget().maxAnisotropy,
      acquireUrl: prefetch.acquireUrl,
      warmup,
      onChange(ready, pending) { host.dataset.labelPoolReady = String(ready); host.dataset.labelPoolPending = String(pending); },
    });
  };
  const disposePresetPmremCache = () => {
    for (const target of presetPmremCache.values()) target.dispose();
    presetPmremCache.clear();
  };
  const acquireEnvironmentData = (rawSrc: string): Promise<THREE.DataTexture> => {
    const url = publicUrl(rawSrc);
    let pending = cachedEnvironmentData.get(url);
    if (!pending) {
      pending = (/\.exr(?:\?|$)/i.test(rawSrc) ? new EXRLoader() : new HDRLoader())
        .loadAsync(url)
        .then(tex => {
          resolvedEnvironmentData.set(url, tex);
          return tex;
        })
        .catch(error => {
          cachedEnvironmentData.delete(url);
          throw error;
        });
      cachedEnvironmentData.set(url, pending);
    }
    return pending;
  };
  const uploadCachedEnvironment = (sourceTexture: THREE.DataTexture) => {
    const uploadTexture = sourceTexture.clone();
    uploadTexture.needsUpdate = true;
    try {
      return pmrem.fromEquirectangular(uploadTexture);
    } finally {
      uploadTexture.dispose();
    }
  };
  const loadEnvironment = async () => {
    const thisRevision = ++environmentRevision;
    // Standard Studio & Packaging scenes use the curated 6-preset environment selector:
    // 'studio-original' streams studio-softbox.exr asynchronously while instantly binding
    // 'studio-bright' procedural PMREM so first 3D model render never blocks on 1 MB EXR decode.
    if (settings === DEFAULT_VIEWER_PRESENTATION) {
      const preset = getStudioEnvironmentPreset(environmentPresetId);
      let target = presetPmremCache.get(preset.id);
      if (!target) {
        const useLightweightStudioEnv =
          preset.source === 'exr' && (gpuTier === 'software' || linearType !== THREE.HalfFloatType);
        if (preset.source === 'exr' && preset.exrSrc && !useLightweightStudioEnv) {
          const url = publicUrl(preset.exrSrc);
          const alreadyDecoded = resolvedEnvironmentData.get(url);
          if (alreadyDecoded) {
            target = uploadCachedEnvironment(alreadyDecoded);
            presetPmremCache.set(preset.id, target);
          } else {
            let fallbackTarget = presetPmremCache.get('studio-bright');
            if (!fallbackTarget) {
              const fallbackSource = buildEnvironmentPresetTexture('studio-bright');
              try {
                fallbackTarget = pmrem.fromEquirectangular(fallbackSource);
                presetPmremCache.set('studio-bright', fallbackTarget);
              } finally {
                fallbackSource.dispose();
              }
            }
            scene.environment = fallbackTarget.texture;
            scene.environmentIntensity = procedural && !active ? preset.packagingIntensity : preset.intensity;
            scene.environmentRotation.set(0, preset.rotationY, 0);
            host.dataset.environment = preset.id;
            requestRender();
            void acquireEnvironmentData(preset.exrSrc)
              .then(sourceTexture => {
                if (disposed || presetPmremCache.has(preset.id)) return;
                const exrTarget = uploadCachedEnvironment(sourceTexture);
                presetPmremCache.set(preset.id, exrTarget);
                if (disposed || thisRevision !== environmentRevision) return;
                scene.environment = exrTarget.texture;
                scene.environmentIntensity = procedural && !active ? preset.packagingIntensity : preset.intensity;
                scene.environmentRotation.set(0, preset.rotationY, 0);
                host.dataset.environment = preset.id;
                requestRender();
              })
              .catch(() => {});
            return;
          }
        } else {
          const sourceTexture = buildEnvironmentPresetTexture(useLightweightStudioEnv ? 'studio-bright' : preset.id);
          try {
            target = pmrem.fromEquirectangular(sourceTexture);
            presetPmremCache.set(preset.id, target);
          } finally {
            sourceTexture.dispose();
          }
        }
      }
      if (disposed || thisRevision !== environmentRevision || !target) return;
      scene.environment = target.texture;
      scene.environmentIntensity = procedural && !active ? preset.packagingIntensity : preset.intensity;
      scene.environmentRotation.set(0, preset.rotationY, 0);
      host.dataset.environment = preset.id;
      requestRender();
      return;
    }

    const source = settings.environment.src;
    const url = publicUrl(source);
    const alreadyDecoded = resolvedEnvironmentData.get(url);
    if (alreadyDecoded) {
      const target = uploadCachedEnvironment(alreadyDecoded);
      environmentTarget?.dispose();
      environmentTarget = target;
      scene.environment = target.texture;
      scene.environmentIntensity = procedural && !active ? 0.68 : settings.environment.intensity;
      scene.environmentRotation.set(...settings.environment.rotation);
      host.dataset.environment = 'ready';
      requestRender();
      return;
    }

    // Bind procedural daylight PMREM immediately so Homepage hero 3D showcase renders
    // without blocking on network download + CPU decode of studio-softbox.exr.
    const fallbackTexture = createDaylightEnvironment(settings.environment.procedural);
    try {
      const fallbackTarget = pmrem.fromEquirectangular(fallbackTexture);
      environmentTarget?.dispose();
      environmentTarget = fallbackTarget;
      scene.environment = fallbackTarget.texture;
      scene.environmentIntensity = procedural && !active ? 0.68 : settings.environment.intensity;
      scene.environmentRotation.set(...settings.environment.rotation);
      host.dataset.environment = 'ready';
      requestRender();
    } finally {
      fallbackTexture.dispose();
    }
    void acquireEnvironmentData(source)
      .then(sourceTexture => {
        if (disposed || thisRevision !== environmentRevision) return;
        const exrTarget = uploadCachedEnvironment(sourceTexture);
        environmentTarget?.dispose();
        environmentTarget = exrTarget;
        scene.environment = exrTarget.texture;
        scene.environmentIntensity = procedural && !active ? 0.68 : settings.environment.intensity;
        scene.environmentRotation.set(...settings.environment.rotation);
        host.dataset.environment = 'ready';
        requestRender();
      })
      .catch(() => {});
  };
  let prewarmPromise: Promise<void> | null = null;
  let prewarmDone = false;
  let environmentReady = loadEnvironment();
  const restoreSingleLabelHover = () => {
    if (!savedSingleLabelMaterials.size) return false;
    for (const [mat, orig] of savedSingleLabelMaterials) {
      mat.color.copy(orig.color);
      mat.emissive.copy(orig.emissive);
      mat.emissiveIntensity = orig.emissiveIntensity;
    }
    savedSingleLabelMaterials.clear();
    return true;
  };
  const isSingleBottleLabelSlot = (mesh: THREE.Mesh, mat: THREE.Material | undefined, asset: ProductAsset): boolean => {
    if (!mat || !mat.visible || mat.opacity <= 0 || mat.side === THREE.BackSide) return false;
    const labelNames = asset.materialSlots?.label ?? [];
    if (labelNames.includes(mat.name) || labelNames.includes(mesh.name)) return true;
    const lower = `${mat.name} ${mesh.name}`.toLowerCase();
    if (lower.includes('back')) return false;
    return lower.includes('label') || lower.includes('lable');
  };
  const isSingleCupSleeveSlot = (mesh: THREE.Mesh, mat: THREE.Material | undefined, asset: ProductAsset): boolean => {
    if (!mat || !mat.visible || mat.opacity <= 0 || mat.side === THREE.BackSide) return false;
    const sleeveNames = asset.materialSlots?.sleeve ?? [];
    return sleeveNames.includes(mat.name) || sleeveNames.includes(mesh.name);
  };
  const isSingleSurfaceDecalSlot = (mesh: THREE.Mesh, mat: THREE.Material | undefined, slot: 'capTop' | 'bottom'): boolean => {
    if (!mat || !mat.visible || mat.opacity <= 0) return false;
    return getSurfaceDecalSlot(mesh) === slot;
  };
  const applySingleLabelHover = (hoveredSlot: 'label' | 'sleeve' | 'capTop' | 'bottom' | null): boolean => {
    const restored = restoreSingleLabelHover();
    if (!hoveredSlot || !active) return restored;
    let changed = restored;
    const asset = active.asset;
    active.root.traverseVisible((node) => {
      if (!(node instanceof THREE.Mesh)) return;
      const mats = Array.isArray(node.material) ? node.material : [node.material];
      for (const mat of mats) {
        if (!(mat instanceof THREE.MeshStandardMaterial)) continue;
        const matches = hoveredSlot === 'sleeve'
          ? isSingleCupSleeveSlot(node, mat, asset)
          : hoveredSlot === 'capTop' || hoveredSlot === 'bottom'
            ? isSingleSurfaceDecalSlot(node, mat, hoveredSlot)
            : isSingleBottleLabelSlot(node, mat, asset);
        if (!matches) continue;
        if (!savedSingleLabelMaterials.has(mat)) {
          savedSingleLabelMaterials.set(mat, {
            color: mat.color.clone(),
            emissive: mat.emissive.clone(),
            emissiveIntensity: mat.emissiveIntensity,
          });
          mat.color.lerp(singleLabelHoverTint, 0.34);
          mat.emissive.set('#2563eb');
          mat.emissiveIntensity = Math.max(mat.emissiveIntensity, 0.24);
          changed = true;
        }
      }
    });
    return changed;
  };
  const samePickTarget = (a: InteractivePickTarget | null, b: InteractivePickTarget | null): boolean => {
    if (a === b) return true;
    if (!a || !b || a.kind !== b.kind) return false;
    if (a.kind === 'packaging-face' && b.kind === 'packaging-face') {
      return a.templateId === b.templateId && a.panelId === b.panelId && a.surface === b.surface;
    }
    if (a.kind === 'bottle-label' && b.kind === 'bottle-label') {
      return a.modelId === b.modelId && a.instanceId === b.instanceId && (a.slot ?? 'label') === (b.slot ?? 'label');
    }
    return false;
  };
  const applyInteractiveCursor = () => {
    const nextCursor = dragging || orbitDragging
      ? 'grabbing'
      : activeHoverTarget
        ? 'pointer'
        : 'grab';
    canvas.style.cursor = nextCursor;
    hitRegion.element.style.cursor = nextCursor;
  };
  const setActiveHover = (next: InteractivePickTarget | null) => {
    if (samePickTarget(activeHoverTarget, next)) {
      applyInteractiveCursor();
      return;
    }
    activeHoverTarget = next;
    if (procedural && !active) {
      restoreSingleLabelHover();
      procedural.subject.setHoverTarget?.(next);
    } else if (active) {
      const hoveredSlot = next?.kind === 'bottle-label' ? (next.slot ?? 'label') : null;
      const changed = applySingleLabelHover(hoveredSlot);
      if (changed) requestRender();
    } else {
      restoreSingleLabelHover();
    }
    applyInteractiveCursor();
    options.onHoverTarget?.(next);
  };
  const pickInteractiveAt = (clientX: number, clientY: number): InteractivePickTarget | null => {
    if (!interactivePickingEnabled || disposed || contextLost || captureGate.busy || pausedAt !== null || !hasSubject()) {
      return null;
    }
    const rect = canvas.getBoundingClientRect();
    if (!(rect.width > 0 && rect.height > 0)) return null;
    if (clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) {
      return null;
    }
    pointer.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      1 - ((clientY - rect.top) / rect.height) * 2,
    );
    product.updateWorldMatrix(true, true);
    camera.updateMatrixWorld();
    raycaster.setFromCamera(pointer, camera);

    if (procedural && !active) {
      return procedural.subject.pickTarget?.(raycaster) ?? null;
    }

    if (active) {
      const meshes = visibleProductGestureMeshes(active.root);
      if (!meshes.length) return null;
      const hits = raycaster.intersectObjects(meshes, false);
      const asset = active.asset;
      const hitMat = (hit: THREE.Intersection): THREE.Material | undefined => {
        const mesh = hit.object as THREE.Mesh;
        return Array.isArray(mesh.material) ? mesh.material[hit.face?.materialIndex ?? 0] : mesh.material;
      };
      for (let i = 0; i < hits.length; i++) {
        const hit = hits[i];
        const mesh = hit.object as THREE.Mesh;
        const mat = hitMat(hit);
        if (!mat || !mat.visible || mat.opacity <= 0 || mat.side === THREE.BackSide) continue;
        const decalSlot = getSurfaceDecalSlot(mesh);
        if (decalSlot) {
          const facingOk = !hit.face || (() => {
            const worldNormal = hit.face.normal.clone().transformDirection(mesh.matrixWorld).normalize();
            return raycaster.ray.direction.dot(worldNormal) < -0.2;
          })();
          if (facingOk) {
            return {
              kind: 'bottle-label',
              modelId: asset.id,
              instanceId: decalSlot === 'capTop' ? 2 : 3,
              label: decalSlot === 'capTop' ? 'Cap Top' : 'Bottom Date',
              slot: decalSlot,
              packCount: 1,
            };
          }
          continue;
        }
        if (isSingleCupSleeveSlot(mesh, mat, asset)) {
          return {
            kind: 'bottle-label',
            modelId: asset.id,
            instanceId: 1,
            label: 'Cup Sleeve',
            slot: 'sleeve',
            packCount: 1,
          };
        }
        if (isSingleBottleLabelSlot(mesh, mat, asset)) {
          return {
            kind: 'bottle-label',
            modelId: asset.id,
            instanceId: 0,
            label: 'Label',
            slot: 'label',
            packCount: 1,
          };
        }
        const isTransparentShell =
          mat.transparent ||
          (mat instanceof THREE.MeshPhysicalMaterial && mat.transmission > 0.15);
        if (isTransparentShell) {
          for (let j = i + 1; j < hits.length; j++) {
            const nextHit = hits[j];
            if (nextHit.distance - hit.distance > 0.005) break;
            const nextMesh = nextHit.object as THREE.Mesh;
            const nextMat = hitMat(nextHit);
            if (isSingleBottleLabelSlot(nextMesh, nextMat, asset)) {
              return {
                kind: 'bottle-label',
                modelId: asset.id,
                instanceId: 0,
                label: 'Label',
                packCount: 1,
              };
            }
          }
        }
        return null;
      }
    }
    return null;
  };
  const cancelHoverRaf = () => {
    if (hoverRaf) {
      cancelAnimationFrame(hoverRaf);
      hoverRaf = 0;
    }
    hoverPendingCoords = null;
  };
  const detachProcedural = () => {
    if (!procedural) return;
    procedural.subject.setHoverTarget?.(null);
    procedural.subject.root.removeFromParent();
    procedural.subject.dispose();
    procedural = null;
  };
  const select = (asset: ProductAsset, appearance?: ProductAppearance, frontYaw = 0) => {
    if (disposed) return;
    if (contextLost || captureGate.busy) { queuedSelection = { asset, appearance, frontYaw }; return; }
    cancelHoverRaf();
    setActiveHover(null);
    detachProcedural();
    const nextKey = mockupSelectionKey(asset, appearance, frontYaw);
    if (nextKey === desiredKey && readyRevision === revision && statusPhase === 'ready') { emit('ready'); return; }
    desired = { asset, appearance, frontYaw: Number.isFinite(frontYaw) ? frontYaw : 0 }; desiredKey = nextKey;
    const nextSettings = isBasilHighAsset(asset) ? basilHighPresentation() : DEFAULT_VIEWER_PRESENTATION;
    if (settings.environment.src !== nextSettings.environment.src) {
      settings = nextSettings;
      renderer.toneMapping = settings.toneMapping === 'aces' ? THREE.ACESFilmicToneMapping : THREE.NeutralToneMapping;
      renderer.toneMappingExposure = settings.exposure;
      outputMaterial.defines = { [settings.toneMapping === 'aces' ? 'ACES_FILMIC_TONE_MAPPING' : 'NEUTRAL_TONE_MAPPING']: '', SRGB_TRANSFER: '' };
      outputMaterial.needsUpdate = true;
      lights.forEach((light, index) => { light.color.set(settings.lights[index].color); light.intensity = settings.lights[index].intensity; });
      environmentReady = loadEnvironment();
    }
    if (pointers.size) cancelPointers();
    const thisRevision = ++revision;
    request?.abort(); request = new AbortController(); const signal = request.signal;
    // Invalidate an older label request on the outgoing model. Its stable cached
    // appearance remains visible while a different model or label is preparing.
    if (active) void active.pool.apply(active.committedAppearance).catch(() => {});
    const current = () => !disposed && !signal.aborted && revision === thisRevision;
    readyRevision = -1; prefetch.setEnabled(false); pauseFromInteraction(false);
    const started = performance.now();
    emit(active?.key === modelKey(asset) ? 'loading-label' : 'loading-model');
    void (async () => {
      let candidate: LoadedModel | null = null;
      let failure: MockupStatus['error'] = 'model';
      try {
        const key = modelKey(asset);
        const wantSimplified = isSimplifiedOptics();
        const cachedIdx = active?.key === key ? -1 : cachedModels.findIndex(m => m.key === key);
        if (active?.key === key) {
          candidate = active;
          if (candidate.simplifiedOptics !== wantSimplified) {
            candidate.pool.dispose();
            candidate.pool = createPool(candidate.content, asset);
            candidate.simplifiedOptics = wantSimplified;
          }
        } else if (cachedIdx >= 0) {
          candidate = cachedModels.splice(cachedIdx, 1)[0];
          if (candidate.simplifiedOptics !== wantSimplified) {
            candidate.pool.dispose();
            candidate.pool = createPool(candidate.content, asset);
            candidate.simplifiedOptics = wantSimplified;
          }
          candidates.add(candidate);
        } else {
          // Evict oldest parked model ahead of parsing when LRU is already at capacity.
          while (cachedModels.length >= maxCachedModels) {
            const oldest = cachedModels.shift();
            if (oldest) discard(oldest);
          }
          const src = assetUrl(asset.src);
          if (!src) throw new Error('Invalid model URL');
          const lease = prefetch.acquireUrl(src);
          let gltf;
          try {
            const download = new AbortController();
            const cancelDownload = () => download.abort();
            signal.addEventListener('abort', cancelDownload, { once: true });
            let buffer: ArrayBuffer;
            try {
              // If lease.url is a blob: URL from resource-prefetch, fetch it directly;
              // otherwise use the shared deduplicated ArrayBuffer LRU cache (pre-warmed on hover/idle).
              if (lease.url.startsWith('blob:')) {
                const response = await abortable(fetch(lease.url, { signal: download.signal, credentials: 'same-origin' }), signal, 30000);
                if (!response.ok) throw new Error('Model download failed');
                buffer = await abortable(response.arrayBuffer(), signal, 30000);
              } else {
                buffer = await abortable(fetchModelArrayBuffer(lease.url, download.signal), signal, 30000);
              }
            } finally {
              signal.removeEventListener('abort', cancelDownload); download.abort();
            }
            const parsing = loader.parseAsync(buffer, THREE.LoaderUtils.extractUrlBase(publicUrl(src)));
            // parse/decode cannot be aborted by GLTFLoader; late results retain an
            // explicit owner and are disposed even after timeout/navigation.
            let abandonParsing = false;
            parsing.then(result => { if (!current() || abandonParsing) disposeProduct(result.scene); }, () => {});
            try { gltf = await abortable(parsing, signal, 45000); } catch (error) { abandonParsing = true; throw error; }
          } finally { lease.release(); }
          if (!current()) return;
          const stepStart = performance.now();
          const unwanted: THREE.Object3D[] = [];
          gltf.scene.traverse(node => { if (node instanceof THREE.Light || node instanceof THREE.Camera) unwanted.push(node); });
          unwanted.forEach(node => node.removeFromParent());
          if (asset.packaging === 'cup') {
            morphPaperCupScene(gltf.scene, asset.id);
          } else if (asset.packaging === 'pouch' && isBoxPouchModel(asset.id)) {
            morphBoxPouchScene(gltf.scene, asset.id);
          }
          const content = new THREE.Group(); content.add(gltf.scene);
          if (asset.orientation) content.rotation.set(...asset.orientation);
          content.updateMatrixWorld(true);
          const original = measureProductBounds(content);
          const size = original.getSize(new THREE.Vector3());
          if (!Number.isFinite(size.length()) || size.length() <= 0) { disposeProduct(content); throw new Error('Model has empty bounds'); }
          const originalCenter = original.getCenter(new THREE.Vector3());
          content.position.sub(originalCenter); content.updateMatrixWorld(true);
          const bounds = original.clone().translate(originalCenter.clone().negate());
          const root = new THREE.Group(); root.add(content);
          const detachedTextures = neutralizeMockupLabelArtwork(content, asset);
          candidate = { root, content, bounds, radius: bounds.getBoundingSphere(new THREE.Sphere()).radius,
            asset, key, pool: createPool(content, asset), simplifiedOptics: wantSimplified, recent: [], detachedTextures };
          candidate.bubbles = createEnergyDrinkBubbles(content, asset);
          if (candidate.bubbles) root.add(candidate.bubbles.mesh);
          candidates.add(candidate);
          // Yield to browser paint/input between heavy geometry setup and shader/BVH material build
          // so UI tabs and hover animations stay responsive at 60 FPS during cold model loads.
          if (performance.now() - stepStart > 8) {
            await new Promise<void>(resolve => setTimeout(resolve, 0));
          }
        }
        if (!current()) { if (candidate !== active) recycle(candidate); return; }
        emit('preparing');
        await abortable(environmentReady, signal, 45000);
        if (!current()) { if (candidate !== active) recycle(candidate); return; }
        failure = 'label'; emit(appearance ? 'loading-label' : 'preparing');
        const appearanceKey = JSON.stringify(appearance ?? null);
        candidate.recent = [appearance, ...candidate.recent.filter(value => JSON.stringify(value ?? null) !== appearanceKey)].slice(0, capacity);
        candidate.pool.setWindow(candidate.recent);
        host.dataset.labelCacheHit = candidate.pool.has(appearance) ? 'true' : 'false';
        await abortable(candidate.pool.apply(appearance), signal, 45000);
        if (!current()) { if (candidate !== active) recycle(candidate); return; }
        emit('preparing');
        const changingModel = candidate !== active;
        if (changingModel) {
          recycle(active); active = candidate; candidates.delete(candidate); product.add(candidate.root);
          product.quaternion.copy(sceneMode !== 'studio' && animation.mode === 'showcase' ? rest : new THREE.Quaternion());
          pose.copy(product.quaternion); targetPose.copy(pose); lastInputAt = -Infinity; returnFrom = null;
        }
        const previousYaw = candidate.root.rotation.y;
        candidate.asset = asset; candidate.root.rotation.y = desired!.frontYaw; candidate.committedAppearance = appearance;
        candidate.pool.setLiveOverrides?.(materialOverrides);
        if (candidate.asset.packaging === 'cup') {
          applyCupLidVisibility(candidate.content, materialOverrides.cap?.visible !== false);
          applyCupLidHoleSize(candidate.content, materialOverrides.cap?.lidHoleSize ?? 1);
          applyCupSleeveVisibility(candidate.content, materialOverrides.sleeve?.visible !== false);
        }
        candidate.bubbles?.set(materialOverrides);
        host.dataset.sparklingCount = String(candidate.bubbles?.mesh.count ?? 0);
        // Bounds belong to the upright model, not its currently animated parent.
        // Skip rescanning 200k+ vertices when frontYaw is unchanged and zero.
        if (Math.abs(candidate.root.rotation.y - previousYaw) > 1e-7) {
          candidate.root.removeFromParent(); candidate.root.updateMatrixWorld(true);
          candidate.bounds = measureProductBounds(candidate.root);
          product.add(candidate.root); product.updateMatrixWorld(true);
        }
        previewBackdrop.invalidate();
        // Reset adaptive downscaling whenever committing a model so heavy bottle
        // slowdowns never carry over into lighter cans or cartons.
        resetAdaptiveBudget();
        resize();
        studioGround.setFloorY(candidate.bounds.min.y);
        studioGround.setRadius(candidate.radius);
        syncProceduralStudioLighting();
        lights.forEach((light, index) => light.position.set(...settings.lights[index].position).multiplyScalar(candidate!.radius));
        syncStudioSpotLight();
        if (changingModel) fit(sceneMode === 'studio' ? 'view-4' : animation.mode === 'showcase' ? 'front' : 'view-1'); else requestRender();
        // The shared pool prepared textures and shaders against the ready studio
        // environment before commit. Render that revision before capture becomes ready.
        if (previewTarget && isVisible()) { renderTo(previewTarget, null, camera); renderFrames++; }
        readyRevision = thisRevision; host.dataset.labelSwitchMs = String(Math.round(performance.now() - started));
        host.dataset.productId = asset.id; emit('ready'); requestRender();
        prefetch.configure(candidate.recent.map(value => ({ asset, appearance: value })));
        prefetch.setEnabled(isVisible() && !isSimplifiedOptics());
      } catch (error) {
        if (candidate && candidate !== active) {
          if (error instanceof DOMException && error.name === 'AbortError') recycle(candidate);
          else discard(candidate);
        }
        if (candidate && candidate === active && current()) void candidate.pool.apply(candidate.committedAppearance).catch(() => {});
        if (current()) emit('error', failure, error instanceof Error ? error.message : '3D selection failed');
      }
    })();
  };
  const setBackground = (value: MockupBackground) => {
    if (disposed || captureGate.busy) return;
    websiteBackground = value;
    const effective = sceneMode === 'studio' ? { type: 'white' as const } : value;
    const sig = `${sceneMode}:${effective.type}:${effective.color ?? ''}:${effective.colorEnd ?? ''}`;
    if (sig === lastBackgroundSig) return;
    lastBackgroundSig = sig;
    const base = { white: '#ffffff', gray: '#e7e9e8', dark: '#162a24', color: safeColor(effective.color, '#dcece4'), gradient: safeColor(effective.color, '#f0f8f3'), transparent: '#000000' }[effective.type];
    outputUniforms.backgroundTop.value.set(base);
    outputUniforms.backgroundBottom.value.set(effective.type === 'gradient' ? safeColor(effective.colorEnd, '#bfd9ca') : base);
    outputUniforms.backgroundAlpha.value = effective.type === 'transparent' ? 0 : 1;
    host.dataset.background = effective.type; previewBackdrop.invalidate(); requestRender();
  };
  const manualCamera = (preset: MockupCameraPreset) => {
    if (disposed || captureGate.busy) return;
    clearPan(); clearOrbit(); clearFov();
    const wasAnimated = animation.mode !== 'off';
    cancelPointers();
    // Clear OrbitControls momentum without advancing the visible camera.
    const position = camera.position.clone(), target = controls.target.clone();
    controls.enableDamping = false; controls.update();
    camera.position.copy(position); controls.target.copy(target); camera.lookAt(target); controls.update();
    controls.enableDamping = true;
    if (animation.mode !== 'off' || animation.playing) {
      animation = { ...animation, mode: 'off', playing: false };
      controls.enableRotate = true; controls.enableZoom = true;
      host.dataset.motionMode = 'off';
    }
    // Exiting the web showcase returns its tilted object to the idle pose.
    // Subsequent preset views change the camera only.
    if (wasAnimated) { product.quaternion.identity(); pose.identity(); targetPose.identity(); }
    returnFrom = null; lastInputAt = -Infinity;
    controls.maxPolarAngle = Math.PI - 0.04;
    host.dataset.cameraPreset = preset; host.dataset.cameraPresetState = 'moving';
    pauseFromInteraction(); fit(preset, !matchMedia('(prefers-reduced-motion: reduce)').matches);
  };
  const rotateProduct = (axis: THREE.Vector3, angle: number) => {
    candidatePose.copy(targetPose).premultiply(dragStep.setFromAxisAngle(axis, angle)).normalize();
    up.set(0, 1, 0).applyQuaternion(candidatePose);
    if (up.y >= -0.25) targetPose.copy(candidatePose);
    lastInputAt = motionTime; returnFrom = null; requestRender();
  };
  const activeShowcasePinchDistance = (): number => {
    if (pointers.size !== 2) return 0;
    const iter = pointers.values();
    const a = iter.next().value;
    const b = iter.next().value;
    if (!a || !b) return 0;
    return Math.hypot(b.x - a.x, b.y - a.y);
  };
  const pointerDown = (event: PointerEvent) => {
    if (interactivePickingEnabled && !captureGate.busy && !contextLost && event.button === 0 && !clickCandidate) {
      clickCandidate = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        startTime: performance.now(),
        moved: false,
      };
      if (animation.mode !== 'showcase' && !activeHoverTarget) {
        orbitDragging = true;
        applyInteractiveCursor();
      }
    }
    const rootObj = procedural?.subject.root ?? active?.root;
    if (animation.mode !== 'showcase' || !rootObj || captureGate.busy || contextLost || event.button !== 0 || pointers.has(event.pointerId)) return;
    if (!fullTouchViewport) {
      if ((event.pointerType === 'touch' || event.pointerType === 'pen') && event.target !== hitRegion.element) return;
      const rect = canvas.getBoundingClientRect();
      if (!(rect.width > 0 && rect.height > 0)) return;
      pointer.set((event.clientX - rect.left) / rect.width * 2 - 1, 1 - (event.clientY - rect.top) / rect.height * 2);
      product.updateWorldMatrix(true, true); camera.updateMatrixWorld(); raycaster.setFromCamera(pointer, camera);
      if (!hitVisibleProduct(raycaster, visibleProductGestureMeshes(rootObj))) return;
    }
    targetPose.copy(pose); returnFrom = null;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    try { canvas.setPointerCapture(event.pointerId); } catch { pointers.delete(event.pointerId); return; }
    showcasePinchDist = activeShowcasePinchDistance();
    dragging = true; hitRegion.beginDrag(); applyInteractiveCursor();
    lastInputAt = motionTime; requestRender();
  };
  const pointerMove = (event: PointerEvent) => {
    if (clickCandidate && clickCandidate.pointerId === event.pointerId) {
      const travel = Math.hypot(event.clientX - clickCandidate.startX, event.clientY - clickCandidate.startY);
      if (travel > 5 && !clickCandidate.moved) {
        clickCandidate.moved = true;
        if (animation.mode !== 'showcase') orbitDragging = true;
        cancelHoverRaf();
        setActiveHover(null);
        applyInteractiveCursor();
      }
    }
    const previous = pointers.get(event.pointerId);
    if (previous) {
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (pointers.size === 2 && fullTouchViewport) {
        const nextDist = activeShowcasePinchDistance();
        if (showcasePinchDist > 4 && nextDist > 4) {
          zoomCamera(THREE.MathUtils.clamp(nextDist / showcasePinchDist, 0.75, 1.35));
        }
        showcasePinchDist = nextDist;
        return;
      }
      if (pointers.size > 1) return;
      const bounds = canvas.getBoundingClientRect();
      const dx = (event.clientX - previous.x) * (bounds.width > 0 ? host.clientWidth / bounds.width : 1);
      const dy = (event.clientY - previous.y) * (bounds.height > 0 ? host.clientHeight / bounds.height : 1);
      const distance = Math.hypot(dx, dy);
      if (distance < 0.1) return;
      rotateProduct(dragAxis.set(dy, dx, 0).normalize(), Math.min(distance * 0.008, 0.24));
      return;
    }
    if (
      interactivePickingEnabled &&
      event.pointerType === 'mouse' &&
      event.buttons === 0 &&
      !dragging &&
      !orbitDragging &&
      !clickCandidate
    ) {
      hoverPendingCoords = { x: event.clientX, y: event.clientY };
      if (!hoverRaf) {
        hoverRaf = requestAnimationFrame(() => {
          hoverRaf = 0;
          const coords = hoverPendingCoords;
          hoverPendingCoords = null;
          if (!coords || dragging || orbitDragging || clickCandidate) return;
          setActiveHover(pickInteractiveAt(coords.x, coords.y));
        });
      }
    }
  };
  const pointerUp = (event: PointerEvent) => {
    const isLostCapture = event.type === 'lostpointercapture';
    const isCancel = event.type === 'pointercancel';
    let triggerClickPick = false;
    // Note: OrbitControls calls releasePointerCapture() during pointerup, firing
    // `lostpointercapture` synchronously before `pointerup` bubbles to `host`.
    // Never let `lostpointercapture` cancel an unmoved click candidate!
    if (!isLostCapture && clickCandidate && clickCandidate.pointerId === event.pointerId) {
      const elapsed = performance.now() - clickCandidate.startTime;
      triggerClickPick = !isCancel && !clickCandidate.moved && event.button === 0 && elapsed < 480;
      clickCandidate = null;
    }
    if (!isLostCapture) {
      orbitDragging = false;
    }
    const hadShowcasePointer = pointers.delete(event.pointerId);
    if (hadShowcasePointer) {
      if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
      showcasePinchDist = activeShowcasePinchDistance();
      dragging = pointers.size > 0;
      if (!dragging) { hitRegion.endDrag(); lastInputAt = motionTime; }
      requestRender();
    }
    if (triggerClickPick && interactivePickingEnabled) {
      const picked = pickInteractiveAt(event.clientX, event.clientY);
      if (picked) {
        cancelHoverRaf();
        setActiveHover(null);
        options.onPickTarget?.(picked);
        applyInteractiveCursor();
        return;
      }
    }
    applyInteractiveCursor();
  };
  const pointerLeave = () => {
    cancelHoverRaf();
    if (!dragging && !orbitDragging) {
      clickCandidate = null;
      setActiveHover(null);
    }
  };
  const cancelPointers = () => {
    cancelHoverRaf();
    clickCandidate = null;
    orbitDragging = false;
    const ids = [...pointers.keys()]; pointers.clear(); showcasePinchDist = 0; dragging = false;
    hitRegion.endDrag();
    for (const id of ids) if (canvas.hasPointerCapture(id)) {
      try { canvas.releasePointerCapture(id); } catch { /* The browser may have cancelled capture already. */ }
    }
    setActiveHover(null);
    applyInteractiveCursor();
    lastInputAt = motionTime;
  };
  const zoomCamera = (factor: number) => {
    if (disposed || captureGate.busy || !Number.isFinite(factor) || factor <= 0) return;
    fovTarget = null;
    cameraTransition = null; pauseFromInteraction();
    const direction = camera.position.clone().sub(controls.target);
    direction.setLength(THREE.MathUtils.clamp(direction.length() / factor, controls.minDistance, controls.maxDistance));
    camera.position.copy(controls.target).add(direction); controls.update(); requestRender();
  };
  const applyLiveFov = (targetFov: number): boolean => {
    const subjectBounds = currentSubjectBounds();
    if (!subjectBounds) return false;
    const clampedFov = THREE.MathUtils.clamp(targetFov, FOV_MIN_DEG, FOV_MAX_DEG);
    const oldFov = camera.fov;
    if (Math.abs(clampedFov - oldFov) < 1e-4) return false;

    const isProcedural = Boolean(procedural && !active);
    const tilted = animation.mode === 'showcase' || Math.abs(product.rotation.x) + Math.abs(product.rotation.z) > 0.00001;
    const bounds = tilted
      ? mockupShowcaseBounds(subjectBounds, animation.mode === 'showcase' ? rest : product.quaternion)
      : mockupOrbitBounds(subjectBounds);
    const offset = camera.position.clone().sub(controls.target);
    const currentDistance = Math.max(offset.length(), 0.0001);
    const direction = offset.divideScalar(currentDistance);
    const solved = dollyZoomDistanceForFov(
      bounds,
      direction,
      aspect,
      oldFov,
      clampedFov,
      currentDistance,
      currentSubjectRadius(),
      isProcedural ? 0.72 : 0.78,
    );

    fitDistance = solved.fitDistance;
    controls.minDistance = solved.minDistance;
    controls.maxDistance = solved.maxDistance;
    camera.far = Math.max(sceneMode === 'studio' ? 30 : 10, solved.fitDistance * 30);
    camera.fov = clampedFov;
    camera.updateProjectionMatrix();
    camera.position.copy(controls.target).addScaledVector(direction, solved.distance);
    camera.lookAt(controls.target);
    controls.update();
    focal = 'standard';
    host.dataset.cameraFov = String(clampedFov);
    return true;
  };
  const adjustFov = (deltaDegrees: number) => {
    const subjectBounds = currentSubjectBounds();
    if (disposed || captureGate.busy || !subjectBounds || !Number.isFinite(deltaDegrees) || deltaDegrees === 0) return;
    const baseFov = fovTarget ?? camera.fov;
    const nextFov = THREE.MathUtils.clamp(baseFov + deltaDegrees, FOV_MIN_DEG, FOV_MAX_DEG);
    if (Math.abs(nextFov - camera.fov) < 0.001 && fovTarget === null) return;

    const wasActive = fovTarget !== null || Math.abs(fovInput) > 0.0001 || Math.abs(fovVelocity) > 0.0005;
    fovInput = 0;
    fovVelocity = 0;
    cameraTransition = null;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      fovTarget = null;
      if (!wasActive) pauseFromInteraction();
      if (applyLiveFov(nextFov)) requestRender();
      return;
    }
    fovTarget = nextFov;
    host.dataset.cameraFov = String(nextFov);
    if (!wasActive) {
      pauseFromInteraction();
    } else {
      requestRender();
    }
  };
  const setFovVelocity = (direction: number) => {
    if (disposed || captureGate.busy || !Number.isFinite(direction)) return;
    const clamped = THREE.MathUtils.clamp(direction, -1, 1);
    const hadInput = Math.abs(fovInput) > 0.0001;
    fovInput = clamped;
    if (clamped !== 0) {
      fovTarget = null;
      cameraTransition = null;
      if (!hadInput) {
        pauseFromInteraction();
      } else {
        requestRender();
      }
    } else if (Math.abs(fovVelocity) > 0.0005) {
      requestRender();
    }
  };
  const computeClampedPanDelta = (
    subjectBounds: THREE.Box3,
    horizontal: number,
    vertical: number,
    liveDistance = Math.max(0.01, camera.position.distanceTo(controls.target)),
  ) => {
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion).normalize();
    const camUp = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion).normalize();
    const delta = right.multiplyScalar(horizontal).add(camUp.multiplyScalar(vertical));
    const center = subjectBounds.getCenter(new THREE.Vector3());
    const nextTarget = controls.target.clone().add(delta);
    const maxOffset = Math.max(currentSubjectRadius() * 14, fitDistance * 5, liveDistance * 4, 2);
    const offset = nextTarget.clone().sub(center);
    if (offset.length() > maxOffset) nextTarget.copy(center).add(offset.setLength(maxOffset));
    return nextTarget.sub(controls.target);
  };
  const panView = (horizontal: number, vertical: number) => {
    if (disposed || captureGate.busy || !Number.isFinite(horizontal) || !Number.isFinite(vertical)) return;
    cameraTransition = null; pauseFromInteraction();
    const subjectBounds = currentSubjectBounds();
    if (!subjectBounds) return;
    const applied = computeClampedPanDelta(subjectBounds, horizontal, vertical);
    const nextTarget = controls.target.clone().add(applied);
    cameraTransition = {
      fromPosition: camera.position.clone(), fromTarget: controls.target.clone(),
      toPosition: camera.position.clone().add(applied), toTarget: nextTarget,
      fromFov: camera.fov, toFov: camera.fov,
      startedAt: performance.now(), duration: 180,
    };
    requestRender();
  };
  const setPanVelocity = (horizontal: number, vertical: number) => {
    if (disposed || captureGate.busy || !Number.isFinite(horizontal) || !Number.isFinite(vertical)) return;
    const len = Math.hypot(horizontal, vertical);
    const nx = len > 1 ? horizontal / len : horizontal;
    const ny = len > 1 ? vertical / len : vertical;
    const hadInput = panInput.lengthSq() > 0;
    panInput.set(nx, ny);
    if (nx !== 0 || ny !== 0) {
      cameraTransition = null;
      if (!hadInput) {
        pauseFromInteraction();
      } else {
        requestRender();
      }
    } else if (panVelocity.lengthSq() > 0) {
      requestRender();
    }
  };
  const setOrbitVelocity = (yaw: number, pitch = 0) => {
    if (disposed || captureGate.busy || !Number.isFinite(yaw) || !Number.isFinite(pitch)) return;
    const nyaw = THREE.MathUtils.clamp(yaw, -1, 1);
    const npitch = THREE.MathUtils.clamp(pitch, -1, 1);
    const hadInput = orbitInput.lengthSq() > 0;
    orbitInput.set(nyaw, npitch);
    if (nyaw !== 0 || npitch !== 0) {
      cameraTransition = null;
      if (!hadInput) {
        pauseFromInteraction();
      } else {
        requestRender();
      }
    } else if (orbitVelocity.lengthSq() > 0) {
      requestRender();
    }
  };
  const wheel = (event: WheelEvent) => {
    if (options.enableWheelZoom === false || animation.mode !== 'showcase' || !hasSubject() || !isVisible() || captureGate.busy || event.ctrlKey) return;
    event.preventDefault();
    const pixels = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? host.clientHeight : 1);
    zoomCamera(Math.exp(THREE.MathUtils.clamp(-pixels * 0.001 * controls.zoomSpeed, -0.5, 0.5)));
  };
  const blockNativeTouchMove = (event: TouchEvent) => {
    if (fullTouchViewport && event.cancelable) event.preventDefault();
  };
  const blockSafariGesture = (event: Event) => {
    if (fullTouchViewport && event.cancelable) event.preventDefault();
  };
  host.addEventListener('pointerdown', pointerDown); host.addEventListener('pointermove', pointerMove);
  host.addEventListener('pointerup', pointerUp); host.addEventListener('pointercancel', pointerUp);
  host.addEventListener('pointerleave', pointerLeave);
  canvas.addEventListener('lostpointercapture', pointerUp);
  host.addEventListener('wheel', wheel, { passive: false });
  if (fullTouchViewport) {
    host.addEventListener('touchmove', blockNativeTouchMove, { passive: false });
    host.addEventListener('gesturestart', blockSafariGesture, { passive: false });
    host.addEventListener('gesturechange', blockSafariGesture, { passive: false });
  }
  const onControlsStart = () => { if (!captureGate.busy) { clearOrbit(); clearFov(); cameraTransition = null; pauseFromInteraction(); } };
  const onControlsEnd = () => {
    orbitDragging = false;
    if (clickCandidate?.moved) clickCandidate = null;
    applyInteractiveCursor();
  };
  const onControlsChange = () => requestRender();
  controls.addEventListener('start', onControlsStart); controls.addEventListener('end', onControlsEnd); controls.addEventListener('change', onControlsChange);
  const syncVisibility = () => {
    if (!isVisible()) { cancelIdleRefine(); cancelPointers(); hitRegion.clear(); if (raf) cancelAnimationFrame(raf); raf = 0; prefetch.setEnabled(false); }
    else { lastTime = performance.now(); prefetch.setEnabled(readyRevision === revision && !isSimplifiedOptics()); requestRender(); }
  };
  const lostContext = (event: Event) => {
    event.preventDefault(); cancelIdleRefine(); contextLost = true; readyRevision = -1; request?.abort(); exportAbort?.abort();
    while (cachedModels.length) discard(cachedModels.pop()!);
    safeMode = true;
    markWebglSafeMode(true);
    autoCalibratedTier = 'low';
    reportQuality();
    controls.enabled = false; syncVisibility();
    emit('error', 'webgl', 'WebGL context lost. Switching to Safe Low mode — click Try again or reload.');
  };
  const restoredContext = () => {
    if (disposed) return;
    contextLost = false; controls.enabled = true;
    safeMode = true;
    markWebglSafeMode(true);
    autoCalibratedTier = 'low';
    reportQuality();
    disposePresetPmremCache();
    prewarmDone = false;
    environmentTarget?.dispose(); environmentTarget = null;
    environmentReady = loadEnvironment();
    const next = queuedSelection ?? desired; queuedSelection = null;
    if (next) {
      desiredKey = '';
      select(next.asset, next.appearance, next.frontYaw);
    }
    syncVisibility();
  };
  canvas.addEventListener('webglcontextlost', lostContext); canvas.addEventListener('webglcontextrestored', restoredContext);
  document.addEventListener('visibilitychange', syncVisibility);
  const resizeObserver = new ResizeObserver(resize); resizeObserver.observe(host);
  // CSS zoom may change without changing the host's logical content box, so
  // ResizeObserver alone cannot notice every desktop scale adjustment.
  const scaledSurface = host.closest('[data-labellab-surface]');
  const scaleObserver = scaledSurface ? new MutationObserver(resize) : null;
  if (scaledSurface) scaleObserver?.observe(scaledSurface, { attributes: true, attributeFilter: ['style'] });
  window.addEventListener('resize', resize);
  const intersection = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; syncVisibility(); }); intersection.observe(host);
  reportQuality();
  resize();

  return {
    select,
    setProceduralSubject(subject) {
      if (disposed) return;
      if (subject && procedural?.subject === subject) return;
      request?.abort(); request = null;
      queuedSelection = null;
      cancelHoverRaf();
      setActiveHover(null);
      if (pointers.size) cancelPointers();
      detachProcedural();
      if (active) { recycle(active); active = null; }
      desired = null; desiredKey = '';
      if (!subject) {
        revision++; readyRevision = -1;
        syncProceduralStudioLighting();
        requestRender();
        return;
      }
      const thisRevision = ++revision;
      product.add(subject.root);
      product.quaternion.copy(sceneMode !== 'studio' && animation.mode === 'showcase' ? rest : new THREE.Quaternion());
      pose.copy(product.quaternion); targetPose.copy(pose); lastInputAt = -Infinity; returnFrom = null;
      const bounds = subject.getBounds();
      const radius = Math.max(0.002, bounds.getBoundingSphere(new THREE.Sphere()).radius);
      procedural = { subject, bounds, radius };
      host.dataset.productId = subject.id;
      void environmentReady.then(() => {
        if (disposed || revision !== thisRevision || procedural?.subject !== subject) return;
        const freshBounds = subject.getBounds();
        procedural.bounds = freshBounds;
        procedural.radius = Math.max(0.002, freshBounds.getBoundingSphere(new THREE.Sphere()).radius);
        resetAdaptiveBudget();
        resize();
        syncGroundToSubject();
        syncProceduralStudioLighting();
        fit('three-quarter', false, 32);
        if (previewTarget && isVisible()) { renderTo(previewTarget, null, camera); renderFrames++; }
        readyRevision = thisRevision;
        emit('ready');
        requestRender();
      });
    },
    refreshProceduralBounds(refreshOptions) {
      if (disposed || !procedural) return;
      host.dataset.productId = procedural.subject.id;
      const nextBounds = procedural.subject.getBounds();
      procedural.bounds = nextBounds;
      procedural.radius = Math.max(0.002, nextBounds.getBoundingSphere(new THREE.Sphere()).radius);
      syncGroundToSubject();
      syncProceduralStudioLighting();
      if (refreshOptions?.refitCamera) {
        fit(undefined, false);
      } else {
        const viewDir = camera.position.clone().sub(controls.target);
        const curDist = viewDir.length();
        const safeDir = curDist > 1e-6 ? viewDir.divideScalar(curDist) : mockupCameraDirection('three-quarter');
        const idealFit = fitMockupCamera(nextBounds, safeDir, aspect, camera.fov, 0.72);
        fitDistance = idealFit;
        controls.minDistance = Math.max(procedural.radius * 0.65, idealFit * 0.2, 0.004);
        controls.maxDistance = Math.max(idealFit * 6, procedural.radius * 18);
        const nextFar = Math.max(sceneMode === 'studio' ? 30 : 10, idealFit * 30, procedural.radius * 40);
        if (camera.far !== nextFar) {
          camera.far = nextFar;
          camera.updateProjectionMatrix();
        }
        // Only pull camera back / zoom in automatically when dramatic size edits would put the
        // camera inside the grown box or leave a miniature box as a tiny distant speck.
        if (curDist < procedural.radius * 1.15 || curDist > idealFit * 4.5) {
          const nextTarget = nextBounds.getCenter(new THREE.Vector3());
          controls.target.copy(nextTarget);
          camera.position.copy(nextTarget).addScaledVector(safeDir, idealFit);
          camera.lookAt(controls.target);
          controls.update();
        }
      }
      requestRender();
    },
    setCameraAngles(yawDegrees, pitchDegrees, targetFov = 32, animate = true) {
      const subjectBounds = currentSubjectBounds();
      if (disposed || captureGate.busy || !subjectBounds) return;
      clearPan(); clearOrbit(); clearFov();
      const wasAnimated = animation.mode !== 'off';
      cancelPointers();
      if (animation.mode !== 'off' || animation.playing) {
        animation = { ...animation, mode: 'off', playing: false };
        controls.enableRotate = true; controls.enableZoom = true;
        host.dataset.motionMode = 'off';
      }
      if (wasAnimated) { product.quaternion.identity(); pose.identity(); targetPose.identity(); }
      returnFrom = null; lastInputAt = -Infinity;
      const yawRad = THREE.MathUtils.degToRad(yawDegrees);
      const pitchRad = THREE.MathUtils.degToRad(THREE.MathUtils.clamp(pitchDegrees, -88, 88));
      const direction = new THREE.Vector3(
        Math.sin(yawRad) * Math.cos(pitchRad),
        Math.sin(pitchRad),
        Math.cos(yawRad) * Math.cos(pitchRad),
      ).normalize();
      const fov = THREE.MathUtils.clamp(targetFov, 15, 65);
      const nextDistance = fitMockupCamera(subjectBounds, direction, aspect, fov, 0.72);
      fitDistance = nextDistance;
      const nextTarget = subjectBounds.getCenter(new THREE.Vector3());
      const nextPosition = nextTarget.clone().addScaledVector(direction, nextDistance);
      controls.minDistance = Math.max(currentSubjectRadius() * 0.55, nextDistance * 0.25);
      controls.maxDistance = nextDistance * 6;
      camera.far = Math.max(sceneMode === 'studio' ? 30 : 10, nextDistance * 30);
      if (animate && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        cameraTransition = {
          fromPosition: camera.position.clone(), fromTarget: controls.target.clone(),
          toPosition: nextPosition, toTarget: nextTarget,
          fromFov: camera.fov, toFov: fov,
          startedAt: performance.now(), duration: 480,
        };
      } else {
        cameraTransition = null;
        camera.fov = fov; camera.updateProjectionMatrix();
        controls.target.copy(nextTarget); camera.position.copy(nextPosition);
        camera.lookAt(controls.target); controls.update();
      }
      pauseFromInteraction();
      requestRender();
    },
    getCanvas() { return canvas; },
    setSceneMode(mode) {
      if (disposed || captureGate.busy || mode === sceneMode) return;
      cancelPointers(); hitRegion.clear();
      sceneMode = mode;
      studioGround.setEnabled(mode === 'studio');
      if (mode === 'studio') {
        animation = { mode: 'off', speed: 1, playing: false };
        product.quaternion.identity(); pose.identity(); targetPose.identity(); returnFrom = null;
        controls.enableRotate = true; controls.enableZoom = true;
        controls.maxPolarAngle = Math.PI / 2 - .015;
        if (hasSubject()) syncGroundToSubject();
      } else controls.maxPolarAngle = Math.PI - .04;
      lastBackgroundSig = '';
      setBackground(websiteBackground);
      host.dataset.sceneMode = mode;
      fit(procedural ? 'three-quarter' : mode === 'studio' ? 'view-4' : animation.mode === 'showcase' ? 'front' : 'view-1'); requestRender();
    },
    setMaterialOverrides(overrides = {}) {
      if (disposed || captureGate.busy) return;
      const hoveredSlot = activeHoverTarget?.kind === 'bottle-label' && active ? (activeHoverTarget.slot ?? 'label') : null;
      if (hoveredSlot) restoreSingleLabelHover();
      materialOverrides = overrides;
      if (readyRevision === revision) active?.pool.setLiveOverrides?.(overrides);
      if (readyRevision === revision && active?.asset.packaging === 'cup') {
        applyCupLidVisibility(active.content, overrides.cap?.visible !== false);
        applyCupLidHoleSize(active.content, overrides.cap?.lidHoleSize ?? 1);
        applyCupSleeveVisibility(active.content, overrides.sleeve?.visible !== false);
      }
      if (readyRevision === revision) active?.bubbles?.set(overrides);
      if (readyRevision === revision) host.dataset.sparklingCount = String(active?.bubbles?.mesh.count ?? 0);
      if (hoveredSlot) applySingleLabelHover(hoveredSlot);
      requestRender();
    },
    setCamera: manualCamera,
    setFocalLength(preset) {
      if (disposed || captureGate.busy || !(preset in MOCKUP_FOCAL_FOV)) return;
      clearFov();
      focal = preset; camera.fov = MOCKUP_FOCAL_FOV[focal]; camera.updateProjectionMatrix();
      host.dataset.focalLength = focal; host.dataset.cameraFov = String(camera.fov);
      fit(); requestRender();
    },
    setQualityPreference(next) {
      if (disposed) return;
      const normalized = parseQualityPreference(next);
      if (normalized === qualityPreference) return;
      qualityPreference = normalized;
      if (normalized === 'high' || normalized === 'ultra') {
        safeMode = false;
        markWebglSafeMode(false);
      } else if (normalized === 'auto') {
        autoCalibratedTier = safeMode ? 'low' : detectedTier;
      }
      resetAdaptiveBudget();
      resize();
      if (procedural && !active) syncProceduralStudioLighting();
      if (
        active &&
        (active.asset.packaging === 'glass' || active.asset.packaging === 'pet') &&
        active.simplifiedOptics !== isSimplifiedOptics()
      ) {
        desiredKey = '';
        select(active.asset, active.committedAppearance, active.root.rotation.y);
        return;
      }
      requestRender();
    },
    setEnvironment(next) {
      if (disposed) return;
      const normalized = normalizeEnvironmentPresetId(next);
      if (normalized === environmentPresetId && scene.environment && settings === DEFAULT_VIEWER_PRESENTATION) return;
      environmentPresetId = normalized;
      cancelIdleRefine();
      environmentReady = loadEnvironment();
    },
    setSpotLight(next) {
      if (disposed) return;
      spotLightConfig = sanitizeSpotLightConfig(next);
      syncStudioSpotLight();
      cancelIdleRefine();
      requestRender();
    },
    setBackground,
    setPaused(paused) {
      if (disposed || paused === (pausedAt !== null)) return;
      const now = performance.now();
      if (paused) {
        clearPan(); clearOrbit(); clearFov();
        cancelHoverRaf();
        setActiveHover(null);
        cancelIdleRefine();
        pausedAt = now;
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
        sampleDiagnostics();
      } else {
        if (cameraTransition) cameraTransition.startedAt += now - pausedAt!;
        pausedAt = null;
        lastTime = now;
        requestRender();
      }
      host.dataset.renderPaused = String(paused);
    },
    setAnimation(value) {
      if (disposed || captureGate.busy) return;
      if (sceneMode === 'studio' && value.mode === 'showcase') value = { mode: 'off', speed: value.speed, playing: false };
      const previousMode = animation.mode;
      const changed = value.mode !== animation.mode;
      animation = { mode: value.mode, playing: value.mode !== 'off' && value.playing,
        speed: Number.isFinite(value.speed) ? Math.min(3, Math.max(0.2, value.speed)) : 1 };
      if (changed) {
        cancelPointers(); hitRegion.clear();
        controls.enableRotate = animation.mode !== 'showcase';
        controls.enableZoom = animation.mode !== 'showcase';
        if (animation.mode === 'showcase') product.quaternion.copy(rest);
        else if (previousMode === 'showcase' && animation.mode === 'turntable') product.quaternion.identity();
        pose.copy(product.quaternion); targetPose.copy(pose); lastInputAt = -Infinity; returnFrom = null;
        if (animation.mode === 'showcase' || previousMode === 'showcase' && animation.mode === 'turntable') fit('front');
      }
      host.dataset.motionMode = animation.mode;
      lastTime = performance.now(); requestRender();
    },
    setAspect(value) {
      if (disposed || captureGate.busy) return;
      aspect = normalizeMockupAspect(value); resize();
    },
    setDisplayScale(scale = 1) {
      if (disposed || captureGate.busy) return;
      const nextZoom = Number.isFinite(scale) ? THREE.MathUtils.clamp(scale, 0.5, 2) : 1;
      if (Math.abs(camera.zoom - nextZoom) < 1e-6) return;
      camera.zoom = nextZoom;
      camera.updateProjectionMatrix();
      captureCamera.zoom = nextZoom;
      captureCamera.updateProjectionMatrix();
      thumbnailCamera.zoom = nextZoom;
      thumbnailCamera.updateProjectionMatrix();
      requestRender();
    },
    orbitView(yawRadians, pitchRadians) {
      if (disposed || captureGate.busy || !Number.isFinite(yawRadians) || !Number.isFinite(pitchRadians)) return;
      clearOrbit();
      cameraTransition = null;
      if (animation.mode === 'showcase') {
        if (returnFrom || !Number.isFinite(lastInputAt)) targetPose.copy(pose);
        if (Math.abs(yawRadians) > 1e-6) rotateProduct(yawAxis, yawRadians);
        if (Math.abs(pitchRadians) > 1e-6) rotateProduct(new THREE.Vector3(1, 0, 0), pitchRadians);
        return;
      }
      pauseFromInteraction();
      const relative = camera.position.clone().sub(controls.target);
      const spherical = new THREE.Spherical().setFromVector3(relative);
      // Match object-turn direction: positive yaw turns the object right (camera orbits left).
      spherical.theta -= yawRadians;
      spherical.phi = THREE.MathUtils.clamp(spherical.phi + pitchRadians, controls.minPolarAngle, controls.maxPolarAngle);
      camera.position.copy(controls.target).add(new THREE.Vector3().setFromSpherical(spherical));
      camera.lookAt(controls.target);
      controls.update();
      requestRender();
    },
    setOrbitVelocity,
    adjustFov,
    setFovVelocity,
    panView,
    setPanVelocity,
    zoom: zoomCamera,
    requestFrame: requestRender,
    async prewarmMaterials(onProgress) {
      if (disposed || contextLost) {
        onProgress?.(1);
        return;
      }
      if (prewarmDone) {
        onProgress?.(1);
        return;
      }
      if (prewarmPromise) {
        await prewarmPromise;
        onProgress?.(1);
        return;
      }
      prewarmPromise = (async () => {
        try {
          await environmentReady;
          if (disposed || contextLost) return;
          resize();
          await prewarmAllStudioShaders(renderer, scene, camera, previewTarget, {
            simplifiedOptics: isSimplifiedOptics(),
            isAlive: () => !disposed && !contextLost,
            onProgress: (done, total) => {
              onProgress?.(total > 0 ? done / total : 1);
            },
          });
          prewarmDone = true;
        } finally {
          prewarmPromise = null;
        }
      })();
      await prewarmPromise;
      onProgress?.(1);
    },
    setRenderPreview(target, value) {
      thumbnailCanvas = target; thumbnailOptions = value; thumbnailAt = -Infinity;
      if (!target) { thumbnailLinear?.dispose(); thumbnailOutput?.dispose(); thumbnailLinear = null; thumbnailOutput = null; }
      requestRender();
    },
    resetView() {
      if (disposed || captureGate.busy) return;
      clearPan(); clearOrbit(); clearFov();
      cameraTransition = null; cancelPointers(); pauseFromInteraction();
      product.quaternion.copy(animation.mode === 'showcase' ? rest : new THREE.Quaternion());
      pose.copy(product.quaternion); targetPose.copy(pose); lastInputAt = -Infinity; returnFrom = null;
      focal = 'standard'; camera.fov = MOCKUP_FOCAL_FOV[focal]; camera.updateProjectionMatrix();
      host.dataset.focalLength = focal; host.dataset.cameraFov = String(camera.fov); fit(procedural ? 'three-quarter' : sceneMode === 'studio' ? 'view-4' : animation.mode === 'showcase' ? 'front' : 'view-1');
    },
    async capture(captureOptions) {
      if (disposed || contextLost || !hasSubject() || readyRevision !== revision || statusPhase !== 'ready') throw new Error('The selected scene is not ready for export');
      const captureBounds = currentSubjectBounds()!.clone();
      const captureRadius = currentSubjectRadius();
      const exportAspect = normalizeMockupAspect(captureOptions.aspect ?? aspect);
      const snapshotRevision = revision;
      const previousTarget = renderer.getRenderTarget();
      const previousViewport = renderer.getViewport(new THREE.Vector4());
      const previousScissor = renderer.getScissor(new THREE.Vector4());
      const previousScissorTest = renderer.getScissorTest();
      const previousClearColor = renderer.getClearColor(new THREE.Color()); const previousClearAlpha = renderer.getClearAlpha();
      const previousControls = controls.enabled;
      const previousOpticalBounces = scene.userData.opticalMaxBounces;
      const previousPaperBackingScale = scene.userData.paperBackingScale;
      const previousTransmissionScale = renderer.transmissionResolutionScale;
      let linear: THREE.WebGLRenderTarget | null = null;
      let output: THREE.WebGLRenderTarget | null = null;
      let refraction: ReturnType<typeof createExportRefractionSession> | null = null;
      let refractionAtlas: ReturnType<typeof createRefractionAtlas> | null = null;
      let frozenMatte: THREE.WebGLRenderTarget | null = null;
      const refractionCulling: { mesh: THREE.Mesh; enabled: boolean }[] = [];
      const stitched = document.createElement('canvas');
      const tileCanvas = document.createElement('canvas');
      const abortExport = () => exportAbort?.abort();
      return captureGate.run(async () => {
        scene.userData.opticalMaxBounces = isSimplifiedOptics() ? 4 : 8;
        scene.userData.paperBackingScale = 1;
        renderer.transmissionResolutionScale = 1;
        exportAbort = new AbortController(); const signal = exportAbort.signal;
        captureOptions.signal?.addEventListener('abort', abortExport, { once: true });
        if (captureOptions.signal?.aborted) exportAbort.abort();
        cancelHoverRaf();
        setActiveHover(null);
        if (pointers.size) cancelPointers();
        cancelIdleRefine();
        if (raf) cancelAnimationFrame(raf); raf = 0; controls.enabled = false; emit('exporting');
        paintThumbnail(performance.now(), true);
        const gl = renderer.getContext();
        const tierTileCap = isSimplifiedOptics() || gpuTier === 'software' ? 1024 : 1536;
        const maxTileSize = Math.min(tierTileCap, renderer.capabilities.maxTextureSize, gl.getParameter(gl.MAX_RENDERBUFFER_SIZE));
        const size = mockupCaptureSize(captureOptions.longEdge, exportAspect);
        host.dataset.captureSize = `${size.width}x${size.height}`;
        if (signal.aborted) throw mockupAbortError();
        stitched.width = size.width; stitched.height = size.height;
        const context = stitched.getContext('2d'), tileContext = tileCanvas.getContext('2d');
        if (!context || !tileContext) throw new Error('Unable to create the image rendering canvas.');
        if (!captureOptions.transparent) captureOptions.paintBackground?.(context, size.width, size.height);
        const tiled = captureOptions.longEdge >= 4096 || size.longEdge > maxTileSize;
        const tiles = createMockupTiles(size.width, size.height, tiled ? maxTileSize : size.longEdge, tiled ? 64 : 0);
        host.dataset.captureTiles = String(tiles.length);
        host.dataset.captureTransparent = String(Boolean(captureOptions.transparent));
        const frame = frameCamera(captureCamera, size.width, size.height, exportAspect);
        if (procedural && !active) syncProceduralStudioLighting(2048);
        captureOptions.onProgress?.(0);
        let reservoirTiles = 0;
        const exportSamples = Math.min(4, renderer.capabilities.maxSamples);
        const prepareTile = (width: number, height: number) => {
          if (!linear) linear = createLinearTarget(width, height, exportSamples);
          else linear.setSize(width, height);
          if (!output) output = new THREE.WebGLRenderTarget(width, height, { type: THREE.UnsignedByteType, format: THREE.RGBAFormat, depthBuffer: false });
          else output.setSize(width, height);
        };
        if (tiled) {
          refraction = createExportRefractionSession(scene);
          if (refraction.materialCount) {
            // Three skips its native reservoir if no transmissive render item
            // survives tile culling. Keep these draws in the list even for an
            // empty guard tile, so its source cannot reuse a preceding tile.
            scene.traverseVisible(node => {
              if (!(node instanceof THREE.Mesh)) return;
              const materials = Array.isArray(node.material) ? node.material : [node.material];
              if (!materials.some(material => material.visible && material instanceof THREE.MeshPhysicalMaterial && material.transmission > 0)) return;
              refractionCulling.push({ mesh: node, enabled: node.frustumCulled });
              node.frustumCulled = false;
            });
            // Freeze the entire optical background, so refracted UVs may cross
            // tile boundaries without clamping to an independently painted tile.
            if (!captureOptions.transparent && sceneMode === 'website' && captureOptions.paintBackground) {
              frozenCaptureBackdrop = captureBackdrop.update(size.width, size.height, captureOptions.paintBackground);
            } else if (!captureOptions.transparent && sceneMode === 'studio') {
              const scale = Math.min(1, 1536 / size.longEdge);
              frozenMatte = createLinearTarget(Math.max(1, Math.round(size.width * scale)), Math.max(1, Math.round(size.height * scale)));
              captureCamera.setViewOffset(frame.fullWidth * scale, frame.fullHeight * scale,
                frame.offsetX * scale, frame.offsetY * scale, size.width * scale, size.height * scale);
              const productVisible = product.visible, near = captureCamera.near, tone = renderer.toneMapping;
              try {
                product.visible = false;
                captureCamera.near = Math.min(near, Math.max(.00001, captureRadius * .005));
                captureCamera.updateProjectionMatrix();
                renderer.toneMapping = THREE.NoToneMapping;
                renderer.setRenderTarget(frozenMatte); renderer.clear(); renderer.render(scene, captureCamera);
                frozenCaptureBackdrop = frozenMatte.texture;
              } finally {
                product.visible = productVisible; captureCamera.near = near;
                captureCamera.updateProjectionMatrix(); renderer.toneMapping = tone;
              }
            }
            captureCamera.setViewOffset(frame.fullWidth, frame.fullHeight, frame.offsetX, frame.offsetY, size.width, size.height);
            product.updateWorldMatrix(true, false);
            const sourceRect = projectedRefractionRect(captureBounds, product.matrixWorld, captureCamera, size.width, size.height);
            if (sourceRect.width > renderer.capabilities.maxTextureSize || sourceRect.height > renderer.capabilities.maxTextureSize) {
              throw new Error('This device cannot allocate the full-resolution refraction source for this export.');
            }
            refractionAtlas = createRefractionAtlas(renderer, sourceRect, linearType);
            const sourceTiles = createMockupTiles(sourceRect.width, sourceRect.height, maxTileSize, 64);
            reservoirTiles = sourceTiles.length;
            host.dataset.captureRefraction = `${sourceRect.width}x${sourceRect.height}`;
            for (let index = 0; index < sourceTiles.length; index++) {
              if (disposed || signal.aborted || snapshotRevision !== revision) throw mockupAbortError();
              const tile = sourceTiles[index];
              prepareTile(tile.renderWidth, tile.renderHeight);
              const x = sourceRect.x + tile.renderX, y = sourceRect.y + tile.renderY;
              captureCamera.setViewOffset(frame.fullWidth, frame.fullHeight, frame.offsetX + x, frame.offsetY + y, tile.renderWidth, tile.renderHeight);
              renderTo(linear!, output!, captureCamera, captureOptions.transparent, captureBackdrop, captureOptions.paintBackground,
                { x, y, width: tile.renderWidth, height: tile.renderHeight, fullWidth: size.width, fullHeight: size.height });
              const native = refraction.getNativeSource();
              if (!native || native.width !== tile.renderWidth || native.height !== tile.renderHeight) {
                throw new Error('Unable to prepare the full-resolution refraction source.');
              }
              refractionAtlas.copy(native.texture, tile, index === sourceTiles.length - 1);
              captureOptions.onProgress?.((index + 1) / (tiles.length + reservoirTiles + 1));
              await new Promise<void>(resolve => setTimeout(resolve, 0));
            }
            refraction.bindAtlas(refractionAtlas.texture, sourceRect.width, sourceRect.height, sourceRect, size.height, size.width);
            refractionCulling.forEach(({ mesh, enabled }) => { mesh.frustumCulled = enabled; });
            refractionCulling.length = 0;
          }
        }
        const exportSoftboxSamples =
          procedural && !active && shadowKeyLight && renderer.shadowMap.enabled
            ? resolveSoftboxSampleCount(effectiveQualityTier(), 'export')
            : 1;
        host.dataset.captureSoftboxSamples = String(exportSoftboxSamples);
        for (let index = 0; index < tiles.length; index++) {
          if (disposed || signal.aborted || snapshotRevision !== revision) throw mockupAbortError();
          const tile = tiles[index];
          prepareTile(tile.renderWidth, tile.renderHeight);
          refraction?.setTile({ x: tile.renderX, y: tile.renderY, width: tile.renderWidth, height: tile.renderHeight });
          const tileRegion = { x: tile.renderX, y: tile.renderY, width: tile.renderWidth, height: tile.renderHeight, fullWidth: size.width, fullHeight: size.height };
          if (exportSoftboxSamples > 1 && shadowKeyLight) {
            ensureSoftboxAccumTargets(tile.renderWidth, tile.renderHeight);
            const studioTile = sceneMode === 'studio' && !captureOptions.transparent;
            renderer.setClearColor('#000000', 0);
            renderer.setRenderTarget(softboxAccumLinear!);
            renderer.clear(true, false, false);
            if (studioTile) {
              renderer.setRenderTarget(softboxAccumMatte!);
              renderer.clear(true, false, false);
            }
            const allowSubpixelJitter = !refraction?.materialCount;
            const prevCaptureBgAlpha = outputUniforms.backgroundAlpha.value;
            try {
              for (let s = 0; s < exportSoftboxSamples; s++) {
                if (disposed || signal.aborted || snapshotRevision !== revision) throw mockupAbortError();
                computeSoftboxKeyLightPosition(
                  shadowKeyBasePosition,
                  shadowKeyBaseTarget,
                  shadowKeyBaseRadius,
                  s,
                  exportSoftboxSamples,
                  shadowKeyLight.position,
                );
                shadowKeyLight.target.position.copy(shadowKeyBaseTarget);
                shadowKeyLight.target.updateMatrixWorld();
                shadowMapDirty = true;
                softboxLightDisplaced = s > 0;
                const [jx, jy] = allowSubpixelJitter ? computeHaltonJitterPx(s, 0.34) : [0, 0];
                captureCamera.setViewOffset(
                  frame.fullWidth,
                  frame.fullHeight,
                  frame.offsetX + tile.renderX + jx,
                  frame.offsetY + tile.renderY + jy,
                  tile.renderWidth,
                  tile.renderHeight,
                );
                renderTo(linear!, output!, captureCamera, captureOptions.transparent, captureBackdrop, captureOptions.paintBackground, tileRegion, true);
                addTargetIntoAccum(linear!.texture, softboxAccumLinear!);
                if (studioTile && studioMatteTarget) {
                  addTargetIntoAccum(studioMatteTarget.texture, softboxAccumMatte!);
                }
              }
              if (studioTile) {
                outputUniforms.studioMatte.value = softboxAccumMatte!.texture;
                outputUniforms.studioMatteEnabled.value = 1;
              } else {
                outputUniforms.studioMatteEnabled.value = 0;
              }
              outputUniforms.backgroundAlpha.value = captureOptions.transparent ? 0 : prevCaptureBgAlpha;
              outputUniforms.tDiffuse.value = softboxAccumLinear!.texture;
              outputUniforms.toneMappingExposure.value = renderer.toneMappingExposure;
              outputUniforms.accumInvCount.value = 1 / exportSoftboxSamples;
              renderer.setRenderTarget(output!);
              renderer.clear();
              outputQuad.render(renderer);
            } finally {
              outputUniforms.accumInvCount.value = 1;
              outputUniforms.backgroundAlpha.value = prevCaptureBgAlpha;
              restoreSoftboxKeyLight();
            }
          } else {
            captureCamera.setViewOffset(frame.fullWidth, frame.fullHeight, frame.offsetX + tile.renderX, frame.offsetY + tile.renderY, tile.renderWidth, tile.renderHeight);
            renderTo(linear!, output!, captureCamera, captureOptions.transparent, captureBackdrop, captureOptions.paintBackground, tileRegion);
          }
          const pixels = new Uint8Array(tile.renderWidth * tile.renderHeight * 4);
          await abortable(renderer.readRenderTargetPixelsAsync(output!, 0, 0, tile.renderWidth, tile.renderHeight, pixels), signal, 30000);
          if (disposed || signal.aborted) throw mockupAbortError();
          tileCanvas.width = tile.renderWidth; tileCanvas.height = tile.renderHeight;
          tileContext.putImageData(new ImageData(flipMockupPixels(pixels, tile.renderWidth, tile.renderHeight), tile.renderWidth, tile.renderHeight), 0, 0);
          context.drawImage(tileCanvas, tile.cropX, tile.cropY, tile.width, tile.height, tile.x, tile.y, tile.width, tile.height);
          captureOptions.onProgress?.((reservoirTiles + index + 1) / (tiles.length + reservoirTiles + 1));
          await new Promise<void>(resolve => setTimeout(resolve, 0));
        }
        const blob = await encodeMockupCanvasPng(stitched, signal);
        captureOptions.onProgress?.(1);
        return blob;
      }, () => {
        scene.userData.opticalMaxBounces = previousOpticalBounces;
        scene.userData.paperBackingScale = previousPaperBackingScale;
        renderer.transmissionResolutionScale = previousTransmissionScale;
        captureOptions.signal?.removeEventListener('abort', abortExport); exportAbort = null;
        refraction?.dispose(); refractionAtlas?.dispose();
        refractionCulling.forEach(({ mesh, enabled }) => { mesh.frustumCulled = enabled; });
        frozenCaptureBackdrop = null; frozenMatte?.dispose();
        linear?.dispose(); output?.dispose();
        setBottleBackdrop(scene, null); captureBackdrop.dispose();
        captureCamera.clearViewOffset();
        stitched.width = 1; stitched.height = 1; tileCanvas.width = 1; tileCanvas.height = 1;
        if (!disposed) {
          renderer.setViewport(previousViewport); renderer.setScissor(previousScissor);
          renderer.setScissorTest(previousScissorTest); renderer.setRenderTarget(previousTarget);
          renderer.setClearColor(previousClearColor, previousClearAlpha);
          controls.enabled = previousControls && !contextLost;
          if (procedural && !active) syncProceduralStudioLighting();
          lastTime = performance.now();
          if (!contextLost) { emit('ready'); resize(); }
        }
      }).catch(error => {
        if (!disposed && !contextLost && !(error instanceof DOMException && error.name === 'AbortError')) {
          // Export failure is recoverable and does not invalidate committed geometry.
          options.onStatus({ phase: 'ready', assetId: procedural?.subject.id ?? desired?.asset.id ?? '', appearanceId: desired?.appearance?.id ?? '', selectionKey: desiredKey, revision, hasProduct: hasSubject(), error: 'export',
            message: error instanceof Error ? error.message : 'PNG export failed' });
        }
        throw error;
      }).finally(() => {
        if (!disposed && !contextLost) {
          const next = queuedSelection; queuedSelection = null;
          if (next) select(next.asset, next.appearance, next.frontYaw);
          resize(); requestRender();
        }
      });
    },
    dispose() {
      if (disposed) return;
      cancelIdleRefine();
      cancelPointers(); hitRegion.dispose();
      disposed = true; revision++; environmentRevision++; queuedSelection = null; request?.abort(); exportAbort?.abort();
      if (raf) cancelAnimationFrame(raf); raf = 0;
      resizeObserver.disconnect(); scaleObserver?.disconnect(); intersection.disconnect();
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', syncVisibility);
      canvas.removeEventListener('webglcontextlost', lostContext); canvas.removeEventListener('webglcontextrestored', restoredContext);
      host.removeEventListener('pointerdown', pointerDown); host.removeEventListener('pointermove', pointerMove);
      host.removeEventListener('pointerup', pointerUp); host.removeEventListener('pointercancel', pointerUp);
      host.removeEventListener('pointerleave', pointerLeave);
      canvas.removeEventListener('lostpointercapture', pointerUp);
      host.removeEventListener('wheel', wheel);
      if (fullTouchViewport) {
        host.removeEventListener('touchmove', blockNativeTouchMove);
        host.removeEventListener('gesturestart', blockSafariGesture);
        host.removeEventListener('gesturechange', blockSafariGesture);
      }
      controls.removeEventListener('start', onControlsStart); controls.removeEventListener('end', onControlsEnd); controls.removeEventListener('change', onControlsChange); controls.dispose();
      detachProcedural();
      discard(active); active = null;
      while (cachedModels.length) discard(cachedModels.pop()!);
      [...candidates].forEach(discard);
      prefetch.dispose(); previewTarget?.dispose(); idlePreviewTarget?.dispose(); environmentTarget?.dispose(); disposePresetPmremCache();
      thumbnailLinear?.dispose(); thumbnailOutput?.dispose();
      thumbnailCanvas = null; thumbnailScratch.width = 1; thumbnailScratch.height = 1;
      studioMatteTarget?.dispose();
      softboxAccumLinear?.dispose();
      softboxAccumMatte?.dispose();
      softboxAccumLinear = null;
      softboxAccumMatte = null;
      setBottleBackdrop(scene, null);
      previewBackdrop.dispose(); thumbnailBackdrop.dispose(); captureBackdrop.dispose();
      studioGround.dispose();
      shadowKeyLight?.shadow.map?.dispose();
      studioSpotLight.dispose();
      studioAreaLight.dispose();
      neckExport.dispose(); outputQuad.dispose(); outputMaterial.dispose(); accumQuad.dispose(); accumMaterial.dispose(); pmrem.dispose(); draco.dispose(); basis.dispose();
      disposePaperBackingCapture(renderer);
      renderer.dispose(); canvas.remove();
    },
  };
}
