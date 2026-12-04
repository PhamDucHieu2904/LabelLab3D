import * as THREE from 'three';
import type {
  Bounds2D,
  GarmentParams,
  GarmentPatternPieceId,
  GarmentPrintZoneId,
  PatternNotch2D,
  PatternPiece2D,
  PatternPrintBox2D,
  Point2D,
  SolvedGarmentPattern,
} from './types';
import { resolveSizeAndFitMeasurements } from './grading';
import {
  computeBounds2D,
  ensureCCW,
  offsetPolygonOutward,
  signedPolygonArea,
} from './geometry/pattern-math';
import { TSHIRT_UV_ATLAS } from './geometry/tshirt-mesh-builder';

/**
 * Exact normalized [0..1]x[0..1] UV boundary contours extracted directly from
 * `public/models/apparel/studio-tshirt.glb` (TEE-02 Drop-Shoulder Cloth T-Shirt).
 * Used as instant SSR / pre-decode fallback; live 3D meshes also extract directly from BufferGeometry!
 */
export const STUDIO_TSHIRT_FALLBACK_UV_CONTOURS: Readonly<
  Record<GarmentPrintZoneId, readonly Point2D[]>
> = Object.freeze({
  front: [
    [0.0022, 0.9585],
    [0, 0.9856],
    [0.5001, 1],
    [0.9998, 0.9856],
    [0.9396, 0.3026],
    [0.9234, 0.272],
    [0.91, 0.2405],
    [0.8995, 0.2085],
    [0.8909, 0.1695],
    [0.8874, 0.1368],
    [0.8871, 0.1038],
    [0.8925, 0.0579],
    [0.8253, 0.0379],
    [0.6546, 0],
    [0.6434, 0.0322],
    [0.6396, 0.0383],
    [0.6348, 0.044],
    [0.6294, 0.0493],
    [0.6233, 0.054],
    [0.594, 0.0689],
    [0.5692, 0.0759],
    [0.5431, 0.0803],
    [0.5077, 0.0823],
    [0.472, 0.0803],
    [0.4459, 0.0762],
    [0.4128, 0.0669],
    [0.3902, 0.0564],
    [0.3714, 0.0422],
    [0.358, 0.0249],
    [0.3456, 0],
    [0.1749, 0.0379],
    [0.1077, 0.0579],
    [0.1134, 0.084],
    [0.1172, 0.1172],
    [0.1156, 0.1636],
    [0.1099, 0.1963],
    [0.1022, 0.2225],
    [0.086, 0.2603],
    [0.0602, 0.3026],
  ],
  back: [
    [0.0016, 0.9834],
    [0, 1],
    [1, 1],
    [0.9384, 0.3368],
    [0.9288, 0.3114],
    [0.9183, 0.2725],
    [0.9097, 0.2134],
    [0.9087, 0.1607],
    [0.911, 0.1277],
    [0.9173, 0.0816],
    [0.9285, 0.0295],
    [0.8782, 0.0205],
    [0.68, 0],
    [0.6584, 0.0203],
    [0.6517, 0.0244],
    [0.6447, 0.0283],
    [0.637, 0.0315],
    [0.6294, 0.0344],
    [0.6042, 0.04],
    [0.5609, 0.0437],
    [0.4472, 0.044],
    [0.3867, 0.0386],
    [0.3784, 0.0366],
    [0.3701, 0.0344],
    [0.3475, 0.0244],
    [0.3411, 0.0203],
    [0.3351, 0.0156],
    [0.3195, 0],
    [0.1214, 0.0205],
    [0.071, 0.0295],
    [0.0819, 0.0816],
    [0.0863, 0.1209],
    [0.0879, 0.1538],
    [0.0866, 0.2],
    [0.0784, 0.2654],
    [0.0612, 0.3368],
  ],
  'left-sleeve': [
    [0.094, 0.8895],
    [0.1573, 0.9204],
    [0.2105, 0.9425],
    [0.2745, 0.9647],
    [0.328, 0.979],
    [0.3924, 0.9913],
    [0.4462, 0.9976],
    [0.5001, 1],
    [0.5541, 0.9987],
    [0.6188, 0.9917],
    [0.6725, 0.9819],
    [0.726, 0.9678],
    [0.79, 0.946],
    [0.8537, 0.9187],
    [0.8852, 0.9029],
    [0.9377, 0.8734],
    [1, 0.8337],
    [0.9619, 0.2756],
    [0.9558, 0],
    [0.0396, 0],
    [0.0396, 0.2759],
    [0, 0.8348],
  ],
  'right-sleeve': [
    [0.1043, 0.8973],
    [0.1463, 0.9187],
    [0.21, 0.946],
    [0.274, 0.9678],
    [0.3275, 0.9819],
    [0.3812, 0.9917],
    [0.4459, 0.9987],
    [0.4999, 1],
    [0.5538, 0.9976],
    [0.6076, 0.9913],
    [0.672, 0.979],
    [0.7255, 0.9647],
    [0.779, 0.9464],
    [0.8427, 0.9204],
    [0.8955, 0.8951],
    [0.9375, 0.8723],
    [1, 0.8348],
    [0.9604, 0.2759],
    [0.9604, 0],
    [0.0442, 0],
    [0.0381, 0.2756],
    [0, 0.8337],
    [0.0415, 0.8607],
  ],
});

/** Measured isometric Male/Female M baseline physical UV extents (cm) of `studio-tshirt.glb`. */
const STUDIO_TSHIRT_BASELINE_UV_CM: Readonly<
  Record<'male' | 'female', Readonly<Record<GarmentPrintZoneId, { w: number; h: number }>>>
> = Object.freeze({
  male: {
    front: { w: 50.0, h: 74.4 },
    back: { w: 55.3, h: 75.7 },
    'left-sleeve': { w: 45.9, h: 18.5 },
    'right-sleeve': { w: 46.3, h: 18.5 },
  },
  female: {
    front: { w: 56.2, h: 74.8 },
    back: { w: 55.7, h: 75.6 },
    'left-sleeve': { w: 45.5, h: 18.7 },
    'right-sleeve': { w: 45.4, h: 18.7 },
  },
});

