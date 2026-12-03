import type { LabModel, LabModelFamily } from './catalog';
import type { MaterialPreferences } from './preferences';
import boxPouchManifest from '../../public/models/pouches/box-pouch-zip.manifest.json';
import coffeeGussetManifest from '../../public/models/pouches/coffee-bag-gusset.manifest.json';

export const BOX_POUCH_FAMILY_ID = 'pouch-box-zip';
export const COFFEE_GUSSET_FAMILY_ID = 'pouch-coffee-gusset';
export const DEFAULT_BOX_POUCH_MODEL_ID = 'pouch-box-zip-250g';
export const DEFAULT_COFFEE_GUSSET_MODEL_ID = 'pouch-coffee-gusset-250g';

export type BoxPouchStyleId = 'foil' | 'coffee-gusset';

export const DEFAULT_BOX_POUCH_FOIL_COLOR = '#cfd5dc';
export const DEFAULT_BOX_POUCH_METALNESS = 0.60;
export const DEFAULT_BOX_POUCH_ROUGHNESS = 0.33;
export const DEFAULT_BOX_POUCH_CLEARCOAT = 0.06;
export const DEFAULT_BOX_POUCH_CLEARCOAT_ROUGHNESS = 0.34;

export const DEFAULT_COFFEE_GUSSET_COLOR = '#f2f2f0';
export const DEFAULT_COFFEE_GUSSET_METALNESS = 0;
export const DEFAULT_COFFEE_GUSSET_ROUGHNESS = 0.78;

export interface BoxPouchBaseSpec {
  readonly id: string;
  readonly style: BoxPouchStyleId;
  readonly weightGrams: number;
  readonly widthMm: number;
  readonly heightMm: number;
  readonly gussetMm: number;
  readonly sideSealMm: number;
  readonly bottomSealMm: number;
  readonly topSealMm: number;
  readonly zipFromTopMm: number;
  readonly notchFromTopMm: number;
  readonly shoulderHeightMm?: number;
}

export interface BoxPouchSizeSpec extends BoxPouchBaseSpec {
  readonly familyId: string;
  readonly weightLabel: string;
  readonly volumeMl: number;
  readonly maxDepthMm: number;
  readonly frameWidthMm: number;
  readonly frameHeightMm: number;
  readonly guideSrc: string;
  readonly popular?: boolean;
}

export interface BoxPouchDielineMetrics {
  readonly frameWidthMm: number;
  readonly frameHeightMm: number;
  readonly leftGussetX0: number;
  readonly frontX0: number;
  readonly rightGussetX0: number;
  readonly backX0: number;
  readonly bottomY0: number;
}

export const BOX_POUCH_BASE_SPEC: BoxPouchBaseSpec = Object.freeze({
  id: boxPouchManifest.baseSpec.id,
  style: 'foil',
  weightGrams: boxPouchManifest.baseSpec.weightGrams,
  widthMm: boxPouchManifest.baseSpec.widthMm,
  heightMm: boxPouchManifest.baseSpec.heightMm,
  gussetMm: boxPouchManifest.baseSpec.gussetMm,
  sideSealMm: boxPouchManifest.baseSpec.sideSealMm,
  bottomSealMm: boxPouchManifest.baseSpec.bottomSealMm,
  topSealMm: boxPouchManifest.baseSpec.topSealMm,
  zipFromTopMm: boxPouchManifest.baseSpec.zipFromTopMm,
  notchFromTopMm: boxPouchManifest.baseSpec.notchFromTopMm,
});

export const COFFEE_GUSSET_BASE_SPEC: BoxPouchBaseSpec = Object.freeze({
  id: coffeeGussetManifest.baseSpec.id,
  style: 'coffee-gusset',
  weightGrams: coffeeGussetManifest.baseSpec.weightGrams,
  widthMm: coffeeGussetManifest.baseSpec.widthMm,
  heightMm: coffeeGussetManifest.baseSpec.heightMm,
  gussetMm: coffeeGussetManifest.baseSpec.gussetMm,
  sideSealMm: coffeeGussetManifest.baseSpec.sideSealMm,
  bottomSealMm: coffeeGussetManifest.baseSpec.bottomSealMm,
  topSealMm: coffeeGussetManifest.baseSpec.topSealMm,
  shoulderHeightMm: coffeeGussetManifest.baseSpec.shoulderHeightMm,
  zipFromTopMm: coffeeGussetManifest.baseSpec.zipFromTopMm,
  notchFromTopMm: coffeeGussetManifest.baseSpec.notchFromTopMm,
});

export function getBoxPouchBaseSpec(style: BoxPouchStyleId = 'foil'): BoxPouchBaseSpec {
  return style === 'coffee-gusset' ? COFFEE_GUSSET_BASE_SPEC : BOX_POUCH_BASE_SPEC;
}

