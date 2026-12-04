import type {
  DrapeStyle,
  FabricPresetId,
  GarmentFitPreset,
  GarmentGender,
  GarmentParams,
  GarmentSizeCode,
  GarmentTemplateId,
  MeasurementUnit,
  WrinkleMode,
} from './types';
import { isFabricPresetId } from './fabric-presets';
import { sanitizeGarmentParams } from './grading';
import { createDefaultGarmentParams } from './templates/registry';

export const APPAREL_PREFERENCES_STORAGE_KEY = 'labellab.apparel.preferences.v2';

const VALID_TEMPLATES = new Set<GarmentTemplateId>(['studio-tshirt', 'crewneck-tshirt']);
const VALID_GENDERS = new Set<GarmentGender>(['male', 'female']);
const VALID_SIZES = new Set<GarmentSizeCode>(['XS', 'S', 'M', 'L', 'XL', '2XL', '3XL', 'custom']);
const VALID_FITS = new Set<GarmentFitPreset>(['regular', 'oversized', 'slim', 'boxy']);
const VALID_WRINKLE_MODES = new Set<WrinkleMode>(['smooth', 'wrinkled']);
const VALID_DRAPES = new Set<DrapeStyle>(['natural-worn', 'soft-gravity', 'heavy-sculpted']);
const VALID_UNITS = new Set<MeasurementUnit>(['cm', 'mm']);

function isHexColor(value: unknown): value is string {
  return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value);
}

export function loadApparelPreferences(
  storage?: Pick<Storage, 'getItem'>,
): GarmentParams {
  const defaultTpl: GarmentTemplateId = 'studio-tshirt';
  const fallbackDefaults = createDefaultGarmentParams(defaultTpl);
  try {
    const target = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
    const raw = target?.getItem(APPAREL_PREFERENCES_STORAGE_KEY);
    if (!raw) return fallbackDefaults;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return fallbackDefaults;

    const templateId: GarmentTemplateId = VALID_TEMPLATES.has(parsed.templateId as GarmentTemplateId)
      ? (parsed.templateId as GarmentTemplateId)
      : defaultTpl;
    const defaults = createDefaultGarmentParams(templateId);

    const num = (key: keyof GarmentParams, fallback: number): number => {
      const v = parsed[key];
      return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
    };
    const bool = (key: keyof GarmentParams, fallback: boolean): boolean => {
      const v = parsed[key];
      return typeof v === 'boolean' ? v : fallback;
    };

    return sanitizeGarmentParams({
      templateId,
      gender: VALID_GENDERS.has(parsed.gender as GarmentGender)
        ? (parsed.gender as GarmentGender)
        : defaults.gender,
      sizeCode: VALID_SIZES.has(parsed.sizeCode as GarmentSizeCode)
        ? (parsed.sizeCode as GarmentSizeCode)
        : defaults.sizeCode,
      fitPreset: VALID_FITS.has(parsed.fitPreset as GarmentFitPreset)
        ? (parsed.fitPreset as GarmentFitPreset)
        : defaults.fitPreset,
      chestWidthCm: num('chestWidthCm', defaults.chestWidthCm),
      bodyLengthCm: num('bodyLengthCm', defaults.bodyLengthCm),
      shoulderWidthCm: num('shoulderWidthCm', defaults.shoulderWidthCm),
      sleeveLengthCm: num('sleeveLengthCm', defaults.sleeveLengthCm),
      sleeveOpeningCm: num('sleeveOpeningCm', defaults.sleeveOpeningCm),
      hemWidthCm: num('hemWidthCm', defaults.hemWidthCm),
      neckWidthCm: num('neckWidthCm', defaults.neckWidthCm),
      frontNeckDropCm: num('frontNeckDropCm', defaults.frontNeckDropCm),
      backNeckDropCm: num('backNeckDropCm', defaults.backNeckDropCm),
      collarRibWidthCm: num('collarRibWidthCm', defaults.collarRibWidthCm),
      armholeDepthCm: num('armholeDepthCm', defaults.armholeDepthCm),
      wrinkleMode: VALID_WRINKLE_MODES.has(parsed.wrinkleMode as WrinkleMode)
        ? (parsed.wrinkleMode as WrinkleMode)
        : defaults.wrinkleMode,
      wrinkleIntensity: num('wrinkleIntensity', defaults.wrinkleIntensity),
      drapeStyle: VALID_DRAPES.has(parsed.drapeStyle as DrapeStyle)
        ? (parsed.drapeStyle as DrapeStyle)
        : defaults.drapeStyle,
      fabricPresetId: isFabricPresetId(parsed.fabricPresetId)
        ? (parsed.fabricPresetId as FabricPresetId)
        : defaults.fabricPresetId,
      fabricGsm: num('fabricGsm', defaults.fabricGsm),
      baseColor: isHexColor(parsed.baseColor) ? parsed.baseColor : defaults.baseColor,
      contrastCollar: bool('contrastCollar', defaults.contrastCollar),
      collarColor: isHexColor(parsed.collarColor) ? parsed.collarColor : defaults.collarColor,
      showStitching: bool('showStitching', defaults.showStitching),
      showNeckLabel: bool('showNeckLabel', defaults.showNeckLabel),
      showDimensions: bool('showDimensions', defaults.showDimensions),
      showPrintGuides: bool('showPrintGuides', defaults.showPrintGuides),
      seamAllowanceCm: num('seamAllowanceCm', defaults.seamAllowanceCm),
      hemAllowanceCm: num('hemAllowanceCm', defaults.hemAllowanceCm),
      unit: VALID_UNITS.has(parsed.unit as MeasurementUnit)
        ? (parsed.unit as MeasurementUnit)
        : defaults.unit,
    });
  } catch {
    return fallbackDefaults;
  }
}

export function saveApparelPreferences(
  params: GarmentParams,
  storage?: Pick<Storage, 'setItem'>,
): boolean {
  try {
    const target = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
    if (!target) return false;
    target.setItem(APPAREL_PREFERENCES_STORAGE_KEY, JSON.stringify(sanitizeGarmentParams(params)));
    return true;
  } catch {
    return false;
  }
}
