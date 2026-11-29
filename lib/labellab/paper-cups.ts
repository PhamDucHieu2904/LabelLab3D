import type { LabModel, LabModelFamily } from './catalog';
import type { MaterialPreferences } from './preferences';
import paperCupManifest from '../../public/models/cups/paper-cup.manifest.json';
import paperCup2Manifest from '../../public/models/cups/paper-cup-2.manifest.json';

export const PAPER_CUP_FAMILY_ID = 'paper-cup';
export const PAPER_CUP_2_FAMILY_ID = 'paper-cup-2';
export const DEFAULT_PAPER_CUP_MODEL_ID = 'cup-paper-12oz';
export const DEFAULT_PAPER_CUP_2_MODEL_ID = 'cup-paper-2-12oz';

export type PaperCupStyleId = 'classic' | 'ergo';

export interface PaperCupBaseSpec {
  readonly topDiameterMm: number;
  readonly bottomDiameterMm: number;
  readonly heightMm: number;
  readonly labelBottomMm: number;
  readonly labelTopMm: number;
  readonly lidSkirtDropMm: number;
  /** Top inset below cup rim (mm at base Ø90) where printable CupLabel stops inside the lid skirt. */
  readonly labelTopInsetMm: number;
}

export interface PaperCupLidHoleProfile {
  readonly rOut: number;
  readonly rIn: number;
  readonly rInCenterZ: number;
  readonly xHole: number;
  readonly xOuter: number;
  readonly zHoleIn: number;
  readonly zHoleOut: number;
  readonly ySlopeZ: number;
  readonly shelfDepthMm: number;
  readonly cornerInsetMm: number;
  readonly clearanceMm: number;
  readonly growZFactor: number;
}

export const PAPER_CUP_BASE_SPEC: PaperCupBaseSpec = Object.freeze({
  topDiameterMm: paperCupManifest.baseSpec.topDiameterMm,
  bottomDiameterMm: paperCupManifest.baseSpec.bottomDiameterMm,
  heightMm: paperCupManifest.baseSpec.heightMm,
  labelBottomMm: paperCupManifest.baseSpec.labelBottomMm,
  labelTopMm: paperCupManifest.baseSpec.labelTopMm,
  lidSkirtDropMm: paperCupManifest.baseSpec.lidSkirtDropMm,
  labelTopInsetMm: 4.0,
});

export const PAPER_CUP_2_BASE_SPEC: PaperCupBaseSpec = Object.freeze({
  topDiameterMm: paperCup2Manifest.baseSpec.topDiameterMm,
  bottomDiameterMm: paperCup2Manifest.baseSpec.bottomDiameterMm,
  heightMm: paperCup2Manifest.baseSpec.heightMm,
  labelBottomMm: paperCup2Manifest.baseSpec.labelBottomMm,
  labelTopMm: paperCup2Manifest.baseSpec.labelTopMm,
  lidSkirtDropMm: paperCup2Manifest.baseSpec.lidSkirtDropMm,
  labelTopInsetMm: 3.0,
});

export const PAPER_CUP_LID_HOLE_PROFILES: Readonly<Record<PaperCupStyleId, PaperCupLidHoleProfile>> = Object.freeze({
  classic: Object.freeze({
    rOut: 40.58,
    rIn: 33.88,
    rInCenterZ: 0,
    xHole: 7.72,
    xOuter: 22.0,
    zHoleIn: 34.34,
    zHoleOut: 39.66,
    ySlopeZ: 0,
    shelfDepthMm: 0.30,
    cornerInsetMm: 2.0,
    clearanceMm: 0.18,
    growZFactor: 0.35,
  }),
  ergo: Object.freeze({
    rOut: 40.42,
    rIn: 33.50,
    rInCenterZ: -3.50,
    xHole: 6.35,
    xOuter: 20.0,
    zHoleIn: 32.45,
    zHoleOut: 37.85,
    ySlopeZ: 0.0436,
    shelfDepthMm: 1.35,
    cornerInsetMm: 1.8,
    clearanceMm: 0.35,
    growZFactor: 0.65,
  }),
});

