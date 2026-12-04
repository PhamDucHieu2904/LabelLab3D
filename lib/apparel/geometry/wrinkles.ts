import type { DrapeStyle, GarmentGender, WrinkleMode } from '../types';

export interface WrinkleFieldConfig {
  readonly mode: WrinkleMode;
  readonly intensity: number; // 0..1
  readonly drapeStyle: DrapeStyle;
  readonly gender: GarmentGender;
  readonly fabricGsm: number;
  /** Looseness index [0..1]: 0 = slim/tight, 0.45 = regular, 1.0 = oversized/boxy. */
  readonly looseness: number;
  /** Characteristic body dimensions in metres for scale-invariant fold frequencies. */
  readonly bodyHeightM: number;
  readonly chestHalfWidthM: number;
  readonly armpitYM: number;
  readonly shoulderTipYM: number;
}

export interface TorsoWrinkleSample {
  /** Signed 3D position on the smooth base garment surface (metres). */
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Normalized width parameter u in [-1, 1] (-1 = wearer's right, +1 = wearer's left). */
  readonly u: number;
  /** Normalized height parameter v in [0, 1] (0 = hem, 1 = HPS). */
  readonly v: number;
  /** 1 for front panel, -1 for back panel. */
  readonly faceSign: 1 | -1;
  /** Distance factor from neckline/collar [0 at collar seam, 1 away from collar]. */
  readonly collarClearance: number;
  /** Distance factor from armhole seam [0 at armhole seam, 1 away from armhole]. */
  readonly armholeClearance: number;
}

export interface SleeveWrinkleSample {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Parameter along sleeve length [0 = shoulder/armhole seam, 1 = cuff]. */
  readonly t: number;
  /** Angle around sleeve circumference (0 = top deltoid, PI/2 = front, PI = underarm, 3PI/2 = back). */
  readonly phi: number;
  /** +1 for left sleeve (+X), -1 for right sleeve (-X). */
  readonly sideSign: 1 | -1;
}

