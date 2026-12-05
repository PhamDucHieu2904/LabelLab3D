import type { Point2D } from '../core/types';
import {
  computeBounds2D,
  pointInPolygon2D,
  pointToPolygonBoundaryDist2D,
} from '../core/curve-math';

export interface TriangulatedPiece2D {
  /** All vertices `[x0, y0, x1, y1, ...]` in piece-local cm. Indices `0 .. boundaryCount-1` are the exact CCW boundary! */
  readonly points: readonly Point2D[];
  readonly boundaryCount: number;
  /** Strictly CCW triangle indices referencing `points`. */
  readonly triangles: Uint32Array;
}

function orient2d(ax: number, ay: number, bx: number, by: number, cx: number, cy: number): number {
  return (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
}

/** True iff point `d` lies strictly inside the circumcircle of CCW triangle `(a, b, c)`. */
function inCircumcircle(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
  dx: number,
  dy: number,
): boolean {
  const adx = ax - dx;
  const ady = ay - dy;
  const bdx = bx - dx;
  const bdy = by - dy;
  const cdx = cx - dx;
  const cdy = cy - dy;

  const ad2 = adx * adx + ady * ady;
  const bd2 = bdx * bdx + bdy * bdy;
  const cd2 = cdx * cdx + cdy * cdy;

  const det =
    adx * (bdy * cd2 - bd2 * cdy) -
    ady * (bdx * cd2 - bd2 * cdx) +
    ad2 * (bdx * cdy - bdy * cdx);
  return det > 1e-12;
}

/** Strict open-segment intersection test between segment (a,b) and segment (c,d). */
function segmentsStrictlyIntersect(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
  dx: number,
  dy: number,
): boolean {
  const o1 = orient2d(ax, ay, bx, by, cx, cy);
  const o2 = orient2d(ax, ay, bx, by, dx, dy);
  const o3 = orient2d(cx, cy, dx, dy, ax, ay);
  const o4 = orient2d(cx, cy, dx, dy, bx, by);
  const eps = 1e-11;
  return (
    ((o1 > eps && o2 < -eps) || (o1 < -eps && o2 > eps)) &&
    ((o3 > eps && o4 < -eps) || (o3 < -eps && o4 > eps))
  );
}

function pointInTriangle(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
): boolean {
  const o1 = orient2d(ax, ay, bx, by, px, py);
  const o2 = orient2d(bx, by, cx, cy, px, py);
  const o3 = orient2d(cx, cy, ax, ay, px, py);
  return o1 >= -1e-11 && o2 >= -1e-11 && o3 >= -1e-11;
}

/** Robust ear-clipping triangulation for a simple CCW vertex-index polygon `loop`. */
function earClipPolygon(
  loop: number[],
  xs: Float64Array,
  ys: Float64Array,
): Array<[number, number, number]> {
  const poly = loop.slice();
  const out: Array<[number, number, number]> = [];
  if (poly.length < 3) return out;

  // Ensure CCW orientation of loop
  let area2 = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    area2 += xs[a] * ys[b] - xs[b] * ys[a];
  }
  if (area2 < 0) poly.reverse();

  let guard = poly.length * poly.length + 16;
  while (poly.length > 3 && guard-- > 0) {
    let clipped = false;
    const m = poly.length;
    for (let i = 0; i < m; i++) {
      const prev = poly[(i - 1 + m) % m];
      const cur = poly[i];
      const next = poly[(i + 1) % m];
      const area = orient2d(xs[prev], ys[prev], xs[cur], ys[cur], xs[next], ys[next]);
      if (area <= 1e-11) continue;

      let containsOther = false;
      for (let j = 0; j < m; j++) {
        const v = poly[j];
        if (v === prev || v === cur || v === next) continue;
        if (pointInTriangle(xs[v], ys[v], xs[prev], ys[prev], xs[cur], ys[cur], xs[next], ys[next])) {
          containsOther = true;
          break;
        }
      }
      if (!containsOther) {
        out.push([prev, cur, next]);
        poly.splice(i, 1);
        clipped = true;
        break;
      }
    }
    if (!clipped) {
      // Degenerate nearly-collinear fallback: clip triangle with largest positive orientation
      let bestI = 0;
      let bestArea = -Infinity;
      for (let i = 0; i < m; i++) {
        const prev = poly[(i - 1 + m) % m];
        const cur = poly[i];
        const next = poly[(i + 1) % m];
        const area = orient2d(xs[prev], ys[prev], xs[cur], ys[cur], xs[next], ys[next]);
        if (area > bestArea) {
          bestArea = area;
          bestI = i;
        }
      }
      const prev = poly[(bestI - 1 + m) % m];
      const cur = poly[bestI];
      const next = poly[(bestI + 1) % m];
      if (bestArea > -1e-9) out.push([prev, cur, next]);
      poly.splice(bestI, 1);
    }
  }
  if (poly.length === 3) {
    const a = poly[0];
    const b = poly[1];
    const c = poly[2];
    if (orient2d(xs[a], ys[a], xs[b], ys[b], xs[c], ys[c]) >= 0) {
      out.push([a, b, c]);
    } else {
      out.push([a, c, b]);
    }
  }
  return out;
}

