"use client";

import { memo, useRef } from "react";
import { ImagePlus, Palette, Trash2 } from "lucide-react";
import type {
  GarmentArtworkState,
  GarmentPrintZoneId,
  GarmentZoneArtwork,
  SolvedGarmentPattern,
} from "@/lib/apparel/types";
import { formatGarmentMeasure } from "@/lib/apparel/grading";
import { useLocale } from "../LocaleProvider";
import styles from "./ApparelStudio.module.css";

interface Props {
  solved: SolvedGarmentPattern;
  artwork: GarmentArtworkState;
  selectedZone: GarmentPrintZoneId;
  tone: "studio" | "pink" | "white" | "dark";
  disabled?: boolean;
  onSelectZone: (zone: GarmentPrintZoneId) => void;
  onUploadZoneImage: (zone: GarmentPrintZoneId, file: File) => void;
  onUpdateZoneTransform: (zone: GarmentPrintZoneId, patch: Partial<GarmentZoneArtwork>) => void;
  onClearZone: (zone: GarmentPrintZoneId) => void;
  onClearAll: () => void;
}

const ZONE_META: ReadonlyArray<{
  id: GarmentPrintZoneId;
  labelVi: string;
  labelEn: string;
}> = [
  { id: "front", labelVi: "Mặt trước", labelEn: "Front Chest" },
  { id: "back", labelVi: "Mặt sau", labelEn: "Back Print" },
  { id: "left-sleeve", labelVi: "Tay trái", labelEn: "Left Sleeve" },
  { id: "right-sleeve", labelVi: "Tay phải", labelEn: "Right Sleeve" },
];

