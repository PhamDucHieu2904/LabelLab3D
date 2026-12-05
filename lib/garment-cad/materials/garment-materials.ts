import * as THREE from 'three';
import type { GarmentCADParams, GarmentFabricSpec, PieceMaterialRole } from '../core/types';
import { getGarmentFabricSpec } from '../core/grading';

export interface GarmentMaterialSuite {
  readonly body: THREE.MeshPhysicalMaterial;
  readonly sleeve: THREE.MeshPhysicalMaterial;
  readonly collarRib: THREE.MeshPhysicalMaterial;
  readonly interiorBody: THREE.MeshPhysicalMaterial;
  readonly interiorSleeve: THREE.MeshPhysicalMaterial;
  readonly interiorCollar: THREE.MeshPhysicalMaterial;
  readonly wireframe: THREE.MeshBasicMaterial;
  readonly seamLines: THREE.LineBasicMaterial;
  readonly mannequinDebug: THREE.MeshStandardMaterial;
  getMaterialForRole(role: PieceMaterialRole): THREE.MeshPhysicalMaterial;
  getInteriorMaterialForRole(role: PieceMaterialRole): THREE.MeshPhysicalMaterial;
  sync(params: GarmentCADParams, options?: { diagnosticPieceColors?: boolean; doubleSided?: boolean }): void;
  dispose(): void;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface WeaveMapPair {
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.DataTexture;
}

const sharedWeaveCache = new Map<string, WeaveMapPair>();

/**
 * Generate seamless tileable 256x256 micro-weave normal + roughness DataTextures
 * (including `sports-mesh` athletic birdseye dry-fit knit for Raglan sports jerseys!).
 */
function getSharedWeave(weave: GarmentFabricSpec['weave'] | 'rib'): WeaveMapPair {
  const existing = sharedWeaveCache.get(weave);
  if (existing) return existing;

  const size = 256;
  const rand = mulberry32(
    weave === 'rib'
      ? 20261301
      : weave === 'sports-mesh'
        ? 20261302
        : weave === 'pique'
          ? 20261303
          : weave === 'heavy-interlock'
            ? 20261304
            : 20261305,
  );
  const height = new Float32Array(size * size);
  const twoPi = Math.PI * 2;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const noise = (rand() - 0.5) * 0.16;
      let h = 0;
      if (weave === 'rib') {
        h = Math.cos(u * twoPi * 16) * 0.68 + Math.sin(v * twoPi * 44) * 0.14 + noise * 0.5;
      } else if (weave === 'sports-mesh') {
        // Athletic birdseye micro-pinhole dry-fit jersey knit
        const gx = ((u * 24) % 1) - 0.5;
        const gy = (((v * 24) + (Math.floor(u * 24) % 2) * 0.5) % 1) - 0.5;
        const pinhole = Math.exp(-(gx * gx + gy * gy) / 0.045);
        const fineWale = Math.cos(u * twoPi * 48) * 0.2;
        h = -pinhole * 0.72 + fineWale + noise * 0.4;
      } else if (weave === 'pique') {
        h = Math.sin((u + v) * twoPi * 18) * Math.sin((u - v) * twoPi * 18) * 0.68 + noise * 0.6;
      } else {
        const wF = weave === 'heavy-interlock' ? 28 : weave === 'light-jersey' ? 38 : 34;
        const cF = weave === 'heavy-interlock' ? 40 : 52;
        const chev = Math.abs(((u * wF) % 1) - 0.5) * 2;
        h = Math.cos(u * wF * twoPi) * 0.36 + Math.sin((v * cF + chev * 0.6) * twoPi) * 0.34 + noise * 0.7;
      }
      height[y * size + x] = h;
    }
  }

  const normData = new Uint8Array(size * size * 4);
  const roughData = new Uint8Array(size * size * 4);
  const strength = weave === 'rib' ? 2.4 : weave === 'sports-mesh' ? 2.0 : weave === 'pique' ? 2.1 : 1.5;

  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) & (size - 1);
    const yp = (y + 1) & (size - 1);
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) & (size - 1);
      const xp = (x + 1) & (size - 1);
      const dx = (height[y * size + xp] - height[y * size + xm]) * strength;
      const dy = (height[yp * size + x] - height[ym * size + x]) * strength;
      const inv = 1 / Math.hypot(dx, dy, 1);
      const o = (y * size + x) * 4;
      normData[o] = Math.round((-dx * inv * 0.5 + 0.5) * 255);
      normData[o + 1] = Math.round((-dy * inv * 0.5 + 0.5) * 255);
      normData[o + 2] = Math.round((inv * 0.5 + 0.5) * 255);
      normData[o + 3] = 255;

      const rByte = Math.max(185, Math.min(250, Math.round(228 - height[y * size + x] * 18)));
      roughData[o] = rByte;
      roughData[o + 1] = rByte;
      roughData[o + 2] = rByte;
      roughData[o + 3] = 255;
    }
  }

  const makeTex = (buf: Uint8Array) => {
    const tex = new THREE.DataTexture(buf, size, size, THREE.RGBAFormat);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return tex;
  };

  const pair = { normalMap: makeTex(normData), roughnessMap: makeTex(roughData) };
  sharedWeaveCache.set(weave, pair);
  return pair;
}

