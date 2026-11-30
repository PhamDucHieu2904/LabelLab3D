/**
 * Pure input-state helpers for Parametric Packaging CAD millimeter dimension fields (L / W / H).
 * Decouples live typing drafts from hard `[min, max]` clamping so users can freely clear,
 * backspace, type multi-digit numbers starting below `min`, enter decimals (`.` or `,`),
 * nudge with ArrowUp/ArrowDown, commit on Enter/blur, or cancel with Escape.
 */

export function formatDimensionInputValue(value: number): string {
  if (!Number.isFinite(value)) return '0';
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

/**
 * Keep only digits and at most one decimal point (normalizing `,` -> `.`),
 * capped to a sensible character length so pasted garbage never breaks layout.
 */
export function sanitizeDimensionDraft(raw: string): string {
  let out = '';
  let hasDot = false;
  for (let i = 0; i < raw.length && out.length < 8; i++) {
    const ch = raw[i];
    if (ch >= '0' && ch <= '9') {
      out += ch;
    } else if ((ch === '.' || ch === ',') && !hasDot) {
      hasDot = true;
      out += '.';
    }
  }
  return out;
}

/** Parse a sanitized draft string into a finite positive/zero number (rounded to 0.1 mm), or `null`. */
export function parseDimensionDraft(draft: string): number | null {
  const normalized = draft.trim().replace(',', '.');
  if (!normalized || normalized === '.') return null;
  const parsed = Number(normalized);
  if (!Number.isFinite(parsed) || parsed < 0) return null;
  return Math.round(parsed * 10) / 10;
}

/**
 * Decide whether a live keystroke should immediately update the 3D box preview:
 *  - Empty / incomplete / `< min`: return `null` so typing `1` -> `18` never snaps prematurely to `min`.
 *  - In `[min, max]`: return exact parsed value for instant 3D feedback.
 *  - Above `max`: preview at `max` without mutating the user's draft text until blur/Enter.
 */
export function resolveLiveDimensionUpdate(
  draft: string,
  min: number,
  max: number,
): number | null {
  const parsed = parseDimensionDraft(draft);
  if (parsed === null || parsed < min) return null;
  return Math.min(max, parsed);
}

/** Commit on Enter or blur: clamp finite draft to `[min, max]`, or return `null` to revert. */
export function commitDimensionDraft(
  draft: string,
  min: number,
  max: number,
): number | null {
  const parsed = parseDimensionDraft(draft);
  if (parsed === null) return null;
  return Math.max(min, Math.min(max, parsed));
}

/** Increment/decrement via ArrowUp/ArrowDown (supports Shift for 10 mm jumps). */
export function stepDimensionValue(
  current: number,
  delta: number,
  min: number,
  max: number,
): number {
  const base = Number.isFinite(current) ? current : min;
  const stepped = Math.round((base + delta) * 10) / 10;
  return Math.max(min, Math.min(max, stepped));
}

/**
 * Compute an ergonomic slider maximum that stays fine-grained for common box sizes while
 * expanding automatically whenever the user types or auto-fits a larger dimension (up to `hardMax`).
 */
export function resolveDimensionSliderMax(
  currentValue: number,
  sliderBaseMax: number,
  hardMax: number,
): number {
  const safeBase = Math.min(hardMax, Math.max(10, sliderBaseMax));
  const safeVal = Number.isFinite(currentValue) ? Math.ceil(currentValue) : safeBase;
  return Math.min(hardMax, Math.max(safeBase, safeVal));
}
