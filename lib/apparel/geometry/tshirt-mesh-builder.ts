import * as THREE from 'three';
import type {
  GarmentParams,
  GarmentPartGroup,
  GarmentPrintZoneId,
  MeasurementUnit,
} from '../types';
import { formatGarmentMeasure } from '../grading';
import type { ApparelMaterialSet } from '../materials/fabric-materials';
import {
  evaluateSleeveWrinkle,
  evaluateTorsoWrinkle,
  type WrinkleFieldConfig,
} from './wrinkles';

const CM_TO_M = 0.01;
/** Subtle floating gap above Studio floor so cast shadows frame the ghost-mannequin cleanly. */
export const GARMENT_FLOOR_HOVER_M = 0.042;

/**
 * Shared UV atlas regions (Canvas 2D orientation: flipY = false, u left->right, v top->bottom).
 * Imported by `artwork-composer.ts` so printed graphics align 1:1 with the 3D mesh.
 */
export const TSHIRT_UV_ATLAS: Readonly<
  Record<GarmentPrintZoneId, { uMin: number; uMax: number; vMin: number; vMax: number }>
> = Object.freeze({
  front: { uMin: 0.02, uMax: 0.48, vMin: 0.02, vMax: 0.62 },
  back: { uMin: 0.52, uMax: 0.98, vMin: 0.02, vMax: 0.62 },
  'left-sleeve': { uMin: 0.02, uMax: 0.48, vMin: 0.66, vMax: 0.98 },
  'right-sleeve': { uMin: 0.52, uMax: 0.98, vMin: 0.66, vMax: 0.98 },
});

export interface BuiltTShirtRig {
  readonly root: THREE.Group;
  readonly zoneMeshes: ReadonlyMap<GarmentPrintZoneId, THREE.Mesh>;
  readonly allMeshes: readonly THREE.Mesh[];
  readonly bounds: THREE.Box3;
  readonly dimensionOverlay: GarmentDimensionOverlay3D;
  setHighlightPart(part: GarmentPartGroup | null): void;
  setDimensionsVisible(visible: boolean): void;
  dispose(): void;
}

export interface GarmentDimensionOverlay3D {
  readonly group: THREE.Group;
  update(
    metrics: TShirt3DDimensionAnchors,
    params: GarmentParams,
    options: { visible: boolean; highlight: GarmentPartGroup | null },
  ): void;
  dispose(): void;
}

export interface TShirt3DDimensionAnchors {
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
  readonly maxZ: number;
  readonly chestY: number;
  readonly chestHalfX: number;
  readonly shoulderY: number;
  readonly shoulderHalfX: number;
  readonly sleeveStart: THREE.Vector3;
  readonly sleeveEnd: THREE.Vector3;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / Math.max(1e-6, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Solve semi-width `a` (metres) and semi-depth `b` (metres) of a rounded torso cross-section
 * with aspect `depthRatio = b / a` whose half-perimeter equals `flatHalfWidthM`.
 */
function solveTorsoSemiAxes(
  flatHalfWidthM: number,
  depthRatio: number,
): { a: number; b: number } {
  const r = clamp(depthRatio, 0.36, 0.68);
  const perimFactor = Math.PI * (3 * (1 + r) - Math.sqrt((3 + r) * (1 + 3 * r))) * 1.028;
  const a = (2 * flatHalfWidthM) / perimFactor;
  return { a, b: a * r };
}

/** Superellipse profile `((1 - |u|^p)^(1/p))` with smooth derivative near `|u| = 1`. */
function superEllipseZ(absU: number, power: number): number {
  const u = clamp(absU, 0, 1);
  const inside = Math.max(0, 1 - Math.pow(u, power));
  return Math.pow(inside, 1 / power);
}

interface GridBuffers {
  positions: Float32Array;
  uvs: Float32Array;
  colors: Float32Array;
  indices: number[];
  cols: number;
  rows: number;
}

function createGridGeometry(buf: GridBuffers): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(buf.positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(buf.uvs, 2));
  geo.setAttribute('color', new THREE.BufferAttribute(buf.colors, 3));
  geo.setIndex(buf.indices);
  geo.computeVertexNormals();
  return geo;
}

function weldSeamNormals(
  geometries: THREE.BufferGeometry[],
  blendRatio = 0.85,
): void {
  const scale = 2500;
  const sums = new Map<string, [number, number, number, number]>();

  const keyFor = (x: number, y: number, z: number): string =>
    `${Math.round(x * scale)},${Math.round(y * scale)},${Math.round(z * scale)}`;

  for (const geo of geometries) {
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    const norm = geo.getAttribute('normal') as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const k = keyFor(pos.getX(i), pos.getY(i), pos.getZ(i));
      const acc = sums.get(k);
      if (acc) {
        acc[0] += norm.getX(i);
        acc[1] += norm.getY(i);
        acc[2] += norm.getZ(i);
        acc[3] += 1;
      } else {
        sums.set(k, [norm.getX(i), norm.getY(i), norm.getZ(i), 1]);
      }
    }
  }

  for (const geo of geometries) {
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    const norm = geo.getAttribute('normal') as THREE.BufferAttribute;
    let touched = false;
    for (let i = 0; i < pos.count; i++) {
      const k = keyFor(pos.getX(i), pos.getY(i), pos.getZ(i));
      const acc = sums.get(k);
      if (!acc || acc[3] < 2) continue;
      const len = Math.hypot(acc[0], acc[1], acc[2]);
      if (len < 1e-6) continue;
      const ax = acc[0] / len;
      const ay = acc[1] / len;
      const az = acc[2] / len;
      const nx = lerp(norm.getX(i), ax, blendRatio);
      const ny = lerp(norm.getY(i), ay, blendRatio);
      const nz = lerp(norm.getZ(i), az, blendRatio);
      const nl = Math.max(1e-6, Math.hypot(nx, ny, nz));
      norm.setXYZ(i, nx / nl, ny / nl, nz / nl);
      touched = true;
    }
    if (touched) norm.needsUpdate = true;
  }
}

