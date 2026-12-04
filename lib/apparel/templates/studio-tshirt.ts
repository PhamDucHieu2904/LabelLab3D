import type { GarmentParams, GarmentTemplateDefinition } from '../types';
import { resolveSizeAndFitMeasurements } from '../grading';
import { solveCrewneckTShirtPattern } from './crewneck-tshirt';

export function createDefaultStudioTShirtParams(): GarmentParams {
  const m = resolveSizeAndFitMeasurements('M', 'regular', 'male');
  return {
    templateId: 'studio-tshirt',
    gender: 'male',
    sizeCode: 'M',
    fitPreset: 'regular',
    ...m,
    wrinkleMode: 'wrinkled',
    wrinkleIntensity: 0.85,
    drapeStyle: 'natural-worn',
    fabricPresetId: 'cotton-200',
    fabricGsm: 200,
    baseColor: '#1d1e22',
    contrastCollar: false,
    collarColor: '#f4f4f2',
    showStitching: false,
    showNeckLabel: true,
    showDimensions: false,
    showPrintGuides: false,
    seamAllowanceCm: 1.0,
    hemAllowanceCm: 2.5,
    unit: 'cm',
  };
}

export const STUDIO_TSHIRT_TEMPLATE: GarmentTemplateDefinition = {
  id: 'studio-tshirt',
  code: 'TEE-02',
  category: 'tops',
  name: 'Studio Cloth T-Shirt (Drop-Shoulder)',
  nameVi: 'Áo thun vai trễ (Cloth 3D)',
  shortName: 'Studio Cloth Tee',
  shortNameVi: 'Áo thun Cloth 3D',
  description:
    'True cloth-simulated drop-shoulder T-shirt with 4 Draco morph states (Men/Women × Smooth/Wrinkled) & XS–3XL grading.',
  descriptionVi:
    'Áo thun vai trễ mô phỏng vật lý vải thật (Nam/Nữ × Phẳng/Nhăn), UV chuẩn in ấn & tùy chỉnh size XS–3XL.',
  modelSrc: '/models/apparel/studio-tshirt.glb?v=5',
  available: true,
  createDefaultParams: createDefaultStudioTShirtParams,
  solvePattern: solveCrewneckTShirtPattern,
};
