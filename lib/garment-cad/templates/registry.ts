import type {
  GarmentBlueprint,
  GarmentCADParams,
  GarmentTemplateDefinition,
  GarmentTemplateId,
} from '../core/types';
import { CREWNECK_TSHIRT_TEMPLATE } from './crewneck-tshirt';
import { RAGLAN_SPORTS_JERSEY_TEMPLATE } from './raglan-sports-jersey';

export const GARMENT_CAD_TEMPLATES: readonly GarmentTemplateDefinition[] = Object.freeze([
  CREWNECK_TSHIRT_TEMPLATE,
  RAGLAN_SPORTS_JERSEY_TEMPLATE,
]);

export function getGarmentCADTemplate(id?: string | null): GarmentTemplateDefinition {
  return GARMENT_CAD_TEMPLATES.find((t) => t.id === id) ?? CREWNECK_TSHIRT_TEMPLATE;
}

export function createDefaultGarmentCADParams(
  templateId: GarmentTemplateId = 'crewneck-tshirt',
): GarmentCADParams {
  return getGarmentCADTemplate(templateId).createDefaultParams();
}

export function buildGarmentBlueprint(params: GarmentCADParams): GarmentBlueprint {
  return getGarmentCADTemplate(params.templateId).buildBlueprint(params);
}
