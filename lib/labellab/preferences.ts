import { BATCH_MATERIAL_DEFAULTS } from './bottle-batch';
import { PAPER_CUP_MATERIAL_DEFAULTS, PAPER_CUP_MODEL_IDS } from './paper-cups';
import { BOX_POUCH_MATERIAL_DEFAULTS, BOX_POUCH_MODEL_IDS } from './box-pouches';
import {
  DEFAULT_ENVIRONMENT_PRESET_ID,
  DEFAULT_SPOT_LIGHT,
  normalizeEnvironmentPresetId,
  sanitizeSpotLightConfig,
  type EnvironmentPresetId,
  type StudioSpotLightConfig,
} from '../mockup/environment-presets';
export type BottomPrintMode = "date" | "artwork";
export type BottomDateFont = "dot-matrix" | "dot-bold" | "laser";

/** Device-local scene preferences. This state grants no commercial entitlement. */
export interface ScenePreferences {
  modelId: string;
  sceneMode: "website" | "studio";
  style: "pink" | "white" | "dark";
  environment: EnvironmentPresetId;
  spotLight: StudioSpotLightConfig;
  motion: "showcase" | "off";
  background: string;
  liquidColor: string;
  capColor: string;
  bodyColor: string;
  capMetalness: number;
  capRoughness: number;
  tabColor: string;
  tabMetalness: number;
  tabRoughness: number;
  cupLidVisible: boolean;
  cupLidHoleSize: number;
  sleeveVisible: boolean;
  sleeveColor: string;
  sleeveMetalness: number;
  sleeveRoughness: number;
  bodyMetalness: number;
  bodyRoughness: number;
  liquidType: string;
  /** False retains the model's authored optical material, including inclusions. */
  liquidCustomized: boolean;
  liquidClarity: number;
  liquidDensity: number;
  liquidTurbidity: number;
  liquidBrightness: number;
  liquidScattering: number;
  liquidRoughness: number;
  liquidIor: number;
  liquidSparkling: number;
  labelOffset: number;
  roughness: number;
  metalness: number;
  capTopRoughness: number;
  capTopMetalness: number;
  bottomRoughness: number;
  bottomMetalness: number;
  bottomPrintMode: BottomPrintMode;
  bottomDateText: string;
  bottomDateFont: BottomDateFont;
  bottomDateColor: string;
  bottomDateScale: number;
  bottomDateRotation: number;
  frame: "square" | "portrait" | "landscape" | "story";
  resolution: 1024 | 2048 | 4096 | 8129;
  transparent: boolean;
  grid: boolean;
  highlight: boolean;
}

export const PREFERENCES_KEY = "labellab.scene.preferences.v1";
export const DEFAULT_PREFERENCES: Readonly<ScenePreferences> = Object.freeze({
  modelId: "basil-strawberry",
  sceneMode: "website",
  style: "pink",
  environment: DEFAULT_ENVIRONMENT_PRESET_ID,
  spotLight: DEFAULT_SPOT_LIGHT,
  motion: "showcase",
  background: "#d53660",
  liquidColor: "#F14E78",
  capColor: "#c0c0c0",
  bodyColor: "#ffffff",
  capMetalness: 1,
  capRoughness: 0.388,
  tabColor: "#c0c0c0",
  tabMetalness: 1,
  tabRoughness: 0.22,
  cupLidVisible: true,
  cupLidHoleSize: 1,
  sleeveVisible: true,
  sleeveColor: "#c89f72",
  sleeveMetalness: 0,
  sleeveRoughness: 0.8,
  bodyMetalness: 0,
  bodyRoughness: 0.042,
  liquidType: "basil-seed",
  liquidCustomized: false,
  liquidClarity: 0.85,
  liquidDensity: 0.3,
  liquidTurbidity: 0.12,
  liquidBrightness: 1,
  liquidScattering: 0.15,
  liquidRoughness: 0.08,
  liquidIor: 1.333,
  liquidSparkling: 0,
  labelOffset: 0,
  roughness: 0.28,
  metalness: 0,
  capTopRoughness: 0.28,
  capTopMetalness: 0,
  bottomRoughness: 0.42,
  bottomMetalness: 0,
  bottomPrintMode: "date",
  bottomDateText: "",
  bottomDateFont: "dot-matrix",
  bottomDateColor: "#14181f",
  bottomDateScale: 1,
  bottomDateRotation: 0,
  frame: "square",
  resolution: 2048,
  transparent: false,
  grid: true,
  highlight: true,
});
export const LIQUID_TYPE_IDS = [
  "water", "sparkling-water", "fruit-juice", "citrus", "tropical", "berry",
  "basil-seed", "chia", "aloe", "nata-de-coco", "tea", "iced-tea", "coffee",
  "milk", "plant-milk", "yogurt", "smoothie", "soda", "energy", "sports",
  "syrup", "oil", "kombucha", "custom",
] as const;
export type LiquidTypeId = (typeof LIQUID_TYPE_IDS)[number];
export const LIQUID_SPARKLING_DEFAULTS: Readonly<Partial<Record<LiquidTypeId, number>>> = {
  energy: .516, "sparkling-water": .35, soda: .45, kombucha: .2,
};
export type LiquidOptics = Pick<ScenePreferences,
  "liquidClarity" | "liquidDensity" | "liquidTurbidity" | "liquidBrightness" |
  "liquidScattering" | "liquidRoughness" | "liquidIor">;