function sheenColorFor(hex: string): THREE.Color {
  return new THREE.Color(hex).lerp(new THREE.Color('#f7f4ee'), 0.42);
}

export function createGarmentMaterialSuite(initialParams: GarmentCADParams): GarmentMaterialSuite {
  const initialFabric = getGarmentFabricSpec(initialParams.fabricId);
  let activeWeave = initialFabric.weave;

  const cloneTiled = (src: THREE.DataTexture, rx: number, ry: number): THREE.DataTexture => {
    const t = src.clone();
    t.repeat.set(rx, ry);
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.needsUpdate = true;
    return t;
  };

  const baseWeave = getSharedWeave(activeWeave);
  const ribWeave = getSharedWeave('rib');
  let mainNormal = cloneTiled(baseWeave.normalMap, initialFabric.weaveRepeatPerMetre, initialFabric.weaveRepeatPerMetre);
  let mainRough = cloneTiled(baseWeave.roughnessMap, initialFabric.weaveRepeatPerMetre, initialFabric.weaveRepeatPerMetre);
  const ribNormal = cloneTiled(ribWeave.normalMap, 14, 2);
  const ribRough = cloneTiled(ribWeave.roughnessMap, 14, 2);

  const makeClothMat = (hex: string, normal: THREE.DataTexture, rough: THREE.DataTexture, nScale: number) =>
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(hex),
      vertexColors: true,
      roughness: initialFabric.roughness,
      metalness: 0.0,
      sheen: initialFabric.sheen,
      sheenRoughness: initialFabric.sheenRoughness,
      sheenColor: sheenColorFor(hex),
      normalMap: normal,
      normalScale: new THREE.Vector2(nScale, nScale),
      roughnessMap: rough,
      side: THREE.FrontSide,
    });

  const makeInteriorMat = (hex: string, normal: THREE.DataTexture, scale: number) =>
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(hex).multiplyScalar(0.84),
      vertexColors: true,
      roughness: 0.95,
      metalness: 0.0,
      sheen: 0.34,
      sheenRoughness: 0.84,
      sheenColor: sheenColorFor(hex),
      normalMap: normal,
      normalScale: new THREE.Vector2(scale, scale),
      side: THREE.FrontSide,
    });

  const sleeveInitHex = initialParams.contrastSleeves ? initialParams.sleeveColor : initialParams.baseColor;
  const collarInitHex = initialParams.contrastCollar ? initialParams.collarColor : initialParams.baseColor;

  const body = makeClothMat(initialParams.baseColor, mainNormal, mainRough, initialFabric.normalStrength);
  const sleeve = makeClothMat(sleeveInitHex, mainNormal, mainRough, initialFabric.normalStrength);
  const collarRib = makeClothMat(collarInitHex, ribNormal, ribRough, 0.72);
  const interiorBody = makeInteriorMat(initialParams.baseColor, mainNormal, 0.24);
  const interiorSleeve = makeInteriorMat(sleeveInitHex, mainNormal, 0.24);
  const interiorCollar = makeInteriorMat(collarInitHex, ribNormal, 0.52);

  const wireframe = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#0f172a'),
    wireframe: true,
    transparent: true,
    opacity: 0.28,
    depthTest: true,
  });

  const seamLines = new THREE.LineBasicMaterial({
    color: new THREE.Color('#ef4444'),
    transparent: true,
    opacity: 0.92,
  });

  const mannequinDebug = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#94a3b8'),
    roughness: 0.65,
    metalness: 0.05,
    transparent: true,
    opacity: 0.32,
    depthWrite: false,
    side: THREE.FrontSide,
  });

  return {
    body,
    sleeve,
    collarRib,
    interiorBody,
    interiorSleeve,
    interiorCollar,
    wireframe,
    seamLines,
    mannequinDebug,
    getMaterialForRole(role: PieceMaterialRole) {
      if (role === 'sleeve') return sleeve;
      if (role === 'collar-rib') return collarRib;
      return body;
    },
    getInteriorMaterialForRole(role: PieceMaterialRole) {
      if (role === 'sleeve') return interiorSleeve;
      if (role === 'collar-rib') return interiorCollar;
      return interiorBody;
    },
    sync(params, options) {
      const fabric = getGarmentFabricSpec(params.fabricId);
      const diagnostic = Boolean(options?.diagnosticPieceColors);
      const side = options?.doubleSided ? THREE.DoubleSide : THREE.FrontSide;

      if (fabric.weave !== activeWeave) {
        activeWeave = fabric.weave;
        const w = getSharedWeave(activeWeave);
        mainNormal.dispose();
        mainRough.dispose();
        mainNormal = cloneTiled(w.normalMap, fabric.weaveRepeatPerMetre, fabric.weaveRepeatPerMetre);
        mainRough = cloneTiled(w.roughnessMap, fabric.weaveRepeatPerMetre, fabric.weaveRepeatPerMetre);
        for (const m of [body, sleeve]) {
          m.normalMap = mainNormal;
          m.roughnessMap = mainRough;
          m.needsUpdate = true;
        }
        for (const im of [interiorBody, interiorSleeve]) {
          im.normalMap = mainNormal;
          im.needsUpdate = true;
        }
      }

      const bodyHex = diagnostic ? '#ffffff' : params.baseColor;
      const sleeveHex = diagnostic
        ? '#ffffff'
        : params.contrastSleeves
          ? params.sleeveColor
          : params.baseColor;
      const collarHex = diagnostic
        ? '#ffffff'
        : params.contrastCollar
          ? params.collarColor
          : params.baseColor;

      const applyCommon = (mat: THREE.MeshPhysicalMaterial, hex: string, nScale: number) => {
        mat.color.set(hex);
        mat.roughness = fabric.roughness;
        mat.sheen = fabric.sheen;
        mat.sheenRoughness = fabric.sheenRoughness;
        mat.sheenColor.copy(sheenColorFor(hex));
        mat.normalScale.set(nScale, nScale);
        if (mat.side !== side) {
          mat.side = side;
          mat.needsUpdate = true;
        }
      };

      applyCommon(body, bodyHex, fabric.normalStrength);
      applyCommon(sleeve, sleeveHex, fabric.normalStrength);
      applyCommon(collarRib, collarHex, 0.74);

      interiorBody.color.set(bodyHex).multiplyScalar(0.84);
      interiorBody.sheenColor.copy(sheenColorFor(bodyHex));
      interiorSleeve.color.set(sleeveHex).multiplyScalar(0.84);
      interiorSleeve.sheenColor.copy(sheenColorFor(sleeveHex));
      interiorCollar.color.set(collarHex).multiplyScalar(0.88);
      interiorCollar.sheenColor.copy(sheenColorFor(collarHex));
    },
    dispose() {
      mainNormal.dispose();
      mainRough.dispose();
      ribNormal.dispose();
      ribRough.dispose();
      body.dispose();
      sleeve.dispose();
      collarRib.dispose();
      interiorBody.dispose();
      interiorSleeve.dispose();
      interiorCollar.dispose();
      wireframe.dispose();
      seamLines.dispose();
      mannequinDebug.dispose();
    },
  };
}