export function computeBoxPouchDielineMetrics(
  spec: Pick<BoxPouchBaseSpec, 'widthMm' | 'heightMm' | 'gussetMm'>,
): BoxPouchDielineMetrics {
  const frameWidthMm = Number((2 * spec.widthMm + 2 * spec.gussetMm).toFixed(1));
  const frameHeightMm = Number((spec.heightMm + spec.gussetMm).toFixed(1));
  return {
    frameWidthMm,
    frameHeightMm,
    leftGussetX0: 0,
    frontX0: spec.gussetMm,
    rightGussetX0: spec.gussetMm + spec.widthMm,
    backX0: 2 * spec.gussetMm + spec.widthMm,
    bottomY0: spec.heightMm,
  };
}

interface RawBoxPouchManifestSizeEntry {
  weightGrams: number;
  weightLabel: string;
  volumeMl: number;
  widthMm: number;
  heightMm: number;
  gussetMm: number;
  maxDepthMm: number;
  sideSealMm: number;
  bottomSealMm: number;
  topSealMm: number;
  shoulderHeightMm?: number;
  zipFromTopMm: number;
  notchFromTopMm: number;
  frameWidthMm: number;
  frameHeightMm: number;
  guideSrc: string;
  popular?: boolean;
}

interface RawBoxPouchManifest {
  src: string;
  poster: string;
  sha256: string;
  materialSlots: {
    label: string[];
  };
  sizes: Record<string, RawBoxPouchManifestSizeEntry>;
}

function buildBoxPouchSeries(config: {
  manifest: RawBoxPouchManifest;
  familyId: string;
  familyName: string;
  familyDescription: string;
  modelNamePrefix: string;
  descriptionSuffix: string;
  defaultModelId: string;
  style: BoxPouchStyleId;
  color: string;
  metalness: number;
  roughness: number;
  clearcoat?: number;
  clearcoatRoughness?: number;
}) {
  const sizes: readonly BoxPouchSizeSpec[] = Object.freeze(
    Object.entries(config.manifest.sizes).map(([id, entry]) =>
      Object.freeze({
        id,
        familyId: config.familyId,
        style: config.style,
        weightGrams: entry.weightGrams,
        weightLabel: entry.weightLabel,
        volumeMl: entry.volumeMl,
        widthMm: entry.widthMm,
        heightMm: entry.heightMm,
        gussetMm: entry.gussetMm,
        maxDepthMm: entry.maxDepthMm,
        sideSealMm: entry.sideSealMm,
        bottomSealMm: entry.bottomSealMm,
        topSealMm: entry.topSealMm,
        ...(entry.shoulderHeightMm !== undefined ? { shoulderHeightMm: entry.shoulderHeightMm } : {}),
        zipFromTopMm: entry.zipFromTopMm,
        notchFromTopMm: entry.notchFromTopMm,
        frameWidthMm: entry.frameWidthMm,
        frameHeightMm: entry.frameHeightMm,
        guideSrc: entry.guideSrc,
        ...(entry.popular ? { popular: true } : {}),
      }),
    ),
  );

  const poster = `${config.manifest.poster}?v=thumb-v4`;
  const glbSrc = `${config.manifest.src}?v=${config.manifest.sha256.slice(0, 12)}`;

  const models: LabModel[] = sizes.map((spec) => {
    const name = `${config.modelNamePrefix} - ${spec.weightLabel}`;
    const volLabel =
      spec.volumeMl >= 1000
        ? `${Number((spec.volumeMl / 1000).toFixed(2))} L`
        : `${spec.volumeMl} mL`;
    return {
      id: spec.id,
      name,
      volume: `${spec.weightLabel} · ${volLabel}`,
      category: 'pouch',
      description: `${spec.weightLabel} (${volLabel}) ${config.descriptionSuffix} · ${spec.widthMm}×${spec.heightMm}×${spec.gussetMm} mm · 5-panel 1:1 mm dieline.`,
      poster,
      asset: {
        id: spec.id,
        name,
        src: glbSrc,
        volumeMl: spec.volumeMl,
        packaging: 'pouch',
        poster,
        materialSlots: {
          label: [...config.manifest.materialSlots.label],
        },
        textureSamplers: {
          label: { wrapS: 'clamp', wrapT: 'clamp' },
        },
        orientation: [0, 0, 0],
        cameraFraming: 'bounds',
      },
      appearance: {
        id: `${spec.id}:${config.style}-blank`,
        requiredSlots: ['label'],
        slots: {
          label: {
            color: config.color,
            metalness: config.metalness,
            roughness: config.roughness,
            ...(config.clearcoat !== undefined ? { clearcoat: config.clearcoat } : {}),
            ...(config.clearcoatRoughness !== undefined ? { clearcoatRoughness: config.clearcoatRoughness } : {}),
          },
        },
      },
      frontYaw: 0,
    };
  });

  const family: LabModelFamily = {
    id: config.familyId,
    name: config.familyName,
    description: config.familyDescription,
    category: 'pouch',
    volume: '100 g – 1 kg',
    poster,
    variants: sizes.map((spec, idx) => ({
      id: spec.id,
      label: `${spec.weightLabel} (${spec.widthMm}×${spec.heightMm}×${spec.gussetMm} mm)`,
      order: spec.id === config.defaultModelId ? 0 : idx + 1,
      available: true as const,
      modelId: spec.id,
    })),
  };

  return { sizes, models, family };
}

