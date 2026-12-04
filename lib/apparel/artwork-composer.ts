import * as THREE from 'three';
import type {
  GarmentArtworkState,
  GarmentPrintZoneId,
  Point2D,
  SolvedGarmentPattern,
} from './types';
import { TSHIRT_UV_ATLAS } from './geometry/tshirt-mesh-builder';
import {
  STUDIO_TSHIRT_FALLBACK_UV_CONTOURS,
  tracePanelContourOnAtlas,
} from './panel-dieline';

export interface ApparelComposeOptions {
  readonly panelContours?: Partial<Record<GarmentPrintZoneId, readonly Point2D[]>>;
}

export interface ApparelTextureComposer {
  compose(
    solved: SolvedGarmentPattern,
    artwork: GarmentArtworkState,
    hoverZoneId?: GarmentPrintZoneId | null,
    options?: ApparelComposeOptions,
  ): Promise<THREE.CanvasTexture | null>;
  dispose(): void;
}

const ATLAS_SIZE_BLANK = 2048;
const ATLAS_SIZE_ARTWORK = 3072;

/** Dedicated non-overlapping atlas quadrants (including 2% bleed gutter) so seam bleed never crosses panels. */
const PANEL_ATLAS_QUADRANTS: Readonly<
  Record<GarmentPrintZoneId, { uMin: number; uMax: number; vMin: number; vMax: number }>
> = Object.freeze({
  front: { uMin: 0.0, uMax: 0.5, vMin: 0.0, vMax: 0.64 },
  back: { uMin: 0.5, uMax: 1.0, vMin: 0.0, vMax: 0.64 },
  'left-sleeve': { uMin: 0.0, uMax: 0.5, vMin: 0.64, vMax: 1.0 },
  'right-sleeve': { uMin: 0.5, uMax: 1.0, vMin: 0.64, vMax: 1.0 },
});

interface PrintRectUv {
  uMin: number;
  uMax: number;
  vMin: number;
  vMax: number;
}

