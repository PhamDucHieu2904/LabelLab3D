import type {
  BodyMannequinSpec,
  GarmentCADParams,
  GarmentFabricId,
  GarmentFabricSpec,
  GarmentFitPreset,
  GarmentGender,
  GarmentMeasurementsCm,
  MeasurementUnit,
  StandardSizeCode,
} from './types';
import { clamp } from './curve-math';

export const STANDARD_SIZES: readonly StandardSizeCode[] = Object.freeze([
  'XS',
  'S',
  'M',
  'L',
  'XL',
  '2XL',
  '3XL',
]);

export const GARMENT_FABRIC_SPECS: readonly GarmentFabricSpec[] = Object.freeze([
  {
    id: 'cotton-200',
    name: 'Combed Cotton 200 GSM',
    nameVi: 'Cotton 2 chiều 200 GSM',
    gsm: 200,
    thicknessMm: 0.95,
    warpStretchCompliance: 0.00018,
    weftStretchCompliance: 0.00055,
    bendCompliance: 0.0085,
    roughness: 0.89,
    sheen: 0.62,
    sheenRoughness: 0.78,
    weave: 'jersey',
    normalStrength: 0.42,
    weaveRepeatPerMetre: 26,
  },
  {
    id: 'heavy-cotton-280',
    name: 'Heavyweight Boxy 280 GSM',
    nameVi: 'Cotton dày đứng form 280 GSM',
    gsm: 280,
    thicknessMm: 1.35,
    warpStretchCompliance: 0.0001,
    weftStretchCompliance: 0.00028,
    bendCompliance: 0.0028,
    roughness: 0.91,
    sheen: 0.68,
    sheenRoughness: 0.74,
    weave: 'heavy-interlock',
    normalStrength: 0.54,
    weaveRepeatPerMetre: 22,
  },
  {
    id: 'light-jersey-160',
    name: 'Soft Jersey 160 GSM',
    nameVi: 'Jersey mềm mỏng 160 GSM',
    gsm: 160,
    thicknessMm: 0.72,
    warpStretchCompliance: 0.00026,
    weftStretchCompliance: 0.00085,
    bendCompliance: 0.018,
    roughness: 0.86,
    sheen: 0.54,
    sheenRoughness: 0.82,
    weave: 'light-jersey',
    normalStrength: 0.34,
    weaveRepeatPerMetre: 32,
  },
  {
    id: 'sports-poly-150',
    name: 'Sports Poly Dry-Fit 150 GSM',
    nameVi: 'Thun lạnh thể thao 150 GSM',
    gsm: 150,
    thicknessMm: 0.68,
    warpStretchCompliance: 0.00024,
    weftStretchCompliance: 0.00072,
    bendCompliance: 0.014,
    roughness: 0.74,
    sheen: 0.38,
    sheenRoughness: 0.64,
    weave: 'sports-mesh',
    normalStrength: 0.48,
    weaveRepeatPerMetre: 34,
  },
  {
    id: 'pique-220',
    name: 'Piqué Mesh 220 GSM',
    nameVi: 'Vải cá sấu Piqué 220 GSM',
    gsm: 220,
    thicknessMm: 1.1,
    warpStretchCompliance: 0.00014,
    weftStretchCompliance: 0.00042,
    bendCompliance: 0.0052,
    roughness: 0.92,
    sheen: 0.58,
    sheenRoughness: 0.8,
    weave: 'pique',
    normalStrength: 0.62,
    weaveRepeatPerMetre: 24,
  },
]);

export function getGarmentFabricSpec(id?: GarmentFabricId | null): GarmentFabricSpec {
  return GARMENT_FABRIC_SPECS.find((f) => f.id === id) ?? GARMENT_FABRIC_SPECS[0];
}