export interface PaperCupSleeveDielineSpec {
  readonly frameWidthMm: number;
  readonly frameHeightMm: number;
  readonly sweepDeg: number;
  readonly guideSrc: string;
}

export interface PaperCupSizeSpec {
  readonly id: string;
  readonly familyId: string;
  readonly style: PaperCupStyleId;
  readonly oz: number;
  readonly volumeMl: number;
  readonly topDiameterMm: number;
  readonly bottomDiameterMm: number;
  readonly heightMm: number;
  readonly frameWidthMm: number;
  readonly frameHeightMm: number;
  readonly sweepDeg: number;
  readonly guideSrc: string;
  readonly sleeve?: PaperCupSleeveDielineSpec;
  readonly popular?: boolean;
}

export interface PaperCupSleeveMetrics {
  readonly rBottom: number;
  readonly rTop: number;
  readonly sleeveBottomMm: number;
  readonly sleeveTopMm: number;
  readonly yBotPrint: number;
  readonly yTopPrint: number;
  readonly rPrintBot: number;
  readonly rPrintTop: number;
  readonly hPrint: number;
  readonly slant: number;
  readonly rOut: number;
  readonly rIn: number;
  readonly theta: number;
  readonly half: number;
  readonly sweepDeg: number;
  readonly frameWidthMm: number;
  readonly frameHeightMm: number;
  readonly topPadMm: number;
}

export const CUP_SLEEVE_BOTTOM_FRAC = 0.166;
export const CUP_SLEEVE_TOP_FRAC = 0.707;
export const CUP_SLEEVE_INNER_GAP_MM = 0.22;
export const CUP_SLEEVE_OUTER_OFFSET_MM = 1.45;
export const CUP_SLEEVE_BEVEL_MM = 0.35;
export const DEFAULT_CUP_SLEEVE_COLOR = '#c89f72';

export function computePaperCupSleeveMetrics(
  spec: Pick<PaperCupSizeSpec, 'topDiameterMm' | 'bottomDiameterMm' | 'heightMm'>,
): PaperCupSleeveMetrics {
  const rBottom = spec.bottomDiameterMm / 2;
  const rTop = spec.topDiameterMm / 2;
  const rAtY = (y: number) => rBottom + (rTop - rBottom) * (y / spec.heightMm);
  const sleeveBottomMm = Number((spec.heightMm * CUP_SLEEVE_BOTTOM_FRAC).toFixed(2));
  const sleeveTopMm = Number((spec.heightMm * CUP_SLEEVE_TOP_FRAC).toFixed(2));
  const yBotPrint = Number((sleeveBottomMm + CUP_SLEEVE_BEVEL_MM).toFixed(2));
  const yTopPrint = Number((sleeveTopMm - CUP_SLEEVE_BEVEL_MM).toFixed(2));
  const rPrintBot = rAtY(yBotPrint) + CUP_SLEEVE_OUTER_OFFSET_MM;
  const rPrintTop = rAtY(yTopPrint) + CUP_SLEEVE_OUTER_OFFSET_MM;
  const hPrint = yTopPrint - yBotPrint;
  const dr = rPrintTop - rPrintBot;
  const slant = Math.hypot(hPrint, dr);
  const rOut = (rPrintTop * slant) / dr;
  const rIn = (rPrintBot * slant) / dr;
  const theta = (2 * Math.PI * dr) / slant;
  const half = theta / 2;
  const frameWidthMm = Number((Math.ceil(2 * rOut * Math.sin(half) * 10) / 10).toFixed(1));
  const rawHeightMm = rOut - rIn * Math.cos(half);
  const frameHeightMm = Number((Math.ceil(rawHeightMm * 10) / 10).toFixed(1));
  const topPadMm = (frameHeightMm - rawHeightMm) / 2;
  return {
    rBottom,
    rTop,
    sleeveBottomMm,
    sleeveTopMm,
    yBotPrint,
    yTopPrint,
    rPrintBot,
    rPrintTop,
    hPrint,
    slant,
    rOut,
    rIn,
    theta,
    half,
    sweepDeg: Number(((theta * 180) / Math.PI).toFixed(1)),
    frameWidthMm,
    frameHeightMm,
    topPadMm,
  };
}