export interface ExtractedPanelUvGeometry {
  readonly zoneId: GarmentPrintZoneId;
  /** Exact normalized [0..1]x[0..1] UV boundary polygon (v=0 top, v=1 bottom). */
  readonly uvContour: readonly Point2D[];
  /** Physical width of the [0..1] U span on the live 3D garment (cm). */
  readonly widthCm: number;
  /** Physical height of the [0..1] V span on the live 3D garment (cm). */
  readonly heightCm: number;
}

export interface ApparelPanelDielineSpec {
  readonly zoneId: GarmentPrintZoneId;
  /** Physical size of the actual garment panel [0..1] UV box (cm). */
  readonly innerWidthCm: number;
  readonly innerHeightCm: number;
  /** Total ArtworkEditor frame size including bleed/safe margin (mm). */
  readonly frameWidthMm: number;
  readonly frameHeightMm: number;
  /** Normalized left/right & top/bottom padding fraction of the inner [0..1] UV box inside the frame. */
  readonly padFracX: number;
  readonly padFracY: number;
  /** Bleed allowance outside the finished garment seam contour (cm). */
  readonly bleedCm: number;
  /** Exact normalized [0..1]x[0..1] UV sew contour of the current garment mesh. */
  readonly uvContour: readonly Point2D[];
  /** Crisp vector SVG markup matching the frame aspect ratio 1:1. */
  readonly guideSvg: string;
  /** Ready-to-use `data:image/svg+xml;charset=utf-8,...` URI for `ArtworkEditor`. */
  readonly guideSrc: string;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function fmt(n: number): string {
  const r = Math.round(n * 100) / 100;
  return Number(r.toFixed(2)).toString();
}

function rdpSimplify(pts: readonly Point2D[], eps: number): Point2D[] {
  if (pts.length <= 3) return [...pts];
  const a = pts[0];
  const b = pts[pts.length - 1];
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = Math.hypot(dx, dy) || 1e-9;
  let maxD = 0;
  let idx = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const d = Math.abs((pts[i][0] - a[0]) * dy - (pts[i][1] - a[1]) * dx) / len;
    if (d > maxD) {
      maxD = d;
      idx = i;
    }
  }
  if (maxD > eps) {
    const left = rdpSimplify(pts.slice(0, idx + 1), eps);
    const right = rdpSimplify(pts.slice(idx), eps);
    return left.slice(0, -1).concat(right);
  }
  return [a, b];
}

function simplifyClosedLoop(pts: readonly Point2D[], eps: number): Point2D[] {
  if (pts.length <= 6) return [...pts];
  let maxD = -1;
  let split = 0;
  for (let i = 1; i < pts.length; i++) {
    const d = Math.hypot(pts[i][0] - pts[0][0], pts[i][1] - pts[0][1]);
    if (d > maxD) {
      maxD = d;
      split = i;
    }
  }
  if (split <= 1 || split >= pts.length - 1) return [...pts];
  const p1 = rdpSimplify(pts.slice(0, split + 1), eps);
  const p2 = rdpSimplify(pts.slice(split).concat([pts[0]]), eps);
  return p1.slice(0, -1).concat(p2.slice(0, -1));
}

function sanitizeNormalizedContour(pts: readonly Point2D[]): Point2D[] {
  const out: Point2D[] = [];
  for (const [u, v] of pts) {
    if (!Number.isFinite(u) || !Number.isFinite(v)) continue;
    const cu = clamp(u, 0, 1);
    const cv = clamp(v, 0, 1);
    const prev = out[out.length - 1];
    if (!prev || Math.hypot(cu - prev[0], cv - prev[1]) > 1e-4) {
      out.push([cu, cv]);
    }
  }
  if (out.length > 2) {
    const first = out[0];
    const last = out[out.length - 1];
    if (Math.hypot(first[0] - last[0], first[1] - last[1]) <= 1e-4) {
      out.pop();
    }
  }
  return out;
}

/**
 * Compute fallback physical dimensions (cm) for a panel's [0..1]x[0..1] UV box from `GarmentParams`.
 */
export function estimatePanelPhysicalSizeCm(
  params: GarmentParams,
  zoneId: GarmentPrintZoneId,
): { widthCm: number; heightCm: number } {
  const refM = resolveSizeAndFitMeasurements('M', 'regular', params.gender);
  if (params.templateId === 'studio-tshirt') {
    const base = STUDIO_TSHIRT_BASELINE_UV_CM[params.gender][zoneId];
    if (zoneId === 'front' || zoneId === 'back') {
      const chestRatio = clamp(params.chestWidthCm / refM.chestWidthCm, 0.68, 1.5);
      const hemRatio = clamp(params.hemWidthCm / refM.hemWidthCm, 0.68, 1.55);
      const widthScale = chestRatio * 0.6 + hemRatio * 0.4;
      const deltaBodyCm = clamp(params.bodyLengthCm - refM.bodyLengthCm, -26, 28);
      return {
        widthCm: Math.round(base.w * widthScale * 10) / 10,
        heightCm: Math.round(Math.max(38, base.h + deltaBodyCm) * 10) / 10,
      };
    }
    const openRatio = clamp(params.sleeveOpeningCm / refM.sleeveOpeningCm, 0.65, 1.55);
    const deltaSleeveCm = clamp(params.sleeveLengthCm - refM.sleeveLengthCm, -14, 24);
    return {
      widthCm: Math.round(base.w * openRatio * 10) / 10,
      heightCm: Math.round(Math.max(10, base.h + deltaSleeveCm * 0.85) * 10) / 10,
    };
  }

  // Procedural TEE-01 crewneck-tshirt
  if (zoneId === 'front' || zoneId === 'back') {
    const widthCm = Math.round(Math.max(params.chestWidthCm, params.shoulderWidthCm) * 1.06 * 10) / 10;
    const heightCm = Math.round(params.bodyLengthCm * 10) / 10;
    return { widthCm, heightCm };
  }
  return {
    widthCm: Math.round(Math.max(26, params.sleeveOpeningCm * 2.15) * 10) / 10,
    heightCm: Math.round(Math.max(12, params.sleeveLengthCm) * 10) / 10,
  };
}

/**
 * Extract the exact normalized [0..1]x[0..1] UV boundary contour and live physical width × height (cm)
 * directly from a mounted 3D garment panel mesh (`studio-tshirt` or `crewneck-tshirt`).
 */
