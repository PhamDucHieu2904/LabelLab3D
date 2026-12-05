/**
 * Core data contracts for Garment-CAD 2.0 — Universal 2D Pattern-to-3D Sewn Cloth Engine.
 *
 * Architectural invariants:
 *  1. Single Source of Truth: every 3D garment mesh, UV atlas, and 2D cutting/sublimation sheet
 *     is compiled directly from parametric 2D `PatternPieceSpec` pieces + `SeamConnectionSpec` seams.
 *  2. Units: all 2D pattern geometry and measurements are strictly in centimetres (cm),
 *     converted to Three.js metres via `CM_TO_M = 0.01` during 3D simulation & meshing.
 *  3. Manifold Orientation: every `PatternPieceSpec` defines its boundary edges in strict
 *     Counter-Clockwise (CCW) order as viewed from the OUTSIDE of the fabric.
 *     Therefore every manifold seam connecting two outward-facing pieces runs in opposite
 *     traversal directions (`reversed: true` by default).
 *  4. Template-Agnostic Core: zero garment-specific hardcoding inside the mesher, solver,
 *     solidifier, or UV packer. New garments (Crewneck, Raglan, Polo, Hoodie, Shorts)
 *     are pure 2D pattern definitions (~200-350 lines each).
 */

export const CM_TO_M = 0.01;

export type Point2D = readonly [number, number];
export type Vec3Tuple = readonly [number, number, number];

export interface Bounds2D {
  readonly minX: number;
  readonly minY: number;
  readonly maxX: number;
  readonly maxY: number;
  readonly width: number;
  readonly height: number;
}

export type GarmentCategory = 'tops' | 'bottoms' | 'outerwear';
export type GarmentGender = 'male' | 'female';
export type StandardSizeCode = 'XS' | 'S' | 'M' | 'L' | 'XL' | '2XL' | '3XL';
export type GarmentSizeCode = StandardSizeCode | 'custom';
export type GarmentFitPreset = 'slim' | 'regular' | 'oversized' | 'boxy';
export type GarmentSurfaceMode = 'wrinkled' | 'smooth';
export type MeasurementUnit = 'cm' | 'mm';

export type GarmentTemplateId = 'crewneck-tshirt' | 'raglan-sports-jersey';

export type GarmentFabricId =
  | 'cotton-200'
  | 'heavy-cotton-280'
  | 'light-jersey-160'
  | 'sports-poly-150'
  | 'pique-220';

export interface GarmentFabricSpec {
  readonly id: GarmentFabricId;
  readonly name: string;
  readonly nameVi: string;
  readonly gsm: number;
  readonly thicknessMm: number;
  /** XPBD stretch compliance along warp (vertical grain) in m/(N*s^2)-scaled solver units. */
  readonly warpStretchCompliance: number;
  /** XPBD stretch compliance along weft (horizontal cross-grain, knit stretches wider). */
  readonly weftStretchCompliance: number;
  /** XPBD bending compliance: higher = softer/finer drape folds, lower = stiffer/structured form. */
  readonly bendCompliance: number;
  readonly roughness: number;
  readonly sheen: number;
  readonly sheenRoughness: number;
  readonly weave: 'jersey' | 'heavy-interlock' | 'light-jersey' | 'sports-mesh' | 'pique';
  readonly normalStrength: number;
  readonly weaveRepeatPerMetre: number;
}

/**
 * Industry tech-pack garment measurements (flat cm).
 * Shared core measurements usable across all tops templates (Crewneck, Raglan, Polo, Hoodie...).
 */
