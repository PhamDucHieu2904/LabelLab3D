import type { FabricPreset, FabricPresetId, GarmentColorSwatch } from './types';

export const FABRIC_PRESETS: readonly FabricPreset[] = Object.freeze([
  {
    id: 'cotton-200',
    name: 'Combed Cotton 200 GSM',
    nameVi: 'Cotton Chải Kỹ 200 GSM',
    description: 'Classic soft single-jersey cotton with balanced drape and fine knit texture.',
    descriptionVi: 'Vải thun cotton single-jersey mềm mại, rũ tự nhiên, mắt dệt mịn chuẩn áo thun cao cấp.',
    gsm: 200,
    weave: 'jersey',
    roughness: 0.89,
    sheen: 0.58,
    sheenRoughness: 0.72,
    drapeStiffness: 0.52,
    normalStrength: 0.36,
    weaveRepeatPerMetre: 26,
  },
  {
    id: 'heavy-cotton-280',
    name: 'Heavyweight Cotton 280 GSM',
    nameVi: 'Cotton Dày Streetwear 280 GSM',
    description: 'Thick structured streetwear jersey with broader, sculptural folds and matte finish.',
    descriptionVi: 'Vải cotton dày đứng form streetwear, gợn nếp to và mềm mượt, bề mặt lì sang trọng.',
    gsm: 280,
    weave: 'heavy-interlock',
    roughness: 0.92,
    sheen: 0.66,
    sheenRoughness: 0.76,
    drapeStiffness: 0.82,
    normalStrength: 0.44,
    weaveRepeatPerMetre: 22,
  },
  {
    id: 'light-jersey-160',
    name: 'Lightweight Jersey 160 GSM',
    nameVi: 'Thun Mỏng Mát 160 GSM',
    description: 'Airy breathable summer cotton that produces softer, finer ripples and body drape.',
    descriptionVi: 'Vải mỏng nhẹ thoáng mát mùa hè, tạo nhiều nếp gợn nhỏ mềm mại theo chuyển động.',
    gsm: 160,
    weave: 'light-jersey',
    roughness: 0.86,
    sheen: 0.48,
    sheenRoughness: 0.68,
    drapeStiffness: 0.28,
    normalStrength: 0.28,
    weaveRepeatPerMetre: 30,
  },
  {
    id: 'pique-220',
    name: 'Cotton Piqué 220 GSM',
    nameVi: 'Thun Cá Sấu Piqué 220 GSM',
    description: 'Micro-honeycomb knit with crisp structured texture and subtle woven relief.',
    descriptionVi: 'Vải dệt mắt tổ ong nhẹ, đứng dáng, có chiều sâu vân vải rõ khi phóng cận cảnh.',
    gsm: 220,
    weave: 'pique',
    roughness: 0.91,
    sheen: 0.52,
    sheenRoughness: 0.78,
    drapeStiffness: 0.68,
    normalStrength: 0.54,
    weaveRepeatPerMetre: 20,
  },
  {
    id: 'slub-190',
    name: 'Organic Slub Cotton 190 GSM',
    nameVi: 'Cotton Slub Tự Nhiên 190 GSM',
    description: 'Subtle horizontal organic yarn grain with soft vintage hand-feel and warm sheen.',
    descriptionVi: 'Vân sợi slub ngang tự nhiên tinh tế, cảm giác mộc mạc cổ điển và mềm mịn.',
    gsm: 190,
    weave: 'slub',
    roughness: 0.9,
    sheen: 0.62,
    sheenRoughness: 0.74,
    drapeStiffness: 0.46,
    normalStrength: 0.42,
    weaveRepeatPerMetre: 18,
  },
]);

export function getFabricPreset(id?: string | null): FabricPreset {
  return FABRIC_PRESETS.find((p) => p.id === id) ?? FABRIC_PRESETS[0];
}

export const GARMENT_COLOR_SWATCHES: readonly GarmentColorSwatch[] = Object.freeze([
  { id: 'optic-white', name: 'Optic White', nameVi: 'Trắng tinh', hex: '#f4f4f2' },
  { id: 'vintage-cream', name: 'Vintage Cream', nameVi: 'Kem tự nhiên', hex: '#ebe5d8' },
  { id: 'heather-mist', name: 'Heather Mist', nameVi: 'Xám muối tiêu', hex: '#d4d6d9' },
  { id: 'washed-charcoal', name: 'Washed Charcoal', nameVi: 'Xám than wash', hex: '#383b40' },
  { id: 'jet-black', name: 'Jet Black', nameVi: 'Đen tuyền', hex: '#1d1e22' },
  { id: 'midnight-navy', name: 'Midnight Navy', nameVi: 'Xanh Navy', hex: '#233046' },
  { id: 'forest-pine', name: 'Forest Pine', nameVi: 'Xanh rêu đậm', hex: '#284035' },
  { id: 'sage-leaf', name: 'Sage Leaf', nameVi: 'Xanh xô thơm', hex: '#8b9d8b' },
  { id: 'warm-sand', name: 'Warm Sand', nameVi: 'Be cát ấm', hex: '#c8b49b' },
  { id: 'terracotta', name: 'Terracotta', nameVi: 'Đỏ đất', hex: '#a95843' },
  { id: 'cobalt-studio', name: 'Studio Blue', nameVi: 'Xanh dương', hex: '#30598c' },
  { id: 'burgundy', name: 'Burgundy', nameVi: 'Đỏ rượu vang', hex: '#632833' },
]);

export function isFabricPresetId(value: unknown): value is FabricPresetId {
  return FABRIC_PRESETS.some((p) => p.id === value);
}
