import type {
  GarmentPartGroup,
  PatternPiece2D,
  Point2D,
  SolvedGarmentPattern,
} from '../types';
import { formatGarmentMeasure } from '../grading';

const CM_TO_MM = 10;
const MM_TO_PT = 72 / 25.4;

function fmt(n: number): string {
  const r = Math.round(n * 100) / 100;
  return Number(r.toFixed(2)).toString();
}

function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function toSheetPt(pt: Point2D, piece: PatternPiece2D): [number, number] {
  return [pt[0] + piece.sheetOffset[0], pt[1] + piece.sheetOffset[1]];
}

export interface PatternSvgOptions {
  readonly includeDimensions?: boolean;
  readonly includePrintZones?: boolean;
  readonly includeSeamAllowance?: boolean;
  readonly includeNotches?: boolean;
  readonly includeGrainlines?: boolean;
  readonly locale?: 'vi' | 'en';
  readonly highlightPartGroup?: GarmentPartGroup | null;
}

/**
 * Export a true 1:1 millimeter-calibrated SVG garment pattern / dieline blueprint
 * with industry-standard sewing layers:
 *  - Cut Line (Red solid, outer contour with seam & hem allowance)
 *  - Sew / Stitch Line (Emerald dashed, finished garment line)
 *  - Hem Coverstitch / Fold Line (Amber dashed)
 *  - Print Safe Zones (Blue dotted, interactive click targets)
 *  - Grainline arrows & Assembly Notches
 *  - Technical Spec Title Block & Key Dimension Callouts (cm or mm)
 */
