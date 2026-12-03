"use client";

import { ArrowRight, Check, Sticker } from "lucide-react";
import {
  DEFAULT_BOX_POUCH_MODEL_ID,
  getBoxPouchSizesForModel,
  getBoxPouchSpec,
} from "@/lib/labellab/box-pouches";
import { useLocale } from "./LocaleProvider";
import styles from "./CupSizePanel.module.css";

interface Props {
  modelId: string;
  theme: "pink" | "white" | "dark" | "studio";
  disabled?: boolean;
  onSelectSize: (modelId: string) => void;
  onOpenLabelTool: () => void;
}

export default function PouchSizePanel({
  modelId,
  theme,
  disabled = false,
  onSelectSize,
  onOpenLabelTool,
}: Props) {
  const { t } = useLocale();
  const copy = t.studio.pouchSizePanel;
  const sizes = getBoxPouchSizesForModel(modelId);
  const active =
    getBoxPouchSpec(modelId) ??
    getBoxPouchSpec(DEFAULT_BOX_POUCH_MODEL_ID) ??
    sizes[0];

  if (!active) return null;

  const formatVolume = (volumeMl: number) =>
    volumeMl >= 1000 ? `${Number((volumeMl / 1000).toFixed(2))} L` : `${volumeMl} mL`;

  return (
    <section
      className={styles.root}
      data-tool-section="materials"
      data-theme={theme}
      aria-label={t.studio.rail.headingPouchSize}
    >
      <p className={styles.subtitle}>{copy.subtitle}</p>

      <div className={styles.grid} role="group" aria-label={t.studio.rail.headingPouchSize}>
        {sizes.map((spec) => {
          const selected = spec.id === active.id;
          return (
            <button
              key={spec.id}
              type="button"
              className={styles.sizeBtn}
              aria-pressed={selected}
              disabled={disabled}
              title={`${spec.weightLabel} (${formatVolume(spec.volumeMl)}) — ${spec.widthMm}×${spec.heightMm}×${spec.gussetMm} mm`}
              onClick={() => onSelectSize(spec.id)}
            >
              <span className={styles.sizeTop}>
                <span className={styles.sizeOz}>{spec.weightLabel}</span>
                {selected ? (
                  <Check size={13} className={styles.checkIcon} aria-hidden="true" />
                ) : spec.popular ? (
                  <span className={styles.popularDot}>{copy.popularBadge}</span>
                ) : null}
              </span>
              <span className={styles.sizeMl}>~{formatVolume(spec.volumeMl)}</span>
              <span className={styles.sizeDims}>
                {spec.widthMm}×{spec.heightMm}×{spec.gussetMm} mm
              </span>
            </button>
          );
        })}
      </div>

      <div className={styles.specCard}>
        <div className={styles.specRow}>
          <span className={styles.specLabel}>{copy.dimensionsLabel}</span>
          <span className={styles.specValue}>
            {copy.widthHeightGusset(active.widthMm, active.heightMm, active.gussetMm)}
          </span>
        </div>
        <div className={styles.specRow}>
          <span className={styles.specLabel}>{copy.dielineFrameLabel}</span>
          <span className={styles.specValue}>
            {copy.dielineFrameValue(active.frameWidthMm, active.frameHeightMm)}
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