/** Legacy fixed print-box UV rect (kept only for backward-compatibility with legacy `mode: 'box'` records). */
function resolveLegacyBoxRectUv(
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

/**
 * Draw photorealistic tonal double-needle coverstitching along the EXACT curved sleeve cuff
 * contour of `studio-tshirt` (2 parallel lockstitch rows ~4 mm apart seated ~2 cm up from the
 * folded cuff edge, matching the 3D interior folded hem flap & coverstitch groove).
 */
function drawCurvedSleeveCuffCoverstitch(
  ctx: CanvasRenderingContext2D,
  zoneId: 'left-sleeve' | 'right-sleeve',
  contour: readonly Point2D[],
  atlasSize: number,
  pxScale: number,
  lum: number,
) {
  const atlas = TSHIRT_UV_ATLAS[zoneId];
  const quad = PANEL_ATLAS_QUADRANTS[zoneId];
  const ax = atlas.uMin * atlasSize;
  const ay = atlas.vMin * atlasSize;
  const aw = (atlas.uMax - atlas.uMin) * atlasSize;
  const ah = (atlas.vMax - atlas.vMin) * atlasSize;

  // Extract the curved bottom cuff edge points (normalized V >= 0.78) ordered strictly left -> right
  const bottomPts = contour
    .filter((pt) => pt[1] >= 0.78)
    .slice()
    .sort((a, b) => a[0] - b[0]);
  if (bottomPts.length < 3) return;

  // Extend both underarm seam endpoints slightly into the bleed gutter so the 360° cuff stitch wraps seamlessly
  const first = bottomPts[0];
  const second = bottomPts[1];
  const last = bottomPts[bottomPts.length - 1];
  const prev = bottomPts[bottomPts.length - 2];
  const slopeL = (second[1] - first[1]) / Math.max(1e-4, second[0] - first[0]);
  const slopeR = (last[1] - prev[1]) / Math.max(1e-4, last[0] - prev[0]);
  const cuffCurve: Point2D[] = [
    [first[0] - 0.03, first[1] - slopeL * 0.03],
    ...bottomPts,
    [last[0] + 0.03, last[1] + slopeR * 0.03],
  ];

  // Two parallel needle tracks (~1.8 cm and ~2.2 cm up from cuff rim) aligned 1:1 with the 3D folded hem flap
  const rowOffsetsV = [0.098, 0.121];
  const traceShiftedCurve = (vShift: number, dyPx = 0) => {
    ctx.beginPath();
    for (let i = 0; i < cuffCurve.length; i++) {
      const x = ax + cuffCurve[i][0] * aw;
      const y = ay + (cuffCurve[i][1] - vShift) * ah + dyPx;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
  };

  ctx.save();
  ctx.beginPath();
  ctx.rect(
    quad.uMin * atlasSize,
    quad.vMin * atlasSize,
    (quad.uMax - quad.uMin) * atlasSize,
    (quad.vMax - quad.vMin) * atlasSize,
  );
  ctx.clip();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const isDark = lum < 0.34;
  const isLight = lum > 0.68;

  // 1. Ultra-subtle fabric compression band between the two needle rows (authentic 2-ply coverstitch ridge)
  const midV = 0.5 * (rowOffsetsV[0] + rowOffsetsV[1]);
  const bandPx = Math.max(6, (rowOffsetsV[1] - rowOffsetsV[0]) * ah);
  traceShiftedCurve(midV, 0);
  ctx.setLineDash([]);
  ctx.lineWidth = bandPx;
  ctx.strokeStyle = isDark
    ? 'rgba(0, 0, 0, 0.12)'
    : isLight
      ? 'rgba(15, 23, 42, 0.028)'
      : 'rgba(0, 0, 0, 0.055)';
  ctx.stroke();

  // 2. Two crisp parallel tonal needle tracks (soft continuous dimple + fine dashed thread + micro sheen crest)
  const dashLen = 6.2 * pxScale;
  const gapLen = 4.6 * pxScale;
  for (const vShift of rowOffsetsV) {
    // Soft continuous recessed stitch groove
    traceShiftedCurve(vShift, 0);
    ctx.setLineDash([]);
    ctx.lineWidth = 2.4 * pxScale;
    ctx.strokeStyle = isDark
      ? 'rgba(0, 0, 0, 0.34)'
      : isLight
        ? 'rgba(15, 23, 42, 0.065)'
        : 'rgba(0, 0, 0, 0.15)';
    ctx.stroke();

    // Fine dashed lockstitch needle indentations
    traceShiftedCurve(vShift, 0);
    ctx.setLineDash([dashLen, gapLen]);
    ctx.lineWidth = 1.45 * pxScale;
    ctx.strokeStyle = isDark
      ? 'rgba(0, 0, 0, 0.58)'
      : isLight
        ? 'rgba(15, 23, 42, 0.17)'
        : 'rgba(15, 23, 42, 0.32)';
    ctx.stroke();

    // Delicate raised thread crown highlight (gives real cotton-thread relief under studio lighting!)
    traceShiftedCurve(vShift, -1.1 * pxScale);
    ctx.setLineDash([dashLen * 0.82, gapLen + dashLen * 0.18]);
    ctx.lineWidth = 1.05 * pxScale;
    ctx.strokeStyle = isDark
      ? 'rgba(255, 255, 255, 0.15)'
      : isLight
        ? 'rgba(255, 255, 255, 0.52)'
        : 'rgba(255, 255, 255, 0.22)';
    ctx.stroke();
  }

  ctx.restore();
}

export function createApparelTextureComposer(): ApparelTextureComposer {
  let canvas: HTMLCanvasElement | null = null;
  let canvasSize = 0;
  let texture: THREE.CanvasTexture | null = null;
  const imageCache = new Map<string, HTMLImageElement>();
  let composeSeq = 0;
  let disposed = false;

  const ensureCanvas = (targetSize: number): { cv: HTMLCanvasElement; resized: boolean } | null => {
    if (typeof document === 'undefined') return null;
    if (!canvas || canvasSize !== targetSize) {
      // Allocate a fresh canvas on resize so WebGL2 immutable texStorage2D is never violated.
      canvas = document.createElement('canvas');
      canvas.width = targetSize;
      canvas.height = targetSize;
      canvasSize = targetSize;
      return { cv: canvas, resized: true };
    }
    return { cv: canvas, resized: false };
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
    async compose(solved, artwork, hoverZoneId = null, options) {
      if (disposed) return null;
      const mySeq = ++composeSeq;
      const zoneOrder: GarmentPrintZoneId[] = ['front', 'back', 'left-sleeve', 'right-sleeve'];

      // Preload all referenced artwork images BEFORE mutating the shared canvas
      const decodedMap = new Map<GarmentPrintZoneId, HTMLImageElement>();
      let hasAnyArtwork = false;
      for (const zoneId of zoneOrder) {
        const url = artwork.zones[zoneId]?.imageUrl;
        if (url) {
          hasAnyArtwork = true;
          const img = await getCachedImage(url);
          if (disposed || mySeq !== composeSeq) return null;
          if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
            decodedMap.set(zoneId, img);
          }
        }
      }

      const atlasSize = hasAnyArtwork ? ATLAS_SIZE_ARTWORK : ATLAS_SIZE_BLANK;
      const ensured = ensureCanvas(atlasSize);
      if (!ensured) return null;
      const { cv, resized } = ensured;
      const ctx = cv.getContext('2d');
      if (!ctx) return null;

      const p = solved.params;
      const baseColor = new THREE.Color(p.baseColor);
      const lum = 0.2126 * baseColor.r + 0.7152 * baseColor.g + 0.0722 * baseColor.b;
      const pxScale = atlasSize / 2048;

      // 1. Solid cotton base fill
      ctx.fillStyle = p.baseColor;
      ctx.fillRect(0, 0, atlasSize, atlasSize);

      // 2. Subtle organic cotton heather/slub micro-tonal richness
      const grainAlpha = p.fabricPresetId === 'slub-190' ? 0.032 : 0.016;
      ctx.save();
      ctx.fillStyle = lum > 0.45 ? `rgba(0,0,0,${grainAlpha})` : `rgba(255,255,255,${grainAlpha})`;
      const stepY = Math.max(8, Math.round(8 * pxScale));
      const barH = Math.max(2, Math.round(2 * pxScale));
      for (let y = 0; y < atlasSize; y += stepY) {
        if ((y * 17) % (stepY * 3) < stepY) {
          ctx.fillRect(0, y, atlasSize, barH);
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
          const yHem = (a.vMax - (a.vMax - a.vMin) * hemRatio) * atlasSize;
          drawDoubleNeedleStitchLine(
            ctx,
            a.uMin * atlasSize,
            yHem,
            a.uMax * atlasSize,
            yHem,
            stitchColor,
            6 * pxScale,
          );
        }
        for (const sleeveZone of ['left-sleeve', 'right-sleeve'] as const) {
          const a = TSHIRT_UV_ATLAS[sleeveZone];
          const cuffRatio = Math.min(0.16, 2.0 / Math.max(12, p.sleeveLengthCm));
          const yCuff = (a.vMax - (a.vMax - a.vMin) * cuffRatio) * atlasSize;
          drawDoubleNeedleStitchLine(
            ctx,
            a.uMin * atlasSize,
            yCuff,
            a.uMax * atlasSize,
            yCuff,
            stitchColor,
            5 * pxScale,
          );
        }
      }

      // 4. Composite user artwork onto each garment panel (Full-Panel 1:1 Dieline OR Legacy Box)
      for (const zoneId of zoneOrder) {
        const zArt = artwork.zones[zoneId];
        const img = decodedMap.get(zoneId);
        const atlas = TSHIRT_UV_ATLAS[zoneId];
        const quad = PANEL_ATLAS_QUADRANTS[zoneId];
        const ax = atlas.uMin * atlasSize;
        const ay = atlas.vMin * atlasSize;
        const aw = (atlas.uMax - atlas.uMin) * atlasSize;
        const ah = (atlas.vMax - atlas.vMin) * atlasSize;

        if (zArt?.imageUrl && img) {
          ctx.save();
          // Clip cleanly to the panel's safe atlas quadrant (includes 2% seam bleed gutter without bleeding into neighbor panels!)
          ctx.beginPath();
          ctx.rect(
            quad.uMin * atlasSize,
            quad.vMin * atlasSize,
            (quad.uMax - quad.uMin) * atlasSize,
            (quad.vMax - quad.vMin) * atlasSize,
          );
          ctx.clip();
          ctx.globalAlpha = Math.max(0.05, Math.min(1, zArt.opacity ?? 1));

          const isFullPanel = (zArt.mode ?? 'full-panel') === 'full-panel';
          if (isFullPanel) {
            // Exact 1:1 registration between ArtworkEditor frame (including bleed padFracX/padFracY) and 3D mesh UV!
            const padFracX = Math.max(0, Math.min(0.3, zArt.panelPadFracX ?? 0));
            const padFracY = Math.max(0, Math.min(0.3, zArt.panelPadFracY ?? 0));
            const padU = padFracX / Math.max(0.1, 1 - 2 * padFracX);
            const padV = padFracY / Math.max(0.1, 1 - 2 * padFracY);
            const dx = ax - padU * aw;
            const dy = ay - padV * ah;
            const dw = aw * (1 + 2 * padU);
            const dh = ah * (1 + 2 * padV);
            ctx.drawImage(img, dx, dy, dw, dh);
          } else {
            // Legacy fixed chest/sleeve box placement fallback
            const rect = resolveLegacyBoxRectUv(solved, zoneId);
            const rx = rect.uMin * atlasSize;
            const ry = rect.vMin * atlasSize;
            const rw = (rect.uMax - rect.uMin) * atlasSize;
            const rh = (rect.vMax - rect.vMin) * atlasSize;
            const cx = rx + rw * (0.5 + zArt.offsetX);
            const cy = ry + rh * (0.5 - zArt.offsetY);
            const imgAspect = img.naturalWidth / img.naturalHeight;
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
            ctx.drawImage(img, -drawW * 0.5, -drawH * 0.5, drawW, drawH);
          }

          ctx.restore();
        }

        // 4B. Authentic exterior double-needle coverstitch along curved sleeve cuffs on studio-tshirt
        if (
          solved.templateId === 'studio-tshirt' &&
          (zoneId === 'left-sleeve' || zoneId === 'right-sleeve')
        ) {
          const cuffContour =
            options?.panelContours?.[zoneId] ?? STUDIO_TSHIRT_FALLBACK_UV_CONTOURS[zoneId];
          drawCurvedSleeveCuffCoverstitch(ctx, zoneId, cuffContour, atlasSize, pxScale, lum);
        }

        // 5. Full-Panel Hover Highlight & Full-Panel 3D Seam Guides (NO restrictive chest box!)
        const isHovered = hoverZoneId === zoneId;
        if (p.showPrintGuides || isHovered) {
          const contour =
            options?.panelContours?.[zoneId] ?? STUDIO_TSHIRT_FALLBACK_UV_CONTOURS[zoneId];
          ctx.save();
          // Clip cleanly to panel quadrant
          ctx.beginPath();
          ctx.rect(
            quad.uMin * atlasSize,
            quad.vMin * atlasSize,
            (quad.uMax - quad.uMin) * atlasSize,
            (quad.vMax - quad.vMin) * atlasSize,
          );
          ctx.clip();

          // Trace the EXACT full panel UV contour
          tracePanelContourOnAtlas(ctx, zoneId, contour, atlasSize);

          if (isHovered) {
            ctx.fillStyle =
              lum > 0.45 ? 'rgba(37, 99, 235, 0.11)' : 'rgba(96, 165, 250, 0.16)';
            ctx.fill();
          }

          // Crisp dashed outline tracing the actual garment panel boundary (neckline, armholes, sides, hem/cuff)
          ctx.strokeStyle = isHovered
            ? lum > 0.45
              ? 'rgba(37, 99, 235, 0.92)'
              : 'rgba(125, 211, 252, 0.95)'
            : lum > 0.45
              ? 'rgba(37, 99, 235, 0.52)'
              : 'rgba(147, 197, 253, 0.62)';
          ctx.lineWidth = (isHovered ? 6 : 3.5) * pxScale;
          ctx.setLineDash([14 * pxScale, 10 * pxScale]);
          ctx.lineJoin = 'round';
          ctx.stroke();

          if (p.showPrintGuides) {
            // Subtle center vertical alignment axis on the full panel
            const centerX = ax + aw * 0.5;
            ctx.strokeStyle =
              lum > 0.45 ? 'rgba(37, 99, 235, 0.32)' : 'rgba(191, 219, 254, 0.38)';
            ctx.lineWidth = 2.2 * pxScale;
            ctx.setLineDash([10 * pxScale, 10 * pxScale]);
            ctx.beginPath();
            ctx.moveTo(centerX, ay + ah * 0.08);
            ctx.lineTo(centerX, ay + ah * 0.94);
            ctx.stroke();

            // Clean panel label centered inside upper garment area
            const tag =
              zoneId === 'front'
                ? 'FRONT · FULL PANEL'
                : zoneId === 'back'
                  ? 'BACK · FULL PANEL'
                  : zoneId === 'left-sleeve'
                    ? 'L. SLEEVE'
                    : 'R. SLEEVE';
            ctx.setLineDash([]);
            ctx.font = `700 ${Math.round(26 * pxScale)}px "Inter", "Segoe UI", system-ui, sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillStyle =
              lum > 0.45 ? 'rgba(37, 99, 235, 0.85)' : 'rgba(191, 219, 254, 0.92)';
            ctx.fillText(tag, centerX, ay + ah * (zoneId.includes('sleeve') ? 0.52 : 0.32));
          }

          ctx.restore();
        }
      }

      if (!texture || resized || texture.image !== cv) {
        texture?.dispose();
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
      canvasSize = 0;
    },
  };
}
