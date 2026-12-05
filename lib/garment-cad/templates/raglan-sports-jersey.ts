import type {
  CurveSegment2D,
  GarmentBlueprint,
  GarmentCADParams,
  GarmentTemplateDefinition,
  PatternEdge2D,
  PatternPieceSpec,
  Point2D,
  SeamConnectionSpec,
} from '../core/types';
import {
  clamp,
  cubicSeg,
  lineSeg,
  measureSegmentsLength,
  mirrorSegmentsCCW,
  sampleSegmentsAtFraction,
} from '../core/curve-math';
import {
  deriveBodyMannequinSpec,
  getGarmentFabricSpec,
  resolveMeasurements,
  sanitizeGarmentCADParams,
} from '../core/grading';
import { compileBodySDF } from '../physics/body-sdf';

export function createDefaultRaglanParams(): GarmentCADParams {
  const m = resolveMeasurements('M', 'regular', 'male');
  return {
    templateId: 'raglan-sports-jersey',
    gender: 'male',
    sizeCode: 'M',
    fitPreset: 'regular',
    ...m,
    surfaceMode: 'wrinkled',
    fabricId: 'sports-poly-150',
    fabricGsm: 150,
    baseColor: '#e2e8f0',
    contrastSleeves: true,
    sleeveColor: '#1d4ed8',
    contrastCollar: true,
    collarColor: '#0f172a',
    seamAllowanceCm: 1.0,
    hemAllowanceCm: 2.2,
    meshSpacingCm: 1.65,
    unit: 'cm',
  };
}

/**
 * Draft the Front or Back Raglan Bodice piece.
 * Unlike Set-In tees, there is ZERO horizontal shoulder seam: the diagonal Raglan armhole curve
 * sweeps continuously from the underarm point up into the front/back neckline!
 */
