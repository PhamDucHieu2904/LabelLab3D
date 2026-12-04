import * as THREE from 'three';
import type {
  GarmentArtworkState,
  GarmentPrintZoneId,
  SolvedGarmentPattern,
} from './types';
import { TSHIRT_UV_ATLAS } from './geometry/tshirt-mesh-builder';

export interface ApparelTextureComposer {
  compose(
    solved: SolvedGarmentPattern,
    artwork: GarmentArtworkState,
    hoverZoneId?: GarmentPrintZoneId | null,
  ): Promise<THREE.CanvasTexture | null>;
  dispose(): void;
}

const ATLAS_SIZE = 2048;

interface PrintRectUv {
  uMin: number;
  uMax: number;
  vMin: number;
  vMax: number;
}

/**
 * Compute the normalized UV box on the 2048x2048 garment atlas corresponding to a print zone
 * (Front Chest, Back, Left Sleeve, Right Sleeve), scaled proportionally from real cm specs.
 */
function resolvePrintRectUv(
  solved: SolvedGarmentPattern,
  zoneId: GarmentPrintZoneId,
): PrintRectUv {
  const atlas = TSHIRT_UV_ATLAS[zoneId];
  const aw = atlas.uMax - atlas.uMin;
  const ah = atlas.vMax - atlas.vMin;
  const pz = solved.printZones.find((z) => z.zoneId === zoneId);
  const p = solved.params;

  if (zoneId === 'front' || zoneId === 'back') {
    const refW = Math.max(p.chestWidthCm, p.shoulderWidthCm);
    const refH = Math.max(40, p.bodyLengthCm);
    const wFrac = pz ? Math.min(0.84, Math.max(0.32, pz.widthCm / refW)) : 0.62;
    const topFrac = pz
      ? Math.max(0.14, Math.min(0.45, 1 - pz.maxY / refH))
      : zoneId === 'front'
        ? 0.22
        : 0.17;
    const botFrac = pz
      ? Math.max(topFrac + 0.2, Math.min(0.88, 1 - pz.minY / refH))
      : 0.78;
    const uPad = (1 - wFrac) * 0.5;
    return {
      uMin: atlas.uMin + aw * uPad,
      uMax: atlas.uMax - aw * uPad,
      vMin: atlas.vMin + ah * topFrac,
      vMax: atlas.vMin + ah * botFrac,
    };
  }

  // Left & Right Sleeve outer print zone centered around outer deltoid (u = 0.5 of sleeve atlas),
  // sized proportionally in physical cm so square sleeve logos never stretch horizontally!
  const sleeveCircCm = Math.max(26, p.sleeveOpeningCm * 2.15);
  const sleeveLenCm = Math.max(14, p.sleeveLengthCm);
  const sWFrac = pz ? Math.min(0.56, Math.max(0.18, pz.widthCm / sleeveCircCm)) : 0.28;
  const sHFrac = pz ? Math.min(0.62, Math.max(0.24, pz.heightCm / sleeveLenCm)) : 0.44;
  const sUPad = (1 - sWFrac) * 0.5;
  const sTop = Math.max(0.24, (1 - sHFrac) * 0.54);
  return {
    uMin: atlas.uMin + aw * sUPad,
    uMax: atlas.uMax - aw * sUPad,
    vMin: atlas.vMin + ah * sTop,
    vMax: atlas.vMin + ah * Math.min(0.92, sTop + sHFrac),
  };
}

