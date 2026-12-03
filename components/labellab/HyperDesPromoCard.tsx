"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  QrCode,
  Sparkles,
  WandSparkles,
} from "lucide-react";
import {
  HYPERDES_FULL_LOGO,
  HYPERDES_ORIGIN,
  HYPERDES_PROMO_SLIDES,
  type HyperDesPromoIcon,
} from "@/lib/labellab/hyperdes-promos";
import { useLocale } from "./LocaleProvider";
import styles from "./HyperDesPromoCard.module.css";

const AUTO_ADVANCE_MS = 5600;

function SlideBadgeIcon({ kind }: { kind: HyperDesPromoIcon }) {
  if (kind === "barcode") return <QrCode aria-hidden="true" />;
  if (kind === "prompt") return <Sparkles aria-hidden="true" />;
  return <WandSparkles aria-hidden="true" />;
}

export default function HyperDesPromoCard() {
  const { locale } = useLocale();
  const [activeIndex, setActiveIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  const total = HYPERDES_PROMO_SLIDES.length;
  const active = HYPERDES_PROMO_SLIDES[activeIndex] ?? HYPERDES_PROMO_SLIDES[0];

  useEffect(() => {
    if (paused || total <= 1) return;
    if (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      return;
    }
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % total);
    }, AUTO_ADVANCE_MS);
    return () => window.clearInterval(timer);
  }, [paused, total]);

  const isVi = locale === "vi";
  const badge = isVi ? active.badgeVi : active.badgeEn;
  const title = isVi ? active.titleVi : active.titleEn;
  const desc = isVi ? active.descVi : active.descEn;
  const primaryCta = isVi ? active.ctaVi : active.ctaEn;
  const primaryHref = isVi ? active.hrefVi : active.hrefEn;
  const secondaryCta = isVi ? active.secondaryCtaVi : active.secondaryCtaEn;
  const secondaryHref = isVi ? active.secondaryHrefVi : active.secondaryHrefEn;
  const brandHref = isVi ? `${HYPERDES_ORIGIN}/` : `${HYPERDES_ORIGIN}/en/`;

  const prevLabel = isVi ? "Banner HyperDes trước" : "Previous HyperDes banner";
  const nextLabel = isVi ? "Banner HyperDes tiếp theo" : "Next HyperDes banner";
  const regionLabel = isVi
    ? "Công cụ thiết kế miễn phí từ HyperDes"
    : "Free design tools by HyperDes";

  return (
    <article
      className={`home-card home-promo-card ${styles.card}`}
      aria-roledescription="carousel"
      aria-label={regionLabel}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setPaused(false);
        }
      }}
    >
      <div className={styles.mediaStage} aria-hidden="true">
        {HYPERDES_PROMO_SLIDES.map((slide, index) => {
          const isCurrent = index === activeIndex;
          const slideTitle = isVi ? slide.titleVi : slide.titleEn;
          return (
            <div
              key={slide.id}
              className={`${styles.slideLayer} ${isCurrent ? styles.slideLayerActive : ""}`}
            >
              <Image
                src={slide.banner}
                alt={slideTitle}
                fill
                unoptimized
                priority={index === 0}
                sizes="(max-width: 1240px) 92vw, 48vw"
                className={styles.bannerImage}
              />
            </div>
          );
        })}
      </div>

      <div className={styles.scrim} aria-hidden="true" />

      <div className={styles.content}>
        <div className={styles.brandRow}>
          <a
            href={brandHref}
            target="_blank"
            rel="noopener"
            className={styles.brandLogoLink}
            aria-label="HyperDes.com"
          >
            <img
              src={HYPERDES_FULL_LOGO}
              alt="HyperDes"
              width={144}
              height={23}
              className={styles.brandLogo}
            />
          </a>
          <span className={styles.badge}>
            <SlideBadgeIcon kind={active.icon} />
            <span>{badge}</span>
          </span>
        </div>

        <h2 className={styles.title}>{title}</h2>
        <p className={styles.desc}>{desc}</p>

        <div className={styles.actions}>
          <a
            href={primaryHref}
            target="_blank"
            rel="noopener"
            className={`${styles.primaryCta} home-sheen`}
          >
            <span>{primaryCta}</span>
            <ArrowUpRight aria-hidden="true" />
          </a>
          <a
            href={secondaryHref}
            target="_blank"
            rel="noopener"
            className={styles.secondaryCta}
          >
            <span>{secondaryCta}</span>
            <ArrowUpRight aria-hidden="true" />
          </a>
        </div>
      </div>

      <div
        className={styles.controls}
        role="group"
        aria-label={isVi ? "Chuyển đổi banner HyperDes" : "HyperDes banner controls"}
      >
        <button
          type="button"
          className={styles.navBtn}
          aria-label={prevLabel}
          onClick={() => setActiveIndex((prev) => (prev - 1 + total) % total)}
        >
          <ChevronLeft aria-hidden="true" />
        </button>

        <div className={styles.dots}>
          {HYPERDES_PROMO_SLIDES.map((slide, index) => {
            const slideName = isVi ? slide.titleVi : slide.titleEn;
            const isCurrent = index === activeIndex;
            return (
              <button
                key={slide.id}
                type="button"
                className={`${styles.dotBtn} ${isCurrent ? styles.dotBtnActive : ""}`}
                aria-label={`${index + 1}/${total}: ${slideName}`}
                aria-pressed={isCurrent}
                onClick={() => setActiveIndex(index)}
              />
            );
          })}
        </div>

        <button
          type="button"
          className={styles.navBtn}
          aria-label={nextLabel}
          onClick={() => setActiveIndex((prev) => (prev + 1) % total)}
        >
          <ChevronRight aria-hidden="true" />
        </button>
      </div>
    </article>
  );
}
