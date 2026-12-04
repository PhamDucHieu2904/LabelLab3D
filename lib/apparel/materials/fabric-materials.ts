import * as THREE from 'three';
import type { FabricPreset, GarmentParams } from '../types';
import { getFabricPreset } from '../fabric-presets';

export interface ApparelMaterialSet {
  /** Primary outer garment cotton/jersey material (supports full UV artwork map + cloth sheen). */
  outer: THREE.MeshPhysicalMaterial;
  /** Matching outer fabric material for non-printable trim bands (bottom hem & sleeve cuffs). */
  trimOuter: THREE.MeshPhysicalMaterial;
  /** Ribbed 1x1 knit collar material (independent contrast color + vertical rib normal map). */
  collar: THREE.MeshPhysicalMaterial;
  /** Soft darkened interior cotton lining & folded hem returns (ghost-mannequin depth). */
  interior: THREE.MeshPhysicalMaterial;
  /** Stitched interior back neck twill tape material. */
  neckTape: THREE.MeshStandardMaterial;
  /** Dynamic woven neck size tag displaying current Size + Fit + GSM inside back collar. */
  neckLabel: THREE.MeshStandardMaterial;
  /** Subtle coverstitch thread material for visual seam accents (optional highlight). */
  stitch: THREE.MeshStandardMaterial;
  /** Sync fabric preset, garment color, collar color, artwork texture, and woven neck tag. */
  sync(
    params: GarmentParams,
    preset: FabricPreset,
    maps?: {
      outerArtworkMap?: THREE.Texture | null;
    },
  ): void;
  dispose(): void;
}

/** Deterministic PRNG for zero-dependency procedural knit fabric PBR maps. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface FabricWeaveTextures {
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.DataTexture;
}

const weaveTextureCache = new Map<string, FabricWeaveTextures>();

/**
 * Synthesize a seamless tileable 256x256 tangent-space normal + roughness map for real knitted fabrics:
 *  - `jersey` / `heavy-interlock` / `light-jersey`: authentic fine vertical V-shaped single-jersey knit wales + yarn fuzz
 *  - `pique`: micro-honeycomb diamond cellular knit
 *  - `slub`: jersey base with organic horizontal slub yarn thickness variations
 *  - `rib`: crisp 1x1 vertical rib-knit ridges for crewneck collar band
 *
 * Pure Uint8Array DataTextures: runs identically in browser WebGL and Node.js headless tests,
 * cached globally once per weave type (~6 ms one-time cost).
 */
