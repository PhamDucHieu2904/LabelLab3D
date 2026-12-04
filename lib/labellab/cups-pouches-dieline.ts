import {
  computePaperCupLabelMetrics,
  computePaperCupSleeveMetrics,
  getPaperCupSpec,
  type PaperCupSizeSpec,
} from './paper-cups';
import {
  computeBoxPouchDielineMetrics,
  getBoxPouchSpec,
  type BoxPouchSizeSpec,
} from './box-pouches';

export type CupsPouchesDielineFormat = 'svg' | 'pdf' | 'dxf';
export type CupsPouchesDielinePart = 'label' | 'sleeve';

export interface DielinePoint {
  x: number;
  y: number;
}

export interface DielineSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface DielineRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface DielineCircle {
  cx: number;
  cy: number;
  r: number;
}

/**
 * Circular arc specified in top-down frame mm coordinates (origin top-left, +X right, +Y down).
 * Angles `startAngleFromUpRad` and `endAngleFromUpRad` are measured clockwise from vertical UP (0, -1):
 *   x = cx + r * sin(angle), y = cy - r * cos(angle).
 */
export interface DielineArc {
  cx: number;
  cy: number;
  r: number;
  startAngleFromUpRad: number;
  endAngleFromUpRad: number;
}

export interface DielineCubicBezier {
  x0: number;
  y0: number;
  cx1: number;
  cy1: number;
  cx2: number;
  cy2: number;
  x1: number;
  y1: number;
}

export interface DielineCubicPath {
  segments: readonly DielineCubicBezier[];
  closed: boolean;
}

export interface DielineConicalFanShape {
  cx: number;
  cy: number;
  rOut: number;
  rIn: number;
  halfOutRad: number;
  halfInRad: number;
}

export interface DielineLabelAnnotation {
  text: string;
  dimText?: string;
  /** Top-down frame mm coordinates. */
  x: number;
  y: number;
  fontSize: number;
  dimFontSize: number;
  rotateDeg?: number;
}

export interface DielineChainSegment {
  /** Start along axis in mm relative to blank origin (0..span). */
  start: number;
  /** End along axis in mm relative to blank origin (0..span). */
  end: number;
  length: number;
}

export interface CupsPouchesDielineMeta {
  modelId: string;
  part: CupsPouchesDielinePart;
  /** Safe ASCII identifier for `/api/account/coin/reserve` (`[A-Za-z0-9._-]`). */
  reserveModelId: string;
  /** Short badge displayed in the RenderPanel dieline card subtitle. */
  templateCode: string;
  title: string;
  fileBaseName: string;
  widthMm: number;
  heightMm: number;
  hasSleeve: boolean;
}

export interface CupsPouchesDielineDocument {
  meta: CupsPouchesDielineMeta;
  widthMm: number;
  heightMm: number;
  bleedMm: number;
  scale: number;
  /** Cut paths (Red solid, CAD CUT layer). */
  cutPolygons: readonly (readonly DielinePoint[])[];
  cutPolylines: readonly (readonly DielinePoint[])[];
  cutConicalFan?: DielineConicalFanShape;
  /** Bleed outline (Blue dashed, CAD BLEED layer). */
  bleedPolygons: readonly (readonly DielinePoint[])[];
  bleedConicalFan?: DielineConicalFanShape;
  /** Primary & secondary fold/crease lines (Green dashed, CAD CREASE layer). */
  creaseSegments: readonly DielineSegment[];
  fineCreaseSegments: readonly DielineSegment[];
  /** Technical heat-seal, zipper, valve, cap-hole, and lid-safe guides (CAD SEAL_GUIDE layer). */
  sealRects: readonly DielineRect[];
  sealPolygons: readonly (readonly DielinePoint[])[];
  zipRects: readonly DielineRect[];
  guideArcs: readonly DielineArc[];
  guideCircles: readonly DielineCircle[];
  guideCubicPaths: readonly DielineCubicPath[];
  /** Panel labels & engineering chain dimensions. */
  labels: readonly DielineLabelAnnotation[];
  xChain: readonly DielineChainSegment[];
  /** Bottom-up Y chain segments (`0` = bottom edge of blank, `heightMm` = top edge of blank). */
  yChain: readonly DielineChainSegment[];
  specLines: readonly [string, string, string];
  /** Optional subtle outer UV artwork bounding frame for curved conical fan templates. */
  showArtworkFrameBox?: boolean;
}

const MM_TO_PT = 72 / 25.4;
const DEFAULT_BLEED_MM = 3;

function fmt(n: number): string {
  const rounded = Math.round(n * 10) / 10;
  return Number(rounded.toFixed(1)).toString();
}

