import type {
  Bounds2D,
  GarmentParams,
  GarmentTemplateDefinition,
  PatternNotch2D,
  PatternPiece2D,
  PatternPrintBox2D,
  Point2D,
  SolvedGarmentPattern,
} from '../types';
import { getFabricPreset } from '../fabric-presets';
import {
  resolveSizeAndFitMeasurements,
  sanitizeGarmentParams,
} from '../grading';
import {
  buildSleeveCapCurve,
  computeBounds2D,
  ensureCCW,
  offsetPolygonOutward,
  polylineLength,
  sampleCubicBezier,
  samplePolylineAtFraction,
  signedPolygonArea,
  solveSleeveCapGeometry,
} from '../geometry/pattern-math';

export function createDefaultCrewneckTShirtParams(): GarmentParams {
  const m = resolveSizeAndFitMeasurements('M', 'regular', 'male');
  return {
    templateId: 'crewneck-tshirt',
    gender: 'male',
    sizeCode: 'M',
    fitPreset: 'regular',
    ...m,
    wrinkleMode: 'wrinkled',
    wrinkleIntensity: 0.62,
    drapeStyle: 'natural-worn',
    fabricPresetId: 'cotton-200',
    fabricGsm: 200,
    baseColor: '#f4f4f2',
    contrastCollar: false,
    collarColor: '#1d1e22',
    showStitching: true,
    showNeckLabel: true,
    showDimensions: false,
    showPrintGuides: false,
    seamAllowanceCm: 1.0,
    hemAllowanceCm: 2.5,
    unit: 'cm',
  };
}

/**
 * Draft either the Front or Back Bodice symmetrical 2D sewing pattern contour (cm),
 * centered horizontally around X = 0 with bottom hem at Y = 0 and High Point Shoulder at Y = bodyLengthCm.
 */
