import type {
  GarmentFitPreset,
  GarmentGender,
  GarmentMeasurementsCm,
  GarmentParams,
  GarmentSizeCode,
  StandardSizeCode,
} from './types';

export const STANDARD_SIZE_ORDER: readonly StandardSizeCode[] = Object.freeze([
  'XS',
  'S',
  'M',
  'L',
  'XL',
  '2XL',
  '3XL',
]);

/**
 * Industry-standard Men's / Unisex Crewneck T-Shirt flat garment grading chart (cm).
 */
export const TSHIRT_SIZE_CHART: Readonly<Record<StandardSizeCode, GarmentMeasurementsCm>> = Object.freeze({
  XS: {
    chestWidthCm: 46.0,
    bodyLengthCm: 65.0,
    shoulderWidthCm: 42.0,
    sleeveLengthCm: 19.0,
    sleeveOpeningCm: 16.0,
    hemWidthCm: 45.5,
    neckWidthCm: 16.5,
    frontNeckDropCm: 7.5,
    backNeckDropCm: 2.2,
    collarRibWidthCm: 2.0,
    armholeDepthCm: 21.0,
  },
  S: {
    chestWidthCm: 49.0,
    bodyLengthCm: 68.0,
    shoulderWidthCm: 44.0,
    sleeveLengthCm: 20.5,
    sleeveOpeningCm: 17.0,
    hemWidthCm: 48.5,
    neckWidthCm: 17.2,
    frontNeckDropCm: 8.0,
    backNeckDropCm: 2.3,
    collarRibWidthCm: 2.1,
    armholeDepthCm: 22.0,
  },
  M: {
    chestWidthCm: 52.0,
    bodyLengthCm: 71.0,
    shoulderWidthCm: 46.0,
    sleeveLengthCm: 22.0,
    sleeveOpeningCm: 18.0,
    hemWidthCm: 51.5,
    neckWidthCm: 18.0,
    frontNeckDropCm: 8.5,
    backNeckDropCm: 2.4,
    collarRibWidthCm: 2.2,
    armholeDepthCm: 23.0,
  },
  L: {
    chestWidthCm: 55.0,
    bodyLengthCm: 74.0,
    shoulderWidthCm: 48.5,
    sleeveLengthCm: 23.5,
    sleeveOpeningCm: 19.0,
    hemWidthCm: 54.5,
    neckWidthCm: 18.6,
    frontNeckDropCm: 8.8,
    backNeckDropCm: 2.5,
    collarRibWidthCm: 2.2,
    armholeDepthCm: 24.2,
  },
  XL: {
    chestWidthCm: 58.0,
    bodyLengthCm: 77.0,
    shoulderWidthCm: 51.0,
    sleeveLengthCm: 24.5,
    sleeveOpeningCm: 20.0,
    hemWidthCm: 57.5,
    neckWidthCm: 19.2,
    frontNeckDropCm: 9.2,
    backNeckDropCm: 2.6,
    collarRibWidthCm: 2.3,
    armholeDepthCm: 25.4,
  },
  '2XL': {
    chestWidthCm: 61.5,
    bodyLengthCm: 79.5,
    shoulderWidthCm: 53.5,
    sleeveLengthCm: 25.5,
    sleeveOpeningCm: 21.0,
    hemWidthCm: 61.0,
    neckWidthCm: 19.8,
    frontNeckDropCm: 9.6,
    backNeckDropCm: 2.7,
    collarRibWidthCm: 2.4,
    armholeDepthCm: 26.6,
  },
  '3XL': {
    chestWidthCm: 65.0,
    bodyLengthCm: 82.0,
    shoulderWidthCm: 56.0,
    sleeveLengthCm: 26.5,
    sleeveOpeningCm: 22.0,
    hemWidthCm: 64.5,
    neckWidthCm: 20.4,
    frontNeckDropCm: 10.0,
    backNeckDropCm: 2.8,
    collarRibWidthCm: 2.4,
    armholeDepthCm: 27.8,
  },
});

