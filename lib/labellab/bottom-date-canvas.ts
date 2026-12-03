import type { BottomDateFont } from './preferences';

export interface BottomDateRenderOptions {
  text: string;
  font?: BottomDateFont;
  color?: string;
  scale?: number;
  rotationDeg?: number;
  size?: number;
}

export interface BottomDateInkSwatch {
  id: 'black' | 'navy' | 'white' | 'silver' | 'red';
  hex: string;
}

export const BOTTOM_DATE_INK_SWATCHES: readonly BottomDateInkSwatch[] = Object.freeze([
  { id: 'black', hex: '#14181f' },
  { id: 'navy', hex: '#172554' },
  { id: 'white', hex: '#f8fafc' },
  { id: 'silver', hex: '#cbd5e1' },
  { id: 'red', hex: '#b91c1c' },
]);

/**
 * Authentic 5×7 Continuous Inkjet (CIJ) dot-matrix glyph table modeled after
 * industrial Videojet / Domino / Linx beverage date coders.
 * Each string represents 7 rows of 5 dots ('#' = ink droplet, '.' = empty).
 */
export const CIJ_DOT_GLYPHS_5X7: Readonly<Record<string, readonly string[]>> = Object.freeze({
  ' ': ['.....', '.....', '.....', '.....', '.....', '.....', '.....'],
  '0': ['.###.', '#...#', '#..##', '#.#.#', '##..#', '#...#', '.###.'],
  '1': ['..#..', '.##..', '..#..', '..#..', '..#..', '..#..', '.###.'],
  '2': ['.###.', '#...#', '....#', '..##.', '.#...', '#....', '#####'],
  '3': ['.###.', '#...#', '....#', '..##.', '....#', '#...#', '.###.'],
  '4': ['...#.', '..##.', '.#.#.', '#..#.', '#####', '...#.', '...#.'],
  '5': ['#####', '#....', '####.', '....#', '....#', '#...#', '.###.'],
  '6': ['.###.', '#....', '####.', '#...#', '#...#', '#...#', '.###.'],
  '7': ['#####', '....#', '...#.', '..#..', '.#...', '.#...', '.#...'],
  '8': ['.###.', '#...#', '#...#', '.###.', '#...#', '#...#', '.###.'],
  '9': ['.###.', '#...#', '#...#', '.####', '....#', '...#.', '.##..'],
  A: ['..#..', '.#.#.', '#...#', '#...#', '#####', '#...#', '#...#'],
  B: ['####.', '#...#', '#...#', '####.', '#...#', '#...#', '####.'],
  C: ['.###.', '#...#', '#....', '#....', '#....', '#...#', '.###.'],
  D: ['####.', '#...#', '#...#', '#...#', '#...#', '#...#', '####.'],
  E: ['#####', '#....', '#....', '####.', '#....', '#....', '#####'],
  F: ['#####', '#....', '#....', '####.', '#....', '#....', '#....'],
  G: ['.###.', '#...#', '#....', '#..##', '#...#', '#...#', '.###.'],
  H: ['#...#', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  I: ['.###.', '..#..', '..#..', '..#..', '..#..', '..#..', '.###.'],
  J: ['..###', '...#.', '...#.', '...#.', '#..#.', '#..#.', '.##..'],
  K: ['#...#', '#..#.', '#.#..', '##...', '#.#..', '#..#.', '#...#'],
  L: ['#....', '#....', '#....', '#....', '#....', '#....', '#####'],
  M: ['#...#', '##.##', '#.#.#', '#.#.#', '#...#', '#...#', '#...#'],
  N: ['#...#', '##..#', '#.#.#', '#..##', '#...#', '#...#', '#...#'],
  O: ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  P: ['####.', '#...#', '#...#', '####.', '#....', '#....', '#....'],
  Q: ['.###.', '#...#', '#...#', '#...#', '#.#.#', '#..#.', '.##.#'],
  R: ['####.', '#...#', '#...#', '####.', '#.#..', '#..#.', '#...#'],
  S: ['.###.', '#...#', '#....', '.###.', '....#', '#...#', '.###.'],
  T: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..'],
  U: ['#...#', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  V: ['#...#', '#...#', '#...#', '#...#', '.#.#.', '.#.#.', '..#..'],
  W: ['#...#', '#...#', '#...#', '#.#.#', '#.#.#', '##.##', '#...#'],
  X: ['#...#', '#...#', '.#.#.', '..#..', '.#.#.', '#...#', '#...#'],
  Y: ['#...#', '#...#', '.#.#.', '..#..', '..#..', '..#..', '..#..'],
  Z: ['#####', '....#', '...#.', '..#..', '.#...', '#....', '#####'],
  ':': ['.....', '..#..', '..#..', '.....', '..#..', '..#..', '.....'],
  '/': ['....#', '...#.', '...#.', '..#..', '.#...', '.#...', '#....'],
  '\\': ['#....', '.#...', '.#...', '..#..', '...#.', '...#.', '....#'],
  '.': ['.....', '.....', '.....', '.....', '.....', '..#..', '..#..'],
  ',': ['.....', '.....', '.....', '.....', '..#..', '..#..', '.#...'],
  '-': ['.....', '.....', '.....', '#####', '.....', '.....', '.....'],
  '_': ['.....', '.....', '.....', '.....', '.....', '.....', '#####'],
  '+': ['.....', '..#..', '..#..', '#####', '..#..', '..#..', '.....'],
  '*': ['.....', '#.#.#', '.###.', '#####', '.###.', '#.#.#', '.....'],
  '#': ['.#.#.', '#####', '.#.#.', '.#.#.', '#####', '.#.#.', '.....'],
  '(': ['...#.', '..#..', '.#...', '.#...', '.#...', '..#..', '...#.'],
  ')': ['.#...', '..#..', '...#.', '...#.', '...#.', '..#..', '.#...'],
  '!': ['..#..', '..#..', '..#..', '..#..', '..#..', '.....', '..#..'],
  '?': ['.###.', '#...#', '....#', '..##.', '..#..', '.....', '..#..'],
  '&': ['.##..', '#..#.', '.##..', '.###.', '#..#.', '#..#.', '.##.#'],
  '%': ['##..#', '##.#.', '..#..', '..#..', '.#.##', '#..##', '.....'],
  '=': ['.....', '.....', '#####', '.....', '#####', '.....', '.....'],
  "'": ['..#..', '..#..', '.....', '.....', '.....', '.....', '.....'],
  '"': ['.#.#.', '.#.#.', '.....', '.....', '.....', '.....', '.....'],
  '@': ['.###.', '#...#', '#.###', '#.#.#', '#.###', '#....', '.###.'],
  '|': ['..#..', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..'],
  '·': ['.....', '.....', '.....', '..#..', '.....', '.....', '.....'],
  '•': ['.....', '.....', '..#..', '.###.', '..#..', '.....', '.....'],
});

const GLYPH_COLS = 5;
const GLYPH_ROWS = 7;
const CHAR_ADVANCE_UNITS = 6.35; // 5 dot columns + crisp 1.35-column industrial pitch
const LINE_ADVANCE_UNITS = 9.4;  // 7 dot rows + 2.4-row inter-line spacing

/**
 * Normalize user input into up to 4 clean non-empty lines for bottom date stamping.
 */
export function normalizeBottomDateLines(rawText: string): string[] {
  const normalized = rawText
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, '')
    .split('\n')
    .slice(0, 4)
    .map((line) => line.trimEnd().slice(0, 32));
  while (normalized.length > 0 && normalized[0].trim() === '') normalized.shift();
  while (normalized.length > 0 && normalized[normalized.length - 1].trim() === '') normalized.pop();
  return normalized;
}

/**
 * Format quick industrial date-code templates auto-populated from a given reference Date.
 */
export function formatQuickDatePreset(
  preset: 'vn' | 'intl' | 'compact',
  now: Date = new Date(),
): string {
  const pad2 = (n: number) => String(n).padStart(2, '0');
  const dd = pad2(now.getDate());
  const mm = pad2(now.getMonth() + 1);
  const yy = pad2(now.getFullYear() % 100);
  const exp = new Date(now.getTime());
  exp.setFullYear(exp.getFullYear() + 1);
  const edd = pad2(exp.getDate());
  const emm = pad2(exp.getMonth() + 1);
  const eyy = pad2(exp.getFullYear() % 100);
  const eyyyy = String(exp.getFullYear());
  const hh = pad2(now.getHours());
  const mi = pad2(now.getMinutes());

  if (preset === 'intl') {
    return `MFG ${dd}.${mm}.${yy}\nEXP ${edd}.${emm}.${eyy}\nL01A ${hh}:${mi}`;
  }
  if (preset === 'compact') {
    return `EXP ${edd}/${emm}/${eyyyy}\nLOT ${yy}${mm}A`;
  }
  return `NSX ${dd}/${mm}/${yy}\nHSD ${edd}/${emm}/${eyy}\nLOT VN01 ${hh}:${mi}`;
}

export interface BottomDateLayoutMetrics {
  lines: string[];
  unitPx: number;
  blockWidthPx: number;
  blockHeightPx: number;
  lineWidthsPx: number[];
  safeRadiusPx: number;
}

/**
 * Compute optimal dot-grid unit size so multi-line date text fits cleanly inside
 * the circular bottom decal safe area without clipping at any line count or length.
 */
export function computeBottomDateLayout(
  lines: readonly string[],
  canvasSize: number,
  userScale = 1,
): BottomDateLayoutMetrics {
  const safeRadiusPx = canvasSize * 0.415;
  if (!lines.length) {
    return {
      lines: [],
      unitPx: 0,
      blockWidthPx: 0,
      blockHeightPx: 0,
      lineWidthsPx: [],
      safeRadiusPx,
    };
  }

  const lineUnits = lines.map((line) => {
    const chars = Array.from(line);
    if (!chars.length) return 0;
    return (chars.length - 1) * CHAR_ADVANCE_UNITS + GLYPH_COLS;
  });
  const totalHeightUnits = (lines.length - 1) * LINE_ADVANCE_UNITS + GLYPH_ROWS;

  // Compute tightest circular chord constraint across all lines so corners never clip
  // outside the circular bottom decal boundary.
  let maxUnitPx = canvasSize * 0.025; // generous upper cap for very short 2-3 char codes
  for (let i = 0; i < lines.length; i += 1) {
    const wUnits = Math.max(1, lineUnits[i]);
    const yTopUnits = i * LINE_ADVANCE_UNITS - totalHeightUnits * 0.5;
    const yBotUnits = yTopUnits + GLYPH_ROWS;
    const worstYUnits = Math.max(Math.abs(yTopUnits), Math.abs(yBotUnits));
    const halfDiagUnits = Math.hypot(wUnits * 0.5, worstYUnits);
    if (halfDiagUnits > 0) {
      maxUnitPx = Math.min(maxUnitPx, (safeRadiusPx * 0.94) / halfDiagUnits);
    }
  }

  const clampedScale = Math.max(0.5, Math.min(1.5, Number.isFinite(userScale) ? userScale : 1));
  // Baseline fits cleanly at 1.0x (~82% of max chord), letting 1.5x push closer to rim safely.
  const unitPx = Math.min(maxUnitPx * 1.06, maxUnitPx * 0.82 * clampedScale);
  const lineWidthsPx = lineUnits.map((u) => u * unitPx);
  const blockWidthPx = Math.max(...lineWidthsPx, 0);
  const blockHeightPx = totalHeightUnits * unitPx;

  return {
    lines: [...lines],
    unitPx,
    blockWidthPx,
    blockHeightPx,
    lineWidthsPx,
    safeRadiusPx,
  };
}

/**
 * Fallback dot-matrix sampler for accented Vietnamese or extended Unicode glyphs
 * not present in the ASCII 5×7 lookup table. Samples a mini 2D canvas into a 5×7
 * binary dot grid so every character matches the exact CIJ dot-matrix aesthetic.
 */
let fallbackGlyphCanvas: HTMLCanvasElement | null = null;
const fallbackGlyphCache = new Map<string, readonly string[]>();

function sampleUnicodeDotGlyph(char: string): readonly string[] {
  const upper = char.toLocaleUpperCase('vi-VN');
  const direct = CIJ_DOT_GLYPHS_5X7[upper];
  if (direct) return direct;
  const cached = fallbackGlyphCache.get(upper);
  if (cached) return cached;

  if (typeof document === 'undefined') {
    return CIJ_DOT_GLYPHS_5X7['?'];
  }
  try {
    if (!fallbackGlyphCanvas) {
      fallbackGlyphCanvas = document.createElement('canvas');
      fallbackGlyphCanvas.width = 25;
      fallbackGlyphCanvas.height = 35;
    }
    const ctx = fallbackGlyphCanvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return CIJ_DOT_GLYPHS_5X7['?'];
    ctx.clearRect(0, 0, 25, 35);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 24px "Consolas", "Courier New", monospace';
    ctx.fillText(upper, 12.5, 18.5, 24);
    const data = ctx.getImageData(0, 0, 25, 35).data;

    const rows: string[] = [];
    for (let r = 0; r < GLYPH_ROWS; r += 1) {
      let row = '';
      for (let c = 0; c < GLYPH_COLS; c += 1) {
        let alphaSum = 0;
        for (let dy = 0; dy < 5; dy += 1) {
          for (let dx = 0; dx < 5; dx += 1) {
            const px = c * 5 + dx;
            const py = r * 5 + dy;
            alphaSum += data[(py * 25 + px) * 4 + 3];
          }
        }
        row += alphaSum / 25 >= 64 ? '#' : '.';
      }
      rows.push(row);
    }
    if (fallbackGlyphCache.size > 128) fallbackGlyphCache.clear();
    fallbackGlyphCache.set(upper, rows);
    return rows;
  } catch {
    return CIJ_DOT_GLYPHS_5X7['?'];
  }
}

/**
 * Deterministic tiny pseudo-random offset (-1..1) so CIJ ink droplets have subtle
 * authentic high-speed production line character without jittering between frames.
 */
function deterministicInkJitter(lineIdx: number, charIdx: number, row: number, col: number): number {
  const hash = Math.sin(lineIdx * 127.1 + charIdx * 311.7 + row * 74.7 + col * 19.3) * 43758.5453;
  return (hash - Math.floor(hash)) * 2 - 1;
}

/**
 * Render an authentic industrial bottom date/batch stamp onto a square transparent
 * HTMLCanvasElement sized for the conformal circular bottom decal UV space `[0..1]`.
 */
export function renderBottomDateCanvas(options: BottomDateRenderOptions): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const size = Math.max(256, Math.min(2048, Math.round(options.size ?? 1024)));
  const lines = normalizeBottomDateLines(options.text);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, size, size);
  if (!lines.length) return canvas;

  const font: BottomDateFont =
    options.font === 'dot-bold' || options.font === 'laser' ? options.font : 'dot-matrix';
  const inkColor =
    typeof options.color === 'string' && /^#[0-9a-f]{6}$/i.test(options.color)
      ? options.color
      : '#14181f';
  const rotationDeg = Number.isFinite(options.rotationDeg) ? options.rotationDeg! : 0;

  const layout = computeBottomDateLayout(lines, size, options.scale ?? 1);
  if (!(layout.unitPx > 0)) return canvas;

  ctx.save();
  ctx.translate(size * 0.5, size * 0.5);
  if (Math.abs(rotationDeg) > 1e-4) {
    ctx.rotate((rotationDeg * Math.PI) / 180);
  }

  // Subtle industrial ink bleed / soft halo makes droplets read as printed ink rather than harsh vector clip-art.
  ctx.fillStyle = inkColor;

  if (font === 'laser') {
    const lineHeightPx = LINE_ADVANCE_UNITS * layout.unitPx;
    const fontSizePx = GLYPH_ROWS * layout.unitPx * 1.18;
    const startY = -((lines.length - 1) * lineHeightPx) * 0.5;
    ctx.font = `700 ${fontSizePx.toFixed(2)}px "Consolas", "SFMono-Regular", "Menlo", "Courier New", monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = inkColor;
    ctx.lineWidth = Math.max(1.2, layout.unitPx * 0.16);
    ctx.globalAlpha = 0.92;
    for (let i = 0; i < lines.length; i += 1) {
      const y = startY + i * lineHeightPx;
      const lineText = lines[i].toLocaleUpperCase('vi-VN');
      ctx.fillText(lineText, 0, y, layout.safeRadiusPx * 1.85);
    }
    ctx.restore();
    return canvas;
  }

  const isBold = font === 'dot-bold';
  const baseRadius = layout.unitPx * (isBold ? 0.455 : 0.375);
  const startTopY = -layout.blockHeightPx * 0.5;

  // Pass 1: Soft micro ink spread halo around each printed droplet (simulates real MEK inkjet absorption).
  ctx.globalAlpha = isBold ? 0.24 : 0.2;
  const haloRadius = baseRadius * 1.24;
  for (let lineIdx = 0; lineIdx < lines.length; lineIdx += 1) {
    const chars = Array.from(lines[lineIdx]);
    const lineW = layout.lineWidthsPx[lineIdx];
    const lineStartX = -lineW * 0.5;
    const lineStartY = startTopY + lineIdx * LINE_ADVANCE_UNITS * layout.unitPx;

    for (let charIdx = 0; charIdx < chars.length; charIdx += 1) {
      const ch = chars[charIdx];
      if (ch === ' ') continue;
      const glyph = sampleUnicodeDotGlyph(ch);
      const charX = lineStartX + charIdx * CHAR_ADVANCE_UNITS * layout.unitPx;

      for (let r = 0; r < GLYPH_ROWS; r += 1) {
        const rowStr = glyph[r];
        for (let c = 0; c < GLYPH_COLS; c += 1) {
          if (rowStr[c] !== '#') continue;
          const jx = deterministicInkJitter(lineIdx, charIdx, r, c) * layout.unitPx * 0.032;
          const jy = deterministicInkJitter(lineIdx + 3, charIdx, c, r) * layout.unitPx * 0.032;
          const cx = charX + (c + 0.5) * layout.unitPx + jx;
          const cy = lineStartY + (r + 0.5) * layout.unitPx + jy;
          ctx.beginPath();
          ctx.arc(cx, cy, haloRadius, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }

  // Pass 2: Crisp primary circular ink droplets.
  ctx.globalAlpha = isBold ? 0.97 : 0.93;
  for (let lineIdx = 0; lineIdx < lines.length; lineIdx += 1) {
    const chars = Array.from(lines[lineIdx]);
    const lineW = layout.lineWidthsPx[lineIdx];
    const lineStartX = -lineW * 0.5;
    const lineStartY = startTopY + lineIdx * LINE_ADVANCE_UNITS * layout.unitPx;

    for (let charIdx = 0; charIdx < chars.length; charIdx += 1) {
      const ch = chars[charIdx];
      if (ch === ' ') continue;
      const glyph = sampleUnicodeDotGlyph(ch);
      const charX = lineStartX + charIdx * CHAR_ADVANCE_UNITS * layout.unitPx;

      for (let r = 0; r < GLYPH_ROWS; r += 1) {
        const rowStr = glyph[r];
        for (let c = 0; c < GLYPH_COLS; c += 1) {
          if (rowStr[c] !== '#') continue;
          const jx = deterministicInkJitter(lineIdx, charIdx, r, c) * layout.unitPx * 0.032;
          const jy = deterministicInkJitter(lineIdx + 3, charIdx, c, r) * layout.unitPx * 0.032;
          const rScale = 0.94 + Math.abs(deterministicInkJitter(lineIdx + 7, charIdx, r, c)) * 0.1;
          const cx = charX + (c + 0.5) * layout.unitPx + jx;
          const cy = lineStartY + (r + 0.5) * layout.unitPx + jy;
          ctx.beginPath();
          ctx.arc(cx, cy, baseRadius * rScale, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }

  ctx.restore();
  return canvas;
}

/**
 * Generate a transparent PNG Blob of the bottom date code suitable for Three.js
 * decal textures, 8K renders, packed cartons, local projects, and Cloud/Share exports.
 */
export function renderBottomDateBlob(options: BottomDateRenderOptions): Promise<Blob | null> {
  const lines = normalizeBottomDateLines(options.text);
  if (!lines.length) return Promise.resolve(null);
  const canvas = renderBottomDateCanvas(options);
  if (!canvas) return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob), 'image/png');
    } catch {
      resolve(null);
    }
  });
}
