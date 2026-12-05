import type {
  CurveSegment2D,
  GarmentBlueprint,
  GarmentCADParams,
  GarmentTemplateDefinition,
  PatternEdge2D,
  PatternPieceSpec,
  SeamConnectionSpec,
} from '../core/types';
import {
  buildSleeveCapSegments,
  clamp,
  cubicSeg,
  lineSeg,
  measureSegmentsLength,
  mirrorSegmentsCCW,
  sampleSegmentsAtFraction,
  solveSleeveBicepHalfWidth,
} from '../core/curve-math';
import {
  deriveBodyMannequinSpec,
  getGarmentFabricSpec,
  resolveMeasurements,
  sanitizeGarmentCADParams,
} from '../core/grading';
import { compileBodySDF } from '../physics/body-sdf';

export function createDefaultCrewneckParams(): GarmentCADParams {
  const m = resolveMeasurements('M', 'regular', 'male');
  return {
    templateId: 'crewneck-tshirt',
    gender: 'male',
    sizeCode: 'M',
    fitPreset: 'regular',
    ...m,
    surfaceMode: 'wrinkled',
    fabricId: 'cotton-200',
    fabricGsm: 200,
    baseColor: '#f1f2f0',
    contrastSleeves: false,
    sleeveColor: '#1f2937',
    contrastCollar: false,
    collarColor: '#1f2937',
    seamAllowanceCm: 1.0,
    hemAllowanceCm: 2.5,
    meshSpacingCm: 1.65,
    unit: 'cm',
  };
}

