"use client";

import {
  Box,
  Columns2,
  FileCode2,
  Minus,
  Plus,
  RotateCcw,
  Ruler,
  Scan,
  Sparkles,
  Waves,
} from "lucide-react";
import type { WrinkleMode } from "@/lib/apparel/types";
import { useLocale } from "../LocaleProvider";
import pkgStyles from "../packaging/PackagingStudio.module.css";

export type ApparelViewMode = "3d" | "split" | "2d";

export interface ApparelCameraPreset {
  readonly id: string;
  readonly label: string;
  readonly labelVi: string;
  readonly yawDeg: number;
  readonly pitchDeg: number;
  readonly fov: number;
}

export const APPAREL_CAMERA_PRESETS: readonly ApparelCameraPreset[] = Object.freeze([
  { id: "iso", label: "3/4", labelVi: "3/4", yawDeg: 24, pitchDeg: 8, fov: 30 },
  { id: "front", label: "Front", labelVi: "Trước", yawDeg: 0, pitchDeg: 4, fov: 28 },
  { id: "back", label: "Back", labelVi: "Sau", yawDeg: 180, pitchDeg: 4, fov: 28 },
  { id: "side", label: "Side", labelVi: "Hông", yawDeg: 88, pitchDeg: 6, fov: 28 },
  { id: "collar", label: "Collar", labelVi: "Cổ áo", yawDeg: 14, pitchDeg: 28, fov: 18 },
]);

interface Props {
  wrinkleMode: WrinkleMode;
  viewMode: ApparelViewMode;
  showDimensions: boolean;
  showPrintGuides: boolean;
  activeCameraId: string;
  unit: "cm" | "mm";
  disabled?: boolean;
  onChangeWrinkleMode: (mode: WrinkleMode) => void;
  onViewModeChange: (mode: ApparelViewMode) => void;
  onToggleDimensions: () => void;
  onTogglePrintGuides: () => void;
  onSelectCamera: (preset: ApparelCameraPreset) => void;
  onZoom: (factor: number) => void;
  onResetCamera: () => void;
}

export default function ApparelBottomDock({
  wrinkleMode,
  viewMode,
  showDimensions,
  showPrintGuides,
  activeCameraId,
  unit,
  disabled = false,
  onChangeWrinkleMode,
  onViewModeChange,
  onToggleDimensions,
  onTogglePrintGuides,
  onSelectCamera,
  onZoom,
  onResetCamera,
}: Props) {
  const { locale } = useLocale();
  const isVi = locale === "vi";

  return (
    <div
      className={pkgStyles.bottomDock}
      role="toolbar"
      aria-label={isVi ? "Thanh điều khiển áo 3D và rập 2D" : "Apparel 3D and 2D pattern controls"}
    >
      {/* Quick Realistic Surface Toggle: Smooth (Phẳng) vs Wrinkled (Có nếp nhăn) + View Mode */}
      <div className={pkgStyles.dockPill}>
        <button
          type="button"
          className={pkgStyles.dockIconBtn}
          aria-pressed={wrinkleMode === "smooth"}
          disabled={disabled}
          onClick={() => onChangeWrinkleMode("smooth")}
          title={isVi ? "Mô hình phẳng không nếp nhăn (đã là phẳng)" : "Smooth steamed garment without wrinkles"}
        >
          <Sparkles size={14} />
          <span>{isVi ? "Phẳng" : "Smooth"}</span>
        </button>
        <button
          type="button"
          className={pkgStyles.dockIconBtn}
          aria-pressed={wrinkleMode === "wrinkled"}
          disabled={disabled}
          onClick={() => onChangeWrinkleMode("wrinkled")}
          title={isVi ? "Mô hình có nếp nhăn & gợn vải mềm tự nhiên như mặc thật" : "Natural worn fabric wrinkles and soft drape"}
        >
          <Waves size={14} />
          <span>{isVi ? "Có nếp nhăn" : "Wrinkled"}</span>
        </button>

        <span className={pkgStyles.dockDivider} />

        {/* View Mode: 3D | Split 2D/3D | 2D Dieline Pattern */}
        <button
          type="button"
          className={pkgStyles.dockIconBtn}
          aria-pressed={viewMode === "3d"}
          disabled={disabled}
          onClick={() => onViewModeChange("3d")}
          title="3D"
        >
          <Box size={14} /> <span>3D</span>
        </button>
        <button
          type="button"
          className={pkgStyles.dockIconBtn}
          aria-pressed={viewMode === "split"}
          disabled={disabled}
          onClick={() => onViewModeChange("split")}
          title={isVi ? "Xem song song Rập 2D & Áo 3D" : "Split 2D Pattern & 3D Garment"}
        >
          <Columns2 size={14} /> <span>{isVi ? "Song song" : "Split"}</span>
        </button>
        <button
          type="button"
          className={pkgStyles.dockIconBtn}
          aria-pressed={viewMode === "2d"}
          disabled={disabled}
          onClick={() => onViewModeChange("2d")}
          title={isVi ? "Bản vẽ Rập / Dieline áo chuẩn 1:1" : "1:1 Garment Pattern Dieline"}
        >
          <FileCode2 size={14} /> <span>{isVi ? "Rập 2D" : "2D"}</span>
        </button>

        <span className={pkgStyles.dockDivider} />

        <button
          type="button"
          className={pkgStyles.dockIconBtn}
          aria-pressed={showDimensions}
          disabled={disabled}
          onClick={onToggleDimensions}
          title={isVi ? "Bật/tắt thước thông số 3D" : "Toggle 3D measurement rulers"}
        >
          <Ruler size={14} /> <span>{unit}</span>
        </button>
        <button
          type="button"
          className={pkgStyles.dockIconBtn}
          aria-pressed={showPrintGuides}
          disabled={disabled}
          onClick={onTogglePrintGuides}
          title={isVi ? "Hiển thị đường may & rập vùng in toàn áo" : "Show full-panel seam & print guides"}
        >
          <Scan size={14} /> <span>{isVi ? "Vùng in" : "Print"}</span>
        </button>
      </div>

      {/* Garment Studio Camera Angles & Zoom */}
      {viewMode !== "2d" && (
        <div className={pkgStyles.dockPill}>
          {APPAREL_CAMERA_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              className={pkgStyles.dockIconBtn}
              aria-pressed={activeCameraId === preset.id}
              disabled={disabled}
              onClick={() => onSelectCamera(preset)}
            >
              {isVi ? preset.labelVi : preset.label}
            </button>
          ))}
          <span className={pkgStyles.dockDivider} />
          <button
            type="button"
            className={pkgStyles.dockIconBtn}
            aria-label={isVi ? "Thu nhỏ" : "Zoom out"}
            disabled={disabled}
            onClick={() => onZoom(1 / 1.15)}
          >
            <Minus size={14} />
          </button>
          <button
            type="button"
            className={pkgStyles.dockIconBtn}
            aria-label={isVi ? "Phóng to" : "Zoom in"}
            disabled={disabled}
            onClick={() => onZoom(1.15)}
          >
            <Plus size={14} />
          </button>
          <button
            type="button"
            className={pkgStyles.dockIconBtn}
            aria-label={isVi ? "Đặt lại góc nhìn" : "Reset view"}
            title={isVi ? "Đặt lại góc nhìn" : "Reset view"}
            disabled={disabled}
            onClick={onResetCamera}
          >
            <RotateCcw size={13} />
          </button>
        </div>
      )}
    </div>
  );
}