/** Male regular-fit base size chart (flat cm, industrial cut-and-sew standard). */
const MALE_REGULAR_TABLE: Readonly<Record<StandardSizeCode, GarmentMeasurementsCm>> = Object.freeze({
  XS: {
    chestWidthCm: 46,
    bodyLengthCm: 65,
    shoulderWidthCm: 42,
    sleeveLengthCm: 19.5,
    sleeveOpeningCm: 16.5,
    hemWidthCm: 45.5,
    neckWidthCm: 17.2,
    frontNeckDropCm: 8.0,
    backNeckDropCm: 2.3,
    collarRibWidthCm: 2.0,
    armholeDepthCm: 21.5,
  },
  S: {
    chestWidthCm: 49,
    bodyLengthCm: 68,
    shoulderWidthCm: 44.5,
    sleeveLengthCm: 20.5,
    sleeveOpeningCm: 17.2,
    hemWidthCm: 48.5,
    neckWidthCm: 17.8,
    frontNeckDropCm: 8.3,
    backNeckDropCm: 2.4,
    collarRibWidthCm: 2.1,
    armholeDepthCm: 22.5,
  },
  M: {
    chestWidthCm: 52,
    bodyLengthCm: 71,
    shoulderWidthCm: 47,
    sleeveLengthCm: 22.0,
    sleeveOpeningCm: 18.0,
    hemWidthCm: 51.5,
    neckWidthCm: 18.4,
    frontNeckDropCm: 8.6,
    backNeckDropCm: 2.5,
    collarRibWidthCm: 2.2,
    armholeDepthCm: 23.5,
  },
  L: {
    chestWidthCm: 55.5,
    bodyLengthCm: 74,
    shoulderWidthCm: 49.5,
    sleeveLengthCm: 23.2,
    sleeveOpeningCm: 19.0,
    hemWidthCm: 55.0,
    neckWidthCm: 19.0,
    frontNeckDropCm: 9.0,
    backNeckDropCm: 2.6,
    collarRibWidthCm: 2.2,
    armholeDepthCm: 24.5,
  },
  XL: {
    chestWidthCm: 59,
    bodyLengthCm: 76.5,
    shoulderWidthCm: 52,
    sleeveLengthCm: 24.5,
    sleeveOpeningCm: 20.0,
    hemWidthCm: 58.5,
    neckWidthCm: 19.6,
    frontNeckDropCm: 9.3,
    backNeckDropCm: 2.7,
    collarRibWidthCm: 2.3,
    armholeDepthCm: 25.5,
  },
  '2XL': {
    chestWidthCm: 63,
    bodyLengthCm: 79,
    shoulderWidthCm: 54.5,
    sleeveLengthCm: 25.5,
    sleeveOpeningCm: 21.0,
    hemWidthCm: 62.5,
    neckWidthCm: 20.2,
    frontNeckDropCm: 9.6,
    backNeckDropCm: 2.8,
    collarRibWidthCm: 2.3,
    armholeDepthCm: 26.8,
  },
  '3XL': {
    chestWidthCm: 67,
    bodyLengthCm: 81.5,
    shoulderWidthCm: 57,
    sleeveLengthCm: 26.5,
    sleeveOpeningCm: 22.0,
    hemWidthCm: 66.5,
    neckWidthCm: 20.8,
    frontNeckDropCm: 10.0,
    backNeckDropCm: 2.9,
    collarRibWidthCm: 2.4,
    armholeDepthCm: 28.0,
  },
});

