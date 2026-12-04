export type GarmentCategory = 'tops' | 'bottoms' | 'outerwear';

export type GarmentGender = 'male' | 'female';

export type GarmentTemplateId = 'studio-tshirt' | 'crewneck-tshirt';

export type GarmentSizeCode = 'XS' | 'S' | 'M' | 'L' | 'XL' | '2XL' | '3XL' | 'custom';

export type StandardSizeCode = Exclude<GarmentSizeCode, 'custom'>;

export type GarmentFitPreset = 'regular' | 'oversized' | 'slim' | 'boxy';

export type WrinkleMode = 'smooth' | 'wrinkled';

export type DrapeStyle = 'natural-worn' | 'soft-gravity' | 'heavy-sculpted';

export type FabricPresetId =
  | 'cotton-200'
  | 'heavy-cotton-280'
  | 'light-jersey-160'
  | 'pique-220'
  | 'slub-190';

export type GarmentPrintZoneId = 'front' | 'back' | 'left-sleeve' | 'right-sleeve';

export type GarmentPatternPieceId =
  | 'front-bodice'
  | 'back-bodice'
  | 'left-sleeve'
  | 'right-sleeve'
  | 'neck-ribbing';

export type GarmentPartGroup =
  | 'chest'
  | 'length'
  | 'shoulder'
  | 'sleeve'
  | 'hem'
  | 'collar';

export type MeasurementUnit = 'cm' | 'mm';

export type Point2D = readonly [number, number];

export interface Bounds2D {
  readonly minX: number;
  readonly minY: number;
  readonly maxX: number;
  readonly maxY: number;
  readonly width: number;
  readonly height: number;
}

/**
 * Core physical garment measurements in centimetres (flat garment spec, industry tech-pack convention).
 * All sliders adjust these exact values; changing any single measurement regenerates both the 3D mesh
 * and the 1:1 2D sewing pattern dieline seamlessly from the same parametric model.
 */
export interface GarmentMeasurementsCm {
  /** Half-chest width measured 2.5 cm below armhole (cm). */
  chestWidthCm: number;
  /** High Point Shoulder (HPS) to bottom hem length (cm). */
  bodyLengthCm: number;
  /** Shoulder-to-shoulder straight width across top (cm). */
  shoulderWidthCm: number;
  /** Outside sleeve length from shoulder seam to sleeve cuff (cm). */
  sleeveLengthCm: number;
  /** Flat sleeve cuff opening width (cm). */
  sleeveOpeningCm: number;
  /** Half-waist / lower-hem width controlling tapered vs straight vs boxy silhouette (cm). */
  hemWidthCm: number;
  /** Inside neckline width between high-point shoulders (cm). */
  neckWidthCm: number;
  /** Front neckline vertical drop from HPS to front collar seam (cm). */
  frontNeckDropCm: number;
  /** Back neckline vertical drop from HPS to back collar seam (cm). */
  backNeckDropCm: number;
  /** Folded neck ribbing band height (cm). */
  collarRibWidthCm: number;
  /** Straight armhole vertical depth from shoulder tip to underarm seam (cm). */
  armholeDepthCm: number;
}

export interface GarmentParams extends GarmentMeasurementsCm {
  templateId: GarmentTemplateId;
  /** Anatomical gender silhouette & grading chart: Male (Nam) vs Female (Nữ with bust & waist contour). */
  gender: GarmentGender;
  sizeCode: GarmentSizeCode;
  fitPreset: GarmentFitPreset;
  /** Realism mode: smooth steamed studio look vs naturally draped worn wrinkles. */
  wrinkleMode: WrinkleMode;
  /** Wrinkle depth & prominence [0..1] when wrinkleMode === 'wrinkled'. */
  wrinkleIntensity: number;
  /** Anatomical drape signature controlling fold distribution and softness. */
  drapeStyle: DrapeStyle;
  /** Fabric material preset driving GSM, micro-knit normal map, sheen & drape stiffness. */
  fabricPresetId: FabricPresetId;
  /** Fabric weight in g/m² (GSM) — couples micro-stiffness and fold wavelength. */
  fabricGsm: number;
  /** Primary garment fabric hex color. */
  baseColor: string;
  /** Optional contrast collar ribbing color (defaults to baseColor when contrastCollar is false). */
  contrastCollar: boolean;
  collarColor: string;
  /** Show subtle double-needle coverstitching & structural seams. */
  showStitching: boolean;
  /** Show interior woven size neck label inside back collar. */
  showNeckLabel: boolean;
  /** Show 3D measurement dimension guides in cm/mm. */
  showDimensions: boolean;
  /** Show dashed print-safe placement guides on 3D garment. */
  showPrintGuides: boolean;
  /** Pattern seam allowance in cm (standard overlock = 1.0 cm). */
  seamAllowanceCm: number;
  /** Bottom & sleeve hem turn-up allowance in cm (standard coverstitch = 2.5 cm). */
  hemAllowanceCm: number;
  /** Display unit for UI sliders, 3D rulers & 2D dieline annotations. */
  unit: MeasurementUnit;
}

export interface FabricPreset {
  readonly id: FabricPresetId;
  readonly name: string;
  readonly nameVi: string;
  readonly description: string;
  readonly descriptionVi: string;
  readonly gsm: number;
  readonly weave: 'jersey' | 'heavy-interlock' | 'light-jersey' | 'pique' | 'slub';
  readonly roughness: number;
  readonly sheen: number;
  readonly sheenRoughness: number;
  /** Higher values produce broader, deeper sculptural folds; lower values produce finer ripples. */
  readonly drapeStiffness: number;
  readonly normalStrength: number;
  readonly weaveRepeatPerMetre: number;
}