export interface PaperCupLabelMetrics {
  readonly sXZ: number;
  readonly sY: number;
  readonly labelBottomMm: number;
  readonly labelTopMm: number;
  readonly lidEdgeMm: number;
  readonly rBottom: number;
  readonly rTop: number;
  readonly rLabelBot: number;
  readonly rLabelTop: number;
  readonly hLabel: number;
  readonly slant: number;
  readonly rOut: number;
  readonly rIn: number;
  readonly theta: number;
  readonly half: number;
  readonly sweepDeg: number;
  readonly frameWidthMm: number;
  readonly frameHeightMm: number;
  readonly topPadMm: number;
}

export function getPaperCupBaseSpec(style: PaperCupStyleId = 'classic'): PaperCupBaseSpec {
  return style === 'ergo' ? PAPER_CUP_2_BASE_SPEC : PAPER_CUP_BASE_SPEC;
}

export function computePaperCupLabelMetrics(
  spec: Pick<PaperCupSizeSpec, 'topDiameterMm' | 'bottomDiameterMm' | 'heightMm'> & { style?: PaperCupStyleId },
): PaperCupLabelMetrics {
  const base = getPaperCupBaseSpec(spec.style ?? 'classic');
  const sXZ = spec.topDiameterMm / base.topDiameterMm;
  const sY = 0.72 + 0.28 * sXZ;
  const labelBottomMm = spec.heightMm <= 95 ? 1.5 : 2.0;
  const labelTopMm = Number((spec.heightMm - base.labelTopInsetMm * sY).toFixed(2));
  const lidEdgeMm = Number((spec.heightMm - base.lidSkirtDropMm * sY).toFixed(2));
  const rBottom = spec.bottomDiameterMm / 2;
  const rTop = spec.topDiameterMm / 2;
  const rAtY = (y: number) => rBottom + (rTop - rBottom) * (y / spec.heightMm);
  const rLabelBot = rAtY(labelBottomMm);
  const rLabelTop = rAtY(labelTopMm);
  const hLabel = labelTopMm - labelBottomMm;
  const dr = rLabelTop - rLabelBot;
  const slant = Math.hypot(hLabel, dr);
  const rOut = (rLabelTop * slant) / dr;
  const rIn = (rLabelBot * slant) / dr;
  const theta = (2 * Math.PI * dr) / slant;
  const half = theta / 2;
  const frameWidthMm = Number((Math.ceil(2 * rOut * Math.sin(half) * 10) / 10).toFixed(1));
  const rawHeightMm = rOut - rIn * Math.cos(half);
  const frameHeightMm = Number((Math.ceil(rawHeightMm * 10) / 10).toFixed(1));
  const topPadMm = (frameHeightMm - rawHeightMm) / 2;
  return {
    sXZ,
    sY,
    labelBottomMm,
    labelTopMm,
    lidEdgeMm,
    rBottom,
    rTop,
    rLabelBot,
    rLabelTop,
    hLabel,
    slant,
    rOut,
    rIn,
    theta,
    half,
    sweepDeg: Number(((theta * 180) / Math.PI).toFixed(1)),
    frameWidthMm,
    frameHeightMm,
    topPadMm,
  };
}

const POPULAR_OZ = new Set([8, 12, 16, 22]);

interface RawCupManifestSizeEntry {
  oz: number;
  volumeMl: number;
  topDiameterMm: number;
  bottomDiameterMm: number;
  heightMm: number;
  frameWidthMm: number;
  frameHeightMm: number;
  sweepDeg: number;
  guideSrc: string;
  sleeve?: {
    frameWidthMm: number;
    frameHeightMm: number;
    sweepDeg: number;
    guideSrc: string;
  };
}

interface RawManifest {
  src: string;
  poster: string;
  sha256: string;
  materialSlots: {
    label: string[];
    body: string[];
    cap: string[];
    sleeve?: string[];
    sleeveEdge?: string[];
  };
  sizes: Record<string, RawCupManifestSizeEntry>;
}