function draftBodicePiece(opts: {
  side: 'front' | 'back';
  params: GarmentParams;
}): {
  sewContour: Point2D[];
  cutContour: Point2D[];
  stitchLines: Array<[Point2D, Point2D]>;
  notches: PatternNotch2D[];
  grainline: { start: Point2D; end: Point2D };
  printZone: PatternPrintBox2D;
  armholeArcCm: number;
  neckHalfArcCm: number;
  shoulderDropCm: number;
} {
  const { side, params } = opts;
  const halfChest = params.chestWidthCm * 0.5;
  const halfHem = params.hemWidthCm * 0.5;
  const halfShoulder = params.shoulderWidthCm * 0.5;
  const halfNeck = params.neckWidthCm * 0.5;
  const bodyH = params.bodyLengthCm;

  // Authentic shoulder slope from HPS down to shoulder tip (~18–22% of shoulder span, clamped 2.4–5.4 cm)
  const shoulderSpan = Math.max(4, halfShoulder - halfNeck);
  const shoulderDropCm = Math.max(2.4, Math.min(5.4, shoulderSpan * 0.21));
  const shoulderTipY = bodyH - shoulderDropCm;
  const armpitY = Math.max(bodyH * 0.42, shoulderTipY - params.armholeDepthCm);

  const neckDrop = side === 'front' ? params.frontNeckDropCm : params.backNeckDropCm;
  const neckCenterY = bodyH - neckDrop;

  // --- Draft right half (+X), then mirror cleanly to left half (-X) for exact symmetry ---
  // 1. Right side seam: (halfHem, 0) -> (halfChest, armpitY)
  // Female pattern includes authentic curved waist indentation (~1.8 cm on regular/slim) before flaring gently to hip hem!
  const taper = halfChest - halfHem;
  const femaleWaistIndent =
    params.gender === 'female'
      ? params.fitPreset === 'slim'
        ? 2.4
        : params.fitPreset === 'regular'
          ? 1.7
          : 0.7
      : 0;
  const waistX =
    (taper > 0.4 ? halfHem + taper * 0.36 : halfHem + taper * 0.5) - femaleWaistIndent;
  const rightSideSeam = sampleCubicBezier(
    [halfHem, 0],
    [waistX, armpitY * 0.38],
    [halfChest - taper * 0.08 - femaleWaistIndent * 0.45, armpitY * 0.72],
    [halfChest, armpitY],
    12,
    true,
  );

  // 2. Right Armhole / Scye curve: (halfChest, armpitY) -> (halfShoulder, shoulderTipY)
  // Front scye cuts ~1.2 cm deeper inward than back scye (matching anatomical pectoral hollow).
  const scyeInset = side === 'front' ? 1.55 : 0.65;
  const armH = shoulderTipY - armpitY;
  const scyeC1: Point2D = [
    Math.min(halfChest, halfShoulder) - scyeInset * 0.85,
    armpitY + armH * 0.04,
  ];
  const scyeC2: Point2D = [
    halfShoulder - scyeInset * 1.15,
    armpitY + armH * 0.46,
  ];
  const rightArmhole = sampleCubicBezier(
    [halfChest, armpitY],
    scyeC1,
    scyeC2,
    [halfShoulder, shoulderTipY],
    16,
    false,
  );
  const armholeArcCm = polylineLength([[halfChest, armpitY], ...rightArmhole]);

  // 3. Right Shoulder Seam: (halfShoulder, shoulderTipY) -> (halfNeck, bodyH)
  const rightHps: Point2D = [halfNeck, bodyH];

  // 4. Right Half Neckline: (halfNeck, bodyH) -> (0, neckCenterY) (horizontal tangent at center!)
  const rightNeckCurve = sampleCubicBezier(
    rightHps,
    [halfNeck * 0.94, neckCenterY + neckDrop * 0.24],
    [halfNeck * 0.44, neckCenterY],
    [0, neckCenterY],
    14,
    false,
  );
  const neckHalfArcCm = polylineLength([rightHps, ...rightNeckCurve]);

  // Mirror left half (-X) from center neck -> left HPS -> left shoulder tip -> left armpit -> left hem
  const mirrorX = (pt: Point2D): Point2D => [-pt[0], pt[1]];
  const leftNeckCurve = [...rightNeckCurve].slice(0, -1).reverse().map(mirrorX);
  const leftHps: Point2D = [-halfNeck, bodyH];
  const leftArmhole = [...rightArmhole].slice(0, -1).reverse().map(mirrorX);
  const leftArmpit: Point2D = [-halfChest, armpitY];
  const leftSideSeam = [...rightSideSeam].slice(0, -1).reverse().map(mirrorX);

  const sewContour = ensureCCW([
    [-halfHem, 0],
    ...rightSideSeam,
    ...rightArmhole,
    rightHps,
    ...rightNeckCurve,
    ...leftNeckCurve,
    leftHps,
    [-halfShoulder, shoulderTipY],
    ...leftArmhole,
    leftArmpit,
    ...leftSideSeam,
  ]);

  const cutContour = offsetPolygonOutward(sewContour, (a, b) => {
    // Bottom hem edge receives hemAllowanceCm (e.g. 2.5 cm); all sewing seams receive seamAllowanceCm.
    if (Math.abs(a[1]) < 0.05 && Math.abs(b[1]) < 0.05) {
      return params.hemAllowanceCm;
    }
    return params.seamAllowanceCm;
  });

  // Interior double-needle hem coverstitch line at Y = hemAllowanceCm
  const hemY = Math.min(params.hemAllowanceCm, armpitY * 0.25);
  const hemStitchHalfX = halfHem + (halfChest - halfHem) * (hemY / Math.max(1, armpitY));
  const stitchLines: Array<[Point2D, Point2D]> = [
    [[-hemStitchHalfX, hemY], [hemStitchHalfX, hemY]],
  ];

  // Pattern matching notches: Center Neck, Center Hem, Right & Left Armhole pitch notch
  const armRightSample = samplePolylineAtFraction([[halfChest, armpitY], ...rightArmhole], 0.38, 1);
  const notches: PatternNotch2D[] = [
    { point: [0, neckCenterY], inwardNormal: [0, -1], label: side === 'front' ? 'CF' : 'CB' },
    { point: [0, 0], inwardNormal: [0, 1] },
    {
      point: armRightSample.point,
      inwardNormal: armRightSample.inwardNormal,
      label: side === 'front' ? 'F' : 'B',
    },
    {
      point: [-armRightSample.point[0], armRightSample.point[1]],
      inwardNormal: [-armRightSample.inwardNormal[0], armRightSample.inwardNormal[1]],
    },
  ];

  const grainline = {
    start: [0, bodyH * 0.18] as Point2D,
    end: [0, bodyH * 0.68] as Point2D,
  };

  // Standard safe print area inside chest/back bounds
  const printW = Math.round(Math.min(36, Math.max(20, params.chestWidthCm * 0.62)) * 10) / 10;
  const printTop = (side === 'front' ? neckCenterY - 4.5 : neckCenterY - 6.5);
  const printH = Math.round(Math.min(44, Math.max(24, (printTop - 10) * 0.78)) * 10) / 10;
  const printMinY = Math.max(8, printTop - printH);
  const printMaxY = printMinY + printH;

  const printZone: PatternPrintBox2D = {
    zoneId: side,
    label: side === 'front' ? 'Front Chest Print' : 'Back Full Print',
    minX: -printW * 0.5,
    maxX: printW * 0.5,
    minY: printMinY,
    maxY: printMaxY,
    widthCm: printW,
    heightCm: printH,
  };

  return {
    sewContour,
    cutContour,
    stitchLines,
    notches,
    grainline,
    printZone,
    armholeArcCm,
    neckHalfArcCm,
    shoulderDropCm,
  };
}

