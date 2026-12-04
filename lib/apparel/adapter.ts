import * as THREE from 'three';
import type { ProceduralSubject } from '../mockup/contracts';
import type {
  GarmentArtworkState,
  GarmentParams,
  GarmentPartGroup,
  GarmentPrintZoneId,
  SolvedGarmentPattern,
} from './types';
import { getApparelTemplate, solveGarmentTemplate } from './templates/registry';
import { createApparelMaterialSet } from './materials/fabric-materials';
import {
  buildParametricTShirtRig,
  type BuiltTShirtRig,
} from './geometry/tshirt-mesh-builder';
import {
  buildStudioTShirtRig,
  loadStudioGarmentAsset,
  type LoadedStudioGarmentAsset,
  type StudioTShirtRig,
} from './geometry/studio-garment-rig';
import { createApparelTextureComposer } from './artwork-composer';

export interface ApparelSubjectController extends ProceduralSubject {
  getSolved(): SolvedGarmentPattern;
  syncParams(params: GarmentParams, options?: { interactive?: boolean }): SolvedGarmentPattern;
  syncArtwork(artwork: GarmentArtworkState): Promise<void>;
  setHighlightPart(part: GarmentPartGroup | null): void;
  setDimensionsVisible(visible: boolean): void;
}

function geometrySignature(p: GarmentParams, interactive: boolean): string {
  return JSON.stringify([
    p.templateId,
    p.gender,
    p.fitPreset,
    p.chestWidthCm,
    p.bodyLengthCm,
    p.shoulderWidthCm,
    p.sleeveLengthCm,
    p.sleeveOpeningCm,
    p.hemWidthCm,
    p.neckWidthCm,
    p.frontNeckDropCm,
    p.backNeckDropCm,
    p.collarRibWidthCm,
    p.armholeDepthCm,
    p.hemAllowanceCm,
    p.wrinkleMode,
    Math.round(p.wrinkleIntensity * 1000),
    p.drapeStyle,
    p.fabricGsm,
    p.showStitching,
    p.showNeckLabel,
    p.unit,
    interactive ? 1 : 0,
  ]);
}

function textureSignature(p: GarmentParams): string {
  return JSON.stringify([
    p.baseColor,
    p.fabricPresetId,
    p.showStitching,
    p.showPrintGuides,
    p.hemAllowanceCm,
    p.chestWidthCm,
    p.bodyLengthCm,
    p.sleeveLengthCm,
    p.gender,
  ]);
}

/**
 * Unified Apparel 3D Controller supporting BOTH:
 *  - `TEE-02` (`studio-tshirt`): 355 KB Draco-compressed 4-State Cloth Physics Studio T-Shirt
 *    (`femaleWrinkled`, `femaleSmooth`, `maleSmooth`, `maleWrinkled` + 3D stitches + live FFD grading)
 *  - `TEE-01` (`crewneck-tshirt`): Pure procedural parametric T-Shirt rig
 */