function buildCrewneckBodice(opts: {
  side: 'front' | 'back';
  params: GarmentCADParams;
  body: ReturnType<typeof deriveBodyMannequinSpec>;
}): {
  piece: PatternPieceSpec;
  armholeArcCm: number;
  neckHalfArcCm: number;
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

  // Female anatomical waist curve along side seam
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

  // Right-half (+X local) curves drafted bottom -> top (CCW!)
  const posXSideSegs: CurveSegment2D[] = [
    cubicSeg(
      [halfHem, 0],
      [waistX, armpitY * 0.38],
      [halfChest - taper * 0.08 - femaleWaistIndent * 0.45, armpitY * 0.72],
      [halfChest, armpitY],
    ),
  ];

  // Anatomical armhole scye curve (front cuts deeper inward than back)
  const scyeInset = isFront ? 1.55 : 0.65;
  const armH = shoulderTipY - armpitY;
  const posXArmholeSegs: CurveSegment2D[] = [
    cubicSeg(
      [halfChest, armpitY],
      [Math.min(halfChest, halfShoulder) - scyeInset * 0.85, armpitY + armH * 0.05],
      [halfShoulder - scyeInset * 1.15, armpitY + armH * 0.46],
      [halfShoulder, shoulderTipY],
    ),
  ];
  const armholeArcCm = measureSegmentsLength(posXArmholeSegs, 24);

  const posXShoulderSegs: CurveSegment2D[] = [
    lineSeg([halfShoulder, shoulderTipY], [halfNeck, bodyH]),
  ];

  const posXNeckSegs: CurveSegment2D[] = [
    cubicSeg(
      [halfNeck, bodyH],
      [halfNeck * 0.94, neckCenterY + neckDrop * 0.24],
      [halfNeck * 0.44, neckCenterY],
      [0, neckCenterY],
    ),
  ];
  const neckHalfArcCm = measureSegmentsLength(posXNeckSegs, 24);

  // Mirror across X=0 to form exact symmetric CCW left-half (-X local) edges!
  const negXNeckSegs = mirrorSegmentsCCW(posXNeckSegs); // (0, neckCenterY) -> (-halfNeck, bodyH)
  const negXShoulderSegs = mirrorSegmentsCCW(posXShoulderSegs); // (-halfNeck, bodyH) -> (-halfShoulder, shoulderTipY)
  const negXArmholeSegs = mirrorSegmentsCCW(posXArmholeSegs); // (-halfShoulder, shoulderTipY) -> (-halfChest, armpitY)
  const negXSideSegs = mirrorSegmentsCCW(posXSideSegs); // (-halfChest, armpitY) -> (-halfHem, 0)

  const sa = params.seamAllowanceCm;
  const ha = params.hemAllowanceCm;

  // Manifold naming:
  // On Front (+Z outside): +X local is wearer's LEFT (`_l`), -X local is wearer's RIGHT (`_r`).
  // On Back  (-Z outside): +X local is wearer's RIGHT (`_r`), -X local is wearer's LEFT (`_l`)!
  const posSideTag = isFront ? 'l' : 'r';
  const negSideTag = isFront ? 'r' : 'l';

  const edges: PatternEdge2D[] = [
    {
      id: 'hem',
      kind: 'open-hem',
      segments: [lineSeg([-halfHem, 0], [halfHem, 0])],
      seamAllowanceCm: ha,
      hemTurnUpCm: ha,
    },
    {
      id: `side_${posSideTag}`,
      kind: 'seam',
      segments: posXSideSegs,
      seamAllowanceCm: sa,
    },
    {
      id: `armhole_${posSideTag}`,
      kind: 'seam',
      segments: posXArmholeSegs,
      seamAllowanceCm: sa,
    },
    {
      id: `shoulder_${posSideTag}`,
      kind: 'seam',
      segments: posXShoulderSegs,
      seamAllowanceCm: sa,
    },
    ...(isFront
      ? [
          {
            id: 'neck',
            kind: 'seam' as const,
            segments: [...posXNeckSegs, ...negXNeckSegs],
            seamAllowanceCm: sa,
            minSubdivisions: 16,
          },
        ]
      : [
          {
            id: 'neck_r',
            kind: 'seam' as const,
            segments: posXNeckSegs,
            seamAllowanceCm: sa,
            minSubdivisions: 8,
          },
          {
            id: 'neck_l',
            kind: 'seam' as const,
            segments: negXNeckSegs,
            seamAllowanceCm: sa,
            minSubdivisions: 8,
          },
        ]),
    {
      id: `shoulder_${negSideTag}`,
      kind: 'seam',
      segments: negXShoulderSegs,
      seamAllowanceCm: sa,
    },
    {
      id: `armhole_${negSideTag}`,
      kind: 'seam',
      segments: negXArmholeSegs,
      seamAllowanceCm: sa,
    },
    {
      id: `side_${negSideTag}`,
      kind: 'seam',
      segments: negXSideSegs,
      seamAllowanceCm: sa,
    },
  ];

  const armNotch = sampleSegmentsAtFraction(posXArmholeSegs, 0.38, 1);

  const piece: PatternPieceSpec = {
    id: isFront ? 'front' : 'back',
    label: isFront ? 'Front Bodice' : 'Back Bodice',
    labelVi: isFront ? 'Thân trước' : 'Thân sau',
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
      { point: armNotch.point, inwardNormal: armNotch.inwardNormal, label: isFront ? 'F' : 'B' },
      {
        point: [-armNotch.point[0], armNotch.point[1]],
        inwardNormal: [-armNotch.inwardNormal[0], armNotch.inwardNormal[1]],
      },
    ],
    fabricLayer: 0,
    arrangement3D: {
      mode: isFront ? 'torso-front' : 'torso-back',
      hemYCm: body.hemYCm,
      wrapRadiusCm: Math.max(20, halfChest * 0.94),
      radialOffsetCm: body.chestHalfDepthCm + (isFront && body.bustProjectionCm > 0 ? body.bustProjectionCm + 2.8 : 3.2),
      shoulderArchStartYCm: armpitY,
      topYCm: bodyH,
      shoulderZCm: -0.7,
    },
  };

  return { piece, armholeArcCm, neckHalfArcCm };
}

