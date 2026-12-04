"use client";

import { memo } from "react";
import { ImagePlus, Layers, MousePointerClick, Palette, Trash2 } from "lucide-react";
import type {
  GarmentArtworkState,
  GarmentPrintZoneId,
  GarmentZoneArtwork,
  SolvedGarmentPattern,
} from "@/lib/apparel/types";
import { estimatePanelPhysicalSizeCm } from "@/lib/apparel/panel-dieline";
import { formatGarmentMeasure } from "@/lib/apparel/grading";
import { useLocale } from "../LocaleProvider";
import styles from "./ApparelStudio.module.css";

interface Props {
  solved: SolvedGarmentPattern;
  artwork: GarmentArtworkState;
  selectedZone: GarmentPrintZoneId;
  panelSizes?: Partial<Record<GarmentPrintZoneId, { widthCm: number; heightCm: number }>>;
  tone: "studio" | "pink" | "white" | "dark";
  disabled?: boolean;
  onSelectZone: (zone: GarmentPrintZoneId) => void;
  onOpenZoneEditor: (zone: GarmentPrintZoneId) => void;
  onUpdateZoneTransform: (zone: GarmentPrintZoneId, patch: Partial<GarmentZoneArtwork>) => void;
  onClearZone: (zone: GarmentPrintZoneId) => void;
  onClearAll: () => void;
}

const ZONE_META: ReadonlyArray<{
  id: GarmentPrintZoneId;
  labelVi: string;
  labelEn: string;
}> = [
  { id: "front", labelVi: "Mặt trước", labelEn: "Front Panel" },
  { id: "back", labelVi: "Mặt sau", labelEn: "Back Panel" },
  { id: "left-sleeve", labelVi: "Tay trái", labelEn: "Left Sleeve" },
  { id: "right-sleeve", labelVi: "Tay phải", labelEn: "Right Sleeve" },
];

