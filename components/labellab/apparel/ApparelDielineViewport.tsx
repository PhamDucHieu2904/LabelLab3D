"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Download, Minus, Plus, RotateCcw, Ruler } from "lucide-react";
import type {
  GarmentPartGroup,
  GarmentPrintZoneId,
  MeasurementUnit,
  SolvedGarmentPattern,
} from "@/lib/apparel/types";
import { exportApparelPatternSvg } from "@/lib/apparel/exporters/pattern-dieline";
import { formatGarmentMeasure } from "@/lib/apparel/grading";
import { useLocale } from "../LocaleProvider";
import pkgStyles from "../packaging/PackagingStudio.module.css";

const MIN_ZOOM = 0.25;
const MAX_ZOOM = 8;
const DRAG_THRESHOLD_PX = 5;

function clampZoom(z: number): number {
  return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, z));
}

interface Props {
  solved: SolvedGarmentPattern;
  fullWidth?: boolean;
  highlightPartGroup?: GarmentPartGroup | null;
  disabled?: boolean;
  onChangeUnit: (unit: MeasurementUnit) => void;
  onSelectZone?: (zoneId: GarmentPrintZoneId) => void;
  onDownloadPattern: (format: "svg" | "pdf" | "dxf") => void;
}

function ApparelDielineViewport({
  solved,
  fullWidth = false,
  highlightPartGroup,
  disabled = false,
  onChangeUnit,
  onSelectZone,
  onDownloadPattern,
}: Props) {
  const { locale } = useLocale();
  const isVi = locale === "vi";

  const [showDimensions, setShowDimensions] = useState(true);
  const [view, setView] = useState({ zoom: 1, panX: 0, panY: 0 });
  const [dragging, setDragging] = useState(false);

  const viewportRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originPanX: number;
    originPanY: number;
    moved: boolean;
  } | null>(null);
  const suppressClickRef = useRef(false);

  const resetView = useCallback(() => {
    setView({ zoom: 1, panX: 0, panY: 0 });
  }, []);

  const zoomAtPoint = useCallback((factor: number, clientX?: number, clientY?: number) => {
    const el = viewportRef.current;
    setView((prev) => {
      const nextZoom = clampZoom(prev.zoom * factor);
      if (Math.abs(nextZoom - prev.zoom) < 1e-4) return prev;
      const ratio = nextZoom / prev.zoom;
      if (!el || clientX === undefined || clientY === undefined) {
        return { zoom: nextZoom, panX: prev.panX * ratio, panY: prev.panY * ratio };
      }
      const rect = el.getBoundingClientRect();
      const cx = clientX - rect.left - rect.width * 0.5;
      const cy = clientY - rect.top - rect.height * 0.5;
      return {
        zoom: nextZoom,
        panX: cx - (cx - prev.panX) * ratio,
        panY: cy - (cy - prev.panY) * ratio,
      };
    });
  }, []);

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      event.stopPropagation();
      const clampedDelta = Math.max(-180, Math.min(180, event.deltaY));
      zoomAtPoint(Math.exp(-clampedDelta * 0.0018), event.clientX, event.clientY);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoomAtPoint]);

  const svgMarkup = useMemo(
    () =>
      exportApparelPatternSvg(solved, {
        includeDimensions: showDimensions,
        includePrintZones: solved.templateId !== "studio-tshirt",
        includeSeamAllowance: true,
        includeNotches: true,
        includeGrainlines: true,
        locale: isVi ? "vi" : "en",
        highlightPartGroup,
      }),
    [solved, showDimensions, isVi, highlightPartGroup],
  );

  const sizeLabel =
    solved.params.sizeCode === "custom" ? "CUSTOM" : solved.params.sizeCode;
  const unit = solved.params.unit;

  return (
    <div
      className={`${pkgStyles.splitPane2D} ${fullWidth ? pkgStyles.splitPane2DFull : ""}`}
      aria-label={isVi ? "Bản vẽ rập áo 2D chuẩn 1:1" : "2D 1:1 garment pattern dieline"}
      onPointerDown={(e) => e.stopPropagation()}
      onPointerMove={(e) => e.stopPropagation()}
      onPointerUp={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
    >
      <div className={pkgStyles.dielineHeader}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <strong style={{ color: "#1f2328" }}>
            {solved.templateCode} · SIZE {sizeLabel} · {formatGarmentMeasure(solved.sheetBounds.width, unit)} ×{" "}
            {formatGarmentMeasure(solved.sheetBounds.height, unit)}
          </strong>
          <span style={{ color: "#e11d48", fontWeight: 600 }}>
            ━ {isVi ? "Đường cắt" : "Cut"} (+{formatGarmentMeasure(solved.params.seamAllowanceCm, unit)})
          </span>
          <span style={{ color: "#059669", fontWeight: 600 }}>
            ┄ {isVi ? "Đường may" : "Sew"}
          </span>
          <span style={{ color: "#2563eb", fontWeight: 600 }}>
            ┈ {isVi ? "Vùng in" : "Print"}
          </span>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
          <div className={pkgStyles.dielineZoomGroup} role="group" aria-label="2D zoom controls">
            <button
              type="button"
              className={pkgStyles.dielineZoomBtn}
              disabled={view.zoom <= MIN_ZOOM + 0.01}
              onClick={() => zoomAtPoint(1 / 1.25)}
            >
              <Minus size={13} />
            </button>
            <button
              type="button"
              className={pkgStyles.dielineZoomBtn}
              onClick={resetView}
            >
              {Math.round(view.zoom * 100)}%
            </button>
            <button
              type="button"
              className={pkgStyles.dielineZoomBtn}
              disabled={view.zoom >= MAX_ZOOM - 0.01}
              onClick={() => zoomAtPoint(1.25)}
            >
              <Plus size={13} />
            </button>
            <button
              type="button"
              className={pkgStyles.dielineZoomBtn}
              onClick={resetView}
            >
              <RotateCcw size={12} />
            </button>
          </div>

          <button
            type="button"
            className={pkgStyles.dockIconBtn}
            aria-pressed={showDimensions}
            onClick={() => setShowDimensions((v) => !v)}
          >
            <Ruler size={13} /> {unit}
          </button>

          <div className={pkgStyles.segmented} role="group" aria-label="Measurement unit">
            <button
              type="button"
              aria-pressed={unit === "cm"}
              onClick={() => onChangeUnit("cm")}
            >
              cm
            </button>
            <button
              type="button"
              aria-pressed={unit === "mm"}
              onClick={() => onChangeUnit("mm")}
            >
              mm
            </button>
          </div>

          <button
            type="button"
            className={pkgStyles.dockIconBtn}
            disabled={disabled}
            onClick={() => onDownloadPattern("svg")}
          >
            <Download size={13} /> SVG
          </button>
          <button
            type="button"
            className={pkgStyles.dockIconBtn}
            disabled={disabled}
            onClick={() => onDownloadPattern("pdf")}
          >
            <Download size={13} /> PDF
          </button>
          <button
            type="button"
            className={pkgStyles.dockIconBtn}
            disabled={disabled}
            onClick={() => onDownloadPattern("dxf")}
          >
            <Download size={13} /> DXF
          </button>
        </div>
      </div>

      <div
        ref={viewportRef}
        className={`${pkgStyles.dielineCanvasWrap} ${dragging ? pkgStyles.dielineCanvasWrapDragging : ""}`}
        onDoubleClick={(e) => {
          e.stopPropagation();
          resetView();
        }}
        onPointerDown={(e) => {
          e.stopPropagation();
          if (e.button !== 0 && e.button !== 1) return;
          viewportRef.current?.setPointerCapture?.(e.pointerId);
          dragRef.current = {
            pointerId: e.pointerId,
            startX: e.clientX,
            startY: e.clientY,
            originPanX: view.panX,
            originPanY: view.panY,
            moved: false,
          };
          suppressClickRef.current = false;
        }}
        onPointerMove={(e) => {
          e.stopPropagation();
          const drag = dragRef.current;
          if (!drag || drag.pointerId !== e.pointerId) return;
          const dx = e.clientX - drag.startX;
          const dy = e.clientY - drag.startY;
          if (!drag.moved && Math.hypot(dx, dy) >= DRAG_THRESHOLD_PX) {
            drag.moved = true;
            suppressClickRef.current = true;
            setDragging(true);
          }
          if (drag.moved) {
            setView((prev) => ({
              ...prev,
              panX: drag.originPanX + dx,
              panY: drag.originPanY + dy,
            }));
          }
        }}
        onPointerUp={(e) => {
          e.stopPropagation();
          viewportRef.current?.releasePointerCapture?.(e.pointerId);
          if (dragRef.current?.pointerId === e.pointerId) dragRef.current = null;
          setDragging(false);
        }}
        onPointerCancel={(e) => {
          e.stopPropagation();
          dragRef.current = null;
          setDragging(false);
        }}
      >
        <div className={pkgStyles.dielineHintPill} aria-hidden="true">
          {isVi
            ? "Cuộn phóng to/thu nhỏ · Kéo di chuyển · Click thân/tay áo để gắn hình in"
            : "Scroll to zoom · Drag to pan · Click a pattern piece to edit print artwork"}
        </div>
        <div
          className={pkgStyles.dielineSvgHost}
          style={{
            transform: `translate3d(${view.panX.toFixed(1)}px, ${view.panY.toFixed(1)}px, 0) scale(${view.zoom.toFixed(4)})`,
          }}
          onClick={(e) => {
            e.stopPropagation();
            if (suppressClickRef.current) {
              suppressClickRef.current = false;
              return;
            }
            const target = (e.target as HTMLElement | null)?.closest?.("[data-zone-id]");
            const zoneId = target?.getAttribute("data-zone-id") as GarmentPrintZoneId | null;
            if (zoneId) onSelectZone?.(zoneId);
          }}
          dangerouslySetInnerHTML={{ __html: svgMarkup }}
        />
      </div>
    </div>
  );
}

export default memo(ApparelDielineViewport);