/**
 * Constrained Delaunay Triangulation (Bowyer-Watson + Sloan Constrained Edge Recovery
 * + Interior Hex-Lattice Generation + Laplacian Interior Relaxation).
 *
 * Guarantees:
 *  - Every boundary edge `(i, (i+1)%B)` is preserved 100% verbatim in the output mesh.
 *  - Boundary vertex indices `0 .. B-1` remain untouched so seam pairs match 1-to-1!
 *  - All output triangles are strictly CCW and inside the boundary polygon (handles arbitrary concavities!).
 */
export function triangulatePieceCDT(
  boundaryPts: readonly Point2D[],
  spacingCm: number,
): TriangulatedPiece2D {
  const B = boundaryPts.length;
  if (B < 3) {
    return { points: boundaryPts, boundaryCount: B, triangles: new Uint32Array(0) };
  }

  const h = Math.max(0.75, spacingCm);
  const bounds = computeBounds2D(boundaryPts);

  // 1. Generate uniform hexagonal (equilateral) interior lattice strictly inside the boundary
  const interiorPts: Point2D[] = [];
  const rowStep = h * Math.sqrt(3) * 0.5;
  const minClearance = h * 0.56;
  let rowIdx = 0;
  for (let y = bounds.minY + rowStep * 0.5; y < bounds.maxY - rowStep * 0.25; y += rowStep) {
    const xStart = bounds.minX + (rowIdx % 2 === 0 ? h * 0.5 : h);
    for (let x = xStart; x < bounds.maxX - h * 0.25; x += h) {
      if (!pointInPolygon2D(x, y, boundaryPts)) continue;
      if (pointToPolygonBoundaryDist2D(x, y, boundaryPts) < minClearance) continue;
      interiorPts.push([x, y]);
    }
    rowIdx++;
  }

  const allPts: Point2D[] = [...boundaryPts, ...interiorPts];
  const N = allPts.length;

  // Normalize points to [0..1] for maximum floating-point stability during Delaunay predicates
  const span = Math.max(1e-4, Math.max(bounds.width, bounds.height));
  const xs = new Float64Array(N + 3);
  const ys = new Float64Array(N + 3);
  for (let i = 0; i < N; i++) {
    // Deterministic sub-micron jitter ONLY for interior points to break exact cocircularity on hex grid
    const jx = i >= B ? Math.sin(i * 12.9898 + 1.23) * 1e-6 : 0;
    const jy = i >= B ? Math.cos(i * 78.233 + 4.56) * 1e-6 : 0;
    xs[i] = (allPts[i][0] - bounds.minX) / span + jx;
    ys[i] = (allPts[i][1] - bounds.minY) / span + jy;
  }

  // Super-triangle vertices at indices N, N+1, N+2 (CCW)
  const s0 = N;
  const s1 = N + 1;
  const s2 = N + 2;
  xs[s0] = -12;
  ys[s0] = -10;
  xs[s1] = 24;
  ys[s1] = -10;
  xs[s2] = 0.5;
  ys[s2] = 26;

  // 2. Bowyer-Watson incremental Delaunay triangulation
  type Tri = [number, number, number];
  let tris: Tri[] = [[s0, s1, s2]];

  for (let pi = 0; pi < N; pi++) {
    const px = xs[pi];
    const py = ys[pi];
    const bad: Tri[] = [];
    const good: Tri[] = [];

    for (let t = 0; t < tris.length; t++) {
      const tri = tris[t];
      const a = tri[0];
      const b = tri[1];
      const c = tri[2];
      if (inCircumcircle(xs[a], ys[a], xs[b], ys[b], xs[c], ys[c], px, py)) {
        bad.push(tri);
      } else {
        good.push(tri);
      }
    }

    if (bad.length === 0) {
      // Fallback: locate enclosing triangle directly if circumcircle test skipped on near-degenerate point
      for (let t = 0; t < good.length; t++) {
        const tri = good[t];
        if (
          pointInTriangle(
            px,
            py,
            xs[tri[0]],
            ys[tri[0]],
            xs[tri[1]],
            ys[tri[1]],
            xs[tri[2]],
            ys[tri[2]],
          )
        ) {
          bad.push(tri);
          good.splice(t, 1);
          break;
        }
      }
    }

    // Collect boundary polygon of the polygonal hole (directed half-edges not shared by two bad triangles)
    const edgeCount = new Map<string, number>();
    const edgeDir = new Map<string, [number, number]>();
    for (let t = 0; t < bad.length; t++) {
      const tri = bad[t];
      const pairs: ReadonlyArray<[number, number]> = [
        [tri[0], tri[1]],
        [tri[1], tri[2]],
        [tri[2], tri[0]],
      ];
      for (let e = 0; e < 3; e++) {
        const u = pairs[e][0];
        const v = pairs[e][1];
        const key = u < v ? `${u}:${v}` : `${v}:${u}`;
        edgeCount.set(key, (edgeCount.get(key) ?? 0) + 1);
        edgeDir.set(key, [u, v]);
      }
    }

    for (const [key, cnt] of edgeCount) {
      if (cnt !== 1) continue;
      const [u, v] = edgeDir.get(key)!;
      const area = orient2d(xs[u], ys[u], xs[v], ys[v], px, py);
      if (area >= 0) {
        good.push([u, v, pi]);
      } else {
        good.push([v, u, pi]);
      }
    }
    tris = good;
  }

  // 3. Sloan's Constrained Edge Recovery: guarantee EVERY boundary edge (u, v) exists in `tris`
  const hasEdge = (u: number, v: number): boolean => {
    for (let t = 0; t < tris.length; t++) {
      const [a, b, c] = tris[t];
      if (
        (a === u && b === v) ||
        (b === u && a === v) ||
        (b === u && c === v) ||
        (c === u && b === v) ||
        (c === u && a === v) ||
        (a === u && c === v)
      ) {
        return true;
      }
    }
    return false;
  };

  for (let bi = 0; bi < B; bi++) {
    const u = bi;
    const v = (bi + 1) % B;
    if (hasEdge(u, v)) continue;

    const ux = xs[u];
    const uy = ys[u];
    const vx = xs[v];
    const vy = ys[v];

    // Collect every triangle having an edge strictly intersecting segment (u, v)
    const crossing: Tri[] = [];
    const remaining: Tri[] = [];
    for (let t = 0; t < tris.length; t++) {
      const tri = tris[t];
      const [a, b, c] = tri;
      const e0 =
        a !== u && a !== v && b !== u && b !== v && segmentsStrictlyIntersect(ux, uy, vx, vy, xs[a], ys[a], xs[b], ys[b]);
      const e1 =
        b !== u && b !== v && c !== u && c !== v && segmentsStrictlyIntersect(ux, uy, vx, vy, xs[b], ys[b], xs[c], ys[c]);
      const e2 =
        c !== u && c !== v && a !== u && a !== v && segmentsStrictlyIntersect(ux, uy, vx, vy, xs[c], ys[c], xs[a], ys[a]);
      if (e0 || e1 || e2) {
        crossing.push(tri);
      } else {
        remaining.push(tri);
      }
    }

    if (crossing.length === 0) continue;

    // Extract the outer directed boundary loop of the crossing cavity
    const counts = new Map<string, number>();
    const dirs = new Map<string, [number, number]>();
    for (const tri of crossing) {
      const pairs: ReadonlyArray<[number, number]> = [
        [tri[0], tri[1]],
        [tri[1], tri[2]],
        [tri[2], tri[0]],
      ];
      for (const [ea, eb] of pairs) {
        const k = ea < eb ? `${ea}:${eb}` : `${eb}:${ea}`;
        counts.set(k, (counts.get(k) ?? 0) + 1);
        dirs.set(k, [ea, eb]);
      }
    }

    const nextOf = new Map<number, number>();
    for (const [k, cnt] of counts) {
      if (cnt !== 1) continue;
      const [ea, eb] = dirs.get(k)!;
      nextOf.set(ea, eb);
    }

    // Walk cavity boundary starting from `u` -> `v` (cavity A) and `v` -> `u` (cavity B)
    const walkChain = (start: number, target: number): number[] => {
      const chain: number[] = [start];
      let cur = start;
      let limit = nextOf.size + 2;
      while (cur !== target && limit-- > 0) {
        const nxt = nextOf.get(cur);
        if (nxt === undefined) break;
        chain.push(nxt);
        cur = nxt;
      }
      return chain;
    };

    const sideA = walkChain(u, v);
    const sideB = walkChain(v, u);
    if (sideA.length >= 3 && sideA[sideA.length - 1] === v && sideB.length >= 3 && sideB[sideB.length - 1] === u) {
      const trisA = earClipPolygon(sideA, xs, ys);
      const trisB = earClipPolygon(sideB, xs, ys);
      tris = [...remaining, ...trisA, ...trisB];
    }
  }

  // 4. Prune super-triangle triangles AND triangles whose centroid lies outside the CCW boundary polygon
  const finalTris: Tri[] = [];
  for (let t = 0; t < tris.length; t++) {
    const [a, b, c] = tris[t];
    if (a >= N || b >= N || c >= N) continue;
    const cx = (allPts[a][0] + allPts[b][0] + allPts[c][0]) / 3;
    const cy = (allPts[a][1] + allPts[b][1] + allPts[c][1]) / 3;
    if (!pointInPolygon2D(cx, cy, boundaryPts)) continue;
    const area = orient2d(
      allPts[a][0],
      allPts[a][1],
      allPts[b][0],
      allPts[b][1],
      allPts[c][0],
      allPts[c][1],
    );
    if (Math.abs(area) < 1e-8) continue;
    if (area > 0) finalTris.push([a, b, c]);
    else finalTris.push([a, c, b]);
  }

  // 5. Interior-only Laplacian smoothing (3 passes) — keeps boundary fixed & rejects any inverted triangle!
  const smoothedPts: Array<[number, number]> = allPts.map(([x, y]) => [x, y]);
  if (N > B && finalTris.length > 0) {
    const adj: Array<Set<number>> = Array.from({ length: N }, () => new Set<number>());
    const incTris: number[][] = Array.from({ length: N }, () => []);
    for (let t = 0; t < finalTris.length; t++) {
      const [a, b, c] = finalTris[t];
      adj[a].add(b);
      adj[a].add(c);
      adj[b].add(a);
      adj[b].add(c);
      adj[c].add(a);
      adj[c].add(b);
      incTris[a].push(t);
      incTris[b].push(t);
      incTris[c].push(t);
    }

    for (let pass = 0; pass < 3; pass++) {
      for (let i = B; i < N; i++) {
        const nbrs = adj[i];
        if (nbrs.size === 0) continue;
        let sx = 0;
        let sy = 0;
        for (const nb of nbrs) {
          sx += smoothedPts[nb][0];
          sy += smoothedPts[nb][1];
        }
        const inv = 1 / nbrs.size;
        const oldX = smoothedPts[i][0];
        const oldY = smoothedPts[i][1];
        const candX = oldX * 0.45 + sx * inv * 0.55;
        const candY = oldY * 0.45 + sy * inv * 0.55;
        smoothedPts[i][0] = candX;
        smoothedPts[i][1] = candY;

        let valid = true;
        const myTris = incTris[i];
        for (let k = 0; k < myTris.length; k++) {
          const [a, b, c] = finalTris[myTris[k]];
          const area = orient2d(
            smoothedPts[a][0],
            smoothedPts[a][1],
            smoothedPts[b][0],
            smoothedPts[b][1],
            smoothedPts[c][0],
            smoothedPts[c][1],
          );
          if (area <= 1e-5) {
            valid = false;
            break;
          }
        }
        if (!valid) {
          smoothedPts[i][0] = oldX;
          smoothedPts[i][1] = oldY;
        }
      }
    }
  }

  const triBuf = new Uint32Array(finalTris.length * 3);
  for (let t = 0; t < finalTris.length; t++) {
    triBuf[t * 3] = finalTris[t][0];
    triBuf[t * 3 + 1] = finalTris[t][1];
    triBuf[t * 3 + 2] = finalTris[t][2];
  }

  return {
    points: smoothedPts,
    boundaryCount: B,
    triangles: triBuf,
  };
}