export function extractPanelUvGeometryFromMesh(
  mesh: THREE.Mesh,
  zoneId: GarmentPrintZoneId,
  params: GarmentParams,
): ExtractedPanelUvGeometry {
  const fallbackSize = estimatePanelPhysicalSizeCm(params, zoneId);
  const geo = mesh.geometry as THREE.BufferGeometry | undefined;
  const posAttr = geo?.getAttribute('position') as THREE.BufferAttribute | undefined;
  const uvAttr = geo?.getAttribute('uv') as THREE.BufferAttribute | undefined;
  const indexAttr = geo?.getIndex();
  const atlas = TSHIRT_UV_ATLAS[zoneId];

  if (!geo || !posAttr || !uvAttr || !indexAttr || !atlas) {
    return {
      zoneId,
      uvContour: STUDIO_TSHIRT_FALLBACK_UV_CONTOURS[zoneId],
      widthCm: fallbackSize.widthCm,
      heightCm: fallbackSize.heightCm,
    };
  }

  const uSpan = Math.max(1e-5, atlas.uMax - atlas.uMin);
  const vSpan = Math.max(1e-5, atlas.vMax - atlas.vMin);
  const n = posAttr.count;
  const normUvs = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    normUvs[i * 2] = (uvAttr.getX(i) - atlas.uMin) / uSpan;
    normUvs[i * 2 + 1] = (uvAttr.getY(i) - atlas.vMin) / vSpan;
  }

  // 1. Area-weighted metric Jacobian (ignoring UV-seam wrapping triangles where Δu > 0.4 or Δv > 0.4)
  //    AND collect boundary edges (edge count === 1) across non-wrapping triangles.
  const edgeCounts = new Map<string, number>();
  const edgeVerts = new Map<string, [number, number]>();
  let sumScaleU = 0;
  let sumScaleV = 0;
  let areaSum = 0;
  let hasWrappingSeam = false;

  for (let f = 0; f < indexAttr.count; f += 3) {
    const a = indexAttr.getX(f);
    const b = indexAttr.getX(f + 1);
    const c = indexAttr.getX(f + 2);
    const ua = normUvs[a * 2];
    const va = normUvs[a * 2 + 1];
    const ub = normUvs[b * 2];
    const vb = normUvs[b * 2 + 1];
    const uc = normUvs[c * 2];
    const vc = normUvs[c * 2 + 1];

    const triDu = Math.max(ua, ub, uc) - Math.min(ua, ub, uc);
    const triDv = Math.max(va, vb, vc) - Math.min(va, vb, vc);
    if (triDu > 0.4 || triDv > 0.4) {
      hasWrappingSeam = true;
      continue;
    }

    const pairs: ReadonlyArray<[number, number]> = [
      [a, b],
      [b, c],
      [c, a],
    ];
    for (const [u, v] of pairs) {
      const k = u < v ? `${u}:${v}` : `${v}:${u}`;
      edgeCounts.set(k, (edgeCounts.get(k) ?? 0) + 1);
      edgeVerts.set(k, [u, v]);
    }

    const du1 = ub - ua;
    const dv1 = vb - va;
    const du2 = uc - ua;
    const dv2 = vc - va;
    const det = du1 * dv2 - du2 * dv1;
    if (Math.abs(det) > 1e-8) {
      const dx1 = posAttr.getX(b) - posAttr.getX(a);
      const dy1 = posAttr.getY(b) - posAttr.getY(a);
      const dz1 = posAttr.getZ(b) - posAttr.getZ(a);
      const dx2 = posAttr.getX(c) - posAttr.getX(a);
      const dy2 = posAttr.getY(c) - posAttr.getY(a);
      const dz2 = posAttr.getZ(c) - posAttr.getZ(a);
      const pxU = (dv2 * dx1 - dv1 * dx2) / det;
      const pyU = (dv2 * dy1 - dv1 * dy2) / det;
      const pzU = (dv2 * dz1 - dv1 * dz2) / det;
      const pxV = (-du2 * dx1 + du1 * dx2) / det;
      const pyV = (-du2 * dy1 + du1 * dy2) / det;
      const pzV = (-du2 * dz1 + du1 * dz2) / det;
      const area = Math.abs(det);
      sumScaleU += Math.hypot(pxU, pyU, pzU) * area;
      sumScaleV += Math.hypot(pxV, pyV, pzV) * area;
      areaSum += area;
    }
  }

  const isometricSize = mesh.userData?.panelPhysicalSizeCm as
    | { widthCm: number; heightCm: number }
    | undefined;
  const hasIsoSize =
    Boolean(isometricSize) &&
    Number.isFinite(isometricSize!.widthCm) &&
    isometricSize!.widthCm > 8 &&
    Number.isFinite(isometricSize!.heightCm) &&
    isometricSize!.heightCm > 6;

  const widthCm = hasIsoSize
    ? isometricSize!.widthCm
    : areaSum > 1e-6
      ? Math.round((sumScaleU / areaSum) * 100 * 10) / 10
      : fallbackSize.widthCm;
  const heightCm = hasIsoSize
    ? isometricSize!.heightCm
    : areaSum > 1e-6
      ? Math.round((sumScaleV / areaSum) * 100 * 10) / 10
      : fallbackSize.heightCm;

  // On procedural TEE-01 cylindrical sleeves, U wraps seamlessly [0..1] around the tube so its exact UV island is [0..1]x[0..1].
  if (hasWrappingSeam && (zoneId === 'left-sleeve' || zoneId === 'right-sleeve')) {
    return {
      zoneId,
      uvContour: [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ],
      widthCm: clamp(widthCm, 18, 80),
      heightCm: clamp(heightCm, 10, 48),
    };
  }

  // 2. Trace longest closed outer boundary loop in UV space
  const adj = new Map<number, number[]>();
  for (const [k, cnt] of edgeCounts) {
    if (cnt !== 1) continue;
    const [u, v] = edgeVerts.get(k)!;
    let lu = adj.get(u);
    if (!lu) {
      lu = [];
      adj.set(u, lu);
    }
    lu.push(v);
    let lv = adj.get(v);
    if (!lv) {
      lv = [];
      adj.set(v, lv);
    }
    lv.push(u);
  }

  const visited = new Set<number>();
  let longestLoop: Point2D[] = [];
  for (const start of adj.keys()) {
    if (visited.has(start)) continue;
    const loop: Point2D[] = [];
    let cur: number | undefined = start;
    while (cur !== undefined && !visited.has(cur)) {
      visited.add(cur);
      loop.push([normUvs[cur * 2], normUvs[cur * 2 + 1]]);
      const nbrs: number[] = adj.get(cur) ?? [];
      cur = nbrs.find((nx: number) => !visited.has(nx));
    }
    if (loop.length > longestLoop.length) {
      longestLoop = loop;
    }
  }

  const simplified =
    longestLoop.length >= 4
      ? sanitizeNormalizedContour(simplifyClosedLoop(longestLoop, 0.0012))
      : [...STUDIO_TSHIRT_FALLBACK_UV_CONTOURS[zoneId]];

  return {
    zoneId,
    uvContour: simplified.length >= 3 ? simplified : STUDIO_TSHIRT_FALLBACK_UV_CONTOURS[zoneId],
    widthCm: Number.isFinite(widthCm) && widthCm > 8 ? widthCm : fallbackSize.widthCm,
    heightCm: Number.isFinite(heightCm) && heightCm > 6 ? heightCm : fallbackSize.heightCm,
  };
}