function buildCupSeries(config: {
  manifest: RawManifest;
  familyId: string;
  familyName: string;
  familyDescription: string;
  modelNamePrefix: string;
  defaultModelId: string;
  style: PaperCupStyleId;
}) {
  const hasSleeve = Boolean(config.manifest.materialSlots.sleeve?.length);
  const sizes: readonly PaperCupSizeSpec[] = Object.freeze(
    Object.entries(config.manifest.sizes).map(([id, entry]) => ({
      id,
      familyId: config.familyId,
      style: config.style,
      oz: entry.oz,
      volumeMl: entry.volumeMl,
      topDiameterMm: entry.topDiameterMm,
      bottomDiameterMm: entry.bottomDiameterMm,
      heightMm: entry.heightMm,
      frameWidthMm: entry.frameWidthMm,
      frameHeightMm: entry.frameHeightMm,
      sweepDeg: entry.sweepDeg,
      guideSrc: entry.guideSrc,
      ...(entry.sleeve ? { sleeve: entry.sleeve } : {}),
      ...(POPULAR_OZ.has(entry.oz) ? { popular: true } : {}),
    })),
  );

  const poster = `${config.manifest.poster}?v=${hasSleeve ? 'thumb-v3' : 'thumb-v2'}`;
  const glbSrc = `${config.manifest.src}?v=${config.manifest.sha256.slice(0, 12)}`;

  const models: LabModel[] = sizes.map((spec) => {
    const name = `${config.modelNamePrefix} - ${spec.oz} oz (${spec.volumeMl} mL)`;
    return {
      id: spec.id,
      name,
      volume: `${spec.oz} oz · ${spec.volumeMl} mL`,
      category: 'cup',
      description: `${spec.oz} oz (${spec.volumeMl} mL) paper coffee cup · Ø${spec.topDiameterMm}×${spec.bottomDiameterMm}×${spec.heightMm} mm · conical fan dieline${hasSleeve ? ' · custom cup sleeve' : ''}.`,
      poster,
      asset: {
        id: spec.id,
        name,
        src: glbSrc,
        volumeMl: spec.volumeMl,
        packaging: 'cup',
        poster,
        materialSlots: {
          label: [...config.manifest.materialSlots.label],
          body: [...config.manifest.materialSlots.body],
          cap: [...config.manifest.materialSlots.cap],
          ...(config.manifest.materialSlots.sleeve?.length ? { sleeve: [...config.manifest.materialSlots.sleeve] } : {}),
          ...(config.manifest.materialSlots.sleeveEdge?.length ? { sleeveEdge: [...config.manifest.materialSlots.sleeveEdge] } : {}),
        },
        textureSamplers: {
          label: { wrapS: 'clamp', wrapT: 'clamp' },
          ...(hasSleeve ? { sleeve: { wrapS: 'clamp', wrapT: 'clamp' } } : {}),
        },
        orientation: [0, 0, 0],
        cameraFraming: 'bounds',
      },
      appearance: {
        id: `${spec.id}:blank`,
        requiredSlots: ['label', 'body', 'cap', ...(hasSleeve ? ['sleeve', 'sleeveEdge'] : [])],
        slots: {
          label: { color: '#ffffff', metalness: 0, roughness: 0.58 },
          body: { color: '#f7f5f0', metalness: 0, roughness: 0.72 },
          cap: { color: '#232528', metalness: 0, roughness: 0.34 },
          ...(hasSleeve ? {
            sleeve: { color: DEFAULT_CUP_SLEEVE_COLOR, metalness: 0, roughness: 0.8 },
            sleeveEdge: { color: DEFAULT_CUP_SLEEVE_COLOR, metalness: 0, roughness: 0.84 },
          } : {}),
        },
      },
      frontYaw: 0,
    };
  });

  const family: LabModelFamily = {
    id: config.familyId,
    name: config.familyName,
    description: config.familyDescription,
    category: 'cup',
    volume: '4–22 oz',
    poster,
    variants: sizes.map((spec, idx) => ({
      id: spec.id,
      label: `${spec.oz} oz (${spec.volumeMl} mL)`,
      order: spec.id === config.defaultModelId ? 0 : idx + 1,
      available: true as const,
      modelId: spec.id,
    })),
  };

  return { sizes, models, family, defaultModelId: config.defaultModelId };
}

