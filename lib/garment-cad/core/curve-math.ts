import type { Bounds2D, CurveSegment2D, Point2D } from './types';

export function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / Math.max(1e-7, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function dist2D(a: Point2D, b: Point2D): number {
  return Math.hypot(b[0] - a[0], b[1] - a[1]);
}

export function lineSeg(p0: Point2D, p1: Point2D): CurveSegment2D {
  return { kind: 'line', p0, p1 };
}

export function cubicSeg(
  p0: Point2D,
  p1: Point2D,
  p2: Point2D,
  p3: Point2D,
): CurveSegment2D {
  return { kind: 'cubic', p0, p1, p2, p3 };
}

/** Mirror a curve segment horizontally (`x -> -x`) AND optionally reverse direction to maintain CCW order. */
export function mirrorSegmentX(seg: CurveSegment2D, reverse = false): CurveSegment2D {
  const mx = (p: Point2D): Point2D => [-p[0], p[1]];
  if (seg.kind === 'line') {
    const a = mx(seg.p0);
    const b = mx(seg.p1);
    return reverse ? lineSeg(b, a) : lineSeg(a, b);
  }
  const a = mx(seg.p0);
  const b = mx(seg.p1);
  const c = mx(seg.p2);
  const d = mx(seg.p3);
  return reverse ? cubicSeg(d, c, b, a) : cubicSeg(a, b, c, d);
}

/** Mirror an entire chain of curve segments horizontally and reverse traversal order (keeps CCW invariant!). */
export function mirrorSegmentsCCW(segs: readonly CurveSegment2D[]): CurveSegment2D[] {
  const out: CurveSegment2D[] = [];
  for (let i = segs.length - 1; i >= 0; i--) {
    out.push(mirrorSegmentX(segs[i], true));
  }
  return out;
}

export function evalCurveSegment(seg: CurveSegment2D, t: number): Point2D {
  const u = clamp(t, 0, 1);
  if (seg.kind === 'line') {
    return [lerp(seg.p0[0], seg.p1[0], u), lerp(seg.p0[1], seg.p1[1], u)];
  }
  const inv = 1 - u;
  const inv2 = inv * inv;
  const inv3 = inv2 * inv;
  const u2 = u * u;
  const u3 = u2 * u;
  return [
    inv3 * seg.p0[0] + 3 * inv2 * u * seg.p1[0] + 3 * inv * u2 * seg.p2[0] + u3 * seg.p3[0],
    inv3 * seg.p0[1] + 3 * inv2 * u * seg.p1[1] + 3 * inv * u2 * seg.p2[1] + u3 * seg.p3[1],
  ];
}

/** Dense polyline sampling of a chain of curve segments for exact arc-length measurement. */
export function flattenSegments(
  segments: readonly CurveSegment2D[],
  stepsPerCubic = 24,
): Point2D[] {
  const pts: Point2D[] = [];
  for (let s = 0; s < segments.length; s++) {
    const seg = segments[s];
    const steps = seg.kind === 'line' ? 1 : stepsPerCubic;
    const start = s === 0 ? 0 : 1;
    for (let i = start; i <= steps; i++) {
      pts.push(evalCurveSegment(seg, i / steps));
    }
  }
  return pts;
}

export function polylineLength(pts: readonly Point2D[]): number {
  let len = 0;
  for (let i = 1; i < pts.length; i++) {
    len += dist2D(pts[i - 1], pts[i]);
  }
  return len;
}

export function measureSegmentsLength(
  segments: readonly CurveSegment2D[],
  stepsPerCubic = 24,
): number {
  return polylineLength(flattenSegments(segments, stepsPerCubic));
}

/**
 * Resample a chain of 2D curve segments into `numSubdivisions + 1` points spaced
 * strictly uniformly by arc length (including exact endpoints `[0]` and `[numSubdivisions]`).
 */
export function sampleSegmentsArcLength(
  segments: readonly CurveSegment2D[],
  numSubdivisions: number,
  stepsPerCubic = 32,
): Point2D[] {
  const n = Math.max(1, Math.round(numSubdivisions));
  const dense = flattenSegments(segments, stepsPerCubic);
  if (dense.length < 2) {
    const p = dense[0] ?? ([0, 0] as Point2D);
    return Array.from({ length: n + 1 }, () => p);
  }

  const cum = new Float64Array(dense.length);
  cum[0] = 0;
  for (let i = 1; i < dense.length; i++) {
    cum[i] = cum[i - 1] + dist2D(dense[i - 1], dense[i]);
  }
  const total = cum[dense.length - 1];
  if (total < 1e-8) {
    return Array.from({ length: n + 1 }, () => dense[0]);
  }

  const out: Point2D[] = [dense[0]];
  let cursor = 1;
  for (let k = 1; k < n; k++) {
    const target = (total * k) / n;
    while (cursor < dense.length - 1 && cum[cursor] < target) {
      cursor++;
    }
    const prevD = cum[cursor - 1];
    const nextD = cum[cursor];
    const span = nextD - prevD;
    const f = span > 1e-9 ? clamp((target - prevD) / span, 0, 1) : 0;
    const a = dense[cursor - 1];
    const b = dense[cursor];
    out.push([lerp(a[0], b[0], f), lerp(a[1], b[1], f)]);
  }
  out.push(dense[dense.length - 1]);
  return out;
}

/** Sample point & left-hand unit normal at arc fraction `frac ∈ [0..1]` along a curve chain. */
export function sampleSegmentsAtFraction(
  segments: readonly CurveSegment2D[],
  frac: number,
  inwardFlip = 1,
): { point: Point2D; inwardNormal: Point2D } {
  const pts = flattenSegments(segments, 24);
  if (pts.length < 2) {
    return { point: pts[0] ?? [0, 0], inwardNormal: [0, 1] };
  }
  const total = Math.max(1e-6, polylineLength(pts));
  const target = clamp(frac, 0, 1) * total;
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const seg = dist2D(a, b);
    if (acc + seg >= target || i === pts.length - 1) {
      const t = seg > 1e-7 ? clamp((target - acc) / seg, 0, 1) : 0;
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const inv = 1 / Math.max(1e-7, seg);
      return {
        point: [a[0] + dx * t, a[1] + dy * t],
        inwardNormal: [-dy * inv * inwardFlip, dx * inv * inwardFlip],
      };
    }
    acc += seg;
  }
  return { point: pts[pts.length - 1], inwardNormal: [0, 1] };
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
  for (let i = 0; i < pts.length; i++) {
    const x = pts[i][0];
    const y = pts[i][1];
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

/** Ray-casting strict point-in-polygon test. */
export function pointInPolygon2D(px: number, py: number, poly: readonly Point2D[]): boolean {
  let inside = false;
  const n = poly.length;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = poly[i][0];
    const yi = poly[i][1];
    const xj = poly[j][0];
    const yj = poly[j][1];
    const intersect =
      yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/** Squared distance from point `(px, py)` to segment `(ax, ay)-(bx, by)`. */
export function pointToSegmentDistSq2D(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  const t = lenSq > 1e-12 ? clamp(((px - ax) * dx + (py - ay) * dy) / lenSq, 0, 1) : 0;
  const cx = ax + dx * t;
  const cy = ay + dy * t;
  const ex = px - cx;
  const ey = py - cy;
  return ex * ex + ey * ey;
}

/** Minimum distance from point `(px, py)` to any boundary edge of a closed polygon. */
export function pointToPolygonBoundaryDist2D(
  px: number,
  py: number,
  poly: readonly Point2D[],
): number {
  let bestSq = Infinity;
  const n = poly.length;
  for (let i = 0; i < n; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % n];
    const d2 = pointToSegmentDistSq2D(px, py, a[0], a[1], b[0], b[1]);
    if (d2 < bestSq) bestSq = d2;
  }
  return Math.sqrt(bestSq);
}

/**
 * Outward offset of a CCW polygon with per-edge allowance `allowanceByEdge[i]` (miter-clamped).
 */
export function offsetPolygonWithAllowances(
  ccwPoints: readonly Point2D[],
  allowanceByEdge: readonly number[],
): Point2D[] {
  const n = ccwPoints.length;
  if (n < 3) return [...ccwPoints];

  const cleanPts: Point2D[] = [];
  const cleanAllow: number[] = [];
  for (let i = 0; i < n; i++) {
    const cur = ccwPoints[i];
    const prev = cleanPts[cleanPts.length - 1];
    if (!prev || dist2D(cur, prev) > 1e-4) {
      cleanPts.push(cur);
      cleanAllow.push(Math.max(0, allowanceByEdge[i] ?? 0));
    }
  }
  if (cleanPts.length > 2 && dist2D(cleanPts[0], cleanPts[cleanPts.length - 1]) <= 1e-4) {
    cleanPts.pop();
    cleanAllow.pop();
  }
  const m = cleanPts.length;
  if (m < 3) return cleanPts;

  const normals: Point2D[] = [];
  for (let i = 0; i < m; i++) {
    const a = cleanPts[i];
    const b = cleanPts[(i + 1) % m];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.max(1e-7, Math.hypot(dx, dy));
    // Outward unit normal for CCW edge (a -> b) is (dy, -dx) / len
    normals.push([dy / len, -dx / len]);
  }

  const out: Point2D[] = [];
  for (let i = 0; i < m; i++) {
    const prevIdx = (i - 1 + m) % m;
    const p = cleanPts[i];
    const n1 = normals[prevIdx];
    const n2 = normals[i];
    const d1 = cleanAllow[prevIdx];
    const d2 = cleanAllow[i];
    const det = n1[0] * n2[1] - n1[1] * n2[0];
    if (Math.abs(det) < 1e-3) {
      const avgD = 0.5 * (d1 + d2);
      const nx = n1[0] + n2[0];
      const ny = n1[1] + n2[1];
      const nl = Math.max(1e-7, Math.hypot(nx, ny));
      out.push([p[0] + (nx / nl) * avgD, p[1] + (ny / nl) * avgD]);
    } else {
      let ox = (d1 * n2[1] - d2 * n1[1]) / det;
      let oy = (n1[0] * d2 - n2[0] * d1) / det;
      const maxMiter = Math.max(d1, d2) * 1.85;
      const d = Math.hypot(ox, oy);
      if (d > maxMiter && d > 1e-7) {
        const s = maxMiter / d;
        ox *= s;
        oy *= s;
      }
      out.push([p[0] + ox, p[1] + oy]);
    }
  }
  return out;
}

/**
 * Build half of a Set-In sleeve cap S-bell curve (from underarm `(sign*bicepHalfW, underarmY)` up to crown `(0, underarmY + capHeight)`).
 * `xSign`: `+1` puts the curve on +X, `-1` on -X. `isFront`: deeper lower scoop for anatomical front armhole!
 */
export function buildSleeveCapSegments(opts: {
  bicepHalfWCm: number;
  capHeightCm: number;
  underarmYCm: number;
  xSign: 1 | -1;
  isFront: boolean;
  /** Direction: 'up' goes underarm -> crown; 'down' goes crown -> underarm. */
  direction: 'up' | 'down';
}): CurveSegment2D[] {
  const { bicepHalfWCm: bw, capHeightCm: ch, underarmYCm: uy, xSign, isFront, direction } = opts;
  const hollow = isFront ? 0.08 : -0.04;

  const p0: Point2D = [xSign * bw, uy];
  const pMid: Point2D = [
    xSign * bw * (0.52 - hollow * 0.55),
    uy + ch * (0.48 - hollow * 0.35),
  ];
  const pCrown: Point2D = [0, uy + ch];

  const lower = cubicSeg(
    p0,
    [xSign * bw * (0.76 - hollow), uy + ch * 0.04],
    [xSign * bw * (0.64 - hollow * 0.85), uy + ch * 0.24],
    pMid,
  );
  const upper = cubicSeg(
    pMid,
    [xSign * bw * (0.38 - hollow * 0.25), uy + ch * 0.78],
    [xSign * bw * 0.22, uy + ch],
    pCrown,
  );

  if (direction === 'up') {
    return [lower, upper];
  }
  // Reverse segment order and control points for crown -> underarm
  return [
    cubicSeg(pCrown, [xSign * bw * 0.22, uy + ch], [xSign * bw * (0.38 - hollow * 0.25), uy + ch * 0.78], pMid),
    cubicSeg(pMid, [xSign * bw * (0.64 - hollow * 0.85), uy + ch * 0.24], [xSign * bw * (0.76 - hollow), uy + ch * 0.04], p0),
  ];
}

/**
 * Bisection solver matching Set-In sleeve cap arc length to `armholeCircCm * (1 + easeRatio)`
 * within 0.02 cm!
 */
export function solveSleeveBicepHalfWidth(opts: {
  targetArmholeCircCm: number;
  capHeightCm: number;
  minBicepHalfWCm: number;
  maxBicepHalfWCm: number;
  targetEaseRatio?: number;
}): { bicepHalfWCm: number; capArcLengthCm: number; easePct: number } {
  const easeRatio = opts.targetEaseRatio ?? 0.032;
  const targetArc = opts.targetArmholeCircCm * (1 + easeRatio);

  const measure = (halfW: number): number => {
    const front = buildSleeveCapSegments({
      bicepHalfWCm: halfW,
      capHeightCm: opts.capHeightCm,
      underarmYCm: 0,
      xSign: 1,
      isFront: true,
      direction: 'up',
    });
    const back = buildSleeveCapSegments({
      bicepHalfWCm: halfW,
      capHeightCm: opts.capHeightCm,
      underarmYCm: 0,
      xSign: -1,
      isFront: false,
      direction: 'up',
    });
    return measureSegmentsLength(front, 20) + measureSegmentsLength(back, 20);
  };

  let lo = opts.minBicepHalfWCm;
  let hi = opts.maxBicepHalfWCm;
  for (let i = 0; i < 20; i++) {
    const mid = 0.5 * (lo + hi);
    if (measure(mid) < targetArc) lo = mid;
    else hi = mid;
  }
  const bicepHalfWCm = Math.round(((lo + hi) * 0.5) * 100) / 100;
  const capArcLengthCm = measure(bicepHalfWCm);
  const easePct =
    ((capArcLengthCm - opts.targetArmholeCircCm) / Math.max(1, opts.targetArmholeCircCm)) * 100;

  return { bicepHalfWCm, capArcLengthCm, easePct };
}
