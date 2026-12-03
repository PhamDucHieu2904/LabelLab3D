import { loadStyleGridTile, SCENE_THEME_BACKGROUNDS } from './style-background';
import { centeredMockupCrop } from '../mockup/capture';
import type { ScenePreferences } from './preferences';

const gridImages = new Map<ScenePreferences['style'], HTMLImageElement>();
const gridReady = new Map<ScenePreferences['style'], Promise<void>>();
const gridScale = 8;
export function prepareRenderBackdrop(style: ScenePreferences['style'] = 'pink'): Promise<void> {
  const cached = gridReady.get(style);
  if (cached) return cached;
  const pending = new Promise<void>((resolve, reject) => {
    const image = new Image();
    image.onload = () => { gridImages.set(style, image); resolve(); };
    image.onerror = () => { gridReady.delete(style); reject(new Error('Unable to load the grid for rendering.')); };
    void loadStyleGridTile(style, gridScale).then((url) => { image.src = url; }).catch(() => {
      gridReady.delete(style);
      reject(new Error('Unable to load the grid for rendering.'));
    });
  });
  gridReady.set(style, pending);
  return pending;
}

interface CachedBackdropRefs {
  surface: Element | null;
  trackEl: Element | null;
  glowEl: Element | null;
}

const backdropDomCache = new WeakMap<HTMLElement, CachedBackdropRefs>();

function resolveBackdropRefs(host: HTMLElement): CachedBackdropRefs {
  let refs = backdropDomCache.get(host);
  if (!refs || (refs.surface && !refs.surface.isConnected)) {
    const surface = host.closest('.creative-space');
    refs = {
      surface,
      trackEl: surface?.querySelector('.moving-grid > div') ?? null,
      glowEl: surface?.querySelector('.product-highlight') ?? null,
    };
    backdropDomCache.set(host, refs);
  } else {
    if (!refs.trackEl || !refs.trackEl.isConnected) {
      refs.trackEl = refs.surface?.querySelector('.moving-grid > div') ?? null;
    }
    if (!refs.glowEl || !refs.glowEl.isConnected) {
      refs.glowEl = refs.surface?.querySelector('.product-highlight') ?? null;
    }
  }
  return refs;
}

/** Freeze scene decoration coordinates once; UI panels never enter the image. */
export function snapshotRenderBackdrop(host: HTMLElement, settings: ScenePreferences, aspect: number) {
  if (settings.transparent || settings.sceneMode === 'studio') {
    const width = Math.max(1, host.clientWidth);
    const height = Math.max(1, host.clientHeight);
    return {
      ...settings,
      crop: centeredMockupCrop(width, height, aspect),
      gridX: 0,
      gridY: 0,
      glow: undefined,
    };
  }
  const view = host.getBoundingClientRect();
  const crop = centeredMockupCrop(view.width, view.height, aspect);
  const refs = resolveBackdropRefs(host);
  const track = settings.grid ? refs.trackEl?.getBoundingClientRect() : undefined;
  const glow = settings.style !== 'white' && settings.highlight ? refs.glowEl?.getBoundingClientRect() : undefined;
  return {
    ...settings, crop,
    gridX: track ? track.left - view.left : 0,
    gridY: track ? track.top - view.top : 0,
    glow: glow ? { x: glow.left - view.left, y: glow.top - view.top, width: glow.width, height: glow.height } : undefined,
  };
}

export function paintRenderBackdrop(context: CanvasRenderingContext2D, width: number, height: number, state: ReturnType<typeof snapshotRenderBackdrop>) {
  if (state.transparent) return;
  context.save();
  context.fillStyle = state.sceneMode === 'studio' ? '#ffffff' : SCENE_THEME_BACKGROUNDS[state.style];
  context.fillRect(0, 0, width, height);
  if (state.sceneMode === 'studio') { context.restore(); return; }
  context.scale(width / state.crop.width, height / state.crop.height);
  context.translate(-state.crop.x, -state.crop.y);
  const gridImage = gridImages.get(state.style);
  if (state.grid && gridImage) {
    const pattern = context.createPattern(gridImage, 'repeat');
    if (pattern) {
      pattern.setTransform(new DOMMatrix().translate(state.gridX, state.gridY).scale(1 / gridScale));
      context.fillStyle = pattern;
      context.fillRect(state.crop.x, state.crop.y, state.crop.width, state.crop.height);
    }
  }
  if (state.style !== 'white' && state.highlight && state.glow) {
    const glow = state.glow;
    context.globalCompositeOperation = state.style === 'dark' ? 'screen' : 'overlay';
    context.globalAlpha = state.style === 'dark' ? 0.16 : 0.72;
    context.translate(glow.x + glow.width / 2, glow.y + glow.height / 2);
    context.scale(glow.width / 2, glow.height / 2);
    const gradient = context.createRadialGradient(0, 0, 0, 0, 0, 1);
    gradient.addColorStop(0, '#ffffff'); gradient.addColorStop(0.29, '#ffffffe0');
    gradient.addColorStop(0.55, '#ffffff5c'); gradient.addColorStop(0.75, '#ffffff00');
    context.fillStyle = gradient; context.fillRect(-1, -1, 2, 2);
  }
  context.restore();
}