export interface GarmentMeasurementsCm {
  /** Half-chest flat width measured 2.5 cm below armhole. */
  chestWidthCm: number;
  /** High Point Shoulder (HPS) to bottom hem vertical length. */
  bodyLengthCm: number;
  /** Straight shoulder-to-shoulder width across top (used for Set-in; informs raglan slope). */
  shoulderWidthCm: number;
  /** Outside sleeve length from shoulder seam (Set-in) or shoulder apex (Raglan) to cuff. */
  sleeveLengthCm: number;
  /** Flat half-width of sleeve cuff opening. */
  sleeveOpeningCm: number;
  /** Half-width at bottom hem (controls tapered vs straight vs boxy silhouette). */
  hemWidthCm: number;
  /** Inside neckline width between High Point Shoulders. */
  neckWidthCm: number;
  /** Front neckline vertical drop from HPS to center front seam. */
  frontNeckDropCm: number;
  /** Back neckline vertical drop from HPS to center back seam. */
  backNeckDropCm: number;
  /** Finished visible folded neck ribbing height. */
  collarRibWidthCm: number;
  /** Straight armhole vertical depth from shoulder line to underarm seam. */
  armholeDepthCm: number;
}

export interface GarmentCADParams extends GarmentMeasurementsCm {
  templateId: GarmentTemplateId;
  gender: GarmentGender;
  sizeCode: GarmentSizeCode;
  fitPreset: GarmentFitPreset;
  surfaceMode: GarmentSurfaceMode;
  fabricId: GarmentFabricId;
  fabricGsm: number;
  /** Base garment color (hex). */
  baseColor: string;
  /** Optional contrast sleeve color (very popular on Raglan sports jerseys!). */
  contrastSleeves: boolean;
  sleeveColor: string;
  /** Optional contrast collar ribbing color. */
  contrastCollar: boolean;
  collarColor: string;
  /** Standard overlock seam allowance in cm (typically 1.0 cm). */
  seamAllowanceCm: number;
  /** Bottom & cuff hem turn-up allowance in cm (typically 2.2 - 2.5 cm). */
  hemAllowanceCm: number;
  /** Mesh discretization spacing in cm (default 1.65 cm; lower = denser cloth). */
  meshSpacingCm: number;
  unit: MeasurementUnit;
}

/** 2D parametric curve primitive in piece-local cm coordinates. */
export type CurveSegment2D =
  | {
      readonly kind: 'line';
      readonly p0: Point2D;
      readonly p1: Point2D;
    }
  | {
      readonly kind: 'cubic';
      readonly p0: Point2D;
      readonly p1: Point2D;
      readonly p2: Point2D;
      readonly p3: Point2D;
    };

export type PatternEdgeKind =
  | 'seam'
  | 'open-hem'
  | 'open-cuff'
  | 'open-neck'
  | 'open-raw';

/** Named boundary edge on a 2D pattern piece (strictly ordered CCW around the piece). */
export interface PatternEdge2D {
  readonly id: string;
  readonly kind: PatternEdgeKind;
  readonly segments: readonly CurveSegment2D[];
  readonly seamAllowanceCm: number;
  /** Optional interior folded hem turn-up depth (cm) for `open-hem` / `open-cuff` edges. */
  readonly hemTurnUpCm?: number;
  /** Optional minimum vertex subdivisions along this edge (e.g. narrow collar strips). */
  readonly minSubdivisions?: number;
}

export type PieceMaterialRole = 'body' | 'sleeve' | 'collar-rib' | 'trim' | 'pocket';

/**
 * 3D initial placement guide wrapping a flat 2D pattern piece around the Ghost-Mannequin
 * BEFORE XPBD seam pulling begins (mirrors CLO3D / Marvelous Designer Arrangement Points).
 */