function getSharedWeaveTextures(
  weave: FabricPreset['weave'] | 'rib',
): FabricWeaveTextures {
  const existing = weaveTextureCache.get(weave);
  if (existing) return existing;

  const size = 256;
  const rand = mulberry32(
    weave === 'rib'
      ? 20261201
      : weave === 'pique'
        ? 20261202
        : weave === 'slub'
          ? 20261203
          : weave === 'heavy-interlock'
            ? 20261204
            : 20261205,
  );

  const noise = new Float32Array(size * size);
  for (let i = 0; i < noise.length; i++) noise[i] = rand() - 0.5;

  // Smooth horizontal yarn slub variation for organic cotton.
  const rowSlub = new Float32Array(size);
  let slubAcc = 0;
  for (let y = 0; y < size; y++) {
    slubAcc = slubAcc * 0.78 + (rand() - 0.5) * 0.6;
    rowSlub[y] = slubAcc;
  }

  const height = new Float32Array(size * size);
  const twoPi = Math.PI * 2;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = y * size + x;
      const fineNoise = noise[idx] * 0.16;

      let h = 0;
      if (weave === 'rib') {
        // Bold 1x1 vertical ribbing columns (16 ribs per tile) with subtle horizontal knit courses.
        const rib = Math.cos(u * twoPi * 16) * 0.65 + Math.cos(u * twoPi * 32) * 0.15;
        const course = Math.sin(v * twoPi * 48 + Math.sin(u * twoPi * 16) * 0.8) * 0.14;
        h = rib + course + fineNoise * 0.5;
      } else if (weave === 'pique') {
        // Honeycomb cellular knit: alternating diamond dimples.
        const a = Math.sin((u + v) * twoPi * 18);
        const b = Math.sin((u - v) * twoPi * 18);
        const cell = a * b * 0.65;
        const knit = Math.cos(u * twoPi * 36) * 0.22;
        h = cell + knit + fineNoise * 0.65;
      } else if (weave === 'slub') {
        // Fine jersey wales + irregular organic horizontal slub threads.
        const waleFreq = 32;
        const courseFreq = 44;
        const chevron = Math.abs(((u * waleFreq) % 1) - 0.5) * 2;
        const vLoop = Math.sin((v * courseFreq + chevron * 0.55) * twoPi) * 0.34;
        const wale = Math.cos(u * waleFreq * twoPi) * 0.32;
        const slub = rowSlub[y] * 0.55 + Math.sin(v * twoPi * 7 + u * twoPi * 2) * 0.14;
        h = wale + vLoop + slub + fineNoise;
      } else {
        // Authentic fine V-knit single jersey / heavy interlock.
        const waleFreq = weave === 'heavy-interlock' ? 28 : weave === 'light-jersey' ? 38 : 34;
        const courseFreq = weave === 'heavy-interlock' ? 40 : 52;
        const chevron = Math.abs(((u * waleFreq) % 1) - 0.5) * 2;
        const vLoop = Math.sin((v * courseFreq + chevron * 0.62) * twoPi) * 0.36;
        const wale = Math.cos(u * waleFreq * twoPi) * 0.38;
        const yarnTwist = Math.sin((u * waleFreq * 2 - v * courseFreq) * twoPi) * 0.1;
        h = wale + vLoop + yarnTwist + fineNoise * 0.8;
      }
      height[idx] = h;
    }
  }

  // Compute tangent-space normal map and subtle roughness map from heightfield.
  const normalData = new Uint8Array(size * size * 4);
  const roughData = new Uint8Array(size * size * 4);
  const strength = weave === 'rib' ? 2.4 : weave === 'pique' ? 2.1 : 1.55;

  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) & (size - 1);
    const yp = (y + 1) & (size - 1);
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) & (size - 1);
      const xp = (x + 1) & (size - 1);

      const dx = (height[y * size + xp] - height[y * size + xm]) * strength;
      const dy = (height[yp * size + x] - height[ym * size + x]) * strength;
      const nz = 1.0;
      const invLen = 1.0 / Math.hypot(dx, dy, nz);

      const nx = -dx * invLen;
      const ny = -dy * invLen;
      const nzz = nz * invLen;

      const o = (y * size + x) * 4;
      normalData[o] = Math.round((nx * 0.5 + 0.5) * 255);
      normalData[o + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      normalData[o + 2] = Math.round((nzz * 0.5 + 0.5) * 255);
      normalData[o + 3] = 255;

      // Micro-roughness variation: valleys slightly rougher (matte crevices), yarn crowns gently softer.
      const hVal = height[y * size + x];
      const roughByte = Math.max(195, Math.min(252, Math.round(230 - hVal * 16)));
      roughData[o] = roughByte;
      roughData[o + 1] = roughByte;
      roughData[o + 2] = roughByte;
      roughData[o + 3] = 255;
    }
  }

  const normalMap = new THREE.DataTexture(normalData, size, size, THREE.RGBAFormat);
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.generateMipmaps = true;
  normalMap.minFilter = THREE.LinearMipmapLinearFilter;
  normalMap.magFilter = THREE.LinearFilter;
  normalMap.anisotropy = 4;
  normalMap.needsUpdate = true;

  const roughnessMap = new THREE.DataTexture(roughData, size, size, THREE.RGBAFormat);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.generateMipmaps = true;
  roughnessMap.minFilter = THREE.LinearMipmapLinearFilter;
  roughnessMap.magFilter = THREE.LinearFilter;
  roughnessMap.needsUpdate = true;

  const result = { normalMap, roughnessMap };
  weaveTextureCache.set(weave, result);
  return result;
}

