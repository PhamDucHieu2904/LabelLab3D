"use client";

import { useEffect, useState } from "react";
import { useLocale } from "./LocaleProvider";
import styles from "./StudioPreloadOverlay.module.css";

export type StudioPreloadStage = "engine" | "shaders" | "models" | "finalize";

interface StudioPreloadOverlayProps {
  open: boolean;
  closing?: boolean;
  progress: number; // 0..100
  stage: StudioPreloadStage;
  modelsDone?: number;
  modelsTotal?: number;
  onSkip?: () => void;
}

export default function StudioPreloadOverlay({
  open,
  closing = false,
  progress,
  stage,
  modelsDone = 0,
  modelsTotal = 0,
  onSkip,
}: StudioPreloadOverlayProps) {
  const { locale } = useLocale();
  const isVi = locale === "vi";
  const [displayPct, setDisplayPct] = useState(0);
  const [canSkip, setCanSkip] = useState(false);

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => setCanSkip(true), 2000);
    return () => window.clearTimeout(timer);
  }, [open]);

  // Smoothly glide displayed percentage toward real progress at 60 FPS so the bar never jumps.
  useEffect(() => {
    if (!open) return;
    const target = Math.max(0, Math.min(100, progress));
    let raf = 0;
    const step = () => {
      setDisplayPct((prev) => {
        if (target >= 100 && prev >= 99.2) return 100;
        const next = Math.max(prev, prev + (target - prev) * 0.28 + 0.35);
        const clamped = Math.min(target, next);
        if (Math.abs(target - clamped) > 0.25) {
          raf = window.requestAnimationFrame(step);
        }
        return clamped;
      });
    };
    raf = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(raf);
  }, [open, progress]);

  if (!open) return null;

  const rounded = Math.min(100, Math.max(0, Math.round(displayPct)));

  const stageLabel = (() => {
    switch (stage) {
      case "engine":
        return isVi
          ? "Khởi tạo Engine 3D & ánh sáng HDRI Studio..."
          : "Initializing 3D Engine & Studio HDRI lighting...";
      case "shaders":
        return isVi
          ? "Biên dịch sẵn vật liệu 3D (Thủy tinh, Nước, PET, Kim loại, Carton)..."
          : "Pre-compiling 3D optical materials (Glass, Liquid, PET, Metal, Carton)...";
      case "models":
        return isVi
          ? `Nạp sẵn kho mô hình 3D vào bộ nhớ đệm (${modelsDone}/${modelsTotal})...`
          : `Caching 3D model catalog into memory (${modelsDone}/${modelsTotal})...`;
      case "finalize":
      default:
        return isVi
          ? "Hoàn tất không gian thiết kế 3D tức thì..."
          : "Finalizing instant 3D workspace...";
    }
  })();

  return (
    <div
      className={`${styles.backdrop} ${closing ? styles.backdropClosing : ""}`}
      role="status"
      aria-live="polite"
      data-studio-preloader={closing ? "closing" : "active"}
    >
      <div className={styles.card}>
        <div className={styles.topRow}>
          <span className={styles.badge}>
            <span className={styles.badgeDot} aria-hidden="true" />
            <span>HyperMockup 3D Engine</span>
          </span>
          <span className={styles.percent}>{rounded}%</span>
        </div>

        <h2 className={styles.title}>
          {isVi ? "Chuẩn bị sẵn toàn bộ vật liệu 3D" : "Preparing All 3D Materials"}
        </h2>
        <p className={styles.subtitle}>
          {isVi
            ? "Chỉ nạp một lần duy nhất khi mở Studio để bạn chuyển đổi mọi sản phẩm & góc nhìn mượt tuyệt đối."
            : "One-time warmup so every product & tab switch afterward runs smoothly without lag."}
        </p>

        <div
          className={styles.track}
          role="progressbar"
          aria-label={isVi ? "Tiến độ chuẩn bị 3D" : "3D preparation progress"}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={rounded}
        >
          <div className={styles.fill} style={{ width: `${Math.max(2, displayPct).toFixed(1)}%` }} />
        </div>

        <div className={styles.metaRow}>
          <span className={styles.stageText}>{stageLabel}</span>
          {canSkip && onSkip && !closing && rounded < 98 && (
            <button type="button" className={styles.skipBtn} onClick={onSkip}>
              {isVi ? "Vào ngay" : "Enter now"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