/**
 * Sample the bottom boundary height `v(u)` of a closed normalized UV polygon across horizontal span `u`
 * so the red dashed hem/cuff coverstitch line follows curved hems & curved sleeve cuffs accurately!
 */
function buildHemCoverstitchPolylineMm(
  innerPtsMm: readonly Point2D[],
  hemOffsetMm: number,
  frameWidthMm: number,
  frameHeightMm: number,
): Point2D[] {
  // For each horizontal sample x, collect ALL intersections with polygon edges (sorted by y)
  // so we find the exact bottom boundary y_bottom(x) and verify the shifted point (x, y_bottom - hemOffsetMm)
  // lies strictly inside the polygon!
  let minX = Infinity;
  let maxX = -Infinity;
  for (const [x] of innerPtsMm) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
  }
  const spanX = maxX - minX;
  if (spanX < 10) return [];

  const n = innerPtsMm.length;
  const intersectVertical = (x: number): number[] => {
    const ys: number[] = [];
    for (let i = 0; i < n; i++) {
      const a = innerPtsMm[i];
      const b = innerPtsMm[(i + 1) % n];
      if ((a[0] <= x && b[0] > x) || (b[0] <= x && a[0] > x)) {
        const t = (x - a[0]) / (b[0] - a[0]);
        ys.push(a[1] + (b[1] - a[1]) * t);
      }
    }
    ys.sort((u, v) => u - v);
    return ys;
  };

  // Sample across horizontal width; keep points whose hem line sits inside the polygon
  const steps = 40;
  const rawPts: Point2D[] = [];
  for (let s = 1; s < steps; s++) {
    const x = minX + (spanX * s) / steps;
    const ys = intersectVertical(x);
    if (ys.length < 2) continue;
    const yTop = ys[0];
    const yBot = ys[ys.length - 1];
    const yHem = yBot - hemOffsetMm;
    if (yHem > yTop + 4 && yHem < frameHeightMm && x > 0 && x < frameWidthMm) {
      rawPts.push([x, yHem]);
    }
  }
  if (rawPts.length < 2) return [];

  // Extend first and last endpoints cleanly onto the left/right side seam walls at their respective yHem
  const intersectHorizontal = (y: number): number[] => {
    const xs: number[] = [];
    for (let i = 0; i < n; i++) {
      const a = innerPtsMm[i];
      const b = innerPtsMm[(i + 1) % n];
      if ((a[1] <= y && b[1] > y) || (b[1] <= y && a[1] > y)) {
        const t = (y - a[1]) / (b[1] - a[1]);
        xs.push(a[0] + (b[0] - a[0]) * t);
      }
    }
    xs.sort((u, v) => u - v);
    return xs;
  };

  const first = rawPts[0];
  const last = rawPts[rawPts.length - 1];
  const leftXs = intersectHorizontal(first[1]);
  const rightXs = intersectHorizontal(last[1]);
  if (leftXs.length >= 2 && leftXs[0] < first[0]) {
    rawPts.unshift([leftXs[0] + 0.6, first[1]]);
  }
  if (rightXs.length >= 2 && rightXs[rightXs.length - 1] > last[0]) {
    rawPts.push([rightXs[rightXs.length - 1] - 0.6, last[1]]);
  }

  return rdpSimplify(rawPts, 0.35);
}

function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function pointsToClosedPath(pts: readonly Point2D[]): string {
  if (!pts.length) return '';
  return (
    pts
      .map(([x, y], idx) => `${idx === 0 ? 'M' : 'L'}${fmt(x)},${fmt(y)}`)
      .join(' ') + ' Z'
  );
}

function pointsToOpenPath(pts: readonly Point2D[]): string {
  if (!pts.length) return '';
  return pts
    .map(([x, y], idx) => `${idx === 0 ? 'M' : 'L'}${fmt(x)},${fmt(y)}`)
    .join(' ');
}

function colorLuminance(hex: string): number {
  try {
    const c = new THREE.Color(hex);
    return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  } catch {
    return 0.5;
  }
}

/**
 * Build a complete 1:1 CAD panel dieline specification & adaptive-contrast SVG overlay guide
 * for `ArtworkEditor`, matching the exact UV contour & live dimensions of the current garment!
 */