/**
 * Industry-standard Women's Crewneck T-Shirt flat garment grading chart (cm).
 * Smaller proportions, narrower shoulders, shorter HPS length, trimmer sleeves,
 * slightly deeper neckline, and subtly contoured waist/hip silhouette.
 */
export const TSHIRT_FEMALE_SIZE_CHART: Readonly<Record<StandardSizeCode, GarmentMeasurementsCm>> = Object.freeze({
  XS: {
    chestWidthCm: 41.5,
    bodyLengthCm: 59.0,
    shoulderWidthCm: 36.0,
    sleeveLengthCm: 15.5,
    sleeveOpeningCm: 14.0,
    hemWidthCm: 42.5,
    neckWidthCm: 16.2,
    frontNeckDropCm: 8.2,
    backNeckDropCm: 2.1,
    collarRibWidthCm: 1.8,
    armholeDepthCm: 19.0,
  },
  S: {
    chestWidthCm: 44.0,
    bodyLengthCm: 61.5,
    shoulderWidthCm: 37.5,
    sleeveLengthCm: 16.5,
    sleeveOpeningCm: 14.8,
    hemWidthCm: 45.0,
    neckWidthCm: 16.8,
    frontNeckDropCm: 8.6,
    backNeckDropCm: 2.2,
    collarRibWidthCm: 1.9,
    armholeDepthCm: 19.8,
  },
  M: {
    chestWidthCm: 46.5,
    bodyLengthCm: 64.0,
    shoulderWidthCm: 39.2,
    sleeveLengthCm: 17.5,
    sleeveOpeningCm: 15.6,
    hemWidthCm: 47.5,
    neckWidthCm: 17.4,
    frontNeckDropCm: 9.0,
    backNeckDropCm: 2.3,
    collarRibWidthCm: 1.9,
    armholeDepthCm: 20.8,
  },
  L: {
    chestWidthCm: 49.5,
    bodyLengthCm: 66.5,
    shoulderWidthCm: 41.0,
    sleeveLengthCm: 18.5,
    sleeveOpeningCm: 16.5,
    hemWidthCm: 50.5,
    neckWidthCm: 18.0,
    frontNeckDropCm: 9.4,
    backNeckDropCm: 2.4,
    collarRibWidthCm: 2.0,
    armholeDepthCm: 21.8,
  },
  XL: {
    chestWidthCm: 52.5,
    bodyLengthCm: 69.0,
    shoulderWidthCm: 42.8,
    sleeveLengthCm: 19.5,
    sleeveOpeningCm: 17.5,
    hemWidthCm: 53.5,
    neckWidthCm: 18.6,
    frontNeckDropCm: 9.8,
    backNeckDropCm: 2.5,
    collarRibWidthCm: 2.0,
    armholeDepthCm: 22.8,
  },
  '2XL': {
    chestWidthCm: 56.0,
    bodyLengthCm: 71.0,
    shoulderWidthCm: 44.6,
    sleeveLengthCm: 20.5,
    sleeveOpeningCm: 18.5,
    hemWidthCm: 57.0,
    neckWidthCm: 19.2,
    frontNeckDropCm: 10.2,
    backNeckDropCm: 2.6,
    collarRibWidthCm: 2.1,
    armholeDepthCm: 23.8,
  },
  '3XL': {
    chestWidthCm: 59.5,
    bodyLengthCm: 73.0,
    shoulderWidthCm: 46.5,
    sleeveLengthCm: 21.5,
    sleeveOpeningCm: 19.5,
    hemWidthCm: 60.5,
    neckWidthCm: 19.8,
    frontNeckDropCm: 10.6,
    backNeckDropCm: 2.7,
    collarRibWidthCm: 2.1,
    armholeDepthCm: 24.8,
  },
});

export interface FitPresetSpec {
  readonly id: GarmentFitPreset;
  readonly label: string;
  readonly labelVi: string;
  readonly description: string;
  readonly descriptionVi: string;
  readonly deltas: Partial<GarmentMeasurementsCm>;
  readonly recommendedGsm: number;
}