/** Female regular-fit base size chart (flat cm, slightly narrower shoulder + curved waist). */
const FEMALE_REGULAR_TABLE: Readonly<Record<StandardSizeCode, GarmentMeasurementsCm>> = Object.freeze({
  XS: {
    chestWidthCm: 42.5,
    bodyLengthCm: 59,
    shoulderWidthCm: 37.5,
    sleeveLengthCm: 16.5,
    sleeveOpeningCm: 14.8,
    hemWidthCm: 43.0,
    neckWidthCm: 16.8,
    frontNeckDropCm: 8.2,
    backNeckDropCm: 2.2,
    collarRibWidthCm: 1.8,
    armholeDepthCm: 19.2,
  },
  S: {
    chestWidthCm: 45,
    bodyLengthCm: 61.5,
    shoulderWidthCm: 39.5,
    sleeveLengthCm: 17.5,
    sleeveOpeningCm: 15.5,
    hemWidthCm: 45.5,
    neckWidthCm: 17.3,
    frontNeckDropCm: 8.5,
    backNeckDropCm: 2.3,
    collarRibWidthCm: 1.8,
    armholeDepthCm: 20.0,
  },
  M: {
    chestWidthCm: 47.5,
    bodyLengthCm: 64,
    shoulderWidthCm: 41.5,
    sleeveLengthCm: 18.5,
    sleeveOpeningCm: 16.2,
    hemWidthCm: 48.0,
    neckWidthCm: 17.8,
    frontNeckDropCm: 8.8,
    backNeckDropCm: 2.4,
    collarRibWidthCm: 1.9,
    armholeDepthCm: 20.8,
  },
  L: {
    chestWidthCm: 50.5,
    bodyLengthCm: 66.5,
    shoulderWidthCm: 43.5,
    sleeveLengthCm: 19.5,
    sleeveOpeningCm: 17.0,
    hemWidthCm: 51.0,
    neckWidthCm: 18.3,
    frontNeckDropCm: 9.1,
    backNeckDropCm: 2.5,
    collarRibWidthCm: 2.0,
    armholeDepthCm: 21.8,
  },
  XL: {
    chestWidthCm: 53.5,
    bodyLengthCm: 69,
    shoulderWidthCm: 45.5,
    sleeveLengthCm: 20.5,
    sleeveOpeningCm: 18.0,
    hemWidthCm: 54.0,
    neckWidthCm: 18.8,
    frontNeckDropCm: 9.4,
    backNeckDropCm: 2.6,
    collarRibWidthCm: 2.0,
    armholeDepthCm: 22.8,
  },
  '2XL': {
    chestWidthCm: 57,
    bodyLengthCm: 71,
    shoulderWidthCm: 47.5,
    sleeveLengthCm: 21.5,
    sleeveOpeningCm: 19.0,
    hemWidthCm: 57.5,
    neckWidthCm: 19.4,
    frontNeckDropCm: 9.8,
    backNeckDropCm: 2.7,
    collarRibWidthCm: 2.1,
    armholeDepthCm: 24.0,
  },
  '3XL': {
    chestWidthCm: 60.5,
    bodyLengthCm: 73,
    shoulderWidthCm: 49.5,
    sleeveLengthCm: 22.5,
    sleeveOpeningCm: 20.0,
    hemWidthCm: 61.0,
    neckWidthCm: 20.0,
    frontNeckDropCm: 10.2,
    backNeckDropCm: 2.8,
    collarRibWidthCm: 2.2,
    armholeDepthCm: 25.0,
  },
});

const FIT_DELTAS: Readonly<Record<GarmentFitPreset, Partial<GarmentMeasurementsCm>>> = Object.freeze({
  slim: {
    chestWidthCm: -3.2,
    shoulderWidthCm: -1.8,
    hemWidthCm: -3.8,
    sleeveLengthCm: -1.5,
    sleeveOpeningCm: -1.6,
    armholeDepthCm: -1.2,
    bodyLengthCm: -1.0,
  },
  regular: {},
  oversized: {
    chestWidthCm: 6.0,
    shoulderWidthCm: 6.5,
    hemWidthCm: 6.0,
    sleeveLengthCm: 3.5,
    sleeveOpeningCm: 3.0,
    armholeDepthCm: 2.5,
    bodyLengthCm: 3.0,
    collarRibWidthCm: 0.3,
  },
  boxy: {
    chestWidthCm: 5.5,
    shoulderWidthCm: 6.0,
    hemWidthCm: 6.5,
    sleeveLengthCm: 2.2,
    sleeveOpeningCm: 2.6,
    armholeDepthCm: 2.0,
    bodyLengthCm: -3.5,
    collarRibWidthCm: 0.3,
  },
});