export function createApparelSubject(
  initialParams: GarmentParams,
  initialArtwork: GarmentArtworkState,
  callbacks?: {
    onNeedsRender?: () => void;
    onBoundsChanged?: () => void;
  },
): ApparelSubjectController {
  const root = new THREE.Group();
  root.name = 'apparel-subject-root';

  let currentParams = { ...initialParams };
  let currentArtwork = initialArtwork;
  let solved = solveGarmentTemplate(currentParams);
  let lastGeoSig = geometrySignature(solved.params, false);
  let lastTexSig = textureSignature(solved.params);
  let currentHighlight: GarmentPartGroup | null = null;
  let currentHoverZone: GarmentPrintZoneId | null = null;
  let artworkRevision = 0;
  let loadRevision = 0;
  let disposed = false;

  const materials = createApparelMaterialSet(solved.params);
  const composer = createApparelTextureComposer();

  let proceduralRig: BuiltTShirtRig | null = null;
  let studioRig: StudioTShirtRig | null = null;
  let studioModelSrcLoaded: string | null = null;
  const loadedStudioAssets = new Map<string, LoadedStudioGarmentAsset>();

  const clearRigs = () => {
    if (studioRig) {
      studioRig.root.removeFromParent();
      studioRig.dispose();
      studioRig = null;
      studioModelSrcLoaded = null;
    }
    if (proceduralRig) {
      proceduralRig.root.removeFromParent();
      proceduralRig.dispose();
      proceduralRig = null;
    }
  };

  const mountForCurrentTemplate = (interactive: boolean) => {
    const tpl = getApparelTemplate(solved.templateId);
    if (tpl.modelSrc && typeof window !== 'undefined') {
      const cachedAsset = loadedStudioAssets.get(tpl.modelSrc);
      if (cachedAsset) {
        if (proceduralRig) {
          proceduralRig.root.removeFromParent();
          proceduralRig.dispose();
          proceduralRig = null;
        }
        if (!studioRig || studioModelSrcLoaded !== tpl.modelSrc) {
          if (studioRig) {
            studioRig.root.removeFromParent();
            studioRig.dispose();
          }
          studioRig = buildStudioTShirtRig(cachedAsset, solved.params, materials);
          studioModelSrcLoaded = tpl.modelSrc;
          root.add(studioRig.root);
        } else {
          studioRig.applyParams(solved.params);
        }
        if (currentHighlight) studioRig.setHighlightPart(currentHighlight);
        studioRig.setDimensionsVisible(solved.params.showDimensions);
        return;
      }

      // Mount instant lightweight fallback while the 355 KB Draco GLB decodes (~30 ms), then hot-swap!
      if (!proceduralRig && !studioRig) {
        proceduralRig = buildParametricTShirtRig(solved.params, materials, { interactive: true });
        root.add(proceduralRig.root);
      }
      const reqRev = ++loadRevision;
      const srcToLoad = tpl.modelSrc;
      void loadStudioGarmentAsset(srcToLoad)
        .then((asset) => {
          if (disposed || reqRev !== loadRevision) return;
          loadedStudioAssets.set(srcToLoad, asset);
          if (getApparelTemplate(solved.templateId).modelSrc !== srcToLoad) return;
          clearRigs();
          studioRig = buildStudioTShirtRig(asset, solved.params, materials);
          studioModelSrcLoaded = srcToLoad;
          root.add(studioRig.root);
          if (currentHighlight) studioRig.setHighlightPart(currentHighlight);
          studioRig.setDimensionsVisible(solved.params.showDimensions);
          materials.sync(solved.params, solved.fabric);
          callbacks?.onBoundsChanged?.();
          callbacks?.onNeedsRender?.();
        })
        .catch(() => {
          // Keep procedural fallback alive if offline/test environment blocks fetch
        });
      return;
    }

    // Pure procedural template (`TEE-01` or Node.js headless test environment)
    if (studioRig) {
      studioRig.root.removeFromParent();
      studioRig.dispose();
      studioRig = null;
      studioModelSrcLoaded = null;
    }
    if (proceduralRig) {
      proceduralRig.root.removeFromParent();
      proceduralRig.dispose();
    }
    proceduralRig = buildParametricTShirtRig(solved.params, materials, { interactive });
    root.add(proceduralRig.root);
    if (currentHighlight) proceduralRig.setHighlightPart(currentHighlight);
    proceduralRig.setDimensionsVisible(solved.params.showDimensions);
  };

  mountForCurrentTemplate(false);

  const rebakeArtwork = async (
    targetSolved: SolvedGarmentPattern,
    artworkState: GarmentArtworkState,
    hoverZone: GarmentPrintZoneId | null,
  ) => {
    const rev = ++artworkRevision;
    const map = await composer.compose(targetSolved, artworkState, hoverZone);
    if (disposed || rev !== artworkRevision) return;
    materials.sync(targetSolved.params, targetSolved.fabric, { outerArtworkMap: map });
    callbacks?.onNeedsRender?.();
  };

  void rebakeArtwork(solved, currentArtwork, null);

  return {
    get id() {
      return `apparel:${solved.templateId}`;
    },
    root,
    getSolved() {
      return solved;
    },
    getBounds() {
      if (studioRig) return studioRig.getBounds();
      return proceduralRig ? proceduralRig.bounds.clone() : new THREE.Box3();
    },
    getContactFootprint() {
      const b = studioRig ? studioRig.getBounds() : proceduralRig?.bounds ?? new THREE.Box3();
      const size = b.getSize(new THREE.Vector3());
      return {
        width: Math.max(0.18, size.x * 0.68),
        depth: Math.max(0.14, size.z * 0.78),
        shape: 'circle',
      };
    },
    syncParams(nextParams, options) {
      if (disposed) return solved;
      currentParams = { ...nextParams };
      solved = solveGarmentTemplate(currentParams);

      const interactive = Boolean(options?.interactive);
      const nextGeoSig = geometrySignature(solved.params, studioRig ? false : interactive);
      const nextTexSig = textureSignature(solved.params);

      if (nextGeoSig !== lastGeoSig) {
        lastGeoSig = nextGeoSig;
        mountForCurrentTemplate(interactive);
        callbacks?.onBoundsChanged?.();
      } else {
        studioRig?.setDimensionsVisible(solved.params.showDimensions);
        proceduralRig?.setDimensionsVisible(solved.params.showDimensions);
      }

      materials.sync(solved.params, solved.fabric);

      if (nextTexSig !== lastTexSig) {
        lastTexSig = nextTexSig;
        void rebakeArtwork(solved, currentArtwork, currentHoverZone);
      } else {
        callbacks?.onNeedsRender?.();
      }
      return solved;
    },
    async syncArtwork(artwork) {
      currentArtwork = artwork;
      await rebakeArtwork(solved, currentArtwork, currentHoverZone);
    },
    setHighlightPart(part) {
      if (disposed) return;
      currentHighlight = part;
      studioRig?.setHighlightPart(part);
      proceduralRig?.setHighlightPart(part);
      callbacks?.onNeedsRender?.();
    },
    setDimensionsVisible(visible) {
      if (disposed) return;
      currentParams = { ...currentParams, showDimensions: visible };
      studioRig?.setDimensionsVisible(visible);
      proceduralRig?.setDimensionsVisible(visible);
      callbacks?.onNeedsRender?.();
    },
    pickTarget(raycaster) {
      if (disposed) return null;
      const zoneMap = studioRig?.zoneMeshes ?? proceduralRig?.zoneMeshes;
      if (!zoneMap) return null;
      root.updateMatrixWorld(true);
      const candidates = Array.from(zoneMap.values());
      if (!candidates.length) return null;
      const hits = raycaster.intersectObjects(candidates, false);
      if (!hits.length) return null;

      const hitZone = hits[0].object.userData?.apparelZoneId as GarmentPrintZoneId | undefined;
      if (!hitZone) return null;
      const pz = solved.printZones.find((z) => z.zoneId === hitZone);
      const shortCode =
        hitZone === 'front'
          ? 'FRONT'
          : hitZone === 'back'
            ? 'BACK'
            : hitZone === 'left-sleeve'
              ? 'L. SLEEVE'
              : 'R. SLEEVE';
      return {
        kind: 'apparel-zone',
        templateId: solved.templateId,
        zoneId: hitZone,
        label: pz?.label ?? shortCode,
        shortCode,
        widthCm: pz?.widthCm ?? 30,
        heightCm: pz?.heightCm ?? 38,
      };
    },
    setHoverTarget(target) {
      if (disposed) return;
      const nextZone: GarmentPrintZoneId | null =
        target?.kind === 'apparel-zone' ? (target.zoneId as GarmentPrintZoneId) : null;
      if (nextZone === currentHoverZone) return;
      currentHoverZone = nextZone;
      void rebakeArtwork(solved, currentArtwork, currentHoverZone);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      clearRigs();
      composer.dispose();
      materials.dispose();
    },
  };
}