function buildRaglanBodice(opts: {
  side: 'front' | 'back';
  params: GarmentCADParams;
  body: ReturnType<typeof deriveBodyMannequinSpec>;
}): {
  piece: PatternPieceSpec;
  raglanArcCm: number;
  neckHalfArcCm: number;
  armpitY: number;
  raglanNeckX: number;
  raglanNeckY: number;
} {
  const { side, params, body } = opts;
  const isFront = side === 'front';
  const halfChest = params.chestWidthCm * 0.5;
  const halfHem = params.hemWidthCm * 0.5;
  const halfShoulder = params.shoulderWidthCm * 0.5;
  const halfNeck = params.neckWidthCm * 0.5;
  const bodyH = params.bodyLengthCm;

  const shoulderSpan = Math.max(4, halfShoulder - halfNeck);
  const shoulderDropCm = clamp(shoulderSpan * 0.21, 2.4, 5.2);
  const shoulderTipY = bodyH - shoulderDropCm;
  const armpitY = Math.max(bodyH * 0.42, shoulderTipY - params.armholeDepthCm);

  const neckDrop = isFront ? params.frontNeckDropCm : params.backNeckDropCm;
  const neckCenterY = bodyH - neckDrop;

  // On a true Raglan jersey, the front/back bodice occupies ~64% of the front/back neckline width,
  // while the top edge of the Left & Right Raglan sleeves fills the remaining ~36% across the shoulders!
  const raglanNeckX = halfNeck * (isFront ? 0.68 : 0.72);
  const raglanNeckY = bodyH - (isFront ? neckDrop * 0.28 : neckDrop * 0.14);

  const taper = halfChest - halfHem;
  const femaleWaistIndent =
    params.gender === 'female'
      ? params.fitPreset === 'slim'
        ? 2.2
        : params.fitPreset === 'regular'
          ? 1.5
          : 0.6
      : 0;
  const waistX = (taper > 0.4 ? halfHem + taper * 0.36 : halfHem + taper * 0.5) - femaleWaistIndent;

  const posXSideSegs: CurveSegment2D[] = [
    cubicSeg(
      [halfHem, 0],
      [waistX, armpitY * 0.38],
      [halfChest - taper * 0.08 - femaleWaistIndent * 0.45, armpitY * 0.72],
      [halfChest, armpitY],
    ),
  ];

  // Classic athletic curved Raglan diagonal seam: scoops inward gently near underarm, then sweeps smoothly to neckline!
  const ragH = raglanNeckY - armpitY;
  const ragSpanX = halfChest - raglanNeckX;
  const scoopBias = isFront ? 0.14 : 0.06;
  const posXRaglanSegs: CurveSegment2D[] = [
    cubicSeg(
      [halfChest, armpitY],
      [halfChest - ragSpanX * (0.28 + scoopBias), armpitY + ragH * 0.14],
      [raglanNeckX + ragSpanX * (0.34 - scoopBias * 0.4), armpitY + ragH * 0.62],
      [raglanNeckX, raglanNeckY],
    ),
  ];
  const raglanArcCm = measureSegmentsLength(posXRaglanSegs, 24);

  // Wide smooth U-curve bodice neckline: (raglanNeckX, raglanNeckY) -> (0, neckCenterY) with wide flat base (zero V-dip!)
  const posXNeckSegs: CurveSegment2D[] = [
    cubicSeg(
      [raglanNeckX, raglanNeckY],
      [raglanNeckX * 0.88, neckCenterY + (raglanNeckY - neckCenterY) * 0.22],
      [raglanNeckX * 0.52, neckCenterY],
      [0, neckCenterY],
    ),
  ];
  const neckHalfArcCm = measureSegmentsLength(posXNeckSegs, 24);

  const negXNeckSegs = mirrorSegmentsCCW(posXNeckSegs);
  const negXRaglanSegs = mirrorSegmentsCCW(posXRaglanSegs);
  const negXSideSegs = mirrorSegmentsCCW(posXSideSegs);

  const sa = params.seamAllowanceCm;
  const ha = params.hemAllowanceCm;
  const posTag = isFront ? 'l' : 'r';
  const negTag = isFront ? 'r' : 'l';

  const edges: PatternEdge2D[] = [
    {
      id: 'hem',
      kind: 'open-hem',
      segments: [lineSeg([-halfHem, 0], [halfHem, 0])],
      seamAllowanceCm: ha,
      hemTurnUpCm: ha,
    },
    {
      id: `side_${posTag}`,
      kind: 'seam',
      segments: posXSideSegs,
      seamAllowanceCm: sa,
    },
    {
      id: `raglan_${posTag}`,
      kind: 'seam',
      segments: posXRaglanSegs,
      seamAllowanceCm: sa,
    },
    ...(isFront
      ? [
          {
            id: 'neck',
            kind: 'seam' as const,
            segments: [...posXNeckSegs, ...negXNeckSegs],
            seamAllowanceCm: sa,
            minSubdivisions: 14,
          },
        ]
      : [
          {
            id: 'neck_r',
            kind: 'seam' as const,
            segments: posXNeckSegs,
            seamAllowanceCm: sa,
            minSubdivisions: 10,
          },
          {
            id: 'neck_l',
            kind: 'seam' as const,
            segments: negXNeckSegs,
            seamAllowanceCm: sa,
            minSubdivisions: 10,
          },
        ]),
    {
      id: `raglan_${negTag}`,
      kind: 'seam',
      segments: negXRaglanSegs,
      seamAllowanceCm: sa,
    },
    {
      id: `side_${negTag}`,
      kind: 'seam',
      segments: negXSideSegs,
      seamAllowanceCm: sa,
    },
  ];

  const ragNotch = sampleSegmentsAtFraction(posXRaglanSegs, 0.45, 1);

  const piece: PatternPieceSpec = {
    id: isFront ? 'front' : 'back',
    label: isFront ? 'Front Raglan Bodice' : 'Back Raglan Bodice',
    labelVi: isFront ? 'Thân trước (Raglan)' : 'Thân sau (Raglan)',
    shortCode: isFront ? 'FRONT ×1' : 'BACK ×1',
    role: 'body',
    printable: true,
    edges,
    grainline: {
      start: [0, bodyH * 0.18],
      end: [0, bodyH * 0.68],
    },
    notches: [
      { point: [0, neckCenterY], inwardNormal: [0, -1], label: isFront ? 'CF' : 'CB' },
      { point: [0, 0], inwardNormal: [0, 1] },
      { point: ragNotch.point, inwardNormal: ragNotch.inwardNormal, label: isFront ? 'RF' : 'RB' },
      {
        point: [-ragNotch.point[0], ragNotch.point[1]],
        inwardNormal: [-ragNotch.inwardNormal[0], ragNotch.inwardNormal[1]],
      },
    ],
    fabricLayer: 0,
    arrangement3D: {
      mode: isFront ? 'torso-front' : 'torso-back',
      hemYCm: body.hemYCm,
      wrapRadiusCm: Math.max(20, halfChest * 0.94),
      radialOffsetCm:
        body.chestHalfDepthCm + (isFront && body.bustProjectionCm > 0 ? body.bustProjectionCm + 2.8 : 3.2),
      shoulderArchStartYCm: armpitY,
      topYCm: raglanNeckY,
      shoulderZCm: -0.6,
    },
  };

  return { piece, raglanArcCm, neckHalfArcCm, armpitY, raglanNeckX, raglanNeckY };
}

