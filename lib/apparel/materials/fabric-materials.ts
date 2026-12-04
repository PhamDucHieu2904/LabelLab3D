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
  /** Real 2-ply interior folded cuff hem turn-up with 3D normal-mapped coverstitch / overlock looper band. */
  hemInterior: THREE.MeshPhysicalMaterial;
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

interface HemCoverstitchTextures {
  albedoMap: THREE.DataTexture;
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.DataTexture;
}

let sharedHemCoverstitchTextures: HemCoverstitchTextures | null = null;

/**
 * Synthesize a seamless horizontally-tileable (512x256) PBR texture suite for a real
 * folded-inward T-shirt sleeve hem turn-up (`v = 0` at folded cuff edge -> `v = 1` at upper
 * tucked hem edge):
 *  - `v ∈ [0.00..0.68]`: crisp fine single-jersey knit wales (the folded 2nd cotton layer)
 *  - `v ∈ [0.68..0.94]`: authentic industrial 2-needle bottom coverstitch looper / overlock
 *    zigzag chain-stitch band (2 parallel needle-lock lines + crossing diagonal looper yarns)
 *  - `v ∈ [0.94..1.00]`: subtle edge-tuck ambient occlusion meeting the inner sleeve lining
 */
function getSharedHemCoverstitchTextures(): HemCoverstitchTextures {
  if (sharedHemCoverstitchTextures) return sharedHemCoverstitchTextures;

  const w = 512;
  const h = 256;
  const rand = mulberry32(20261209);
  const twoPi = Math.PI * 2;
  const loopsPerTile = 6; // 6 bold coverstitch loops per tile (tiled 15x around ~47 cm cuff => ~5.2 mm crisp readable looper pitch!)

  const height = new Float32Array(w * h);
  const aoField = new Float32Array(w * h);
  const roughField = new Float32Array(w * h);

  const vNeedle1 = 0.66;
  const vNeedle2 = 0.92;
  const vMid = (vNeedle1 + vNeedle2) * 0.5;
  const vHalfSpan = (vNeedle2 - vNeedle1) * 0.5;

  for (let y = 0; y < h; y++) {
    const v = y / (h - 1);
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const idx = y * w + x;
      const microNoise = (rand() - 0.5) * 0.14;

      // 1. Base fine vertical jersey knit wales across the entire folded hem turn-up
      const waleFreq = 42;
      const courseFreq = 32;
      const chevron = Math.abs(((u * waleFreq) % 1) - 0.5) * 2;
      const jerseyH =
        Math.cos(u * waleFreq * twoPi) * 0.28 +
        Math.sin((v * courseFreq + chevron * 0.6) * twoPi) * 0.24 +
        microNoise * 0.7;

      let totalH = jerseyH * 0.55;
      let ao = 0.985 + jerseyH * 0.025;
      let rough = 0.9;

      // Soft gentle fold transition right near cuff bottom edge (v -> 0)
      if (v < 0.06) {
        ao *= 0.985 + 0.015 * (v / 0.06);
      }

      // 2. Coverstitch / Overlock looper band (`v ∈ [0.60 .. 0.97]`)
      if (v >= 0.6 && v <= 0.97) {
        const phase = u * loopsPerTile; // [0..loopsPerTile]
        const frac = phase - Math.floor(phase); // [0..1] per stitch pitch
        const loopAngle = phase * twoPi;

        // Subtle fabric compression groove along both needle lock lines
        const dN1 = Math.abs(v - vNeedle1);
        const dN2 = Math.abs(v - vNeedle2);
        const groove1 = Math.exp(-Math.pow(dN1 / 0.022, 2));
        const groove2 = Math.exp(-Math.pow(dN2 / 0.022, 2));
        totalH -= (groove1 + groove2) * 0.36;
        ao -= (groove1 + groove2) * 0.075;

        // Dashed needle lock-thread beads sitting right inside both needle tracks
        const dashOn = Math.max(0, Math.sin(frac * Math.PI));
        const dashProfile = Math.pow(dashOn, 0.52);
        const bead1 = Math.exp(-Math.pow(dN1 / 0.011, 2)) * dashProfile;
        const bead2 = Math.exp(-Math.pow(dN2 / 0.011, 2)) * dashProfile;
        const needleBead = Math.max(bead1, bead2);

        // Two crossing diagonal serpentine coverstitch looper yarns bridging needle 1 <-> needle 2
        // Yarn A: bold crisp zigzag from bottom needle track to top needle track
        const zigA = 1 - Math.abs(frac * 2 - 1); // 0 -> 1 -> 0
        const vPathA = vNeedle1 + (vNeedle2 - vNeedle1) * (0.04 + 0.92 * (0.5 - 0.5 * Math.cos(zigA * Math.PI)));
        const distA = Math.abs(v - vPathA);
        const yarnA = Math.exp(-Math.pow(distA / 0.022, 2));

        // Yarn B: phase-shifted crossing looper thread creating the rich dense industrial overlock weave!
        const fracB = (frac + 0.5) % 1;
        const zigB = 1 - Math.abs(fracB * 2 - 1);
        const vPathB = vNeedle1 + (vNeedle2 - vNeedle1) * (0.04 + 0.92 * (0.5 - 0.5 * Math.cos(zigB * Math.PI)));
        const distB = Math.abs(v - vPathB);
        const yarnB = Math.exp(-Math.pow(distB / 0.021, 2));

        // Fine secondary twist cord along the looper paths for tactile cotton-thread grain
        const yarnTwist = 0.88 + 0.12 * Math.sin(loopAngle * 6 + v * 90);
        const looperMask = Math.max(yarnA, yarnB * 0.94) * yarnTwist;

        // Inside the looper band, darken valleys subtly between threads so individual zigzag yarns pop crisply
        const inBand =
          1 - Math.max(0, Math.min(1, (Math.abs(v - vMid) - vHalfSpan * 0.96) / 0.028));
        const valleyShadow = inBand * (1 - Math.min(1, looperMask * 1.15 + needleBead)) * 0.19;

        // Thread heights & specular smoothness (polyester-core cotton thread catches studio sheen cleanly!)
        const stitchHeight = Math.max(needleBead * 1.2, looperMask * 1.15);
        totalH += stitchHeight * 1.65 - inBand * 0.14;
        ao = ao - valleyShadow + stitchHeight * 0.055;
        rough = rough - stitchHeight * 0.22;
      }

      // 3. Upper hem tuck edge shadow (`v > 0.93`) where folded edge meets inner sleeve wall
      if (v > 0.93) {
        const edgeT = (v - 0.93) / 0.07;
        ao *= 1 - 0.16 * edgeT * edgeT;
        totalH -= edgeT * 0.5;
      }

      height[idx] = totalH;
      aoField[idx] = Math.max(0.58, Math.min(1.0, ao));
      roughField[idx] = Math.max(0.68, Math.min(0.98, rough));
    }
  }

  const albedoData = new Uint8Array(w * h * 4);
  const normalData = new Uint8Array(w * h * 4);
  const roughData = new Uint8Array(w * h * 4);
  const normalStrength = 2.15;

  for (let y = 0; y < h; y++) {
    const ym = Math.max(0, y - 1);
    const yp = Math.min(h - 1, y + 1);
    for (let x = 0; x < w; x++) {
      const xm = (x - 1 + w) & (w - 1);
      const xp = (x + 1) & (w - 1);
      const idx = y * w + x;
      const o = idx * 4;

      const shade = Math.round(aoField[idx] * 255);
      albedoData[o] = shade;
      albedoData[o + 1] = shade;
      albedoData[o + 2] = shade;
      albedoData[o + 3] = 255;

      const dx = (height[y * w + xp] - height[y * w + xm]) * normalStrength;
      const dy = (height[yp * w + x] - height[ym * w + x]) * normalStrength;
      const nz = 1.0;
      const invLen = 1.0 / Math.hypot(dx, dy, nz);
      normalData[o] = Math.round(((-dx * invLen) * 0.5 + 0.5) * 255);
      normalData[o + 1] = Math.round(((-dy * invLen) * 0.5 + 0.5) * 255);
      normalData[o + 2] = Math.round(((nz * invLen) * 0.5 + 0.5) * 255);
      normalData[o + 3] = 255;

      const rByte = Math.round(roughField[idx] * 255);
      roughData[o] = rByte;
      roughData[o + 1] = rByte;
      roughData[o + 2] = rByte;
      roughData[o + 3] = 255;
    }
  }

  const makeTex = (data: Uint8Array, isSrgb: boolean): THREE.DataTexture => {
    const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = 8;
    if (isSrgb) tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  };

  sharedHemCoverstitchTextures = {
    albedoMap: makeTex(albedoData, true),
    normalMap: makeTex(normalData, false),
    roughnessMap: makeTex(roughData, false),
  };
  return sharedHemCoverstitchTextures;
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

  const hemTex = getSharedHemCoverstitchTextures();
  const hemAlbedo = hemTex.albedoMap.clone();
  hemAlbedo.repeat.set(15, 1);
  hemAlbedo.wrapS = THREE.RepeatWrapping;
  hemAlbedo.wrapT = THREE.ClampToEdgeWrapping;
  hemAlbedo.needsUpdate = true;
  const hemNormal = hemTex.normalMap.clone();
  hemNormal.repeat.set(15, 1);
  hemNormal.wrapS = THREE.RepeatWrapping;
  hemNormal.wrapT = THREE.ClampToEdgeWrapping;
  hemNormal.needsUpdate = true;
  const hemRough = hemTex.roughnessMap.clone();
  hemRough.repeat.set(15, 1);
  hemRough.wrapS = THREE.RepeatWrapping;
  hemRough.wrapT = THREE.ClampToEdgeWrapping;
  hemRough.needsUpdate = true;

  // Real 2-ply interior folded cuff turn-up (slightly fresher than deep interior lining, with crisp coverstitch looper normal/AO!)
  const hemInterior = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(initialParams.baseColor).multiplyScalar(0.94),
    map: hemAlbedo,
    vertexColors: true,
    roughness: Math.min(0.96, initialPreset.roughness + 0.02),
    metalness: 0.0,
    sheen: Math.min(0.75, initialPreset.sheen * 0.92),
    sheenRoughness: initialPreset.sheenRoughness,
    sheenColor: computeSheenColor(initialParams.baseColor),
    normalMap: hemNormal,
    normalScale: new THREE.Vector2(1.22, 1.22),
    roughnessMap: hemRough,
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
    hemInterior,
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

      hemInterior.color.set(params.baseColor).multiplyScalar(0.94);
      hemInterior.roughness = Math.min(0.96, preset.roughness + 0.02);
      hemInterior.sheen = Math.min(0.7, preset.sheen * 0.85);
      hemInterior.sheenRoughness = preset.sheenRoughness;
      hemInterior.sheenColor.copy(computeSheenColor(params.baseColor));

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
      hemAlbedo.dispose();
      hemNormal.dispose();
      hemRough.dispose();
      neckLabelTex?.dispose();
      outer.dispose();
      trimOuter.dispose();
      collar.dispose();
      interior.dispose();
      hemInterior.dispose();
      neckTape.dispose();
      neckLabel.dispose();
      stitch.dispose();
    },
  };
}
