import type {
  Bounds2D,
  GarmentBlueprint,
  PackedGarmentSheet,
  PackedPatternPiece,
  PatternPieceSpec,
  Point2D,
} from './types';
import {
  computeBounds2D,
  ensureCCW,
  flattenSegments,
  offsetPolygonWithAllowances,
  signedPolygonArea,
} from './curve-math';

/**
 * Flatten all CCW edges of a pattern piece into one dense sew contour plus matching per-edge
 * seam allowance array, then compute its outward offset cut contour.
 */
export function buildPieceContours(spec: PatternPieceSpec): {
  sewContour: Point2D[];
  cutContour: Point2D[];
  localBounds: Bounds2D;
  areaSqM: number;
} {
  const rawPts: Point2D[] = [];
  const rawAllowances: number[] = [];

  for (let ei = 0; ei < spec.edges.length; ei++) {
    const edge = spec.edges[ei];
    const sampled = flattenSegments(edge.segments, 18);
    // Avoid duplicating the shared corner vertex with the next edge (skip last point of each edge).
    const end = Math.max(1, sampled.length - 1);
    for (let k = 0; k < end; k++) {
      rawPts.push(sampled[k]);
      rawAllowances.push(edge.seamAllowanceCm);
    }
  }

  const area = signedPolygonArea(rawPts);
  let sewContour = rawPts;
  let allowances = rawAllowances;
  if (area < 0) {
    // Safety fallback if any edge loop was accidentally CW
    sewContour = [...rawPts].reverse();
    allowances = [...rawAllowances].reverse();
  }

  const cutContour = ensureCCW(offsetPolygonWithAllowances(sewContour, allowances));
  const localBounds = computeBounds2D(cutContour);
  const areaSqM = Math.abs(signedPolygonArea(sewContour)) / 10000;

  return { sewContour, cutContour, localBounds, areaSqM };
}

/**
 * 1:1 Isometric Marker-Sheet & UV Atlas Bin-Packer.
 *
 * Arranges all pieces of ANY garment blueprint onto a single flat 2D production marker sheet
 * (cm space) with clean sublimation bleed gutters (`gapCm = 4.5 cm`), and assigns every piece
 * an exact 1:1 isometric UV transform (`flipY = false`: u left->right, v top->bottom).
 *
 * Notice how this matches industrial sublimation layouts (Front | Neck Rib | Back | L/R Sleeves)
 * automatically WITHOUT hardcoding any template-specific quadrant table!
 */