const foilSeries = buildBoxPouchSeries({
  manifest: boxPouchManifest as RawBoxPouchManifest,
  familyId: BOX_POUCH_FAMILY_ID,
  familyName: '8-Side Seal Zip Pouch',
  familyDescription: 'Flat-bottom 8-side seal metallic foil pouch with press-to-close zipper, tear notches & 5 sizes (100 g – 1 kg).',
  modelNamePrefix: '8-Side Seal Zip Pouch',
  descriptionSuffix: '8-side seal flat-bottom zip pouch with press-to-close zipper & tear notches',
  defaultModelId: DEFAULT_BOX_POUCH_MODEL_ID,
  style: 'foil',
  color: DEFAULT_BOX_POUCH_FOIL_COLOR,
  metalness: DEFAULT_BOX_POUCH_METALNESS,
  roughness: DEFAULT_BOX_POUCH_ROUGHNESS,
  clearcoat: DEFAULT_BOX_POUCH_CLEARCOAT,
  clearcoatRoughness: DEFAULT_BOX_POUCH_CLEARCOAT_ROUGHNESS,
});

const coffeeGussetSeries = buildBoxPouchSeries({
  manifest: coffeeGussetManifest as RawBoxPouchManifest,
  familyId: COFFEE_GUSSET_FAMILY_ID,
  familyName: 'Side-Gusset Coffee Bag',
  familyDescription: 'Tall quad-seal side-gusset specialty coffee bag with folded top fin & 5 standard roaster sizes (100 g – 1 kg).',
  modelNamePrefix: 'Side-Gusset Coffee Bag',
  descriptionSuffix: 'quad-seal side-gusset specialty coffee bag',
  defaultModelId: DEFAULT_COFFEE_GUSSET_MODEL_ID,
  style: 'coffee-gusset',
  color: DEFAULT_COFFEE_GUSSET_COLOR,
  metalness: DEFAULT_COFFEE_GUSSET_METALNESS,
  roughness: DEFAULT_COFFEE_GUSSET_ROUGHNESS,
});

export const BOX_POUCH_SIZES: readonly BoxPouchSizeSpec[] = foilSeries.sizes;
export const COFFEE_GUSSET_SIZES: readonly BoxPouchSizeSpec[] = coffeeGussetSeries.sizes;
export const ALL_BOX_POUCH_SIZES: readonly BoxPouchSizeSpec[] = Object.freeze([
  ...foilSeries.sizes,
  ...coffeeGussetSeries.sizes,
]);

export const BOX_POUCH_MODELS: LabModel[] = [
  ...foilSeries.models,
  ...coffeeGussetSeries.models,
];

export const BOX_POUCH_FAMILY: LabModelFamily = foilSeries.family;
export const COFFEE_GUSSET_FAMILY: LabModelFamily = coffeeGussetSeries.family;
export const BOX_POUCH_FAMILIES: LabModelFamily[] = [
  foilSeries.family,
  coffeeGussetSeries.family,
];

const BOX_POUCH_BY_ID = new Map<string, BoxPouchSizeSpec>(
  ALL_BOX_POUCH_SIZES.map((spec) => [spec.id, spec]),
);

const BOX_POUCH_FAMILY_IDS = new Set<string>([
  BOX_POUCH_FAMILY_ID,
  COFFEE_GUSSET_FAMILY_ID,
]);

export function getBoxPouchSpec(modelId: string): BoxPouchSizeSpec | undefined {
  return BOX_POUCH_BY_ID.get(modelId);
}

export function isBoxPouchModel(modelId: string): boolean {
  return BOX_POUCH_BY_ID.has(modelId);
}

export function isBoxPouchFamilyId(familyId?: string | null): boolean {
  return Boolean(familyId && BOX_POUCH_FAMILY_IDS.has(familyId));
}

export function getBoxPouchSizesForModel(modelId: string): readonly BoxPouchSizeSpec[] {
  const spec = BOX_POUCH_BY_ID.get(modelId);
  if (!spec) return [];
  return spec.style === 'coffee-gusset' ? COFFEE_GUSSET_SIZES : BOX_POUCH_SIZES;
}

export const BOX_POUCH_MODEL_IDS: readonly string[] = Object.freeze(
  ALL_BOX_POUCH_SIZES.map((spec) => spec.id),
);

export const BOX_POUCH_MATERIAL_DEFAULTS: Record<string, Partial<MaterialPreferences>> = Object.fromEntries(
  ALL_BOX_POUCH_SIZES.map((spec) => [
    spec.id,
    spec.style === 'coffee-gusset'
      ? {
          bodyColor: DEFAULT_COFFEE_GUSSET_COLOR,
          labelOffset: 0,
          roughness: DEFAULT_COFFEE_GUSSET_ROUGHNESS,
          metalness: DEFAULT_COFFEE_GUSSET_METALNESS,
        }
      : {
          bodyColor: DEFAULT_BOX_POUCH_FOIL_COLOR,
          labelOffset: 0,
          roughness: DEFAULT_BOX_POUCH_ROUGHNESS,
          metalness: DEFAULT_BOX_POUCH_METALNESS,
        },
  ]),
);