export const GARMENT_FIT_PRESETS: readonly FitPresetSpec[] = Object.freeze([
  {
    id: 'regular',
    label: 'Regular Fit',
    labelVi: 'Form tiêu chuẩn',
    description: 'Balanced classic crewneck silhouette.',
    descriptionVi: 'Dáng áo thun cổ điển cân đối, dễ mặc.',
    deltas: {},
    recommendedGsm: 200,
  },
  {
    id: 'oversized',
    label: 'Oversized / Drop',
    labelVi: 'Oversized vai trễ',
    description: 'Dropped shoulder, wider chest & sleeves, chunky collar rib.',
    descriptionVi: 'Vai trễ, thân & tay rộng rãi, bo cổ dày kiểu streetwear.',
    deltas: {
      chestWidthCm: 6.5,
      bodyLengthCm: 2.5,
      shoulderWidthCm: 8.5,
      sleeveLengthCm: 3.5,
      sleeveOpeningCm: 3.2,
      hemWidthCm: 7.0,
      collarRibWidthCm: 0.6,
      armholeDepthCm: 2.5,
      frontNeckDropCm: -0.6,
    },
    recommendedGsm: 280,
  },
  {
    id: 'slim',
    label: 'Slim / Athletic',
    labelVi: 'Form ôm dáng',
    description: 'Closer chest, subtle waist taper, crisp short sleeves.',
    descriptionVi: 'Ngực vừa vặn, chiết nhẹ eo và ống tay gọn gàng.',
    deltas: {
      chestWidthCm: -3.0,
      bodyLengthCm: -1.0,
      shoulderWidthCm: -1.8,
      sleeveLengthCm: -1.8,
      sleeveOpeningCm: -1.6,
      hemWidthCm: -4.2,
      armholeDepthCm: -1.2,
      collarRibWidthCm: -0.2,
    },
    recommendedGsm: 160,
  },
  {
    id: 'boxy',
    label: 'Boxy / Cropped',
    labelVi: 'Form Boxy',
    description: 'Wide straight body with shorter cropped hem length.',
    descriptionVi: 'Thân rộng vuông vắn, chiều dài ngắn gọn hiện đại.',
    deltas: {
      chestWidthCm: 5.5,
      bodyLengthCm: -4.5,
      shoulderWidthCm: 6.0,
      sleeveLengthCm: 1.5,
      sleeveOpeningCm: 2.6,
      hemWidthCm: 6.5,
      collarRibWidthCm: 0.5,
      armholeDepthCm: 1.8,
      frontNeckDropCm: -0.4,
    },
    recommendedGsm: 280,
  },
]);

export interface MeasurementRange {
  readonly key: keyof GarmentMeasurementsCm;
  readonly min: number;
  readonly max: number;
  readonly step: number;
}

export const GARMENT_MEASUREMENT_RANGES: Readonly<Record<keyof GarmentMeasurementsCm, MeasurementRange>> =
  Object.freeze({
    chestWidthCm: { key: 'chestWidthCm', min: 34, max: 78, step: 0.5 },
    bodyLengthCm: { key: 'bodyLengthCm', min: 46, max: 94, step: 0.5 },
    shoulderWidthCm: { key: 'shoulderWidthCm', min: 31, max: 72, step: 0.5 },
    sleeveLengthCm: { key: 'sleeveLengthCm', min: 11, max: 36, step: 0.5 },
    sleeveOpeningCm: { key: 'sleeveOpeningCm', min: 11, max: 30, step: 0.5 },
    hemWidthCm: { key: 'hemWidthCm', min: 32, max: 80, step: 0.5 },
    neckWidthCm: { key: 'neckWidthCm', min: 13, max: 25, step: 0.2 },
    frontNeckDropCm: { key: 'frontNeckDropCm', min: 5.0, max: 16.0, step: 0.2 },
    backNeckDropCm: { key: 'backNeckDropCm', min: 1.4, max: 5.5, step: 0.1 },
    collarRibWidthCm: { key: 'collarRibWidthCm', min: 1.2, max: 4.0, step: 0.1 },
    armholeDepthCm: { key: 'armholeDepthCm', min: 15, max: 34, step: 0.5 },
  });

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