function buildCrewneckSleeve(opts: {
  side: 'left' | 'right';
  params: GarmentCADParams;
  armholeCircCm: number;
  body: ReturnType<typeof deriveBodyMannequinSpec>;
  armAxis: readonly [number, number, number];
  shoulderAnchorCm: readonly [number, number, number];
}): PatternPieceSpec {
  const { side, params, armholeCircCm, armAxis, shoulderAnchorCm } = opts;
  const isLeft = side === 'left';
  const sleeveLen = params.sleeveLengthCm;
  const cuffHalfW = params.sleeveOpeningCm * 0.5;

  const dropRatio = clamp((params.shoulderWidthCm - params.chestWidthCm * 0.88) / 14, 0, 1);
  const rawCapH = params.armholeDepthCm * (0.54 - dropRatio * 0.16);
  const capHeightCm = clamp(rawCapH, 6.5, sleeveLen * 0.62);
  const underarmY = Math.max(4.5, sleeveLen - capHeightCm);

  const solvedCap = solveSleeveBicepHalfWidth({
    targetArmholeCircCm: armholeCircCm,
    capHeightCm,
    minBicepHalfWCm: Math.max(cuffHalfW + 0.5, armholeCircCm * 0.27),
    maxBicepHalfWCm: Math.max(cuffHalfW + 10, armholeCircCm * 0.56),
    targetEaseRatio: 0.032,
  });
  const bw = solvedCap.bicepHalfWCm;
  const sa = params.seamAllowanceCm;
  const ha = Math.min(params.hemAllowanceCm, 2.5);

  // Manifold verified orientation:
  // - Wearer's LEFT sleeve (+X world): -x is FRONT, +x is BACK!
  //   CCW order: cuff -> underarm_back (+X up) -> cap_back (+X->crown) -> cap_front (crown->-X) -> underarm_front (-X down)
  // - Wearer's RIGHT sleeve (-X world): -x is BACK, +x is FRONT!
  //   CCW order: cuff -> underarm_front (+X up) -> cap_front (+X->crown) -> cap_back (crown->-X) -> underarm_back (-X down)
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
          segments: [lineSeg([cuffHalfW, 0], [bw, underarmY])],
          seamAllowanceCm: sa,
        },
        {
          id: 'cap_back',
          kind: 'seam',
          segments: buildSleeveCapSegments({
            bicepHalfWCm: bw,
            capHeightCm,
            underarmYCm: underarmY,
            xSign: 1,
            isFront: false,
            direction: 'up',
          }),
          seamAllowanceCm: sa,
        },
        {
          id: 'cap_front',
          kind: 'seam',
          segments: buildSleeveCapSegments({
            bicepHalfWCm: bw,
            capHeightCm,
            underarmYCm: underarmY,
            xSign: -1,
            isFront: true,
            direction: 'down',
          }),
          seamAllowanceCm: sa,
        },
        {
          id: 'underarm_front',
          kind: 'seam',
          segments: [lineSeg([-bw, underarmY], [-cuffHalfW, 0])],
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
          segments: [lineSeg([cuffHalfW, 0], [bw, underarmY])],
          seamAllowanceCm: sa,
        },
        {
          id: 'cap_front',
          kind: 'seam',
          segments: buildSleeveCapSegments({
            bicepHalfWCm: bw,
            capHeightCm,
            underarmYCm: underarmY,
            xSign: 1,
            isFront: true,
            direction: 'up',
          }),
          seamAllowanceCm: sa,
        },
        {
          id: 'cap_back',
          kind: 'seam',
          segments: buildSleeveCapSegments({
            bicepHalfWCm: bw,
            capHeightCm,
            underarmYCm: underarmY,
            xSign: -1,
            isFront: false,
            direction: 'down',
          }),
          seamAllowanceCm: sa,
        },
        {
          id: 'underarm_back',
          kind: 'seam',
          segments: [lineSeg([-bw, underarmY], [-cuffHalfW, 0])],
          seamAllowanceCm: sa,
        },
      ];

  const wrapR = Math.max(params.sleeveOpeningCm / Math.PI + 1.4, (bw * 2) / (2 * Math.PI) * 1.05);

  return {
    id: isLeft ? 'left-sleeve' : 'right-sleeve',
    label: isLeft ? 'Left Sleeve' : 'Right Sleeve',
    labelVi: isLeft ? 'Tay trái' : 'Tay phải',
    shortCode: isLeft ? 'L. SLEEVE ×1' : 'R. SLEEVE ×1',
    role: 'sleeve',
    printable: true,
    edges,
    grainline: {
      start: [0, sleeveLen * 0.16],
      end: [0, sleeveLen * 0.72],
    },
    notches: [
      { point: [0, sleeveLen], inwardNormal: [0, -1], label: 'SH' },
    ],
    fabricLayer: 0,
    arrangement3D: {
      mode: isLeft ? 'arm-left' : 'arm-right',
      shoulderAnchorCm,
      armAxis,
      underarmYCm: underarmY,
      topYCm: sleeveLen,
      wrapRadiusCm: wrapR,
    },
  };
}