/**
 * Paint a crisp woven interior neck label texture displaying live Size, Fit, and Fabric GSM.
 */
function paintNeckLabelTexture(
  existing: THREE.CanvasTexture | null,
  params: GarmentParams,
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return existing;
  const width = 512;
  const height = 280;
  const canvas = (existing?.image as HTMLCanvasElement | undefined) ?? document.createElement('canvas');
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return existing;

  const base = new THREE.Color(params.baseColor);
  const lum = 0.2126 * base.r + 0.7152 * base.g + 0.0722 * base.b;
  const darkGarment = lum < 0.34;

  // Woven satin/cotton label background (contrasting subtly with shirt color)
  const bg = darkGarment ? '#24262b' : '#f4f1ea';
  const fg = darkGarment ? '#e5e7eb' : '#26292e';
  const muted = darkGarment ? '#9ca3af' : '#6b7280';
  const border = darkGarment ? '#3a3e46' : '#d6d1c6';

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Subtle horizontal woven label sheen lines
  ctx.strokeStyle = darkGarment ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.035)';
  ctx.lineWidth = 1;
  for (let y = 4; y < height; y += 4) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }

  // Top stitch seam line attaching label under neck tape
  ctx.strokeStyle = border;
  ctx.lineWidth = 4;
  ctx.strokeRect(14, 14, width - 28, height - 28);

  // Brand mark
  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 28px "Inter", "Segoe UI", system-ui, sans-serif';
  ctx.fillText('LABELLAB APPAREL', width / 2, 72);

  // Thin divider rule
  ctx.strokeStyle = border;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(width * 0.26, 102);
  ctx.lineTo(width * 0.74, 102);
  ctx.stroke();

  // Size badge
  const sizeText = params.sizeCode === 'custom' ? 'CUSTOM' : params.sizeCode;
  ctx.fillStyle = fg;
  ctx.font = '800 58px "Inter", "Segoe UI", system-ui, sans-serif';
  ctx.fillText(sizeText, width / 2, 160);

  // Fit, Gender & GSM spec line
  const fitLabel = params.fitPreset.toUpperCase();
  const genderLabel = params.gender === 'female' ? 'WOMEN' : 'MEN';
  ctx.fillStyle = muted;
  ctx.font = '600 20px "Inter", "Segoe UI", system-ui, sans-serif';
  ctx.fillText(`${genderLabel} · ${fitLabel} FIT · ${params.fabricGsm} GSM`, width / 2, 224);

  if (existing) {
    existing.needsUpdate = true;
    return existing;
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Derive a realistic soft microfiber sheen color from the fabric base color:
 * slightly lifted toward warm neutral white so dark cottons get authentic grazing-angle fuzz
 * without turning grey or chalky.
 */
function computeSheenColor(hex: string): THREE.Color {
  const c = new THREE.Color(hex);
  const target = new THREE.Color('#f7f4ee');
  return c.lerp(target, 0.42);
}

function computeStitchColor(hex: string): THREE.Color {
  const c = new THREE.Color(hex);
  const lum = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  if (lum < 0.22) {
    return c.lerp(new THREE.Color('#6b7280'), 0.28);
  }
  return c.multiplyScalar(0.62);
}

/**
 * Create the complete PBR material suite for a parametric 3D garment.
 * Uses Three.js MeshPhysicalMaterial Charlie cloth sheen + procedural knit normal/roughness maps
 * + vertex-color Crease Cavity AO multiplication.
 */
export function createApparelMaterialSet(
  initialParams: GarmentParams,
): ApparelMaterialSet {
  const initialPreset = getFabricPreset(initialParams.fabricPresetId);
  const initialWeave = getSharedWeaveTextures(initialPreset.weave);
  const ribTextures = getSharedWeaveTextures('rib');

  // Clone wrapper Texture instances only for per-material repeat adjustment? No — since DataTexture
  // stores repeat on itself, create lightweight cloned wrappers sharing the same Image/Data buffer
  // so outer, collar, and interior can have independent UV tiling without duplicating pixel memory!
  const cloneTiled = (src: THREE.DataTexture, rx: number, ry: number): THREE.DataTexture => {
    const tex = src.clone();
    tex.repeat.set(rx, ry);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.needsUpdate = true;
    return tex;
  };

  let activeWeaveKey = initialPreset.weave;
  let outerNormal = cloneTiled(initialWeave.normalMap, 26, 26);
  let outerRough = cloneTiled(initialWeave.roughnessMap, 26, 26);
  const collarNormal = cloneTiled(ribTextures.normalMap, 12, 1.5);
  const collarRough = cloneTiled(ribTextures.roughnessMap, 12, 1.5);
  const interiorNormal = cloneTiled(initialWeave.normalMap, 18, 18);

  const outer = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#ffffff'), // Driven by artwork canvas texture (which starts with baseColor!)
    vertexColors: true, // Multiplies Crease Cavity AO + subtle seam shading seamlessly!
    roughness: initialPreset.roughness,
    metalness: 0.0,
    sheen: initialPreset.sheen,
    sheenRoughness: initialPreset.sheenRoughness,
    sheenColor: computeSheenColor(initialParams.baseColor),
    normalMap: outerNormal,
    normalScale: new THREE.Vector2(initialPreset.normalStrength, initialPreset.normalStrength),
    roughnessMap: outerRough,
    side: THREE.FrontSide,
  });

  const trimOuter = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(initialParams.baseColor),
    vertexColors: true,
    roughness: initialPreset.roughness,
    metalness: 0.0,
    sheen: initialPreset.sheen,
    sheenRoughness: initialPreset.sheenRoughness,
    sheenColor: computeSheenColor(initialParams.baseColor),
    normalMap: outerNormal,
    normalScale: new THREE.Vector2(initialPreset.normalStrength, initialPreset.normalStrength),
    roughnessMap: outerRough,
    side: THREE.FrontSide,
  });

  const effectiveCollarHex = initialParams.contrastCollar
    ? initialParams.collarColor
    : initialParams.baseColor;

  const collar = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(effectiveCollarHex),
    vertexColors: true,
    roughness: Math.min(0.95, initialPreset.roughness + 0.03),
    metalness: 0.0,
    sheen: Math.min(0.82, initialPreset.sheen + 0.08),
    sheenRoughness: initialPreset.sheenRoughness,
    sheenColor: computeSheenColor(effectiveCollarHex),
    normalMap: collarNormal,
    normalScale: new THREE.Vector2(0.75, 0.75),
    roughnessMap: collarRough,
    side: THREE.FrontSide,
  });

  const interiorColor = new THREE.Color(initialParams.baseColor).multiplyScalar(0.84);
  const interior = new THREE.MeshPhysicalMaterial({
    color: interiorColor,
    vertexColors: true,
    roughness: 0.96,
    metalness: 0.0,
    sheen: 0.35,
    sheenRoughness: 0.85,
    sheenColor: computeSheenColor(initialParams.baseColor),
    normalMap: interiorNormal,
    normalScale: new THREE.Vector2(0.28, 0.28),
    side: THREE.FrontSide,
  });

  const neckTape = new THREE.MeshStandardMaterial({
    color: new THREE.Color(effectiveCollarHex).multiplyScalar(0.82),
    roughness: 0.9,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });

  let neckLabelTex = paintNeckLabelTexture(null, initialParams);
  let lastLabelSig = `${initialParams.gender}|${initialParams.sizeCode}|${initialParams.fitPreset}|${initialParams.fabricGsm}|${initialParams.baseColor}`;
  const neckLabel = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#ffffff'),
    map: neckLabelTex,
    roughness: 0.82,
    metalness: 0.0,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
  });

  const stitch = new THREE.MeshStandardMaterial({
    color: computeStitchColor(initialParams.baseColor),
    roughness: 0.72,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });

  let currentArtworkMap: THREE.Texture | null = null;

  return {
    outer,
    trimOuter,
    collar,
    interior,
    neckTape,
    neckLabel,
    stitch,
    sync(params, preset, maps) {
      // Switch weave micro-normal maps if weave style changed.
      if (preset.weave !== activeWeaveKey) {
        activeWeaveKey = preset.weave;
        const nextWeave = getSharedWeaveTextures(preset.weave);
        outerNormal.dispose();
        outerRough.dispose();
        outerNormal = cloneTiled(nextWeave.normalMap, preset.weaveRepeatPerMetre, preset.weaveRepeatPerMetre);
        outerRough = cloneTiled(nextWeave.roughnessMap, preset.weaveRepeatPerMetre, preset.weaveRepeatPerMetre);
        outer.normalMap = outerNormal;
        outer.roughnessMap = outerRough;
        outer.needsUpdate = true;
        trimOuter.normalMap = outerNormal;
        trimOuter.roughnessMap = outerRough;
        trimOuter.needsUpdate = true;
      } else {
        outerNormal.repeat.set(preset.weaveRepeatPerMetre, preset.weaveRepeatPerMetre);
        outerRough.repeat.set(preset.weaveRepeatPerMetre, preset.weaveRepeatPerMetre);
      }

      if (maps && 'outerArtworkMap' in maps) {
        currentArtworkMap = maps.outerArtworkMap ?? null;
        outer.map = currentArtworkMap;
        // When no artwork map is attached yet (e.g. headless node tests), tint outer directly.
        outer.color.set(currentArtworkMap ? '#ffffff' : params.baseColor);
        outer.needsUpdate = true;
      } else if (!currentArtworkMap) {
        outer.color.set(params.baseColor);
      }

      outer.roughness = preset.roughness;
      outer.sheen = preset.sheen;
      outer.sheenRoughness = preset.sheenRoughness;
      outer.sheenColor.copy(computeSheenColor(params.baseColor));
      outer.normalScale.set(preset.normalStrength, preset.normalStrength);

      trimOuter.color.set(params.baseColor);
      trimOuter.roughness = preset.roughness;
      trimOuter.sheen = preset.sheen;
      trimOuter.sheenRoughness = preset.sheenRoughness;
      trimOuter.sheenColor.copy(computeSheenColor(params.baseColor));
      trimOuter.normalScale.set(preset.normalStrength, preset.normalStrength);

      const collarHex = params.contrastCollar ? params.collarColor : params.baseColor;
      collar.color.set(collarHex);
      collar.roughness = Math.min(0.95, preset.roughness + 0.03);
      collar.sheen = Math.min(0.82, preset.sheen + 0.08);
      collar.sheenRoughness = preset.sheenRoughness;
      collar.sheenColor.copy(computeSheenColor(collarHex));

      interior.color.set(params.baseColor).multiplyScalar(0.84);
      interior.sheenColor.copy(computeSheenColor(params.baseColor));

      neckTape.color.set(collarHex).multiplyScalar(0.82);
      stitch.color.copy(computeStitchColor(params.baseColor));

      const labelSig = `${params.gender}|${params.sizeCode}|${params.fitPreset}|${params.fabricGsm}|${params.baseColor}`;
      if (labelSig !== lastLabelSig) {
        lastLabelSig = labelSig;
        neckLabelTex = paintNeckLabelTexture(neckLabelTex, params);
        if (neckLabelTex && neckLabel.map !== neckLabelTex) {
          neckLabel.map = neckLabelTex;
          neckLabel.needsUpdate = true;
        }
      }
    },
    dispose() {
      outerNormal.dispose();
      outerRough.dispose();
      collarNormal.dispose();
      collarRough.dispose();
      interiorNormal.dispose();
      neckLabelTex?.dispose();
      outer.dispose();
      trimOuter.dispose();
      collar.dispose();
      interior.dispose();
      neckTape.dispose();
      neckLabel.dispose();
      stitch.dispose();
    },
  };
}