export function exportApparelPatternSvg(
  solved: SolvedGarmentPattern,
  options?: PatternSvgOptions,
): string {
  const includeDimensions = options?.includeDimensions ?? true;
  const includePrintZones = options?.includePrintZones ?? true;
  const includeSeamAllowance = options?.includeSeamAllowance ?? true;
  const includeNotches = options?.includeNotches ?? true;
  const includeGrainlines = options?.includeGrainlines ?? true;
  const isVi = options?.locale === 'vi';
  const unit = solved.params.unit;

  const sb = solved.sheetBounds;
  // Convert cm -> mm for 1:1 industrial CAD coordinates
  const sheetWmm = sb.width * CM_TO_MM;
  const sheetHmm = sb.height * CM_TO_MM;
  const marginMm = 120;
  const titleBlockHmm = includeDimensions ? 132 : 40;

  const vbW = sheetWmm + marginMm * 2;
  const vbH = sheetHmm + marginMm * 2 + titleBlockHmm;

  // Map sheet cm (x, y up) -> SVG mm (x right, y down)
  const sx = (cmX: number) => (cmX - sb.minX) * CM_TO_MM + marginMm;
  const sy = (cmY: number) => (sb.maxY - cmY) * CM_TO_MM + marginMm;

  const polyPath = (pts: readonly Point2D[], piece: PatternPiece2D): string => {
    if (!pts.length) return '';
    return (
      pts
        .map((pt, idx) => {
          const [gx, gy] = toSheetPt(pt, piece);
          return `${idx === 0 ? 'M' : 'L'}${fmt(sx(gx))},${fmt(sy(gy))}`;
        })
        .join(' ') + ' Z'
    );
  };

  const strokeCut = 2.4;
  const strokeSew = 1.9;
  const strokeAux = 1.5;

  const pieceSvgChunks: string[] = [];

  for (const piece of solved.pieces) {
    const cutD = polyPath(piece.cutContour, piece);
    const sewD = polyPath(piece.sewContour, piece);
    const zoneAttr = piece.printZone ? ` data-zone-id="${escapeXml(piece.printZone.zoneId)}"` : '';
    const cursorStyle = piece.printZone ? ' style="cursor:pointer"' : '';

    const parts: string[] = [];
    parts.push(`<g data-piece-id="${escapeXml(piece.id)}"${zoneAttr}${cursorStyle}>`);

    // Subtle fabric paper fill inside cut contour
    parts.push(
      `<path d="${cutD}" fill="#f8fafc" fill-opacity="0.92" stroke="none" />`,
    );

    // Inner sew contour fill (subtle warm cream tint to visually separate seam allowance band!)
    if (includeSeamAllowance) {
      parts.push(
        `<path d="${sewD}" fill="#ffffff" fill-opacity="0.96" stroke="none" />`,
      );
    }

    // Print Safe Zone rectangle (Blue dashed)
    if (includePrintZones && piece.printZone) {
      const pz = piece.printZone;
      const x1 = sx(pz.minX + piece.sheetOffset[0]);
      const y1 = sy(pz.maxY + piece.sheetOffset[1]);
      const wMm = pz.widthCm * CM_TO_MM;
      const hMm = pz.heightCm * CM_TO_MM;
      parts.push(
        `<rect x="${fmt(x1)}" y="${fmt(y1)}" width="${fmt(wMm)}" height="${fmt(hMm)}" rx="8" fill="#3b82f6" fill-opacity="0.06" stroke="#2563eb" stroke-width="${strokeAux}" stroke-dasharray="10 6" />`,
      );
      const pzLabel = `${isVi ? 'Vùng in' : 'Print'} ${formatGarmentMeasure(pz.widthCm, unit)} × ${formatGarmentMeasure(pz.heightCm, unit)}`;
      parts.push(
        `<text x="${fmt(x1 + wMm * 0.5)}" y="${fmt(y1 + 26)}" text-anchor="middle" font-size="19" font-weight="600" fill="#2563eb">${escapeXml(pzLabel)}</text>`,
      );
    }

    // Hem coverstitch / fold guide lines (Amber dashed)
    for (const [a, b] of piece.stitchLines) {
      const [ax, ay] = toSheetPt(a, piece);
      const [bx, by] = toSheetPt(b, piece);
      parts.push(
        `<line x1="${fmt(sx(ax))}" y1="${fmt(sy(ay))}" x2="${fmt(sx(bx))}" y2="${fmt(sy(by))}" stroke="#d97706" stroke-width="${strokeAux}" stroke-dasharray="8 6" />`,
      );
    }

    // Grainline arrow (Slate neutral)
    if (includeGrainlines) {
      const [gx1, gy1] = toSheetPt(piece.grainline.start, piece);
      const [gx2, gy2] = toSheetPt(piece.grainline.end, piece);
      const x1 = sx(gx1);
      const y1 = sy(gy1);
      const x2 = sx(gx2);
      const y2 = sy(gy2);
      const dx = x2 - x1;
      const dy = y2 - y1;
      const len = Math.max(1, Math.hypot(dx, dy));
      const ux = dx / len;
      const uy = dy / len;
      const px = -uy;
      const py = ux;
      const ah = 14;
      const aw = 6;
      parts.push(
        `<line x1="${fmt(x1)}" y1="${fmt(y1)}" x2="${fmt(x2)}" y2="${fmt(y2)}" stroke="#64748b" stroke-width="1.4" />`,
        `<path d="M${fmt(x2)},${fmt(y2)} L${fmt(x2 - ux * ah + px * aw)},${fmt(y2 - uy * ah + py * aw)} L${fmt(x2 - ux * ah - px * aw)},${fmt(y2 - uy * ah - py * aw)} Z" fill="#64748b" />`,
        `<path d="M${fmt(x1)},${fmt(y1)} L${fmt(x1 + ux * ah + px * aw)},${fmt(y1 + uy * ah + py * aw)} L${fmt(x1 + ux * ah - px * aw)},${fmt(y1 + uy * ah - py * aw)} Z" fill="#64748b" />`,
      );
    }

    // Sew / Stitch Contour (Emerald Green dashed)
    parts.push(
      `<path d="${sewD}" fill="none" stroke="#059669" stroke-width="${strokeSew}" stroke-dasharray="11 6" stroke-linejoin="round" />`,
    );

    // Cut Contour (Crimson Red solid)
    if (includeSeamAllowance) {
      parts.push(
        `<path d="${cutD}" fill="none" stroke="#e11d48" stroke-width="${strokeCut}" stroke-linejoin="round" />`,
      );
    }

    // Pattern Assembly Notches (small crisp T-ticks on seam line)
    if (includeNotches) {
      for (const n of piece.notches) {
        const [nx, ny] = toSheetPt(n.point, piece);
        const x0 = sx(nx);
        const y0 = sy(ny);
        // Flip Y normal into SVG downward coordinates
        const x1 = x0 + n.inwardNormal[0] * 10;
        const y1 = y0 - n.inwardNormal[1] * 10;
        parts.push(
          `<line x1="${fmt(x0)}" y1="${fmt(y0)}" x2="${fmt(x1)}" y2="${fmt(y1)}" stroke="#0f172a" stroke-width="2.2" />`,
        );
      }
    }

    // Piece label + dimensions positioned cleanly with ZERO collision against print boxes or narrow strips
    const cx = sx((piece.sheetBounds.minX + piece.sheetBounds.maxX) * 0.5);
    const cy = sy((piece.sheetBounds.minY + piece.sheetBounds.maxY) * 0.5);
    const title = isVi ? piece.labelVi : piece.label;
    const dimText = `${formatGarmentMeasure(piece.sheetBounds.width, unit)} × ${formatGarmentMeasure(piece.sheetBounds.height, unit)}`;
    const isNeckRib = piece.id === 'neck-ribbing';
    const isSleeve = piece.id === 'left-sleeve' || piece.id === 'right-sleeve';

    if (isNeckRib) {
      // Single clean horizontal line centered inside the strip + dimensions neatly beneath cut box
      const belowY = sy(piece.sheetBounds.minY) + 30;
      parts.push(
        `<text x="${fmt(cx)}" y="${fmt(cy)}" dominant-baseline="middle" text-anchor="middle" font-size="16" font-weight="800" fill="#0f172a">${escapeXml(`${piece.shortCode} · ${title}`)}</text>`,
        `<text x="${fmt(cx)}" y="${fmt(belowY)}" text-anchor="middle" font-size="16" font-weight="600" fill="#475569">${escapeXml(dimText)}</text>`,
      );
    } else if (isSleeve) {
      // Place sleeve label cleanly in upper cap dome ABOVE the blue print box with comfortable line gap
      const capLabelY = piece.printZone
        ? sy(piece.printZone.maxY + piece.sheetOffset[1]) - 64
        : cy - 36;
      parts.push(
        `<text x="${fmt(cx)}" y="${fmt(capLabelY)}" text-anchor="middle" font-size="21" font-weight="800" fill="#0f172a">${escapeXml(piece.shortCode)}</text>`,
        `<text x="${fmt(cx)}" y="${fmt(capLabelY + 27)}" text-anchor="middle" font-size="16.5" font-weight="600" fill="#475569">${escapeXml(`${title} · ${dimText}`)}</text>`,
      );
    } else {
      const labelY = cy - 8;
      parts.push(
        `<text x="${fmt(cx)}" y="${fmt(labelY)}" text-anchor="middle" font-size="26" font-weight="800" fill="#0f172a">${escapeXml(piece.shortCode)}</text>`,
        `<text x="${fmt(cx)}" y="${fmt(labelY + 28)}" text-anchor="middle" font-size="20" font-weight="600" fill="#475569">${escapeXml(title)}</text>`,
        `<text x="${fmt(cx)}" y="${fmt(labelY + 52)}" text-anchor="middle" font-size="17" fill="#64748b">${escapeXml(dimText)}</text>`,
      );
    }

    parts.push('</g>');
    pieceSvgChunks.push(parts.join('\n'));
  }

  // --- Dimension Callout Rulers on Front Bodice & Left Sleeve ---
  const dimChunks: string[] = [];
  if (includeDimensions) {
    const frontPiece = solved.pieces.find((p) => p.id === 'front-bodice');
    const sleevePiece = solved.pieces.find((p) => p.id === 'left-sleeve');
    const p = solved.params;
    const hl = options?.highlightPartGroup;

    const addDimLine = (
      x1: number,
      y1: number,
      x2: number,
      y2: number,
      label: string,
      active: boolean,
      textDx = 0,
      textDy = -12,
    ) => {
      const col = active ? '#2563eb' : '#334155';
      const sw = active ? 2.6 : 1.6;
      const mx = (x1 + x2) * 0.5 + textDx;
      const my = (y1 + y2) * 0.5 + textDy;
      dimChunks.push(
        `<line x1="${fmt(x1)}" y1="${fmt(y1)}" x2="${fmt(x2)}" y2="${fmt(y2)}" stroke="${col}" stroke-width="${sw}" />`,
        `<circle cx="${fmt(x1)}" cy="${fmt(y1)}" r="4" fill="${col}" />`,
        `<circle cx="${fmt(x2)}" cy="${fmt(y2)}" r="4" fill="${col}" />`,
        `<text x="${fmt(mx)}" y="${fmt(my)}" text-anchor="middle" font-size="22" font-weight="700" fill="${col}">${escapeXml(label)}</text>`,
      );
    };

    if (frontPiece) {
      const ox = frontPiece.sheetOffset[0];
      const oy = frontPiece.sheetOffset[1];
      // Chest width across front bodice
      const chestY = sy(oy + p.bodyLengthCm - p.armholeDepthCm - 5);
      addDimLine(
        sx(ox - p.chestWidthCm * 0.5),
        chestY,
        sx(ox + p.chestWidthCm * 0.5),
        chestY,
        `${isVi ? 'Ngực' : 'Chest'}: ${formatGarmentMeasure(p.chestWidthCm, unit)}`,
        hl === 'chest',
        0,
        -12,
      );
      // Shoulder width across top
      const shY = sy(oy + p.bodyLengthCm) - 42;
      addDimLine(
        sx(ox - p.shoulderWidthCm * 0.5),
        shY,
        sx(ox + p.shoulderWidthCm * 0.5),
        shY,
        `${isVi ? 'Vai' : 'Shoulder'}: ${formatGarmentMeasure(p.shoulderWidthCm, unit)}`,
        hl === 'shoulder',
        0,
        -12,
      );
      // Body Length along left side of front bodice (offset cleanly outside cut line with vertical rotated text)
      const lenX = sx(frontPiece.sheetBounds.minX) - 62;
      const lenY1 = sy(oy);
      const lenY2 = sy(oy + p.bodyLengthCm);
      const lenMidY = (lenY1 + lenY2) * 0.5;
      const lenCol = hl === 'length' ? '#2563eb' : '#334155';
      const lenSw = hl === 'length' ? 2.6 : 1.6;
      const lenLabel = `${isVi ? 'Dài áo' : 'Length'}: ${formatGarmentMeasure(p.bodyLengthCm, unit)}`;
      dimChunks.push(
        `<line x1="${fmt(lenX)}" y1="${fmt(lenY1)}" x2="${fmt(lenX)}" y2="${fmt(lenY2)}" stroke="${lenCol}" stroke-width="${lenSw}" />`,
        `<circle cx="${fmt(lenX)}" cy="${fmt(lenY1)}" r="4" fill="${lenCol}" />`,
        `<circle cx="${fmt(lenX)}" cy="${fmt(lenY2)}" r="4" fill="${lenCol}" />`,
        `<text x="${fmt(lenX - 16)}" y="${fmt(lenMidY)}" text-anchor="middle" font-size="22" font-weight="700" fill="${lenCol}" transform="rotate(-90 ${fmt(lenX - 16)} ${fmt(lenMidY)})">${escapeXml(lenLabel)}</text>`,
      );
    }

    if (sleevePiece) {
      const ox = sleevePiece.sheetOffset[0];
      const oy = sleevePiece.sheetOffset[1];
      const cuffY = sy(oy) + 38;
      addDimLine(
        sx(ox - p.sleeveOpeningCm * 0.5),
        cuffY,
        sx(ox + p.sleeveOpeningCm * 0.5),
        cuffY,
        `${isVi ? 'Cửa tay' : 'Cuff'}: ${formatGarmentMeasure(p.sleeveOpeningCm, unit)}`,
        hl === 'sleeve',
        0,
        24,
      );
    }

    // Bottom Engineering Tech-Pack Spec Bar
    const barY = vbH - titleBlockHmm + 20;
    const sizeText = p.sizeCode === 'custom' ? 'CUSTOM' : p.sizeCode;
    const genderText =
      p.gender === 'female' ? (isVi ? 'NỮ' : 'WOMEN') : isVi ? 'NAM' : 'MEN';
    const specLine1 = `${solved.templateCode} · ${isVi ? 'Áo thun cổ tròn' : solved.templateName} (${genderText}) · SIZE ${sizeText} (${p.fitPreset.toUpperCase()}) · ${p.fabricGsm} GSM`;
    const specLine2 = `${isVi ? 'Ngực' : 'Chest'} ${formatGarmentMeasure(p.chestWidthCm, unit)} · ${isVi ? 'Dài áo' : 'Length'} ${formatGarmentMeasure(p.bodyLengthCm, unit)} · ${isVi ? 'Vai' : 'Shoulder'} ${formatGarmentMeasure(p.shoulderWidthCm, unit)} · ${isVi ? 'Dài tay' : 'Sleeve'} ${formatGarmentMeasure(p.sleeveLengthCm, unit)} · ${isVi ? 'Chừa may' : 'SA'} ${formatGarmentMeasure(p.seamAllowanceCm, unit)} · ${isVi ? 'Lai' : 'Hem'} ${formatGarmentMeasure(p.hemAllowanceCm, unit)}`;
    const specLine3 = `${isVi ? 'Vòng nách' : 'Armhole'} ${formatGarmentMeasure(solved.metrics.armholeCircumferenceCm, unit)} → ${isVi ? 'Đầu tay' : 'Sleeve Cap'} ${formatGarmentMeasure(solved.metrics.sleeveCapArcCm, unit)} (+${solved.metrics.sleeveEasePct}% ease) · ${isVi ? 'Vòng cổ' : 'Neck'} ${formatGarmentMeasure(solved.metrics.neckCircumferenceCm, unit)} → ${isVi ? 'Bo cổ' : 'Rib'} ${formatGarmentMeasure(solved.metrics.neckRibCutLengthCm, unit)} · ${isVi ? 'Định mức vải' : 'Fabric Area'} ${solved.metrics.totalFabricAreaSqM} m² (~${solved.metrics.estimatedWeightGrams} g)`;

    dimChunks.push(
      `<rect x="${marginMm}" y="${fmt(barY)}" width="${fmt(sheetWmm)}" height="98" rx="10" fill="#f8fafc" stroke="#cbd5e1" stroke-width="1.6" />`,
      `<text x="${marginMm + 22}" y="${fmt(barY + 28)}" font-size="21" font-weight="800" fill="#0f172a">${escapeXml(specLine1)}</text>`,
      `<text x="${marginMm + 22}" y="${fmt(barY + 56)}" font-size="17.5" font-weight="600" fill="#334155">${escapeXml(specLine2)}</text>`,
      `<text x="${marginMm + 22}" y="${fmt(barY + 83)}" font-size="16.5" fill="#64748b">${escapeXml(specLine3)}</text>`,
    );
  }

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${fmt(vbW)}mm" height="${fmt(vbH)}mm" viewBox="0 0 ${fmt(vbW)} ${fmt(vbH)}" font-family="Inter, Segoe UI, system-ui, sans-serif">`,
    `<rect width="100%" height="100%" fill="#ffffff" />`,
    ...pieceSvgChunks,
    ...dimChunks,
    `</svg>`,
  ].join('\n');
}