function ApparelArtworkPanel({
  solved,
  artwork,
  selectedZone,
  panelSizes,
  tone,
  disabled = false,
  onSelectZone,
  onOpenZoneEditor,
  onUpdateZoneTransform,
  onClearZone,
  onClearAll,
}: Props) {
  const { locale } = useLocale();
  const isVi = locale === "vi";

  const activeZoneArt = artwork.zones[selectedZone];
  const activeMeta = ZONE_META.find((z) => z.id === selectedZone) ?? ZONE_META[0];
  const activeSize =
    panelSizes?.[selectedZone] ?? estimatePanelPhysicalSizeCm(solved.params, selectedZone);
  const hasAnyArt = Object.values(artwork.zones).some((z) => Boolean(z?.imageUrl));
  const unit = solved.params.unit;

  return (
    <div className={styles.root} data-tone={tone}>
      <div className={styles.card}>
        <div className={styles.cardHeader}>
          <span className={styles.cardTitle}>
            <Palette size={14} />
            {isVi ? "Mockup toàn áo (Dieline)" : "Full-Garment Panel Mockup"}
          </span>
          {hasAnyArt && (
            <button
              type="button"
              className={styles.actionBtn}
              style={{ height: 24, padding: "0 7px", fontSize: 10.5 }}
              disabled={disabled}
              onClick={onClearAll}
            >
              {isVi ? "Xóa hết" : "Clear All"}
            </button>
          )}
        </div>

        <p className={styles.muted}>
          <MousePointerClick
            size={12}
            style={{ display: "inline", verticalAlign: "-2px", marginRight: 4 }}
          />
          {isVi
            ? "Click trực tiếp mặt trước, mặt sau hoặc cánh tay trên áo 3D (hoặc chọn bên dưới) để mở Panel mockup nhãn kèm dieline chuẩn form áo."
            : "Click directly on the front, back, or sleeves in 3D (or select below) to open the exact pattern dieline mockup editor."}
        </p>

        <div className={styles.zoneTabs} role="group" aria-label="Garment panels">
          {ZONE_META.map((z) => {
            const hasImg = Boolean(artwork.zones[z.id]?.imageUrl);
            return (
              <button
                key={z.id}
                type="button"
                className={styles.zoneTab}
                aria-pressed={selectedZone === z.id}
                disabled={disabled}
                onClick={() => onSelectZone(z.id)}
              >
                <span>{isVi ? z.labelVi : z.labelEn}</span>
                {hasImg && <span className={styles.zoneDot} aria-hidden="true" />}
              </button>
            );
          })}
        </div>

        <div className={styles.muted}>
          {isVi ? "Khổ mặt rập toàn phần:" : "Full panel pattern size:"}{" "}
          <strong>
            {formatGarmentMeasure(activeSize.widthCm, unit)} ×{" "}
            {formatGarmentMeasure(activeSize.heightCm, unit)}
          </strong>
        </div>
      </div>

      <div className={styles.card}>
        <div className={styles.cardHeader}>
          <span className={styles.cardTitle}>
            <Layers size={14} />
            {isVi ? activeMeta.labelVi : activeMeta.labelEn}
          </span>
          <span className={styles.badge}>
            {isVi ? "Toàn mặt" : "Full Panel"}
          </span>
        </div>

        {activeZoneArt?.imageUrl ? (
          <>
            <div className={styles.previewStrip}>
              <img
                src={activeZoneArt.imageUrl}
                alt={activeZoneArt.artworkName ?? "Print preview"}
                className={styles.previewImg}
                style={{ backgroundColor: solved.params.baseColor }}
              />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div
                  style={{
                    fontWeight: 700,
                    fontSize: 11.5,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {activeZoneArt.artworkName ?? "Artwork"}
                </div>
                <div style={{ display: "flex", gap: 6, marginTop: 4 }}>
                  <button
                    type="button"
                    className={`${styles.actionBtn} ${styles.actionBtnPrimary}`}
                    style={{ height: 26, fontSize: 10.5, flex: 1 }}
                    disabled={disabled}
                    onClick={() => onOpenZoneEditor(selectedZone)}
                  >
                    {isVi ? "Mở Panel Mockup" : "Edit on Dieline"}
                  </button>
                  <button
                    type="button"
                    className={styles.actionBtn}
                    style={{ height: 26, fontSize: 10.5 }}
                    disabled={disabled}
                    aria-label={isVi ? "Xóa thiết kế mặt này" : "Clear panel artwork"}
                    onClick={() => onClearZone(selectedZone)}
                  >
                    <Trash2 size={11} />
                  </button>
                </div>
              </div>
            </div>

            <div className={styles.sliderList}>
              <div className={styles.sliderRow}>
                <div className={styles.sliderHead}>
                  <span>{isVi ? "Độ đậm mực in (Opacity)" : "Print Ink Opacity"}</span>
                  <span className={styles.sliderValue}>
                    {Math.round((activeZoneArt.opacity ?? 1) * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  className={styles.rangeInput}
                  min={0.15}
                  max={1}
                  step={0.02}
                  value={activeZoneArt.opacity ?? 1}
                  disabled={disabled}
                  onChange={(e) =>
                    onUpdateZoneTransform(selectedZone, { opacity: Number(e.target.value) })
                  }
                />
              </div>
            </div>
          </>
        ) : (
          <button
            type="button"
            className={styles.uploadDrop}
            disabled={disabled}
            onClick={() => onOpenZoneEditor(selectedZone)}
          >
            <ImagePlus size={22} color="#2563eb" />
            <strong style={{ fontSize: 12 }}>
              {isVi
                ? `Mở Panel Mockup · ${activeMeta.labelVi}`
                : `Open Mockup Panel · ${activeMeta.labelEn}`}
            </strong>
            <span className={styles.muted}>
              {isVi
                ? "Tự do đặt logo ở mọi vị trí hoặc in tràn toàn áo theo đúng dieline thực tế của mẫu áo này."
                : "Place logos anywhere or design full all-over prints guided by the exact pattern dieline of this shirt."}
            </span>
          </button>
        )}
      </div>
    </div>
  );
}

export default memo(ApparelArtworkPanel);