/**
 * Build a diagonal curved Raglan sleeve edge from underarm `(xSign * bw, underarmY)` up to
 * sleeve neck-top corner `(xSign * neckTopHalfW, totalH)` (or reversed for `direction === 'down'`).
 */
function buildRaglanSleeveEdge(opts: {
  bicepHalfW: number;
  neckTopHalfW: number;
  underarmY: number;
  totalH: number;
  xSign: 1 | -1;
  isFront: boolean;
  direction: 'up' | 'down';
}): CurveSegment2D[] {
  const { bicepHalfW: bw, neckTopHalfW: nw, underarmY: uy, totalH: ty, xSign, isFront, direction } = opts;
  const spanY = Math.max(4, ty - uy);
  const p0: Point2D = [xSign * bw, uy];
  const p3: Point2D = [xSign * nw, ty];
  // Authentic athletic Raglan S-bell curve (concave scoop near underarm -> rounded deltoid saddle -> narrow neck top!)
  const scoop = isFront ? 0.18 : 0.12;
  const c1: Point2D = [xSign * (bw * (0.78 - scoop) + nw * 0.22), uy + spanY * 0.22];
  const c2: Point2D = [xSign * (nw + (bw - nw) * 0.26), uy + spanY * 0.66];

  if (direction === 'up') {
    return [cubicSeg(p0, c1, c2, p3)];
  }
  return [cubicSeg(p3, c2, c1, p0)];
}

/**
 * Solve Raglan upper-yoke height `yokeH` via bisection so the sleeve's front & back Raglan curves
 * match the bodice's front & back Raglan arc lengths within ~0.1 cm!
 */
function solveRaglanYokeHeight(opts: {
  targetRaglanArcCm: number;
  bicepHalfW: number;
  neckTopHalfW: number;
  isFront: boolean;
}): number {
  let lo = 14;
  let hi = 40;
  for (let i = 0; i < 20; i++) {
    const mid = 0.5 * (lo + hi);
    const segs = buildRaglanSleeveEdge({
      bicepHalfW: opts.bicepHalfW,
      neckTopHalfW: opts.neckTopHalfW,
      underarmY: 0,
      totalH: mid,
      xSign: 1,
      isFront: opts.isFront,
      direction: 'up',
    });
    if (measureSegmentsLength(segs, 20) < opts.targetRaglanArcCm) lo = mid;
    else hi = mid;
  }
  return Math.round(((lo + hi) * 0.5) * 100) / 100;
}