/**
 * Export true 1:1 millimetre AutoCAD DXF R12 (`$INSUNITS=4`) garment pattern file
 * with dedicated layers (`CUT`, `SEW`, `STITCH`, `GRAIN`, `NOTCH`, `PRINT`).
 */
export function exportApparelPatternDxf(solved: SolvedGarmentPattern): string {
  const lines: string[] = [
    '0', 'SECTION', '2', 'HEADER',
    '9', '$ACADVER', '1', 'AC1009',
    '9', '$INSUNITS', '70', '4',
    '0', 'ENDSEC',
    '0', 'SECTION', '2', 'TABLES',
    '0', 'TABLE', '2', 'LAYER', '70', '6',
  ];

  const layerDefs: Array<[string, number]> = [
    ['CUT', 1],     // Red
    ['SEW', 3],     // Green
    ['STITCH', 2],  // Yellow/Amber
    ['PRINT', 5],   // Blue
    ['GRAIN', 8],   // Gray
    ['NOTCH', 7],   // Black/White
  ];
  for (const [name, color] of layerDefs) {
    lines.push('0', 'LAYER', '2', name, '70', '0', '62', String(color), '6', 'CONTINUOUS');
  }
  lines.push('0', 'ENDTAB', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES');

  const emitLine = (layer: string, x1Mm: number, y1Mm: number, x2Mm: number, y2Mm: number) => {
    lines.push(
      '0', 'LINE',
      '8', layer,
      '10', fmt(x1Mm), '20', fmt(y1Mm), '30', '0',
      '11', fmt(x2Mm), '21', fmt(y2Mm), '31', '0',
    );
  };

  const emitClosedPoly = (layer: string, pts: readonly Point2D[], piece: PatternPiece2D) => {
    for (let i = 0; i < pts.length; i++) {
      const a = toSheetPt(pts[i], piece);
      const b = toSheetPt(pts[(i + 1) % pts.length], piece);
      emitLine(layer, a[0] * CM_TO_MM, a[1] * CM_TO_MM, b[0] * CM_TO_MM, b[1] * CM_TO_MM);
    }
  };

  for (const piece of solved.pieces) {
    emitClosedPoly('CUT', piece.cutContour, piece);
    emitClosedPoly('SEW', piece.sewContour, piece);
    for (const [a, b] of piece.stitchLines) {
      const pa = toSheetPt(a, piece);
      const pb = toSheetPt(b, piece);
      emitLine('STITCH', pa[0] * CM_TO_MM, pa[1] * CM_TO_MM, pb[0] * CM_TO_MM, pb[1] * CM_TO_MM);
    }
    const g1 = toSheetPt(piece.grainline.start, piece);
    const g2 = toSheetPt(piece.grainline.end, piece);
    emitLine('GRAIN', g1[0] * CM_TO_MM, g1[1] * CM_TO_MM, g2[0] * CM_TO_MM, g2[1] * CM_TO_MM);

    for (const n of piece.notches) {
      const np = toSheetPt(n.point, piece);
      emitLine(
        'NOTCH',
        np[0] * CM_TO_MM,
        np[1] * CM_TO_MM,
        np[0] * CM_TO_MM + n.inwardNormal[0] * 8,
        np[1] * CM_TO_MM + n.inwardNormal[1] * 8,
      );
    }
    if (piece.printZone && solved.templateId !== 'studio-tshirt') {
      const pz = piece.printZone;
      const ox = piece.sheetOffset[0];
      const oy = piece.sheetOffset[1];
      const corners: Point2D[] = [
        [pz.minX + ox, pz.minY + oy],
        [pz.maxX + ox, pz.minY + oy],
        [pz.maxX + ox, pz.maxY + oy],
        [pz.minX + ox, pz.maxY + oy],
      ];
      for (let i = 0; i < 4; i++) {
        const a = corners[i];
        const b = corners[(i + 1) % 4];
        emitLine('PRINT', a[0] * CM_TO_MM, a[1] * CM_TO_MM, b[0] * CM_TO_MM, b[1] * CM_TO_MM);
      }
    }
  }

  lines.push('0', 'ENDSEC', '0', 'EOF');
  return lines.join('\r\n');
}

/**
 * Export a zero-dependency true 1:1 Vector PDF 1.4 pattern sheet with Cut (Red),
 * Sew (Green dashed), Stitch (Amber dashed), Print Zone (Blue dashed), and Spec Header.
 */
export function exportApparelPatternPdf(solved: SolvedGarmentPattern): Uint8Array {
  const sb = solved.sheetBounds;
  const marginMm = 40;
  const pageWpt = (sb.width * CM_TO_MM + marginMm * 2) * MM_TO_PT;
  const pageHpt = (sb.height * CM_TO_MM + marginMm * 2 + 30) * MM_TO_PT;

  const px = (cmX: number) => ((cmX - sb.minX) * CM_TO_MM + marginMm) * MM_TO_PT;
  const py = (cmY: number) => ((cmY - sb.minY) * CM_TO_MM + marginMm) * MM_TO_PT;

  const ops: string[] = [];

  const drawPoly = (pts: readonly Point2D[], piece: PatternPiece2D) => {
    if (!pts.length) return;
    pts.forEach((pt, idx) => {
      const [gx, gy] = toSheetPt(pt, piece);
      ops.push(`${fmt(px(gx))} ${fmt(py(gy))} ${idx === 0 ? 'm' : 'l'}`);
    });
    ops.push('s'); // close & stroke
  };

  for (const piece of solved.pieces) {
    // Cut line (Red solid)
    ops.push('0.88 0.11 0.28 RG 1.2 w [] 0 d');
    drawPoly(piece.cutContour, piece);

    // Sew line (Green dashed)
    ops.push('0.02 0.59 0.41 RG 0.9 w [6 4] 0 d');
    drawPoly(piece.sewContour, piece);

    // Stitch lines (Amber dashed)
    ops.push('0.85 0.47 0.02 RG 0.8 w [4 4] 0 d');
    for (const [a, b] of piece.stitchLines) {
      const pa = toSheetPt(a, piece);
      const pb = toSheetPt(b, piece);
      ops.push(`${fmt(px(pa[0]))} ${fmt(py(pa[1]))} m ${fmt(px(pb[0]))} ${fmt(py(pb[1]))} l S`);
    }

    // Print Zone (Blue dashed — procedural TEE-01 box guide only; TEE-02 supports full-panel print across entire dieline!)
    if (piece.printZone && solved.templateId !== 'studio-tshirt') {
      const pz = piece.printZone;
      const ox = piece.sheetOffset[0];
      const oy = piece.sheetOffset[1];
      ops.push('0.15 0.39 0.92 RG 0.8 w [5 4] 0 d');
      const x1 = px(pz.minX + ox);
      const y1 = py(pz.minY + oy);
      const w = pz.widthCm * CM_TO_MM * MM_TO_PT;
      const h = pz.heightCm * CM_TO_MM * MM_TO_PT;
      ops.push(`${fmt(x1)} ${fmt(y1)} ${fmt(w)} ${fmt(h)} re S`);
    }

    // Grainline (Slate)
    ops.push('0.39 0.45 0.55 RG 0.7 w [] 0 d');
    const g1 = toSheetPt(piece.grainline.start, piece);
    const g2 = toSheetPt(piece.grainline.end, piece);
    ops.push(`${fmt(px(g1[0]))} ${fmt(py(g1[1]))} m ${fmt(px(g2[0]))} ${fmt(py(g2[1]))} l S`);

    // Piece label
    const cx = px((piece.sheetBounds.minX + piece.sheetBounds.maxX) * 0.5);
    const cy = py((piece.sheetBounds.minY + piece.sheetBounds.maxY) * 0.5);
    const cleanLabel = `${piece.shortCode} - ${piece.label}`.replace(/[()\\]/g, '');
    ops.push(`BT /F1 18 Tf 0.06 0.09 0.16 rg ${fmt(cx - 50)} ${fmt(cy)} Td (${cleanLabel}) Tj ET`);
  }

  // Header spec text at top
  const p = solved.params;
  const headerText = `${solved.templateCode} ${solved.templateName} | Size ${p.sizeCode.toUpperCase()} (${p.fitPreset}) | Chest ${p.chestWidthCm}cm | Length ${p.bodyLengthCm}cm | Shoulder ${p.shoulderWidthCm}cm | Sleeve ${p.sleeveLengthCm}cm | ${p.fabricGsm} GSM`
    .replace(/[()\\]/g, '');
  ops.push(`BT /F1 16 Tf 0.06 0.09 0.16 rg ${fmt(marginMm * MM_TO_PT)} ${fmt(pageHpt - 28)} Td (${headerText}) Tj ET`);

  const stream = ops.join('\n');
  const objects: string[] = [
    '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj',
    '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj',
    `3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 ${fmt(pageWpt)} ${fmt(pageHpt)}] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >> endobj`,
    '4 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj',
    `5 0 obj << /Length ${stream.length} >> stream\n${stream}\nendstream endobj`,
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj + '\n';
  }
  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;

  return new TextEncoder().encode(pdf);
}