/**
 * Draft a Left or Right Set-In T-Shirt Sleeve pattern whose cap seam arc length mathematically
 * matches `armholeCircCm * (1 + ease)`.
 */
function draftSleevePiece(opts: {
  side: 'left-sleeve' | 'right-sleeve';
  params: GarmentParams;
  armholeCircCm: number;
}): {
  sewContour: Point2D[];
  cutContour: Point2D[];
  stitchLines: Array<[Point2D, Point2D]>;
  notches: PatternNotch2D[];
  grainline: { start: Point2D; end: Point2D };
  printZone: PatternPrintBox2D;
  capArcLengthCm: number;
  easePct: number;
} {
  const { side, params, armholeCircCm } = opts;
  const sleeveLen = params.sleeveLengthCm;
  const cuffHalfW = params.sleeveOpeningCm * 0.5;

  // Drop-shoulder oversized sleeves have a shallower, wider cap; classic slim/regular have a taller cap!
  const dropRatio = Math.max(0, Math.min(1, (params.shoulderWidthCm - params.chestWidthCm * 0.88) / 14));
  const rawCapH = params.armholeDepthCm * (0.56 - dropRatio * 0.16);
  const capHeightCm = Math.max(6.5, Math.min(sleeveLen * 0.64, rawCapH));
  const underarmY = Math.max(4.5, sleeveLen - capHeightCm);

  const solvedCap = solveSleeveCapGeometry({
    targetArmholeCircCm: armholeCircCm,
    capHeightCm,
    minBicepHalfWCm: Math.max(cuffHalfW + 0.5, armholeCircCm * 0.28),
    maxBicepHalfWCm: Math.max(cuffHalfW + 10, armholeCircCm * 0.58),
    targetEaseRatio: 0.032,
  });

  const bicepHalfW = solvedCap.bicepHalfWCm;
  const frontCap = buildSleeveCapCurve(bicepHalfW, capHeightCm, underarmY, 'front', 16);
  const backCap = buildSleeveCapCurve(bicepHalfW, capHeightCm, underarmY, 'back', 16);

  // For left sleeve: +X is front cap, -X is back cap; mirror for right sleeve so patterns are true L/R pairs!
  const flip = side === 'right-sleeve' ? -1 : 1;
  const mapPt = ([x, y]: Point2D): Point2D => [x * flip, y];

  const frontOrdered = frontCap.map(mapPt); // underarm(+X*flip) -> crown(0, sleeveLen)
  const backOrdered = [...backCap].slice(0, -1).reverse().map(mapPt); // crown -> underarm(-X*flip)

  const sewContour = ensureCCW([
    [-cuffHalfW * flip, 0],
    [cuffHalfW * flip, 0],
    ...frontOrdered,
    ...backOrdered,
  ]);

  const cutContour = offsetPolygonOutward(sewContour, (a, b) => {
    if (Math.abs(a[1]) < 0.05 && Math.abs(b[1]) < 0.05) {
      return Math.min(params.hemAllowanceCm, 2.5);
    }
    return params.seamAllowanceCm;
  });

  const cuffStitchY = Math.min(params.hemAllowanceCm, underarmY * 0.45);
  const stitchHalfW = cuffHalfW + (bicepHalfW - cuffHalfW) * (cuffStitchY / Math.max(1, underarmY));
  const stitchLines: Array<[Point2D, Point2D]> = [
    [[-stitchHalfW, cuffStitchY], [stitchHalfW, cuffStitchY]],
  ];

  // Crown notch (matches shoulder seam) + front pitch notch (single) + back pitch notch (double)
  const frontNotchSample = samplePolylineAtFraction(frontCap, 0.36, 1);
  const backNotchSample = samplePolylineAtFraction(backCap, 0.36, -1);
  const notches: PatternNotch2D[] = [
    { point: [0, sleeveLen], inwardNormal: [0, -1], label: 'SH' },
    {
      point: mapPt(frontNotchSample.point),
      inwardNormal: [frontNotchSample.inwardNormal[0] * flip, frontNotchSample.inwardNormal[1]],
      label: 'F',
    },
    {
      point: mapPt(backNotchSample.point),
      inwardNormal: [backNotchSample.inwardNormal[0] * flip, backNotchSample.inwardNormal[1]],
      label: 'B',
    },
  ];

  const grainline = {
    start: [0, sleeveLen * 0.16] as Point2D,
    end: [0, sleeveLen * 0.72] as Point2D,
  };

  const printW = Math.round(Math.min(12, Math.max(7, params.sleeveOpeningCm * 0.56)) * 10) / 10;
  const printH = Math.round(Math.min(12, Math.max(6.5, underarmY * 0.65)) * 10) / 10;
  const printMinY = Math.max(2.5, (underarmY - printH) * 0.5 + 1.2);
  const printZone: PatternPrintBox2D = {
    zoneId: side,
    label: side === 'left-sleeve' ? 'Left Sleeve Print' : 'Right Sleeve Print',
    minX: -printW * 0.5,
    maxX: printW * 0.5,
    minY: printMinY,
    maxY: printMinY + printH,
    widthCm: printW,
    heightCm: printH,
  };

  return {
    sewContour,
    cutContour,
    stitchLines,
    notches,
    grainline,
    printZone,
    capArcLengthCm: solvedCap.capArcLengthCm,
    easePct: solvedCap.easePct,
  };
}