function fmtExact(n: number): string {
  return Number(n.toFixed(2)).toString();
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function toAscii(text: string): string {
  return text
    .replaceAll('×', 'x')
    .replaceAll('Ø', 'D')
    .replaceAll('°', ' deg')
    .replaceAll('·', '|')
    .replaceAll('—', '-')
    .replaceAll('–', '-')
    .replace(/[^\x20-\x7E]/g, ' ');
}

function pdfEscape(str: string): string {
  return toAscii(str)
    .replaceAll('\\', '\\\\')
    .replaceAll('(', '\\(')
    .replaceAll(')', '\\)');
}

function buildChainFromStops(totalSpan: number, stops: readonly number[]): DielineChainSegment[] {
  const sorted = Array.from(
    new Set(
      [0, totalSpan, ...stops]
        .filter((v) => Number.isFinite(v) && v >= -0.05 && v <= totalSpan + 0.05)
        .map((v) => clamp(v, 0, totalSpan)),
    ),
  ).sort((a, b) => a - b);

  const merged: number[] = [];
  for (const pos of sorted) {
    if (merged.length === 0 || Math.abs(pos - merged[merged.length - 1]) >= 0.4) {
      merged.push(pos);
    }
  }
  if (merged.length > 0 && Math.abs(merged[merged.length - 1] - totalSpan) > 0.05) {
    merged[merged.length - 1] = totalSpan;
  }

  const out: DielineChainSegment[] = [];
  for (let i = 0; i < merged.length - 1; i++) {
    const start = merged[i];
    const end = merged[i + 1];
    const length = end - start;
    if (length >= 0.4) {
      out.push({ start, end, length });
    }
  }
  return out;
}

function conicalPoint(cx: number, cy: number, r: number, angleFromUpRad: number): DielinePoint {
  return {
    x: cx + r * Math.sin(angleFromUpRad),
    y: cy - r * Math.cos(angleFromUpRad),
  };
}

function buildConicalFanBleed(fan: DielineConicalFanShape, bleedMm: number): DielineConicalFanShape {
  const rOutB = fan.rOut + bleedMm;
  const rInB = Math.max(2, fan.rIn - bleedMm);
  const dAlphaOut = Math.asin(clamp(bleedMm / rOutB, 0, 0.35));
  const dAlphaIn = Math.asin(clamp(bleedMm / rInB, 0, 0.35));
  return {
    cx: fan.cx,
    cy: fan.cy,
    rOut: rOutB,
    rIn: rInB,
    halfOutRad: fan.halfOutRad + dAlphaOut,
    halfInRad: fan.halfInRad + dAlphaIn,
  };
}

// ---------------------------------------------------------------------------
// 1. PAPER CUPS (Classic Paper Cup 1 & Ergo Paper Cup 2 + Cup Sleeve)
// ---------------------------------------------------------------------------

function buildPaperCupDieline(
  spec: PaperCupSizeSpec,
  part: CupsPouchesDielinePart,
): CupsPouchesDielineDocument {
  const useSleeve = part === 'sleeve' && Boolean(spec.sleeve);
  const styleLabel = spec.style === 'ergo' ? 'Paper Cup 2' : 'Paper Cup 1';
  const reserveModelId = useSleeve ? `${spec.id}-sleeve` : spec.id;

  if (useSleeve) {
    const m = computePaperCupSleeveMetrics(spec);
    const W = m.frameWidthMm;
    const H = m.frameHeightMm;
    const sc = clamp(Math.max(W, H, 80) / 360, 0.42, 2.2);
    const cx = W * 0.5;
    const cy = m.rOut + m.topPadMm;
    const fan: DielineConicalFanShape = {
      cx,
      cy,
      rOut: m.rOut,
      rIn: m.rIn,
      halfOutRad: m.half,
      halfInRad: m.half,
    };
    const rMid = (m.rOut + m.rIn) * 0.5;
    const topArcLen = m.rOut * m.theta;
    const botArcLen = m.rIn * m.theta;
    const bleedMm = DEFAULT_BLEED_MM;
    const meta: CupsPouchesDielineMeta = {
      modelId: spec.id,
      part: 'sleeve',
      reserveModelId,
      templateCode: `${spec.oz} oz Sleeve · ${fmt(W)}×${fmt(H)} mm`,
      title: `${styleLabel} ${spec.oz} oz (${spec.volumeMl} mL) — Cup Sleeve`,
      fileBaseName: `hypermockup-${spec.id}-sleeve-${Math.round(W)}x${Math.round(H)}mm`,
      widthMm: W,
      heightMm: H,
      hasSleeve: true,
    };
    return {
      meta,
      widthMm: W,
      heightMm: H,
      bleedMm,
      scale: sc,
      cutPolygons: [],
      cutPolylines: [],
      cutConicalFan: fan,
      bleedPolygons: [],
      bleedConicalFan: buildConicalFanBleed(fan, bleedMm),
      creaseSegments: [],
      fineCreaseSegments: [],
      sealRects: [],
      sealPolygons: [],
      zipRects: [],
      guideArcs: [],
      guideCircles: [],
      guideCubicPaths: [],
      labels: [
        {
          text: `CUP SLEEVE · ${spec.oz} OZ`,
          dimText: `Top arc ${fmt(topArcLen)} × Slant ${fmt(m.slant)} mm (${fmt(m.sweepDeg)}°)`,
          x: cx,
          y: cy - rMid,
          fontSize: clamp(6.4 * sc, 4.2, 8.2),
          dimFontSize: clamp(4.6 * sc, 3.2, 6.0),
        },
      ],
      xChain: buildChainFromStops(W, []),
      yChain: buildChainFromStops(H, []),
      specLines: [
        `HyperMockup CAD Dieline (1:1 mm) | ${styleLabel} ${spec.oz} oz (${spec.volumeMl} mL) Cup Sleeve`,
        `Sleeve Slant: ${fmt(m.slant)} mm | Top Arc: ${fmt(topArcLen)} mm | Bot Arc: ${fmt(botArcLen)} mm | R_out=${fmtExact(m.rOut)} R_in=${fmtExact(m.rIn)} mm | Sweep: ${fmt(m.sweepDeg)}°`,
        `UV Artwork Frame: ${fmt(W)}×${fmt(H)} mm | Bleed: ${fmt(bleedMm)} mm | RED=Cut BLUE=Bleed GRAY=UV Frame`,
      ],
      showArtworkFrameBox: true,
    };
  }

  const m = computePaperCupLabelMetrics(spec);
  const W = m.frameWidthMm;
  const H = m.frameHeightMm;
  const sc = clamp(Math.max(W, H, 80) / 360, 0.42, 2.2);
  const cx = W * 0.5;
  const cy = m.rOut + m.topPadMm;
  const lidSafeFrac = clamp((m.labelTopMm - m.lidEdgeMm) / Math.max(1, m.hLabel), 0, 1);
  const rLidSafe = m.rOut - lidSafeFrac * m.slant;
  const fan: DielineConicalFanShape = {
    cx,
    cy,
    rOut: m.rOut,
    rIn: m.rIn,
    halfOutRad: m.half,
    halfInRad: m.half,
  };
  const rMid = (rLidSafe + m.rIn) * 0.5;
  const topArcLen = m.rOut * m.theta;
  const botArcLen = m.rIn * m.theta;
  const bleedMm = DEFAULT_BLEED_MM;
  const meta: CupsPouchesDielineMeta = {
    modelId: spec.id,
    part: 'label',
    reserveModelId,
    templateCode: `${spec.oz} oz · ${fmt(W)}×${fmt(H)} mm`,
    title: `${styleLabel} ${spec.oz} oz (${spec.volumeMl} mL) — Conical Cup Wrap`,
    fileBaseName: `hypermockup-${spec.id}-${Math.round(W)}x${Math.round(H)}mm`,
    widthMm: W,
    heightMm: H,
    hasSleeve: Boolean(spec.sleeve),
  };

  return {
    meta,
    widthMm: W,
    heightMm: H,
    bleedMm,
    scale: sc,
    cutPolygons: [],
    cutPolylines: [],
    cutConicalFan: fan,
    bleedPolygons: [],
    bleedConicalFan: buildConicalFanBleed(fan, bleedMm),
    creaseSegments: [],
    fineCreaseSegments: [],
    sealRects: [],
    sealPolygons: [],
    zipRects: [],
    guideArcs: [
      {
        cx,
        cy,
        r: rLidSafe,
        startAngleFromUpRad: -m.half,
        endAngleFromUpRad: m.half,
      },
    ],
    guideCircles: [],
    guideCubicPaths: [],
    labels: [
      {
        text: `CUP WRAP · ${spec.oz} OZ (${spec.volumeMl} mL)`,
        dimText: `Top arc ${fmt(topArcLen)} × Slant ${fmt(m.slant)} mm (${fmt(m.sweepDeg)}°)`,
        x: cx,
        y: cy - rMid,
        fontSize: clamp(6.6 * sc, 4.2, 8.6),
        dimFontSize: clamp(4.7 * sc, 3.2, 6.2),
      },
      {
        text: 'LID SKIRT SAFE LINE',
        x: cx,
        y: cy - rLidSafe + clamp(3.6 * sc, 2.4, 5.0),
        fontSize: clamp(3.4 * sc, 2.4, 4.4),
        dimFontSize: 2.4,
      },
    ],
    xChain: buildChainFromStops(W, []),
    yChain: buildChainFromStops(H, []),
    specLines: [
      `HyperMockup CAD Dieline (1:1 mm) | ${styleLabel} ${spec.oz} oz (${spec.volumeMl} mL) Conical Fan Wrap`,
      `Cup: Ø${fmt(spec.topDiameterMm)}×Ø${fmt(spec.bottomDiameterMm)}×${fmt(spec.heightMm)} mm | Slant: ${fmt(m.slant)} mm | Arcs: ${fmt(topArcLen)} / ${fmt(botArcLen)} mm | R_out=${fmtExact(m.rOut)} R_in=${fmtExact(m.rIn)} mm (${fmt(m.sweepDeg)}°)`,
      `UV Artwork Frame: ${fmt(W)}×${fmt(H)} mm | Bleed: ${fmt(bleedMm)} mm | RED=Cut BLUE=Bleed MAGENTA=Lid Skirt Safe Line`,
    ],
    showArtworkFrameBox: true,
  };
}

// ---------------------------------------------------------------------------
// 2. STICK PACK 1 (18 g · 35 × 154 mm finished · 70 × 154 mm roll film)
// ---------------------------------------------------------------------------

const STICK_PACK_SPEC = {
  id: 'pouch-stick-18g',
  flatWidthMm: 35,
  perimeterMm: 70,
  heightMm: 154,
  sealHeightMm: 11.8,
  finWidthMm: 7.4,
} as const;

function buildStickPackDieline(): CupsPouchesDielineDocument {
  const W = STICK_PACK_SPEC.perimeterMm;
  const H = STICK_PACK_SPEC.heightMm;
  const sh = STICK_PACK_SPEC.sealHeightMm;
  const xBackL = W * 0.25; // 17.5
  const xFrontR = W * 0.75; // 52.5
  const sc = clamp(Math.max(W, H, 100) / 360, 0.45, 2.0);
  const bleedMm = DEFAULT_BLEED_MM;

  const meta: CupsPouchesDielineMeta = {
    modelId: STICK_PACK_SPEC.id,
    part: 'label',
    reserveModelId: STICK_PACK_SPEC.id,
    templateCode: `18 g · ${W}×${H} mm`,
    title: 'Stick Pack 1 (18 g · 35×154 mm Finished) — Film Roll Dieline',
    fileBaseName: `hypermockup-${STICK_PACK_SPEC.id}-${W}x${H}mm`,
    widthMm: W,
    heightMm: H,
    hasSleeve: false,
  };

  return {
    meta,
    widthMm: W,
    heightMm: H,
    bleedMm,
    scale: sc,
    cutPolygons: [[
      { x: 0, y: 0 },
      { x: W, y: 0 },
      { x: W, y: H },
      { x: 0, y: H },
    ]],
    cutPolylines: [],
    bleedPolygons: [[
      { x: -bleedMm, y: -bleedMm },
      { x: W + bleedMm, y: -bleedMm },
      { x: W + bleedMm, y: H + bleedMm },
      { x: -bleedMm, y: H + bleedMm },
    ]],
    creaseSegments: [
      { x1: xBackL, y1: 0, x2: xBackL, y2: H },
      { x1: xFrontR, y1: 0, x2: xFrontR, y2: H },
    ],
    fineCreaseSegments: [],
    sealRects: [
      { x: 0, y: 0, width: W, height: sh },
      { x: 0, y: H - sh, width: W, height: sh },
    ],
    sealPolygons: [],
    zipRects: [],
    guideArcs: [],
    guideCircles: [],
    guideCubicPaths: [],
    labels: [
      {
        text: 'BACK L',
        dimText: `${fmt(xBackL)}×${fmt(H)} mm`,
        x: xBackL * 0.5,
        y: H * 0.5,
        fontSize: 4.0,
        dimFontSize: 3.1,
        rotateDeg: -90,
      },
      {
        text: 'FRONT',
        dimText: `${fmt(STICK_PACK_SPEC.flatWidthMm)}×${fmt(H)} mm`,
        x: W * 0.5,
        y: H * 0.5,
        fontSize: 5.2,
        dimFontSize: 3.6,
      },
      {
        text: 'BACK R',
        dimText: `${fmt(xBackL)}×${fmt(H)} mm`,
        x: xFrontR + xBackL * 0.5,
        y: H * 0.5,
        fontSize: 4.0,
        dimFontSize: 3.1,
        rotateDeg: -90,
      },
      {
        text: `TOP CRIMP ${fmt(sh)} mm`,
        x: W * 0.5,
        y: sh * 0.5,
        fontSize: 3.1,
        dimFontSize: 2.6,
      },
      {
        text: `BOT CRIMP ${fmt(sh)} mm`,
        x: W * 0.5,
        y: H - sh * 0.5,
        fontSize: 3.1,
        dimFontSize: 2.6,
      },
    ],
    xChain: buildChainFromStops(W, [xBackL, xFrontR]),
    yChain: buildChainFromStops(H, [sh, H - sh]),
    specLines: [
      'HyperMockup CAD Dieline (1:1 mm) | Stick Pack 1 (18-20 g Coffee Stick) Roll Film',
      `Finished Pack: ${STICK_PACK_SPEC.flatWidthMm}×${H} mm | Unfolded Film: ${W}×${H} mm | Top/Bot Crimp: ${fmt(sh)} mm | Back Fin Fold: ${fmt(STICK_PACK_SPEC.finWidthMm)} mm`,
      `UV Artwork Frame: ${W}×${H} mm | Bleed: ${fmt(bleedMm)} mm | RED=Cut GREEN=Fold BLUE=Bleed MAGENTA=Heat Seal`,
    ],
  };
}

// ---------------------------------------------------------------------------
// 3. FLEXIBLE BOX POUCHES (8-Side Seal Zip Pouch & Side-Gusset Coffee Bag)
// ---------------------------------------------------------------------------

const ZIP_HALF_BAND_MM = 3.5;
const NOTCH_HALF_H_MM = 1.3;
const NOTCH_DEPTH_MM = 2.45;

function buildBoxPouchDieline(spec: BoxPouchSizeSpec): CupsPouchesDielineDocument {
  const m = computeBoxPouchDielineMetrics(spec);
  const W = spec.widthMm;
  const H = spec.heightMm;
  const G = spec.gussetMm;
  const sv = spec.sideSealMm;
  const sb = spec.bottomSealMm;
  const st = spec.topSealMm;
  const FW = m.frameWidthMm;
  const FH = m.frameHeightMm;
  const bleedMm = DEFAULT_BLEED_MM;
  const sc = clamp(Math.max(FW, FH) / 460, 0.55, 2.2);
  const isCoffee = spec.style === 'coffee-gusset';

  if (isCoffee) {
    const sh = spec.shoulderHeightMm ?? 30;
    const yShoulder = st + sh;
    const valveCx = m.frontX0 + W * 0.5;
    const valveCy = Math.min(yShoulder + 22, st + 58);

    const cutPoly: DielinePoint[] = [
      { x: 0, y: st },
      { x: m.frontX0, y: st },
      { x: m.frontX0, y: 0 },
      { x: m.rightGussetX0, y: 0 },
      { x: m.rightGussetX0, y: st },
      { x: m.backX0, y: st },
      { x: m.backX0, y: 0 },
      { x: FW, y: 0 },
      { x: FW, y: H },
      { x: m.rightGussetX0, y: H },
      { x: m.rightGussetX0, y: FH },
      { x: m.frontX0, y: FH },
      { x: m.frontX0, y: H },
      { x: 0, y: H },
    ];

    const bleedPoly: DielinePoint[] = [
      { x: -bleedMm, y: st - bleedMm },
      { x: m.frontX0 - bleedMm, y: st - bleedMm },
      { x: m.frontX0 - bleedMm, y: -bleedMm },
      { x: m.rightGussetX0 + bleedMm, y: -bleedMm },
      { x: m.rightGussetX0 + bleedMm, y: st - bleedMm },
      { x: m.backX0 - bleedMm, y: st - bleedMm },
      { x: m.backX0 - bleedMm, y: -bleedMm },
      { x: FW + bleedMm, y: -bleedMm },
      { x: FW + bleedMm, y: H + bleedMm },
      { x: m.rightGussetX0 + bleedMm, y: H + bleedMm },
      { x: m.rightGussetX0 + bleedMm, y: FH + bleedMm },
      { x: m.frontX0 - bleedMm, y: FH + bleedMm },
      { x: m.frontX0 - bleedMm, y: H + bleedMm },
      { x: -bleedMm, y: H + bleedMm },
    ];

    const creaseSegments: DielineSegment[] = [
      { x1: m.frontX0, y1: st, x2: m.frontX0, y2: H },
      { x1: m.rightGussetX0, y1: st, x2: m.rightGussetX0, y2: H },
      { x1: m.backX0, y1: st, x2: m.backX0, y2: H },
      { x1: m.frontX0, y1: H, x2: m.rightGussetX0, y2: H },
    ];

    const fineCreaseSegments: DielineSegment[] = [
      { x1: G * 0.5, y1: st, x2: G * 0.5, y2: H },
      { x1: 0, y1: yShoulder, x2: G * 0.5, y2: st },
      { x1: G, y1: yShoulder, x2: G * 0.5, y2: st },
      { x1: m.rightGussetX0 + G * 0.5, y1: st, x2: m.rightGussetX0 + G * 0.5, y2: H },
      { x1: m.rightGussetX0, y1: yShoulder, x2: m.rightGussetX0 + G * 0.5, y2: st },
      { x1: m.backX0, y1: yShoulder, x2: m.rightGussetX0 + G * 0.5, y2: st },
      { x1: m.frontX0, y1: yShoulder, x2: m.rightGussetX0, y2: yShoulder },
      { x1: m.backX0, y1: yShoulder, x2: FW, y2: yShoulder },
      { x1: m.frontX0, y1: H, x2: m.frontX0 + G * 0.5, y2: H + G * 0.5 },
      { x1: m.frontX0, y1: FH, x2: m.frontX0 + G * 0.5, y2: H + G * 0.5 },
      { x1: m.rightGussetX0, y1: H, x2: m.rightGussetX0 - G * 0.5, y2: H + G * 0.5 },
      { x1: m.rightGussetX0, y1: FH, x2: m.rightGussetX0 - G * 0.5, y2: H + G * 0.5 },
      { x1: m.frontX0 + G * 0.5, y1: H + G * 0.5, x2: m.rightGussetX0 - G * 0.5, y2: H + G * 0.5 },
    ];

    const sealRects: DielineRect[] = [
      { x: m.frontX0, y: 0, width: W, height: st },
      { x: m.backX0, y: 0, width: W, height: st },
      { x: 0, y: H - sb, width: FW, height: sb },
      { x: m.frontX0, y: 0, width: sv, height: H },
      { x: m.rightGussetX0 - sv, y: 0, width: sv, height: H },
      { x: m.backX0, y: 0, width: sv, height: H },
      { x: FW - sv, y: 0, width: sv, height: H },
    ];

    const meta: CupsPouchesDielineMeta = {
      modelId: spec.id,
      part: 'label',
      reserveModelId: spec.id,
      templateCode: `${spec.weightLabel} · ${fmt(FW)}×${fmt(FH)} mm`,
      title: `Side-Gusset Coffee Bag — ${spec.weightLabel} (${W}×${H}×${G} mm)`,
      fileBaseName: `hypermockup-${spec.id}-${W}x${H}x${G}mm`,
      widthMm: FW,
      heightMm: FH,
      hasSleeve: false,
    };

    const gussetRot = G < 56 ? -90 : 0;
    const panelFont = clamp(7.2 * sc, 5.2, 10.5);
    const dimFont = clamp(5.2 * sc, 3.8, 7.6);
    const gussetFont = clamp(5.8 * sc, 4.2, 8.2);
    const gussetDimFont = clamp(4.5 * sc, 3.4, 6.4);

    return {
      meta,
      widthMm: FW,
      heightMm: FH,
      bleedMm,
      scale: sc,
      cutPolygons: [cutPoly],
      cutPolylines: [],
      bleedPolygons: [bleedPoly],
      creaseSegments,
      fineCreaseSegments,
      sealRects,
      sealPolygons: [],
      zipRects: [],
      guideArcs: [],
      guideCircles: [{ cx: valveCx, cy: valveCy, r: 10.5 }],
      guideCubicPaths: [],
      labels: [
        {
          text: 'LEFT GUSSET',
          dimText: `${fmt(G)}×${fmt(H - st)} mm`,
          x: G * 0.5,
          y: (yShoulder + H) * 0.5,
          fontSize: gussetFont,
          dimFontSize: gussetDimFont,
          rotateDeg: gussetRot,
        },
        {
          text: 'FRONT ↑',
          dimText: `${fmt(W)}×${fmt(H)} mm`,
          x: m.frontX0 + W * 0.5,
          y: (yShoulder + H) * 0.56,
          fontSize: panelFont,
          dimFontSize: dimFont,
        },
        {
          text: 'RIGHT GUSSET',
          dimText: `${fmt(G)}×${fmt(H - st)} mm`,
          x: m.rightGussetX0 + G * 0.5,
          y: (yShoulder + H) * 0.5,
          fontSize: gussetFont,
          dimFontSize: gussetDimFont,
          rotateDeg: gussetRot,
        },
        {
          text: 'BACK ↑',
          dimText: `${fmt(W)}×${fmt(H)} mm`,
          x: m.backX0 + W * 0.5,
          y: (yShoulder + H) * 0.56,
          fontSize: panelFont,
          dimFontSize: dimFont,
        },
        {
          text: 'BOTTOM',
          dimText: `${fmt(W)}×${fmt(G)} mm`,
          x: m.frontX0 + W * 0.5,
          y: H + G * 0.5,
          fontSize: clamp(6.0 * sc, 4.4, 8.6),
          dimFontSize: dimFont,
        },
        {
          text: 'VALVE Ø21',
          x: valveCx,
          y: valveCy,
          fontSize: clamp(3.4 * sc, 2.8, 4.8),
          dimFontSize: 2.8,
        },
      ],
      xChain: buildChainFromStops(FW, [m.frontX0, m.rightGussetX0, m.backX0]),
      // Bottom-up Y breakpoints: 0..G (Bottom), G..G+(H-yShoulder) (Main body), ..G+(H-st) (Shoulder), ..FH (Top fin)
      yChain: buildChainFromStops(FH, [G, FH - yShoulder, FH - st]),
      specLines: [
        `HyperMockup CAD Dieline (1:1 mm) | Side-Gusset Coffee Bag ${spec.weightLabel} (~${spec.volumeMl} mL)`,
        `Bag: ${W}×${H}×${G} mm | Blank: ${fmt(FW)}×${fmt(FH)} mm | Top Fin: ${fmt(st)} mm | Quad Seal: ${fmt(sv)} mm | Bot Seal: ${fmt(sb)} mm`,
        `Bleed: ${fmt(bleedMm)} mm | Degassing Valve Ref: Ø21 mm | RED=Cut GREEN=Fold/Crease BLUE=Bleed MAGENTA=Heat Seal`,
      ],
    };
  }

  // 8-Side Seal Flat-Bottom Aluminum Foil Zip Pouch
  const yZipTop = spec.zipFromTopMm - ZIP_HALF_BAND_MM;
  const yZipBot = spec.zipFromTopMm + ZIP_HALF_BAND_MM;
  const yNotch = spec.notchFromTopMm;

  const cutPoly: DielinePoint[] = [
    { x: 0, y: 0 },
    { x: FW, y: 0 },
    { x: FW, y: H },
    { x: m.rightGussetX0, y: H },
    { x: m.rightGussetX0, y: FH },
    { x: m.frontX0, y: FH },
    { x: m.frontX0, y: H },
    { x: 0, y: H },
  ];

  const bleedPoly: DielinePoint[] = [
    { x: -bleedMm, y: -bleedMm },
    { x: FW + bleedMm, y: -bleedMm },
    { x: FW + bleedMm, y: H + bleedMm },
    { x: m.rightGussetX0 + bleedMm, y: H + bleedMm },
    { x: m.rightGussetX0 + bleedMm, y: FH + bleedMm },
    { x: m.frontX0 - bleedMm, y: FH + bleedMm },
    { x: m.frontX0 - bleedMm, y: H + bleedMm },
    { x: -bleedMm, y: H + bleedMm },
  ];

  const cutPolylines: DielinePoint[][] = [
    [m.frontX0, 1],
    [m.rightGussetX0, -1],
    [m.backX0, 1],
    [FW, -1],
  ].map(([xEdge, dir]) => [
    { x: xEdge, y: yNotch - NOTCH_HALF_H_MM },
    { x: xEdge + dir * NOTCH_DEPTH_MM, y: yNotch },
    { x: xEdge, y: yNotch + NOTCH_HALF_H_MM },
  ]);

  const creaseSegments: DielineSegment[] = [
    { x1: m.frontX0, y1: 0, x2: m.frontX0, y2: H },
    { x1: m.rightGussetX0, y1: 0, x2: m.rightGussetX0, y2: H },
    { x1: m.backX0, y1: 0, x2: m.backX0, y2: H },
    { x1: m.frontX0, y1: H, x2: m.rightGussetX0, y2: H },
  ];

  const fineCreaseSegments: DielineSegment[] = [
    { x1: G * 0.5, y1: 0, x2: G * 0.5, y2: H },
    { x1: m.rightGussetX0 + G * 0.5, y1: 0, x2: m.rightGussetX0 + G * 0.5, y2: H },
    { x1: m.frontX0, y1: H, x2: m.frontX0 + G * 0.5, y2: H + G * 0.5 },
    { x1: m.frontX0, y1: FH, x2: m.frontX0 + G * 0.5, y2: H + G * 0.5 },
    { x1: m.rightGussetX0, y1: H, x2: m.rightGussetX0 - G * 0.5, y2: H + G * 0.5 },
    { x1: m.rightGussetX0, y1: FH, x2: m.rightGussetX0 - G * 0.5, y2: H + G * 0.5 },
    { x1: m.frontX0 + G * 0.5, y1: H + G * 0.5, x2: m.rightGussetX0 - G * 0.5, y2: H + G * 0.5 },
  ];

  const sealRects: DielineRect[] = [
    { x: 0, y: 0, width: FW, height: st },
    { x: 0, y: H - sb, width: FW, height: sb },
    { x: m.frontX0, y: 0, width: sv, height: H },
    { x: m.rightGussetX0 - sv, y: 0, width: sv, height: H },
    { x: m.backX0, y: 0, width: sv, height: H },
    { x: FW - sv, y: 0, width: sv, height: H },
  ];

  const zipRects: DielineRect[] = [
    { x: m.frontX0 + sv, y: yZipTop, width: W - 2 * sv, height: yZipBot - yZipTop },
    { x: m.backX0 + sv, y: yZipTop, width: W - 2 * sv, height: yZipBot - yZipTop },
  ];

  const meta: CupsPouchesDielineMeta = {
    modelId: spec.id,
    part: 'label',
    reserveModelId: spec.id,
    templateCode: `${spec.weightLabel} · ${fmt(FW)}×${fmt(FH)} mm`,
    title: `8-Side Seal Zip Pouch — ${spec.weightLabel} (${W}×${H}×${G} mm)`,
    fileBaseName: `hypermockup-${spec.id}-${W}x${H}x${G}mm`,
    widthMm: FW,
    heightMm: FH,
    hasSleeve: false,
  };

  const panelFont = clamp(7.8 * sc, 5.4, 11.0);
  const dimFont = clamp(5.6 * sc, 4.0, 8.0);
  const gussetFont = clamp(6.0 * sc, 4.4, 8.6);
  const gussetDimFont = clamp(4.6 * sc, 3.4, 6.6);
  const gussetRot = G < 72 ? -90 : 0;

  return {
    meta,
    widthMm: FW,
    heightMm: FH,
    bleedMm,
    scale: sc,
    cutPolygons: [cutPoly],
    cutPolylines,
    bleedPolygons: [bleedPoly],
    creaseSegments,
    fineCreaseSegments,
    sealRects,
    sealPolygons: [],
    zipRects,
    guideArcs: [],
    guideCircles: [],
    guideCubicPaths: [],
    labels: [
      {
        text: 'LEFT GUSSET',
        dimText: `${fmt(G)}×${fmt(H)} mm`,
        x: G * 0.5,
        y: (yZipBot + H) * 0.52,
        fontSize: gussetFont,
        dimFontSize: gussetDimFont,
        rotateDeg: gussetRot,
      },
      {
        text: 'FRONT ↑',
        dimText: `${fmt(W)}×${fmt(H)} mm`,
        x: m.frontX0 + W * 0.5,
        y: (yZipBot + H) * 0.52,
        fontSize: panelFont,
        dimFontSize: dimFont,
      },
      {
        text: 'RIGHT GUSSET',
        dimText: `${fmt(G)}×${fmt(H)} mm`,
        x: m.rightGussetX0 + G * 0.5,
        y: (yZipBot + H) * 0.52,
        fontSize: gussetFont,
        dimFontSize: gussetDimFont,
        rotateDeg: gussetRot,
      },
      {
        text: 'BACK ↑',
        dimText: `${fmt(W)}×${fmt(H)} mm`,
        x: m.backX0 + W * 0.5,
        y: (yZipBot + H) * 0.52,
        fontSize: panelFont,
        dimFontSize: dimFont,
      },
      {
        text: 'BOTTOM',
        dimText: `${fmt(W)}×${fmt(G)} mm`,
        x: m.frontX0 + W * 0.5,
        y: H + G * 0.5,
        fontSize: clamp(6.4 * sc, 4.6, 9.0),
        dimFontSize: dimFont,
      },
      {
        text: 'ZIPPER TRACK',
        x: m.frontX0 + W * 0.5,
        y: spec.zipFromTopMm,
        fontSize: clamp(3.6 * sc, 2.8, 5.0),
        dimFontSize: 2.8,
      },
    ],
    xChain: buildChainFromStops(FW, [m.frontX0, m.rightGussetX0, m.backX0]),
    yChain: buildChainFromStops(FH, [G]),
    specLines: [
      `HyperMockup CAD Dieline (1:1 mm) | 8-Side Seal Zip Pouch ${spec.weightLabel} (~${spec.volumeMl} mL)`,
      `Pouch: ${W}×${H}×${G} mm | Blank: ${fmt(FW)}×${fmt(FH)} mm | Top Seal: ${fmt(st)} mm | Zip: ${fmt(spec.zipFromTopMm)} mm | Notch: ${fmt(yNotch)} mm | Side/Bot Seal: ${fmt(sv)}/${fmt(sb)} mm`,
      `Bleed: ${fmt(bleedMm)} mm | RED=Cut & Tear Notches GREEN=Fold/Crease BLUE=Bleed MAGENTA=Heat Seal & Zipper`,
    ],
  };
}

// ---------------------------------------------------------------------------
// 4. TETRA PRISMA ASEPTIC CARTONS (330 mL / 500 mL / 1000 mL)
// ---------------------------------------------------------------------------

function buildDreamCapFlangePath(offsetX: number, topYFromDlTop: (yDl: number) => number, yBase: number): DielineCubicPath {
  const x = (dx: number) => offsetX + dx;
  const y = (dy: number) => topYFromDlTop(yBase + dy);
  // Exact cubic Bézier contour shared by DreamCap 26 Pro PLH25 HoE on 330mL & 500mL (shifted cleanly to cap origin)
  const pts: ReadonlyArray<[number, number, number, number, number, number, number, number]> = [
    [8.15, 0.0, 8.95, -0.55, 9.7, -1.17, 10.4, -1.85],
    [10.4, -1.85, 14.12, -5.45, 16.3, -10.34, 16.49, -15.52],
    [16.49, -15.52, 16.51, -16.15, 16.48, -16.78, 16.41, -17.39],
    [16.41, -17.39, 15.45, -25.37, 10.52, -32.32, 3.31, -35.87],
    [3.31, -35.87, 1.22, -36.89, -1.22, -36.89, -3.31, -35.87],
    [-3.31, -35.87, -10.52, -32.32, -15.45, -25.37, -16.41, -17.39],
    [-16.41, -17.39, -16.49, -16.78, -16.51, -16.15, -16.49, -15.52],
    [-16.49, -15.52, -16.3, -10.34, -14.12, -5.45, -10.4, -1.85],
    [-10.4, -1.85, -9.7, -1.17, -8.95, -0.55, -8.15, 0.0],
  ];
  return {
    closed: true,
    segments: pts.map(([x0, y0, cx1, cy1, cx2, cy2, x1, y1]) => ({
      x0: x(x0),
      y0: y(y0),
      cx1: x(cx1),
      cy1: y(cy1),
      cx2: x(cx2),
      cy2: y(cy2),
      x1: x(x1),
      y1: y(y1),
    })),
  };
}

function buildTetraPrismaDieline(
  modelId: 'tetra-prisma-330ml' | 'tetra-prisma-500ml' | 'tetra-prisma-1000ml',
): CupsPouchesDielineDocument {
  const bleedMm = DEFAULT_BLEED_MM;

  if (modelId === 'tetra-prisma-330ml') {
    const W = 202;
    const H = 190;
    const perim = 196;
    const sc = clamp(Math.max(W, H) / 380, 0.5, 1.8);
    const Y = (yDl: number) => H - yDl;
    const S_C1 = 27.75;
    const S_C2 = 76.25;
    const S_C3 = 125.75;
    const S_C4 = 174.25;
    const chamfer = 12.375;

    const creaseSegments: DielineSegment[] = [
      { x1: 0, y1: Y(182), x2: perim, y2: Y(182) },
      { x1: 0, y1: Y(157.75), x2: perim, y2: Y(157.75) },
      { x1: 0, y1: Y(32.25), x2: perim, y2: Y(32.25) },
      { x1: 0, y1: Y(8), x2: perim, y2: Y(8) },
      { x1: 27.75, y1: Y(32.25), x2: 52.0, y2: Y(8) },
      { x1: 76.25, y1: Y(32.25), x2: 52.0, y2: Y(8) },
      { x1: 125.75, y1: Y(32.25), x2: 150.0, y2: Y(8) },
      { x1: 174.25, y1: Y(32.25), x2: 150.0, y2: Y(8) },
    ];
    for (const sC of [S_C1, S_C2, S_C3, S_C4]) {
      const sL = sC - chamfer;
      const sR = sC + chamfer;
      creaseSegments.push(
        { x1: sL, y1: Y(62.25), x2: sL, y2: Y(127.75) },
        { x1: sR, y1: Y(62.25), x2: sR, y2: Y(127.75) },
        { x1: sC, y1: Y(32.25), x2: sL, y2: Y(62.25) },
        { x1: sC, y1: Y(32.25), x2: sR, y2: Y(62.25) },
        { x1: sC, y1: Y(157.75), x2: sL, y2: Y(127.75) },
        { x1: sC, y1: Y(157.75), x2: sR, y2: Y(127.75) },
      );
    }

    const meta: CupsPouchesDielineMeta = {
      modelId,
      part: 'label',
      reserveModelId: modelId,
      templateCode: `Keyline 1706 · ${W}×${H} mm`,
      title: 'Tetra Prisma 330 mL Square (DreamCap 26 Pro · Keyline 1706)',
      fileBaseName: `hypermockup-${modelId}-${W}x${H}mm`,
      widthMm: W,
      heightMm: H,
      hasSleeve: false,
    };

    return {
      meta,
      widthMm: W,
      heightMm: H,
      bleedMm,
      scale: sc,
      cutPolygons: [[
        { x: 0, y: 0 },
        { x: W, y: 0 },
        { x: W, y: H },
        { x: 0, y: H },
      ]],
      cutPolylines: [],
      bleedPolygons: [[
        { x: -bleedMm, y: -bleedMm },
        { x: W + bleedMm, y: -bleedMm },
        { x: W + bleedMm, y: H + bleedMm },
        { x: -bleedMm, y: H + bleedMm },
      ]],
      creaseSegments,
      fineCreaseSegments: [],
      sealRects: [{ x: perim, y: 0, width: W - perim, height: H }],
      sealPolygons: [
        [
          { x: 27.75, y: Y(157.75) },
          { x: 52.0, y: Y(182.0) },
          { x: 76.25, y: Y(157.75) },
          { x: 52.0, y: Y(133.5) },
        ],
        [
          { x: 125.75, y: Y(157.75) },
          { x: 150.0, y: Y(182.0) },
          { x: 174.25, y: Y(157.75) },
          { x: 150.0, y: Y(133.5) },
        ],
      ],
      zipRects: [],
      guideArcs: [],
      guideCircles: [{ cx: 101, cy: Y(166.5), r: 12.5 }],
      guideCubicPaths: [buildDreamCapFlangePath(101, Y, 182)],
      labels: [
        { text: 'P1 BACK', x: 7.7, y: Y(95), fontSize: 3.6, dimFontSize: 2.8, rotateDeg: -90 },
        { text: 'P2 LEFT', dimText: '48.5 mm', x: 52, y: Y(95), fontSize: 4.5, dimFontSize: 3.4 },
        { text: 'P3 FRONT ↑', dimText: '49.5 mm', x: 101, y: Y(95), fontSize: 5.0, dimFontSize: 3.6 },
        { text: 'P4 RIGHT', dimText: '48.5 mm', x: 150, y: Y(95), fontSize: 4.5, dimFontSize: 3.4 },
        { text: 'P5', x: 191.3, y: Y(95), fontSize: 3.4, dimFontSize: 2.8, rotateDeg: -90 },
        { text: 'CAP Ø25', x: 101, y: Y(166.5), fontSize: 3.2, dimFontSize: 2.6 },
      ],
      xChain: buildChainFromStops(W, [S_C1, S_C2, S_C3, S_C4, perim]),
      yChain: buildChainFromStops(H, [32.25, 62.25, 127.75, 157.75]),
      specLines: [
        'HyperMockup CAD Dieline (1:1 mm) | Tetra Prisma 330 mL Square (Keyline 1706 · PLH25 HoE)',
        'Carton: 49.5×48.5×124.6 mm (Waist 60.7×59.5 mm) | Keyline: 202×190 mm | Perim: 196 mm | Seam: 6 mm | Cap: Ø25 mm',
        `Bleed: ${fmt(bleedMm)} mm | RED=Cut GREEN=Crease BLUE=Bleed MAGENTA=Overlap Seal, Ears & DreamCap 26 Pro`,
      ],
    };
  }

  if (modelId === 'tetra-prisma-500ml') {
    const W = 227;
    const H = 216;
    const perim = 221;
    const sc = clamp(Math.max(W, H) / 380, 0.55, 1.8);
    const Y = (yDl: number) => H - yDl;
    const S_C1 = 31.54;
    const S_C2 = 85.03;
    const S_C3 = 142.03;
    const S_C4 = 195.53;
    const S_LEFT = 58.29;
    const S_RIGHT = 168.78;
    const chamfer = 12.75;
    const yBotFin = 8.05;
    const yBase = 33.9;
    const yOctBot = 68.89;
    const yOctTop = 137.78;
    const yShFront = 177.78;
    const yShBack = 184.38;
    const yTopSeal = 208.02;

    const creaseSegments: DielineSegment[] = [
      { x1: 0, y1: Y(yTopSeal), x2: perim, y2: Y(yTopSeal) },
      { x1: 0, y1: Y(yShBack), x2: S_C1, y2: Y(yShBack) },
      { x1: S_C1, y1: Y(yShBack), x2: S_C2, y2: Y(yShFront) },
      { x1: S_C2, y1: Y(yShFront), x2: S_C3, y2: Y(yShFront) },
      { x1: S_C3, y1: Y(yShFront), x2: S_C4, y2: Y(yShBack) },
      { x1: S_C4, y1: Y(yShBack), x2: perim, y2: Y(yShBack) },
      { x1: 0, y1: Y(yBase), x2: perim, y2: Y(yBase) },
      { x1: 0, y1: Y(yBotFin), x2: perim, y2: Y(yBotFin) },
      { x1: S_C1, y1: Y(yBase), x2: S_LEFT, y2: Y(yBotFin) },
      { x1: S_C2, y1: Y(yBase), x2: S_LEFT, y2: Y(yBotFin) },
      { x1: S_C3, y1: Y(yBase), x2: S_RIGHT, y2: Y(yBotFin) },
      { x1: S_C4, y1: Y(yBase), x2: S_RIGHT, y2: Y(yBotFin) },
    ];
    for (const [sC, yTopC] of [
      [S_C1, yShBack],
      [S_C2, yShFront],
      [S_C3, yShFront],
      [S_C4, yShBack],
    ] as const) {
      const sL = sC - chamfer;
      const sR = sC + chamfer;
      creaseSegments.push(
        { x1: sL, y1: Y(yOctBot), x2: sL, y2: Y(yOctTop) },
        { x1: sR, y1: Y(yOctBot), x2: sR, y2: Y(yOctTop) },
        { x1: sC, y1: Y(yBase), x2: sL, y2: Y(yOctBot) },
        { x1: sC, y1: Y(yBase), x2: sR, y2: Y(yOctBot) },
        { x1: sC, y1: Y(yTopC), x2: sL, y2: Y(yOctTop) },
        { x1: sC, y1: Y(yTopC), x2: sR, y2: Y(yOctTop) },
      );
    }

    const meta: CupsPouchesDielineMeta = {
      modelId,
      part: 'label',
      reserveModelId: modelId,
      templateCode: `Keyline 1945 · ${W}×${H} mm`,
      title: 'Tetra Prisma 500 mL Edge (DreamCap 26 Pro · Keyline 1945)',
      fileBaseName: `hypermockup-${modelId}-${W}x${H}mm`,
      widthMm: W,
      heightMm: H,
      hasSleeve: false,
    };

    return {
      meta,
      widthMm: W,
      heightMm: H,
      bleedMm,
      scale: sc,
      cutPolygons: [[
        { x: 0, y: 0 },
        { x: W, y: 0 },
        { x: W, y: H },
        { x: 0, y: H },
      ]],
      cutPolylines: [],
      bleedPolygons: [[
        { x: -bleedMm, y: -bleedMm },
        { x: W + bleedMm, y: -bleedMm },
        { x: W + bleedMm, y: H + bleedMm },
        { x: -bleedMm, y: H + bleedMm },
      ]],
      creaseSegments,
      fineCreaseSegments: [],
      sealRects: [{ x: perim, y: 0, width: W - perim, height: H }],
      sealPolygons: [
        [
          { x: 31.51, y: Y(184.37) },
          { x: 58.29, y: Y(208.02) },
          { x: 84.93, y: Y(177.68) },
          { x: 51.66, y: Y(154.91) },
          { x: 43.78, y: Y(155.92) },
          { x: 44.88, y: Y(164.81) },
        ],
        [
          { x: 142.0, y: Y(177.68) },
          { x: 168.78, y: Y(208.02) },
          { x: 195.51, y: Y(184.37) },
          { x: 182.13, y: Y(164.81) },
          { x: 183.23, y: Y(155.92) },
          { x: 175.27, y: Y(154.91) },
        ],
      ],
      zipRects: [],
      guideArcs: [],
      guideCircles: [{ cx: 113.54, cy: Y(186.54), r: 12.5 }],
      guideCubicPaths: [buildDreamCapFlangePath(113.54, Y, 202.04)],
      labels: [
        { text: 'P1 BACK', x: 9.4, y: Y(103.3), fontSize: 4.0, dimFontSize: 3.0, rotateDeg: -90 },
        { text: 'P2 LEFT', dimText: '53.5 mm', x: S_LEFT, y: Y(103.3), fontSize: 4.8, dimFontSize: 3.6 },
        { text: 'P3 FRONT ↑', dimText: '57.0 mm', x: 113.54, y: Y(103.3), fontSize: 5.4, dimFontSize: 3.8 },
        { text: 'P4 RIGHT', dimText: '53.5 mm', x: S_RIGHT, y: Y(103.3), fontSize: 4.8, dimFontSize: 3.6 },
        { text: 'P5', x: 214.6, y: Y(103.3), fontSize: 3.6, dimFontSize: 3.0, rotateDeg: -90 },
        { text: 'CAP Ø25', x: 113.54, y: Y(186.54), fontSize: 3.4, dimFontSize: 2.8 },
      ],
      xChain: buildChainFromStops(W, [S_C1, S_C2, S_C3, S_C4, perim]),
      yChain: buildChainFromStops(H, [yBase, yOctBot, yOctTop, yShFront]),
      specLines: [
        'HyperMockup CAD Dieline (1:1 mm) | Tetra Prisma 500 mL Edge (Keyline 1945 · Sloped Top · PLH25 HoE)',
        'Carton: 57.0×53.5×149.8 mm (Waist 67.9×64.9 mm) | Keyline: 227×216 mm | Perim: 221 mm | Seam: 6 mm | Cap: Ø25 mm',
        `Bleed: ${fmt(bleedMm)} mm | RED=Cut GREEN=Crease BLUE=Bleed MAGENTA=Overlap Seal, Ears & DreamCap 26 Pro`,
      ],
    };
  }

  // tetra-prisma-1000ml
  const W = 260;
  const H = 305;
  const perim = 253;
  const sc = clamp(Math.max(W, H) / 380, 0.65, 2.0);
  const Y = (yDl: number) => H - yDl;
  const S_C1 = 36.375;
  const S_C2 = 97.125;
  const S_C3 = 162.875;
  const S_C4 = 223.625;
  const chamfer = 15.5;
  const yBotFin = 8.0;
  const yBase = 38.38;
  const yOctBot = 78.38;
  const yOctTop = 226.63;
  const ySaddle = 261.0;
  const yShoulder = 266.63;
  const yCap = 279.0;
  const yTopSeal = 297.0;

  const creaseSegments: DielineSegment[] = [
    { x1: 0, y1: Y(yTopSeal), x2: perim, y2: Y(yTopSeal) },
    { x1: 0, y1: Y(yShoulder), x2: S_C2, y2: Y(yShoulder) },
    { x1: S_C3, y1: Y(yShoulder), x2: perim, y2: Y(yShoulder) },
    { x1: 0, y1: Y(yBase), x2: perim, y2: Y(yBase) },
    { x1: 0, y1: Y(yBotFin), x2: perim, y2: Y(yBotFin) },
    { x1: S_C2, y1: Y(yShoulder), x2: 109.75, y2: Y(ySaddle) },
    { x1: 109.75, y1: Y(ySaddle), x2: 150.25, y2: Y(ySaddle) },
    { x1: 150.25, y1: Y(ySaddle), x2: S_C3, y2: Y(yShoulder) },
    { x1: 109.75, y1: Y(ySaddle), x2: 104.5, y2: Y(yTopSeal) },
    { x1: 150.25, y1: Y(ySaddle), x2: 155.5, y2: Y(yTopSeal) },
    { x1: S_C1, y1: Y(yBase), x2: 66.75, y2: Y(yBotFin) },
    { x1: S_C2, y1: Y(yBase), x2: 66.75, y2: Y(yBotFin) },
    { x1: S_C3, y1: Y(yBase), x2: 193.25, y2: Y(yBotFin) },
    { x1: S_C4, y1: Y(yBase), x2: 193.25, y2: Y(yBotFin) },
  ];
  for (const sC of [S_C1, S_C2, S_C3, S_C4]) {
    const sL = sC - chamfer;
    const sR = sC + chamfer;
    creaseSegments.push(
      { x1: sL, y1: Y(yOctBot), x2: sL, y2: Y(yOctTop) },
      { x1: sR, y1: Y(yOctBot), x2: sR, y2: Y(yOctTop) },
      { x1: sC, y1: Y(yBase), x2: sL, y2: Y(yOctBot) },
      { x1: sC, y1: Y(yBase), x2: sR, y2: Y(yOctBot) },
      { x1: sC, y1: Y(yShoulder), x2: sL, y2: Y(yOctTop) },
      { x1: sC, y1: Y(yShoulder), x2: sR, y2: Y(yOctTop) },
    );
  }

  const meta: CupsPouchesDielineMeta = {
    modelId,
    part: 'label',
    reserveModelId: modelId,
    templateCode: `Keyline 1353 · ${W}×${H} mm`,
    title: 'Tetra Prisma 1 L Square (HeliCap 26 Pro · Keyline 1353)',
    fileBaseName: `hypermockup-${modelId}-${W}x${H}mm`,
    widthMm: W,
    heightMm: H,
    hasSleeve: false,
  };

  return {
    meta,
    widthMm: W,
    heightMm: H,
    bleedMm,
    scale: sc,
    cutPolygons: [[
      { x: 0, y: 0 },
      { x: W, y: 0 },
      { x: W, y: H },
      { x: 0, y: H },
    ]],
    cutPolylines: [],
    bleedPolygons: [[
      { x: -bleedMm, y: -bleedMm },
      { x: W + bleedMm, y: -bleedMm },
      { x: W + bleedMm, y: H + bleedMm },
      { x: -bleedMm, y: H + bleedMm },
    ]],
    creaseSegments,
    fineCreaseSegments: [],
    sealRects: [{ x: perim, y: 0, width: W - perim, height: H }],
    sealPolygons: [
      [
        { x: 36.38, y: Y(266.63) },
        { x: 66.75, y: Y(297.0) },
        { x: 97.13, y: Y(266.63) },
        { x: 66.75, y: Y(236.25) },
      ],
      [
        { x: 162.88, y: Y(266.63) },
        { x: 193.25, y: Y(297.0) },
        { x: 223.63, y: Y(266.63) },
        { x: 193.25, y: Y(236.25) },
      ],
    ],
    zipRects: [],
    guideArcs: [],
    guideCircles: [
      { cx: 130, cy: Y(yCap), r: 14.8 },
      { cx: 130, cy: Y(yCap), r: 12.5 },
    ],
    guideCubicPaths: [],
    labels: [
      { text: 'P1 BACK', x: 10.4, y: Y(152.5), fontSize: 4.8, dimFontSize: 3.4, rotateDeg: -90 },
      { text: 'P2 LEFT', dimText: '60.8 mm', x: 66.75, y: Y(152.5), fontSize: 5.6, dimFontSize: 4.2 },
      { text: 'P3 FRONT ↑', dimText: '65.8 mm', x: 130, y: Y(152.5), fontSize: 6.4, dimFontSize: 4.5 },
      { text: 'P4 RIGHT', dimText: '60.8 mm', x: 193.25, y: Y(152.5), fontSize: 5.6, dimFontSize: 4.2 },
      { text: 'P5', x: 246, y: Y(152.5), fontSize: 4.2, dimFontSize: 3.4, rotateDeg: -90 },
      { text: 'CAP Ø25', x: 130, y: Y(yCap), fontSize: 3.8, dimFontSize: 3.0 },
    ],
    xChain: buildChainFromStops(W, [S_C1, S_C2, S_C3, S_C4, perim]),
    yChain: buildChainFromStops(H, [yBase, yOctBot, yOctTop, yShoulder]),
    specLines: [
      'HyperMockup CAD Dieline (1:1 mm) | Tetra Prisma 1000 mL Square (Keyline 1353 · HeliCap 26 Pro)',
      'Carton: 65.8×60.8×227.2 mm (Waist 79.0×74.5 mm) | Keyline: 260×305 mm | Perim: 253 mm | Seam: 7 mm | Cap: Ø25 mm',
      `Bleed: ${fmt(bleedMm)} mm | RED=Cut GREEN=Crease BLUE=Bleed MAGENTA=Overlap Seal, Ears & HeliCap 26 Pro`,
    ],
  };
}

// ---------------------------------------------------------------------------
// PUBLIC RESOLVER
// ---------------------------------------------------------------------------

export function buildCupsPouchesDielineDocument(
  modelId: string,
  part: CupsPouchesDielinePart = 'label',
): CupsPouchesDielineDocument | null {
  const cupSpec = getPaperCupSpec(modelId);
  if (cupSpec) return buildPaperCupDieline(cupSpec, part);

  const pouchSpec = getBoxPouchSpec(modelId);
  if (pouchSpec) return buildBoxPouchDieline(pouchSpec);

  if (modelId === STICK_PACK_SPEC.id) {
    return buildStickPackDieline();
  }

  if (
    modelId === 'tetra-prisma-330ml' ||
    modelId === 'tetra-prisma-500ml' ||
    modelId === 'tetra-prisma-1000ml'
  ) {
    return buildTetraPrismaDieline(modelId);
  }

  return null;
}

export function getCupsPouchesDielineMeta(
  modelId: string,
  part: CupsPouchesDielinePart = 'label',
): CupsPouchesDielineMeta | null {
  return buildCupsPouchesDielineDocument(modelId, part)?.meta ?? null;
}

export function canExportCupsPouchesDieline(modelId: string): boolean {
  return getCupsPouchesDielineMeta(modelId, 'label') !== null;
}

// ---------------------------------------------------------------------------
// EXPORTER 1: 1:1 MILLIMETRE SVG (Adobe Illustrator / Inkscape / CorelDRAW)
// ---------------------------------------------------------------------------

function conicalFanSvgPath(fan: DielineConicalFanShape, ox: number, oy: number): string {
  const tl = conicalPoint(fan.cx, fan.cy, fan.rOut, -fan.halfOutRad);
  const tr = conicalPoint(fan.cx, fan.cy, fan.rOut, fan.halfOutRad);
  const br = conicalPoint(fan.cx, fan.cy, fan.rIn, fan.halfInRad);
  const bl = conicalPoint(fan.cx, fan.cy, fan.rIn, -fan.halfInRad);
  const rO = fmtExact(fan.rOut);
  const rI = fmtExact(fan.rIn);
  return [
    `M${fmtExact(ox + tl.x)} ${fmtExact(oy + tl.y)}`,
    `A${rO} ${rO} 0 0 1 ${fmtExact(ox + tr.x)} ${fmtExact(oy + tr.y)}`,
    `L${fmtExact(ox + br.x)} ${fmtExact(oy + br.y)}`,
    `A${rI} ${rI} 0 0 0 ${fmtExact(ox + bl.x)} ${fmtExact(oy + bl.y)}`,
    'Z',
  ].join(' ');
}

function polygonSvgPath(pts: readonly DielinePoint[], ox: number, oy: number, close = true): string {
  const head = pts
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${fmtExact(ox + p.x)} ${fmtExact(oy + p.y)}`)
    .join(' ');
  return close ? `${head} Z` : head;
}

function cubicPathSvgD(path: DielineCubicPath, ox: number, oy: number): string {
  if (path.segments.length === 0) return '';
  const first = path.segments[0];
  const parts = [`M${fmtExact(ox + first.x0)} ${fmtExact(oy + first.y0)}`];
  for (const s of path.segments) {
    parts.push(
      `C${fmtExact(ox + s.cx1)} ${fmtExact(oy + s.cy1)} ${fmtExact(ox + s.cx2)} ${fmtExact(oy + s.cy2)} ${fmtExact(ox + s.x1)} ${fmtExact(oy + s.y1)}`,
    );
  }
  if (path.closed) parts.push('Z');
  return parts.join(' ');
}

export function exportCupsPouchesDielineSvg(doc: CupsPouchesDielineDocument): string {
  const sc = doc.scale;
  const bleed = doc.bleedMm;
  const bw = doc.widthMm;
  const bh = doc.heightMm;

  const hasXChain = doc.xChain.length > 1;
  const hasYChain = doc.yChain.length > 1;
  const marginLeft = Math.round((hasYChain ? 32 : 22) * sc);
  const marginTop = Math.round((hasXChain ? 30 : 20) * sc);
  const marginRight = Math.max(14, bleed + Math.round(10 * sc));
  const footerHeight = Math.round(28 * sc);
  const marginBottom = Math.max(12, bleed + 8) + footerHeight;

  const sheetW = bw + marginLeft + marginRight;
  const sheetH = bh + marginTop + marginBottom;

  const cutStroke = fmtExact(clamp(0.55 * sc, 0.4, 1.0));
  const creaseStroke = fmtExact(clamp(0.48 * sc, 0.35, 0.9));
  const fineCreaseStroke = fmtExact(clamp(0.36 * sc, 0.28, 0.72));
  const guideStroke = fmtExact(clamp(0.4 * sc, 0.3, 0.78));
  const bleedStroke = fmtExact(clamp(0.38 * sc, 0.3, 0.75));
  const dimStroke = fmtExact(clamp(0.36 * sc, 0.28, 0.72));

  // Optional subtle UV artwork bounding frame (helps designers drop conical cup artwork into 1:1 UV frame)
  const artworkFrameLayer = doc.showArtworkFrameBox
    ? `  <g id="ArtworkFrame" fill="none" stroke="#94a3b8" stroke-width="${fmtExact(clamp(0.3 * sc, 0.25, 0.6))}" stroke-dasharray="${fmt(2.0 * sc)} ${fmt(2.0 * sc)}">
    <rect x="${fmtExact(marginLeft)}" y="${fmtExact(marginTop)}" width="${fmtExact(bw)}" height="${fmtExact(bh)}"/>
  </g>`
    : '';

  // Bleed layer
  const bleedElems: string[] = [];
  if (doc.bleedConicalFan) {
    bleedElems.push(`    <path d="${conicalFanSvgPath(doc.bleedConicalFan, marginLeft, marginTop)}"/>`);
  }
  for (const poly of doc.bleedPolygons) {
    bleedElems.push(`    <path d="${polygonSvgPath(poly, marginLeft, marginTop, true)}"/>`);
  }
  const bleedLayer = bleedElems.length
    ? `  <g id="Bleed" fill="none" stroke="#2563eb" stroke-width="${bleedStroke}" stroke-dasharray="${fmt(2.6 * sc)} ${fmt(2 * sc)}">
${bleedElems.join('\n')}
  </g>`
    : '';

  // Technical seal / zipper / cap / lid-safe guide layer
  const guideElems: string[] = [];
  for (const r of doc.sealRects) {
    guideElems.push(
      `    <rect x="${fmtExact(marginLeft + r.x)}" y="${fmtExact(marginTop + r.y)}" width="${fmtExact(r.width)}" height="${fmtExact(r.height)}" fill="#db2777" fill-opacity="0.06" stroke="#db2777" stroke-opacity="0.52" stroke-width="${guideStroke}" stroke-dasharray="${fmt(2.4 * sc)} ${fmt(1.8 * sc)}"/>`,
    );
  }
  for (const poly of doc.sealPolygons) {
    guideElems.push(
      `    <path d="${polygonSvgPath(poly, marginLeft, marginTop, true)}" fill="#db2777" fill-opacity="0.06" stroke="#db2777" stroke-opacity="0.52" stroke-width="${guideStroke}" stroke-dasharray="${fmt(2.4 * sc)} ${fmt(1.8 * sc)}"/>`,
    );
  }
  for (const z of doc.zipRects) {
    guideElems.push(
      `    <rect x="${fmtExact(marginLeft + z.x)}" y="${fmtExact(marginTop + z.y)}" width="${fmtExact(z.width)}" height="${fmtExact(z.height)}" fill="#7c3aed" fill-opacity="0.10" stroke="#7c3aed" stroke-opacity="0.72" stroke-width="${guideStroke}" stroke-dasharray="${fmt(3.5 * sc)} ${fmt(2.0 * sc)}"/>`,
    );
  }
  for (const arc of doc.guideArcs) {
    const p1 = conicalPoint(arc.cx, arc.cy, arc.r, arc.startAngleFromUpRad);
    const p2 = conicalPoint(arc.cx, arc.cy, arc.r, arc.endAngleFromUpRad);
    const rStr = fmtExact(arc.r);
    guideElems.push(
      `    <path d="M${fmtExact(marginLeft + p1.x)} ${fmtExact(marginTop + p1.y)} A${rStr} ${rStr} 0 0 1 ${fmtExact(marginLeft + p2.x)} ${fmtExact(marginTop + p2.y)}" fill="none" stroke="#db2777" stroke-opacity="0.7" stroke-width="${guideStroke}" stroke-dasharray="${fmt(3.0 * sc)} ${fmt(2.2 * sc)}"/>`,
    );
  }
  for (const c of doc.guideCircles) {
    guideElems.push(
      `    <circle cx="${fmtExact(marginLeft + c.cx)}" cy="${fmtExact(marginTop + c.cy)}" r="${fmtExact(c.r)}" fill="#db2777" fill-opacity="0.07" stroke="#db2777" stroke-opacity="0.78" stroke-width="${guideStroke}" stroke-dasharray="${fmt(2.2 * sc)} ${fmt(1.6 * sc)}"/>`,
    );
  }
  for (const cp of doc.guideCubicPaths) {
    guideElems.push(
      `    <path d="${cubicPathSvgD(cp, marginLeft, marginTop)}" fill="#db2777" fill-opacity="0.07" stroke="#db2777" stroke-opacity="0.78" stroke-width="${guideStroke}"/>`,
    );
  }
  const guideLayer = guideElems.length
    ? `  <g id="SealGuides">
${guideElems.join('\n')}
  </g>`
    : '';

  // Cut layer
  const cutElems: string[] = [];
  if (doc.cutConicalFan) {
    cutElems.push(`    <path d="${conicalFanSvgPath(doc.cutConicalFan, marginLeft, marginTop)}"/>`);
  }
  for (const poly of doc.cutPolygons) {
    cutElems.push(`    <path d="${polygonSvgPath(poly, marginLeft, marginTop, true)}"/>`);
  }
  for (const line of doc.cutPolylines) {
    cutElems.push(`    <path d="${polygonSvgPath(line, marginLeft, marginTop, false)}"/>`);
  }

  // Crease layer
  const creaseElems: string[] = [];
  for (const s of doc.creaseSegments) {
    creaseElems.push(
      `    <line x1="${fmtExact(marginLeft + s.x1)}" y1="${fmtExact(marginTop + s.y1)}" x2="${fmtExact(marginLeft + s.x2)}" y2="${fmtExact(marginTop + s.y2)}"/>`,
    );
  }
  const fineCreaseElems: string[] = [];
  for (const s of doc.fineCreaseSegments) {
    fineCreaseElems.push(
      `    <line x1="${fmtExact(marginLeft + s.x1)}" y1="${fmtExact(marginTop + s.y1)}" x2="${fmtExact(marginLeft + s.x2)}" y2="${fmtExact(marginTop + s.y2)}"/>`,
    );
  }

  // Labels layer
  const labelElems = doc.labels.map((l) => {
    const cx = marginLeft + l.x;
    const cy = marginTop + l.y;
    const rot = l.rotateDeg ? ` transform="rotate(${fmt(l.rotateDeg)} ${fmtExact(cx)} ${fmtExact(cy)})"` : '';
    if (l.dimText) {
      const gap = l.fontSize * 0.64;
      return `    <g${rot}>
      <text x="${fmtExact(cx)}" y="${fmtExact(cy - gap * 0.68)}" font-size="${fmt(l.fontSize)}" font-weight="700" fill="#1e293b">${escapeXml(l.text)}</text>
      <text x="${fmtExact(cx)}" y="${fmtExact(cy + gap * 0.92)}" font-size="${fmt(l.dimFontSize)}" font-weight="600" fill="#0369a1">${escapeXml(l.dimText)}</text>
    </g>`;
    }
    return `    <text x="${fmtExact(cx)}" y="${fmtExact(cy)}" font-size="${fmt(l.fontSize)}" font-weight="700" fill="#475569"${rot}>${escapeXml(l.text)}</text>`;
  });

  // Dimensions & Spec Title Block
  const tick = 2.4 * sc;
  const extGap = Math.max(bleed + 2.5, 4 * sc);
  const dimFont = clamp(5.6 * sc, 4.0, 10.5);
  const chainFont = clamp(4.6 * sc, 3.4, 8.8);
  const baseSpecFont = clamp(4.2 * sc, 3.0, 7.6);

  const topChainY = marginTop - 10.2 * sc;
  const topTotalY = marginTop - (hasXChain ? 21.0 : 12.0) * sc;
  const leftChainX = marginLeft - 10.2 * sc;
  const leftTotalX = marginLeft - (hasYChain ? 21.0 : 12.0) * sc;

  const dimElems: string[] = [];
  const archTick = (x: number, y: number) =>
    `    <line x1="${fmtExact(x - tick * 0.75)}" y1="${fmtExact(y + tick * 0.75)}" x2="${fmtExact(x + tick * 0.75)}" y2="${fmtExact(y - tick * 0.75)}" stroke="#0f172a" stroke-width="${fmtExact(clamp(0.48 * sc, 0.36, 0.9))}"/>`;

  // Top Total Width
  dimElems.push(
    `    <line x1="${fmtExact(marginLeft)}" y1="${fmtExact(marginTop - extGap)}" x2="${fmtExact(marginLeft)}" y2="${fmtExact(topTotalY - tick)}" stroke-dasharray="1.5 1.2" opacity="0.65"/>`,
    `    <line x1="${fmtExact(marginLeft + bw)}" y1="${fmtExact(marginTop - extGap)}" x2="${fmtExact(marginLeft + bw)}" y2="${fmtExact(topTotalY - tick)}" stroke-dasharray="1.5 1.2" opacity="0.65"/>`,
    `    <line x1="${fmtExact(marginLeft)}" y1="${fmtExact(topTotalY)}" x2="${fmtExact(marginLeft + bw)}" y2="${fmtExact(topTotalY)}" stroke="#0f172a"/>`,
    archTick(marginLeft, topTotalY),
    archTick(marginLeft + bw, topTotalY),
    `    <text x="${fmtExact(marginLeft + bw * 0.5)}" y="${fmtExact(topTotalY - 2.3 * sc)}" stroke="none" fill="#0f172a" font-size="${fmt(dimFont)}" font-weight="700" text-anchor="middle">Total W: ${fmt(bw)} mm</text>`,
  );

  // Top X-chain
  if (hasXChain) {
    dimElems.push(
      `    <line x1="${fmtExact(marginLeft)}" y1="${fmtExact(topChainY)}" x2="${fmtExact(marginLeft + bw)}" y2="${fmtExact(topChainY)}" stroke="#0369a1"/>`,
    );
    for (const bx of [0, ...doc.xChain.map((s) => s.end)]) {
      const sx = marginLeft + bx;
      dimElems.push(
        `    <line x1="${fmtExact(sx)}" y1="${fmtExact(marginTop - extGap * 0.5)}" x2="${fmtExact(sx)}" y2="${fmtExact(topChainY - tick * 0.8)}" stroke="#64748b" stroke-dasharray="1.5 1.2" opacity="0.55"/>`,
        archTick(sx, topChainY),
      );
    }
    doc.xChain.forEach((seg, idx) => {
      const midX = marginLeft + (seg.start + seg.end) * 0.5;
      const stagger = seg.length < 24 * sc && idx % 2 === 1 ? -4.0 * sc : 0;
      dimElems.push(
        `    <text x="${fmtExact(midX)}" y="${fmtExact(topChainY - 2.1 * sc + stagger)}" stroke="none" fill="#0369a1" font-size="${fmt(chainFont)}" font-weight="600" text-anchor="middle">${fmt(seg.length)}</text>`,
      );
    });
  }

  // Left Total Height
  dimElems.push(
    `    <line x1="${fmtExact(marginLeft - extGap)}" y1="${fmtExact(marginTop)}" x2="${fmtExact(leftTotalX - tick)}" y2="${fmtExact(marginTop)}" stroke-dasharray="1.5 1.2" opacity="0.65"/>`,
    `    <line x1="${fmtExact(marginLeft - extGap)}" y1="${fmtExact(marginTop + bh)}" x2="${fmtExact(leftTotalX - tick)}" y2="${fmtExact(marginTop + bh)}" stroke-dasharray="1.5 1.2" opacity="0.65"/>`,
    `    <line x1="${fmtExact(leftTotalX)}" y1="${fmtExact(marginTop)}" x2="${fmtExact(leftTotalX)}" y2="${fmtExact(marginTop + bh)}" stroke="#0f172a"/>`,
    archTick(leftTotalX, marginTop),
    archTick(leftTotalX, marginTop + bh),
    `    <text x="${fmtExact(leftTotalX - 2.6 * sc)}" y="${fmtExact(marginTop + bh * 0.5)}" stroke="none" fill="#0f172a" font-size="${fmt(dimFont)}" font-weight="700" text-anchor="middle" transform="rotate(-90 ${fmtExact(leftTotalX - 2.6 * sc)} ${fmtExact(marginTop + bh * 0.5)})">Total H: ${fmt(bh)} mm</text>`,
  );

  // Left Y-chain
  if (hasYChain) {
    dimElems.push(
      `    <line x1="${fmtExact(leftChainX)}" y1="${fmtExact(marginTop)}" x2="${fmtExact(leftChainX)}" y2="${fmtExact(marginTop + bh)}" stroke="#0369a1"/>`,
    );
    for (const by of [0, ...doc.yChain.map((s) => s.end)]) {
      const sy = marginTop + (bh - by);
      dimElems.push(
        `    <line x1="${fmtExact(marginLeft - extGap * 0.5)}" y1="${fmtExact(sy)}" x2="${fmtExact(leftChainX - tick * 0.8)}" y2="${fmtExact(sy)}" stroke="#64748b" stroke-dasharray="1.5 1.2" opacity="0.55"/>`,
        archTick(leftChainX, sy),
      );
    }
    doc.yChain.forEach((seg, idx) => {
      const midY = marginTop + (bh - (seg.start + seg.end) * 0.5);
      const stagger = seg.length < 24 * sc && idx % 2 === 1 ? -4.0 * sc : 0;
      const tx = leftChainX - 2.1 * sc + stagger;
      dimElems.push(
        `    <text x="${fmtExact(tx)}" y="${fmtExact(midY)}" stroke="none" fill="#0369a1" font-size="${fmt(chainFont)}" font-weight="600" text-anchor="middle" transform="rotate(-90 ${fmtExact(tx)} ${fmtExact(midY)})">${fmt(seg.length)}</text>`,
      );
    });
  }

  // Footer specification title block
  const boxTop = marginTop + bh + Math.max(bleed + 6, 8 * sc);
  const boxH = 21 * sc;
  const boxW = Math.max(bw, 170 * sc, 118);
  const padX = 4.5 * sc;
  const maxSpecChars = Math.max(...doc.specLines.map((line) => line.length));
  const specFont = clamp(
    Math.min(baseSpecFont, (boxW - padX * 2) / Math.max(1, maxSpecChars * 0.58)),
    1.8,
    baseSpecFont,
  );
  const finalSheetW = Math.max(sheetW, marginLeft + boxW + marginRight);

  dimElems.push(
    `    <rect x="${fmtExact(marginLeft)}" y="${fmtExact(boxTop)}" width="${fmtExact(boxW)}" height="${fmtExact(boxH)}" rx="${fmt(2 * sc)}" fill="#f8fafc" stroke="#cbd5e1" stroke-width="${dimStroke}"/>`,
    `    <text x="${fmtExact(marginLeft + padX)}" y="${fmtExact(boxTop + 6.2 * sc)}" stroke="none" fill="#0f172a" font-size="${fmt(specFont * 1.06)}" font-weight="700">${escapeXml(doc.specLines[0])}</text>`,
    `    <text x="${fmtExact(marginLeft + padX)}" y="${fmtExact(boxTop + 12.6 * sc)}" stroke="none" fill="#334155" font-size="${fmt(specFont)}">${escapeXml(doc.specLines[1])}</text>`,
    `    <text x="${fmtExact(marginLeft + padX)}" y="${fmtExact(boxTop + 18.2 * sc)}" stroke="none" fill="#475569" font-size="${fmt(specFont * 0.92)}">${escapeXml(doc.specLines[2])}</text>`,
  );

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${fmtExact(finalSheetW)}mm" height="${fmtExact(sheetH)}mm" viewBox="0 0 ${fmtExact(finalSheetW)} ${fmtExact(sheetH)}">
  <title>${escapeXml(doc.meta.title)} (${fmt(bw)}×${fmt(bh)} mm)</title>
${artworkFrameLayer}
${bleedLayer}
${guideLayer}
  <g id="Cut" fill="none" stroke="#e11d48" stroke-width="${cutStroke}" stroke-linejoin="round">
${cutElems.join('\n')}
  </g>
${creaseElems.length ? `  <g id="Crease" fill="none" stroke="#059669" stroke-width="${creaseStroke}" stroke-dasharray="${fmt(3.5 * sc)} ${fmt(2 * sc)}">\n${creaseElems.join('\n')}\n  </g>` : ''}
${fineCreaseElems.length ? `  <g id="FineCrease" fill="none" stroke="#059669" stroke-opacity="0.72" stroke-width="${fineCreaseStroke}" stroke-dasharray="${fmt(2.0 * sc)} ${fmt(2.2 * sc)}">\n${fineCreaseElems.join('\n')}\n  </g>` : ''}
  <g id="Labels" font-family="Arial, Helvetica, sans-serif" text-anchor="middle" dominant-baseline="middle" fill="#1e293b">
${labelElems.join('\n')}
  </g>
  <g id="Dimensions" font-family="Arial, Helvetica, sans-serif" fill="#475569" stroke="#64748b" stroke-width="${dimStroke}">
${dimElems.join('\n')}
  </g>
</svg>`;
}

// ---------------------------------------------------------------------------
// EXPORTER 2: TRUE 1:1 MILLIMETRE VECTOR PDF 1.4 (Zero Dependencies)
// ---------------------------------------------------------------------------

/** Emit cubic Bézier segments in PDF operators approximating a circular arc from phi0 to phi1 (standard CCW radians). */
function pushPdfArcOps(
  ops: string[],
  cxPt: number,
  cyPt: number,
  rPt: number,
  phi0: number,
  phi1: number,
  moveToStart: boolean,
): void {
  const delta = phi1 - phi0;
  const steps = Math.max(1, Math.ceil(Math.abs(delta) / (Math.PI / 4)));
  const step = delta / steps;
  for (let i = 0; i < steps; i++) {
    const a0 = phi0 + i * step;
    const a1 = a0 + step;
    const k = (4 / 3) * Math.tan((a1 - a0) / 4);
    const cos0 = Math.cos(a0);
    const sin0 = Math.sin(a0);
    const cos1 = Math.cos(a1);
    const sin1 = Math.sin(a1);
    const x0 = cxPt + rPt * cos0;
    const y0 = cyPt + rPt * sin0;
    const x3 = cxPt + rPt * cos1;
    const y3 = cyPt + rPt * sin1;
    const x1 = x0 - k * rPt * sin0;
    const y1 = y0 + k * rPt * cos0;
    const x2 = x3 + k * rPt * sin1;
    const y2 = y3 - k * rPt * cos1;
    if (i === 0 && moveToStart) {
      ops.push(`${fmtExact(x0)} ${fmtExact(y0)} m`);
    }
    ops.push(
      `${fmtExact(x1)} ${fmtExact(y1)} ${fmtExact(x2)} ${fmtExact(y2)} ${fmtExact(x3)} ${fmtExact(y3)} c`,
    );
  }
}

function pushPdfConicalFan(
  ops: string[],
  fan: DielineConicalFanShape,
  ptU: (uMm: number) => number,
  ptV: (vMm: number) => number,
  bh: number,
): void {
  const apexU = fan.cx;
  const apexV = bh - fan.cy;
  const cxPt = ptU(apexU);
  const cyPt = ptV(apexV);
  const rOutPt = fan.rOut * MM_TO_PT;
  const rInPt = fan.rIn * MM_TO_PT;
  // Top arc sweeps left (-halfOutRad => phi = PI/2 + halfOutRad) to right (+halfOutRad => phi = PI/2 - halfOutRad)
  const phiTopL = Math.PI / 2 + fan.halfOutRad;
  const phiTopR = Math.PI / 2 - fan.halfOutRad;
  const phiBotR = Math.PI / 2 - fan.halfInRad;
  const phiBotL = Math.PI / 2 + fan.halfInRad;

  pushPdfArcOps(ops, cxPt, cyPt, rOutPt, phiTopL, phiTopR, true);
  // Straight right edge down to inner arc right endpoint
  const brX = cxPt + rInPt * Math.cos(phiBotR);
  const brY = cyPt + rInPt * Math.sin(phiBotR);
  ops.push(`${fmtExact(brX)} ${fmtExact(brY)} l`);
  // Inner arc sweeps right to left (CCW)
  pushPdfArcOps(ops, cxPt, cyPt, rInPt, phiBotR, phiBotL, false);
  ops.push('h S');
}

export function exportCupsPouchesDielinePdf(doc: CupsPouchesDielineDocument): Uint8Array {
  const sc = doc.scale;
  const bleed = doc.bleedMm;
  const bw = doc.widthMm;
  const bh = doc.heightMm;

  const hasXChain = doc.xChain.length > 1;
  const hasYChain = doc.yChain.length > 1;
  const marginLeftMm = Math.round((hasYChain ? 34 : 24) * sc);
  const marginRightMm = Math.max(16, bleed + Math.round(12 * sc));
  const marginTopMm = Math.round((hasXChain ? 32 : 22) * sc);
  const footerMm = Math.round(28 * sc);
  const marginBottomMm = Math.max(14, bleed + 8) + footerMm;

  const boxWmm = Math.max(bw, 170 * sc, 118);
  const pageWmm = Math.max(bw, boxWmm) + marginLeftMm + marginRightMm;
  const pageHmm = bh + marginTopMm + marginBottomMm;
  const pageWpt = pageWmm * MM_TO_PT;
  const pageHpt = pageHmm * MM_TO_PT;

  // PDF origin is bottom-left (+Y upward). Frame top-down (x, y) maps to (u = x, v = bh - y).
  const ptU = (uMm: number) => (marginLeftMm + uMm) * MM_TO_PT;
  const ptV = (vMm: number) => (marginBottomMm + vMm) * MM_TO_PT;
  const toPdf = (x: number, y: number): [number, number] => [ptU(x), ptV(bh - y)];

  const ops: string[] = [];

  const drawText = (
    xPt: number,
    yPt: number,
    fontPt: number,
    text: string,
    centered = false,
    rotate90CCW = false,
  ) => {
    const safe = pdfEscape(text);
    const approxWidth = safe.length * fontPt * 0.52;
    if (rotate90CCW) {
      const startY = centered ? yPt - approxWidth * 0.5 : yPt;
      ops.push(`BT /F1 ${fmtExact(fontPt)} Tf 0 1 -1 0 ${fmtExact(xPt)} ${fmtExact(startY)} Tm (${safe}) Tj ET`);
    } else {
      const startX = centered ? xPt - approxWidth * 0.5 : xPt;
      ops.push(`BT /F1 ${fmtExact(fontPt)} Tf 1 0 0 1 ${fmtExact(startX)} ${fmtExact(yPt)} Tm (${safe}) Tj ET`);
    }
  };

  // Optional subtle UV Artwork Frame box
  if (doc.showArtworkFrameBox) {
    ops.push('q 0.58 0.64 0.72 RG 0.55 w [3 3] 0 d');
    ops.push(`${fmtExact(ptU(0))} ${fmtExact(ptV(0))} ${fmtExact(bw * MM_TO_PT)} ${fmtExact(bh * MM_TO_PT)} re S Q`);
  }

  // Bleed (Blue dashed)
  if (doc.bleedConicalFan || doc.bleedPolygons.length > 0) {
    ops.push('q 0.145 0.388 0.922 RG 0.65 w [4 3] 0 d');
    if (doc.bleedConicalFan) {
      pushPdfConicalFan(ops, doc.bleedConicalFan, ptU, ptV, bh);
    }
    for (const poly of doc.bleedPolygons) {
      if (poly.length < 2) continue;
      poly.forEach((p, idx) => {
        const [x, y] = toPdf(p.x, p.y);
        ops.push(`${fmtExact(x)} ${fmtExact(y)} ${idx === 0 ? 'm' : 'l'}`);
      });
      ops.push('h S');
    }
    ops.push('Q');
  }

  // Seal / Cap / Lid-safe technical guides (Magenta dashed)
  if (
    doc.sealRects.length ||
    doc.sealPolygons.length ||
    doc.guideArcs.length ||
    doc.guideCircles.length ||
    doc.guideCubicPaths.length
  ) {
    ops.push(`q 0.859 0.153 0.467 RG ${fmtExact(clamp(0.68 * sc, 0.55, 1.2))} w [4 2.5] 0 d`);
    for (const r of doc.sealRects) {
      const [rx, ry] = toPdf(r.x, r.y + r.height);
      ops.push(`${fmtExact(rx)} ${fmtExact(ry)} ${fmtExact(r.width * MM_TO_PT)} ${fmtExact(r.height * MM_TO_PT)} re S`);
    }
    for (const poly of doc.sealPolygons) {
      if (poly.length < 2) continue;
      poly.forEach((p, idx) => {
        const [x, y] = toPdf(p.x, p.y);
        ops.push(`${fmtExact(x)} ${fmtExact(y)} ${idx === 0 ? 'm' : 'l'}`);
      });
      ops.push('h S');
    }
    for (const arc of doc.guideArcs) {
      const cxPt = ptU(arc.cx);
      const cyPt = ptV(bh - arc.cy);
      const rPt = arc.r * MM_TO_PT;
      const phi0 = Math.PI / 2 - arc.startAngleFromUpRad;
      const phi1 = Math.PI / 2 - arc.endAngleFromUpRad;
      pushPdfArcOps(ops, cxPt, cyPt, rPt, phi0, phi1, true);
      ops.push('S');
    }
    for (const c of doc.guideCircles) {
      const cxPt = ptU(c.cx);
      const cyPt = ptV(bh - c.cy);
      const rPt = c.r * MM_TO_PT;
      pushPdfArcOps(ops, cxPt, cyPt, rPt, 0, Math.PI * 2, true);
      ops.push('h S');
    }
    for (const cp of doc.guideCubicPaths) {
      if (cp.segments.length === 0) continue;
      const [sx, sy] = toPdf(cp.segments[0].x0, cp.segments[0].y0);
      ops.push(`${fmtExact(sx)} ${fmtExact(sy)} m`);
      for (const s of cp.segments) {
        const [c1x, c1y] = toPdf(s.cx1, s.cy1);
        const [c2x, c2y] = toPdf(s.cx2, s.cy2);
        const [ex, ey] = toPdf(s.x1, s.y1);
        ops.push(`${fmtExact(c1x)} ${fmtExact(c1y)} ${fmtExact(c2x)} ${fmtExact(c2y)} ${fmtExact(ex)} ${fmtExact(ey)} c`);
      }
      ops.push(cp.closed ? 'h S' : 'S');
    }
    ops.push('Q');
  }

  // Zipper guides (Violet dashed)
  if (doc.zipRects.length) {
    ops.push(`q 0.486 0.227 0.929 RG ${fmtExact(clamp(0.72 * sc, 0.55, 1.3))} w [5 2.5] 0 d`);
    for (const z of doc.zipRects) {
      const [rx, ry] = toPdf(z.x, z.y + z.height);
      ops.push(`${fmtExact(rx)} ${fmtExact(ry)} ${fmtExact(z.width * MM_TO_PT)} ${fmtExact(z.height * MM_TO_PT)} re S`);
    }
    ops.push('Q');
  }

  // Cut contours (Red solid)
  ops.push(`q 0.882 0.114 0.282 RG ${fmtExact(clamp(0.95 * sc, 0.78, 1.6))} w [] 0 d 1 j`);
  if (doc.cutConicalFan) {
    pushPdfConicalFan(ops, doc.cutConicalFan, ptU, ptV, bh);
  }
  for (const poly of doc.cutPolygons) {
    if (poly.length < 2) continue;
    poly.forEach((p, idx) => {
      const [x, y] = toPdf(p.x, p.y);
      ops.push(`${fmtExact(x)} ${fmtExact(y)} ${idx === 0 ? 'm' : 'l'}`);
    });
    ops.push('h S');
  }
  for (const line of doc.cutPolylines) {
    if (line.length < 2) continue;
    line.forEach((p, idx) => {
      const [x, y] = toPdf(p.x, p.y);
      ops.push(`${fmtExact(x)} ${fmtExact(y)} ${idx === 0 ? 'm' : 'l'}`);
    });
    ops.push('S');
  }
  ops.push('Q');

  // Crease lines (Green dashed)
  if (doc.creaseSegments.length) {
    ops.push(`q 0.02 0.588 0.412 RG ${fmtExact(clamp(0.8 * sc, 0.62, 1.4))} w [5 3] 0 d`);
    for (const seg of doc.creaseSegments) {
      const [x1, y1] = toPdf(seg.x1, seg.y1);
      const [x2, y2] = toPdf(seg.x2, seg.y2);
      ops.push(`${fmtExact(x1)} ${fmtExact(y1)} m ${fmtExact(x2)} ${fmtExact(y2)} l S`);
    }
    ops.push('Q');
  }
  if (doc.fineCreaseSegments.length) {
    ops.push(`q 0.02 0.588 0.412 RG ${fmtExact(clamp(0.58 * sc, 0.48, 1.05))} w [3 3] 0 d`);
    for (const seg of doc.fineCreaseSegments) {
      const [x1, y1] = toPdf(seg.x1, seg.y1);
      const [x2, y2] = toPdf(seg.x2, seg.y2);
      ops.push(`${fmtExact(x1)} ${fmtExact(y1)} m ${fmtExact(x2)} ${fmtExact(y2)} l S`);
    }
    ops.push('Q');
  }

  // CAD Outer & Chain Dimensions
  const tickPt = 2.4 * sc * MM_TO_PT;
  const extGapMm = Math.max(bleed + 2.5, 4 * sc);
  const topChainV = bh + 10.2 * sc;
  const topTotalV = bh + (hasXChain ? 21.0 : 12.0) * sc;
  const leftChainU = -10.2 * sc;
  const leftTotalU = -(hasYChain ? 21.0 : 12.0) * sc;
  const dimFontPt = clamp(5.2 * sc * MM_TO_PT, 8.5, 22);
  const chainFontPt = clamp(4.4 * sc * MM_TO_PT, 7.5, 18);

  const pushTick = (xPt: number, yPt: number) => {
    ops.push(
      `${fmtExact(xPt - tickPt * 0.7)} ${fmtExact(yPt - tickPt * 0.7)} m ${fmtExact(xPt + tickPt * 0.7)} ${fmtExact(yPt + tickPt * 0.7)} l S`,
    );
  };

  ops.push('q 0.06 0.09 0.16 RG 0.06 0.09 0.16 rg 0.7 w [] 0 d');
  ops.push(`${fmtExact(ptU(0))} ${fmtExact(ptV(topTotalV))} m ${fmtExact(ptU(bw))} ${fmtExact(ptV(topTotalV))} l S`);
  pushTick(ptU(0), ptV(topTotalV));
  pushTick(ptU(bw), ptV(topTotalV));
  drawText(ptU(bw * 0.5), ptV(topTotalV + 2.2 * sc), dimFontPt, `Total W: ${fmt(bw)} mm`, true, false);

  ops.push(`${fmtExact(ptU(leftTotalU))} ${fmtExact(ptV(0))} m ${fmtExact(ptU(leftTotalU))} ${fmtExact(ptV(bh))} l S`);
  pushTick(ptU(leftTotalU), ptV(0));
  pushTick(ptU(leftTotalU), ptV(bh));
  drawText(ptU(leftTotalU - 2.6 * sc), ptV(bh * 0.5), dimFontPt, `Total H: ${fmt(bh)} mm`, true, true);
  ops.push('Q');

  // Extension lines
  ops.push('q 0.45 0.5 0.58 RG 0.45 w [3 2] 0 d');
  for (const bx of [0, ...doc.xChain.map((s) => s.end)]) {
    const topEnd = bx === 0 || Math.abs(bx - bw) < 0.1 ? topTotalV + 2 * sc : topChainV + 2 * sc;
    ops.push(`${fmtExact(ptU(bx))} ${fmtExact(ptV(bh + extGapMm * 0.5))} m ${fmtExact(ptU(bx))} ${fmtExact(ptV(topEnd))} l S`);
  }
  for (const by of [0, ...doc.yChain.map((s) => s.end)]) {
    const leftEnd = by === 0 || Math.abs(by - bh) < 0.1 ? leftTotalU - 2 * sc : leftChainU - 2 * sc;
    ops.push(`${fmtExact(ptU(-extGapMm * 0.5))} ${fmtExact(ptV(by))} m ${fmtExact(ptU(leftEnd))} ${fmtExact(ptV(by))} l S`);
  }
  ops.push('Q');

  // Chain lines & measurements
  ops.push('q 0.012 0.412 0.631 RG 0.012 0.412 0.631 rg 0.65 w [] 0 d');
  if (hasXChain) {
    ops.push(`${fmtExact(ptU(0))} ${fmtExact(ptV(topChainV))} m ${fmtExact(ptU(bw))} ${fmtExact(ptV(topChainV))} l S`);
    for (const bx of [0, ...doc.xChain.map((s) => s.end)]) pushTick(ptU(bx), ptV(topChainV));
    doc.xChain.forEach((seg, idx) => {
      const stagger = seg.length < 24 * sc && idx % 2 === 1 ? 4.0 * sc : 0;
      drawText(ptU((seg.start + seg.end) * 0.5), ptV(topChainV + 2.0 * sc + stagger), chainFontPt, fmt(seg.length), true, false);
    });
  }
  if (hasYChain) {
    ops.push(`${fmtExact(ptU(leftChainU))} ${fmtExact(ptV(0))} m ${fmtExact(ptU(leftChainU))} ${fmtExact(ptV(bh))} l S`);
    for (const by of [0, ...doc.yChain.map((s) => s.end)]) pushTick(ptU(leftChainU), ptV(by));
    doc.yChain.forEach((seg, idx) => {
      const stagger = seg.length < 24 * sc && idx % 2 === 1 ? -4.0 * sc : 0;
      drawText(ptU(leftChainU - 2.2 * sc + stagger), ptV((seg.start + seg.end) * 0.5), chainFontPt, fmt(seg.length), true, true);
    });
  }
  ops.push('Q');

  // Panel Labels
  ops.push('q');
  for (const l of doc.labels) {
    const rot90 = Boolean(l.rotateDeg && Math.abs(l.rotateDeg) === 90);
    const fPt = clamp(l.fontSize * MM_TO_PT * 0.76, 6.2, 18);
    const dfPt = clamp(l.dimFontSize * MM_TO_PT * 0.74, 5.5, 14);
    const [cx, cy] = toPdf(l.x, l.y);
    ops.push('0.12 0.16 0.23 rg');
    if (l.dimText) {
      if (rot90) {
        drawText(cx - fPt * 0.52, cy, fPt, l.text, true, true);
        ops.push('0.012 0.412 0.631 rg');
        drawText(cx + dfPt * 0.75, cy, dfPt, l.dimText, true, true);
      } else {
        drawText(cx, cy + fPt * 0.32, fPt, l.text, true, false);
        ops.push('0.012 0.412 0.631 rg');
        drawText(cx, cy - dfPt * 0.92, dfPt, l.dimText, true, false);
      }
    } else {
      drawText(cx, cy - fPt * 0.3, fPt, l.text, true, rot90);
    }
  }
  ops.push('Q');

  // Footer specification title block
  const boxX = ptU(0);
  const boxY = 8 * sc * MM_TO_PT;
  const boxW = boxWmm * MM_TO_PT;
  const boxH = 20 * sc * MM_TO_PT;
  const specPadPt = 5 * sc * MM_TO_PT;
  const maxSpecChars = Math.max(...doc.specLines.map((line) => toAscii(line).length));
  const baseSpecFontPt = clamp(4.0 * sc * MM_TO_PT, 6.8, 15);
  const specFontPt = clamp(
    Math.min(baseSpecFontPt, (boxW - specPadPt * 2) / Math.max(1, maxSpecChars * 0.56)),
    5.0,
    baseSpecFontPt,
  );
  ops.push('q 0.973 0.98 0.988 rg 0.796 0.835 0.882 RG 0.6 w');
  ops.push(`${fmtExact(boxX)} ${fmtExact(boxY)} ${fmtExact(boxW)} ${fmtExact(boxH)} re B`);
  ops.push('0.06 0.09 0.16 rg');
  drawText(boxX + specPadPt, boxY + boxH - specFontPt * 1.45, specFontPt * 1.04, doc.specLines[0], false, false);
  ops.push('0.2 0.25 0.33 rg');
  drawText(boxX + specPadPt, boxY + boxH - specFontPt * 2.75, specFontPt * 0.94, doc.specLines[1], false, false);
  ops.push('0.28 0.33 0.41 rg');
  drawText(boxX + specPadPt, boxY + boxH - specFontPt * 3.95, specFontPt * 0.88, doc.specLines[2], false, false);
  ops.push('Q');

  const streamContent = ops.join('\n');
  const encoder = new TextEncoder();
  const streamBytes = encoder.encode(streamContent);

  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${fmtExact(pageWpt)} ${fmtExact(pageHpt)}] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n`,
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    `5 0 obj\n<< /Length ${streamBytes.length} >>\nstream\n${streamContent}\nendstream\nendobj\n`,
  ];

  const header = '%PDF-1.4\n%\xFF\xFF\xFF\xFF\n';
  let body = header;
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(encoder.encode(body).length);
    body += obj;
  }
  const xrefOffset = encoder.encode(body).length;
  body += `xref\n0 ${objects.length + 1}\n`;
  body += '0000000000 65535 f \n';
  for (let i = 1; i < offsets.length; i++) {
    body += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return encoder.encode(body);
}

// ---------------------------------------------------------------------------
// EXPORTER 3: AUTOCAD DXF R12 IN EXACT MILLIMETRES ($INSUNITS = 4)
// ---------------------------------------------------------------------------

function evalCubic(s: DielineCubicBezier, t: number): DielinePoint {
  const mt = 1 - t;
  const mt2 = mt * mt;
  const t2 = t * t;
  return {
    x: mt2 * mt * s.x0 + 3 * mt2 * t * s.cx1 + 3 * mt * t2 * s.cx2 + t2 * t * s.x1,
    y: mt2 * mt * s.y0 + 3 * mt2 * t * s.cy1 + 3 * mt * t2 * s.cy2 + t2 * t * s.y1,
  };
}

export function exportCupsPouchesDielineDxf(doc: CupsPouchesDielineDocument): string {
  const bw = doc.widthMm;
  const bh = doc.heightMm;
  const sc = doc.scale;

  // Convert top-down frame mm (x, y) to standard CAD bottom-up (u = x, v = bh - y).
  const toCad = (x: number, y: number): [number, number] => [x, bh - y];

  const lines: string[] = [
    '0', 'SECTION',
    '2', 'HEADER',
    '9', '$ACADVER', '1', 'AC1009',
    '9', '$INSUNITS', '70', '4', // 4 = Millimetres
    '0', 'ENDSEC',
    '0', 'SECTION',
    '2', 'TABLES',
    '0', 'TABLE', '2', 'LAYER', '70', '6',
    '0', 'LAYER', '2', 'CUT', '70', '0', '62', '1', '6', 'CONTINUOUS',
    '0', 'LAYER', '2', 'CREASE', '70', '0', '62', '3', '6', 'DASHED',
    '0', 'LAYER', '2', 'BLEED', '70', '0', '62', '5', '6', 'DASHED',
    '0', 'LAYER', '2', 'SEAL_GUIDE', '70', '0', '62', '6', '6', 'DASHED',
    '0', 'LAYER', '2', 'DIMENSIONS', '70', '0', '62', '8', '6', 'CONTINUOUS',
    '0', 'LAYER', '2', 'LABELS', '70', '0', '62', '7', '6', 'CONTINUOUS',
    '0', 'ENDTAB',
    '0', 'ENDSEC',
    '0', 'SECTION',
    '2', 'ENTITIES',
  ];

  type DxfLayer = 'CUT' | 'CREASE' | 'BLEED' | 'SEAL_GUIDE' | 'DIMENSIONS' | 'LABELS';

  const pushLine = (layer: DxfLayer, x1: number, y1: number, x2: number, y2: number) => {
    lines.push(
      '0', 'LINE',
      '8', layer,
      '10', fmtExact(x1), '20', fmtExact(y1), '30', '0',
      '11', fmtExact(x2), '21', fmtExact(y2), '31', '0',
    );
  };

  const pushArc = (layer: DxfLayer, cx: number, cy: number, r: number, startDeg: number, endDeg: number) => {
    const norm = (deg: number) => ((deg % 360) + 360) % 360;
    lines.push(
      '0', 'ARC',
      '8', layer,
      '10', fmtExact(cx), '20', fmtExact(cy), '30', '0',
      '40', fmtExact(r),
      '50', fmtExact(norm(startDeg)),
      '51', fmtExact(norm(endDeg)),
    );
  };

  const pushCircle = (layer: DxfLayer, cx: number, cy: number, r: number) => {
    lines.push(
      '0', 'CIRCLE',
      '8', layer,
      '10', fmtExact(cx), '20', fmtExact(cy), '30', '0',
      '40', fmtExact(r),
    );
  };

  const pushText = (layer: 'DIMENSIONS' | 'LABELS', x: number, y: number, height: number, text: string, rotationDeg = 0) => {
    lines.push(
      '0', 'TEXT',
      '8', layer,
      '10', fmtExact(x), '20', fmtExact(y), '30', '0',
      '40', fmtExact(height),
      '1', toAscii(text),
      '50', fmtExact(rotationDeg),
    );
  };

  const pushConicalFan = (layer: 'CUT' | 'BLEED', fan: DielineConicalFanShape) => {
    const [apexU, apexV] = toCad(fan.cx, fan.cy);
    const halfOutDeg = (fan.halfOutRad * 180) / Math.PI;
    const halfInDeg = (fan.halfInRad * 180) / Math.PI;
    // Outer & inner true circular DXF ARCs (CCW from right edge to left edge)
    pushArc(layer, apexU, apexV, fan.rOut, 90 - halfOutDeg, 90 + halfOutDeg);
    pushArc(layer, apexU, apexV, fan.rIn, 90 - halfInDeg, 90 + halfInDeg);
    // Straight left & right radial edges
    const tl = conicalPoint(fan.cx, fan.cy, fan.rOut, -fan.halfOutRad);
    const tr = conicalPoint(fan.cx, fan.cy, fan.rOut, fan.halfOutRad);
    const bl = conicalPoint(fan.cx, fan.cy, fan.rIn, -fan.halfInRad);
    const br = conicalPoint(fan.cx, fan.cy, fan.rIn, fan.halfInRad);
    const [tlU, tlV] = toCad(tl.x, tl.y);
    const [trU, trV] = toCad(tr.x, tr.y);
    const [blU, blV] = toCad(bl.x, bl.y);
    const [brU, brV] = toCad(br.x, br.y);
    pushLine(layer, tlU, tlV, blU, blV);
    pushLine(layer, trU, trV, brU, brV);
  };

  const pushPolygon = (layer: DxfLayer, pts: readonly DielinePoint[], close = true) => {
    const count = close ? pts.length : pts.length - 1;
    for (let i = 0; i < count; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      const [x1, y1] = toCad(a.x, a.y);
      const [x2, y2] = toCad(b.x, b.y);
      pushLine(layer, x1, y1, x2, y2);
    }
  };

  const pushRect = (layer: DxfLayer, r: DielineRect) => {
    pushPolygon(
      layer,
      [
        { x: r.x, y: r.y },
        { x: r.x + r.width, y: r.y },
        { x: r.x + r.width, y: r.y + r.height },
        { x: r.x, y: r.y + r.height },
      ],
      true,
    );
  };

  // CUT layer
  if (doc.cutConicalFan) pushConicalFan('CUT', doc.cutConicalFan);
  for (const poly of doc.cutPolygons) pushPolygon('CUT', poly, true);
  for (const line of doc.cutPolylines) pushPolygon('CUT', line, false);

  // BLEED layer
  if (doc.bleedConicalFan) pushConicalFan('BLEED', doc.bleedConicalFan);
  for (const poly of doc.bleedPolygons) pushPolygon('BLEED', poly, true);

  // CREASE layer
  for (const s of [...doc.creaseSegments, ...doc.fineCreaseSegments]) {
    const [x1, y1] = toCad(s.x1, s.y1);
    const [x2, y2] = toCad(s.x2, s.y2);
    pushLine('CREASE', x1, y1, x2, y2);
  }

  // SEAL_GUIDE layer
  for (const r of doc.sealRects) pushRect('SEAL_GUIDE', r);
  for (const z of doc.zipRects) pushRect('SEAL_GUIDE', z);
  for (const poly of doc.sealPolygons) pushPolygon('SEAL_GUIDE', poly, true);
  for (const arc of doc.guideArcs) {
    const [apexU, apexV] = toCad(arc.cx, arc.cy);
    const startDeg = 90 - (arc.endAngleFromUpRad * 180) / Math.PI;
    const endDeg = 90 - (arc.startAngleFromUpRad * 180) / Math.PI;
    pushArc('SEAL_GUIDE', apexU, apexV, arc.r, startDeg, endDeg);
  }
  for (const c of doc.guideCircles) {
    const [cx, cy] = toCad(c.cx, c.cy);
    pushCircle('SEAL_GUIDE', cx, cy, c.r);
  }
  for (const cp of doc.guideCubicPaths) {
    const SAMPLES = 10;
    const sampled: DielinePoint[] = [];
    for (const seg of cp.segments) {
      for (let i = 0; i < SAMPLES; i++) {
        sampled.push(evalCubic(seg, i / SAMPLES));
      }
    }
    if (!cp.closed && cp.segments.length > 0) {
      const last = cp.segments[cp.segments.length - 1];
      sampled.push({ x: last.x1, y: last.y1 });
    }
    if (sampled.length >= 2) {
      pushPolygon('SEAL_GUIDE', sampled, cp.closed);
    }
  }

  // DIMENSIONS layer
  const hasXChain = doc.xChain.length > 1;
  const hasYChain = doc.yChain.length > 1;
  const tick = 2.4 * sc;
  const topChainY = bh + 11 * sc;
  const topTotalY = bh + (hasXChain ? 22 : 12) * sc;
  const leftChainX = -11 * sc;
  const leftTotalX = -(hasYChain ? 22 : 12) * sc;
  const dimTextH = clamp(4.6 * sc, 3.2, 8.5);

  pushLine('DIMENSIONS', 0, bh + 3 * sc, 0, topTotalY + tick);
  pushLine('DIMENSIONS', bw, bh + 3 * sc, bw, topTotalY + tick);
  pushLine('DIMENSIONS', 0, topTotalY, bw, topTotalY);
  pushLine('DIMENSIONS', -tick, topTotalY - tick, tick, topTotalY + tick);
  pushLine('DIMENSIONS', bw - tick, topTotalY - tick, bw + tick, topTotalY + tick);
  pushText('DIMENSIONS', bw * 0.5 - 20 * sc, topTotalY + 2.4 * sc, dimTextH, `TOTAL W: ${fmt(bw)} mm`);

  if (hasXChain) {
    pushLine('DIMENSIONS', 0, topChainY, bw, topChainY);
    for (const bx of [0, ...doc.xChain.map((s) => s.end)]) {
      pushLine('DIMENSIONS', bx, bh + 2 * sc, bx, topChainY + tick);
      pushLine('DIMENSIONS', bx - tick * 0.7, topChainY - tick * 0.7, bx + tick * 0.7, topChainY + tick * 0.7);
    }
    for (const seg of doc.xChain) {
      pushText('DIMENSIONS', (seg.start + seg.end) * 0.5 - 5 * sc, topChainY + 2 * sc, dimTextH * 0.85, fmt(seg.length));
    }
  }

  pushLine('DIMENSIONS', -3 * sc, 0, leftTotalX - tick, 0);
  pushLine('DIMENSIONS', -3 * sc, bh, leftTotalX - tick, bh);
  pushLine('DIMENSIONS', leftTotalX, 0, leftTotalX, bh);
  pushLine('DIMENSIONS', leftTotalX - tick, -tick, leftTotalX + tick, tick);
  pushLine('DIMENSIONS', leftTotalX - tick, bh - tick, leftTotalX + tick, bh + tick);
  pushText('DIMENSIONS', leftTotalX - 3 * sc, bh * 0.5 - 18 * sc, dimTextH, `TOTAL H: ${fmt(bh)} mm`, 90);

  if (hasYChain) {
    pushLine('DIMENSIONS', leftChainX, 0, leftChainX, bh);
    for (const by of [0, ...doc.yChain.map((s) => s.end)]) {
      pushLine('DIMENSIONS', -2 * sc, by, leftChainX - tick, by);
      pushLine('DIMENSIONS', leftChainX - tick * 0.7, by - tick * 0.7, leftChainX + tick * 0.7, by + tick * 0.7);
    }
    for (const seg of doc.yChain) {
      pushText('DIMENSIONS', leftChainX - 2.5 * sc, (seg.start + seg.end) * 0.5 - 4 * sc, dimTextH * 0.85, fmt(seg.length), 90);
    }
  }

  // LABELS layer
  for (const l of doc.labels) {
    const [u, v] = toCad(l.x, l.y);
    const rot = l.rotateDeg === 90 ? -90 : l.rotateDeg === -90 ? 90 : 0;
    const text = l.dimText ? `${l.text} (${l.dimText})` : l.text;
    pushText('LABELS', u - l.fontSize * 1.6, v - l.fontSize * 0.35, l.fontSize * 0.75, text, rot);
  }

  // Specification footer lines
  pushText('DIMENSIONS', 0, -10 * sc, dimTextH * 0.8, doc.specLines[0]);
  pushText('DIMENSIONS', 0, -17 * sc, dimTextH * 0.74, doc.specLines[1]);
  pushText('DIMENSIONS', 0, -23 * sc, dimTextH * 0.68, doc.specLines[2]);

  lines.push('0', 'ENDSEC', '0', 'EOF');
  return lines.join('\r\n') + '\r\n';
}