function loadHtmlImage(url: string): Promise<HTMLImageElement | null> {
  if (typeof Image === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

function drawDoubleNeedleStitchLine(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  strokeStyle: string,
  gapPx = 5,
) {
  ctx.save();
  ctx.strokeStyle = strokeStyle;
  ctx.lineWidth = 1.6;
  ctx.setLineDash([6, 4]);
  for (const offset of [-gapPx * 0.5, gapPx * 0.5]) {
    ctx.beginPath();
    ctx.moveTo(x1, y1 + offset);
    ctx.lineTo(x2, y2 + offset);
    ctx.stroke();
  }
  ctx.restore();
}

export function createApparelTextureComposer(): ApparelTextureComposer {
  let canvas: HTMLCanvasElement | null = null;
  let texture: THREE.CanvasTexture | null = null;
  const imageCache = new Map<string, HTMLImageElement>();
  let disposed = false;

  const ensureCanvas = (): HTMLCanvasElement | null => {
    if (typeof document === 'undefined') return null;
    if (!canvas) {
      canvas = document.createElement('canvas');
      canvas.width = ATLAS_SIZE;
      canvas.height = ATLAS_SIZE;
    }
    return canvas;
  };

  const getCachedImage = async (url: string): Promise<HTMLImageElement | null> => {
    const cached = imageCache.get(url);
    if (cached) return cached;
    const loaded = await loadHtmlImage(url);
    if (loaded && !disposed) {
      if (imageCache.size > 16) {
        const firstKey = imageCache.keys().next().value;
        if (firstKey) imageCache.delete(firstKey);
      }
      imageCache.set(url, loaded);
    }
    return loaded;
  };

  return {
    async compose(solved, artwork, hoverZoneId = null) {
      if (disposed) return null;
      const cv = ensureCanvas();
      if (!cv) return null;
      const ctx = cv.getContext('2d');
      if (!ctx) return null;

      const p = solved.params;
      const baseColor = new THREE.Color(p.baseColor);
      const lum = 0.2126 * baseColor.r + 0.7152 * baseColor.g + 0.0722 * baseColor.b;

      // 1. Solid cotton base fill
      ctx.fillStyle = p.baseColor;
      ctx.fillRect(0, 0, ATLAS_SIZE, ATLAS_SIZE);

      // 2. Subtle organic cotton heather/slub micro-tonal richness (prevents flat digital color look)
      const grainAlpha = p.fabricPresetId === 'slub-190' ? 0.032 : 0.016;
      ctx.save();
      ctx.fillStyle = lum > 0.45 ? `rgba(0,0,0,${grainAlpha})` : `rgba(255,255,255,${grainAlpha})`;
      for (let y = 0; y < ATLAS_SIZE; y += 8) {
        if ((y * 17) % 24 < 8) {
          ctx.fillRect(0, y, ATLAS_SIZE, 2);
        }
      }
      ctx.restore();

      // 3. Double-needle coverstitch lines along bottom hem & sleeve cuffs (procedural TEE-01 only)
      if (p.showStitching && solved.templateId !== 'studio-tshirt') {
        const stitchColor =
          lum > 0.45 ? 'rgba(15, 23, 42, 0.18)' : 'rgba(255, 255, 255, 0.18)';
        for (const bodyZone of ['front', 'back'] as const) {
          const a = TSHIRT_UV_ATLAS[bodyZone];
          const hemRatio = Math.min(0.08, p.hemAllowanceCm / Math.max(40, p.bodyLengthCm));
          const yHem = (a.vMax - (a.vMax - a.vMin) * hemRatio) * ATLAS_SIZE;
          drawDoubleNeedleStitchLine(
            ctx,
            a.uMin * ATLAS_SIZE,
            yHem,
            a.uMax * ATLAS_SIZE,
            yHem,
            stitchColor,
            6,
          );
        }
        for (const sleeveZone of ['left-sleeve', 'right-sleeve'] as const) {
          const a = TSHIRT_UV_ATLAS[sleeveZone];
          const cuffRatio = Math.min(0.16, 2.0 / Math.max(12, p.sleeveLengthCm));
          const yCuff = (a.vMax - (a.vMax - a.vMin) * cuffRatio) * ATLAS_SIZE;
          drawDoubleNeedleStitchLine(
            ctx,
            a.uMin * ATLAS_SIZE,
            yCuff,
            a.uMax * ATLAS_SIZE,
            yCuff,
            stitchColor,
            5,
          );
        }
      }

      // 4. Composite user artwork onto each print zone
      const zoneOrder: GarmentPrintZoneId[] = ['front', 'back', 'left-sleeve', 'right-sleeve'];
      for (const zoneId of zoneOrder) {
        const zArt = artwork.zones[zoneId];
        const rect = resolvePrintRectUv(solved, zoneId);
        const rx = rect.uMin * ATLAS_SIZE;
        const ry = rect.vMin * ATLAS_SIZE;
        const rw = (rect.uMax - rect.uMin) * ATLAS_SIZE;
        const rh = (rect.vMax - rect.vMin) * ATLAS_SIZE;

        if (zArt?.imageUrl) {
          const img = await getCachedImage(zArt.imageUrl);
          if (disposed) return null;
          if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
            ctx.save();
            // Clip cleanly to the panel atlas bounds so artwork never bleeds across panels
            const atlas = TSHIRT_UV_ATLAS[zoneId];
            ctx.beginPath();
            ctx.rect(
              atlas.uMin * ATLAS_SIZE,
              atlas.vMin * ATLAS_SIZE,
              (atlas.uMax - atlas.uMin) * ATLAS_SIZE,
              (atlas.vMax - atlas.vMin) * ATLAS_SIZE,
            );
            ctx.clip();

            const cx = rx + rw * (0.5 + zArt.offsetX);
            const cy = ry + rh * (0.5 - zArt.offsetY);
            const imgAspect = img.naturalWidth / img.naturalHeight;
            // Fit using real physical cm box aspect so square artwork stays 1:1 on both torso & sleeves!
            const pz = solved.printZones.find((z) => z.zoneId === zoneId);
            const boxPhysAspect =
              pz && pz.heightCm > 0 ? pz.widthCm / pz.heightCm : rw / Math.max(1, rh);
            let fracW = 1;
            let fracH = 1;
            if (imgAspect > boxPhysAspect) {
              fracH = boxPhysAspect / imgAspect;
            } else {
              fracW = imgAspect / boxPhysAspect;
            }
            const drawW = rw * fracW * zArt.scale;
            const drawH = rh * fracH * zArt.scale;

            ctx.translate(cx, cy);
            ctx.rotate((zArt.rotationDeg * Math.PI) / 180);
            ctx.globalAlpha = Math.max(0.05, Math.min(1, zArt.opacity));
            ctx.drawImage(img, -drawW * 0.5, -drawH * 0.5, drawW, drawH);
            ctx.restore();
          }
        }

        // 5. Optional dashed Print-Safe Guide box & Hover highlight
        const isHovered = hoverZoneId === zoneId;
        if (p.showPrintGuides || isHovered) {
          ctx.save();
          ctx.strokeStyle = isHovered
            ? 'rgba(37, 99, 235, 0.92)'
            : lum > 0.45
              ? 'rgba(37, 99, 235, 0.55)'
              : 'rgba(147, 197, 253, 0.65)';
          ctx.lineWidth = isHovered ? 5 : 3;
          ctx.setLineDash([14, 10]);
          ctx.strokeRect(rx, ry, rw, rh);
          if (isHovered) {
            ctx.fillStyle = 'rgba(59, 130, 246, 0.08)';
            ctx.fillRect(rx, ry, rw, rh);
          }

          if (p.showPrintGuides) {
            const pz = solved.printZones.find((z) => z.zoneId === zoneId);
            const tag = pz
              ? `${zoneId.toUpperCase()} · ${pz.widthCm}×${pz.heightCm}cm`
              : zoneId.toUpperCase();
            ctx.setLineDash([]);
            ctx.font = '700 26px "Inter", "Segoe UI", system-ui, sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'bottom';
            ctx.fillStyle = lum > 0.45 ? 'rgba(37, 99, 235, 0.8)' : 'rgba(191, 219, 254, 0.9)';
            ctx.fillText(tag, rx + rw * 0.5, ry - 8);
          }
          ctx.restore();
        }
      }

      if (!texture) {
        texture = new THREE.CanvasTexture(cv);
        texture.flipY = false;
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.anisotropy = 8;
      }
      texture.needsUpdate = true;
      return texture;
    },
    dispose() {
      disposed = true;
      texture?.dispose();
      texture = null;
      imageCache.clear();
      canvas = null;
    },
  };
}