function ApparelArtworkPanel({
  solved,
  artwork,
  selectedZone,
  tone,
  disabled = false,
  onSelectZone,
  onUploadZoneImage,
  onUpdateZoneTransform,
  onClearZone,
  onClearAll,
}: Props) {
  const { locale } = useLocale();
  const isVi = locale === "vi";
  const fileInputRef = useRef<HTMLInputElement>(null);

  const activeZoneArt = artwork.zones[selectedZone];
  const zoneSpec = solved.printZones.find((z) => z.zoneId === selectedZone);
  const hasAnyArt = Object.values(artwork.zones).some((z) => Boolean(z?.imageUrl));

  return (
    <div className={styles.root} data-tone={tone}>
      <div className={styles.card}>
        <div className={styles.cardHeader}>
          <span className={styles.cardTitle}>
            <Palette size={14} />
            {isVi ? "Vị trí in trên áo" : "Garment Print Zones"}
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

        <div className={styles.zoneTabs} role="group" aria-label="Print zones">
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

        {zoneSpec && (
          <div className={styles.muted}>
            {isVi ? "Khung in tiêu chuẩn:" : "Standard print box:"}{" "}
            <strong>
              {formatGarmentMeasure(zoneSpec.widthCm, solved.params.unit)} ×{" "}
              {formatGarmentMeasure(zoneSpec.heightCm, solved.params.unit)}
            </strong>
          </div>
        )}
      </div>

      <div className={styles.card}>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/svg+xml"
          style={{ display: "none" }}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onUploadZoneImage(selectedZone, file);
            e.target.value = "";
          }}
        />

        {activeZoneArt?.imageUrl ? (
          <>
            <div className={styles.previewStrip}>
              <img
                src={activeZoneArt.imageUrl}
                alt={activeZoneArt.artworkName ?? "Print preview"}
                className={styles.previewImg}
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
                    className={styles.actionBtn}
                    style={{ height: 24, fontSize: 10.5 }}
                    disabled={disabled}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    {isVi ? "Đổi hình" : "Replace"}
                  </button>
                  <button
                    type="button"
                    className={styles.actionBtn}
                    style={{ height: 24, fontSize: 10.5 }}
                    disabled={disabled}
                    onClick={() => onClearZone(selectedZone)}
                  >
                    <Trash2 size={11} />
                  </button>
                </div>
              </div>
            </div>

            {selectedZone === "front" && (
              <div className={styles.pillGrid3}>
                <button
                  type="button"
                  className={styles.actionBtn}
                  style={{ height: 26, fontSize: 10.5 }}
                  onClick={() =>
                    onUpdateZoneTransform("front", {
                      scale: 0.72,
                      offsetX: 0,
                      offsetY: 0.08,
                      rotationDeg: 0,
                    })
                  }
                >
                  {isVi ? "Giữa ngực" : "Center"}
                </button>
                <button
                  type="button"
                  className={styles.actionBtn}
                  style={{ height: 26, fontSize: 10.5 }}
                  onClick={() =>
                    onUpdateZoneTransform("front", {
                      scale: 0.28,
                      offsetX: 0.24,
                      offsetY: 0.28,
                      rotationDeg: 0,
                    })
                  }
                >
                  {isVi ? "Logo túi ngực" : "Left Chest"}
                </button>
                <button
                  type="button"
                  className={styles.actionBtn}
                  style={{ height: 26, fontSize: 10.5 }}
                  onClick={() =>
                    onUpdateZoneTransform("front", {
                      scale: 0.96,
                      offsetX: 0,
                      offsetY: 0.02,
                      rotationDeg: 0,
                    })
                  }
                >
                  {isVi ? "In tràn khung" : "Full Front"}
                </button>
              </div>
            )}

            <div className={styles.sliderList}>
              <div className={styles.sliderRow}>
                <div className={styles.sliderHead}>
                  <span>{isVi ? "Kích thước hình in" : "Print Scale"}</span>
                  <span className={styles.sliderValue}>
                    {Math.round(activeZoneArt.scale * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  className={styles.rangeInput}
                  min={0.15}
                  max={1.6}
                  step={0.02}
                  value={activeZoneArt.scale}
                  disabled={disabled}
                  onChange={(e) =>
                    onUpdateZoneTransform(selectedZone, { scale: Number(e.target.value) })
                  }
                />
              </div>

              <div className={styles.sliderRow}>
                <div className={styles.sliderHead}>
                  <span>{isVi ? "Dịch ngang (Trái / Phải)" : "Horizontal Offset"}</span>
                  <span className={styles.sliderValue}>
                    {Math.round(activeZoneArt.offsetX * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  className={styles.rangeInput}
                  min={-0.45}
                  max={0.45}
                  step={0.01}
                  value={activeZoneArt.offsetX}
                  disabled={disabled}
                  onChange={(e) =>
                    onUpdateZoneTransform(selectedZone, { offsetX: Number(e.target.value) })
                  }
                />
              </div>

              <div className={styles.sliderRow}>
                <div className={styles.sliderHead}>
                  <span>{isVi ? "Dịch dọc (Lên / Xuống)" : "Vertical Offset"}</span>
                  <span className={styles.sliderValue}>
                    {Math.round(activeZoneArt.offsetY * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  className={styles.rangeInput}
                  min={-0.45}
                  max={0.45}
                  step={0.01}
                  value={activeZoneArt.offsetY}
                  disabled={disabled}
                  onChange={(e) =>
                    onUpdateZoneTransform(selectedZone, { offsetY: Number(e.target.value) })
                  }
                />
              </div>

              <div className={styles.sliderRow}>
                <div className={styles.sliderHead}>
                  <span>{isVi ? "Xoay hình" : "Rotation"}</span>
                  <span className={styles.sliderValue}>{Math.round(activeZoneArt.rotationDeg)}°</span>
                </div>
                <input
                  type="range"
                  className={styles.rangeInput}
                  min={-180}
                  max={180}
                  step={1}
                  value={activeZoneArt.rotationDeg}
                  disabled={disabled}
                  onChange={(e) =>
                    onUpdateZoneTransform(selectedZone, { rotationDeg: Number(e.target.value) })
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
            onClick={() => fileInputRef.current?.click()}
          >
            <ImagePlus size={22} color="#2563eb" />
            <strong style={{ fontSize: 12 }}>
              {isVi ? "Tải hình in lên vùng này" : "Upload Artwork for This Zone"}
            </strong>
            <span className={styles.muted}>
              {isVi
                ? "PNG nền trong suốt, SVG, JPG hoặc WebP — tự động uốn cong theo nếp nhăn vải!"
                : "Transparent PNG, SVG, JPG or WebP — wraps naturally over fabric wrinkles!"}
            </span>
          </button>
        )}
      </div>
    </div>
  );
}

export default memo(ApparelArtworkPanel);