const clearOptics: LiquidOptics = {
  liquidClarity: 0.95, liquidDensity: 0.1, liquidTurbidity: 0.02,
  liquidBrightness: 1, liquidScattering: 0.05, liquidRoughness: 0.05, liquidIor: 1.333,
};
const juiceOptics: LiquidOptics = {
  ...clearOptics, liquidClarity: 0.45, liquidDensity: 0.45, liquidTurbidity: 0.4,
  liquidScattering: 0.38, liquidRoughness: 0.12, liquidIor: 1.35,
};
const creamyOptics: LiquidOptics = {
  ...juiceOptics, liquidClarity: 0.03, liquidDensity: 0.8, liquidTurbidity: 0.9,
  liquidScattering: 0.8, liquidRoughness: 0.24, liquidIor: 1.36,
};
const teaOptics: LiquidOptics = {
  ...clearOptics, liquidClarity: 0.8, liquidDensity: 0.22, liquidTurbidity: 0.08,
  liquidScattering: 0.1, liquidIor: 1.34,
};
const basilSeedOptics: LiquidOptics = {
  ...clearOptics, liquidClarity: 0.85, liquidDensity: 0.3, liquidTurbidity: 0.12,
  liquidScattering: 0.15, liquidRoughness: 0.08,
};
/** Shared by migration and the preset library so missing controls use the chosen drink's look. */
export const LIQUID_OPTICAL_DEFAULTS: Readonly<Record<LiquidTypeId, Readonly<LiquidOptics>>> = Object.freeze({
  water: clearOptics,
  "sparkling-water": { ...clearOptics, liquidBrightness: 1.08 },
  "fruit-juice": juiceOptics,
  citrus: { ...juiceOptics, liquidTurbidity: 0.55 },
  tropical: { ...juiceOptics, liquidDensity: 0.6, liquidTurbidity: 0.6 },
  berry: { ...juiceOptics, liquidDensity: 0.6 },
  "basil-seed": basilSeedOptics,
  // Chia follows the calibrated Basil seed volume; its native seed mesh is
  // the only model-level distinction.
  chia: basilSeedOptics,
  aloe: { ...juiceOptics, liquidClarity: 0.7, liquidDensity: 0.28, liquidTurbidity: 0.18, liquidScattering: 0.2, liquidRoughness: 0.1 },
  "nata-de-coco": { ...juiceOptics, liquidClarity: 0.78, liquidDensity: 0.25, liquidTurbidity: 0.14, liquidScattering: 0.18 },
  tea: teaOptics,
  "iced-tea": { ...teaOptics, liquidClarity: 0.7, liquidTurbidity: 0.15 },
  coffee: { ...juiceOptics, liquidClarity: 0.18, liquidDensity: 0.65, liquidTurbidity: 0.55, liquidScattering: 0.3 },
  milk: creamyOptics,
  "plant-milk": { ...creamyOptics, liquidDensity: 0.68, liquidTurbidity: 0.8 },
  yogurt: { ...creamyOptics, liquidDensity: 0.95, liquidRoughness: 0.32 },
  smoothie: { ...creamyOptics, liquidDensity: 1, liquidTurbidity: 0.95, liquidRoughness: 0.35 },
  soda: { ...clearOptics, liquidClarity: 0.82, liquidDensity: 0.22, liquidIor: 1.35 },
  energy: { ...clearOptics, liquidClarity: 0.88, liquidDensity: 0.2, liquidBrightness: 1.08, liquidIor: 1.35 },
  sports: { ...clearOptics, liquidClarity: 0.72, liquidTurbidity: 0.18, liquidDensity: 0.18 },
  syrup: { ...juiceOptics, liquidClarity: 0.55, liquidDensity: 0.95, liquidTurbidity: 0.25, liquidIor: 1.47, liquidRoughness: 0.06 },
  oil: { ...clearOptics, liquidClarity: 0.92, liquidDensity: 0.6, liquidIor: 1.47, liquidRoughness: 0.03 },
  kombucha: { ...teaOptics, liquidClarity: 0.68, liquidTurbidity: 0.2, liquidScattering: 0.18 },
  custom: { ...juiceOptics, liquidClarity: 0.65, liquidTurbidity: 0.2 },
});