export function buildApparelPanelDielineSpec(opts: {
  zoneId: GarmentPrintZoneId;
  params: GarmentParams;
  extracted?: ExtractedPanelUvGeometry | null;
  locale?: 'vi' | 'en';
}): ApparelPanelDielineSpec {
  const { zoneId, params, extracted, locale = 'vi' } = opts;
  const isVi = locale === 'vi';
  const isSleeve = zoneId === 'left-sleeve' || zoneId === 'right-sleeve';

  const fallbackSize = estimatePanelPhysicalSizeCm(params, zoneId);
  const innerWidthCm = Math.max(8, extracted?.widthCm ?? fallbackSize.widthCm);
  const innerHeightCm = Math.max(6, extracted?.heightCm ?? fallbackSize.heightCm);
  const uvContour =
    extracted && extracted.uvContour.length >= 3
      ? extracted.uvContour
      : STUDIO_TSHIRT_FALLBACK_UV_CONTOURS[zoneId];

  // Physical bleed allowance outside finished sew line + clean margin inside ArtworkEditor frame
  const bleedCm = isSleeve
    ? clamp(params.seamAllowanceCm, 0.8, 1.4)
    : clamp(params.seamAllowanceCm + 0.3, 1.1, 2.0);
  const padCm = bleedCm + (isSleeve ? 1.1 : 1.8);

  const frameWidthCm = innerWidthCm + padCm * 2;
  const frameHeightCm = innerHeightCm + padCm * 2;
  const frameWidthMm = Math.max(10, Math.round(frameWidthCm * 10));
  const frameHeightMm = Math.max(10, Math.round(frameHeightCm * 10));
  const padFracX = padCm / frameWidthCm;
  const padFracY = padCm / frameHeightCm;

  // Map normalized UV [0..1]x[0..1] into exact SVG mm coordinates inside [0..frameWidthMm]x[0..frameHeightMm]
  const innerMmRaw: Point2D[] = uvContour.map(([u, v]) => [
    (padCm + u * innerWidthCm) * 10,
    (padCm + v * innerHeightCm) * 10,
  ]);

  // Offset outward in Y-up CCW space to produce the smooth outer green bleed / cut contour!
  const yUpInner = ensureCCW(innerMmRaw.map(([x, y]): Point2D => [x, -y]));
  const yUpOuter = offsetPolygonOutward(yUpInner, () => bleedCm * 10);
  const innerMm: Point2D[] = yUpInner.map(([x, y]) => [x, -y]);
  const outerMm: Point2D[] = yUpOuter.map(([x, y]) => [
    clamp(x, 1.5, frameWidthMm - 1.5),
    clamp(-y, 1.5, frameHeightMm - 1.5),
  ]);

  const innerPath = pointsToClosedPath(innerMm);
  const outerPath = pointsToClosedPath(outerMm);

  // Hem / cuff coverstitch dashed red line following actual bottom hem/cuff curve
  const hemAllowanceMm = isSleeve
    ? Math.min(params.hemAllowanceCm, innerHeightCm * 0.22) * 10
    : Math.min(params.hemAllowanceCm, innerHeightCm * 0.12) * 10;
  const hemLinePts = buildHemCoverstitchPolylineMm(innerMm, hemAllowanceMm, frameWidthMm, frameHeightMm);
  const hemPath = pointsToOpenPath(hemLinePts);

  // Adaptive high-contrast colors so the dieline is razor-clear on jet-black (#1d1e22), white (#fff), or colored shirts
  const isDark = colorLuminance(params.baseColor) < 0.36;
  const outsideMaskFill = isDark ? 'rgba(223, 225, 227, 0.72)' : 'rgba(148, 163, 184, 0.28)';
  const bleedStroke = isDark ? '#4ade80' : '#16a34a';
  const sewHalo = isDark ? 'rgba(15, 23, 42, 0.85)' : 'rgba(255, 255, 255, 0.88)';
  const sewStroke = isDark ? '#60a5fa' : '#1e3a8a';
  const hemStroke = isDark ? '#f87171' : '#dc2626';
  const centerStroke = isDark ? 'rgba(226, 232, 240, 0.32)' : 'rgba(30, 58, 138, 0.22)';
  const labelFill = isDark ? 'rgba(241, 245, 249, 0.78)' : 'rgba(30, 41, 59, 0.72)';
  const labelBg = isDark ? 'rgba(15, 23, 42, 0.55)' : 'rgba(255, 255, 255, 0.76)';

  const minDim = Math.min(frameWidthMm, frameHeightMm);
  const swSew = Math.max(1.2, minDim * 0.0046);
  const swHalo = swSew * 2.1;
  const swBleed = Math.max(1.1, minDim * 0.0042);
  const swHem = Math.max(1.0, minDim * 0.0038);
  const dashHem = `${fmt(swHem * 3.8)} ${fmt(swHem * 2.6)}`;
  const dashCenter = `${fmt(swHem * 4.5)} ${fmt(swHem * 3.5)}`;
  const geomDim = Math.sqrt(frameWidthMm * frameHeightMm);
  const fontSize = Math.max(8.5, Math.min(18, geomDim * 0.025));

  const cx = frameWidthMm * 0.5;
  const innerTopMm = padCm * 10;
  const innerBotMm = (padCm + innerHeightCm) * 10;

  // Locate actual center top & bottom Y on the sew contour (e.g. front neckline dip vs shoulder height)
  let centerTopY = innerTopMm;
  let centerBotY = innerBotMm;
  {
    const ys: number[] = [];
    for (let i = 0; i < innerMm.length; i++) {
      const a = innerMm[i];
      const b = innerMm[(i + 1) % innerMm.length];
      if ((a[0] <= cx && b[0] > cx) || (b[0] <= cx && a[0] > cx)) {
        const t = (cx - a[0]) / (b[0] - a[0]);
        ys.push(a[1] + (b[1] - a[1]) * t);
      }
    }
    if (ys.length >= 2) {
      ys.sort((a, b) => a - b);
      centerTopY = ys[0];
      centerBotY = ys[ys.length - 1];
    }
  }

  // Subtle non-intrusive orientation pill helper
  const makeTag = (x: number, y: number, text: string): string => {
    const padX = fontSize * 0.55;
    const estW = text.length * fontSize * 0.6 + padX * 2;
    const boxH = fontSize * 1.48;
    return [
      `<rect x="${fmt(x - estW * 0.5)}" y="${fmt(y - boxH * 0.5)}" width="${fmt(estW)}" height="${fmt(boxH)}" rx="${fmt(boxH * 0.45)}" fill="${labelBg}" />`,
      `<text x="${fmt(x)}" y="${fmt(y + fontSize * 0.34)}" text-anchor="middle" font-family="Inter, Segoe UI, system-ui, sans-serif" font-size="${fmt(fontSize)}" font-weight="700" letter-spacing="0.04em" fill="${labelFill}">${escapeXml(text)}</text>`,
    ].join('');
  };

  const tags: string[] = [];
  if (zoneId === 'front') {
    tags.push(makeTag(cx, centerTopY + fontSize * 1.5, isVi ? 'CỔ TRƯỚC' : 'FRONT NECK'));
    tags.push(makeTag(cx, centerBotY - hemAllowanceMm - fontSize * 1.15, isVi ? 'LAI ÁO' : 'HEM'));
  } else if (zoneId === 'back') {
    tags.push(makeTag(cx, centerTopY + fontSize * 1.5, isVi ? 'CỔ SAU' : 'BACK NECK'));
    tags.push(makeTag(cx, centerBotY - hemAllowanceMm - fontSize * 1.15, isVi ? 'LAI ÁO' : 'HEM'));
  } else {
    const leftSideLabel =
      zoneId === 'left-sleeve' ? (isVi ? 'TRƯỚC' : 'FRONT') : isVi ? 'SAU' : 'BACK';
    const rightSideLabel =
      zoneId === 'left-sleeve' ? (isVi ? 'SAU' : 'BACK') : isVi ? 'TRƯỚC' : 'FRONT';
    tags.push(makeTag(cx, centerTopY + fontSize * 1.35, isVi ? 'VAI / ĐẦU TAY' : 'SHOULDER'));
    tags.push(makeTag(cx, centerBotY - hemAllowanceMm - fontSize * 1.05, isVi ? 'CỬA TAY' : 'CUFF'));
    tags.push(makeTag(padCm * 10 + innerWidthCm * 10 * 0.22, (centerTopY + centerBotY) * 0.5, leftSideLabel));
    tags.push(makeTag(padCm * 10 + innerWidthCm * 10 * 0.78, (centerTopY + centerBotY) * 0.5, rightSideLabel));
  }

  // Exterior mask path using evenodd rule: covers entire frame EXCEPT the outer green bleed silhouette
  const maskPath = `M0,0 H${fmt(frameWidthMm)} V${fmt(frameHeightMm)} H0 Z ${outerPath}`;

  const guideSvg = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${fmt(frameWidthMm)}" height="${fmt(frameHeightMm)}" preserveAspectRatio="none" viewBox="0 0 ${fmt(frameWidthMm)} ${fmt(frameHeightMm)}">`,
    // 1. Subtle studio frost outside the bleed cut contour so the garment silhouette pops immediately
    `<path d="${maskPath}" fill="${outsideMaskFill}" fill-rule="evenodd" stroke="none" />`,
    // 2. Subtle center alignment axis along the panel
    `<line x1="${fmt(cx)}" y1="${fmt(centerTopY)}" x2="${fmt(cx)}" y2="${fmt(centerBotY)}" stroke="${centerStroke}" stroke-width="${fmt(Math.max(0.8, swHem * 0.72))}" stroke-dasharray="${dashCenter}" />`,
    // 3. Red dashed hem / cuff coverstitch guide line
    hemPath
      ? `<path d="${hemPath}" fill="none" stroke="${hemStroke}" stroke-width="${fmt(swHem)}" stroke-dasharray="${dashHem}" stroke-linecap="round" />`
      : '',
    // 4. Outer green bleed / cut contour (smooth rounded seam allowance outline)
    `<path d="${outerPath}" fill="none" stroke="${bleedStroke}" stroke-width="${fmt(swBleed)}" stroke-linejoin="round" stroke-linecap="round" />`,
    // 5. Inner exact garment sew contour (1:1 3D mesh UV boundary with contrast halo)
    `<path d="${innerPath}" fill="none" stroke="${sewHalo}" stroke-width="${fmt(swHalo)}" stroke-linejoin="round" stroke-linecap="round" />`,
    `<path d="${innerPath}" fill="none" stroke="${sewStroke}" stroke-width="${fmt(swSew)}" stroke-linejoin="round" stroke-linecap="round" />`,
    // 6. Subtle CAD orientation landmarks
    ...tags,
    `</svg>`,
  ]
    .filter(Boolean)
    .join('');

  const guideSrc = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(guideSvg)}`;

  return {
    zoneId,
    innerWidthCm,
    innerHeightCm,
    frameWidthMm,
    frameHeightMm,
    padFracX,
    padFracY,
    bleedCm,
    uvContour,
    guideSvg,
    guideSrc,
  };
}

/**
 * Trace a normalized [0..1]x[0..1] UV contour onto a 2D atlas CanvasRenderingContext2D
 * inside `TSHIRT_UV_ATLAS[zoneId]`. Used for 3D full-panel hover highlights & 3D seam guides!
 */
export function tracePanelContourOnAtlas(
  ctx: CanvasRenderingContext2D,
  zoneId: GarmentPrintZoneId,
  uvContour: readonly Point2D[],
  atlasSize: number,
): void {
  const atlas = TSHIRT_UV_ATLAS[zoneId];
  const ax = atlas.uMin * atlasSize;
  const ay = atlas.vMin * atlasSize;
  const aw = (atlas.uMax - atlas.uMin) * atlasSize;
  const ah = (atlas.vMax - atlas.vMin) * atlasSize;
  ctx.beginPath();
  uvContour.forEach(([u, v], idx) => {
    const x = ax + u * aw;
    const y = ay + v * ah;
    if (idx === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.closePath();
}

/**
 * Build a unified 1:1 CAD `SolvedGarmentPattern` directly from the live isometric 3D panel contours
 * (`front`, `back`, `left-sleeve`, `right-sleeve`) of `studio-tshirt` (`TEE-02`), guaranteeing that:
 *  - The 3D garment UVs,
 *  - The full-panel `ArtworkEditor` mockup dieline,
 *  - The interactive `Rập 2D` / `Song song` viewport, and
 *  - The downloaded 1:1 mm `SVG / PDF / DXF` cutting patterns
 * all share ONE exact single source of truth!
 */
export function buildSyncedStudioPattern(
  baseSolved: SolvedGarmentPattern,
  extractedPanels: ReadonlyMap<GarmentPrintZoneId, ExtractedPanelUvGeometry>,
): SolvedGarmentPattern {
  if (baseSolved.templateId !== 'studio-tshirt') return baseSolved;
  const params = baseSolved.params;

  const resolvePanel = (zoneId: GarmentPrintZoneId): ExtractedPanelUvGeometry => {
    const live = extractedPanels.get(zoneId);
    if (live && live.uvContour.length >= 4) return live;
    const fb = estimatePanelPhysicalSizeCm(params, zoneId);
    return {
      zoneId,
      uvContour: STUDIO_TSHIRT_FALLBACK_UV_CONTOURS[zoneId],
      widthCm: fb.widthCm,
      heightCm: fb.heightCm,
    };
  };

  const buildPieceFromExtracted = (
    zoneId: GarmentPrintZoneId,
    id: GarmentPatternPieceId,
    label: string,
    labelVi: string,
    shortCode: string,
  ): {
    id: GarmentPatternPieceId;
    label: string;
    labelVi: string;
    shortCode: string;
    sewContour: Point2D[];
    cutContour: Point2D[];
    stitchLines: Array<[Point2D, Point2D]>;
    notches: PatternNotch2D[];
    grainline: { start: Point2D; end: Point2D };
    printZone: PatternPrintBox2D;
    cutBounds: Bounds2D;
    areaSqM: number;
    neckArcCm: number;
  } => {
    const panel = resolvePanel(zoneId);
    const w = panel.widthCm;
    const h = panel.heightCm;
    const isSleeve = zoneId === 'left-sleeve' || zoneId === 'right-sleeve';

    // Convert normalized UV [0..1] (v=0 top -> v=1 bottom) to exact CAD cm (x centered at 0, y=0 bottom -> y=h top)
    const rawCm: Point2D[] = panel.uvContour.map(([u, v]) => [(u - 0.5) * w, (1 - v) * h]);
    const sewContour = ensureCCW(rawCm);

    // Measure curved bottom hem/cuff height threshold so bottom edges receive `hemAllowanceCm` while seams get `seamAllowanceCm`
    const hemYThresh = isSleeve ? h * 0.24 : Math.max(2.0, h * 0.05);
    const cutContour = offsetPolygonOutward(sewContour, (a, b) => {
      const aBot = a[1] <= hemYThresh && Math.abs(b[0] - a[0]) >= Math.abs(b[1] - a[1]) * 0.7;
      const bBot = b[1] <= hemYThresh;
      return aBot && bBot ? params.hemAllowanceCm : params.seamAllowanceCm;
    });

    // Curved interior hem/cuff coverstitch guide polyline (matching `ArtworkEditor` red dashed line 1:1!)
    const hemOffCm = isSleeve
      ? Math.min(params.hemAllowanceCm, h * 0.22)
      : Math.min(params.hemAllowanceCm, h * 0.12);
    const hemPtsMm = buildHemCoverstitchPolylineMm(
      sewContour.map(([x, y]): Point2D => [(x + w * 0.5) * 10, (h - y) * 10]),
      hemOffCm * 10,
      w * 10,
      h * 10,
    );
    const hemPtsCm: Point2D[] = hemPtsMm.map(([mx, my]) => [mx / 10 - w * 0.5, h - my / 10]);
    const stitchLines: Array<[Point2D, Point2D]> = [];
    for (let i = 0; i < hemPtsCm.length - 1; i++) {
      stitchLines.push([hemPtsCm[i], hemPtsCm[i + 1]]);
    }

    // Locate center top (CF/CB neck or sleeve crown) & center bottom (hem/cuff center)
    let topCenterY = h;
    let botCenterY = 0;
    const ysCenter: number[] = [];
    for (let i = 0; i < sewContour.length; i++) {
      const a = sewContour[i];
      const b = sewContour[(i + 1) % sewContour.length];
      if ((a[0] <= 0 && b[0] > 0) || (b[0] <= 0 && a[0] > 0)) {
        const t = (0 - a[0]) / (b[0] - a[0]);
        ysCenter.push(a[1] + (b[1] - a[1]) * t);
      }
    }
    if (ysCenter.length >= 2) {
      ysCenter.sort((u, v) => u - v);
      botCenterY = ysCenter[0];
      topCenterY = ysCenter[ysCenter.length - 1];
    }

    const notches: PatternNotch2D[] = [
      {
        point: [0, topCenterY],
        inwardNormal: [0, -1],
        label: zoneId === 'front' ? 'CF' : zoneId === 'back' ? 'CB' : 'CAP',
      },
      { point: [0, botCenterY], inwardNormal: [0, 1] },
    ];

    // Estimate neckline curve arc length on front/back bodices (`|x| <= neckHalfSpan` near top edge)
    let neckArcCm = 0;
    if (!isSleeve) {
      const neckMaxX = Math.max(w * 0.24, params.neckWidthCm * 0.65);
      const neckMinY = h * 0.82;
      for (let i = 0; i < sewContour.length; i++) {
        const a = sewContour[i];
        const b = sewContour[(i + 1) % sewContour.length];
        if (
          Math.abs(a[0]) <= neckMaxX &&
          Math.abs(b[0]) <= neckMaxX &&
          a[1] >= neckMinY &&
          b[1] >= neckMinY
        ) {
          neckArcCm += Math.hypot(b[0] - a[0], b[1] - a[1]);
        }
      }
    }

    const grainline = {
      start: [0, botCenterY + (topCenterY - botCenterY) * 0.2] as Point2D,
      end: [0, botCenterY + (topCenterY - botCenterY) * 0.72] as Point2D,
    };

    const printZone: PatternPrintBox2D = {
      zoneId,
      label: `${label} (Full Panel)`,
      minX: -w * 0.5,
      maxX: w * 0.5,
      minY: 0,
      maxY: h,
      widthCm: w,
      heightCm: h,
    };

    const cutBounds = computeBounds2D(cutContour);
    const areaSqM = Math.abs(signedPolygonArea(cutContour)) / 10000;

    return {
      id,
      label,
      labelVi,
      shortCode,
      sewContour,
      cutContour,
      stitchLines,
      notches,
      grainline,
      printZone,
      cutBounds,
      areaSqM,
      neckArcCm,
    };
  };

  const frontP = buildPieceFromExtracted('front', 'front-bodice', 'Front Bodice', 'Thân trước', 'FRONT ×1');
  const backP = buildPieceFromExtracted('back', 'back-bodice', 'Back Bodice', 'Thân sau', 'BACK ×1');
  const lsP = buildPieceFromExtracted('left-sleeve', 'left-sleeve', 'Left Sleeve', 'Tay trái', 'L. SLEEVE ×1');
  const rsP = buildPieceFromExtracted('right-sleeve', 'right-sleeve', 'Right Sleeve', 'Tay phải', 'R. SLEEVE ×1');

  // Neck ribbing strip calibrated directly to the live front + back neckline arc circumference
  const liveNeckCirc =
    frontP.neckArcCm + backP.neckArcCm > 24
      ? frontP.neckArcCm + backP.neckArcCm
      : baseSolved.metrics.neckCircumferenceCm;
  const neckRibCutLengthCm = Math.round(liveNeckCirc * 0.85 * 10) / 10;
  const neckRibUnfoldedH = Math.round(params.collarRibWidthCm * 2 * 10) / 10;
  const ribHalfW = neckRibCutLengthCm * 0.5;
  const ribSew: Point2D[] = ensureCCW([
    [-ribHalfW, 0],
    [ribHalfW, 0],
    [ribHalfW, neckRibUnfoldedH],
    [-ribHalfW, neckRibUnfoldedH],
  ]);
  const ribCut = offsetPolygonOutward(ribSew, () => params.seamAllowanceCm);
  const ribBounds = computeBounds2D(ribCut);
  const ribAreaSqM = Math.abs(signedPolygonArea(ribCut)) / 10000;

  // Clean 2D marker sheet packing: Row 1 = Front + Back, Row 2 = Left Sleeve + Right Sleeve, Row 3 = Neck Rib
  const gapX = 6.5;
  const gapY = 7.5;
  const frontOffset: Point2D = [-frontP.cutBounds.minX, -frontP.cutBounds.minY];
  const backOffset: Point2D = [
    frontOffset[0] + frontP.cutBounds.maxX + gapX - backP.cutBounds.minX,
    -backP.cutBounds.minY,
  ];
  const row1MinY = Math.min(
    frontOffset[1] + frontP.cutBounds.minY,
    backOffset[1] + backP.cutBounds.minY,
  );
  const row2TopY = row1MinY - gapY;
  const lsOffset: Point2D = [-lsP.cutBounds.minX, row2TopY - lsP.cutBounds.maxY];
  const rsOffset: Point2D = [
    lsOffset[0] + lsP.cutBounds.maxX + gapX - rsP.cutBounds.minX,
    row2TopY - rsP.cutBounds.maxY,
  ];
  const row2MinY = Math.min(
    lsOffset[1] + lsP.cutBounds.minY,
    rsOffset[1] + rsP.cutBounds.minY,
  );
  const ribOffset: Point2D = [-ribBounds.minX, row2MinY - gapY - ribBounds.maxY];

  const finalizePiece = (
    p: ReturnType<typeof buildPieceFromExtracted>,
    offset: Point2D,
  ): PatternPiece2D => ({
    id: p.id,
    label: p.label,
    labelVi: p.labelVi,
    shortCode: p.shortCode,
    cutQuantity: 1,
    sewContour: p.sewContour,
    cutContour: p.cutContour,
    stitchLines: p.stitchLines,
    notches: p.notches,
    grainline: p.grainline,
    printZone: p.printZone,
    sheetOffset: offset,
    sheetBounds: {
      minX: p.cutBounds.minX + offset[0],
      minY: p.cutBounds.minY + offset[1],
      maxX: p.cutBounds.maxX + offset[0],
      maxY: p.cutBounds.maxY + offset[1],
      width: p.cutBounds.width,
      height: p.cutBounds.height,
    },
    areaSqM: p.areaSqM,
  });

  const neckRibPiece: PatternPiece2D = {
    id: 'neck-ribbing',
    label: 'Neck Ribbing (Folded)',
    labelVi: 'Bo cổ (Gấp đôi)',
    shortCode: 'NECK RIB ×1',
    cutQuantity: 1,
    sewContour: ribSew,
    cutContour: ribCut,
    stitchLines: [[[-ribHalfW, neckRibUnfoldedH * 0.5], [ribHalfW, neckRibUnfoldedH * 0.5]]],
    notches: [
      { point: [0, 0], inwardNormal: [0, 1], label: 'CF' },
      { point: [0, neckRibUnfoldedH], inwardNormal: [0, -1], label: 'CB' },
    ],
    grainline: {
      start: [-ribHalfW * 0.45, neckRibUnfoldedH * 0.5],
      end: [ribHalfW * 0.45, neckRibUnfoldedH * 0.5],
    },
    sheetOffset: ribOffset,
    sheetBounds: {
      minX: ribBounds.minX + ribOffset[0],
      minY: ribBounds.minY + ribOffset[1],
      maxX: ribBounds.maxX + ribOffset[0],
      maxY: ribBounds.maxY + ribOffset[1],
      width: ribBounds.width,
      height: ribBounds.height,
    },
    areaSqM: ribAreaSqM,
  };

  const pieces: PatternPiece2D[] = [
    finalizePiece(frontP, frontOffset),
    finalizePiece(backP, backOffset),
    finalizePiece(lsP, lsOffset),
    finalizePiece(rsP, rsOffset),
    neckRibPiece,
  ];

  let sMinX = Infinity;
  let sMinY = Infinity;
  let sMaxX = -Infinity;
  let sMaxY = -Infinity;
  let totalAreaSqM = 0;
  for (const piece of pieces) {
    sMinX = Math.min(sMinX, piece.sheetBounds.minX);
    sMinY = Math.min(sMinY, piece.sheetBounds.minY);
    sMaxX = Math.max(sMaxX, piece.sheetBounds.maxX);
    sMaxY = Math.max(sMaxY, piece.sheetBounds.maxY);
    totalAreaSqM += piece.areaSqM;
  }

  const sheetBounds: Bounds2D = {
    minX: sMinX,
    minY: sMinY,
    maxX: sMaxX,
    maxY: sMaxY,
    width: sMaxX - sMinX,
    height: sMaxY - sMinY,
  };

  return {
    ...baseSolved,
    pieces,
    sheetBounds,
    printZones: pieces
      .map((piece) => piece.printZone)
      .filter((z): z is PatternPrintBox2D => Boolean(z)),
    metrics: {
      ...baseSolved.metrics,
      neckCircumferenceCm: Math.round(liveNeckCirc * 10) / 10,
      neckRibCutLengthCm,
      totalFabricAreaSqM: Math.round(totalAreaSqM * 1000) / 1000,
      estimatedWeightGrams: Math.round(totalAreaSqM * params.fabricGsm * 0.94),
    },
  };
}