export type PieceArrangement3D =
  | {
      /** Curved gently convexly around the front (+Z) or back (-Z) of the torso. */
      readonly mode: 'torso-front' | 'torso-back';
      /** World Y height (cm) of local y = 0 (hem). */
      readonly hemYCm: number;
      /** Radial wrap curvature radius (cm); smaller = more pre-wrapped around side seams. */
      readonly wrapRadiusCm: number;
      /** Radial clearance offset outside torso SDF (cm). */
      readonly radialOffsetCm: number;
      /** Optional local-Y height (cm) above which shoulder arch tilts inward toward Z=0. */
      readonly shoulderArchStartYCm: number;
      /** Local-Y height (cm) of the top shoulder/HPS seam. */
      readonly topYCm: number;
      /** Forward/backward Z shift of the shoulder crest (cm). */
      readonly shoulderZCm: number;
    }
  | {
      /** Wrapped into an open cylinder around the wearer's left (+X) or right (-X) arm. */
      readonly mode: 'arm-left' | 'arm-right';
      /** 3D shoulder joint anchor (cm) where the sleeve cap crown meets the shoulder. */
      readonly shoulderAnchorCm: Vec3Tuple;
      /** Unit arm direction vector pointing from shoulder down toward elbow/cuff. */
      readonly armAxis: Vec3Tuple;
      /** Local Y (cm) of the underarm level on the 2D sleeve piece. */
      readonly underarmYCm: number;
      /** Total local Y height (cm) of the 2D sleeve piece (top crown / raglan neck). */
      readonly topYCm: number;
      /** Base cylinder radius (cm) at bicep/cuff for wrapping the open sleeve around the arm. */
      readonly wrapRadiusCm: number;
      /** Optional Raglan upper-shoulder dome curving inward toward neck at the top of the sleeve. */
      readonly raglanNeckAnchorCm?: Vec3Tuple;
    }
  | {
      /** Wrapped into an open ring cylinder around the neck opening. */
      readonly mode: 'neck-ring';
      /** Center of the neckline ring in 3D cm space (x, y, z). */
      readonly centerCm: Vec3Tuple;
      /** Elliptical semi-width X (cm) and semi-depth Z (cm) around neck. */
      readonly radiusXCm: number;
      readonly radiusZCm: number;
      /** Front neckline drop tilt (cm) so the front of the collar sits naturally lower than back. */
      readonly frontDropCm: number;
      /** Back neckline drop tilt (cm). */
      readonly backDropCm: number;
    };

export interface PatternNotch2D {
  readonly point: Point2D;
  readonly inwardNormal: Point2D;
  readonly label?: string;
}

export interface PatternGrainline2D {
  readonly start: Point2D;
  readonly end: Point2D;
}

/** A single flat 2D pattern piece (cut plane) in cm space. */
export interface PatternPieceSpec {
  readonly id: string;
  readonly label: string;
  readonly labelVi: string;
  readonly shortCode: string;
  readonly role: PieceMaterialRole;
  readonly printable: boolean;
  /** Structured quad strip meshing for ultra-thin strips (e.g. neck ribbing) vs CDT for shaped panels. */
  readonly meshStrategy?: 'cdt' | 'strip';
  /** If `meshStrategy === 'strip'`, number of vertical rows across the strip height (default 2). */
  readonly stripRows?: number;
  /** Ordered CCW boundary edges forming one closed loop. */
  readonly edges: readonly PatternEdge2D[];
  readonly grainline: PatternGrainline2D;
  readonly notches: readonly PatternNotch2D[];
  readonly fabricLayer: 0 | 1;
  /** Optional relative stretch stiffness override (e.g. collar rib = 0.65 so 84% negative ease stretches smoothly). */
  readonly stretchComplianceMultiplier?: number;
  readonly arrangement3D: PieceArrangement3D;
}

/** Seam connecting two named pattern edges (can be different pieces or self-seam on one piece). */
export interface SeamConnectionSpec {
  readonly id: string;
  readonly pieceA: string;
  readonly edgeA: string;
  readonly pieceB: string;
  readonly edgeB: string;
  /**
   * True when traversing edgeA forward pairs with traversing edgeB backward.
   * For any two outward-facing CCW panels on an orientable garment, this is ALWAYS `true`.
   */
  readonly reversed: boolean;
  readonly stitchStyle: 'overlock' | 'coverstitch' | 'flatlock' | 'rib-join';
  /** Strength multiplier for seam pull [0.5..2.0]. */
  readonly strength?: number;
  /** Optional rest-length target scale along the seam (e.g. 0.92 for subtle neck cinch). */
  readonly seamEase?: number;
}

