import * as THREE from 'three';
import {
  computePaperCupLabelMetrics,
  computePaperCupSleeveMetrics,
  getPaperCupBaseSpec,
  getPaperCupSpec,
  PAPER_CUP_LID_HOLE_PROFILES,
  type PaperCupSizeSpec,
  type PaperCupStyleId,
} from './paper-cups';

export const CUP_LID_HOLE_SIZE_MIN = 0.15;
export const CUP_LID_HOLE_SIZE_MAX = 1.4;
export const CUP_LID_HOLE_SIZE_DEFAULT = 1;

interface CupLidHoleMorphCache {
  basePositions: Float32Array;
  sXZ: number;
  yTopMm: number;
  style: PaperCupStyleId;
  appliedHoleSize: number;
}

interface CupBodyRimCache {
  tuckedPositions: Float32Array;
  tuckedNormals: Float32Array;
  openPositions: Float32Array;
  openNormals: Float32Array;
  appliedLidVisible: boolean;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / Math.max(1e-6, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function getMeshMaterialName(mesh: THREE.Mesh): string {
  const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
  return (mat?.name || mesh.name || '').trim();
}

/**
 * Deterministically morphs a freshly parsed base `paper-cup*.glb` (12 oz reference)
 * to any of the 10 target paper coffee cup capacities while keeping:
 * - exact target top/bottom diameters & height in meters,
 * - undistorted rolled rim & recessed bottom foot thicknesses,
 * - properly scaled & seated plastic sip lid,
 * - exact 1:1 isometric conical fan UVs matching `/assets/dielines/cup-paper-*oz.svg`.
 */
export function morphPaperCupScene(root: THREE.Object3D, modelIdOrSpec: string | PaperCupSizeSpec): boolean {
  const spec = typeof modelIdOrSpec === 'string' ? getPaperCupSpec(modelIdOrSpec) : modelIdOrSpec;
  if (!spec) return false;

  const base = getPaperCupBaseSpec(spec.style);
  const baseRTop = base.topDiameterMm / 2;
  const baseRBot = base.bottomDiameterMm / 2;
  const target = computePaperCupLabelMetrics(spec);

  const cosBeta = target.hLabel / target.slant;
  const sinBeta = -(target.rLabelTop - target.rLabelBot) / target.slant;
  const rimScale = clamp(target.rTop / baseRTop, 0.78, 1.05);
  const baseYRange = base.labelTopMm - base.labelBottomMm;
  const lidPivotY = base.heightMm / 1000;
  const targetRimY = spec.heightMm / 1000;

  let morphedAny = false;

  root.traverse((node) => {
    if (!(node instanceof THREE.Mesh) || !node.geometry) return;
    const partName = getMeshMaterialName(node);
    const geom = node.geometry;
    const posAttr = geom.getAttribute('position');
    if (!posAttr) return;

    if (partName === 'CupLabel') {
      const normAttr = geom.getAttribute('normal');
      const uvAttr = geom.getAttribute('uv');
      for (let i = 0; i < posAttr.count; i++) {
        const x = posAttr.getX(i);
        const yMm = posAttr.getY(i) * 1000;
        const z = posAttr.getZ(i);
        const t = clamp((yMm - base.labelBottomMm) / baseYRange, 0, 1);

        let phi = Math.atan2(x, z);
        if (uvAttr && Math.abs(Math.abs(phi) - Math.PI) < 0.01) {
          phi = uvAttr.getX(i) < 0.5 ? -Math.PI : Math.PI;
        }
        const sinP = Math.sin(phi);
        const cosP = Math.cos(phi);

        const nextYMm = target.labelBottomMm + t * target.hLabel;
        const nextRMm = target.rLabelBot + t * (target.rLabelTop - target.rLabelBot);
        const nextR = nextRMm / 1000;
        posAttr.setXYZ(i, nextR * sinP, nextYMm / 1000, nextR * cosP);

        if (normAttr) {
          normAttr.setXYZ(i, cosBeta * sinP, sinBeta, cosBeta * cosP);
        }
        if (uvAttr) {
          const rCone = target.rIn + t * target.slant;
          const psi = (phi / (2 * Math.PI)) * target.theta;
          const xSvg = target.frameWidthMm / 2 + rCone * Math.sin(psi);
          const ySvg = target.rOut + target.topPadMm - rCone * Math.cos(psi);
          uvAttr.setXY(i, xSvg / target.frameWidthMm, ySvg / target.frameHeightMm);
        }
      }
      posAttr.needsUpdate = true;
      if (normAttr) normAttr.needsUpdate = true;
      if (uvAttr) uvAttr.needsUpdate = true;
      geom.computeBoundingBox();
      geom.computeBoundingSphere();
      morphedAny = true;
      return;
    }

    if (partName === 'CupBody') {
      const baseInnerWallBottom = 9.0;
      const baseInnerWallTop = base.heightMm - 6.0;
      const targetInnerWallTop = Math.max(12.0, spec.heightMm - 6.0 * rimScale);
      const rScaleBot = target.rBottom / baseRBot;
      const rScaleTop = target.rTop / baseRTop;
      const baseFootY = Math.min(base.labelBottomMm, 2.0);
      const footScaleY = target.labelBottomMm / baseFootY;

      for (let i = 0; i < posAttr.count; i++) {
        const x = posAttr.getX(i);
        const yMm = posAttr.getY(i) * 1000;
        const z = posAttr.getZ(i);
        const rMm = Math.hypot(x, z) * 1000;
        const invR = rMm > 1e-5 ? 1 / (rMm / 1000) : 0;
        const dirX = x * invR;
        const dirZ = z * invR;

        let nextRMm = rMm;
        let nextYMm = yMm;

        if (yMm >= base.labelTopMm - 0.15) {
          const dy = yMm - base.heightMm;
          const dr = rMm - baseRTop;
          nextYMm = spec.heightMm + dy * rimScale;
          nextRMm = target.rTop + dr * rimScale;
        } else if (yMm <= 9.5) {
          nextRMm = rMm * rScaleBot;
          if (yMm <= baseFootY + 0.05 && rMm > baseRBot - 1.5) {
            nextYMm = yMm * footScaleY;
          } else {
            nextYMm = Math.min(yMm, spec.heightMm * 0.16);
          }
        } else {
          const u = clamp((yMm - baseInnerWallBottom) / Math.max(1, baseInnerWallTop - baseInnerWallBottom), 0, 1);
          nextYMm = baseInnerWallBottom + u * (targetInnerWallTop - baseInnerWallBottom);
          const radialScale = rScaleBot + u * (rScaleTop - rScaleBot);
          nextRMm = rMm * radialScale;
        }

        const nextR = Math.max(0, nextRMm) / 1000;
        posAttr.setXYZ(i, dirX * nextR, nextYMm / 1000, dirZ * nextR);
      }
      posAttr.needsUpdate = true;
      geom.computeVertexNormals();
      const normAttr = geom.getAttribute('normal');
      if (normAttr) {
        const tuckedPositions = new Float32Array(posAttr.array as ArrayLike<number>);
        const tuckedNormals = new Float32Array(normAttr.array as ArrayLike<number>);
        const openPositions = new Float32Array(tuckedPositions);
        const tuckedRimCenterR = target.rTop - (spec.style === 'ergo' ? 1.6 : 1.1) * rimScale;
        const tuckedRimCenterY = spec.heightMm - (spec.style === 'ergo' ? 1.95 : 2.15) * rimScale;
        const rimCutoffY = spec.heightMm - 3.5 * rimScale;
        const openRimR = 1.55 * rimScale;
        const openRimCenterR = target.rTop - 0.35 * rimScale;
        const openRimCenterY = spec.heightMm - openRimR;

        for (let i = 0; i < posAttr.count; i++) {
          const bx = tuckedPositions[i * 3];
          const byMm = tuckedPositions[i * 3 + 1] * 1000;
          const bz = tuckedPositions[i * 3 + 2];
          if (byMm < rimCutoffY) continue;
          const rMm = Math.hypot(bx, bz) * 1000;
          if (rMm <= 1e-5) continue;
          const invR = 1 / (rMm / 1000);
          const angle = Math.atan2(byMm - tuckedRimCenterY, rMm - tuckedRimCenterR);
          const nextRMm = openRimCenterR + Math.cos(angle) * openRimR;
          const nextYMm = openRimCenterY + Math.sin(angle) * openRimR;
          const nextR = Math.max(0, nextRMm) / 1000;
          openPositions[i * 3] = bx * invR * nextR;
          openPositions[i * 3 + 1] = nextYMm / 1000;
          openPositions[i * 3 + 2] = bz * invR * nextR;
        }

        (posAttr.array as Float32Array).set(openPositions);
        posAttr.needsUpdate = true;
        geom.computeVertexNormals();
        const openNormals = new Float32Array(normAttr.array as ArrayLike<number>);

        (posAttr.array as Float32Array).set(tuckedPositions);
        (normAttr.array as Float32Array).set(tuckedNormals);
        posAttr.needsUpdate = true;
        normAttr.needsUpdate = true;
        node.userData.cupBodyRimCache = {
          tuckedPositions,
          tuckedNormals,
          openPositions,
          openNormals,
          appliedLidVisible: true,
        } satisfies CupBodyRimCache;
      }
      geom.computeBoundingBox();
      geom.computeBoundingSphere();
      morphedAny = true;
      return;
    }

    if (partName === 'CupLid') {
      const sXZ = target.sXZ;
      const sY = target.sY;
      const invSXZ = 1 / sXZ;
      const invSY = 1 / sY;
      const normAttr = geom.getAttribute('normal');
      let maxYMm = -Infinity;
      for (let i = 0; i < posAttr.count; i++) {
        const x = posAttr.getX(i);
        const y = posAttr.getY(i);
        const z = posAttr.getZ(i);
        const nextY = targetRimY + (y - lidPivotY) * sY;
        if (nextY * 1000 > maxYMm) maxYMm = nextY * 1000;
        posAttr.setXYZ(i, x * sXZ, nextY, z * sXZ);
        if (normAttr) {
          const nx = normAttr.getX(i) * invSXZ;
          const ny = normAttr.getY(i) * invSY;
          const nz = normAttr.getZ(i) * invSXZ;
          const len = Math.hypot(nx, ny, nz) || 1;
          normAttr.setXYZ(i, nx / len, ny / len, nz / len);
        }
      }
      posAttr.needsUpdate = true;
      if (normAttr) normAttr.needsUpdate = true;
      node.userData.cupLidHoleMorph = {
        basePositions: new Float32Array(posAttr.array as ArrayLike<number>),
        sXZ,
        yTopMm: maxYMm,
        style: spec.style,
        appliedHoleSize: CUP_LID_HOLE_SIZE_DEFAULT,
      } satisfies CupLidHoleMorphCache;
      geom.computeBoundingBox();
      geom.computeBoundingSphere();
      morphedAny = true;
      return;
    }

    if (partName === 'CupSleeve') {
      const baseSleeve = computePaperCupSleeveMetrics(base);
      const targetSleeve = computePaperCupSleeveMetrics(spec);
      const sleeveCosBeta = targetSleeve.hPrint / targetSleeve.slant;
      const sleeveSinBeta = -(targetSleeve.rPrintTop - targetSleeve.rPrintBot) / targetSleeve.slant;
      const normAttr = geom.getAttribute('normal');
      const uvAttr = geom.getAttribute('uv');
      for (let i = 0; i < posAttr.count; i++) {
        const x = posAttr.getX(i);
        const yMm = posAttr.getY(i) * 1000;
        const z = posAttr.getZ(i);
        const t = clamp((yMm - baseSleeve.yBotPrint) / Math.max(1e-4, baseSleeve.hPrint), 0, 1);

        let phi = Math.atan2(x, z);
        if (uvAttr && Math.abs(Math.abs(phi) - Math.PI) < 0.01) {
          phi = uvAttr.getX(i) < 0.5 ? -Math.PI : Math.PI;
        }
        const sinP = Math.sin(phi);
        const cosP = Math.cos(phi);

        const nextYMm = targetSleeve.yBotPrint + t * targetSleeve.hPrint;
        const nextRMm = targetSleeve.rPrintBot + t * (targetSleeve.rPrintTop - targetSleeve.rPrintBot);
        const nextR = nextRMm / 1000;
        posAttr.setXYZ(i, nextR * sinP, nextYMm / 1000, nextR * cosP);

        if (normAttr) {
          normAttr.setXYZ(i, sleeveCosBeta * sinP, sleeveSinBeta, sleeveCosBeta * cosP);
        }
        if (uvAttr) {
          const rCone = targetSleeve.rIn + t * targetSleeve.slant;
          const psi = (phi / (2 * Math.PI)) * targetSleeve.theta;
          const xSvg = targetSleeve.frameWidthMm / 2 + rCone * Math.sin(psi);
          const ySvg = targetSleeve.rOut + targetSleeve.topPadMm - rCone * Math.cos(psi);
          uvAttr.setXY(i, xSvg / targetSleeve.frameWidthMm, ySvg / targetSleeve.frameHeightMm);
        }
      }
      posAttr.needsUpdate = true;
      if (normAttr) normAttr.needsUpdate = true;
      if (uvAttr) uvAttr.needsUpdate = true;
      geom.computeBoundingBox();
      geom.computeBoundingSphere();
      morphedAny = true;
      return;
    }

    if (partName === 'CupSleeveEdge') {
      const baseSleeve = computePaperCupSleeveMetrics(base);
      const targetSleeve = computePaperCupSleeveMetrics(spec);
      const baseRAtY = (y: number) => baseRBot + (baseRTop - baseRBot) * (y / base.heightMm);
      const targetRAtY = (y: number) => target.rBottom + (target.rTop - target.rBottom) * (y / spec.heightMm);
      for (let i = 0; i < posAttr.count; i++) {
        const x = posAttr.getX(i);
        const yMm = posAttr.getY(i) * 1000;
        const z = posAttr.getZ(i);
        const rMm = Math.hypot(x, z) * 1000;
        const invR = rMm > 1e-5 ? 1 / (rMm / 1000) : 0;
        const dR = rMm - baseRAtY(yMm);

        let nextYMm: number;
        if (yMm >= baseSleeve.yTopPrint - 0.02) {
          nextYMm = targetSleeve.sleeveTopMm + (yMm - baseSleeve.sleeveTopMm);
        } else if (yMm <= baseSleeve.yBotPrint + 0.02) {
          nextYMm = targetSleeve.sleeveBottomMm + (yMm - baseSleeve.sleeveBottomMm);
        } else {
          const u = clamp((yMm - baseSleeve.yBotPrint) / Math.max(1e-4, baseSleeve.hPrint), 0, 1);
          nextYMm = targetSleeve.yBotPrint + u * targetSleeve.hPrint;
        }
        const nextRMm = Math.max(0, targetRAtY(nextYMm) + dR);
        const nextR = nextRMm / 1000;
        posAttr.setXYZ(i, x * invR * nextR, nextYMm / 1000, z * invR * nextR);
      }
      posAttr.needsUpdate = true;
      geom.computeVertexNormals();
      geom.computeBoundingBox();
      geom.computeBoundingSphere();
      morphedAny = true;
    }
  });

  return morphedAny;
}

/**
 * Live-morphs the coffee lid sip-hole opening size (0.15x .. 1.40x) using a
 * smooth Cartesian-to-circle diffeomorphism tailored per lid style (`classic` & `ergo`).
 * Runs in <0.2ms on cached base vertices so dragging the slider updates at 60fps
 * without distorting outer or inner rim bevels on any of the 10 cup sizes.
 */
export function applyCupLidHoleSize(root: THREE.Object3D, rawHoleSize: number): boolean {
  const holeSize = clamp(
    Number.isFinite(rawHoleSize) ? rawHoleSize : CUP_LID_HOLE_SIZE_DEFAULT,
    CUP_LID_HOLE_SIZE_MIN,
    CUP_LID_HOLE_SIZE_MAX,
  );
  let updated = false;

  root.traverse((node) => {
    if (!(node instanceof THREE.Mesh) || !node.geometry) return;
    if (getMeshMaterialName(node) !== 'CupLid') return;
    const posAttr = node.geometry.getAttribute('position');
    if (!posAttr) return;

    let cache = node.userData.cupLidHoleMorph as CupLidHoleMorphCache | undefined;
    if (!cache) {
      let maxYMm = -Infinity;
      for (let i = 0; i < posAttr.count; i++) {
        const yMm = posAttr.getY(i) * 1000;
        if (yMm > maxYMm) maxYMm = yMm;
      }
      cache = {
        basePositions: new Float32Array(posAttr.array as ArrayLike<number>),
        sXZ: 1,
        yTopMm: maxYMm,
        style: 'classic',
        appliedHoleSize: CUP_LID_HOLE_SIZE_DEFAULT,
      };
      node.userData.cupLidHoleMorph = cache;
    }

    if (Math.abs(cache.appliedHoleSize - holeSize) < 1e-4) return;

    const src = cache.basePositions;
    const dst = posAttr.array as Float32Array;

    if (Math.abs(holeSize - 1) < 1e-4) {
      dst.set(src);
      cache.appliedHoleSize = 1;
      posAttr.needsUpdate = true;
      updated = true;
      return;
    }

    const prof = PAPER_CUP_LID_HOLE_PROFILES[cache.style];
    const sXZ = cache.sXZ || 1;
    const invSXZ = 1 / sXZ;
    const sY = 0.72 + 0.28 * sXZ;
    const {
      rOut: R_OUT,
      rIn: R_IN,
      rInCenterZ: R_IN_CZ,
      xHole: X_HOLE,
      xOuter: X_OUTER,
      zHoleIn: Z_H_IN,
      zHoleOut: Z_H_OUT,
      ySlopeZ: Y_SLOPE_Z,
      shelfDepthMm,
      cornerInsetMm,
      clearanceMm,
      growZFactor,
    } = prof;

    const Z_CENTER = (Z_H_IN + Z_H_OUT) * 0.5;
    const HALF_Z = (Z_H_OUT - Z_H_IN) * 0.5;
    const yShelfMinMm = cache.yTopMm - shelfDepthMm * sY;

    const sX = holeSize;
    const newXHole = X_HOLE * sX;
    const cornerX = Math.max(0, newXHole - cornerInsetMm);
    const maxCornerZOut = Math.sqrt(Math.max(0, (R_OUT - clearanceMm) ** 2 - cornerX ** 2));
    const maxCornerZIn = R_IN_CZ + Math.sqrt(Math.max(0, (R_IN + clearanceMm) ** 2 - cornerX ** 2));
    const maxScaleZ = Math.min((Z_CENTER - maxCornerZIn) / HALF_Z, (maxCornerZOut - Z_CENTER) / HALF_Z);
    const sZ = sX <= 1 ? sX : Math.min(maxScaleZ, 1 + (sX - 1) * growZFactor);
    const newZHIn = Z_CENTER - HALF_Z * sZ;
    const newZHOut = Z_CENTER + HALF_Z * sZ;

    for (let i = 0; i < src.length; i += 3) {
      const yMm = src[i + 1] * 1000;
      if (yMm < yShelfMinMm) {
        dst[i] = src[i];
        dst[i + 1] = src[i + 1];
        dst[i + 2] = src[i + 2];
        continue;
      }

      const xMm = src[i] * 1000 * invSXZ;
      const zMm = src[i + 2] * 1000 * invSXZ;
      const rOutDist = Math.hypot(xMm, zMm);
      const rInDist = Math.hypot(xMm, zMm - R_IN_CZ);
      const absX = Math.abs(xMm);

      if (zMm < 24 || rInDist <= R_IN || rOutDist >= R_OUT || absX >= X_OUTER) {
        dst[i] = src[i];
        dst[i + 1] = src[i + 1];
        dst[i + 2] = src[i + 2];
        continue;
      }

      let nextAbsX: number;
      if (absX <= X_HOLE) {
        nextAbsX = absX * sX;
      } else {
        const t = (absX - X_HOLE) / (X_OUTER - X_HOLE);
        nextAbsX = newXHole + t * (X_OUTER - newXHole);
      }
      const nextX = xMm < 0 ? -nextAbsX : nextAbsX;

      const zInOld = R_IN_CZ + Math.sqrt(Math.max(1, R_IN * R_IN - absX * absX));
      const zOutOld = Math.sqrt(Math.max(1, R_OUT * R_OUT - absX * absX));
      const zInNew = R_IN_CZ + Math.sqrt(Math.max(1, R_IN * R_IN - nextAbsX * nextAbsX));
      const zOutNew = Math.sqrt(Math.max(1, R_OUT * R_OUT - nextAbsX * nextAbsX));

      const wX = 1 - smoothstep(X_HOLE, X_OUTER, absX);
      const zFrac = clamp((zMm - zInOld) / Math.max(0.1, zOutOld - zInOld), 0, 1);
      const zCirc = zInNew + zFrac * (zOutNew - zInNew);

      const hInOld = Math.max(zInOld + 0.05, Z_H_IN);
      const hOutOld = Math.min(zOutOld - 0.05, Z_H_OUT);
      const hInNew = Math.max(zInNew + 0.05, newZHIn);
      const hOutNew = Math.min(zOutNew - 0.05, newZHOut);

      let zHole: number;
      if (zMm < hInOld) {
        const t = clamp((zMm - zInOld) / Math.max(0.05, hInOld - zInOld), 0, 1);
        zHole = zInNew + t * (hInNew - zInNew);
      } else if (zMm > hOutOld) {
        const t = clamp((zMm - hOutOld) / Math.max(0.05, zOutOld - hOutOld), 0, 1);
        zHole = hOutNew + t * (zOutNew - hOutNew);
      } else {
        const t = (zMm - hInOld) / Math.max(0.05, hOutOld - hInOld);
        zHole = hInNew + t * (hOutNew - hInNew);
      }

      const nextZ = zCirc + wX * (zHole - zCirc);
      const nextYMm = yMm + Y_SLOPE_Z * (nextZ - zMm) * sY;
      dst[i] = (nextX * sXZ) / 1000;
      dst[i + 1] = nextYMm / 1000;
      dst[i + 2] = (nextZ * sXZ) / 1000;
    }

    cache.appliedHoleSize = holeSize;
    posAttr.needsUpdate = true;
    updated = true;
  });

  return updated;
}

/**
 * Toggles the coffee-cup lid mesh visibility and simultaneously transitions the
 * paper cup's rolled top lip between its lid-seated (tucked, zero-clipping) profile
 * and a fuller open-cup rolled drinking rim when the lid is hidden.
 */
export function applyCupLidVisibility(root: THREE.Object3D, visible: boolean): boolean {
  const showLid = visible !== false;
  let foundLid = false;

  root.traverse((node) => {
    if (!(node instanceof THREE.Mesh) || !node.geometry) return;
    const partName = getMeshMaterialName(node);
    if (partName === 'CupLid') {
      node.visible = showLid;
      foundLid = true;
      return;
    }
    if (partName === 'CupBody') {
      const cache = node.userData.cupBodyRimCache as CupBodyRimCache | undefined;
      if (!cache || cache.appliedLidVisible === showLid) return;
      const posAttr = node.geometry.getAttribute('position');
      const normAttr = node.geometry.getAttribute('normal');
      if (posAttr && normAttr) {
        (posAttr.array as Float32Array).set(showLid ? cache.tuckedPositions : cache.openPositions);
        (normAttr.array as Float32Array).set(showLid ? cache.tuckedNormals : cache.openNormals);
        posAttr.needsUpdate = true;
        normAttr.needsUpdate = true;
        node.geometry.computeBoundingBox();
        node.geometry.computeBoundingSphere();
        cache.appliedLidVisible = showLid;
      }
    }
  });

  return foundLid;
}

/** Toggles visibility of the coffee-cup heat-insulating sleeve (`CupSleeve` + `CupSleeveEdge`). */
export function applyCupSleeveVisibility(root: THREE.Object3D, visible: boolean): boolean {
  const showSleeve = visible !== false;
  let foundSleeve = false;

  root.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    const partName = getMeshMaterialName(node);
    if (partName === 'CupSleeve' || partName === 'CupSleeveEdge') {
      node.visible = showSleeve;
      foundSleeve = true;
    }
  });

  return foundSleeve;
}
