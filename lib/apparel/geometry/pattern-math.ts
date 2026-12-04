import type { Bounds2D, Point2D } from '../types';

export function cubicBezier2D(
  p0: Point2D,
  p1: Point2D,
  p2: Point2D,
  p3: Point2D,
  t: number,
): Point2D {
  const u = 1 - t;
  const tt = t * t;
  const uu = u * u;
  const uuu = uu * u;
  const ttt = tt * t;
  return [
    uuu * p0[0] + 3 * uu * t * p1[0] + 3 * u * tt * p2[0] + ttt * p3[0],
    uuu * p0[1] + 3 * uu * t * p1[1] + 3 * u * tt * p2[1] + ttt * p3[1],
  ];
}

export function sampleCubicBezier(
  p0: Point2D,
  p1: Point2D,
  p2: Point2D,
  p3: Point2D,
  steps: number,
  includeStart = true,
): Point2D[] {
  const out: Point2D[] = [];
  const start = includeStart ? 0 : 1;
  for (let i = start; i <= steps; i++) {
    out.push(cubicBezier2D(p0, p1, p2, p3, i / steps));
  }
  return out;
}

export function polylineLength(pts: readonly Point2D[]): number {
  let len = 0;
  for (let i = 1; i < pts.length; i++) {
    len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  }
  return len;
}

export function signedPolygonArea(pts: readonly Point2D[]): number {
  let area2 = 0;
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    area2 += a[0] * b[1] - b[0] * a[1];
  }
  return area2 * 0.5;
}

export function ensureCCW(pts: readonly Point2D[]): Point2D[] {
  const copy = pts.map((p): Point2D => [p[0], p[1]]);
  if (signedPolygonArea(copy) < 0) copy.reverse();
  return copy;
}

export function computeBounds2D(pts: readonly Point2D[]): Bounds2D {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of pts) {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  if (!Number.isFinite(minX)) {
    return { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 };
  }
  return {
    minX,
    minY,
    maxX,
    maxY,
    width: maxX - minX,
    height: maxY - minY,
  };
}

export function translatePoints2D(pts: readonly Point2D[], dx: number, dy: number): Point2D[] {
  return pts.map(([x, y]): Point2D => [x + dx, y + dy]);
}

/**
 * Compute an outward offset polygon for sewing/hem allowance from a CCW contour.
 * `edgeAllowanceFn(a, b)` returns the outward offset in cm for each edge (e.g. hemAllowanceCm along
 * bottom hem `y ≈ 0`, seamAllowanceCm elsewhere). Miter joins are safely clamped to avoid spikes.
 */
export function offsetPolygonOutward(
  ccwContour: readonly Point2D[],
  edgeAllowanceFn: (a: Point2D, b: Point2D) => number,
): Point2D[] {
  const pts = ensureCCW(ccwContour);
  const n = pts.length;
  if (n < 3) return pts;

  // Remove near-duplicate consecutive vertices so edge normals stay stable.
  const clean: Point2D[] = [];
  for (let i = 0; i < n; i++) {
    const cur = pts[i];
    const prev = clean[clean.length - 1];
    if (!prev || Math.hypot(cur[0] - prev[0], cur[1] - prev[1]) > 1e-4) {
      clean.push(cur);
    }
  }
  if (clean.length > 2) {
    const first = clean[0];
    const last = clean[clean.length - 1];
    if (Math.hypot(first[0] - last[0], first[1] - last[1]) <= 1e-4) {
      clean.pop();
    }
  }
  const m = clean.length;
  if (m < 3) return clean;

  // Outward unit normal for each CCW edge: (dy, -dx) / len
  const normals: Point2D[] = [];
  const offsets: number[] = [];
  for (let i = 0; i < m; i++) {
    const a = clean[i];
    const b = clean[(i + 1) % m];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.max(1e-6, Math.hypot(dx, dy));
    normals.push([dy / len, -dx / len]);
    offsets.push(Math.max(0, edgeAllowanceFn(a, b)));
  }

  const out: Point2D[] = [];
  for (let i = 0; i < m; i++) {
    const prevIdx = (i - 1 + m) % m;
    const p = clean[i];
    const n1 = normals[prevIdx];
    const n2 = normals[i];
    const d1 = offsets[prevIdx];
    const d2 = offsets[i];

    // Intersect the two shifted edge lines:
    // dot(X - p, n1) = d1  AND  dot(X - p, n2) = d2
    const det = n1[0] * n2[1] - n1[1] * n2[0];
    if (Math.abs(det) < 1e-3) {
      const avgD = 0.5 * (d1 + d2);
      const nx = n1[0] + n2[0];
      const ny = n1[1] + n2[1];
      const nl = Math.max(1e-6, Math.hypot(nx, ny));
      out.push([p[0] + (nx / nl) * avgD, p[1] + (ny / nl) * avgD]);
    } else {
      let ox = (d1 * n2[1] - d2 * n1[1]) / det;
      let oy = (n1[0] * d2 - n2[0] * d1) / det;
      const maxMiter = Math.max(d1, d2) * 1.85;
      const dist = Math.hypot(ox, oy);
      if (dist > maxMiter && dist > 1e-6) {
        const s = maxMiter / dist;
        ox *= s;
        oy *= s;
      }
      out.push([p[0] + ox, p[1] + oy]);
    }
  }
  return out;
}