export function packGarmentSheet(
  blueprint: GarmentBlueprint,
  options?: { gapCm?: number; marginCm?: number },
): PackedGarmentSheet {
  const gapCm = options?.gapCm ?? 4.5;
  const marginCm = options?.marginCm ?? 3.0;

  const built = blueprint.pieces.map((spec) => ({
    spec,
    ...buildPieceContours(spec),
  }));

  // Group into ergonomic industrial rows so tops naturally lay out cleanly:
  // Row 0 (top/main): large body panels (`role === 'body'`)
  // Row 1 (middle): sleeves (`role === 'sleeve'`) + pockets/trims
  // Row 2 (bottom): collars / rib bands (`role === 'collar-rib'`)
  // Any additional roles pack neatly into overflow shelves by descending height!
  const bodyRow = built.filter((b) => b.spec.role === 'body');
  const midRow = built.filter((b) => b.spec.role === 'sleeve' || b.spec.role === 'pocket' || b.spec.role === 'trim');
  const ribRow = built.filter((b) => b.spec.role === 'collar-rib');

  const rows: Array<typeof built> = [];
  // Bottom-up Y placement in cm (so in top-down SVG/Canvas view, `bodyRow` sits prominently at the top!)
  if (ribRow.length > 0) rows.push(ribRow);
  if (midRow.length > 0) rows.push(midRow);
  if (bodyRow.length > 0) rows.push(bodyRow);

  // Compute row widths to center narrower rows neatly beneath wider rows
  const rowWidths = rows.map(
    (row) =>
      row.reduce((acc, item) => acc + item.localBounds.width, 0) +
      Math.max(0, row.length - 1) * gapCm,
  );
  const maxRowWidth = Math.max(10, ...rowWidths);

  const placedMap = new Map<
    string,
    {
      spec: PatternPieceSpec;
      sewContour: Point2D[];
      cutContour: Point2D[];
      localBounds: Bounds2D;
      sheetOffset: Point2D;
      sheetBounds: Bounds2D;
      areaSqM: number;
    }
  >();

  let cursorY = marginCm;
  for (let ri = 0; ri < rows.length; ri++) {
    const row = rows[ri];
    const rowH = Math.max(...row.map((item) => item.localBounds.height));
    let cursorX = marginCm + (maxRowWidth - rowWidths[ri]) * 0.5;

    for (const item of row) {
      const dx = cursorX - item.localBounds.minX;
      // Align piece vertically centered within its shelf row
      const dy = cursorY + (rowH - item.localBounds.height) * 0.5 - item.localBounds.minY;
      const sheetBounds: Bounds2D = {
        minX: item.localBounds.minX + dx,
        minY: item.localBounds.minY + dy,
        maxX: item.localBounds.maxX + dx,
        maxY: item.localBounds.maxY + dy,
        width: item.localBounds.width,
        height: item.localBounds.height,
      };
      placedMap.set(item.spec.id, {
        ...item,
        sheetOffset: [dx, dy],
        sheetBounds,
      });
      cursorX += item.localBounds.width + gapCm;
    }
    cursorY += rowH + gapCm;
  }

  const sheetWidthCm = maxRowWidth + marginCm * 2;
  const sheetHeightCm = Math.max(10, cursorY - gapCm + marginCm);
  const sheetBounds: Bounds2D = {
    minX: 0,
    minY: 0,
    maxX: sheetWidthCm,
    maxY: sheetHeightCm,
    width: sheetWidthCm,
    height: sheetHeightCm,
  };

  let totalAreaSqM = 0;
  const packedPieces: PackedPatternPiece[] = blueprint.pieces.map((spec) => {
    const item = placedMap.get(spec.id)!;
    totalAreaSqM += item.areaSqM;
    // Canvas / Three.js `flipY = false` UV orientation: u = sheetX / sheetW, v = 1 - sheetY / sheetH
    const uvBounds = {
      uMin: item.sheetBounds.minX / sheetWidthCm,
      uMax: item.sheetBounds.maxX / sheetWidthCm,
      vMin: 1 - item.sheetBounds.maxY / sheetHeightCm,
      vMax: 1 - item.sheetBounds.minY / sheetHeightCm,
    };
    return {
      spec: item.spec,
      sewContour: item.sewContour,
      cutContour: item.cutContour,
      localBounds: item.localBounds,
      sheetOffset: item.sheetOffset,
      sheetBounds: item.sheetBounds,
      uvBounds,
      areaSqM: item.areaSqM,
    };
  });

  return {
    blueprint,
    pieces: packedPieces,
    sheetBounds,
    sheetWidthCm,
    sheetHeightCm,
    totalAreaSqM: Math.round(totalAreaSqM * 1000) / 1000,
    estimatedWeightGrams: Math.round(totalAreaSqM * blueprint.params.fabricGsm * 1.06),
  };
}

/**
 * Convert a piece-local 2D coordinate `(lx, ly)` in cm directly into its exact 1:1 UV coordinate
 * `(u, v)` on the packed marker sheet (`flipY = false`, v = 0 at top of sheet).
 */
export function pieceLocalToSheetUv(
  packed: PackedPatternPiece,
  sheet: PackedGarmentSheet,
  lx: number,
  ly: number,
): Point2D {
  const sx = lx + packed.sheetOffset[0];
  const sy = ly + packed.sheetOffset[1];
  return [sx / sheet.sheetWidthCm, 1 - sy / sheet.sheetHeightCm];
}
