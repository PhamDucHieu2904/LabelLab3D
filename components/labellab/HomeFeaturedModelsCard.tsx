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
    case "espresso":
      return styles.toneEspresso;
    case "mint":
      return styles.toneMint;
    case "sky":
      return styles.toneSky;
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
          const tag = locale === "vi" ? item.tagVi : item.tagEn;
          return (
            <Link
              key={item.id}
              href={item.href}
              role="listitem"
              className={styles.tile}
              title={h.featuredOpenModelAria(name)}
              aria-label={h.featuredOpenModelAria(name)}
            >
              <div className={`${styles.stage} ${toneClass(item.stageTone)}`}>
                <span className={styles.tag}>{tag}</span>
                <Image
                  src={item.poster}
                  alt={name}
                  fill
                  sizes="(max-width: 860px) 44vw, 180px"
                  className={styles.posterImg}
                />
              </div>
              <div className={styles.meta}>
                <span className={styles.name}>{name}</span>
                <ArrowUpRight className={styles.tileArrow} aria-hidden="true" />
              </div>
            </Link>
          );
        })}
      </div>
    </article>
  );
}