function makeDimensionLabelTexture(
  text: string,
  highlighted: boolean,
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const bg = highlighted ? '#2563eb' : 'rgba(17, 24, 39, 0.88)';
  const border = highlighted ? '#93c5fd' : 'rgba(255, 255, 255, 0.22)';

  const padX = 28;
  const boxH = 74;
  const y0 = (canvas.height - boxH) * 0.5;
  const radius = 22;

  ctx.fillStyle = bg;
  ctx.strokeStyle = border;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(padX + radius, y0);
  ctx.lineTo(canvas.width - padX - radius, y0);
  ctx.quadraticCurveTo(canvas.width - padX, y0, canvas.width - padX, y0 + radius);
  ctx.lineTo(canvas.width - padX, y0 + boxH - radius);
  ctx.quadraticCurveTo(canvas.width - padX, y0 + boxH, canvas.width - padX - radius, y0 + boxH);
  ctx.lineTo(padX + radius, y0 + boxH);
  ctx.quadraticCurveTo(padX, y0 + boxH, padX, y0 + boxH - radius);
  ctx.lineTo(padX, y0 + radius);
  ctx.quadraticCurveTo(padX, y0, padX + radius, y0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.font = '700 36px "Inter", "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, canvas.width * 0.5, canvas.height * 0.5 + 1);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

export function createGarmentDimensionOverlay3D(): GarmentDimensionOverlay3D {
  const group = new THREE.Group();
  group.name = 'apparel-dimensions-3d';
  const ownedGeos: THREE.BufferGeometry[] = [];
  const ownedMats: THREE.Material[] = [];
  const ownedTexs: THREE.Texture[] = [];

  const clear = () => {
    while (group.children.length > 0) {
      group.remove(group.children[0]);
    }
    for (const g of ownedGeos) g.dispose();
    for (const m of ownedMats) m.dispose();
    for (const t of ownedTexs) t.dispose();
    ownedGeos.length = 0;
    ownedMats.length = 0;
    ownedTexs.length = 0;
  };

  const addRuler = (
    p1: THREE.Vector3,
    p2: THREE.Vector3,
    tickDir: THREE.Vector3,
    label: string,
    highlighted: boolean,
    labelOffset: THREE.Vector3,
  ) => {
    const color = highlighted ? 0x2563eb : 0x334155;
    const tick = tickDir.clone().normalize().multiplyScalar(0.012);
    const pts = [
      p1.clone().sub(tick),
      p1.clone().add(tick),
      p1.clone(),
      p2.clone(),
      p2.clone().sub(tick),
      p2.clone().add(tick),
    ];
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const mat = new THREE.LineBasicMaterial({
      color,
      transparent: true,
      opacity: highlighted ? 0.96 : 0.72,
      depthTest: false,
    });
    const lines = new THREE.LineSegments(geo, mat);
    lines.renderOrder = 20;
    group.add(lines);
    ownedGeos.push(geo);
    ownedMats.push(mat);

    const tex = makeDimensionLabelTexture(label, highlighted);
    if (tex) {
      const spMat = new THREE.SpriteMaterial({
        map: tex,
        transparent: true,
        depthTest: false,
      });
      const sprite = new THREE.Sprite(spMat);
      const mid = p1.clone().add(p2).multiplyScalar(0.5).add(labelOffset);
      sprite.position.copy(mid);
      sprite.scale.set(0.145, 0.036, 1);
      sprite.renderOrder = 21;
      group.add(sprite);
      ownedTexs.push(tex);
      ownedMats.push(spMat);
    }
  };

  return {
    group,
    update(anchors, params, options) {
      clear();
      group.visible = options.visible;
      if (!options.visible) return;

      const unit: MeasurementUnit = params.unit;
      const zFront = anchors.maxZ + 0.035;

      const lenX = anchors.maxX + 0.055;
      addRuler(
        new THREE.Vector3(lenX, anchors.minY, 0),
        new THREE.Vector3(lenX, anchors.maxY, 0),
        new THREE.Vector3(1, 0, 0),
        `L ${formatGarmentMeasure(params.bodyLengthCm, unit)}`,
        options.highlight === 'length',
        new THREE.Vector3(0.06, 0, 0),
      );

      addRuler(
        new THREE.Vector3(-anchors.chestHalfX, anchors.chestY, zFront),
        new THREE.Vector3(anchors.chestHalfX, anchors.chestY, zFront),
        new THREE.Vector3(0, 1, 0),
        `W ${formatGarmentMeasure(params.chestWidthCm, unit)}`,
        options.highlight === 'chest',
        new THREE.Vector3(0, 0.026, 0.01),
      );

      const shY = anchors.maxY + 0.048;
      addRuler(
        new THREE.Vector3(-anchors.shoulderHalfX, shY, 0),
        new THREE.Vector3(anchors.shoulderHalfX, shY, 0),
        new THREE.Vector3(0, 1, 0),
        `SH ${formatGarmentMeasure(params.shoulderWidthCm, unit)}`,
        options.highlight === 'shoulder',
        new THREE.Vector3(0, 0.028, 0),
      );

      const slOff = new THREE.Vector3(0.032, 0.022, 0.015);
      addRuler(
        anchors.sleeveStart.clone().add(slOff),
        anchors.sleeveEnd.clone().add(slOff),
        new THREE.Vector3(-0.3, 0.9, 0),
        `SL ${formatGarmentMeasure(params.sleeveLengthCm, unit)}`,
        options.highlight === 'sleeve',
        new THREE.Vector3(0.055, 0.024, 0),
      );
    },
    dispose() {
      clear();
    },
  };
}

/**
 * Pure Procedural CLO3D-Calibrated Parametric 3D Crewneck T-Shirt Engine.
 *
 * Key Architectural Guarantees:
 *  1. Unified C∞ Torso Surface from Hem (v=0) to Collar/Shoulder (v=1) — zero horizontal crease at armpit!
 *  2. Cylindrical-Dome Shoulder Arch (`dy/dz -> 0` across shoulder seam) — plump rounded human shoulders
 *     in Side view (`Hông`), zero pointy pyramid tent!
 *  3. Classic Wide U-Shaped Crewneck (`sin(k*pi/2)^2.6`) — smooth round collar in Front & 3/4 views, zero V-dip!
 *  4. Distinct Male vs Female Anatomy:
 *     - Male (`Nam`): Broad flat-crowned athletic chest hanging plumb straight vertically down.
 *     - Female (`Nữ`): Sculpted anatomical bust projection + soft cotton drape + lumbar S-curve + waist taper.
 *  5. Ring-Free Bell-Draped Sleeves (`~32°–34°` natural hang) with smooth, occluded cotton interior lining.
 */
export function buildParametricTShirtRig(
  params: GarmentParams,
  materials: ApparelMaterialSet,
  options?: { interactive?: boolean },
): BuiltTShirtRig {
  const root = new THREE.Group();
  root.name = 'tshirt-parametric-rig';

  const ownedGeos: THREE.BufferGeometry[] = [];
  const allMeshes: THREE.Mesh[] = [];
  const zoneMeshes = new Map<GarmentPrintZoneId, THREE.Mesh>();

  const isFemale = params.gender === 'female';

  const interactive = Boolean(options?.interactive);
  const Nu = interactive ? 40 : 60; // even! centerline at Nu / 2
  const jArmpit = interactive ? 26 : 40;
  const Narm = interactive ? 16 : 26;
  const Nv = jArmpit + Narm;
  const NsleeveLen = interactive ? 18 : 28;
  const NcollarRing = interactive ? 8 : 12;

  // --- Physical cm specs to metres ---
  const bodyH = params.bodyLengthCm * CM_TO_M;
  const chestFlatM = params.chestWidthCm * CM_TO_M;
  const hemFlatM = params.hemWidthCm * CM_TO_M;
  const shoulderFlatM = params.shoulderWidthCm * CM_TO_M;
  const sleeveLenM = params.sleeveLengthCm * CM_TO_M;
  const sleeveOpenM = params.sleeveOpeningCm * CM_TO_M;
  const neckW = params.neckWidthCm * CM_TO_M;
  const frontNeckDrop = params.frontNeckDropCm * CM_TO_M;
  const backNeckDrop = params.backNeckDropCm * CM_TO_M;
  const collarRibH = params.collarRibWidthCm * CM_TO_M;
  const armholeDepthM = params.armholeDepthCm * CM_TO_M;
  const hemBandH = clamp(params.hemAllowanceCm * CM_TO_M, 0.018, 0.036);
  const cuffBandW = clamp(params.hemAllowanceCm * CM_TO_M * 0.88, 0.016, 0.03);

  const refChestCm = isFemale ? 43.0 : 48.0;
  const looseness = clamp((params.chestWidthCm - refChestCm) / 16, 0, 1);
  const isSlim = params.fitPreset === 'slim';

  // Full, realistic 3D garment depth ratios calibrated to `t shirt.fbx` (~23–26 cm front-to-back volume,
  // never skinny/flattened in Side view!)
  const chestDepthRatio = isFemale
    ? clamp(0.575 - looseness * 0.045, 0.49, 0.59)
    : clamp(0.545 - looseness * 0.045, 0.46, 0.56);
  const hemDepthRatio = isFemale
    ? clamp(0.565 - looseness * 0.04, 0.48, 0.58)
    : clamp(0.535 - looseness * 0.04, 0.45, 0.55);

  const chestAxes = solveTorsoSemiAxes(chestFlatM, chestDepthRatio);
  const hemAxes = solveTorsoSemiAxes(hemFlatM, hemDepthRatio);

  // --- Shoulder, Set-In Armpit Scoop & Waist Width Profile ---
  const dropFactor = clamp((shoulderFlatM - chestFlatM * (isFemale ? 0.85 : 0.88)) / 0.13, 0, 1);
  const shoulderHalfX = clamp(
    shoulderFlatM * 0.5 * lerp(0.95, 0.975, dropFactor),
    neckW * 0.5 + 0.052,
    chestAxes.a * 1.3,
  );
  const neckHalfX = clamp(neckW * 0.485, 0.055, shoulderHalfX - 0.045);

  const armpitTuckRatio = isFemale
    ? lerp(0.865, 0.915, looseness)
    : lerp(0.92, 0.96, looseness);
  const armpitHalfX = clamp(
    chestAxes.a * armpitTuckRatio,
    neckHalfX + 0.045,
    Math.max(chestAxes.a, shoulderHalfX * 0.96),
  );

  const hemHalfX = isFemale
    ? hemAxes.a * lerp(0.985, 1.015, looseness)
    : hemAxes.a * lerp(0.965, 0.995, looseness);
  const waistIndentM = isFemale
    ? isSlim
      ? 0.022
      : lerp(0.017, 0.009, looseness)
    : isSlim
      ? 0.008
      : lerp(0.003, 0.0, looseness);
  const waistHalfX = Math.max(
    neckHalfX + 0.04,
    lerp(hemHalfX, armpitHalfX, 0.46) - waistIndentM,
  );

  const shoulderSpan = Math.max(0.04, shoulderHalfX - neckHalfX);
  const shoulderDropM = clamp(
    shoulderSpan * ((isFemale ? 0.21 : 0.195) + dropFactor * 0.08),
    0.022,
    0.058,
  );
  const yShoulderTip = bodyH - shoulderDropM;
  const yArmpit = clamp(
    yShoulderTip - armholeDepthM * 0.85,
    bodyH * 0.44,
    yShoulderTip - 0.135,
  );

  // --- Compact Oval Neckline & Plump Shoulder Seam ---
  const zShoulderSeam = -0.009;
  const neckFrontOffsetZ = clamp(chestAxes.b * 0.52, 0.046, 0.064);
  const neckBackOffsetZ = clamp(chestAxes.b * 0.48, 0.042, 0.058);
  const frontNeckDrop3DM = frontNeckDrop * 0.66;
  const backNeckDrop3DM = backNeckDrop * 0.74;

  // Full 3D armhole depth (~13.5–15.5 cm front-to-back span matching `t shirt.fbx` Side view!)
  const armholeFrontZ = clamp(chestAxes.b * 0.68, 0.056, Math.min(chestAxes.b * 0.86, armholeDepthM * 0.35));
  const armholeBackZ = clamp(chestAxes.b * 0.65, 0.054, Math.min(chestAxes.b * 0.84, armholeDepthM * 0.34));

  const wrinkleCfg: WrinkleFieldConfig = {
    mode: params.wrinkleMode,
    intensity: params.wrinkleIntensity,
    drapeStyle: params.drapeStyle,
    gender: params.gender,
    fabricGsm: params.fabricGsm,
    looseness,
    bodyHeightM: bodyH,
    chestHalfWidthM: armpitHalfX,
    armpitYM: yArmpit,
    shoulderTipYM: yShoulderTip,
  };

  // --- Lower Torso Half-Width Profile `evalLowerHalfX(yLowFrac)` for y in [0..yArmpit] ---
  const evalLowerHalfX = (yLowFrac: number): number => {
    // Zero derivative at yLowFrac = 1.0 (`smoothstep`) so width meets armhole smoothly!
    if (isFemale) {
      if (yLowFrac <= 0.46) {
        return lerp(hemHalfX, waistHalfX, smoothstep(0, 0.46, yLowFrac));
      }
      return lerp(waistHalfX, armpitHalfX, smoothstep(0.46, 1.0, yLowFrac));
    }
    if (yLowFrac <= 0.45) {
      return lerp(hemHalfX, waistHalfX, smoothstep(0, 0.45, yLowFrac));
    }
    return lerp(waistHalfX, armpitHalfX, smoothstep(0.45, 1.0, yLowFrac));
  };

  // --- UNIFIED C∞ ANATOMICAL TORSO DEPTH `evalContinuousBodyZ(v, absU, xFrac, faceSign)` ---
  // Evaluated continuously for ALL v in [0..1] (both below AND above `yArmpit`!) so there is
  // ZERO piecewise seam or horizontal crease across the chest!
  const maleChestDepthZ = chestAxes.b * 1.04;
  const maleBackDepthZ = chestAxes.b * 1.06;

  const evalContinuousBodyZ = (
    v: number,
    absU: number,
    xFrac: number,
    faceSign: 1 | -1,
  ): number => {
    if (!isFemale) {
      // === MALE (NAM): Broad flat-crowned pectoral, 100% straight vertical plumb front & back ===
      const p = faceSign > 0 ? lerp(2.3, 2.55, smoothstep(0.15, 0.78, v)) : 2.26;
      const zEnvelope = superEllipseZ(xFrac, p);
      if (faceSign > 0) {
        // Gentle upper-chest fullness around v ~ 0.76, straight vertical hang below, smooth taper above v = 0.78
        const upperTaper = 1 - 0.34 * Math.pow(smoothstep(0.76, 1.0, v), 1.6);
        const pecShelf =
          0.0032 *
          Math.exp(-Math.pow((v - 0.74) / 0.14, 2)) *
          (0.65 + 0.35 * Math.exp(-Math.pow((absU - 0.35) / 0.32, 2)));
        const plumbFrontZ =
          (lerp(maleChestDepthZ * 0.996, maleChestDepthZ, smoothstep(0.0, 0.7, v)) + pecShelf) *
          upperTaper;
        return plumbFrontZ * zEnvelope;
      }
      const upperBackTaper = 1 - 0.32 * Math.pow(smoothstep(0.78, 1.0, v), 1.6);
      const upperLat = 0.004 * Math.exp(-Math.pow((v - 0.74) / 0.16, 2));
      const mildLumbar =
        -0.0035 * Math.exp(-Math.pow((v - 0.36) / 0.18, 2)) * (1 - looseness * 0.5);
      return -(maleBackDepthZ + upperLat + mildLumbar) * upperBackTaper * zEnvelope;
    }

    // === FEMALE (NỮ): Prominent bust apex at v ~ 0.61 + soft cotton gravity drape + lumbar curve ===
    const p = faceSign > 0 ? lerp(2.14, 2.26, smoothstep(0.1, 0.65, v)) : 2.16;
    const zEnvelope = superEllipseZ(xFrac, p);

    if (faceSign > 0) {
      const baseRibZ = chestAxes.b * 0.96 * (1 - 0.32 * Math.pow(smoothstep(0.74, 1.0, v), 1.6));
      const bustApexV = 0.615;
      const bustAmp = lerp(0.039, 0.031, looseness);
      const moundLateral =
        0.84 +
        0.16 * Math.exp(-Math.pow((absU - 0.29) / 0.24, 2)) -
        0.05 * Math.exp(-Math.pow(absU / 0.12, 2));

      let verticalBustAndDrape = 0;
      if (v >= bustApexV) {
        const dv = (v - bustApexV) / 0.195;
        verticalBustAndDrape = bustAmp * Math.exp(-dv * dv);
      } else {
        const dropFrac = clamp((bustApexV - v) / bustApexV, 0, 1);
        if (isSlim) {
          const slimSkim = -0.013 * Math.sin(dropFrac * Math.PI * 0.88);
          verticalBustAndDrape = bustAmp * lerp(1.0, 0.76, smoothstep(0, 1, dropFrac)) + slimSkim;
        } else {
          const midriffRelax = -0.004 * Math.sin(dropFrac * Math.PI * 0.82) * (1 - looseness * 0.6);
          const hemGravityGlide = lerp(0.0, 0.007, looseness) * Math.pow(dropFrac, 1.15);
          verticalBustAndDrape = bustAmp + midriffRelax + hemGravityGlide;
        }
      }

      const lateralFalloff = Math.pow(Math.max(0, 1 - Math.pow(xFrac, 2.15)), 0.62);
      return baseRibZ * zEnvelope + verticalBustAndDrape * moundLateral * lateralFalloff;
    }

    const upperBackTaper = 1 - 0.32 * Math.pow(smoothstep(0.78, 1.0, v), 1.6);
    const baseBackZ = lerp(hemAxes.b * 1.05, chestAxes.b * 0.99, smoothstep(0.0, 0.7, v)) * upperBackTaper;
    const lumbarScoop =
      -0.0145 *
      Math.exp(-Math.pow((v - 0.38) / 0.16, 2)) *
      (1 - looseness * 0.4) *
      (1 - xFrac * xFrac);
    const upperScapula =
      0.006 * Math.exp(-Math.pow((v - 0.72) / 0.15, 2)) * (1 - xFrac * xFrac * 0.5);
    const seatEase = 0.0055 * Math.pow(clamp(1 - v / 0.28, 0, 1), 1.35) * (1 - xFrac * xFrac);
    return -(baseBackZ * zEnvelope + lumbarScoop + upperScapula + seatEase);
  };

  // --- Classic Wide Round U-Neckline + Smooth Shoulder Slope ---
  const neckU = clamp(neckHalfX / Math.max(0.05, shoulderHalfX), 0.24, 0.58);

  const evalTopContour = (
    absU: number,
    faceSign: 1 | -1,
  ): { x: number; y: number; z: number; isNeck: boolean } => {
    if (absU <= neckU) {
      const k = absU / neckU; // 0 at center neck, 1 at HPS
      // Exponent 2.6 on sin(k * pi/2) creates a WIDE, ROUND U-CURVE across center front (zero V-notch!)
      // while preserving zero slope into HPS (zero shoulder spike!)
      const curveUp = Math.pow(Math.sin(k * Math.PI * 0.5), 2.6);
      const drop3D = faceSign > 0 ? frontNeckDrop3DM : backNeckDrop3DM;
      const y = bodyH - drop3D * (1 - curveUp);
      const x = k * neckHalfX;
      const zAmp = faceSign > 0 ? neckFrontOffsetZ : neckBackOffsetZ;
      const z =
        zShoulderSeam +
        faceSign * zAmp * Math.pow(Math.max(0, Math.cos(k * Math.PI * 0.5)), 1.35);
      return { x, y, z, isNeck: true };
    }
    const k = (absU - neckU) / Math.max(1e-5, 1 - neckU); // 0 at HPS, 1 at shoulder tip
    const x = lerp(neckHalfX, shoulderHalfX, k);
    const slopeT = 0.36 * k + 0.64 * smoothstep(0, 1, k);
    const y = lerp(bodyH, yShoulderTip, slopeT);
    return { x, y, z: zShoulderSeam, isNeck: false };
  };

  // --- Angled Set-In Armhole Lateral Boundary for s in [0 (armpit) .. 1 (shoulder tip)] ---
  // Note: `y` eases into `yShoulderTip` with zero vertical derivative at `s = 1` (`sin(s*pi/2)`)
  // while `z` sweeps roundly into `zShoulderSeam`, forming a PLUMP ROUNDED SHOULDER ARCH (`dy/dz = 0`)!
  const evalUpperY = (yStart: number, yTop: number, s: number, shoulderWeight: number): number => {
    // Pure zero-derivative `sin(s * pi / 2)` at the shoulder crest (`dy/ds = 0` at `s = 1`)
    // guarantees a smooth horizontal rounded shoulder dome in Side view with zero dorsal peak!
    const sRound = Math.sin(s * Math.PI * 0.5);
    const sNeck = 0.45 * s + 0.55 * sRound;
    const sEff = lerp(sNeck, sRound, shoulderWeight);
    return lerp(yStart, yTop, sEff);
  };

  const evalArmholeEdge = (
    s: number,
    faceSign: 1 | -1,
  ): { xAbs: number; y: number; z: number } => {
    const y = evalUpperY(yArmpit, yShoulderTip, s, 1.0);
    // Zero-slope smoothstep start at s=0 so armhole X & Z join the side seam with C1 smoothness!
    const sSmooth = smoothstep(0, 1, s);
    const scyeScoop =
      faceSign > 0
        ? Math.pow(Math.sin(s * Math.PI), 1.4) * (0.011 * (1 - dropFactor * 0.5))
        : Math.pow(Math.sin(s * Math.PI), 1.4) * (0.004 * (1 - dropFactor * 0.45));
    const xBase = lerp(armpitHalfX, shoulderHalfX, sSmooth);
    const xAbs = Math.max(neckHalfX + 0.028, xBase - scyeScoop);

    // Smooth start at s=0 (`s^1.5` behavior -> dz/ds = 0 at armpit!) AND finite slope at s=1
    // (`(1 - s)^1.0`) so combined with `dy/ds = 0` at s=1, the top of the armhole/shoulder is a ROUND ARCH!
    const zAmp = faceSign > 0 ? armholeFrontZ : armholeBackZ;
    const archBell = Math.pow(s, 1.35) * Math.cos(s * Math.PI * 0.5) * 2.15;
    const zCenter = lerp(0, zShoulderSeam, sSmooth);
    const z = zCenter + faceSign * zAmp * clamp(archBell, 0, 1.05);
    return { xAbs, y, z };
  };

  const paceX = (absU: number): number => 0.38 * absU + 0.62 * Math.sin(absU * Math.PI * 0.5);

  // --- Unified Smooth Anatomical Base Surface Evaluator ---
  const evalSmoothTorso = (
    i: number,
    j: number,
    faceSign: 1 | -1,
  ): {
    x: number;
    y: number;
    z: number;
    u: number;
    v: number;
    collarClearance: number;
    armholeClearance: number;
  } => {
    const u = (i / Nu) * 2 - 1;
    const absU = Math.abs(u);
    const signU = u < 0 ? -1 : 1;

    if (j <= jArmpit) {
      const yLowFrac = j / jArmpit;
      const y = yLowFrac * yArmpit;
      const v = y / bodyH;
      const halfX = evalLowerHalfX(yLowFrac);

      const x = signU * halfX * paceX(absU);
      const xFrac = clamp(Math.abs(x) / Math.max(1e-5, halfX), 0, 1);
      const z = evalContinuousBodyZ(v, absU, xFrac, faceSign);

      const armholeClearance = clamp(
        Math.hypot(1 - absU, (yArmpit - y) / Math.max(0.08, armholeDepthM)),
        0,
        1,
      );
      return { x, y, z, u, v, collarClearance: 1.0, armholeClearance };
    }

    // Upper bodice (armpit -> neckline / shoulder seam)
    const s = (j - jArmpit) / Narm; // 0 .. 1
    const top = evalTopContour(absU, faceSign);
    const armEdge = evalArmholeEdge(s, faceSign);

    const shoulderWeight = smoothstep(neckU * 0.82, Math.min(1, neckU + 0.16), absU);
    const y = j === Nv ? top.y : evalUpperY(yArmpit, top.y, s, shoulderWeight);
    const v = clamp(y / bodyH, 0, 1);

    const xScaledRow = signU * armEdge.xAbs * paceX(absU);
    const xTop = signU * top.x;
    const interiorXBlend = smoothstep(0.0, 1.0, s) * (1 - Math.pow(absU, 2.2));
    const x = j === Nv ? xTop : lerp(xScaledRow, xTop, interiorXBlend);

    // 1. Start from the EXACT SAME unified `evalContinuousBodyZ` used below `yArmpit`!
    //    Because `evalArmholeEdge(0).xAbs === evalLowerHalfX(1)` with zero slope, `xFrac` and `v`
    //    cross `j = jArmpit` (`s = 0`) with 100% C1 smoothness — ZERO horizontal chest line!
    const uEdgeFrac = clamp(paceX(absU), 0, 1);
    const baseBodyZ = evalContinuousBodyZ(v, absU, uEdgeFrac, faceSign);

    // 2. Smoothly blend ONLY the lateral armhole margin (`uEdgeFrac > 0.62`) onto `armEdge.z`
    //    (at s = 0 both `baseBodyZ` at uEdgeFrac=1 and `armEdge.z` are 0 with zero s-slope!)
    const lateralArmMask = smoothstep(0.62, 1.0, uEdgeFrac) * smoothstep(0.0, 0.18, s);
    const withArmholeZ = lerp(baseBodyZ, armEdge.z, lateralArmMask);

    // 3. Smoothly round into `top.z` near the neckline & cylindrical shoulder crest:
    //    Using linear `s` near `s = 1` for Z while `y` has `dy/ds = 0` (`evalUpperY` sin-arch)
    //    automatically sculpts a plump, round parabolic human shoulder crown in Side view!
    const topBlendStart = top.isNeck ? 0.25 : 0.38;
    const rawTopT = clamp((s - topBlendStart) / (1 - topBlendStart), 0, 1);
    // Smooth entry at `topBlendStart` (`rawTopT^2`), finite nonzero slope at `s = 1` (`dy/dz -> 0`!)
    const topBlend = rawTopT * rawTopT * (2 - rawTopT);
    const z = j === Nv ? top.z : lerp(withArmholeZ, top.z, topBlend * (1 - lateralArmMask * (1 - s)));

    const collarClearance =
      absU <= neckU + 0.15
        ? clamp(1 - s * (1 - smoothstep(neckU, neckU + 0.16, absU)), 0, 1)
        : 1;
    const armholeClearance = clamp(1 - absU, 0, 1);
    return {
      x,
      y,
      z,
      u,
      v,
      collarClearance,
      armholeClearance,
    };
  };

  // --- Build Displaced Front & Back Torso Panel Buffers ---
  const buildTorsoPanelData = (faceSign: 1 | -1) => {
    const cols = Nu + 1;
    const rows = Nv + 1;
    const count = cols * rows;
    const smoothPts = new Array<THREE.Vector3>(count);
    const samples = new Array<ReturnType<typeof evalSmoothTorso>>(count);

    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const idx = j * cols + i;
        const s = evalSmoothTorso(i, j, faceSign);
        samples[idx] = s;
        smoothPts[idx] = new THREE.Vector3(s.x, s.y, s.z);
      }
    }

    const normalsOut = new Array<THREE.Vector3>(count);
    const dU = new THREE.Vector3();
    const dV = new THREE.Vector3();
    for (let j = 0; j < rows; j++) {
      const jm = Math.max(0, j - 1);
      const jp = Math.min(Nv, j + 1);
      for (let i = 0; i < cols; i++) {
        const im = Math.max(0, i - 1);
        const ip = Math.min(Nu, i + 1);
        dU.subVectors(smoothPts[j * cols + ip], smoothPts[j * cols + im]);
        dV.subVectors(smoothPts[jp * cols + i], smoothPts[jm * cols + i]);
        const n = new THREE.Vector3().crossVectors(dU, dV);
        if (faceSign < 0) n.negate();
        if (n.lengthSq() < 1e-10) n.set(0, 0, faceSign);
        else n.normalize();
        normalsOut[j * cols + i] = n;
      }
    }

    for (let j = 0; j <= jArmpit; j++) {
      normalsOut[j * cols + 0].set(-1, 0, 0);
      normalsOut[j * cols + Nu].set(1, 0, 0);
    }
    for (let i = 0; i <= Nu; i++) {
      const u = (i / Nu) * 2 - 1;
      if (Math.abs(u) >= neckU) {
        const slopeSign = u < 0 ? -1 : 1;
        normalsOut[Nv * cols + i].set(slopeSign * 0.22, 0.975, 0).normalize();
      }
    }

    const positions = new Float32Array(count * 3);
    const uvs = new Float32Array(count * 2);
    const colors = new Float32Array(count * 3);
    const displacedPts = new Array<THREE.Vector3>(count);

    const atlas = faceSign > 0 ? TSHIRT_UV_ATLAS.front : TSHIRT_UV_ATLAS.back;
    const uvHalfSpanX = Math.max(0.05, Math.max(chestAxes.a, shoulderHalfX));

    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const idx = j * cols + i;
        const s = samples[idx];
        const baseP = smoothPts[idx];
        const norm = normalsOut[idx];

        const w = evaluateTorsoWrinkle(
          {
            x: baseP.x,
            y: baseP.y,
            z: baseP.z,
            u: s.u,
            v: s.v,
            faceSign,
            collarClearance: s.collarClearance,
            armholeClearance: s.armholeClearance,
          },
          wrinkleCfg,
        );

        let disp = w.displacementM;
        let droopY = w.droopYM;
        if (j === Nv && Math.abs(s.u) >= neckU) {
          disp *= 0.08;
          droopY = 0;
        }
        if (j >= jArmpit && (i === 0 || i === Nu)) {
          disp *= 0.06;
          droopY = 0;
        }

        // Sculpted 2-ply folded bottom hem band (~2.5 cm) + twin-needle coverstitch + side-seam notch
        const inHemBand = 1 - smoothstep(hemBandH - 0.0025, hemBandH + 0.0025, baseP.y);
        const hemBandStep = 0.00065 * inHemBand;

        const sideCornerMask =
          smoothstep(0.955, 1.0, Math.abs(s.u)) * (1 - smoothstep(0.0, hemBandH * 0.85, baseP.y));
        const sideNotchUpY = 0.0018 * sideCornerMask;
        const sideNotchIn = -0.00065 * sideCornerMask;

        let stitchRelief = 0;
        let stitchAO = 1.0 - 0.02 * inHemBand;
        if (params.showStitching) {
          const stitch1 = Math.exp(-Math.pow((baseP.y - hemBandH) / 0.0022, 2));
          const stitch2 = Math.exp(-Math.pow((baseP.y - (hemBandH + 0.0034)) / 0.0022, 2));
          const hemStitch = Math.max(stitch1, stitch2 * 0.85);
          stitchRelief -= 0.0005 * hemStitch;
          stitchAO *= 1 - 0.048 * hemStitch;

          if (j <= jArmpit && (i <= 1 || i >= Nu - 1)) {
            stitchAO *= 0.968;
          }
          if (j >= jArmpit && (i <= 1 || i >= Nu - 1)) {
            stitchAO *= 0.955;
          }
        }

        const totalNormalOff = disp + hemBandStep + stitchRelief + sideNotchIn;
        const px = baseP.x + norm.x * totalNormalOff;
        const py = baseP.y + norm.y * totalNormalOff + droopY + sideNotchUpY;
        const pz = baseP.z + norm.z * totalNormalOff;

        displacedPts[idx] = new THREE.Vector3(px, py, pz);
        positions[idx * 3] = px;
        positions[idx * 3 + 1] = py;
        positions[idx * 3 + 2] = pz;

        const uHoriz =
          faceSign > 0
            ? (baseP.x / uvHalfSpanX) * 0.5 + 0.5
            : (-baseP.x / uvHalfSpanX) * 0.5 + 0.5;
        const vVert = 1 - clamp(baseP.y / Math.max(0.05, bodyH), 0, 1);
        uvs[idx * 2] = lerp(atlas.uMin, atlas.uMax, clamp(uHoriz, 0, 1));
        uvs[idx * 2 + 1] = lerp(atlas.vMin, atlas.vMax, clamp(vVert, 0, 1));

        const ao = clamp(w.ao * stitchAO, 0.65, 1.0);
        colors[idx * 3] = ao;
        colors[idx * 3 + 1] = ao;
        colors[idx * 3 + 2] = ao;
      }
    }

    const indices: number[] = [];
    for (let j = 0; j < Nv; j++) {
      for (let i = 0; i < Nu; i++) {
        const a = j * cols + i;
        const b = j * cols + (i + 1);
        const c = (j + 1) * cols + (i + 1);
        const d = (j + 1) * cols + i;
        if (faceSign > 0) {
          indices.push(a, b, c, a, c, d);
        } else {
          indices.push(a, c, b, a, d, c);
        }
      }
    }

    return { positions, uvs, colors, indices, cols, rows, smoothPts, displacedPts, normalsOut };
  };

  const frontData = buildTorsoPanelData(1);
  const backData = buildTorsoPanelData(-1);

  // Weld exact vertex coordinates along Front/Back shared seams BEFORE computing vertex normals
  {
    const cols = Nu + 1;
    const weldPair = (idx: number) => {
      const f = frontData.displacedPts[idx];
      const b = backData.displacedPts[idx];
      const mx = (f.x + b.x) * 0.5;
      const my = (f.y + b.y) * 0.5;
      const mz = (f.z + b.z) * 0.5;
      f.set(mx, my, mz);
      b.set(mx, my, mz);
      frontData.positions[idx * 3] = mx;
      frontData.positions[idx * 3 + 1] = my;
      frontData.positions[idx * 3 + 2] = mz;
      backData.positions[idx * 3] = mx;
      backData.positions[idx * 3 + 1] = my;
      backData.positions[idx * 3 + 2] = mz;
    };

    for (let j = 0; j <= jArmpit; j++) {
      weldPair(j * cols + 0);
      weldPair(j * cols + Nu);
    }
    for (let i = 0; i <= Nu; i++) {
      const u = (i / Nu) * 2 - 1;
      if (Math.abs(u) >= neckU - 1e-4) {
        weldPair(Nv * cols + i);
      }
    }
  }

  const front = {
    ...frontData,
    geo: createGridGeometry(frontData),
  };
  const back = {
    ...backData,
    geo: createGridGeometry(backData),
  };

  const extractArmholeLoop = (sideSign: 1 | -1): THREE.Vector3[] => {
    const col = sideSign > 0 ? Nu : 0;
    const cols = Nu + 1;
    const loop: THREE.Vector3[] = [];
    for (let s = 0; s <= Narm; s++) {
      const j = Nv - s;
      loop.push(front.displacedPts[j * cols + col].clone());
    }
    for (let s = 1; s < Narm; s++) {
      const j = jArmpit + s;
      loop.push(back.displacedPts[j * cols + col].clone());
    }
    return loop;
  };

  const leftArmholeLoop = extractArmholeLoop(1);
  const rightArmholeLoop = extractArmholeLoop(-1);

  // --- Build Relaxed Bell-Draped Sleeves + Smooth Ring-Free Interior Lining ---
  const buildSleeve = (
    sideSign: 1 | -1,
    armholeLoop: THREE.Vector3[],
  ): {
    outerGeo: THREE.BufferGeometry;
    innerGeo: THREE.BufferGeometry;
    cuffLipGeo: THREE.BufferGeometry;
    topStart: THREE.Vector3;
    topEnd: THREE.Vector3;
  } => {
    const M = armholeLoop.length;
    const rings = NsleeveLen + 1;
    const cols = M + 1;
    const count = rings * cols;

    // Natural downward-draped studio sleeve angle (~32°–34° from vertical, matching `t shirt.fbx` Side view
    // so the outer sleeve drapes gracefully over the upper torso instead of pointing straight out like a pipe!)
    const baseOutDeg = isFemale ? 33.5 : 31.5;
    const armOutDeg = lerp(baseOutDeg, baseOutDeg - 5.5, dropFactor);
    const armOutRad = THREE.MathUtils.degToRad(armOutDeg);
    const armFwdRad = THREE.MathUtils.degToRad(isFemale ? 3.5 : 2.8);

    const dirAxis = new THREE.Vector3(
      sideSign * Math.sin(armOutRad),
      -Math.cos(armOutRad),
      Math.sin(armFwdRad),
    ).normalize();

    const tUp = new THREE.Vector3(
      sideSign * Math.cos(armOutRad),
      Math.sin(armOutRad),
      0,
    ).normalize();
    const tFront = new THREE.Vector3().crossVectors(tUp, dirAxis).normalize();
    if (tFront.z < 0) tFront.negate();
    tUp.crossVectors(dirAxis, tFront).normalize();
    if (tUp.y < 0) tUp.negate();

    const pTop = armholeLoop[0];
    const pBot = armholeLoop[Narm];

    // Balanced bell-oval cuff (`rCuffRadial ≈ 0.345 * W`, `rCuffFront ≈ 0.315 * W`):
    // Preserves exact 2 * sleeveOpenM circumference while giving generous ~11–13 cm front-to-back depth
    // in Side view (`media_1796365241406_4c6cf3dd.jpg`)!
    const rCuffRadial = sleeveOpenM * 0.345;
    const rCuffFront = sleeveOpenM * 0.315;

    // Tilt cuff plane gently toward horizontal so the cuff opening faces mostly downward (`-Y`)
    const cuffUp = tUp
      .clone()
      .lerp(new THREE.Vector3(sideSign * 0.88, 0.47, 0).normalize(), 0.28)
      .normalize();
    const cuffFront = tFront.clone();

    const cuffTopTarget = pTop
      .clone()
      .addScaledVector(dirAxis, sleeveLenM * 0.965)
      .add(new THREE.Vector3(0, -0.004, 0));

    const cuffCenter = cuffTopTarget.clone().addScaledVector(cuffUp, -rCuffRadial);
    const minSafeBotX = Math.abs(pBot.x) + 0.022 + rCuffRadial * cuffUp.x * sideSign;
    if (Math.abs(cuffCenter.x) < minSafeBotX) {
      cuffCenter.x = sideSign * minSafeBotX;
    }

    const phis = new Float32Array(M);
    const cuffTargets = new Array<THREE.Vector3>(M);
    for (let k = 0; k < M; k++) {
      const phi = (k / M) * Math.PI * 2;
      phis[k] = phi;
      const radialScale = Math.cos(phi) >= 0 ? 1.0 : 1.05;
      const frontBell = 1.0 + 0.08 * Math.max(0, -Math.cos(phi));
      const pt = cuffCenter
        .clone()
        .addScaledVector(cuffUp, Math.cos(phi) * rCuffRadial * radialScale)
        .addScaledVector(cuffFront, Math.sin(phi) * rCuffFront * frontBell);
      if (Math.cos(phi) < 0) {
        pt.y -= 0.005 * Math.pow(-Math.cos(phi), 1.35);
      }
      cuffTargets[k] = pt;
    }

    const basePts = new Array<THREE.Vector3>(count);
    const baseNormals = new Array<THREE.Vector3>(count);

    const shoulderSlopeTangent = new THREE.Vector3(
      sideSign * 0.9,
      -0.43,
      0.02,
    ).normalize();

    for (let r = 0; r < rings; r++) {
      const t = r / NsleeveLen;
      const t2 = t * t;
      const t3 = t2 * t;
      const h00 = 2 * t3 - 3 * t2 + 1;
      const h10 = t3 - 2 * t2 + t;
      const h01 = -2 * t3 + 3 * t2;
      const h11 = t3 - t2;

      for (let kCol = 0; kCol < cols; kCol++) {
        const k = kCol % M;
        const phi = phis[k];
        const p0 = armholeLoop[k];
        const p1 = cuffTargets[k];
        const chordLen = Math.max(0.045, p0.distanceTo(p1));

        const topCapWeight = smoothstep(-0.2, 0.95, Math.cos(phi));
        const sideCapWeight = Math.abs(Math.sin(phi)) * 0.26;

        const m0Dir = dirAxis
          .clone()
          .lerp(
            shoulderSlopeTangent,
            topCapWeight * (0.56 - dropFactor * 0.22) + sideCapWeight * 0.18,
          )
          .normalize();
        const m0 = m0Dir.multiplyScalar(chordLen * lerp(0.88, 1.12, topCapWeight));
        const m1 = dirAxis.clone().multiplyScalar(chordLen * 0.96);

        const pos = new THREE.Vector3(
          h00 * p0.x + h10 * m0.x + h01 * p1.x + h11 * m1.x,
          h00 * p0.y + h10 * m0.y + h01 * p1.y + h11 * m1.y,
          h00 * p0.z + h10 * m0.z + h01 * p1.z + h11 * m1.z,
        );

        const radialDir = cuffUp
          .clone()
          .multiplyScalar(Math.cos(phi))
          .addScaledVector(cuffFront, Math.sin(phi))
          .normalize();

        const deltoidBell = Math.sin(t * Math.PI) * Math.exp(-Math.pow((t - 0.26) / 0.24, 2));
        pos.addScaledVector(radialDir, deltoidBell * 0.0085 * (0.3 + 0.7 * topCapWeight));

        if (Math.cos(phi) < -0.3 && t > 0.02) {
          const underPush = smoothstep(-0.3, -1.0, Math.cos(phi)) * Math.sin(t * Math.PI) * 0.0065;
          pos.x += sideSign * underPush * 0.8;
          pos.y -= underPush * 0.25;
        }

        basePts[r * cols + kCol] = pos;
        baseNormals[r * cols + kCol] = radialDir;
      }
    }

    const positions = new Float32Array(count * 3);
    const innerBasePositions = new Float32Array(count * 3);
    const uvs = new Float32Array(count * 2);
    const colors = new Float32Array(count * 3);
    const atlas = sideSign > 0 ? TSHIRT_UV_ATLAS['left-sleeve'] : TSHIRT_UV_ATLAS['right-sleeve'];

    for (let r = 0; r < rings; r++) {
      const t = r / NsleeveLen;
      const distFromCuff = (1 - t) * sleeveLenM;
      const inCuffBand = 1 - smoothstep(cuffBandW - 0.0025, cuffBandW + 0.0025, distFromCuff);
      const cuffBandStep = r === 0 ? 0 : 0.0006 * inCuffBand;

      for (let kCol = 0; kCol < cols; kCol++) {
        const idx = r * cols + kCol;
        const k = kCol % M;
        const phi = phis[k];
        const p = basePts[idx];
        const n = baseNormals[idx];

        const w = evaluateSleeveWrinkle(
          { x: p.x, y: p.y, z: p.z, t, phi, sideSign },
          wrinkleCfg,
        );

        const disp = r === 0 ? 0 : w.displacementM;
        const droopY = r === 0 ? 0 : w.droopYM;

        let stitchRelief = 0;
        let stitchAO = 1.0 - 0.02 * inCuffBand;
        if (params.showStitching && r > 0) {
          const st1 = Math.exp(-Math.pow((distFromCuff - cuffBandW) / 0.0022, 2));
          const st2 = Math.exp(-Math.pow((distFromCuff - (cuffBandW + 0.0032)) / 0.0022, 2));
          const cuffStitch = Math.max(st1, st2 * 0.85);
          stitchRelief -= 0.00048 * cuffStitch;
          stitchAO *= 1 - 0.048 * cuffStitch;
          if (r <= 1) {
            stitchAO *= 0.955;
          }
        }

        const totalNormalOff = disp + cuffBandStep + stitchRelief;
        const fx = p.x + n.x * totalNormalOff;
        const fy = p.y + n.y * totalNormalOff + droopY;
        const fz = p.z + n.z * totalNormalOff;

        positions[idx * 3] = fx;
        positions[idx * 3 + 1] = fy;
        positions[idx * 3 + 2] = fz;

        // Smooth interior lining position matching exact cuff rim at t=1 while staying silky smooth deeper inside!
        const innerDisp = disp * smoothstep(0.45, 1.0, t);
        const innerDroop = droopY * smoothstep(0.45, 1.0, t);
        innerBasePositions[idx * 3] = p.x + n.x * (innerDisp - 0.0021);
        innerBasePositions[idx * 3 + 1] = p.y + n.y * (innerDisp - 0.0021) + innerDroop;
        innerBasePositions[idx * 3 + 2] = p.z + n.z * (innerDisp - 0.0021);

        let signedPhi = phi;
        if (signedPhi > Math.PI) signedPhi -= Math.PI * 2;
        const uNorm =
          sideSign > 0
            ? 0.5 - signedPhi / (Math.PI * 2)
            : 0.5 + signedPhi / (Math.PI * 2);
        uvs[idx * 2] = lerp(atlas.uMin, atlas.uMax, clamp(uNorm, 0, 1));
        uvs[idx * 2 + 1] = lerp(atlas.vMin, atlas.vMax, t);

        const ao = clamp(w.ao * stitchAO, 0.65, 1.0);
        colors[idx * 3] = ao;
        colors[idx * 3 + 1] = ao;
        colors[idx * 3 + 2] = ao;
      }
    }

    for (let r = 0; r < rings; r++) {
      const i0 = r * cols;
      const iM = r * cols + M;
      positions[iM * 3] = positions[i0 * 3];
      positions[iM * 3 + 1] = positions[i0 * 3 + 1];
      positions[iM * 3 + 2] = positions[i0 * 3 + 2];
      innerBasePositions[iM * 3] = innerBasePositions[i0 * 3];
      innerBasePositions[iM * 3 + 1] = innerBasePositions[i0 * 3 + 1];
      innerBasePositions[iM * 3 + 2] = innerBasePositions[i0 * 3 + 2];
      colors[iM * 3] = colors[i0 * 3];
      colors[iM * 3 + 1] = colors[i0 * 3 + 1];
      colors[iM * 3 + 2] = colors[i0 * 3 + 2];
    }

    const outerIndices: number[] = [];
    for (let r = 0; r < NsleeveLen; r++) {
      for (let kCol = 0; kCol < M; kCol++) {
        const a = r * cols + kCol;
        const b = r * cols + (kCol + 1);
        const c = (r + 1) * cols + (kCol + 1);
        const d = (r + 1) * cols + kCol;
        if (sideSign > 0) {
          outerIndices.push(a, b, c, a, c, d);
        } else {
          outerIndices.push(a, c, b, a, d, c);
        }
      }
    }

    const outerGeo = createGridGeometry({
      positions,
      uvs,
      colors,
      indices: outerIndices,
      cols,
      rows: rings,
    });

    // --- Spoke-Free Smooth Interior Sleeve Lining + Smooth Quad Armhole Cavity Backstop ---
    // 1. Sleeve interior runs cleanly along `r = 0..NsleeveLen` as a pure quad tube (ZERO fan pole -> zero spokes!).
    const innerRings = rings;
    const innerCount = innerRings * cols;
    const innerPos = new Float32Array(innerCount * 3);
    const innerUv = new Float32Array(innerCount * 2);
    const innerCol = new Float32Array(innerCount * 3);

    for (let r = 0; r < rings; r++) {
      const t = r / NsleeveLen;
      const depthAO = lerp(0.52, 0.82, smoothstep(0.0, 1.0, t));
      for (let kCol = 0; kCol < cols; kCol++) {
        const idx = r * cols + kCol;
        innerPos[idx * 3] = innerBasePositions[idx * 3];
        innerPos[idx * 3 + 1] = innerBasePositions[idx * 3 + 1];
        innerPos[idx * 3 + 2] = innerBasePositions[idx * 3 + 2];
        innerUv[idx * 2] = kCol / M;
        innerUv[idx * 2 + 1] = t;
        innerCol[idx * 3] = depthAO;
        innerCol[idx * 3 + 1] = depthAO;
        innerCol[idx * 3 + 2] = depthAO;
      }
    }

    const innerIndices: number[] = [];
    for (let r = 0; r < innerRings - 1; r++) {
      for (let kCol = 0; kCol < M; kCol++) {
        const a = r * cols + kCol;
        const b = r * cols + (kCol + 1);
        const c = (r + 1) * cols + (kCol + 1);
        const d = (r + 1) * cols + kCol;
        if (sideSign > 0) {
          innerIndices.push(a, c, b, a, d, c);
        } else {
          innerIndices.push(a, b, c, a, c, d);
        }
      }
    }

    // 2. Append a smooth uniform-shaded quad curtain recessed 2.8 cm inside the torso armhole
    //    so Side view (`Hông`) sees smooth soft interior cotton instead of looking across to the opposite sleeve!
    const occGrid = 8;
    const baseVertOffset = innerCount;
    let minArmY = Infinity;
    let maxArmY = -Infinity;
    let minArmZ = Infinity;
    let maxArmZ = -Infinity;
    let avgArmX = 0;
    for (const p of armholeLoop) {
      minArmY = Math.min(minArmY, p.y);
      maxArmY = Math.max(maxArmY, p.y);
      minArmZ = Math.min(minArmZ, p.z);
      maxArmZ = Math.max(maxArmZ, p.z);
      avgArmX += p.x;
    }
    avgArmX /= M;
    const occVertCount = (occGrid + 1) * (occGrid + 1);
    const mergedInnerPos = new Float32Array((innerCount + occVertCount) * 3);
    const mergedInnerUv = new Float32Array((innerCount + occVertCount) * 2);
    const mergedInnerCol = new Float32Array((innerCount + occVertCount) * 3);
    mergedInnerPos.set(innerPos);
    mergedInnerUv.set(innerUv);
    mergedInnerCol.set(innerCol);

    const armMidY = (minArmY + maxArmY) * 0.5 - 0.012;
    const armMidZ = (minArmZ + maxArmZ) * 0.5;
    const armRadY = (maxArmY - minArmY) * 0.34;
    const armRadZ = (maxArmZ - minArmZ) * 0.34;

    for (let gy = 0; gy <= occGrid; gy++) {
      const uy = (gy / occGrid) * 2 - 1; // [-1, 1]
      for (let gz = 0; gz <= occGrid; gz++) {
        const uz = (gz / occGrid) * 2 - 1; // [-1, 1]
        // Fernandez-Guasti squircle mapping [-1,1]^2 -> smooth elliptical disc strictly inside torso cavity!
        const discY = uy * Math.sqrt(Math.max(0, 1 - 0.5 * uz * uz));
        const discZ = uz * Math.sqrt(Math.max(0, 1 - 0.5 * uy * uy));
        const py = armMidY + discY * armRadY;
        const pz = armMidZ + discZ * armRadZ;
        const domeIn = (1 - 0.5 * (discY * discY + discZ * discZ)) * 0.008;
        const px = avgArmX - sideSign * (0.042 + domeIn);
        const vIdx = baseVertOffset + gy * (occGrid + 1) + gz;
        mergedInnerPos[vIdx * 3] = px;
        mergedInnerPos[vIdx * 3 + 1] = py;
        mergedInnerPos[vIdx * 3 + 2] = pz;
        mergedInnerUv[vIdx * 2] = gz / occGrid;
        mergedInnerUv[vIdx * 2 + 1] = gy / occGrid;
        mergedInnerCol[vIdx * 3] = 0.52;
        mergedInnerCol[vIdx * 3 + 1] = 0.52;
        mergedInnerCol[vIdx * 3 + 2] = 0.52;
      }
    }
    for (let gy = 0; gy < occGrid; gy++) {
      for (let gz = 0; gz < occGrid; gz++) {
        const a = baseVertOffset + gy * (occGrid + 1) + gz;
        const b = a + 1;
        const c = a + (occGrid + 1) + 1;
        const d = a + (occGrid + 1);
        // Normal faces outward toward the sleeve opening (`+sideSign * X`)
        if (sideSign > 0) {
          innerIndices.push(a, d, c, a, c, b);
        } else {
          innerIndices.push(a, b, c, a, c, d);
        }
      }
    }

    const innerGeo = createGridGeometry({
      positions: mergedInnerPos,
      uvs: mergedInnerUv,
      colors: mergedInnerCol,
      indices: innerIndices,
      cols,
      rows: innerRings,
    });

    // --- Rounded 4-Step Folded Cuff Lip closing Outer Sleeve Rim <-> Inner Sleeve Rim ---
    const lipSegs = 4;
    const lipPos = new Float32Array((lipSegs + 1) * cols * 3);
    const lipUv = new Float32Array((lipSegs + 1) * cols * 2);
    const lipCol = new Float32Array((lipSegs + 1) * cols * 3);
    const outerRimRow = NsleeveLen * cols;
    const innerRimRow = (innerRings - 1) * cols;

    for (let s = 0; s <= lipSegs; s++) {
      const f = s / lipSegs;
      const lipBulge = Math.sin(f * Math.PI) * 0.0011;
      const ao = lerp(0.95, 0.78, f);
      for (let kCol = 0; kCol < cols; kCol++) {
        const k = kCol % M;
        const oIdx = outerRimRow + k;
        const iIdx = innerRimRow + k;
        const px = lerp(positions[oIdx * 3], innerPos[iIdx * 3], f) + dirAxis.x * lipBulge;
        const py = lerp(positions[oIdx * 3 + 1], innerPos[iIdx * 3 + 1], f) + dirAxis.y * lipBulge;
        const pz = lerp(positions[oIdx * 3 + 2], innerPos[iIdx * 3 + 2], f) + dirAxis.z * lipBulge;
        const dst = s * cols + kCol;
        lipPos[dst * 3] = px;
        lipPos[dst * 3 + 1] = py;
        lipPos[dst * 3 + 2] = pz;
        lipUv[dst * 2] = kCol / M;
        lipUv[dst * 2 + 1] = f;
        lipCol[dst * 3] = ao;
        lipCol[dst * 3 + 1] = ao;
        lipCol[dst * 3 + 2] = ao;
      }
    }

    const lipIndices: number[] = [];
    for (let s = 0; s < lipSegs; s++) {
      for (let kCol = 0; kCol < M; kCol++) {
        const a = s * cols + kCol;
        const b = a + 1;
        const c = a + cols + 1;
        const d = a + cols;
        if (sideSign > 0) {
          lipIndices.push(a, b, c, a, c, d);
        } else {
          lipIndices.push(a, c, b, a, d, c);
        }
      }
    }
    const cuffLipGeo = createGridGeometry({
      positions: lipPos,
      uvs: lipUv,
      colors: lipCol,
      indices: lipIndices,
      cols,
      rows: lipSegs + 1,
    });

    const topStart = pTop.clone();
    const topEnd = new THREE.Vector3(
      positions[outerRimRow * 3],
      positions[outerRimRow * 3 + 1],
      positions[outerRimRow * 3 + 2],
    );
    return { outerGeo, innerGeo, cuffLipGeo, topStart, topEnd };
  };

  const leftSleeve = buildSleeve(1, leftArmholeLoop);
  const rightSleeve = buildSleeve(-1, rightArmholeLoop);

  weldSeamNormals([front.geo, back.geo], 0.96);
  weldSeamNormals([front.geo, back.geo, leftSleeve.outerGeo, rightSleeve.outerGeo], 0.46);

  // --- Build Classic Round U-Shaped Crewneck Rib-Knit Collar + Back Neck Tape + Woven Size Tag ---
  const buildCollarAndNeckDetails = (): {
    collarGeo: THREE.BufferGeometry;
    tapeGeo: THREE.BufferGeometry;
    labelGeo: THREE.BufferGeometry;
  } => {
    const cols = Nu + 1;
    const neckColIndices: number[] = [];
    for (let i = 0; i <= Nu; i++) {
      const u = (i / Nu) * 2 - 1;
      if (Math.abs(u) <= neckU + 1e-4) neckColIndices.push(i);
    }
    const iStart = neckColIndices[0];
    const iEnd = neckColIndices[neckColIndices.length - 1];

    const loop: THREE.Vector3[] = [];
    const isBackFlags: boolean[] = [];

    for (let i = iStart; i <= iEnd; i++) {
      const p = front.displacedPts[Nv * cols + i].clone();
      if (i === iStart || i === iEnd) {
        p.lerp(back.displacedPts[Nv * cols + i], 0.5);
      }
      loop.push(p);
      isBackFlags.push(false);
    }
    for (let i = iEnd - 1; i > iStart; i--) {
      loop.push(back.displacedPts[Nv * cols + i].clone());
      isBackFlags.push(true);
    }

    const K = loop.length;
    const center = new THREE.Vector3();
    for (const p of loop) center.add(p);
    center.divideScalar(Math.max(1, K));

    const inwardDirs: THREE.Vector3[] = [];
    for (let k = 0; k < K; k++) {
      const p = loop[k];
      const inward = new THREE.Vector3(center.x - p.x, 0, center.z - p.z);
      if (inward.lengthSq() < 1e-8) inward.set(0, 0, -1);
      else inward.normalize();
      inwardDirs.push(inward);
    }

    // Flush, low-profile crewneck rib sweep (~60% inward, ~32% gentle rise) so the collar forms
    // a round U-band in Front view AND sits sleek & flush without a tall back fin in Side view!
    const ribT = 0.0026;
    const ribW = collarRibH;
    const profile: Array<{ inOff: number; upOff: number; proud: number; vTex: number; ao: number }> = [];
    const outerSteps = Math.max(4, Math.floor(NcollarRing * 0.4));
    const crestSteps = Math.max(4, Math.floor(NcollarRing * 0.32));
    const innerSteps = Math.max(3, NcollarRing - outerSteps - crestSteps);

    profile.push({ inOff: -0.0022, upOff: -0.0022, proud: -0.0008, vTex: 0, ao: 0.84 });
    for (let s = 0; s <= outerSteps; s++) {
      const f = s / outerSteps;
      const inOff = f * ribW * 0.6;
      const upOff = f * ribW * 0.32;
      const proud = 0.0011 + Math.sin(f * Math.PI) * 0.0006;
      profile.push({ inOff, upOff, proud, vTex: f * 0.46, ao: lerp(0.92, 1.0, f) });
    }
    const tipIn = ribW * 0.6;
    const tipUp = ribW * 0.32;
    for (let s = 1; s <= crestSteps; s++) {
      const ang = (s / crestSteps) * Math.PI;
      const inOff = tipIn + Math.sin(ang) * (ribT * 0.52);
      const upOff = tipUp + Math.sin(ang) * (ribT * 0.34) - (1 - Math.cos(ang)) * (ribT * 0.36);
      const proud = Math.cos(ang) * 0.0011;
      profile.push({
        inOff,
        upOff,
        proud,
        vTex: 0.46 + (s / crestSteps) * 0.14,
        ao: lerp(1.0, 0.9, s / crestSteps),
      });
    }
    for (let s = 1; s <= innerSteps; s++) {
      const f = s / innerSteps;
      const inOff = lerp(tipIn, 0.002, f);
      const upOff = lerp(tipUp - ribT * 0.72, -0.005, f);
      const proud = -0.0018;
      profile.push({ inOff, upOff, proud, vTex: 0.6 + f * 0.4, ao: lerp(0.88, 0.68, f) });
    }

    const P = profile.length;
    const colsCollar = K + 1;
    const positions = new Float32Array(P * colsCollar * 3);
    const uvs = new Float32Array(P * colsCollar * 2);
    const colors = new Float32Array(P * colsCollar * 3);

    const arcU = new Float32Array(colsCollar);
    for (let k = 1; k <= K; k++) {
      arcU[k] = arcU[k - 1] + loop[k % K].distanceTo(loop[(k - 1) % K]);
    }
    const totalArc = Math.max(0.1, arcU[K]);

    for (let pIdx = 0; pIdx < P; pIdx++) {
      const pr = profile[pIdx];
      for (let kCol = 0; kCol < colsCollar; kCol++) {
        const k = kCol % K;
        const base = loop[k];
        const inward = inwardDirs[k];
        const sideFactor = clamp(Math.abs(base.x) / Math.max(0.04, neckHalfX), 0, 1);
        const riseScale = lerp(1.0, 0.72, Math.pow(sideFactor, 1.8));
        const inScale = lerp(1.0, 0.96, sideFactor);

        const px = base.x + inward.x * (pr.inOff * inScale - pr.proud);
        const py = base.y + pr.upOff * riseScale + pr.proud * 0.4;
        const pz = base.z + inward.z * (pr.inOff * inScale - pr.proud);

        const idx = pIdx * colsCollar + kCol;
        positions[idx * 3] = px;
        positions[idx * 3 + 1] = py;
        positions[idx * 3 + 2] = pz;

        uvs[idx * 2] = (arcU[kCol] / totalArc) * 3.0;
        uvs[idx * 2 + 1] = pr.vTex;

        colors[idx * 3] = pr.ao;
        colors[idx * 3 + 1] = pr.ao;
        colors[idx * 3 + 2] = pr.ao;
      }
    }

    const indices: number[] = [];
    const sampleA = new THREE.Vector3(
      positions[2 * colsCollar * 3],
      positions[2 * colsCollar * 3 + 1],
      positions[2 * colsCollar * 3 + 2],
    );
    const sampleB = new THREE.Vector3(
      positions[(2 * colsCollar + 1) * 3],
      positions[(2 * colsCollar + 1) * 3 + 1],
      positions[(2 * colsCollar + 1) * 3 + 2],
    );
    const sampleD = new THREE.Vector3(
      positions[3 * colsCollar * 3],
      positions[3 * colsCollar * 3 + 1],
      positions[3 * colsCollar * 3 + 2],
    );
    const testNorm = new THREE.Vector3()
      .subVectors(sampleB, sampleA)
      .cross(new THREE.Vector3().subVectors(sampleD, sampleA));
    const expectedOut = new THREE.Vector3(
      -inwardDirs[0].x * 0.45,
      0.89,
      -inwardDirs[0].z * 0.45,
    );
    const flipWinding = testNorm.dot(expectedOut) < 0;

    for (let pIdx = 0; pIdx < P - 1; pIdx++) {
      for (let kCol = 0; kCol < K; kCol++) {
        const a = pIdx * colsCollar + kCol;
        const b = pIdx * colsCollar + (kCol + 1);
        const c = (pIdx + 1) * colsCollar + (kCol + 1);
        const d = (pIdx + 1) * colsCollar + kCol;
        if (!flipWinding) {
          indices.push(a, b, c, a, c, d);
        } else {
          indices.push(a, c, b, a, d, c);
        }
      }
    }

    const collarGeo = createGridGeometry({
      positions,
      uvs,
      colors,
      indices,
      cols: colsCollar,
      rows: P,
    });

    const backIndices: number[] = [];
    for (let k = 0; k < K; k++) {
      if (isBackFlags[k]) backIndices.push(k);
    }
    const tapeCount = backIndices.length;
    const tapePos = new Float32Array(tapeCount * 2 * 3);
    const tapeUv = new Float32Array(tapeCount * 2 * 2);
    const tapeIdx: number[] = [];
    const tapeH = 0.0085;
    for (let t = 0; t < tapeCount; t++) {
      const k = backIndices[t];
      const base = loop[k];
      const inward = inwardDirs[k];
      const topP = base.clone().addScaledVector(inward, 0.0036).add(new THREE.Vector3(0, -0.001, 0));
      const botP = base.clone().addScaledVector(inward, 0.0042).add(new THREE.Vector3(0, -0.001 - tapeH, 0));
      const o0 = t * 2;
      const o1 = o0 + 1;
      tapePos[o0 * 3] = topP.x;
      tapePos[o0 * 3 + 1] = topP.y;
      tapePos[o0 * 3 + 2] = topP.z;
      tapePos[o1 * 3] = botP.x;
      tapePos[o1 * 3 + 1] = botP.y;
      tapePos[o1 * 3 + 2] = botP.z;
      const u = t / Math.max(1, tapeCount - 1);
      tapeUv[o0 * 2] = u;
      tapeUv[o0 * 2 + 1] = 0;
      tapeUv[o1 * 2] = u;
      tapeUv[o1 * 2 + 1] = 1;
      if (t < tapeCount - 1) {
        tapeIdx.push(o0, o1, o1 + 2, o0, o1 + 2, o0 + 2);
      }
    }
    const tapeGeo = new THREE.BufferGeometry();
    tapeGeo.setAttribute('position', new THREE.BufferAttribute(tapePos, 3));
    tapeGeo.setAttribute('uv', new THREE.BufferAttribute(tapeUv, 2));
    tapeGeo.setIndex(tapeIdx);
    tapeGeo.computeVertexNormals();

    const lCols = 10;
    const lRows = 6;
    const labelW = 0.046;
    const labelH = 0.026;
    const labelPos = new Float32Array((lCols + 1) * (lRows + 1) * 3);
    const labelUv = new Float32Array((lCols + 1) * (lRows + 1) * 2);
    const labelIdx: number[] = [];

    const backNeckCenter = back.displacedPts[Nv * cols + Math.floor(Nu / 2)];
    const labelTopY = backNeckCenter.y - 0.009;
    const labelBackZ = backNeckCenter.z + 0.0052;

    for (let r = 0; r <= lRows; r++) {
      const vf = r / lRows;
      for (let c = 0; c <= lCols; c++) {
        const uf = c / lCols;
        const x = (uf - 0.5) * labelW;
        const curveZ = labelBackZ + Math.pow(x / Math.max(0.05, neckHalfX), 2) * 0.011 - vf * 0.0015;
        const y = labelTopY - vf * labelH;
        const idx = r * (lCols + 1) + c;
        labelPos[idx * 3] = x;
        labelPos[idx * 3 + 1] = y;
        labelPos[idx * 3 + 2] = curveZ;
        labelUv[idx * 2] = uf;
        labelUv[idx * 2 + 1] = 1 - vf;
      }
    }
    for (let r = 0; r < lRows; r++) {
      for (let c = 0; c < lCols; c++) {
        const a = r * (lCols + 1) + c;
        const b = a + 1;
        const cc = a + (lCols + 1) + 1;
        const d = a + (lCols + 1);
        labelIdx.push(a, d, cc, a, cc, b);
      }
    }
    const labelGeo = new THREE.BufferGeometry();
    labelGeo.setAttribute('position', new THREE.BufferAttribute(labelPos, 3));
    labelGeo.setAttribute('uv', new THREE.BufferAttribute(labelUv, 2));
    labelGeo.setIndex(labelIdx);
    labelGeo.computeVertexNormals();

    return { collarGeo, tapeGeo, labelGeo };
  };

  const collarDetails = buildCollarAndNeckDetails();

  // --- Poke-Proof Ghost-Mannequin Interior Torso Shell + Rounded Bottom Hem Lip ---
  // Strictly clamps `frontInner.z >= midZ + 0.8 mm` and `backInner.z <= midZ - 0.8 mm` and tapers
  // thickness near sealed shoulder/side seams so interior cotton NEVER pokes through outer shoulders!
  const buildInteriorShell = (
    panel: typeof front,
    oppositePanel: typeof back,
    faceSign: 1 | -1,
  ): THREE.BufferGeometry => {
    const cols = Nu + 1;
    const rows = Nv + 1;
    const count = cols * rows;
    const positions = new Float32Array(count * 3);
    const uvs = new Float32Array(count * 2);
    const colors = new Float32Array(count * 3);
    const baseWallT = 0.0022;

    const outerPos = panel.geo.getAttribute('position') as THREE.BufferAttribute;
    const oppPos = oppositePanel.geo.getAttribute('position') as THREE.BufferAttribute;
    const outerNorm = panel.geo.getAttribute('normal') as THREE.BufferAttribute;

    for (let j = 0; j < rows; j++) {
      const v = j / Nv;
      const neckVisBoost = faceSign < 0 ? smoothstep(0.64, 0.96, v) * 0.34 : smoothstep(0.76, 0.98, v) * 0.14;
      const hemVisBoost = smoothstep(0.16, 0.0, v) * 0.24;
      const baseAO = clamp(0.46 + neckVisBoost + hemVisBoost, 0.42, 0.88);

      for (let i = 0; i < cols; i++) {
        const idx = j * cols + i;
        const absU = Math.abs((i / Nu) * 2 - 1);
        // Taper offset near sealed shoulder seam & lateral seams
        const shoulderSeamDamp =
          absU >= neckU ? 1 - 0.72 * smoothstep(Nv - 4, Nv, j) : 1.0;
        const sideSeamDamp = 1 - 0.55 * smoothstep(0.9, 1.0, absU);
        const wallT = baseWallT * shoulderSeamDamp * sideSeamDamp;

        const ox = outerPos.getX(idx);
        const oy = outerPos.getY(idx);
        const oz = outerPos.getZ(idx);
        const oppZ = oppPos.getZ(idx);
        const midZ = (oz + oppZ) * 0.5;

        const px = ox - outerNorm.getX(idx) * wallT;
        const py = oy - outerNorm.getY(idx) * wallT - (j === Nv && absU >= neckU ? 0.0018 : 0);
        let pz = oz - outerNorm.getZ(idx) * wallT;

        // Guarantee interior surface stays strictly on its own side of the garment mid-plane!
        if (faceSign > 0) {
          pz = Math.max(midZ + 0.0006, Math.min(oz - 0.0004, pz));
        } else {
          pz = Math.min(midZ - 0.0006, Math.max(oz + 0.0004, pz));
        }

        positions[idx * 3] = px;
        positions[idx * 3 + 1] = py;
        positions[idx * 3 + 2] = pz;
        uvs[idx * 2] = i / Nu;
        uvs[idx * 2 + 1] = v;
        colors[idx * 3] = baseAO;
        colors[idx * 3 + 1] = baseAO;
        colors[idx * 3 + 2] = baseAO;
      }
    }

    const indices: number[] = [];
    for (let j = 0; j < Nv; j++) {
      for (let i = 0; i < Nu; i++) {
        const a = j * cols + i;
        const b = j * cols + (i + 1);
        const c = (j + 1) * cols + (i + 1);
        const d = (j + 1) * cols + i;
        if (faceSign > 0) {
          indices.push(a, c, b, a, d, c);
        } else {
          indices.push(a, b, c, a, c, d);
        }
      }
    }
    return createGridGeometry({ positions, uvs, colors, indices, cols, rows });
  };

  const frontInnerGeo = buildInteriorShell(front, back, 1);
  const backInnerGeo = buildInteriorShell(back, front, -1);

  const buildHemReturnLip = (): THREE.BufferGeometry => {
    const outerLoop: THREE.Vector3[] = [];
    const innerLoop: THREE.Vector3[] = [];
    const fOut = front.geo.getAttribute('position') as THREE.BufferAttribute;
    const fIn = frontInnerGeo.getAttribute('position') as THREE.BufferAttribute;
    const bOut = back.geo.getAttribute('position') as THREE.BufferAttribute;
    const bIn = backInnerGeo.getAttribute('position') as THREE.BufferAttribute;

    for (let i = 0; i <= Nu; i++) {
      outerLoop.push(new THREE.Vector3(fOut.getX(i), fOut.getY(i), fOut.getZ(i)));
      innerLoop.push(new THREE.Vector3(fIn.getX(i), fIn.getY(i), fIn.getZ(i)));
    }
    for (let i = Nu - 1; i > 0; i--) {
      outerLoop.push(new THREE.Vector3(bOut.getX(i), bOut.getY(i), bOut.getZ(i)));
      innerLoop.push(new THREE.Vector3(bIn.getX(i), bIn.getY(i), bIn.getZ(i)));
    }

    const M = outerLoop.length;
    const segs = 4;
    const rowCols = M + 1;
    const positions = new Float32Array((segs + 1) * rowCols * 3);
    const uvs = new Float32Array((segs + 1) * rowCols * 2);
    const colors = new Float32Array((segs + 1) * rowCols * 3);

    for (let s = 0; s <= segs; s++) {
      const f = s / segs;
      const drop = Math.sin(f * Math.PI) * 0.0013;
      const ao = lerp(0.93, 0.72, f);
      for (let kCol = 0; kCol < rowCols; kCol++) {
        const k = kCol % M;
        const p = outerLoop[k].clone().lerp(innerLoop[k], f);
        p.y -= drop;
        const idx = s * rowCols + kCol;
        positions[idx * 3] = p.x;
        positions[idx * 3 + 1] = p.y;
        positions[idx * 3 + 2] = p.z;
        uvs[idx * 2] = kCol / M;
        uvs[idx * 2 + 1] = f;
        colors[idx * 3] = ao;
        colors[idx * 3 + 1] = ao;
        colors[idx * 3 + 2] = ao;
      }
    }

    const indices: number[] = [];
    for (let s = 0; s < segs; s++) {
      for (let kCol = 0; kCol < M; kCol++) {
        const a = s * rowCols + kCol;
        const b = a + 1;
        const c = a + rowCols + 1;
        const d = a + rowCols;
        indices.push(a, c, b, a, d, c);
      }
    }
    return createGridGeometry({ positions, uvs, colors, indices, cols: rowCols, rows: segs + 1 });
  };

  const hemLipGeo = buildHemReturnLip();

  // --- Assemble Final Three.js Scene Hierarchy ---
  const addMesh = (
    name: string,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    opts?: { zoneId?: GarmentPrintZoneId; castShadow?: boolean; receiveShadow?: boolean },
  ): THREE.Mesh => {
    ownedGeos.push(geo);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = name;
    mesh.castShadow = opts?.castShadow ?? true;
    mesh.receiveShadow = opts?.receiveShadow ?? true;
    if (opts?.zoneId) {
      mesh.userData.apparelZoneId = opts.zoneId;
      zoneMeshes.set(opts.zoneId, mesh);
    }
    root.add(mesh);
    allMeshes.push(mesh);
    return mesh;
  };

  addMesh('tshirt-front', front.geo, materials.outer, { zoneId: 'front' });
  addMesh('tshirt-back', back.geo, materials.outer, { zoneId: 'back' });
  addMesh('tshirt-left-sleeve', leftSleeve.outerGeo, materials.outer, { zoneId: 'left-sleeve' });
  addMesh('tshirt-right-sleeve', rightSleeve.outerGeo, materials.outer, { zoneId: 'right-sleeve' });

  addMesh('tshirt-collar-rib', collarDetails.collarGeo, materials.collar);
  addMesh('tshirt-interior-front', frontInnerGeo, materials.interior, { castShadow: false });
  addMesh('tshirt-interior-back', backInnerGeo, materials.interior, { castShadow: false });
  addMesh('tshirt-hem-lip', hemLipGeo, materials.interior, { castShadow: false });
  addMesh('tshirt-left-sleeve-interior', leftSleeve.innerGeo, materials.interior, { castShadow: false });
  addMesh('tshirt-right-sleeve-interior', rightSleeve.innerGeo, materials.interior, { castShadow: false });
  addMesh('tshirt-left-cuff-lip', leftSleeve.cuffLipGeo, materials.interior, { castShadow: false });
  addMesh('tshirt-right-cuff-lip', rightSleeve.cuffLipGeo, materials.interior, { castShadow: false });
  addMesh('tshirt-neck-tape', collarDetails.tapeGeo, materials.neckTape, { castShadow: false });

  const neckLabelMesh = addMesh('tshirt-neck-label', collarDetails.labelGeo, materials.neckLabel, {
    castShadow: false,
  });
  neckLabelMesh.visible = params.showNeckLabel;

  root.updateMatrixWorld(true);
  const rawBounds = new THREE.Box3();
  for (const m of allMeshes) {
    m.geometry.computeBoundingBox();
    if (m.geometry.boundingBox) rawBounds.union(m.geometry.boundingBox);
  }
  const centerX = (rawBounds.min.x + rawBounds.max.x) * 0.5;
  const centerZ = 0;
  const shiftY = GARMENT_FLOOR_HOVER_M - rawBounds.min.y;

  for (const m of allMeshes) {
    m.position.set(-centerX, shiftY, -centerZ);
  }
  root.updateMatrixWorld(true);

  const bounds = rawBounds
    .clone()
    .translate(new THREE.Vector3(-centerX, shiftY, -centerZ));
  bounds.min.y = 0;

  const dimAnchors: TShirt3DDimensionAnchors = {
    minX: bounds.min.x,
    maxX: bounds.max.x,
    minY: GARMENT_FLOOR_HOVER_M,
    maxY: bounds.max.y,
    maxZ: bounds.max.z,
    chestY: yArmpit + shiftY - 0.025,
    chestHalfX: armpitHalfX,
    shoulderY: yShoulderTip + shiftY,
    shoulderHalfX,
    sleeveStart: leftSleeve.topStart.clone().add(new THREE.Vector3(-centerX, shiftY, -centerZ)),
    sleeveEnd: leftSleeve.topEnd.clone().add(new THREE.Vector3(-centerX, shiftY, -centerZ)),
  };

  const dimensionOverlay = createGarmentDimensionOverlay3D();
  dimensionOverlay.update(dimAnchors, params, {
    visible: params.showDimensions,
    highlight: null,
  });
  root.add(dimensionOverlay.group);

  let currentHighlight: GarmentPartGroup | null = null;

  return {
    root,
    zoneMeshes,
    allMeshes,
    bounds,
    dimensionOverlay,
    setHighlightPart(part) {
      currentHighlight = part;
      if (params.showDimensions || part !== null) {
        dimensionOverlay.update(dimAnchors, params, {
          visible: params.showDimensions || part !== null,
          highlight: part,
        });
      } else {
        dimensionOverlay.update(dimAnchors, params, {
          visible: false,
          highlight: null,
        });
      }
    },
    setDimensionsVisible(visible) {
      dimensionOverlay.update(dimAnchors, params, {
        visible: visible || currentHighlight !== null,
        highlight: currentHighlight,
      });
    },
    dispose() {
      dimensionOverlay.dispose();
      for (const g of ownedGeos) g.dispose();
      ownedGeos.length = 0;
    },
  };
}