/** Analytical Ghost-Mannequin body proportions (cm) derived from gender, size, and fit. */
export interface BodyMannequinSpec {
  readonly gender: GarmentGender;
  /** World Y height (cm) of garment hem hover above floor (y=0). */
  readonly hemYCm: number;
  /** High Point Shoulder world Y (cm). */
  readonly shoulderTopYCm: number;
  /** Shoulder tip joint height Y (cm). */
  readonly shoulderTipYCm: number;
  /** Underarm/armpit height Y (cm). */
  readonly armpitYCm: number;
  /** Half-width of body ribcage at chest (cm, strictly smaller than garment half-chest by fit ease!). */
  readonly chestHalfWidthCm: number;
  /** Half-depth (front-to-back radius) of chest (cm). */
  readonly chestHalfDepthCm: number;
  /** Half-width at waist (cm). */
  readonly waistHalfWidthCm: number;
  /** Half-depth at waist (cm). */
  readonly waistHalfDepthCm: number;
  /** Half-width at hip/hem level (cm). */
  readonly hipHalfWidthCm: number;
  /** Half-depth at hip/hem level (cm). */
  readonly hipHalfDepthCm: number;
  /** Shoulder deltoid center X (cm, symmetric +/-X). */
  readonly shoulderJointXCm: number;
  /** Shoulder deltoid radius (cm). */
  readonly shoulderRadiusCm: number;
  /** Neck semi-width X (cm) and semi-depth Z (cm). */
  readonly neckRadiusXCm: number;
  readonly neckRadiusZCm: number;
  /** Arm axis downward angle from horizontal (degrees, typically 56–64°). */
  readonly armDropDeg: number;
  /** Arm slight forward swing angle toward +Z (degrees, typically 4–7°). */
  readonly armForwardDeg: number;
  /** Upper arm bicep radius (cm). */
  readonly armRadiusCm: number;
  /** Total arm collider length from shoulder joint (cm). */
  readonly armLengthCm: number;
  /** Female bust projection amplitude (cm; 0 for male). */
  readonly bustProjectionCm: number;
  /** Bust apex height Y (cm). */
  readonly bustYCm: number;
}

/** Complete compiled 2D blueprint of any parametric garment. */
export interface GarmentBlueprint {
  readonly templateId: GarmentTemplateId;
  readonly templateCode: string;
  readonly templateName: string;
  readonly templateNameVi: string;
  readonly params: GarmentCADParams;
  readonly fabric: GarmentFabricSpec;
  readonly pieces: readonly PatternPieceSpec[];
  readonly seams: readonly SeamConnectionSpec[];
  readonly body: BodyMannequinSpec;
}

/** Piece laid out onto the 1:1 combined 2D Marker Sheet & UV Atlas. */
export interface PackedPatternPiece {
  readonly spec: PatternPieceSpec;
  /** Dense sampled finished sew contour in piece-local cm coordinates (CCW). */
  readonly sewContour: readonly Point2D[];
  /** Outward offset cut contour including seam/hem allowances in piece-local cm coordinates (CCW). */
  readonly cutContour: readonly Point2D[];
  /** Local bounding box of `cutContour` (cm). */
  readonly localBounds: Bounds2D;
  /** Placement offset `[dx, dy]` (cm) on the combined 2D marker sheet. */
  readonly sheetOffset: Point2D;
  /** Bounding box of `cutContour` in combined sheet cm coordinates. */
  readonly sheetBounds: Bounds2D;
  /** Normalized `[uMin, uMax, vMin, vMax]` region inside the 1:1 UV Atlas (`flipY = false`, v=0 top). */
  readonly uvBounds: {
    readonly uMin: number;
    readonly uMax: number;
    readonly vMin: number;
    readonly vMax: number;
  };
  /** Finished sew area in m². */
  readonly areaSqM: number;
}

export interface PackedGarmentSheet {
  readonly blueprint: GarmentBlueprint;
  readonly pieces: readonly PackedPatternPiece[];
  readonly sheetBounds: Bounds2D;
  /** Uniform cm-to-UV scale factor (`1 / max(sheetW, sheetH)` or exact aspect-preserved scale). */
  readonly sheetWidthCm: number;
  readonly sheetHeightCm: number;
  readonly totalAreaSqM: number;
  readonly estimatedWeightGrams: number;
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
}

export interface GarmentTemplateDefinition extends GarmentTemplateMeta {
  createDefaultParams(): GarmentCADParams;
  buildBlueprint(params: GarmentCADParams): GarmentBlueprint;
}