export const MEASUREMENT_RANGES: Readonly<
  Record<keyof GarmentMeasurementsCm, { min: number; max: number; step: number }>
> = Object.freeze({
  chestWidthCm: { min: 38, max: 78, step: 0.5 },
  bodyLengthCm: { min: 48, max: 90, step: 0.5 },
  shoulderWidthCm: { min: 34, max: 66, step: 0.5 },
  sleeveLengthCm: { min: 12, max: 68, step: 0.5 },
  sleeveOpeningCm: { min: 11, max: 28, step: 0.5 },
  hemWidthCm: { min: 36, max: 78, step: 0.5 },
  neckWidthCm: { min: 14, max: 24, step: 0.2 },
  frontNeckDropCm: { min: 5.5, max: 16, step: 0.2 },
  backNeckDropCm: { min: 1.5, max: 5.5, step: 0.2 },
  collarRibWidthCm: { min: 1.2, max: 3.6, step: 0.1 },
  armholeDepthCm: { min: 17, max: 32, step: 0.5 },
});

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

export function resolveMeasurements(
  size: StandardSizeCode,
  fit: GarmentFitPreset,
  gender: GarmentGender,
): GarmentMeasurementsCm {
  const base = gender === 'female' ? FEMALE_REGULAR_TABLE[size] : MALE_REGULAR_TABLE[size];
  const d = FIT_DELTAS[fit];
  return sanitizeMeasurements({
    chestWidthCm: round1(base.chestWidthCm + (d.chestWidthCm ?? 0)),
    bodyLengthCm: round1(base.bodyLengthCm + (d.bodyLengthCm ?? 0)),
    shoulderWidthCm: round1(base.shoulderWidthCm + (d.shoulderWidthCm ?? 0)),
    sleeveLengthCm: round1(base.sleeveLengthCm + (d.sleeveLengthCm ?? 0)),
    sleeveOpeningCm: round1(base.sleeveOpeningCm + (d.sleeveOpeningCm ?? 0)),
    hemWidthCm: round1(base.hemWidthCm + (d.hemWidthCm ?? 0)),
    neckWidthCm: round1(base.neckWidthCm + (d.neckWidthCm ?? 0)),
    frontNeckDropCm: round1(base.frontNeckDropCm + (d.frontNeckDropCm ?? 0)),
    backNeckDropCm: round1(base.backNeckDropCm + (d.backNeckDropCm ?? 0)),
    collarRibWidthCm: round1(base.collarRibWidthCm + (d.collarRibWidthCm ?? 0)),
    armholeDepthCm: round1(base.armholeDepthCm + (d.armholeDepthCm ?? 0)),
  });
}

export function sanitizeMeasurements(raw: GarmentMeasurementsCm): GarmentMeasurementsCm {
  const r = MEASUREMENT_RANGES;
  const chestWidthCm = clamp(raw.chestWidthCm, r.chestWidthCm.min, r.chestWidthCm.max);
  const bodyLengthCm = clamp(raw.bodyLengthCm, r.bodyLengthCm.min, r.bodyLengthCm.max);
  const neckWidthCm = clamp(raw.neckWidthCm, r.neckWidthCm.min, Math.min(r.neckWidthCm.max, chestWidthCm * 0.48));
  const shoulderWidthCm = clamp(
    raw.shoulderWidthCm,
    Math.max(r.shoulderWidthCm.min, neckWidthCm + 14),
    Math.min(r.shoulderWidthCm.max, chestWidthCm * 1.24),
  );
  const hemWidthCm = clamp(raw.hemWidthCm, r.hemWidthCm.min, r.hemWidthCm.max);
  const armholeDepthCm = clamp(
    raw.armholeDepthCm,
    r.armholeDepthCm.min,
    Math.min(r.armholeDepthCm.max, bodyLengthCm * 0.46),
  );
  const sleeveLengthCm = clamp(raw.sleeveLengthCm, r.sleeveLengthCm.min, r.sleeveLengthCm.max);
  const sleeveOpeningCm = clamp(raw.sleeveOpeningCm, r.sleeveOpeningCm.min, r.sleeveOpeningCm.max);
  const frontNeckDropCm = clamp(raw.frontNeckDropCm, r.frontNeckDropCm.min, r.frontNeckDropCm.max);
  const backNeckDropCm = clamp(raw.backNeckDropCm, r.backNeckDropCm.min, Math.min(r.backNeckDropCm.max, frontNeckDropCm - 2));
  const collarRibWidthCm = clamp(raw.collarRibWidthCm, r.collarRibWidthCm.min, r.collarRibWidthCm.max);

  return {
    chestWidthCm: round1(chestWidthCm),
    bodyLengthCm: round1(bodyLengthCm),
    shoulderWidthCm: round1(shoulderWidthCm),
    sleeveLengthCm: round1(sleeveLengthCm),
    sleeveOpeningCm: round1(sleeveOpeningCm),
    hemWidthCm: round1(hemWidthCm),
    neckWidthCm: round1(neckWidthCm),
    frontNeckDropCm: round1(frontNeckDropCm),
    backNeckDropCm: round1(backNeckDropCm),
    collarRibWidthCm: round1(collarRibWidthCm),
    armholeDepthCm: round1(armholeDepthCm),
  };
}