/** Material-only snapshots retain each model's edits without copying scene/export choices. */
export const MATERIAL_PREFERENCE_KEYS = [
  "liquidColor", "capColor", "bodyColor", "capMetalness", "capRoughness", "tabColor", "tabMetalness", "tabRoughness", "cupLidVisible", "cupLidHoleSize", "sleeveVisible", "sleeveColor", "sleeveMetalness", "sleeveRoughness", "bodyMetalness", "bodyRoughness",
  "liquidType", "liquidCustomized", "liquidClarity", "liquidDensity", "liquidTurbidity",
  "liquidBrightness", "liquidScattering", "liquidRoughness", "liquidIor", "liquidSparkling",
  "labelOffset", "roughness", "metalness", "capTopRoughness", "capTopMetalness", "bottomRoughness", "bottomMetalness",
  "bottomPrintMode", "bottomDateText", "bottomDateFont", "bottomDateColor", "bottomDateScale", "bottomDateRotation",
] as const satisfies readonly (keyof ScenePreferences)[];
export type MaterialPreferences = Pick<ScenePreferences, (typeof MATERIAL_PREFERENCE_KEYS)[number]>;
export function pickMaterialPreferences(settings: ScenePreferences): MaterialPreferences {
  return Object.fromEntries(MATERIAL_PREFERENCE_KEYS.map(key => [key, settings[key]])) as MaterialPreferences;
}
export type PreferencesStorage = Pick<Storage, "getItem" | "setItem">;
const modelIds = [
  ...Object.keys(BATCH_MATERIAL_DEFAULTS),
  ...PAPER_CUP_MODEL_IDS,
  ...BOX_POUCH_MODEL_IDS,
  "basil-strawberry",
  "can-mango",
  "pet-aloe",
  "pet-500-full-label",
  "pet-1500-short-label",
  "pet-1500-juice",
  "pet-nata-watermelon",
  "pet-320-full-nata",
  "pet-1000-juice",
  "pet-350-juice",
  "pet-330-energy",
  "glass-280-latte",
  "glass-280-short-latte",
  "glass-290-chia",
  "glass-290-milk",
  "glass-300-milk",
  "glass-485-milk",
  "glass-290-pullcap-basil",
  "glass-290-pullcap-chia",
  "glass-290-pullcap-milk",
  "can-180",
  "can-250-short",
  "can-250-slim",
  "can-320",
  "can-500",
  "pouch-stick-18g",
  "tetra-prisma-330ml",
  "tetra-prisma-500ml",
  "tetra-prisma-1000ml",
];
const color = (value: unknown, fallback: string) =>
  typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
const bounded = (value: unknown, fallback: number, min: number, max: number) =>
  typeof value === "number" && Number.isFinite(value)
    ? Math.min(max, Math.max(min, value))
    : fallback;
