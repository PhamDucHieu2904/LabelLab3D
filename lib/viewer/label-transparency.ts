import * as THREE from 'three';
import type { ProductAsset } from '../viewer-config';

/**
 * Only the 290 mL and 485 mL glass bottles use opaque paper labels.
 * Aluminum cans, PET bottles, PP bottles, and other glass bottles (280 mL, 300 mL)
 * use film/shrink labels that can contain transparent cutouts revealing the body or liquid.
 */
const PAPER_LABEL_GLASS_VOLUMES = new Set([290, 485]);
const PAPER_LABEL_GLASS_ID_PATTERN = /(?:^|[-_])(290|485)(?:$|[-_])|basil-strawberry/i;

/**
 * Low alpha cutoff discards fully knocked-out film pixels so underlying aluminum,
 * glass, liquid, or PP renders cleanly while preserving smooth anti-aliased ink edges.
 */
export const FILM_LABEL_ALPHA_TEST = 0.005;

export function supportsTransparentFilmLabel(
  asset: Pick<ProductAsset, 'id' | 'packaging' | 'volumeMl'>,
): boolean {
  if (asset.packaging === 'can' || asset.packaging === 'pet' || asset.packaging === 'pp') {
    return true;
  }
  if (asset.packaging === 'glass') {
    if (typeof asset.volumeMl === 'number' && PAPER_LABEL_GLASS_VOLUMES.has(asset.volumeMl)) {
      return false;
    }
    if (PAPER_LABEL_GLASS_ID_PATTERN.test(asset.id)) {
      return false;
    }
    return true;
  }
  return false;
}

export interface FilmLabelMaterialOptions {
  hasCustomMap?: boolean;
  opacity?: number;
}

/**
 * Configure alpha transparency for film/shrink label materials when artwork is applied.
 * Blank (unprinted) labels stay opaque so the unprinted wrap remains clearly visible.
 */
export function configureTransparentFilmLabelMaterial(
  material: THREE.MeshStandardMaterial,
  asset: Pick<ProductAsset, 'id' | 'packaging' | 'volumeMl'>,
  options: FilmLabelMaterialOptions = {},
): boolean {
  if (!options.hasCustomMap || !supportsTransparentFilmLabel(asset)) {
    return false;
  }
  const hasOpaqueSolidBody = asset.packaging === 'can' || asset.packaging === 'pp';
  material.transparent = true;
  material.opacity = options.opacity ?? 1;
  material.alphaTest = FILM_LABEL_ALPHA_TEST;
  material.depthTest = true;
  material.depthWrite = !hasOpaqueSolidBody;
  material.polygonOffset = true;
  material.polygonOffsetFactor = -1;
  material.polygonOffsetUnits = -1;
  if (hasOpaqueSolidBody) {
    material.side = THREE.FrontSide;
  }
  if (material instanceof THREE.MeshPhysicalMaterial) {
    material.transmission = 0;
  }
  return true;
}