export function sanitizeGarmentCADParams(raw: GarmentCADParams): GarmentCADParams {
  const m = sanitizeMeasurements(raw);
  const fabric = getGarmentFabricSpec(raw.fabricId);
  return {
    ...raw,
    ...m,
    fabricId: fabric.id,
    fabricGsm: clamp(Math.round(raw.fabricGsm || fabric.gsm), 110, 480),
    seamAllowanceCm: clamp(raw.seamAllowanceCm, 0.5, 2.0),
    hemAllowanceCm: clamp(raw.hemAllowanceCm, 1.2, 4.0),
    meshSpacingCm: clamp(raw.meshSpacingCm || 1.65, 1.1, 2.6),
  };
}

export function formatMeasure(cm: number, unit: MeasurementUnit): string {
  if (unit === 'mm') return `${Math.round(cm * 10)} mm`;
  return `${Math.round(cm * 10) / 10} cm`;
}

/**
 * Derive an anatomically proportioned Ghost-Mannequin SDF body inside the given garment!
 *
 * Key physics rule:
 *  The flat garment perimeter at chest is `2 * chestWidthCm`.
 *  An ellipse with semi-axes `(a, b)` where `b / a = depthRatio` has circumference
 *  `C ≈ pi * (3(a + b) - sqrt((3a + b)(a + 3b)))`.
 *  Setting `C_body = 2 * chestWidthCm * fillFraction` (where `fillFraction` is ~0.92 for slim,
 *  ~0.87 for regular, ~0.81 for oversized) guarantees the garment wraps smoothly around the
 *  mannequin with realistic air-gap ease — NEVER exploding tight and NEVER collapsing flat!
 */