function buildRaglanSleeve(opts: {
  side: 'left' | 'right';
  params: GarmentCADParams;
  frontRaglanArcCm: number;
  backRaglanArcCm: number;
  sleeveNeckTopSpanCm: number;
  body: ReturnType<typeof deriveBodyMannequinSpec>;
  armAxis: readonly [number, number, number];
  shoulderAnchorCm: readonly [number, number, number];
  raglanNeckAnchorCm: readonly [number, number, number];
}): { piece: PatternPieceSpec; neckTopArcCm: number } {
  const {
    side,
    params,
    frontRaglanArcCm,
    backRaglanArcCm,
    sleeveNeckTopSpanCm,
    armAxis,
    shoulderAnchorCm,
    raglanNeckAnchorCm,
  } = opts;

  const isLeft = side === 'left';
  const cuffHalfW = params.sleeveOpeningCm * 0.5;
  // Athletic Raglan bicep width calibrated cleanly to cuff & arm SDF circumference (zero excess baggy fold!)
  const bicepHalfW = clamp(
    Math.max(cuffHalfW + 2.2, params.armholeDepthCm * 0.74),
    cuffHalfW + 1.6,
    cuffHalfW + 8.5,
  );
  const neckTopHalfW = Math.max(2.6, sleeveNeckTopSpanCm * 0.5);

  const avgTargetRaglan = (frontRaglanArcCm + backRaglanArcCm) * 0.5;
  const yokeH = solveRaglanYokeHeight({
    targetRaglanArcCm: avgTargetRaglan,
    bicepHalfW,
    neckTopHalfW,
    isFront: true,
  });

  // Underarm sleeve length (below armpit to cuff) scales with `sleeveLengthCm`
  const underarmY = Math.max(7.0, params.sleeveLengthCm * 0.52);
  const totalH = underarmY + yokeH;

  // Slightly concave top neckline curve bridging back raglan corner <-> front raglan corner
  const neckTopCurve = (startSign: 1 | -1): CurveSegment2D[] => [
    cubicSeg(
      [startSign * neckTopHalfW, totalH],
      [startSign * neckTopHalfW * 0.45, totalH - 0.55],
      [-startSign * neckTopHalfW * 0.45, totalH - 0.55],
      [-startSign * neckTopHalfW, totalH],
    ),
  ];

  const neckTopSegs = neckTopCurve(1); // (+neckTopHalfW, totalH) -> (-neckTopHalfW, totalH) (CCW right-to-left along top!)
  const neckTopArcCm = measureSegmentsLength(neckTopSegs, 18);

  const sa = params.seamAllowanceCm;
  const ha = Math.min(params.hemAllowanceCm, 2.4);

  // Manifold verified CCW order:
  // - Wearer's LEFT sleeve (+X world): -x is FRONT, +x is BACK!
  //   cuff -> underarm_back -> raglan_back (+X up) -> neck_top (+X -> -X = Back -> Front) -> raglan_front (-X down) -> underarm_front
  // - Wearer's RIGHT sleeve (-X world): -x is BACK, +x is FRONT!
  //   cuff -> underarm_front -> raglan_front (+X up) -> neck_top (+X -> -X = Front -> Back) -> raglan_back (-X down) -> underarm_back
  const edges: PatternEdge2D[] = isLeft
    ? [
        {
          id: 'cuff',
          kind: 'open-cuff',
          segments: [lineSeg([-cuffHalfW, 0], [cuffHalfW, 0])],
          seamAllowanceCm: ha,
          hemTurnUpCm: ha,
        },
        {
          id: 'underarm_back',
          kind: 'seam',
          segments: [lineSeg([cuffHalfW, 0], [bicepHalfW, underarmY])],
          seamAllowanceCm: sa,
        },
        {
          id: 'raglan_back',
          kind: 'seam',
          segments: buildRaglanSleeveEdge({
            bicepHalfW,
            neckTopHalfW,
            underarmY,
            totalH,
            xSign: 1,
            isFront: false,
            direction: 'up',
          }),
          seamAllowanceCm: sa,
        },
        {
          id: 'neck_top',
          kind: 'seam',
          segments: neckTopSegs,
          seamAllowanceCm: sa,
          minSubdivisions: 8,
        },
        {
          id: 'raglan_front',
          kind: 'seam',
          segments: buildRaglanSleeveEdge({
            bicepHalfW,
            neckTopHalfW,
            underarmY,
            totalH,
            xSign: -1,
            isFront: true,
            direction: 'down',
          }),
          seamAllowanceCm: sa,
        },
        {
          id: 'underarm_front',
          kind: 'seam',
          segments: [lineSeg([-bicepHalfW, underarmY], [-cuffHalfW, 0])],
          seamAllowanceCm: sa,
        },
      ]
    : [
        {
          id: 'cuff',
          kind: 'open-cuff',
          segments: [lineSeg([-cuffHalfW, 0], [cuffHalfW, 0])],
          seamAllowanceCm: ha,
          hemTurnUpCm: ha,
        },
        {
          id: 'underarm_front',
          kind: 'seam',
          segments: [lineSeg([cuffHalfW, 0], [bicepHalfW, underarmY])],
          seamAllowanceCm: sa,
        },
        {
          id: 'raglan_front',
          kind: 'seam',
          segments: buildRaglanSleeveEdge({
            bicepHalfW,
            neckTopHalfW,
            underarmY,
            totalH,
            xSign: 1,
            isFront: true,
            direction: 'up',
          }),
          seamAllowanceCm: sa,
        },
        {
          id: 'neck_top',
          kind: 'seam',
          segments: neckTopSegs,
          seamAllowanceCm: sa,
          minSubdivisions: 8,
        },
        {
          id: 'raglan_back',
          kind: 'seam',
          segments: buildRaglanSleeveEdge({
            bicepHalfW,
            neckTopHalfW,
            underarmY,
            totalH,
            xSign: -1,
            isFront: false,
            direction: 'down',
          }),
          seamAllowanceCm: sa,
        },
        {
          id: 'underarm_back',
          kind: 'seam',
          segments: [lineSeg([-bicepHalfW, underarmY], [-cuffHalfW, 0])],
          seamAllowanceCm: sa,
        },
      ];

  const wrapR = Math.max(params.sleeveOpeningCm / Math.PI + 1.3, (bicepHalfW * 2) / (2 * Math.PI) * 1.02);

  return {
    neckTopArcCm,
    piece: {
      id: isLeft ? 'left-sleeve' : 'right-sleeve',
      label: isLeft ? 'Left Raglan Sleeve' : 'Right Raglan Sleeve',
      labelVi: isLeft ? 'Tay Raglan trái' : 'Tay Raglan phải',
      shortCode: isLeft ? 'L. RAGLAN ×1' : 'R. RAGLAN ×1',
      role: 'sleeve',
      printable: true,
      edges,
      grainline: {
        start: [0, totalH * 0.14],
        end: [0, totalH * 0.78],
      },
      notches: [{ point: [0, totalH - 0.5], inwardNormal: [0, -1], label: 'TOP' }],
      fabricLayer: 0,
      arrangement3D: {
        mode: isLeft ? 'arm-left' : 'arm-right',
        shoulderAnchorCm,
        armAxis,
        underarmYCm: underarmY,
        topYCm: totalH,
        wrapRadiusCm: wrapR,
        raglanNeckAnchorCm,
      },
    },
  };
}

