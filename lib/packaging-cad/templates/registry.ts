import type {
  BoardMaterialId,
  PackagingParams,
  PackagingTemplateCategory,
  PackagingTemplateDefinition,
  SolvedDieline,
} from '../types';
import { getBoardMaterialPreset } from '../materials/paper-presets';
import { FEFCO_0421_TRAY_TEMPLATE } from './fefco-0421-tray';
import { FEFCO_0427_MAILER_TEMPLATE } from './fefco-0427-mailer';
import { ECMA_A10_SEAL_END_TEMPLATE } from './ecma-a10-seal-end';
import { ECMA_A21_SNAP_LOCK_TEMPLATE } from './ecma-a21-snap-lock';
import { FEFCO_0201_RSC_TEMPLATE } from './fefco-0201-rsc';
import { FEFCO_0201E_BEER_CASE_TEMPLATE } from './fefco-0201e-beer-case';
import { RIGID_LID_BASE_TEMPLATE } from './rigid-lid-base';

export const PACKAGING_TEMPLATES: readonly PackagingTemplateDefinition[] = Object.freeze([
  FEFCO_0421_TRAY_TEMPLATE,
  FEFCO_0427_MAILER_TEMPLATE,
  ECMA_A10_SEAL_END_TEMPLATE,
  ECMA_A21_SNAP_LOCK_TEMPLATE,
  FEFCO_0201E_BEER_CASE_TEMPLATE,
  FEFCO_0201_RSC_TEMPLATE,
  RIGID_LID_BASE_TEMPLATE,
]);

export const DEFAULT_PACKAGING_TEMPLATE_ID = FEFCO_0421_TRAY_TEMPLATE.id;

export function getPackagingTemplate(id?: string | null): PackagingTemplateDefinition {
  return PACKAGING_TEMPLATES.find((tpl) => tpl.id === id) ?? PACKAGING_TEMPLATES[0];
}

/**
 * Minimum `foldProgress` (`0..1`) where the template's body is fully assembled and only the
 * lid/flaps open & close (the boundary between the blue full-unfold zone and cyan lid zone).
 * Open-top trays with no lid return `1.0`.
 */
export function getTemplateLidOpenMinFold(templateId?: string | null): number {
  const raw = getPackagingTemplate(templateId).lidOpenMinFold;
  return Number.isFinite(raw) ? Math.max(0, Math.min(1, raw)) : 1;
}

/** True when the template has a dedicated lid/flap opening range `[lidOpenMinFold, 1.0]`. */
export function templateHasLidFoldZone(templateId?: string | null): boolean {
  return getTemplateLidOpenMinFold(templateId) < 0.99;
}

/** Clamp a saved fold progress into the allowed viewer range based on share permissions. */
export function clampSharedFoldProgress(
  templateId: string | null | undefined,
  foldProgress: number,
  options?: { allowFold?: boolean; allowFullUnfold?: boolean },
): number {
  const clamped = Number.isFinite(foldProgress) ? Math.max(0, Math.min(1, foldProgress)) : 1;
  if (options?.allowFold && !options?.allowFullUnfold) {
    const minFold = getTemplateLidOpenMinFold(templateId);
    return Math.max(minFold, clamped);
  }
  return clamped;
}

export function filterPackagingTemplates(
  query = '',
  category: 'all' | PackagingTemplateCategory = 'all',
): PackagingTemplateDefinition[] {
  const q = query.trim().toLowerCase();
  return PACKAGING_TEMPLATES.filter((tpl) => {
    if (category !== 'all' && tpl.category !== category) return false;
    if (!q) return true;
    return `${tpl.name} ${tpl.code} ${tpl.tagline} ${tpl.description} ${tpl.category}`
      .toLowerCase()
      .includes(q);
  });
}

export function createDefaultPackagingParams(
  templateId: string = DEFAULT_PACKAGING_TEMPLATE_ID,
  materialOverrideId?: BoardMaterialId,
): PackagingParams {
  const tpl = getPackagingTemplate(templateId);
  const mat = getBoardMaterialPreset(materialOverrideId ?? tpl.defaultMaterialId);
  return {
    templateId: tpl.id,
    lengthMm: tpl.defaultDimensions.length,
    widthMm: tpl.defaultDimensions.width,
    heightMm: tpl.defaultDimensions.height,
    dimensionMode: tpl.id === 'fefco-0421-tray' ? 'outer' : 'inner',

    materialId: mat.id,
    thicknessMm: mat.thicknessMm,
    // Corrugated trays, mailers, side-open beer cases & top-open RSC cartons run flutes
    // along wall height ('along-W') for real stacking crush strength and exposed flute waves along cut rims.
    fluteDirection:
      tpl.id === 'fefco-0421-tray' ||
      tpl.id === 'fefco-0427-mailer' ||
      tpl.id === 'fefco-0201e-beer-case' ||
      tpl.id === 'fefco-0201-rsc'
        ? 'along-W'
        : 'along-L',
    outsideColor: mat.outsideColor,
    insideColor: mat.insideColor,
    outsideRoughness: mat.outsideRoughness,
    outsideMetalness: mat.outsideMetalness,
    insideRoughness: mat.insideRoughness,

    finishMode: 'none',
    finishTarget: 'auto-artwork',
    finishIntensity: 0.92,
    finishRelief: 0.45,
    finishThreshold: 0.45,
    finishInvertMask: false,

    lockTabCount: tpl.id === 'fefco-0427-mailer' ? 1 : 2,
    frontLockTabCount: tpl.id === 'ecma-a21-snap-lock' ? 1 : 0,
    lockTabWidthMm: tpl.id === 'fefco-0427-mailer' ? 46 : tpl.id === 'ecma-a21-snap-lock' ? 22 : 34,
    dustFlapTaperDeg: tpl.id === 'fefco-0427-mailer' ? 3 : tpl.id === 'ecma-a21-snap-lock' ? 12 : 6,
    flapGapMm: 2,
    tuckStyle: 'reverse',
    tuckFlapLengthMm: 18,
    thumbNotch: tpl.id === 'fefco-0427-mailer' ? false : true,
    thumbNotchRadiusMm: 10,
    handHoles: false,
    handHoleWidthMm: 78,
    handHoleHeightMm: 24,
    displayScoop: false,
    displayScoopDepthMm: 24,
    windowCutout: false,
    windowWidthMm: Math.round(tpl.defaultDimensions.length * 0.55),
    windowHeightMm: Math.round(Math.min(tpl.defaultDimensions.width, tpl.defaultDimensions.height) * 0.52),
    windowRadiusMm: 8,
    windowFilm: true,

    lidDepthMm: Math.max(18, Math.round(tpl.defaultDimensions.height * 0.42)),
    carrierPack: '6-pack',
    dividerGrid: true,

    bendAllowanceK: mat.bendAllowanceK,
    slotClearanceMm: 0.25,
    bleedMm: 3,

    foldProgress: tpl.heroFold,
    showDimensions: false,
    showFaceLabels: false,
    showCreaseLines: true,
  };
}

export function solvePackagingTemplate(params: PackagingParams): SolvedDieline {
  const tpl = getPackagingTemplate(params.templateId);
  const mat = getBoardMaterialPreset(params.materialId);
  return tpl.solve(params, mat);
}