export function buildCrewneckBlueprint(rawParams: GarmentCADParams): GarmentBlueprint {
  const params = sanitizeGarmentCADParams({ ...rawParams, templateId: 'crewneck-tshirt' });
  const fabric = getGarmentFabricSpec(params.fabricId);
  const body = deriveBodyMannequinSpec(params);
  const compiledBody = compileBodySDF(body);

  const front = buildCrewneckBodice({ side: 'front', params, body });
  const back = buildCrewneckBodice({ side: 'back', params, body });

  const armholeCircCm = front.armholeArcCm + back.armholeArcCm;
  const frontNeckArcCm = front.neckHalfArcCm * 2;
  const backNeckHalfCm = back.neckHalfArcCm;
  const neckCircCm = frontNeckArcCm + backNeckHalfCm * 2;

  // Align sleeve arrangement centerline DIRECTLY to the anatomical arm SDF axis center!
  const shAnchorX = body.shoulderJointXCm;
  const shAnchorY = body.shoulderTipYCm - body.shoulderRadiusCm * 1.04;
  const shAnchorZ = -0.6;

  const leftSleeve = buildCrewneckSleeve({
    side: 'left',
    params,
    armholeCircCm,
    body,
    armAxis: compiledBody.armAxisL,
    shoulderAnchorCm: [shAnchorX, shAnchorY, shAnchorZ],
  });
  const rightSleeve = buildCrewneckSleeve({
    side: 'right',
    params,
    armholeCircCm,
    body,
    armAxis: compiledBody.armAxisR,
    shoulderAnchorCm: [-shAnchorX, shAnchorY, shAnchorZ],
  });

  // Neck ribbing band (cut at ~86% negative ease so knit collar hugs neckline cleanly!)
  const ribEase = 0.86;
  const ribTotalLen = neckCircCm * ribEase;
  const ribHalfW = ribTotalLen * 0.5;
  const ribH = params.collarRibWidthCm;
  const frontSpan = frontNeckArcCm * ribEase;
  const frontHalf = frontSpan * 0.5;
  const sa = params.seamAllowanceCm;

  const neckRib: PatternPieceSpec = {
    id: 'neck-rib',
    label: 'Neck Ribbing',
    labelVi: 'Bo cổ',
    shortCode: 'NECK RIB ×1',
    role: 'collar-rib',
    printable: false,
    meshStrategy: 'strip',
    stripRows: 2,
    stretchComplianceMultiplier: 2.2, // Rib knit stretches horizontally to conform to neckline!
    edges: [
      {
        id: 'bottom_back_r',
        kind: 'seam',
        segments: [lineSeg([-ribHalfW, 0], [-frontHalf, 0])],
        seamAllowanceCm: sa,
      },
      {
        id: 'bottom_front',
        kind: 'seam',
        segments: [lineSeg([-frontHalf, 0], [frontHalf, 0])],
        seamAllowanceCm: sa,
      },
      {
        id: 'bottom_back_l',
        kind: 'seam',
        segments: [lineSeg([frontHalf, 0], [ribHalfW, 0])],
        seamAllowanceCm: sa,
      },
      {
        id: 'end_r',
        kind: 'seam',
        segments: [lineSeg([ribHalfW, 0], [ribHalfW, ribH])],
        seamAllowanceCm: sa,
        minSubdivisions: 2,
      },
      {
        id: 'top_rim',
        kind: 'open-neck',
        segments: [lineSeg([ribHalfW, ribH], [-ribHalfW, ribH])],
        seamAllowanceCm: 0,
      },
      {
        id: 'end_l',
        kind: 'seam',
        segments: [lineSeg([-ribHalfW, ribH], [-ribHalfW, 0])],
        seamAllowanceCm: sa,
        minSubdivisions: 2,
      },
    ],
    grainline: {
      start: [-ribHalfW * 0.4, ribH * 0.5],
      end: [ribHalfW * 0.4, ribH * 0.5],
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

  // Explicit Seam Graph (13 manifold seam pairs — ZERO guesswork!)
  const seams: SeamConnectionSpec[] = [
    // Torso side seams
    { id: 'side-left', pieceA: 'front', edgeA: 'side_l', pieceB: 'back', edgeB: 'side_l', reversed: true, stitchStyle: 'overlock' },
    { id: 'side-right', pieceA: 'front', edgeA: 'side_r', pieceB: 'back', edgeB: 'side_r', reversed: true, stitchStyle: 'overlock' },
    // Shoulder seams
    { id: 'shoulder-left', pieceA: 'front', edgeA: 'shoulder_l', pieceB: 'back', edgeB: 'shoulder_l', reversed: true, stitchStyle: 'overlock', strength: 1.3 },
    { id: 'shoulder-right', pieceA: 'front', edgeA: 'shoulder_r', pieceB: 'back', edgeB: 'shoulder_r', reversed: true, stitchStyle: 'overlock', strength: 1.3 },
    // Left armhole (Front + Back -> Left Sleeve)
    { id: 'armhole-front-l', pieceA: 'front', edgeA: 'armhole_l', pieceB: 'left-sleeve', edgeB: 'cap_front', reversed: true, stitchStyle: 'overlock', strength: 1.2 },
    { id: 'armhole-back-l', pieceA: 'back', edgeA: 'armhole_l', pieceB: 'left-sleeve', edgeB: 'cap_back', reversed: true, stitchStyle: 'overlock', strength: 1.2 },
    // Right armhole (Front + Back -> Right Sleeve)
    { id: 'armhole-front-r', pieceA: 'front', edgeA: 'armhole_r', pieceB: 'right-sleeve', edgeB: 'cap_front', reversed: true, stitchStyle: 'overlock', strength: 1.2 },
    { id: 'armhole-back-r', pieceA: 'back', edgeA: 'armhole_r', pieceB: 'right-sleeve', edgeB: 'cap_back', reversed: true, stitchStyle: 'overlock', strength: 1.2 },
    // Sleeve underarm self-seams
    { id: 'sleeve-inseam-l', pieceA: 'left-sleeve', edgeA: 'underarm_back', pieceB: 'left-sleeve', edgeB: 'underarm_front', reversed: true, stitchStyle: 'overlock' },
    { id: 'sleeve-inseam-r', pieceA: 'right-sleeve', edgeA: 'underarm_front', pieceB: 'right-sleeve', edgeB: 'underarm_back', reversed: true, stitchStyle: 'overlock' },
    // Neckline ribbing seams (Front + Back Right + Back Left + Center Back ring closure)
    { id: 'neck-front', pieceA: 'front', edgeA: 'neck', pieceB: 'neck-rib', edgeB: 'bottom_front', reversed: true, stitchStyle: 'rib-join', strength: 1.4 },
    { id: 'neck-back-r', pieceA: 'back', edgeA: 'neck_r', pieceB: 'neck-rib', edgeB: 'bottom_back_r', reversed: true, stitchStyle: 'rib-join', strength: 1.4 },
    { id: 'neck-back-l', pieceA: 'back', edgeA: 'neck_l', pieceB: 'neck-rib', edgeB: 'bottom_back_l', reversed: true, stitchStyle: 'rib-join', strength: 1.4 },
    { id: 'neck-rib-close', pieceA: 'neck-rib', edgeA: 'end_r', pieceB: 'neck-rib', edgeB: 'end_l', reversed: true, stitchStyle: 'rib-join', strength: 1.5 },
  ];

  return {
    templateId: 'crewneck-tshirt',
    templateCode: 'GC-TEE-01',
    templateName: 'Crewneck T-Shirt (Set-In)',
    templateNameVi: 'Áo thun cổ tròn (Tay thường)',
    params,
    fabric,
    pieces: [front.piece, back.piece, leftSleeve, rightSleeve, neckRib],
    seams,
    body,
  };
}

export const CREWNECK_TSHIRT_TEMPLATE: GarmentTemplateDefinition = {
  id: 'crewneck-tshirt',
  code: 'GC-TEE-01',
  category: 'tops',
  name: 'Crewneck T-Shirt',
  nameVi: 'Áo thun cổ tròn (Set-In)',
  shortName: 'Crewneck Tee',
  shortNameVi: 'Áo thun cổ tròn',
  description: 'True 2D-dieline-to-3D parametric set-in crewneck tee with seam-synced cloth simulation.',
  descriptionVi: 'Áo thun cổ tròn tay thường dựng từ rập 2D chuẩn 1:1 và mô phỏng khâu vải 3D thật.',
  createDefaultParams: createDefaultCrewneckParams,
  buildBlueprint: buildCrewneckBlueprint,
};