/**
 * Sample a point and unit inward normal at normalized arc fraction `frac ∈ [0..1]` along a polyline.
 * Assumes `sideSign = +1` for CCW left-to-right or `-1` to flip inward normal.
 */
export function samplePolylineAtFraction(
  pts: readonly Point2D[],
  frac: number,
  inwardFlip = 1,
): { point: Point2D; inwardNormal: Point2D } {
  if (pts.length < 2) {
    return { point: pts[0] ?? [0, 0], inwardNormal: [0, 1] };
  }
  const total = Math.max(1e-6, polylineLength(pts));
  const target = Math.max(0, Math.min(1, frac)) * total;
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const seg = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (acc + seg >= target || i === pts.length - 1) {
      const t = seg > 1e-6 ? Math.max(0, Math.min(1, (target - acc) / seg)) : 0;
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const len = Math.max(1e-6, seg);
      // Left-hand normal of segment a->b is (-dy/len, dx/len)
      return {
        point: [a[0] + dx * t, a[1] + dy * t],
        inwardNormal: [(-dy / len) * inwardFlip, (dx / len) * inwardFlip],
      };
    }
    acc += seg;
  }
  const last = pts[pts.length - 1];
  return { point: last, inwardNormal: [0, 1] };
}

/**
 * Evaluate the half-sleeve cap curve (smooth S-bell shape from underarm up to crown)
 * for given `bicepHalfW`, `capHeight`, and front/back asymmetry.
 */
export function buildSleeveCapCurve(
  bicepHalfW: number,
  capHeight: number,
  underarmY: number,
  side: 'front' | 'back',
  steps = 20,
): Point2D[] {
  // Crown at (0, underarmY + capHeight); underarm at (sign * bicepHalfW, underarmY)
  // Front side is at +X (or -X depending on mirror); here we draft in local coordinates where
  // -X is back cap and +X is front cap so we can easily mirror for Left/Right sleeves.
  const sign = side === 'front' ? 1 : -1;
  const hollow = side === 'front' ? 0.08 : -0.05; // Front cap slightly scooped at lower half, back fuller

  const p0: Point2D = [sign * bicepHalfW, underarmY];
  const pMid: Point2D = [
    sign * bicepHalfW * (0.52 - hollow * 0.6),
    underarmY + capHeight * (0.48 - hollow * 0.4),
  ];
  const pCrown: Point2D = [0, underarmY + capHeight];

  // Lower S-concave segment (underarm -> inflection mid)
  const lower = sampleCubicBezier(
    p0,
    [sign * bicepHalfW * (0.76 - hollow), underarmY + capHeight * 0.04],
    [sign * bicepHalfW * (0.64 - hollow * 0.9), underarmY + capHeight * 0.24],
    pMid,
    Math.floor(steps / 2),
    true,
  );
  // Upper bell-convex segment (inflection mid -> crown with horizontal tangent at top)
  const upper = sampleCubicBezier(
    pMid,
    [sign * bicepHalfW * (0.38 - hollow * 0.25), underarmY + capHeight * 0.78],
    [sign * bicepHalfW * 0.22, underarmY + capHeight],
    pCrown,
    Math.ceil(steps / 2),
    false,
  );

  return [...lower, ...upper];
}

/**
 * Solve bicep half-width so the combined front + back sleeve cap seam arc length matches
 * `targetArmholeCirc * (1 + targetEase)` within 0.05 cm!
 */
export function solveSleeveCapGeometry(opts: {
  targetArmholeCircCm: number;
  capHeightCm: number;
  minBicepHalfWCm: number;
  maxBicepHalfWCm: number;
  targetEaseRatio?: number;
}): {
  bicepHalfWCm: number;
  capHeightCm: number;
  capArcLengthCm: number;
  easePct: number;
} {
  const easeRatio = opts.targetEaseRatio ?? 0.035;
  const targetArc = opts.targetArmholeCircCm * (1 + easeRatio);

  const measureArc = (halfW: number): number => {
    const front = buildSleeveCapCurve(halfW, opts.capHeightCm, 0, 'front', 18);
    const back = buildSleeveCapCurve(halfW, opts.capHeightCm, 0, 'back', 18);
    return polylineLength(front) + polylineLength(back);
  };

  let lo = opts.minBicepHalfWCm;
  let hi = opts.maxBicepHalfWCm;
  for (let iter = 0; iter < 18; iter++) {
    const mid = 0.5 * (lo + hi);
    if (measureArc(mid) < targetArc) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  const bicepHalfWCm = Math.round(((lo + hi) * 0.5) * 100) / 100;
  const capArcLengthCm = measureArc(bicepHalfWCm);
  const easePct = ((capArcLengthCm - opts.targetArmholeCircCm) / Math.max(1, opts.targetArmholeCircCm)) * 100;

  return {
    bicepHalfWCm,
    capHeightCm: opts.capHeightCm,
    capArcLengthCm,
    easePct,
  };
}
