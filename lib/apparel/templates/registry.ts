import type {
  GarmentCategory,
  GarmentParams,
  GarmentTemplateDefinition,
  GarmentTemplateId,
  SolvedGarmentPattern,
} from '../types';
import { CREWNECK_TSHIRT_TEMPLATE } from './crewneck-tshirt';
import { STUDIO_TSHIRT_TEMPLATE } from './studio-tshirt';

export interface UpcomingGarmentRoadmapItem {
  readonly id: string;
  readonly code: string;
  readonly category: GarmentCategory;
  readonly name: string;
  readonly nameVi: string;
  readonly description: string;
  readonly descriptionVi: string;
}

export const APPAREL_TEMPLATES: readonly GarmentTemplateDefinition[] = Object.freeze([
  STUDIO_TSHIRT_TEMPLATE,
  CREWNECK_TSHIRT_TEMPLATE,
]);

/** Future garment silhouettes planned on the same parametric apparel engine. */
export const APPAREL_ROADMAP_ITEMS: readonly UpcomingGarmentRoadmapItem[] = Object.freeze([
  {
    id: 'polo-shirt',
    code: 'POLO-01',
    category: 'tops',
    name: 'Classic Polo Shirt',
    nameVi: 'Áo Polo cổ bẻ',
    description: '2-button placket, ribbed collar & cuffs, piqué knit weave.',
    descriptionVi: 'Trụ 2 cúc, bo cổ & tay áo cá sấu Piqué chuẩn form.',
  },
  {
    id: 'pullover-hoodie',
    code: 'HDY-01',
    category: 'outerwear',
    name: 'Heavyweight Hoodie',
    nameVi: 'Áo Hoodie nỉ bông',
    description: 'Double-lined hood, kangaroo pocket, thick 380–460 GSM fleece.',
    descriptionVi: 'Mũ 2 lớp, túi kangaroo, vải nỉ dày 380–460 GSM.',
  },
  {
    id: 'straight-trousers',
    code: 'PNT-01',
    category: 'bottoms',
    name: 'Relaxed Trousers / Joggers',
    nameVi: 'Quần dài / Quần Jogger',
    description: 'Parametric waist, rise, thigh, inseam & leg opening grading.',
    descriptionVi: 'Tùy chỉnh vòng eo, đáy quần, đùi, dài ống và độ rộng gấu.',
  },
  {
    id: 'athletic-shorts',
    code: 'SHT-01',
    category: 'bottoms',
    name: 'Tailored / Sweat Shorts',
    nameVi: 'Quần Short thể thao',
    description: 'Elastic waistband, drawcord, parametric outseam & hem width.',
    descriptionVi: 'Cạp chun dây rút, chỉnh dài ống và độ rộng gấu tự do.',
  },
]);

export function getApparelTemplate(id?: string | null): GarmentTemplateDefinition {
  return APPAREL_TEMPLATES.find((t) => t.id === id) ?? STUDIO_TSHIRT_TEMPLATE;
}

export function createDefaultGarmentParams(
  templateId: GarmentTemplateId = 'studio-tshirt',
): GarmentParams {
  return getApparelTemplate(templateId).createDefaultParams();
}

export function solveGarmentTemplate(params: GarmentParams): SolvedGarmentPattern {
  return getApparelTemplate(params.templateId).solvePattern(params);
}