export function buildRaglanSportsBlueprint(rawParams: GarmentCADParams): GarmentBlueprint {
  const params = sanitizeGarmentCADParams({ ...rawParams, templateId: 'raglan-sports-jersey' });
  const fabric = getGarmentFabricSpec(params.fabricId);
  const body = deriveBodyMannequinSpec(params);
  const compiledBody = compileBodySDF(body);

  const front = buildRaglanBodice({ side: 'front', params, body });
  const back = buildRaglanBodice({ side: 'back', params, body });

  // Sleeve top edge fills the shoulder side of the oval neckline (~34% of half-neck circumference)
  const sleeveNeckTopSpanCm = clamp(params.neckWidthCm * 0.44, 6.2, 10.5);
  // Align Raglan sleeve centerline directly to the anatomical arm SDF axis center!
  const shAnchorX = body.shoulderJointXCm;
  const shAnchorY = body.shoulderTipYCm - body.shoulderRadiusCm * 1.04;
  const shAnchorZ = -0.6;

  const neckAnchorX = body.neckRadiusXCm + 1.0;
  const neckAnchorY = body.shoulderTopYCm - 1.4;

  const leftSleeve = buildRaglanSleeve({
    side: 'left',
    params,
    frontRaglanArcCm: front.raglanArcCm,
    backRaglanArcCm: back.raglanArcCm,
    sleeveNeckTopSpanCm,
    body,
    armAxis: compiledBody.armAxisL,
    shoulderAnchorCm: [shAnchorX, shAnchorY, shAnchorZ],
    raglanNeckAnchorCm: [neckAnchorX, neckAnchorY, -0.4],
  });
  const rightSleeve = buildRaglanSleeve({
    side: 'right',
    params,
    frontRaglanArcCm: front.raglanArcCm,
    backRaglanArcCm: back.raglanArcCm,
    sleeveNeckTopSpanCm,
    body,
    armAxis: compiledBody.armAxisR,
    shoulderAnchorCm: [-shAnchorX, shAnchorY, shAnchorZ],
    raglanNeckAnchorCm: [-neckAnchorX, neckAnchorY, -0.4],
  });

  // 5-segment Neck Ribbing bottom seam joining ALL 4 upper panels (Back R + Right Raglan + Front + Left Raglan + Back L)!
  const ribEase = 0.86;
  const backR = back.neckHalfArcCm * ribEase;
  const slvR = rightSleeve.neckTopArcCm * ribEase;
  const frnt = front.neckHalfArcCm * 2 * ribEase;
  const slvL = leftSleeve.neckTopArcCm * ribEase;
  const backL = back.neckHalfArcCm * ribEase;
  const totalRibLen = backR + slvR + frnt + slvL + backL;
  const x0 = -totalRibLen * 0.5;
  const x1 = x0 + backR;
  const x2 = x1 + slvR;
  const x3 = x2 + frnt;
  const x4 = x3 + slvL;
  const x5 = totalRibLen * 0.5;
  const ribH = params.collarRibWidthCm;
  const sa = params.seamAllowanceCm;

  const neckRib: PatternPieceSpec = {
    id: 'neck-rib',
    label: 'Raglan Neck Ribbing',
    labelVi: 'Bo cổ Raglan',
    shortCode: 'NECK RIB ×1',
    role: 'collar-rib',
    printable: false,
    meshStrategy: 'strip',
    stripRows: 2,
    stretchComplianceMultiplier: 2.2,
    edges: [
      { id: 'bottom_back_r', kind: 'seam', segments: [lineSeg([x0, 0], [x1, 0])], seamAllowanceCm: sa },
      { id: 'bottom_sleeve_r', kind: 'seam', segments: [lineSeg([x1, 0], [x2, 0])], seamAllowanceCm: sa, minSubdivisions: 8 },
      { id: 'bottom_front', kind: 'seam', segments: [lineSeg([x2, 0], [x3, 0])], seamAllowanceCm: sa },
      { id: 'bottom_sleeve_l', kind: 'seam', segments: [lineSeg([x3, 0], [x4, 0])], seamAllowanceCm: sa, minSubdivisions: 8 },
      { id: 'bottom_back_l', kind: 'seam', segments: [lineSeg([x4, 0], [x5, 0])], seamAllowanceCm: sa },
      { id: 'end_r', kind: 'seam', segments: [lineSeg([x5, 0], [x5, ribH])], seamAllowanceCm: sa, minSubdivisions: 2 },
      { id: 'top_rim', kind: 'open-neck', segments: [lineSeg([x5, ribH], [x0, ribH])], seamAllowanceCm: 0 },
      { id: 'end_l', kind: 'seam', segments: [lineSeg([x0, ribH], [x0, 0])], seamAllowanceCm: sa, minSubdivisions: 2 },
    ],
    grainline: {
      start: [-totalRibLen * 0.2, ribH * 0.5],
      end: [totalRibLen * 0.2, ribH * 0.5],
    },
    notches: [{ point: [0, 0], inwardNormal: [0, 1], label: 'CF' }],
    fabricLayer: 0,
    arrangement3D: {
      mode: 'neck-ring',
      centerCm: [0, body.shoulderTopYCm - 1.2, -0.5],
      radiusXCm: body.neckRadiusXCm + 1.4,
      radiusZCm: body.neckRadiusZCm + 1.4,
      frontDropCm: params.frontNeckDropCm * 0.72,
      backDropCm: params.backNeckDropCm * 0.78,
    },
  };

  // Explicit Raglan Seam Graph (14 manifold seams — ZERO engine changes needed!)
  const seams: SeamConnectionSpec[] = [
    // Torso side seams
    { id: 'side-left', pieceA: 'front', edgeA: 'side_l', pieceB: 'back', edgeB: 'side_l', reversed: true, stitchStyle: 'overlock' },
    { id: 'side-right', pieceA: 'front', edgeA: 'side_r', pieceB: 'back', edgeB: 'side_r', reversed: true, stitchStyle: 'overlock' },
    // Left Raglan diagonal seams (Front & Back bodice directly to Left Raglan sleeve!)
    { id: 'raglan-front-l', pieceA: 'front', edgeA: 'raglan_l', pieceB: 'left-sleeve', edgeB: 'raglan_front', reversed: true, stitchStyle: 'flatlock', strength: 1.3 },
    { id: 'raglan-back-l', pieceA: 'back', edgeA: 'raglan_l', pieceB: 'left-sleeve', edgeB: 'raglan_back', reversed: true, stitchStyle: 'flatlock', strength: 1.3 },
    // Right Raglan diagonal seams (Front & Back bodice directly to Right Raglan sleeve!)
    { id: 'raglan-front-r', pieceA: 'front', edgeA: 'raglan_r', pieceB: 'right-sleeve', edgeB: 'raglan_front', reversed: true, stitchStyle: 'flatlock', strength: 1.3 },
    { id: 'raglan-back-r', pieceA: 'back', edgeA: 'raglan_r', pieceB: 'right-sleeve', edgeB: 'raglan_back', reversed: true, stitchStyle: 'flatlock', strength: 1.3 },
    // Sleeve underarm self-seams
    { id: 'sleeve-inseam-l', pieceA: 'left-sleeve', edgeA: 'underarm_back', pieceB: 'left-sleeve', edgeB: 'underarm_front', reversed: true, stitchStyle: 'overlock' },
    { id: 'sleeve-inseam-r', pieceA: 'right-sleeve', edgeA: 'underarm_front', pieceB: 'right-sleeve', edgeB: 'underarm_back', reversed: true, stitchStyle: 'overlock' },
    // 4-panel Neckline Ribbing seams (Front + Back R + Back L + BOTH Raglan Sleeve Neck Tops!)
    { id: 'neck-front', pieceA: 'front', edgeA: 'neck', pieceB: 'neck-rib', edgeB: 'bottom_front', reversed: true, stitchStyle: 'rib-join', strength: 1.4 },
    { id: 'neck-back-r', pieceA: 'back', edgeA: 'neck_r', pieceB: 'neck-rib', edgeB: 'bottom_back_r', reversed: true, stitchStyle: 'rib-join', strength: 1.4 },
    { id: 'neck-back-l', pieceA: 'back', edgeA: 'neck_l', pieceB: 'neck-rib', edgeB: 'bottom_back_l', reversed: true, stitchStyle: 'rib-join', strength: 1.4 },
    { id: 'neck-sleeve-l', pieceA: 'left-sleeve', edgeA: 'neck_top', pieceB: 'neck-rib', edgeB: 'bottom_sleeve_l', reversed: true, stitchStyle: 'rib-join', strength: 1.4 },
    { id: 'neck-sleeve-r', pieceA: 'right-sleeve', edgeA: 'neck_top', pieceB: 'neck-rib', edgeB: 'bottom_sleeve_r', reversed: true, stitchStyle: 'rib-join', strength: 1.4 },
    { id: 'neck-rib-close', pieceA: 'neck-rib', edgeA: 'end_r', pieceB: 'neck-rib', edgeB: 'end_l', reversed: true, stitchStyle: 'rib-join', strength: 1.5 },
  ];

  return {
    templateId: 'raglan-sports-jersey',
    templateCode: 'GC-RAG-01',
    templateName: 'Raglan Sports Jersey',
    templateNameVi: 'Áo thể thao tay Raglan',
    params,
    fabric,
    pieces: [front.piece, back.piece, leftSleeve.piece, rightSleeve.piece, neckRib],
    seams,
    body,
  };
}

export const RAGLAN_SPORTS_JERSEY_TEMPLATE: GarmentTemplateDefinition = {
  id: 'raglan-sports-jersey',
  code: 'GC-RAG-01',
  category: 'tops',
  name: 'Raglan Sports Jersey',
  nameVi: 'Áo thể thao tay Raglan',
  shortName: 'Raglan Jersey',
  shortNameVi: 'Áo Raglan thể thao',
  description: 'Athletic Raglan sleeve sublimation jersey with diagonal arm-to-neck seams & 1:1 pattern sheet.',
  descriptionVi: 'Áo thể thao tay Raglan chuẩn rập in chuyển nhiệt toàn thân, may chéo từ nách lên cổ.',
  createDefaultParams: createDefaultRaglanParams,
  buildBlueprint: buildRaglanSportsBlueprint,
};