export interface WrinkleResult {
  /** Outward normal displacement in metres. */
  readonly displacementM: number;
  /** Vertical slight droop in metres (gravity pull along -Y). */
  readonly droopYM: number;
  /** Ambient occlusion multiplier [0.66..1.0] darkening fold valleys and underarm crevices. */
  readonly ao: number;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / Math.max(1e-6, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Smooth asymmetric cloth fold profile: broad supple rounded crests with gently pinched valleys,
 * matching real knitted cotton bending behavior in CLO3D cloth simulations.
 */
function clothRidge(phase: number): number {
  return Math.sin(phase) * 0.78 - Math.cos(phase * 2 + 0.32) * 0.22;
}

/**
 * Evaluate continuous 3D soft-cloth displacement & valley cavity AO on the torso.
 *  - When `cfg.mode === 'smooth'`: returns STRICTLY ZERO displacement (`0.0 m`) so "Phẳng"
 *    produces a 100% crisp, freshly-steamed, wrinkle-free studio garment!
 *  - When `cfg.mode === 'wrinkled'`: synthesizes sculptural CLO3D-style gravity drape columns,
 *    tucked armhole pinch creases, waist gathers, and female bust-drape folds.
 */
export function evaluateTorsoWrinkle(
  sample: TorsoWrinkleSample,
  cfg: WrinkleFieldConfig,
): WrinkleResult {
  const { x, y, z, u, v, faceSign, collarClearance, armholeClearance } = sample;

  const theta = Math.atan2(x, z);
  const absTheta = Math.abs(theta);
  const hArm = clamp(cfg.armpitYM / Math.max(0.1, cfg.bodyHeightM), 0.35, 0.8);

  // Subtle natural underarm ambient shading even in smooth steamed mode
  const sideProximity = smoothstep(0.65, 1.52, absTheta) * (1 - smoothstep(1.62, 2.45, absTheta));
  const armpitBand = Math.exp(-Math.pow((v - hArm) / 0.13, 2));
  const baseUnderarmAO = 1.0 - 0.065 * sideProximity * armpitBand;

  // STRICT 100% WRINKLE-FREE MODE ("Phẳng")
  if (cfg.mode === 'smooth' || cfg.intensity <= 0.001) {
    return {
      displacementM: 0,
      droopYM: 0,
      ao: clamp(baseUnderarmAO, 0.91, 1.0),
    };
  }

  const strength = clamp(cfg.intensity, 0, 1);
  const gsmWeight = clamp((cfg.fabricGsm - 150) / 160, 0, 1);
  const freqScale = 1.12 - gsmWeight * 0.28;
  const looseBoost = 0.86 + cfg.looseness * 0.46;

  const styleGain =
    cfg.drapeStyle === 'soft-gravity'
      ? { tension: 0.82, waist: 0.78, gravity: 1.45, chest: 0.9, depthScale: 1.12 }
      : cfg.drapeStyle === 'heavy-sculpted'
        ? { tension: 1.25, waist: 1.25, gravity: 1.28, chest: 1.12, depthScale: 1.28 }
        : { tension: 1.08, waist: 1.02, gravity: 1.12, chest: 1.0, depthScale: 1.12 };

  // 1. Broad CLO3D Vertical-Slanted Gravity Drape Columns (continuous around circumference,
  //    growing smoothly from chest/bust down to an organic undulating bottom hem).
  const gravityEnv = Math.pow(1 - v, 1.22) * smoothstep(0.0, 0.22, 1 - v * 0.78);
  const slantPhase =
    theta +
    (v - 0.38) * 0.36 * Math.sin(theta * 2.0 + 0.6) +
    Math.sin(v * 4.0 + 0.35) * 0.09;
  const gravityWave =
    clothRidge(slantPhase * 4.0 + 0.42) * 0.5 +
    clothRidge(slantPhase * 6.0 - 1.28) * 0.32 +
    Math.sin(slantPhase * 2.0 + 1.95) * 0.18;
  const dGravity = 0.0118 * strength * looseBoost * styleGain.gravity * gravityEnv * gravityWave;

  // 2. Signature CLO3D Armhole / Underarm Pinch Creases (2-3 soft diagonal folds tucked right
  //    into the front & back underarm seam hollow, radiating inward-downward).
  const apX = cfg.chestHalfWidthM * 0.9;
  const apY = cfg.armpitYM + 0.02;
  let dTension = 0;
  for (const side of [-1, 1] as const) {
    const dx = (x - side * apX) * (-side); // inward toward center chest/back
    const dy = apY - y; // downward from lower armhole
    const dist = Math.hypot(dx, dy);
    if (dist > 0.003 && dist < cfg.bodyHeightM * 0.64) {
      const ang = Math.atan2(dy, Math.max(-0.03, dx));
      const angMask = smoothstep(-0.12, 0.24, ang) * (1 - smoothstep(1.2, 1.58, ang));
      const radialEnv =
        smoothstep(0.01, 0.055, dist) *
        Math.exp(-Math.pow((dist - 0.125) / 0.14, 2));
      const asymPhase = side > 0 ? 0.48 : 2.3;
      const facePhase = faceSign > 0 ? 0.0 : 1.1;
      const asymAmp = side > 0 ? 1.06 : 0.9;
      const radialFreq = (4.6 + 1.4 * freqScale) * (faceSign > 0 ? 1.0 : 0.92);
      const wave = clothRidge(ang * radialFreq + dist * 6.0 * freqScale + asymPhase + facePhase);
      dTension += 0.0102 * strength * styleGain.tension * asymAmp * angMask * radialEnv * wave;
    }
  }
  dTension *= smoothstep(0.0, 0.1, armholeClearance);

  // 3. Soft Diagonal Catenary Mid-Torso Drape Folds (angled naturally rather than horizontal bands)
  const waistEnv = Math.exp(-Math.pow((v - 0.34) / 0.22, 2));
  const diagArc =
    v * 0.72 +
    0.22 * Math.sin(theta * 1.5 + 0.5) +
    0.11 * Math.cos(theta * 2.5 - 0.4);
  const waistWave =
    clothRidge(diagArc * 15.5 * freqScale + theta * 2.2 + 0.55) * 0.65 +
    clothRidge(diagArc * 23.0 * freqScale - theta * 3.1 - 1.2) * 0.35;
  const centerBreath = 0.68 + 0.32 * smoothstep(0.18, 0.92, Math.abs(Math.sin(theta)));
  const dWaist = 0.0058 * strength * styleGain.waist * waistEnv * waistWave * centerBreath;

  // 4. Female Bust-Drape Gather (when gender === 'female', soft vertical/diagonal folds falling
  //    naturally from under the bust mounds and gentle tension across sternum)
  let dBustDrape = 0;
  if (cfg.gender === 'female' && faceSign > 0) {
    const underBustMask =
      Math.exp(-Math.pow((v - 0.46) / 0.14, 2)) * (1 - smoothstep(0.55, 0.92, Math.abs(u)));
    dBustDrape =
      0.0052 *
      strength *
      underBustMask *
      clothRidge(u * 9.5 + (0.62 - v) * 6.5 + 0.4);
  }

  // 5. Back Scapula & Lumbar Soft Vertical Drape
  const backMask = smoothstep(1.85, 2.5, absTheta);
  const lumbarEnv = Math.exp(-Math.pow((v - 0.46) / 0.25, 2)) * backMask;
  const dLumbar =
    0.0076 *
    strength *
    styleGain.gravity *
    lumbarEnv *
    clothRidge((theta - Math.PI) * 4.8 + v * 4.8 * freqScale + 0.85);

  const collarBlend = 0.06 + 0.94 * smoothstep(0.0, 0.2, collarClearance);
  const hemBandDamp = 0.72 + 0.28 * smoothstep(0.0, 0.06, v);
  const totalDisp =
    (dGravity + dTension + dWaist + dBustDrape + dLumbar) *
    styleGain.depthScale *
    collarBlend *
    hemBandDamp;

  const hemMask = Math.pow(1 - v, 1.5);
  const droopYM = -dGravity * 0.48 * hemMask;

  // Soft-cotton Crease Cavity AO so folds sculpt vividly on both white and black fabrics
  const valleyDepth = Math.max(0, -totalDisp);
  const valleyNorm = clamp(valleyDepth / 0.015, 0, 1);
  const creaseAO = 1.0 - (0.18 + 0.16 * strength) * Math.pow(valleyNorm, 1.06);

  return {
    displacementM: totalDisp,
    droopYM,
    ao: clamp(baseUnderarmAO * creaseAO, 0.65, 1.0),
  };
}

/**
 * Evaluate natural cloth folds on wide relaxed bell-draped sleeves:
 *  - STRICTLY ZERO in `'smooth'` mode so smooth sleeves look crisp & ironed!
 *  - Longitudinal bell drape waves + soft underarm pinch creases in `'wrinkled'` mode.
 */
export function evaluateSleeveWrinkle(
  sample: SleeveWrinkleSample,
  cfg: WrinkleFieldConfig,
): WrinkleResult {
  const { t, phi, sideSign } = sample;
  const underarmMask = smoothstep(-0.15, 0.92, -Math.cos(phi));
  const armpitZone = Math.exp(-Math.pow((t - 0.18) / 0.22, 2));
  const baseUnderarmAO = 1.0 - 0.075 * underarmMask * armpitZone;

  if (cfg.mode === 'smooth' || cfg.intensity <= 0.001) {
    return {
      displacementM: 0,
      droopYM: 0,
      ao: clamp(baseUnderarmAO, 0.89, 1.0),
    };
  }

  const strength = clamp(cfg.intensity, 0, 1);
  const gsmWeight = clamp((cfg.fabricGsm - 150) / 160, 0, 1);
  const freqScale = 1.08 - gsmWeight * 0.24;
  const seamRamp = smoothstep(0.0, 0.15, t);
  const asym = sideSign > 0 ? 0.35 : 2.1;

  // 1. Underarm pinch creases near armpit hollow
  const underFoldEnv =
    smoothstep(0.03, 0.2, t) *
    (1 - smoothstep(0.6, 0.95, t)) *
    (0.25 + 0.75 * underarmMask);
  const underFold =
    clothRidge(t * 15.0 * freqScale + Math.sin(phi) * 1.15 + asym) * 0.65 +
    clothRidge(t * 23.0 * freqScale - Math.cos(phi) * 0.85 - asym) * 0.35;
  const dUnder = 0.0074 * strength * underFoldEnv * underFold;

  // 2. Longitudinal Bell-Sleeve Drape Columns (matching the wide airy CLO3D sleeve folds!)
  const cuffWave =
    clothRidge(phi * 3.0 + t * 1.2 + asym) * 0.56 +
    clothRidge(phi * 5.0 - 0.7 * sideSign) * 0.44;
  const dCuff = 0.0072 * strength * (0.88 + cfg.looseness * 0.42) * Math.pow(t, 1.25) * cuffWave;

  // 3. Upper-sleeve soft diagonal drape from shoulder seam
  const deltoidEnv = Math.exp(-Math.pow((t - 0.34) / 0.24, 2)) * (1 - underarmMask * 0.4);
  const dDeltoid = 0.0038 * strength * deltoidEnv * Math.sin(phi * 2.0 + t * 8.5 * freqScale + asym);

  const totalDisp = (dUnder + dCuff + dDeltoid) * seamRamp;
  const valleyNorm = clamp(Math.max(0, -totalDisp) / 0.012, 0, 1);
  const creaseAO = 1.0 - (0.17 + 0.14 * strength) * Math.pow(valleyNorm, 1.06);

  return {
    displacementM: totalDisp,
    droopYM: -dCuff * 0.38 * smoothstep(0.2, 1.0, t),
    ao: clamp(baseUnderarmAO * creaseAO, 0.68, 1.0),
  };
}
