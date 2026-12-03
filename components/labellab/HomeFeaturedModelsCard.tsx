"use client";

import Image from "next/image";
import Link from "next/link";
import { ArrowRight, ArrowUpRight, Boxes } from "lucide-react";
import { HOME_FEATURED_MODELS, type FeaturedHomeModel } from "@/lib/labellab/home-featured-models";
import { useLocale } from "./LocaleProvider";
import styles from "./HomeFeaturedModelsCard.module.css";

function toneClass(tone: FeaturedHomeModel["stageTone"]): string {
  switch (tone) {
    case "amber":
      return styles.toneAmber;
    case "indigo":
      return styles.toneIndigo;
    case "emerald":
      return styles.toneEmerald;
    default:
      return styles.toneRose;
  }
}

export default function HomeFeaturedModelsCard() {
  const { locale, t } = useLocale();
  const h = t.home;

  return (
    <article className={`home-card ${styles.card}`} aria-labelledby="home-featured-models-title">
      <div className={styles.header}>
        <div className={styles.titleGroup}>
          <div className={styles.titleRow}>
            <Boxes className={styles.titleIcon} aria-hidden="true" />
            <h2 id="home-featured-models-title">{h.featuredTitle}</h2>
          </div>
          <p>{h.featuredSubtitle}</p>
        </div>
        <Link href="/studio#workspace" className={styles.studioLink}>
          <span>{h.featuredViewAll}</span>
          <ArrowRight aria-hidden="true" />
        </Link>
      </div>

      <div className={styles.grid} role="list" aria-label={h.featuredTitle}>
        {HOME_FEATURED_MODELS.map((item) => {
          const name = locale === "vi" ? item.nameVi : item.nameEn;
          const spec = locale === "vi" ? item.specVi : item.specEn;
          const tag = locale === "vi" ? item.tagVi : item.tagEn;
          return (
            <Link
              key={item.id}
              href={item.href}
              role="listitem"
              className={`${styles.tile} ${toneClass(item.stageTone)}`}
              title={h.featuredOpenModelAria(name)}
              aria-label={h.featuredOpenModelAria(name)}
            >
              <div className={styles.tileTop}>
                <span className={styles.tag}>{tag}</span>
                <span className={styles.arrowCircle} aria-hidden="true">
                  <ArrowUpRight className={styles.tileArrow} />
                </span>
              </div>

              <div className={styles.stage}>
                <span className={styles.floorGlow} aria-hidden="true" />
                <Image
                  src={item.poster}
                  alt={name}
                  fill
                  sizes="(max-width: 860px) 44vw, 220px"
                  className={styles.posterImg}
                />
              </div>

              <div className={styles.meta}>
                <strong className={styles.name}>{name}</strong>
                <span className={styles.spec}>{spec}</span>
              </div>
            </Link>
          );
        })}
      </div>
    </article>
  );
}