const sanitizeBottomDateText = (value: unknown): string => {
  if (typeof value !== "string") return "";
  const normalized = value
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, "");
  return normalized.split("\n").slice(0, 4).join("\n").slice(0, 120);
};

/** Copy only known scalar fields; never coerce strings, trust prototypes, or retain extras. */
export function parsePreferences(value: unknown): ScenePreferences {
  const defaults = { ...DEFAULT_PREFERENCES };
  try {
    if (!value || typeof value !== "object" || Array.isArray(value))
      return defaults;
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) return defaults;
    const own = (key: keyof ScenePreferences): unknown => {
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      return descriptor && "value" in descriptor ? descriptor.value : undefined;
    };
    const modelId = own("modelId"),
      sceneMode = own("sceneMode"),
      style = own("style"),
      motion = own("motion");
    const frame = own("frame"),
      resolution = own("resolution");
    const grid = own("grid"),
      highlight = own("highlight");
    const selectedModelId = typeof modelId === "string" && modelIds.includes(modelId) ? modelId : defaults.modelId;
    const batch =
      BATCH_MATERIAL_DEFAULTS[selectedModelId] ??
      PAPER_CUP_MATERIAL_DEFAULTS[selectedModelId] ??
      BOX_POUCH_MATERIAL_DEFAULTS[selectedModelId];
    const pet = selectedModelId.startsWith("pet-");
    const can = selectedModelId.startsWith("can-");
    const pouchStick = selectedModelId === "pouch-stick-18g";
    const tetraCarton = selectedModelId.startsWith("tetra-prisma-");
    const coffeeGlass = selectedModelId === "glass-280-latte" || selectedModelId === "glass-280-short-latte";
    const shortCoffeeGlass = selectedModelId === "glass-280-short-latte";
    const glass290Chia = selectedModelId === "glass-290-chia" || selectedModelId === "glass-290-pullcap-chia";
    const glass290Milk = selectedModelId === "glass-290-milk" || selectedModelId === "glass-290-pullcap-milk" || selectedModelId === "glass-300-milk" || selectedModelId === "glass-485-milk";
    const pullcapBasil = selectedModelId === "glass-290-pullcap-basil";
    const pullcap = selectedModelId.startsWith("glass-290-pullcap-");
    const screwcap290 = selectedModelId === "basil-strawberry" || glass290Chia || glass290Milk;
    const glass290 = screwcap290 && !pullcap;
    const juicePet = selectedModelId === "pet-350-juice" || selectedModelId === "pet-1000-juice";
    const newNata = selectedModelId === "pet-320-full-nata";
    const fullAloe = selectedModelId === "pet-500-full-label" || selectedModelId === "pet-1500-short-label" || selectedModelId === "pet-1500-juice";
    const nativeCapMetalness = batch?.capMetalness ?? (pet || tetraCarton ? 0 : 1);
    const nativeCapRoughness = batch?.capRoughness ?? (pullcap ? .5527864098548889 : coffeeGlass || tetraCarton ? .28 : pet ? 0.29 : can ? 0.22 : defaults.capRoughness);
    const nativeBodyMetalness = can ? 1 : 0;
    const nativeBodyRoughness = batch?.bodyRoughness ?? (pet ? 0.075 : can ? 0.22 : defaults.bodyRoughness);
    const nativeLiquidType = batch?.liquidType ?? (selectedModelId === "pet-aloe" || fullAloe ? "aloe"
      : selectedModelId === "pet-nata-watermelon" || newNata ? "nata-de-coco"
      : selectedModelId === "pet-330-energy" ? "energy"
      : glass290Chia ? "chia"
      : glass290Milk ? "milk"
      : coffeeGlass ? "coffee"
      : can || juicePet ? "fruit-juice" : defaults.liquidType);
    const selectedLiquidType = typeof own("liquidType") === "string" && LIQUID_TYPE_IDS.includes(own("liquidType") as LiquidTypeId)
      ? own("liquidType") as LiquidTypeId : nativeLiquidType as LiquidTypeId;
    const liquidDefaults = LIQUID_OPTICAL_DEFAULTS[selectedLiquidType];
    return {
      modelId: selectedModelId,
      sceneMode:
        sceneMode === "website" || sceneMode === "studio"
          ? sceneMode
          : defaults.sceneMode,
      style: style === "pink" || style === "white" || style === "dark" ? style : defaults.style,
      environment: normalizeEnvironmentPresetId(own("environment")),
      spotLight: sanitizeSpotLightConfig(own("spotLight")),
      motion:
        motion === "showcase" || motion === "off" ? motion : defaults.motion,
      background: color(own("background"), defaults.background),
      liquidColor: color(own("liquidColor"), batch?.liquidColor ?? (glass290Chia || pullcapBasil ? "#f14e78" : glass290Milk ? "#fff5e4" : coffeeGlass ? "#B88C69" : selectedModelId === "pet-330-energy" ? "#FFD600" : juicePet ? "#E8B64F" : newNata ? "#ff4430" : fullAloe ? "#ffb52e" : defaults.liquidColor)),
      capColor: color(own("capColor"), batch?.capColor ?? (shortCoffeeGlass ? "#000000" : tetraCarton ? "#f7f8f8" : screwcap290 || coffeeGlass || pullcap ? "#c0c0c0" : juicePet || newNata || fullAloe || selectedModelId === "pet-330-energy" ? "#ffffff" : defaults.capColor)),
      bodyColor: color(own("bodyColor"), batch?.bodyColor ?? (tetraCarton ? "#fbfbfa" : pouchStick ? "#f6f5f2" : defaults.bodyColor)),
      capMetalness: bounded(own("capMetalness"), glass290 ? 1 : nativeCapMetalness, 0, 1),
      capRoughness: bounded(own("capRoughness"), glass290 ? .388 : nativeCapRoughness, 0, 1),
      tabColor: color(own("tabColor"), defaults.tabColor),
      tabMetalness: bounded(own("tabMetalness"), defaults.tabMetalness, 0, 1),
      tabRoughness: bounded(own("tabRoughness"), defaults.tabRoughness, 0, 1),
      cupLidVisible: typeof own("cupLidVisible") === "boolean" ? (own("cupLidVisible") as boolean) : (batch?.cupLidVisible ?? defaults.cupLidVisible),
      cupLidHoleSize: bounded(own("cupLidHoleSize"), batch?.cupLidHoleSize ?? defaults.cupLidHoleSize, 0.15, 1.4),
      sleeveVisible: typeof own("sleeveVisible") === "boolean" ? (own("sleeveVisible") as boolean) : (batch?.sleeveVisible ?? defaults.sleeveVisible),
      sleeveColor: color(own("sleeveColor"), batch?.sleeveColor ?? defaults.sleeveColor),
      sleeveMetalness: bounded(own("sleeveMetalness"), batch?.sleeveMetalness ?? defaults.sleeveMetalness, 0, 1),
      sleeveRoughness: bounded(own("sleeveRoughness"), batch?.sleeveRoughness ?? defaults.sleeveRoughness, 0, 1),
      bodyMetalness: bounded(own("bodyMetalness"), nativeBodyMetalness, 0, 1),
      bodyRoughness: bounded(own("bodyRoughness"), glass290 ? .042 : nativeBodyRoughness, 0, 1),
      liquidType: selectedLiquidType,
      liquidCustomized: typeof own("liquidCustomized") === "boolean" ? own("liquidCustomized") as boolean : batch?.liquidCustomized ?? (juicePet || selectedModelId === "pet-330-energy" || coffeeGlass),
      liquidSparkling: bounded(own("liquidSparkling"), selectedModelId === "pet-330-energy" ? LIQUID_SPARKLING_DEFAULTS[selectedLiquidType] ?? 0 : 0, 0, 1),
      liquidClarity: bounded(own("liquidClarity"), liquidDefaults.liquidClarity, 0, 1),
      liquidDensity: bounded(own("liquidDensity"), liquidDefaults.liquidDensity, 0, 1),
      liquidTurbidity: bounded(own("liquidTurbidity"), liquidDefaults.liquidTurbidity, 0, 1),
      liquidBrightness: bounded(own("liquidBrightness"), liquidDefaults.liquidBrightness, 0, 2),
      liquidScattering: bounded(own("liquidScattering"), liquidDefaults.liquidScattering, 0, 1),
      liquidRoughness: bounded(own("liquidRoughness"), liquidDefaults.liquidRoughness, 0, 1),
      liquidIor: bounded(own("liquidIor"), liquidDefaults.liquidIor, 1, 1.6),
      labelOffset: bounded(own("labelOffset"), defaults.labelOffset, -100, 100),
      roughness: bounded(own("roughness"), batch?.roughness ?? (tetraCarton ? 0.42 : pouchStick ? 0.26 : can || fullAloe ? 0.15 : defaults.roughness), 0, 1),
      metalness: bounded(own("metalness"), batch?.metalness ?? (pouchStick ? 0.08 : can || tetraCarton ? 0 : defaults.metalness), 0, 1),
      capTopRoughness: bounded(own("capTopRoughness"), defaults.capTopRoughness, 0, 1),
      capTopMetalness: bounded(own("capTopMetalness"), defaults.capTopMetalness, 0, 1),
      bottomRoughness: bounded(own("bottomRoughness"), defaults.bottomRoughness, 0, 1),
      bottomMetalness: bounded(own("bottomMetalness"), defaults.bottomMetalness, 0, 1),
      bottomPrintMode:
        own("bottomPrintMode") === "artwork" || own("bottomPrintMode") === "date"
          ? (own("bottomPrintMode") as BottomPrintMode)
          : defaults.bottomPrintMode,
      bottomDateText: sanitizeBottomDateText(own("bottomDateText")),
      bottomDateFont:
        own("bottomDateFont") === "dot-matrix" ||
        own("bottomDateFont") === "dot-bold" ||
        own("bottomDateFont") === "laser"
          ? (own("bottomDateFont") as BottomDateFont)
          : defaults.bottomDateFont,
      bottomDateColor: color(own("bottomDateColor"), defaults.bottomDateColor),
      bottomDateScale: bounded(own("bottomDateScale"), defaults.bottomDateScale, 0.5, 1.5),
      bottomDateRotation: bounded(own("bottomDateRotation"), defaults.bottomDateRotation, 0, 360),
      frame:
        frame === "square" || frame === "portrait" || frame === "landscape" || frame === "story"
          ? frame
          : defaults.frame,
      resolution:
        resolution === 1024 || resolution === 2048 || resolution === 4096 || resolution === 8129
          ? resolution
          : defaults.resolution,
      transparent: typeof own("transparent") === "boolean" ? own("transparent") as boolean : defaults.transparent,
      grid: typeof grid === "boolean" ? grid : defaults.grid,
      highlight:
        typeof highlight === "boolean" ? highlight : defaults.highlight,
    };
  } catch {
    return defaults;
  }
}

function browserStorage(): PreferencesStorage | undefined {
  try {
    return typeof window === "undefined" ? undefined : window.localStorage;
  } catch {
    return undefined;
  }
}

export function loadPreferences(
  storage?: PreferencesStorage,
): ScenePreferences {
  try {
    const raw = (storage ?? browserStorage())?.getItem(PREFERENCES_KEY);
    if (!raw) return { ...DEFAULT_PREFERENCES };
    const saved: unknown = JSON.parse(raw);
    if (!saved || typeof saved !== "object" || Array.isArray(saved))
      return { ...DEFAULT_PREFERENCES };
    const envelope = saved as Record<string, unknown>;
    return envelope.version === 1
      ? parsePreferences(envelope.preferences)
      : { ...DEFAULT_PREFERENCES };
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}

/** Returns false if unavailable or blocked; storage failure must not interrupt editing. */
export function savePreferences(
  value: unknown,
  storage?: PreferencesStorage,
): boolean {
  try {
    const target = storage ?? browserStorage();
    if (!target) return false;
    target.setItem(
      PREFERENCES_KEY,
      JSON.stringify({ version: 1, preferences: parsePreferences(value) }),
    );
    return true;
  } catch {
    return false;
  }
}
