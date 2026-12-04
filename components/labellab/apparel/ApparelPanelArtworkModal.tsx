"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import ArtworkEditor, {
  type ArtworkEditorResult,
  type ArtworkPanelTab,
  type ArtworkQuickPreset,
} from "../ArtworkEditor";
import {
  fitArtwork,
  type ArtworkDieline,
  type ArtworkTransform,
} from "@/lib/labellab/artwork-transform";
import {
  apparelZoneArtworkScope,
  deleteArtwork,
  listArtworks,
  saveArtwork,
  setArtworkSelection,
  type StoredArtwork,
} from "@/lib/labellab/artwork-store";
import type {
  GarmentArtworkState,
  GarmentPrintZoneId,
  GarmentTemplateId,
} from "@/lib/apparel/types";
import type { ApparelPanelDielineSpec } from "@/lib/apparel/panel-dieline";
import { useLocale } from "../LocaleProvider";

interface Props {
  templateId: GarmentTemplateId;
  zoneId: GarmentPrintZoneId;
  panelDieline: ApparelPanelDielineSpec;
  baseColor: string;
  artwork: GarmentArtworkState;
  onSwitchZone: (nextZone: GarmentPrintZoneId) => void;
  onApplyZoneArtwork: (input: {
    templateId: GarmentTemplateId;
    zoneId: GarmentPrintZoneId;
    record: StoredArtwork;
    padFracX: number;
    padFracY: number;
  }) => void;
  onRemoveZoneArtwork: (zoneId: GarmentPrintZoneId) => void;
  onClose: () => void;
}

const ZONE_LABELS: Readonly<
  Record<
    GarmentPrintZoneId,
    { vi: string; en: string; shortVi: string; shortEn: string }
  >
> = {
  front: {
    vi: "Mặt trước áo",
    en: "Front Panel",
    shortVi: "Mặt trước",
    shortEn: "Front",
  },
  back: {
    vi: "Mặt sau áo",
    en: "Back Panel",
    shortVi: "Mặt sau",
    shortEn: "Back",
  },
  "left-sleeve": {
    vi: "Cánh tay trái",
    en: "Left Sleeve",
    shortVi: "Tay trái",
    shortEn: "L. Sleeve",
  },
  "right-sleeve": {
    vi: "Cánh tay phải",
    en: "Right Sleeve",
    shortVi: "Tay phải",
    shortEn: "R. Sleeve",
  },
};

const ZONE_ORDER: readonly GarmentPrintZoneId[] = [
  "front",
  "back",
  "left-sleeve",
  "right-sleeve",
];

/**
 * Fit an image cleanly inside a sub-box `[cx, cy, maxW, maxH]` (normalized in inner [0..1] garment UV space)
 * while preserving the image's true physical aspect ratio on the garment!
 */
function placeInInnerGarmentBox(opts: {
  imageWidth: number;
  imageHeight: number;
  dieline: ArtworkDieline;
  padFracX: number;
  padFracY: number;
  centerU: number;
  centerV: number;
  maxFracU: number;
  maxFracV: number;
}): ArtworkTransform {
  const {
    imageWidth,
    imageHeight,
    dieline,
    padFracX,
    padFracY,
    centerU,
    centerV,
    maxFracU,
    maxFracV,
  } = opts;
  const innerSpanX = Math.max(0.1, 1 - 2 * padFracX);
  const innerSpanY = Math.max(0.1, 1 - 2 * padFracY);
  const boxW = maxFracU * innerSpanX;
  const boxH = maxFracV * innerSpanY;
  const frameAspect = dieline.width / Math.max(0.0001, dieline.height);
  const imgAspect = Math.max(0.01, imageWidth) / Math.max(0.01, imageHeight);
  const boxPhysAspect = (boxW * frameAspect) / Math.max(0.0001, boxH);

  let width = boxW;
  let height = boxH;
  if (imgAspect > boxPhysAspect) {
    height = (boxW * frameAspect) / imgAspect;
  } else {
    width = (boxH * imgAspect) / frameAspect;
  }

  const cx = padFracX + centerU * innerSpanX;
  const cy = padFracY + centerV * innerSpanY;
  return {
    x: cx - width * 0.5,
    y: cy - height * 0.5,
    width,
    height,
  };
}

