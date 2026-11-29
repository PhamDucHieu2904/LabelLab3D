"use client";

import { ArrowRight, Check, Sticker } from "lucide-react";
import {
  DEFAULT_PAPER_CUP_MODEL_ID,
  getPaperCupSizesForModel,
  getPaperCupSpec,
} from "@/lib/labellab/paper-cups";
import { useLocale } from "./LocaleProvider";
import styles from "./CupSizePanel.module.css";

interface Props {
  modelId: string;
  theme: "pink" | "white" | "dark" | "studio";
  disabled?: boolean;
  onSelectSize: (modelId: string) => void;
  onOpenLabelTool: () => void;
}

export default function CupSizePanel({
  modelId,
  theme,
  disabled = false,
  onSelectSize,
  onOpenLabelTool,
}: Props) {
  const { t } = useLocale();
  const copy = t.studio.cupSizePanel;
  const sizes = getPaperCupSizesForModel(modelId);
  const active =
    getPaperCupSpec(modelId) ??
    getPaperCupSpec(DEFAULT_PAPER_CUP_MODEL_ID) ??
    sizes[0];

  return (
    <section
      className={styles.root}
      data-tool-section="materials"
      data-theme={theme}
      aria-label={t.studio.rail.headingCupSize}
    >
      <p className={styles.subtitle}>{copy.subtitle}</p>

      <div className={styles.grid} role="group" aria-label={t.studio.rail.headingCupSize}>
        {sizes.map((spec) => {
          const selected = spec.id === active.id;
          return (
            <button
              key={spec.id}
              type="button"
              className={styles.sizeBtn}
              aria-pressed={selected}
              disabled={disabled}
              title={`${spec.oz} oz (${spec.volumeMl} mL) — Ø${spec.topDiameterMm}×Ø${spec.bottomDiameterMm}×${spec.heightMm} mm`}
              onClick={() => onSelectSize(spec.id)}
            >
              <span className={styles.sizeTop}>
                <span className={styles.sizeOz}>{spec.oz} oz</span>
                {selected ? (
                  <Check size={13} className={styles.checkIcon} aria-hidden="true" />
                ) : spec.popular ? (
                  <span className={styles.popularDot}>{copy.popularBadge}</span>
                ) : null}
              </span>
              <span className={styles.sizeMl}>{spec.volumeMl} mL</span>
              <span className={styles.sizeDims}>
                Ø{spec.topDiameterMm} × {spec.heightMm} mm
              </span>
            </button>
          );
        })}
      </div>

      <div className={styles.specCard}>
        <div className={styles.specRow}>
          <span className={styles.specLabel}>{copy.dimensionsLabel}</span>
          <span className={styles.specValue}>
            {copy.topBottomHeight(active.topDiameterMm, active.bottomDiameterMm, active.heightMm)}
          </span>
        </div>
        <div className={styles.specRow}>
          <span className={styles.specLabel}>{copy.dielineFrameLabel}</span>
          <span className={styles.specValue}>
            {copy.dielineFrameValue(active.frameWidthMm, active.frameHeightMm, active.sweepDeg)}
          </span>
        </div>
        <div className={styles.dielinePreview} aria-hidden="true">
          <img src={active.guideSrc} alt="" />
        </div>
        <button
          type="button"
          className={styles.labelCta}
          disabled={disabled}
          onClick={onOpenLabelTool}
        >
          <Sticker size={14} aria-hidden="true" />
          <span>{copy.openLabelCta}</span>
          <ArrowRight size={13} aria-hidden="true" />
        </button>
      </div>
    </section>
  );
}