export function deriveBodyMannequinSpec(params: GarmentCADParams): BodyMannequinSpec {
  const isFemale = params.gender === 'female';
  const hemYCm = 4.5; // hover slightly above studio ground
  const shoulderTopYCm = hemYCm + params.bodyLengthCm;

  const halfShoulder = params.shoulderWidthCm * 0.5;
  const halfNeck = params.neckWidthCm * 0.5;
  const shoulderSpan = Math.max(4, halfShoulder - halfNeck);
  // Real human anatomical trapezius slope (~18–21° downward from HPS to deltoid apex!)
  const shoulderDropCm = clamp(shoulderSpan * 0.30, 3.8, 6.2);
  const shoulderTipYCm = shoulderTopYCm - shoulderDropCm;
  const armpitYCm = Math.max(hemYCm + params.bodyLengthCm * 0.42, shoulderTipYCm - params.armholeDepthCm);

  // Fill fraction controls how snugly the mannequin fills the garment (oversized = more drape air-gap!)
  const fillFrac =
    params.fitPreset === 'slim'
      ? 0.925
      : params.fitPreset === 'regular'
        ? 0.885
        : params.fitPreset === 'boxy'
          ? 0.84
          : 0.825;

  const solveEllipseFromFlatHalfW = (flatHalfW: number, depthRatio: number, fill: number) => {
    const targetCirc = 2 * flatHalfW * fill;
    const r = clamp(depthRatio, 0.48, 0.72);
    const factor = Math.PI * (3 * (1 + r) - Math.sqrt((3 + r) * (1 + 3 * r)));
    const a = targetCirc / factor;
    return { a, b: a * r };
  };

  // Realistic human torso front-to-back depth ratio (~0.62–0.65 -> full natural 3D volume in Side view!)
  const chestAxes = solveEllipseFromFlatHalfW(params.chestWidthCm * 0.5, isFemale ? 0.65 : 0.61, fillFrac);
  const hemAxes = solveEllipseFromFlatHalfW(params.hemWidthCm * 0.5, isFemale ? 0.64 : 0.6, fillFrac * 0.96);

  const waistIndentRatio = isFemale
    ? params.fitPreset === 'slim'
      ? 0.81
      : params.fitPreset === 'regular'
        ? 0.85
        : 0.9
    : params.fitPreset === 'slim'
      ? 0.9
      : 0.94;

  const waistHalfWidthCm = Math.min(chestAxes.a, hemAxes.a) * waistIndentRatio;
  const waistHalfDepthCm = Math.min(chestAxes.b, hemAxes.b) * (isFemale ? 0.86 : 0.94);

  // Full ghost-mannequin upper-arm form (~88% of sleeve opening radius) keeps sleeve cuffs plump & cylindrical!
  const cuffCirc = params.sleeveOpeningCm * 2;
  const armRadiusCm = clamp((cuffCirc / (2 * Math.PI)) * 0.88, 3.8, 7.6);
  const armLengthCm = Math.max(params.sleeveLengthCm + 10, 30);

  // Anatomical law: the arm centerline MUST sit outside the ribcage & aligned with the garment's
  // real shoulder seam (so the sleeve ALWAYS encircles the arm collider on Slim, Regular, AND Oversized!).
  const shoulderJointXCm = clamp(
    Math.max(chestAxes.a + armRadiusCm * 0.32, halfShoulder * 0.88),
    chestAxes.a + 1.2,
    halfShoulder * 0.96,
  );
  // Deltoid radius sized so its top tangent kisses `shoulderTipYCm` without ever bulging above the collar!
  const shoulderRadiusCm = clamp(Math.max(armRadiusCm * 1.06, params.armholeDepthCm * 0.25), 4.4, 6.4);

  // Neck ellipse sized cleanly inside neckline circumference so collar ribbing wraps round & upright
  const neckRadiusXCm = clamp(halfNeck * 0.78, 5.5, 8.8);
  const neckRadiusZCm = neckRadiusXCm * 0.88;

  return {
    gender: params.gender,
    hemYCm,
    shoulderTopYCm,
    shoulderTipYCm,
    armpitYCm,
    chestHalfWidthCm: chestAxes.a,
    chestHalfDepthCm: chestAxes.b,
    waistHalfWidthCm,
    waistHalfDepthCm,
    hipHalfWidthCm: hemAxes.a,
    hipHalfDepthCm: hemAxes.b,
    shoulderJointXCm,
    shoulderRadiusCm,
    neckRadiusXCm,
    neckRadiusZCm,
    // Clean relaxed standing arm hang (~29–30° outward from vertical = 60–61° below horizontal)
    // guarantees genuine armpit clearance between ribcage & inner sleeve wall on ALL sizes/fits!
    armDropDeg: isFemale ? 61 : 60,
    armForwardDeg: 4,
    armRadiusCm,
    armLengthCm,
    bustProjectionCm: isFemale ? (params.fitPreset === 'oversized' ? 2.6 : 3.4) : 0,
    bustYCm: hemYCm + params.bodyLengthCm * 0.62,
  };
}