/**
 * Full-garment click-to-mockup panel modal wrapping `ArtworkEditor` with the exact live
 * 2D pattern dieline contour of the current garment's front, back, left sleeve, or right sleeve.
 */
export default function ApparelPanelArtworkModal({
  templateId,
  zoneId,
  panelDieline,
  baseColor,
  artwork,
  onSwitchZone,
  onApplyZoneArtwork,
  onRemoveZoneArtwork,
  onClose,
}: Props) {
  const { locale } = useLocale();
  const isVi = locale === "vi";

  const scope = useMemo(
    () => apparelZoneArtworkScope(templateId, zoneId),
    [templateId, zoneId],
  );

  const activeZoneArt = artwork.zones[zoneId];
  const activeArtworkId = activeZoneArt?.artworkId;
  const hasCurrentArtwork = Boolean(activeZoneArt?.imageUrl);

  const dieline = useMemo<ArtworkDieline>(
    () => ({
      width: panelDieline.frameWidthMm,
      height: panelDieline.frameHeightMm,
      unit: "mm",
      guideSrc: panelDieline.guideSrc,
      padFracX: panelDieline.padFracX,
      padFracY: panelDieline.padFracY,
    }),
    [
      panelDieline.frameWidthMm,
      panelDieline.frameHeightMm,
      panelDieline.guideSrc,
      panelDieline.padFracX,
      panelDieline.padFracY,
    ],
  );

  const panelTabs = useMemo<ArtworkPanelTab[]>(
    () =>
      ZONE_ORDER.map((z) => ({
        id: z,
        label: isVi ? ZONE_LABELS[z].shortVi : ZONE_LABELS[z].shortEn,
        hasArtwork: Boolean(artwork.zones[z]?.imageUrl),
      })),
    [artwork.zones, isVi],
  );

  const quickPresets = useMemo<ArtworkQuickPreset[]>(() => {
    const { padFracX, padFracY } = panelDieline;
    if (zoneId === "front") {
      return [
        {
          id: "full-aop",
          label: isVi ? "Tràn toàn áo" : "All-Over",
          compute: (iw, ih, dl) => fitArtwork(iw, ih, dl, "cover"),
        },
        {
          id: "chest-center",
          label: isVi ? "Giữa ngực" : "Chest Center",
          compute: (iw, ih, dl) =>
            placeInInnerGarmentBox({
              imageWidth: iw,
              imageHeight: ih,
              dieline: dl,
              padFracX,
              padFracY,
              centerU: 0.5,
              centerV: 0.36,
              maxFracU: 0.54,
              maxFracV: 0.44,
            }),
        },
        {
          id: "left-chest",
          label: isVi ? "Logo ngực trái" : "Left Chest",
          compute: (iw, ih, dl) =>
            placeInInnerGarmentBox({
              imageWidth: iw,
              imageHeight: ih,
              dieline: dl,
              padFracX,
              padFracY,
              centerU: 0.64,
              centerV: 0.27,
              maxFracU: 0.19,
              maxFracV: 0.16,
            }),
        },
      ];
    }
    if (zoneId === "back") {
      return [
        {
          id: "full-aop",
          label: isVi ? "Tràn toàn lưng" : "All-Over",
          compute: (iw, ih, dl) => fitArtwork(iw, ih, dl, "cover"),
        },
        {
          id: "back-center",
          label: isVi ? "Giữa lưng" : "Back Center",
          compute: (iw, ih, dl) =>
            placeInInnerGarmentBox({
              imageWidth: iw,
              imageHeight: ih,
              dieline: dl,
              padFracX,
              padFracY,
              centerU: 0.5,
              centerV: 0.38,
              maxFracU: 0.58,
              maxFracV: 0.5,
            }),
        },
        {
          id: "upper-neck",
          label: isVi ? "Gáy cổ" : "Upper Neck",
          compute: (iw, ih, dl) =>
            placeInInnerGarmentBox({
              imageWidth: iw,
              imageHeight: ih,
              dieline: dl,
              padFracX,
              padFracY,
              centerU: 0.5,
              centerV: 0.14,
              maxFracU: 0.24,
              maxFracV: 0.12,
            }),
        },
      ];
    }
    return [
      {
        id: "full-sleeve",
        label: isVi ? "Tràn toàn tay" : "Full Sleeve",
        compute: (iw, ih, dl) => fitArtwork(iw, ih, dl, "cover"),
      },
      {
        id: "sleeve-center",
        label: isVi ? "Giữa tay áo" : "Outer Center",
        compute: (iw, ih, dl) =>
          placeInInnerGarmentBox({
            imageWidth: iw,
            imageHeight: ih,
            dieline: dl,
            padFracX,
            padFracY,
            centerU: 0.5,
            centerV: 0.52,
            maxFracU: 0.28,
            maxFracV: 0.56,
          }),
      },
      {
        id: "sleeve-cuff",
        label: isVi ? "Sát cửa tay" : "Near Cuff",
        compute: (iw, ih, dl) =>
          placeInInnerGarmentBox({
            imageWidth: iw,
            imageHeight: ih,
            dieline: dl,
            padFracX,
            padFracY,
            centerU: 0.5,
            centerV: 0.7,
            maxFracU: 0.22,
            maxFracV: 0.34,
          }),
      },
    ];
  }, [zoneId, panelDieline, isVi]);

  const [records, setRecords] = useState<StoredArtwork[]>([]);
  const [thumbnails, setThumbnails] = useState<Record<string, string>>({});
  const [initialRecord, setInitialRecord] = useState<StoredArtwork | undefined>(undefined);
  const [editorRevision, setEditorRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    listArtworks(scope)
      .then((items) => {
        if (cancelled) return;
        setRecords(items);
        const initial = activeArtworkId
          ? items.find((item) => item.id === activeArtworkId)
          : undefined;
        setInitialRecord(initial);
        setEditorRevision((rev) => rev + 1);
        setError("");
      })
      .catch((reason) => {
        if (!cancelled) {
          setError(
            reason instanceof Error
              ? reason.message
              : "Could not load saved artwork history.",
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [scope, activeArtworkId]);

  useEffect(() => {
    const urls = Object.fromEntries(
      records.map((record) => [record.id, URL.createObjectURL(record.preview)]),
    );
    const frame = requestAnimationFrame(() => setThumbnails(urls));
    return () => {
      cancelAnimationFrame(frame);
      Object.values(urls).forEach((url) => URL.revokeObjectURL(url));
    };
  }, [records]);

  const selectSaved = (record?: StoredArtwork) => {
    setInitialRecord(record);
    setEditorRevision((rev) => rev + 1);
  };

  const handleConfirm = async (result: ArtworkEditorResult) => {
    const now = Date.now();
    const editingSameSource =
      Boolean(initialRecord) &&
      initialRecord?.scope === scope &&
      result.source === initialRecord.source;
    // Strip transient color-tinted inline SVG data URI before persisting to IndexedDB
    const persistedDieline: ArtworkDieline = {
      width: result.dieline.width,
      height: result.dieline.height,
      unit: result.dieline.unit,
      padFracX: panelDieline.padFracX,
      padFracY: panelDieline.padFracY,
    };
    const record: StoredArtwork = {
      ...result,
      dieline: persistedDieline,
      id: editingSameSource ? initialRecord!.id : crypto.randomUUID(),
      scope,
      background: "transparent",
      createdAt: editingSameSource ? initialRecord!.createdAt : now,
      updatedAt: now,
    };
    await saveArtwork(record);
    await setArtworkSelection(scope, record.id);
    if (!mounted.current) return;
    setRecords((prev) => [record, ...prev.filter((item) => item.id !== record.id)]);
    onApplyZoneArtwork({
      templateId,
      zoneId,
      record,
      padFracX: panelDieline.padFracX,
      padFracY: panelDieline.padFracY,
    });
    onClose();
  };

  const handleDeleteSaved = async (record: StoredArtwork) => {
    setBusy(true);
    try {
      await deleteArtwork(record.id);
      if (!mounted.current) return;
      setRecords((prev) => prev.filter((item) => item.id !== record.id));
      if (initialRecord?.id === record.id) {
        selectSaved(undefined);
      }
      if (activeArtworkId === record.id) {
        await setArtworkSelection(scope).catch(() => {});
        onRemoveZoneArtwork(zoneId);
      }
      setError("");
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Artwork could not be deleted.",
      );
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveCurrent = async () => {
    setBusy(true);
    try {
      await setArtworkSelection(scope);
      if (!mounted.current) return;
      onRemoveZoneArtwork(zoneId);
      onClose();
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Could not remove artwork.",
      );
    } finally {
      setBusy(false);
    }
  };

  const zoneTitle = isVi ? ZONE_LABELS[zoneId].vi : ZONE_LABELS[zoneId].en;
  const title = isVi
    ? `Mockup ${zoneTitle} · Dieline toàn mặt`
    : `${zoneTitle} · Full-Panel Mockup`;
  const subtitle = isVi
    ? "Tự do kéo thả, phóng to hoặc in tràn toàn bộ diện tích theo đúng line cắt/may của mẫu áo hiện tại (xanh dương: đường may, xanh lá: tràn lề, đỏ đứt: đường lai)."
    : "Freely place logos or full all-over prints anywhere across the exact garment pattern dieline (blue: seam line, green: bleed cut, red dashed: hem stitch).";
  const badge = `${panelDieline.innerWidthCm} × ${panelDieline.innerHeightCm} cm`;
  const savedHeading = isVi
    ? `Lịch sử · ${ZONE_LABELS[zoneId].shortVi}`
    : `${ZONE_LABELS[zoneId].shortEn} history`;
  const savedSubheading = isVi
    ? `Dùng lại hoặc chỉnh sửa hình đã mockup cho ${zoneTitle.toLowerCase()}.`
    : `Reuse or reposition saved graphics for the ${zoneTitle.toLowerCase()}.`;
  const savedEmptyText = isVi
    ? `Các thiết kế bạn xác nhận cho ${zoneTitle.toLowerCase()} sẽ được lưu riêng tại đây.`
    : `Graphics confirmed for the ${zoneTitle.toLowerCase()} appear in this independent history.`;
  const removeLabel = isVi
    ? `Xóa thiết kế ${ZONE_LABELS[zoneId].shortVi}`
    : `Remove ${ZONE_LABELS[zoneId].shortEn} artwork`;

  return (
    <ArtworkEditor
      initial={initialRecord}
      editorRevision={editorRevision}
      dieline={dieline}
      title={title}
      subtitle={subtitle}
      badge={badge}
      savedHeading={savedHeading}
      savedSubheading={savedSubheading}
      savedEmptyText={savedEmptyText}
      backgroundColor="transparent"
      previewTintColor={baseColor}
      solidPreviewTint
      acceptSvg
      preserveTransformOnResize
      lockCornerAspect
      hintText={
        isVi
          ? "Kéo để di chuyển · Kéo 4 góc tự giữ đúng tỷ lệ ảnh gốc"
          : "Drag to move · Corner handles keep original photo proportions"
      }
      quickPresets={quickPresets}
      panelTabs={panelTabs}
      activePanelTabId={zoneId}
      onSelectPanelTab={(id) => onSwitchZone(id as GarmentPrintZoneId)}
      canRemove={hasCurrentArtwork}
      removeLabel={removeLabel}
      onRemoveCurrent={() => void handleRemoveCurrent()}
      savedArtworks={records}
      savedThumbnails={thumbnails}
      selectedArtworkId={initialRecord?.id}
      savedLoading={loading}
      savedBusy={busy}
      savedError={error}
      onSelectSaved={(record) => selectSaved(record)}
      onEditSaved={(record) => selectSaved(record)}
      onDeleteSaved={(record) => void handleDeleteSaved(record)}
      onConfirm={handleConfirm}
      onClose={onClose}
    />
  );
}