function roundTenth(value: number): number {
  return Math.round(value * 10) / 10;
}

export function getSizeChartForGender(
  gender: GarmentGender = 'male',
): Readonly<Record<StandardSizeCode, GarmentMeasurementsCm>> {
  return gender === 'female' ? TSHIRT_FEMALE_SIZE_CHART : TSHIRT_SIZE_CHART;
}

/**
 * Clamp and enforce physically valid geometric relationships between garment measurements
 * so no combination of slider drags can produce inverted shoulders, colliding armholes,
 * or broken collar loops.
 */
export function sanitizeGarmentMeasurements(input: GarmentMeasurementsCm): GarmentMeasurementsCm {
  const r = GARMENT_MEASUREMENT_RANGES;
  const chestWidthCm = roundTenth(clamp(input.chestWidthCm, r.chestWidthCm.min, r.chestWidthCm.max));
  const bodyLengthCm = roundTenth(clamp(input.bodyLengthCm, r.bodyLengthCm.min, r.bodyLengthCm.max));

  const neckWidthRaw = clamp(input.neckWidthCm, r.neckWidthCm.min, r.neckWidthCm.max);
  const shoulderMin = Math.max(r.shoulderWidthCm.min, neckWidthRaw + 10);
  const shoulderMax = Math.min(r.shoulderWidthCm.max, chestWidthCm + 14);
  const shoulderWidthCm = roundTenth(clamp(input.shoulderWidthCm, shoulderMin, shoulderMax));

  const neckWidthCm = roundTenth(
    clamp(neckWidthRaw, r.neckWidthCm.min, Math.min(r.neckWidthCm.max, shoulderWidthCm - 10)),
  );
  const frontNeckDropCm = roundTenth(
    clamp(input.frontNeckDropCm, r.frontNeckDropCm.min, Math.min(r.frontNeckDropCm.max, bodyLengthCm * 0.28)),
  );
  const backNeckDropCm = roundTenth(
    clamp(input.backNeckDropCm, r.backNeckDropCm.min, Math.min(r.backNeckDropCm.max, frontNeckDropCm - 1.5)),
  );
  const collarRibWidthCm = roundTenth(clamp(input.collarRibWidthCm, r.collarRibWidthCm.min, r.collarRibWidthCm.max));

  const armholeMax = Math.min(r.armholeDepthCm.max, bodyLengthCm * 0.46);
  const armholeMin = Math.max(r.armholeDepthCm.min, Math.min(armholeMax, input.sleeveOpeningCm * 0.92));
  const armholeDepthCm = roundTenth(clamp(input.armholeDepthCm, armholeMin, armholeMax));

  const sleeveLengthCm = roundTenth(clamp(input.sleeveLengthCm, r.sleeveLengthCm.min, r.sleeveLengthCm.max));
  const sleeveOpeningCm = roundTenth(
    clamp(input.sleeveOpeningCm, r.sleeveOpeningCm.min, Math.min(r.sleeveOpeningCm.max, armholeDepthCm * 1.05)),
  );

  const hemMin = Math.max(r.hemWidthCm.min, chestWidthCm - 12);
  const hemMax = Math.min(r.hemWidthCm.max, chestWidthCm + 12);
  const hemWidthCm = roundTenth(clamp(input.hemWidthCm, hemMin, hemMax));

  return {
    chestWidthCm,
    bodyLengthCm,
    shoulderWidthCm,
    sleeveLengthCm,
    sleeveOpeningCm,
    hemWidthCm,
    neckWidthCm,
    frontNeckDropCm,
    backNeckDropCm,
    collarRibWidthCm,
    armholeDepthCm,
  };
}

/**
 * Compute exact flat garment measurements for a Standard Size + Fit Silhouette + Gender combination.
 */