const classicSeries = buildCupSeries({
  manifest: paperCupManifest,
  familyId: PAPER_CUP_FAMILY_ID,
  familyName: 'Paper cup 1',
  familyDescription: 'Classic hot coffee paper cup with 10 capacities (4 oz – 22 oz / 120 – 650 mL) and live conical fan dielines.',
  modelNamePrefix: 'Paper cup 1',
  defaultModelId: DEFAULT_PAPER_CUP_MODEL_ID,
  style: 'classic',
});

const ergoSeries = buildCupSeries({
  manifest: paperCup2Manifest,
  familyId: PAPER_CUP_2_FAMILY_ID,
  familyName: 'Paper cup 2',
  familyDescription: 'Ergonomic sloped-lid paper coffee cup with 10 capacities (4 oz – 22 oz / 120 – 650 mL) and live conical fan dielines.',
  modelNamePrefix: 'Paper cup 2',
  defaultModelId: DEFAULT_PAPER_CUP_2_MODEL_ID,
  style: 'ergo',
});

/** Default classic 10-size table (kept for direct imports/tests). */
export const PAPER_CUP_SIZES: readonly PaperCupSizeSpec[] = classicSeries.sizes;
export const PAPER_CUP_2_SIZES: readonly PaperCupSizeSpec[] = ergoSeries.sizes;
export const ALL_PAPER_CUP_SIZES: readonly PaperCupSizeSpec[] = Object.freeze([
  ...classicSeries.sizes,
  ...ergoSeries.sizes,
]);

const PAPER_CUP_BY_ID = new Map<string, PaperCupSizeSpec>(
  ALL_PAPER_CUP_SIZES.map((spec) => [spec.id, spec]),
);

const PAPER_CUP_FAMILY_IDS = new Set<string>([PAPER_CUP_FAMILY_ID, PAPER_CUP_2_FAMILY_ID]);

export function getPaperCupSpec(modelId: string): PaperCupSizeSpec | undefined {
  return PAPER_CUP_BY_ID.get(modelId);
}

export function isPaperCupModel(modelId: string): boolean {
  return PAPER_CUP_BY_ID.has(modelId);
}

export function isPaperCupFamilyId(familyId?: string | null): boolean {
  return Boolean(familyId && PAPER_CUP_FAMILY_IDS.has(familyId));
}

export function getPaperCupSizesForModel(modelId: string): readonly PaperCupSizeSpec[] {
  const spec = PAPER_CUP_BY_ID.get(modelId);
  return spec?.style === 'ergo' ? PAPER_CUP_2_SIZES : PAPER_CUP_SIZES;
}

export function hasPaperCupSleeve(modelId: string): boolean {
  return Boolean(PAPER_CUP_BY_ID.get(modelId)?.sleeve);
}

export function cupSleeveArtworkId(modelId: string): string {
  return `${modelId}:sleeve`;
}

export const PAPER_CUP_MODEL_IDS: readonly string[] = Object.freeze(
  ALL_PAPER_CUP_SIZES.map((spec) => spec.id),
);

export const PAPER_CUP_MATERIAL_DEFAULTS: Record<string, Partial<MaterialPreferences>> = Object.fromEntries(
  ALL_PAPER_CUP_SIZES.map((spec) => [
    spec.id,
    {
      capColor: '#232528',
      capMetalness: 0,
      capRoughness: 0.34,
      cupLidVisible: true,
      cupLidHoleSize: 1,
      sleeveVisible: true,
      sleeveColor: DEFAULT_CUP_SLEEVE_COLOR,
      sleeveMetalness: 0,
      sleeveRoughness: 0.8,
      bodyColor: '#f7f5f0',
      bodyMetalness: 0,
      bodyRoughness: 0.72,
      labelOffset: 0,
      roughness: 0.58,
      metalness: 0,
    },
  ]),
);

export const PAPER_CUP_MODELS: LabModel[] = [
  ...classicSeries.models,
  ...ergoSeries.models,
];

export const PAPER_CUP_FAMILY: LabModelFamily = classicSeries.family;
export const PAPER_CUP_2_FAMILY: LabModelFamily = ergoSeries.family;
export const PAPER_CUP_FAMILIES: LabModelFamily[] = [
  classicSeries.family,
  ergoSeries.family,
];