export interface GarmentColorSwatch {
  readonly id: string;
  readonly name: string;
  readonly nameVi: string;
  readonly hex: string;
}

export interface PatternNotch2D {
  /** Position on the sew/cut boundary in pattern piece cm coordinates. */
  readonly point: Point2D;
  /** Unit inward normal pointing into the pattern piece. */
  readonly inwardNormal: Point2D;
  readonly label?: string;
}

export interface PatternGrainline2D {
  readonly start: Point2D;
  readonly end: Point2D;
}

export interface PatternPrintBox2D {
  readonly zoneId: GarmentPrintZoneId;
  readonly label: string;
  /** Bounds in pattern-piece local cm space (origin at bottom-center of piece). */
  readonly minX: number;
  readonly minY: number;
  readonly maxX: number;
  readonly maxY: number;
  readonly widthCm: number;
  readonly heightCm: number;
}

export interface PatternPiece2D {
  readonly id: GarmentPatternPieceId;
  readonly label: string;
  readonly labelVi: string;
  readonly shortCode: string;
  readonly cutQuantity: number;
  /** Sew / finished contour polygon in local piece cm coordinates (CCW). */
  readonly sewContour: readonly Point2D[];
  /** Cut contour including seam & hem allowance in local piece cm coordinates (CCW). */
  readonly cutContour: readonly Point2D[];
  /** Optional interior fold/hem stitch guide lines in local piece cm coordinates. */
  readonly stitchLines: readonly (readonly [Point2D, Point2D])[];
  /** Pattern notches for assembly alignment. */
  readonly notches: readonly PatternNotch2D[];
  /** Fabric grainline arrow. */
  readonly grainline: PatternGrainline2D;
  /** Optional printable graphic zone associated with this pattern piece. */
  readonly printZone?: PatternPrintBox2D;
  /** Layout offset (cm) on the combined 2D pattern marker sheet. */
  readonly sheetOffset: Point2D;
  /** Bounding box of cutContour in combined sheet cm coordinates. */
  readonly sheetBounds: Bounds2D;
  /** Finished area in square metres (m²). */
  readonly areaSqM: number;
}

export interface GarmentPatternMetrics {
  /** Total front + back armhole circumference in cm. */
  readonly armholeCircumferenceCm: number;
  /** Solved sleeve cap seam arc length in cm (armhole + ease). */
  readonly sleeveCapArcCm: number;
  /** Ease percentage of sleeve cap relative to armhole. */
  readonly sleeveEasePct: number;
  /** Total neckline circumference (front + back) in cm. */
  readonly neckCircumferenceCm: number;
  /** Neck ribbing cut length in cm (~84% of neckline for proper stretch tension). */
  readonly neckRibCutLengthCm: number;
  /** Total fabric marker area across all pieces in m². */
  readonly totalFabricAreaSqM: number;
  /** Estimated finished garment weight in grams (based on area × GSM). */
  readonly estimatedWeightGrams: number;
}

export interface SolvedGarmentPattern {
  readonly templateId: GarmentTemplateId;
  readonly templateCode: string;
  readonly templateName: string;
  readonly params: GarmentParams;
  readonly fabric: FabricPreset;
  readonly pieces: readonly PatternPiece2D[];
  readonly sheetBounds: Bounds2D;
  readonly metrics: GarmentPatternMetrics;
  readonly printZones: readonly PatternPrintBox2D[];
}

export interface GarmentZoneArtwork {
  readonly zoneId: GarmentPrintZoneId;
  readonly artworkId?: string;
  readonly artworkName?: string;
  readonly imageUrl?: string;
  /**
   * 'full-panel' (default for Panel Mockup Editor): imageUrl is already cropped 1:1 to the full
   * garment panel dieline frame (including bleed padFracX/padFracY) so graphics can span anywhere
   * from chest pocket logos to full all-over prints across the entire garment panel.
   * 'box': legacy fixed print-zone placement mode.
   */
  readonly mode?: 'full-panel' | 'box';
  /** Normalized horizontal bleed padding fraction on each side of the cropped full-panel preview. */
  readonly panelPadFracX?: number;
  /** Normalized vertical bleed padding fraction on top & bottom of the cropped full-panel preview. */
  readonly panelPadFracY?: number;
  /** Scale multiplier relative to zone box (0.15..1.8, default 0.72; unused when mode === 'full-panel'). */
  readonly scale: number;
  /** Horizontal offset normalized [-0.5..0.5] within the print zone. */
  readonly offsetX: number;
  /** Vertical offset normalized [-0.5..0.5] within the print zone (+up). */
  readonly offsetY: number;
  /** Rotation in degrees [-180..180]. */
  readonly rotationDeg: number;
  /** Opacity [0.1..1.0]. */
  readonly opacity: number;
}

export interface GarmentArtworkState {
  readonly zones: Partial<Record<GarmentPrintZoneId, GarmentZoneArtwork>>;
}

export interface GarmentTemplateMeta {
  readonly id: GarmentTemplateId;
  readonly code: string;
  readonly category: GarmentCategory;
  readonly name: string;
  readonly nameVi: string;
  readonly shortName: string;
  readonly shortNameVi: string;
  readonly description: string;
  readonly descriptionVi: string;
  /** Optional static poster path fallback in the unified Model Library grid. */
  readonly poster?: string;
  /** Optional Draco-compressed multi-state GLB model path (for Cloth Physics Studio templates). */
  readonly modelSrc?: string;
  readonly available: boolean;
}

export interface GarmentTemplateDefinition extends GarmentTemplateMeta {
  createDefaultParams(): GarmentParams;
  solvePattern(params: GarmentParams): SolvedGarmentPattern;
}