export function resolveSizeAndFitMeasurements(
  sizeCode: StandardSizeCode,
  fitPreset: GarmentFitPreset,
  gender: GarmentGender = 'male',
): GarmentMeasurementsCm {
  const chart = getSizeChartForGender(gender);
  const base = chart[sizeCode] ?? chart.M;
  const fit = GARMENT_FIT_PRESETS.find((f) => f.id === fitPreset) ?? GARMENT_FIT_PRESETS[0];
  const d = fit.deltas;
  const gScale = gender === 'female' ? 0.85 : 1.0;
  return sanitizeGarmentMeasurements({
    chestWidthCm: base.chestWidthCm + (d.chestWidthCm ?? 0) * gScale,
    bodyLengthCm: base.bodyLengthCm + (d.bodyLengthCm ?? 0) * gScale,
    shoulderWidthCm: base.shoulderWidthCm + (d.shoulderWidthCm ?? 0) * gScale,
    sleeveLengthCm: base.sleeveLengthCm + (d.sleeveLengthCm ?? 0) * gScale,
    sleeveOpeningCm: base.sleeveOpeningCm + (d.sleeveOpeningCm ?? 0) * gScale,
    hemWidthCm: base.hemWidthCm + (d.hemWidthCm ?? 0) * gScale,
    neckWidthCm: base.neckWidthCm + (d.neckWidthCm ?? 0),
    frontNeckDropCm: base.frontNeckDropCm + (d.frontNeckDropCm ?? 0),
    backNeckDropCm: base.backNeckDropCm + (d.backNeckDropCm ?? 0),
    collarRibWidthCm: base.collarRibWidthCm + (d.collarRibWidthCm ?? 0),
    armholeDepthCm: base.armholeDepthCm + (d.armholeDepthCm ?? 0) * gScale,
  });
}

/**
 * Detect whether current measurements match a standard size for the active fit preset & gender.
 */
export function detectMatchingSizeCode(
  measurements: GarmentMeasurementsCm,
  fitPreset: GarmentFitPreset,
  gender: GarmentGender = 'male',
): GarmentSizeCode {
  for (const size of STANDARD_SIZE_ORDER) {
    const ref = resolveSizeAndFitMeasurements(size, fitPreset, gender);
    const matches =
      Math.abs(measurements.chestWidthCm - ref.chestWidthCm) <= 0.15 &&
      Math.abs(measurements.bodyLengthCm - ref.bodyLengthCm) <= 0.15 &&
      Math.abs(measurements.shoulderWidthCm - ref.shoulderWidthCm) <= 0.15 &&
      Math.abs(measurements.sleeveLengthCm - ref.sleeveLengthCm) <= 0.15 &&
      Math.abs(measurements.sleeveOpeningCm - ref.sleeveOpeningCm) <= 0.15 &&
      Math.abs(measurements.hemWidthCm - ref.hemWidthCm) <= 0.15 &&
      Math.abs(measurements.neckWidthCm - ref.neckWidthCm) <= 0.15 &&
      Math.abs(measurements.frontNeckDropCm - ref.frontNeckDropCm) <= 0.15 &&
      Math.abs(measurements.collarRibWidthCm - ref.collarRibWidthCm) <= 0.15;
    if (matches) return size;
  }
  return 'custom';
}

export function formatGarmentMeasure(cm: number, unit: 'cm' | 'mm'): string {
  if (unit === 'mm') {
    return `${Math.round(cm * 10)} mm`;
  }
  const rounded = Math.round(cm * 10) / 10;
  return `${Number.isInteger(rounded) ? rounded.toFixed(0) : rounded.toFixed(1)} cm`;
}

export function sanitizeGarmentParams(params: GarmentParams): GarmentParams {
  const m = sanitizeGarmentMeasurements(params);
  return {
    ...params,
    ...m,
    gender: params.gender === 'female' ? 'female' : 'male',
    wrinkleIntensity: Math.max(0, Math.min(1, Number.isFinite(params.wrinkleIntensity) ? params.wrinkleIntensity : 0.65)),
    fabricGsm: Math.round(clamp(params.fabricGsm, 140, 420)),
    seamAllowanceCm: roundTenth(clamp(params.seamAllowanceCm, 0.5, 2.5)),
    hemAllowanceCm: roundTenth(clamp(params.hemAllowanceCm, 1.0, 4.5)),
  };
}
