import type { Point2D } from '../core/types';
import type { CompiledGarmentMesh } from '../meshing/seam-sampler';
import { formatMeasure } from '../core/grading';

export interface PatternSvgOptions {
  readonly showMesh?: boolean;
  readonly showSeamColors?: boolean;
  readonly showDimensions?: boolean;
  readonly locale?: 'vi' | 'en';
}

const SEAM_STROKE_PALETTE = [
  '#2563eb', // side / main
  '#dc2626', // armhole / raglan front
  '#059669', // armhole / raglan back
  '#d97706', // shoulder
  '#7c3aed', // neck rib join
  '#0891b2', // sleeve underarm
];

function f2(n: number): string {
  return (Math.round(n * 100) / 100).toString();
}

function escapeXml(s: string): string {
  return s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function closedPath(pts: readonly Point2D[], dx: number, dy: number, sheetH: number): string {
  if (!pts.length) return '';
  return (
    pts
      .map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${f2(x + dx)},${f2(sheetH - (y + dy))}`)
      .join(' ') + ' Z'
  );
}

/**
 * Render the compiled 1:1 cm 2D Pattern Marker Sheet as crisp SVG — showing exact cut contours,
 * color-coded seam graph edges, notches, grainlines, and optional live CDT triangulation mesh!
 */
export function renderGarmentPatternSvg(
  compiled: CompiledGarmentMesh,
  options?: PatternSvgOptions,
): string {
  const showMesh = options?.showMesh ?? false;
  const showSeamColors = options?.showSeamColors ?? true;
  const showDimensions = options?.showDimensions ?? true;
  const isVi = (options?.locale ?? 'vi') === 'vi';

  const { sheet, blueprint, pieces, restPos2D, indices, seamGroups, edgeVertexMap } = compiled;
  const W = sheet.sheetWidthCm;
  const H = sheet.sheetHeightCm;
  const unit = blueprint.params.unit;

  const layers: string[] = [];

  // Background subtle CAD grid (5 cm spacing)
  const gridLines: string[] = [];
  for (let x = 5; x < W; x += 5) {
    gridLines.push(`<line x1="${f2(x)}" y1="0" x2="${f2(x)}" y2="${f2(H)}" />`);
  }
  for (let y = 5; y < H; y += 5) {
    gridLines.push(`<line x1="0" y1="${f2(y)}" x2="${f2(W)}" y2="${f2(y)}" />`);
  }
  layers.push(`<g stroke="rgba(148,163,184,0.18)" stroke-width="0.12">${gridLines.join('')}</g>`);

  // Map each edgeKey -> seam color index so matched seam pairs share identical color on 2D sheet!
  const edgeSeamColor = new Map<string, string>();
  if (showSeamColors) {
    for (let si = 0; si < seamGroups.length; si++) {
      const sg = seamGroups[si];
      const color = SEAM_STROKE_PALETTE[si % SEAM_STROKE_PALETTE.length];
      const pieceAId = blueprint.pieces[sg.pieceAIndex].id;
      const pieceBId = blueprint.pieces[sg.pieceBIndex].id;
      edgeSeamColor.set(`${pieceAId}::${sg.edgeAId}`, color);
      edgeSeamColor.set(`${pieceBId}::${sg.edgeBId}`, color);
    }
  }

  for (let pi = 0; pi < sheet.pieces.length; pi++) {
    const packed = sheet.pieces[pi];
    const pr = pieces[pi];
    const [dx, dy] = packed.sheetOffset;

    // 1. Cut contour (green dashed seam allowance outer boundary)
    layers.push(
      `<path d="${closedPath(packed.cutContour, dx, dy, H)}" fill="rgba(241,245,249,0.72)" stroke="#16a34a" stroke-width="0.22" stroke-dasharray="0.8 0.5" stroke-linejoin="round" />`,
    );

    // 2. Sew contour fill
    layers.push(
      `<path d="${closedPath(packed.sewContour, dx, dy, H)}" fill="#ffffff" stroke="#1e293b" stroke-width="0.24" stroke-linejoin="round" />`,
    );

    // 3. Optional live CDT triangle mesh overlay (proves uniform Delaunay quality & synced seam verts!)
    if (showMesh) {
      const meshPaths: string[] = [];
      const triStart = pr.triStart * 3;
      const triEnd = triStart + pr.triCount * 3;
      for (let t = triStart; t < triEnd; t += 3) {
        const a = indices[t];
        const b = indices[t + 1];
        const c = indices[t + 2];
        const ax = restPos2D[a * 2] + dx;
        const ay = H - (restPos2D[a * 2 + 1] + dy);
        const bx = restPos2D[b * 2] + dx;
        const by = H - (restPos2D[b * 2 + 1] + dy);
        const cx = restPos2D[c * 2] + dx;
        const cy = H - (restPos2D[c * 2 + 1] + dy);
        meshPaths.push(`M${f2(ax)},${f2(ay)}L${f2(bx)},${f2(by)}L${f2(cx)},${f2(cy)}Z`);
      }
      layers.push(
        `<path d="${meshPaths.join('')}" fill="none" stroke="rgba(37,99,235,0.28)" stroke-width="0.09" />`,
      );
    }

    // 4. Color-coded named edges (shows exact paired seams + open hems!)
    for (const edge of packed.spec.edges) {
      const chain = edgeVertexMap.get(`${packed.spec.id}::${edge.id}`);
      if (!chain || chain.length < 2) continue;
      const dStr = chain
        .map((vi, idx) => {
          const sx = restPos2D[vi * 2] + dx;
          const sy = H - (restPos2D[vi * 2 + 1] + dy);
          return `${idx === 0 ? 'M' : 'L'}${f2(sx)},${f2(sy)}`;
        })
        .join(' ');
      const stroke =
        edge.kind !== 'seam'
          ? '#0f172a'
          : edgeSeamColor.get(`${packed.spec.id}::${edge.id}`) ?? '#2563eb';
      const dash = edge.kind === 'open-hem' || edge.kind === 'open-cuff' ? ' stroke-dasharray="1.1 0.5"' : '';
      layers.push(
        `<path d="${dStr}" fill="none" stroke="${stroke}" stroke-width="0.34" stroke-linecap="round"${dash} />`,
      );
    }

    // 5. Grainline arrow
    const g0x = packed.spec.grainline.start[0] + dx;
    const g0y = H - (packed.spec.grainline.start[1] + dy);
    const g1x = packed.spec.grainline.end[0] + dx;
    const g1y = H - (packed.spec.grainline.end[1] + dy);
    layers.push(
      `<line x1="${f2(g0x)}" y1="${f2(g0y)}" x2="${f2(g1x)}" y2="${f2(g1y)}" stroke="rgba(100,116,139,0.55)" stroke-width="0.16" />`,
    );

    // 6. Notches
    for (const notch of packed.spec.notches) {
      const nx0 = notch.point[0] + dx;
      const ny0 = H - (notch.point[1] + dy);
      const nx1 = nx0 + notch.inwardNormal[0] * 0.9;
      const ny1 = ny0 - notch.inwardNormal[1] * 0.9;
      layers.push(
        `<line x1="${f2(nx0)}" y1="${f2(ny0)}" x2="${f2(nx1)}" y2="${f2(ny1)}" stroke="#dc2626" stroke-width="0.24" />`,
      );
    }

    // 7. Piece label & dimensions
    const cx = (packed.sheetBounds.minX + packed.sheetBounds.maxX) * 0.5;
    const cy = H - (packed.sheetBounds.minY + packed.sheetBounds.maxY) * 0.5;
    const title = isVi ? packed.spec.labelVi : packed.spec.label;
    const isThin = packed.localBounds.height < 8;
    const titleSize = isThin ? 1.55 : 2.3;
    layers.push(
      `<text x="${f2(cx)}" y="${f2(cy - (isThin ? 0.2 : 1.0))}" text-anchor="middle" dominant-baseline="middle" font-family="Inter, Segoe UI, system-ui, sans-serif" font-size="${f2(titleSize)}" font-weight="700" fill="#0f172a">${escapeXml(title)}</text>`,
    );
    if (showDimensions && !isThin) {
      const dimText = `${formatMeasure(packed.localBounds.width, unit)} × ${formatMeasure(packed.localBounds.height, unit)}`;
      layers.push(
        `<text x="${f2(cx)}" y="${f2(cy + 1.8)}" text-anchor="middle" dominant-baseline="middle" font-family="Inter, Segoe UI, system-ui, sans-serif" font-size="1.65" font-weight="500" fill="#475569">${escapeXml(dimText)}</text>`,
      );
    }
  }

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${f2(W)} ${f2(H)}" width="100%" height="100%" preserveAspectRatio="xMidYMid meet">`,
    `<rect x="0" y="0" width="${f2(W)}" height="${f2(H)}" fill="#f8fafc" />`,
    ...layers,
    `</svg>`,
  ].join('');
}