/**
 * Solve the complete 5-piece industrial Crewneck T-Shirt sewing pattern & tech-pack metrics
 * in cm from live parametric measurements.
 */
export function solveCrewneckTShirtPattern(rawParams: GarmentParams): SolvedGarmentPattern {
  const params = sanitizeGarmentParams(rawParams);
  const fabric = getFabricPreset(params.fabricPresetId);

  const front = draftBodicePiece({ side: 'front', params });
  const back = draftBodicePiece({ side: 'back', params });

  const armholeCircumferenceCm = front.armholeArcCm + back.armholeArcCm;
  const neckCircumferenceCm = (front.neckHalfArcCm + back.neckHalfArcCm) * 2;
  // Standard 1x1 rib-knit collar negative ease = 84% of finished neckline circumference
  const neckRibCutLengthCm = Math.round(neckCircumferenceCm * 0.84 * 10) / 10;
  const neckRibUnfoldedH = Math.round(params.collarRibWidthCm * 2 * 10) / 10;

  const leftSleeve = draftSleevePiece({ side: 'left-sleeve', params, armholeCircCm: armholeCircumferenceCm });
  const rightSleeve = draftSleevePiece({ side: 'right-sleeve', params, armholeCircCm: armholeCircumferenceCm });

  // Draft unfolded rectangular neck ribbing strip (folded along center horizontal crease line)
  const ribHalfW = neckRibCutLengthCm * 0.5;
  const ribSew: Point2D[] = ensureCCW([
    [-ribHalfW, 0],
    [ribHalfW, 0],
    [ribHalfW, neckRibUnfoldedH],
    [-ribHalfW, neckRibUnfoldedH],
  ]);
  const ribCut = offsetPolygonOutward(ribSew, () => params.seamAllowanceCm);
  const ribStitchLines: Array<[Point2D, Point2D]> = [
    [[-ribHalfW, neckRibUnfoldedH * 0.5], [ribHalfW, neckRibUnfoldedH * 0.5]],
  ];
  const ribNotches: PatternNotch2D[] = [
    { point: [0, 0], inwardNormal: [0, 1], label: 'CF' },
    { point: [-ribHalfW * 0.5, 0], inwardNormal: [0, 1], label: 'SH' },
    { point: [ribHalfW * 0.5, 0], inwardNormal: [0, 1], label: 'SH' },
  ];

  // --- Arrange all 5 pattern pieces cleanly onto a combined 2D CAD marker sheet (cm) ---
  // Row 1 (top): Front Bodice (left) + Back Bodice (right)
  // Row 2 (bottom): Left Sleeve (left) + Right Sleeve (middle) + Neck Ribbing Band (bottom)
  const gapCm = 7.0;
  const frontCutB = computeBounds2D(front.cutContour);
  const backCutB = computeBounds2D(back.cutContour);
  const lsCutB = computeBounds2D(leftSleeve.cutContour);
  const rsCutB = computeBounds2D(rightSleeve.cutContour);
  const ribCutB = computeBounds2D(ribCut);

  const sleeveRowH = Math.max(lsCutB.height, rsCutB.height);
  const ribRowY = -ribCutB.minY;
  const sleeveRowY = ribCutB.height + gapCm - Math.min(lsCutB.minY, rsCutB.minY);
  const bodiceRowY = ribCutB.height + gapCm + sleeveRowH + gapCm - Math.min(frontCutB.minY, backCutB.minY);

  const frontOffset: Point2D = [-frontCutB.minX, bodiceRowY];
  const backOffset: Point2D = [frontCutB.width + gapCm - backCutB.minX, bodiceRowY];

  const totalTopWidth = frontCutB.width + gapCm + backCutB.width;
  const sleevesWidth = lsCutB.width + gapCm + rsCutB.width;
  const sleeveStartX = Math.max(0, (totalTopWidth - sleevesWidth) * 0.5);

  const lsOffset: Point2D = [sleeveStartX - lsCutB.minX, sleeveRowY];
  const rsOffset: Point2D = [sleeveStartX + lsCutB.width + gapCm - rsCutB.minX, sleeveRowY];
  const ribStartX = Math.max(0, (totalTopWidth - ribCutB.width) * 0.5);
  const ribOffset: Point2D = [ribStartX - ribCutB.minX, ribRowY];

  const makePiece = (
    id: PatternPiece2D['id'],
    label: string,
    labelVi: string,
    shortCode: string,
    sewContour: readonly Point2D[],
    cutContour: readonly Point2D[],
    stitchLines: readonly (readonly [Point2D, Point2D])[],
    notches: readonly PatternNotch2D[],
    grainline: { start: Point2D; end: Point2D },
    offset: Point2D,
    printZone?: PatternPrintBox2D,
  ): PatternPiece2D => {
    const localCutB = computeBounds2D(cutContour);
    const sheetBounds: Bounds2D = {
      minX: localCutB.minX + offset[0],
      minY: localCutB.minY + offset[1],
      maxX: localCutB.maxX + offset[0],
      maxY: localCutB.maxY + offset[1],
      width: localCutB.width,
      height: localCutB.height,
    };
    const areaSqM = Math.abs(signedPolygonArea(cutContour)) / 10000;
    return {
      id,
      label,
      labelVi,
      shortCode,
      cutQuantity: 1,
      sewContour,
      cutContour,
      stitchLines,
      notches,
      grainline,
      printZone,
      sheetOffset: offset,
      sheetBounds,
      areaSqM,
    };
  };

  const pieces: PatternPiece2D[] = [
    makePiece(
      'front-bodice',
      'Front Bodice',
      'Thân trước',
      'FRONT ×1',
      front.sewContour,
      front.cutContour,
      front.stitchLines,
      front.notches,
      front.grainline,
      frontOffset,
      front.printZone,
    ),
    makePiece(
      'back-bodice',
      'Back Bodice',
      'Thân sau',
      'BACK ×1',
      back.sewContour,
      back.cutContour,
      back.stitchLines,
      back.notches,
      back.grainline,
      backOffset,
      back.printZone,
    ),
    makePiece(
      'left-sleeve',
      'Left Sleeve',
      'Tay trái',
      'L. SLEEVE ×1',
      leftSleeve.sewContour,
      leftSleeve.cutContour,
      leftSleeve.stitchLines,
      leftSleeve.notches,
      leftSleeve.grainline,
      lsOffset,
      leftSleeve.printZone,
    ),
    makePiece(
      'right-sleeve',
      'Right Sleeve',
      'Tay phải',
      'R. SLEEVE ×1',
      rightSleeve.sewContour,
      rightSleeve.cutContour,
      rightSleeve.stitchLines,
      rightSleeve.notches,
      rightSleeve.grainline,
      rsOffset,
      rightSleeve.printZone,
    ),
    makePiece(
      'neck-ribbing',
      'Neck Ribbing (Folded)',
      'Bo cổ (Gấp đôi)',
      'NECK RIB ×1',
      ribSew,
      ribCut,
      ribStitchLines,
      ribNotches,
      { start: [-ribHalfW * 0.45, neckRibUnfoldedH * 0.5], end: [ribHalfW * 0.45, neckRibUnfoldedH * 0.5] },
      ribOffset,
    ),
  ];

  // Compute combined sheet bounds across all cut pieces
  let sMinX = Infinity;
  let sMinY = Infinity;
  let sMaxX = -Infinity;
  let sMaxY = -Infinity;
  let totalAreaSqM = 0;
  for (const p of pieces) {
    sMinX = Math.min(sMinX, p.sheetBounds.minX);
    sMinY = Math.min(sMinY, p.sheetBounds.minY);
    sMaxX = Math.max(sMaxX, p.sheetBounds.maxX);
    sMaxY = Math.max(sMaxY, p.sheetBounds.maxY);
    totalAreaSqM += p.areaSqM;
  }

  const sheetBounds: Bounds2D = {
    minX: sMinX,
    minY: sMinY,
    maxX: sMaxX,
    maxY: sMaxY,
    width: sMaxX - sMinX,
    height: sMaxY - sMinY,
  };

  const printZones = pieces
    .map((p) => p.printZone)
    .filter((z): z is PatternPrintBox2D => Boolean(z));

  return {
    templateId: params.templateId,
    templateCode: params.templateId === 'studio-tshirt' ? 'TEE-02' : 'TEE-01',
    templateName: params.templateId === 'studio-tshirt' ? 'Studio Drop-Shoulder Tee' : 'Crewneck T-Shirt',
    params,
    fabric,
    pieces,
    sheetBounds,
    printZones,
    metrics: {
      armholeCircumferenceCm: Math.round(armholeCircumferenceCm * 10) / 10,
      sleeveCapArcCm: Math.round(leftSleeve.capArcLengthCm * 10) / 10,
      sleeveEasePct: Math.round(leftSleeve.easePct * 10) / 10,
      neckCircumferenceCm: Math.round(neckCircumferenceCm * 10) / 10,
      neckRibCutLengthCm,
      totalFabricAreaSqM: Math.round(totalAreaSqM * 1000) / 1000,
      estimatedWeightGrams: Math.round(totalAreaSqM * params.fabricGsm * 0.94),
    },
  };
}

export const CREWNECK_TSHIRT_TEMPLATE: GarmentTemplateDefinition = {
  id: 'crewneck-tshirt',
  code: 'TEE-01',
  category: 'tops',
  name: 'Crewneck T-Shirt',
  nameVi: 'Áo thun cổ tròn',
  shortName: 'Crewneck Tee',
  shortNameVi: 'Áo thun cổ tròn',
  description: 'Parametric crewneck T-shirt (Men & Women) with XS–3XL grading, smooth/wrinkled drape & 1:1 sewing pattern.',
  descriptionVi: 'Áo thun cổ tròn Nam/Nữ chuẩn form XS–3XL, chỉnh thông số từng phần, chọn phẳng/nếp nhăn & rập may 1:1.',
  available: true,
  createDefaultParams: createDefaultCrewneckTShirtParams,
  solvePattern: solveCrewneckTShirtPattern,
};
