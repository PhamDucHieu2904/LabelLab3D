import type { ScenePreferences } from './preferences';
import type { LabModel } from './catalog';
import type { LiveMaterialOverrides } from '../viewer/material-adjustments';
import { supportsBottomPrint, supportsCapTopPrint } from '../viewer/surface-decals';

type FinishDefaults = Pick<
  ScenePreferences,
  'capColor' | 'bodyColor' | 'capMetalness' | 'capRoughness' | 'bodyMetalness' | 'bodyRoughness'
> &
  Partial<Pick<ScenePreferences, 'tabColor' | 'tabMetalness' | 'tabRoughness'>>;

/** Build only supported semantic edits; untouched finishes retain per-mesh PBR. */
export function createMaterialOverrides(settings: ScenePreferences, model: LabModel, defaults: FinishDefaults): LiveMaterialOverrides {
  const slots = model.asset.materialSlots ?? {};
  const overrides: LiveMaterialOverrides = {};
  if (slots.liquid?.length) {
    overrides.liquid = {
      color: settings.liquidColor,
      ...(model.asset.sparkling ? { sparkling: settings.liquidSparkling } : {}),
      ...(settings.liquidCustomized ? { liquidOptics: {
        clarity: settings.liquidClarity,
        density: settings.liquidDensity,
        turbidity: settings.liquidTurbidity,
        brightness: settings.liquidBrightness,
        scattering: settings.liquidScattering,
        roughness: settings.liquidRoughness,
        ior: settings.liquidIor,
      } } : {}),
    };
  }
  const hasSplitCanLid =
    model.asset.packaging === 'can' && Boolean(slots.body?.length) && Boolean(slots.tab?.length);
  const hasExplicitCapAndTab = Boolean(slots.cap?.length) && Boolean(slots.tab?.length);
  if (hasSplitCanLid || hasExplicitCapAndTab) {
    const capColor = typeof settings.capColor === 'string' ? settings.capColor : defaults.capColor;
    const defaultCapColor = defaults.capColor ?? '#c0c0c0';
    overrides.cap = {
      ...(capColor.toLowerCase() !== defaultCapColor.toLowerCase() ? { color: capColor } : {}),
      ...(settings.capMetalness !== defaults.capMetalness ? { metalness: settings.capMetalness } : {}),
      ...(settings.capRoughness !== defaults.capRoughness ? { roughness: settings.capRoughness } : {}),
    };
    const defaultTabColor = defaults.tabColor ?? '#c0c0c0';
    const defaultTabMetalness = defaults.tabMetalness ?? 1;
    const defaultTabRoughness = defaults.tabRoughness ?? 0.22;
    const tabColor = typeof settings.tabColor === 'string' ? settings.tabColor : defaultTabColor;
    const tabMetalness =
      typeof settings.tabMetalness === 'number' && Number.isFinite(settings.tabMetalness)
        ? settings.tabMetalness
        : defaultTabMetalness;
    const tabRoughness =
      typeof settings.tabRoughness === 'number' && Number.isFinite(settings.tabRoughness)
        ? settings.tabRoughness
        : defaultTabRoughness;
    overrides.tab = {
      ...(tabColor.toLowerCase() !== defaultTabColor.toLowerCase() ? { color: tabColor } : {}),
      ...(tabMetalness !== defaultTabMetalness ? { metalness: tabMetalness } : {}),
      ...(tabRoughness !== defaultTabRoughness ? { roughness: tabRoughness } : {}),
    };
  } else {
    const capSlot = slots.cap?.length ? 'cap' : slots.tab?.length ? 'tab' : undefined;
    if (capSlot) {
      const capColor = typeof settings.capColor === 'string' ? settings.capColor : defaults.capColor;
      const defaultCapColor = defaults.capColor ?? '#ffffff';
      overrides[capSlot] = {
        ...(capColor.toLowerCase() !== defaultCapColor.toLowerCase() ? { color: capColor } : {}),
        ...(settings.capMetalness !== defaults.capMetalness ? { metalness: settings.capMetalness } : {}),
        ...(settings.capRoughness !== defaults.capRoughness ? { roughness: settings.capRoughness } : {}),
        ...(model.category === 'cup'
          ? { visible: settings.cupLidVisible, lidHoleSize: settings.cupLidHoleSize }
          : {}),
      };
    }
  }
  if (slots.body?.length) {
    const bodyColor = settings.bodyColor ?? defaults.bodyColor ?? '#ffffff';
    const defaultBodyColor = defaults.bodyColor ?? '#ffffff';
    overrides.body = {
      ...(bodyColor.toLowerCase() !== defaultBodyColor.toLowerCase() ? { color: bodyColor } : {}),
      ...(settings.bodyMetalness !== defaults.bodyMetalness ? { metalness: settings.bodyMetalness } : {}),
      ...(settings.bodyRoughness !== defaults.bodyRoughness ? { roughness: settings.bodyRoughness } : {}),
    };
  }
  if (slots.sleeve?.length) {
    const sleeveColor = typeof settings.sleeveColor === 'string' ? settings.sleeveColor : '#c89f72';
    overrides.sleeve = {
      visible: settings.sleeveVisible,
      color: sleeveColor,
      metalness: settings.sleeveMetalness,
      roughness: settings.sleeveRoughness,
    };
  }
  if (slots.sleeveEdge?.length) {
    const sleeveColor = typeof settings.sleeveColor === 'string' ? settings.sleeveColor : '#c89f72';
    overrides.sleeveEdge = {
      color: sleeveColor,
      metalness: settings.sleeveMetalness,
      roughness: Math.min(1, settings.sleeveRoughness + 0.04),
    };
  }
  if (slots.label?.length) overrides.label = {
    ...((model.category === 'pouch' || model.category === 'carton') && typeof settings.bodyColor === 'string' ? { color: settings.bodyColor } : {}),
    textureOffsetX: settings.labelOffset / 100,
    roughness: settings.roughness,
    metalness: settings.metalness,
  };
  if (supportsCapTopPrint(model.asset)) {
    overrides.capTop = {
      roughness: settings.capTopRoughness ?? 0.28,
      metalness: settings.capTopMetalness ?? 0,
    };
  }
  if (supportsBottomPrint(model.asset)) {
    overrides.bottom = {
      roughness: settings.bottomRoughness ?? 0.42,
      metalness: settings.bottomMetalness ?? 0,
    };
  }
  return overrides;
}
