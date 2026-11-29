"use client";

import type { CSSProperties } from "react";
import styles from "./FoldZoneSlider.module.css";

export interface FoldZoneSliderProps {
  /** Current raw `foldProgress` value in `[min, max]`. */
  value: number;
  /** Minimum selectable `foldProgress` (`0` for full unfold, or `lidOpenMinFold` for lid-only mode). */
  min?: number;
  /** Maximum selectable `foldProgress` (defaults to `1`). */
  max?: number;
  step?: number;
  /** Template threshold separating full-flat unfold (`[0, lidOpenMinFold)`) from lid open/close (`[lidOpenMinFold, 1]`). */
  lidOpenMinFold: number;
  disabled?: boolean;
  tone?: "light" | "dark";
  ariaLabel: string;
  /** Label for the deep-blue full-unfold zone (e.g. "Mở phẳng" / "Full unfold"). */
  fullZoneLabel?: string;
  /** Label for the cyan lid open/close zone (e.g. "Mở/đóng nắp" / "Open/close lid"). */
  lidZoneLabel?: string;
  /** Show a subtle floating legend pill above the slider on hover/focus. */
  showLegendOnHover?: boolean;
  /** Optional custom CSS width (e.g. `"124px"` or `"clamp(96px, 32vw, 132px)"`). */
  className?: string;
  onChange: (nextValue: number) => void;
}

function clamp01(n: number): number {
  return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0;
}

function thumbCenterCss(fraction: number): string {
  const f = clamp01(fraction);
  if (f <= 0.001) return "0px";
  if (f >= 0.999) return "100%";
  return `calc(7px + (100% - 14px) * ${f.toFixed(4)})`;
}

function thumbRightOffsetCss(fraction: number): string {
  const f = clamp01(fraction);
  if (f >= 0.999) return "0px";
  if (f <= 0.001) return "100%";
  return `calc(7px + (100% - 14px) * ${(1 - f).toFixed(4)})`;
}

export default function FoldZoneSlider({
  value,
  min = 0,
  max = 1,
  step = 0.005,
  lidOpenMinFold,
  disabled = false,
  tone = "light",
  ariaLabel,
  fullZoneLabel = "Full unfold",
  lidZoneLabel = "Open/close lid",
  showLegendOnHover = false,
  className,
  onChange,
}: FoldZoneSliderProps) {
  const safeMin = Math.max(0, Math.min(0.99, min));
  const safeMax = Math.max(safeMin + 0.01, Math.min(1, max));
  const span = safeMax - safeMin;
  const clampedValue = Math.max(safeMin, Math.min(safeMax, Number.isFinite(value) ? value : safeMax));
  const t = clamp01((clampedValue - safeMin) / span);

  const isLidOnlyMode = safeMin > 0.01;
  const clampedSplit = clamp01(lidOpenMinFold);
  const hasTwoZones = !isLidOnlyMode && clampedSplit > 0.02 && clampedSplit < 0.99;
  const splitFrac = hasTwoZones ? clamp01((clampedSplit - safeMin) / span) : 1;
  const splitPct = Math.round(clampedSplit * 100);

  const inLidZone = isLidOnlyMode || (hasTwoZones && t >= splitFrac - 0.004);
  const splitLeftCss = `calc(7px + (100% - 14px) * ${splitFrac.toFixed(4)})`;

  const blueFillWidth = hasTwoZones
    ? thumbCenterCss(Math.min(t, splitFrac))
    : !isLidOnlyMode
      ? thumbCenterCss(t)
      : "0px";

  const showCyanFill = isLidOnlyMode ? t > 0.001 : hasTwoZones && t > splitFrac + 0.001;
  const cyanFillStyle: CSSProperties = isLidOnlyMode
    ? { left: "0px", width: thumbCenterCss(t) }
    : { left: splitLeftCss, right: thumbRightOffsetCss(t) };

  const titleText = isLidOnlyMode
    ? lidZoneLabel
    : hasTwoZones
      ? `${fullZoneLabel} (0–${splitPct}%) · ${lidZoneLabel} (${splitPct}–100%)`
      : `${fullZoneLabel} (0–100%)`;

  return (
    <div
      className={`${styles.wrap} ${tone === "dark" ? styles.wrapDark : ""} ${className ?? ""}`}
      data-zone={inLidZone ? "lid" : "full"}
      data-disabled={disabled ? "true" : undefined}
    >
      {/* Visual 2-zone track (Deep Blue = full unfold flat, Cyan = open/close lid) */}
      <div
        className={`${styles.track} ${
          isLidOnlyMode || hasTwoZones ? styles.trackCyanBase : styles.trackBlueBase
        }`}
        aria-hidden="true"
      >
        {hasTwoZones && (
          <span className={styles.blueZoneBase} style={{ width: splitLeftCss }} />
        )}
        {!isLidOnlyMode && t > 0.001 && (
          <span className={styles.blueZoneFill} style={{ width: blueFillWidth }} />
        )}
        {showCyanFill && (
          <span className={styles.cyanZoneFill} style={cyanFillStyle} />
        )}
      </div>

      {/* Crisp divider notch marking the exact boundary between full-unfold and lid-open */}
      {hasTwoZones && (
        <span
          className={styles.zoneDivider}
          style={{ left: splitLeftCss }}
          aria-hidden="true"
        />
      )}

      <input
        type="range"
        className={styles.input}
        aria-label={ariaLabel}
        title={titleText}
        min={safeMin}
        max={safeMax}
        step={step}
        disabled={disabled}
        value={clampedValue}
        onChange={(e) => onChange(Number(e.target.value))}
      />

      {showLegendOnHover && !isLidOnlyMode && (
        <div className={styles.legendPopover} role="tooltip" aria-hidden="true">
          <span className={`${styles.legendItem} ${!inLidZone ? styles.legendItemActive : ""}`}>
            <span className={`${styles.legendDot} ${styles.legendDotBlue}`} />
            <span>
              {fullZoneLabel} ({hasTwoZones ? `0–${splitPct}%` : "0–100%"})
            </span>
          </span>
          {hasTwoZones && (
            <>
              <span className={styles.legendSep} />
              <span className={`${styles.legendItem} ${inLidZone ? styles.legendItemActive : ""}`}>
                <span className={`${styles.legendDot} ${styles.legendDotCyan}`} />
                <span>
                  {lidZoneLabel} ({splitPct}–100%)
                </span>
              </span>
            </>
          )}
        </div>
      )}
    </div>
  );
}