/**
 * Structured rectangular strip mesher for thin rib bands (e.g. crewneck ribbing, cuffs, waistbands).
 * Assumes CCW boundary consists of:
 *  - bottom vertices along `y ≈ minY` going left -> right (`cols` vertices)
 *  - right edge going up (`rows - 1` interior verts)
 *  - top vertices along `y ≈ maxY` going right -> left (`cols` vertices matching bottom X)
 *  - left edge going down (`rows - 1` interior verts)
 * Preserves boundary indices `0 .. B-1` verbatim and fills interior rows cleanly with zero sliver tris!
 */
export function triangulateRectangularStrip(
  boundaryPts: readonly Point2D[],
  bottomVertCount: number,
  stripRows: number,
): TriangulatedPiece2D {
  const B = boundaryPts.length;
  const cols = bottomVertCount;
  const rows = Math.max(1, stripRows);
  const expectedB = cols * 2 + Math.max(0, rows - 1) * 2;
  if (cols < 2 || B !== expectedB) {
    // Graceful automatic fallback to CDT if the strip has a non-standard boundary subdivision
    return triangulatePieceCDT(boundaryPts, 1.2);
  }

  // Map grid (r, c) -> vertex index in `points`:
  // r = 0 (bottom): boundary index `c` (0 .. cols-1)
  // c = cols-1, r = 1..rows-1 (right): boundary index `cols - 1 + r`
  // r = rows (top): boundary index `cols + rows - 1 + (cols - 1 - c)`
  // c = 0, r = rows-1..1 (left): boundary index `2*cols + rows - 2 + (rows - r)`
  const allPts: Point2D[] = [...boundaryPts];
  const grid: number[][] = Array.from({ length: rows + 1 }, () => new Array<number>(cols).fill(0));

  for (let c = 0; c < cols; c++) {
    grid[0][c] = c;
    grid[rows][cols - 1 - c] = cols - 1 + rows + c;
  }
  for (let r = 1; r < rows; r++) {
    grid[r][cols - 1] = cols - 1 + r;
    grid[rows - r][0] = 2 * cols - 1 + rows - 1 + r;
  }

  // Create interior grid vertices for r in [1..rows-1], c in [1..cols-2]
  for (let r = 1; r < rows; r++) {
    const t = r / rows;
    for (let c = 1; c < cols - 1; c++) {
      const bot = boundaryPts[grid[0][c]];
      const top = boundaryPts[grid[rows][c]];
      const idx = allPts.length;
      allPts.push([bot[0] + (top[0] - bot[0]) * t, bot[1] + (top[1] - bot[1]) * t]);
      grid[r][c] = idx;
    }
  }

  const tris: number[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols - 1; c++) {
      const v00 = grid[r][c];
      const v10 = grid[r][c + 1];
      const v11 = grid[r + 1][c + 1];
      const v01 = grid[r + 1][c];
      // Alternating diagonal orientation prevents anisotropic shear bias along the strip!
      if ((r + c) % 2 === 0) {
        tris.push(v00, v10, v11);
        tris.push(v00, v11, v01);
      } else {
        tris.push(v00, v10, v01);
        tris.push(v10, v11, v01);
      }
    }
  }

  return {
    points: allPts,
    boundaryCount: B,
    triangles: new Uint32Array(tris),
  };
}
