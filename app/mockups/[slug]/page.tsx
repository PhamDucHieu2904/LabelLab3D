import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, CheckCircle2, Layers3, Sparkles } from "lucide-react";
import PageLangSwitch from "@/components/labellab/PageLangSwitch";
import {
  getRelatedSeoMockups,
  getSeoMockupBySlug,
  getSeoMockupText,
  SEO_MOCKUP_CATEGORIES,
} from "@/lib/seo/mockups";
import {
  buildBreadcrumbJsonLd,
  buildFaqJsonLd,
  buildMockupItemJsonLd,
  buildPageMetadata,
  serializeJsonLd,
  SITE_NAME,
} from "@/lib/seo/site";
import { readServerLocale } from "@/lib/server/locale";
import styles from "../mockups.module.css";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ lang?: string }>;
}): Promise<Metadata> {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const entry = getSeoMockupBySlug(slug);
  if (!entry) return {};
  const locale = await readServerLocale(query.lang);
  const text = getSeoMockupText(entry, locale);

  return buildPageMetadata({
    title: text.metaTitle,
    description: text.metaDescription,
    path: `/mockups/${entry.slug}`,
    locale,
    explicitLang: query.lang,
    includeHreflang: true,
    keywords: text.keywords,
    imageUrl: entry.ogImage ?? entry.poster,
  });
}

export default async function MockupDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ lang?: string }>;
}) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const entry = getSeoMockupBySlug(slug);
  if (!entry) notFound();

  const locale = await readServerLocale(query.lang);
  const en = locale === "en";
  const text = getSeoMockupText(entry, locale);
  const category = SEO_MOCKUP_CATEGORIES.find((item) => item.id === entry.category);
  const categoryName = category ? (en ? category.nameEn : category.nameVi) : en ? "3D Mockups" : "Mockup 3D";
  const related = getRelatedSeoMockups(entry);

  const itemJsonLd = serializeJsonLd(
    buildMockupItemJsonLd({
      name: text.h1,
      description: text.metaDescription,
      path: `/mockups/${entry.slug}?lang=${locale}`,
      studioHref: entry.studioHref,
      image: entry.poster,
      locale,
      categoryName,
      keywords: text.keywords,
      code: entry.code,
    }),
  );

  const breadcrumbJsonLd = serializeJsonLd(
    buildBreadcrumbJsonLd([
      { name: en ? "Home" : "Trang chủ", path: "/" },
      { name: en ? "3D Mockup Library" : "Thư viện Mockup 3D", path: "/mockups" },
      { name: text.title, path: `/mockups/${entry.slug}` },
    ]),
  );

  const faqJsonLd =
    text.faqs.length > 0 ? serializeJsonLd(buildFaqJsonLd(text.faqs)) : null;

  return (
    <main className={styles.page}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: itemJsonLd }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: breadcrumbJsonLd }}
      />
      {faqJsonLd && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: faqJsonLd }}
        />
      )}

      <article className={styles.shell}>
        <div className={styles.topBar}>
          <div className={styles.topLeft}>
            <Link className={styles.backLink} href={`/mockups?lang=${locale}`}>
              {en ? "← All 3D Mockups" : "← Tất cả Mockup 3D"}
            </Link>
            <Link className={styles.backLink} href={`/?lang=${locale}`}>
              {en ? "Home" : "Trang chủ"}
            </Link>
          </div>
          <PageLangSwitch basePath={`/mockups/${entry.slug}`} locale={locale} />
        </div>

        <nav className={styles.breadcrumbs} aria-label={en ? "Breadcrumb" : "Đường dẫn"}>
          <Link href={`/?lang=${locale}`}>{en ? "Home" : "Trang chủ"}</Link>
          <span aria-hidden="true">/</span>
          <Link href={`/mockups?lang=${locale}`}>{en ? "3D Mockups" : "Mockup 3D"}</Link>
          <span aria-hidden="true">/</span>
          <span aria-current="page">{text.title}</span>
        </nav>

        <section className={styles.detailHero}>
          <div className={styles.detailStage}>
            <span className={styles.cardBadge}>{entry.code ?? text.capacityBadge}</span>
            <Image
              src={entry.poster}
              alt={text.h1}
              fill
              priority
              sizes="(max-width: 820px) 92vw, 420px"
              className={styles.detailImage}
            />
          </div>

          <div className={styles.detailContent}>
            <p className={styles.eyebrow}>
              {SITE_NAME.toUpperCase()} · {categoryName}
            </p>
            <h1>{text.h1}</h1>
            <p className={styles.intro}>{text.intro}</p>

            <div className={styles.ctaRow}>
              <Link href={entry.studioHref} className={styles.ctaPrimary}>
                <Sparkles size={16} aria-hidden="true" />
                <span>{en ? "Customize in 3D Studio" : "Tùy biến ngay trong Studio 3D"}</span>
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
              <Link href={`/mockups?lang=${locale}`} className={styles.ctaSecondary}>
                <Layers3 size={16} aria-hidden="true" />
                <span>{en ? "Browse Full Library" : "Xem kho Mockup 3D"}</span>
              </Link>
            </div>

            <ul className={styles.highlightsList}>
              {text.highlights.map((point) => (
                <li key={point}>
                  <CheckCircle2 size={17} className={styles.checkIcon} aria-hidden="true" />
                  <span>{point}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className={styles.sectionBlock} aria-labelledby="specs-heading">
          <h2 id="specs-heading">
            {en ? "Technical Specifications & Print Dieline" : "Thông số kỹ thuật & Khổ khuôn in (Dieline)"}
          </h2>
          <dl className={styles.specsGrid}>
            {entry.specs.map((row) => (
              <div key={row.labelEn} className={styles.specItem}>
                <dt>{en ? row.labelEn : row.labelVi}</dt>
                <dd>{en ? row.valueEn : row.valueVi}</dd>
              </div>
            ))}
          </dl>
        </section>

        {entry.variants && entry.variants.length > 0 && (
          <section className={styles.sectionBlock} aria-labelledby="variants-heading">
            <h2 id="variants-heading">
              {en ? "Available Sizes & Studio Presets" : "Các dung tích & Biến thể mở nhanh trong Studio"}
            </h2>
            <div className={styles.variantGrid}>
              {entry.variants.map((variant) => (
                <Link
                  key={variant.studioHref}
                  href={variant.studioHref}
                  className={styles.variantLink}
                >
                  <div>
                    <span className={styles.variantTitle}>
                      {en ? variant.labelEn : variant.labelVi}
                    </span>
                    <span className={styles.variantSpec}>{variant.spec}</span>
                  </div>
                  <ArrowRight size={16} aria-hidden="true" />
                </Link>
              ))}
            </div>
          </section>
        )}

        {text.faqs.length > 0 && (
          <section className={styles.sectionBlock} aria-labelledby="faq-heading">
            <h2 id="faq-heading">
              {en ? "Frequently Asked Questions" : "Câu hỏi thường gặp"}
            </h2>
            <div className={styles.faqList}>
              {text.faqs.map((faq) => (
                <details key={faq.q} className={styles.faqItem} open>
                  <summary>{faq.q}</summary>
                  <p>{faq.a}</p>
                </details>
              ))}
            </div>
          </section>
        )}

        <section className={styles.sectionBlock} aria-labelledby="tags-heading">
          <h2 id="tags-heading">
            {en ? "Popular Use Cases & Search Tags" : "Ứng dụng phổ biến & Từ khóa tìm kiếm"}
          </h2>
          <div className={styles.keywordTags}>
            {text.keywords.map((kw) => (
              <span key={kw} className={styles.keywordTag}>
                {kw}
              </span>
            ))}
          </div>
        </section>

        {related.length > 0 && (
          <section className={styles.sectionBlock} aria-labelledby="related-heading">
            <h2 id="related-heading">
              {en ? "Related 3D Packaging Mockups" : "Các mẫu Mockup Bao Bì 3D liên quan"}
            </h2>
            <div className={styles.grid}>
              {related.map((item) => {
                const relText = getSeoMockupText(item, locale);
                const relHref = `/mockups/${item.slug}?lang=${locale}`;
                return (
                  <article key={item.slug} className={styles.card}>
                    <Link href={relHref} className={styles.cardStage}>
                      <span className={styles.cardBadge}>{relText.capacityBadge}</span>
                      <Image
                        src={item.poster}
                        alt={relText.title}
                        fill
                        sizes="(max-width: 640px) 92vw, 280px"
                        className={styles.cardImage}
                      />
                    </Link>
                    <div className={styles.cardBody}>
                      <h3 className={styles.cardTitle}>
                        <Link href={relHref}>{relText.title}</Link>
                      </h3>
                      <div className={styles.cardActions}>
                        <Link href={item.studioHref} className={styles.cardPrimaryBtn}>
                          <span>{en ? "Customize 3D" : "Mở Studio"}</span>
                          <ArrowRight size={13} aria-hidden="true" />
                        </Link>
                        <Link href={relHref} className={styles.cardDetailLink}>
                          {en ? "Details →" : "Chi tiết →"}
                        </Link>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        )}

        <footer className={styles.bottomFooter}>
          <span>
            © 2026 {SITE_NAME} ·{" "}
            {en
              ? "Browser-based 3D Packaging Mockups & 1:1 mm CAD Dielines"
              : "Nền tảng Mockup Bao Bì 3D & Khuôn Bế CAD 1:1 mm Trực Tuyến"}
          </span>
          <nav aria-label={en ? "Related pages" : "Trang liên quan"}>
            <Link href={`/mockups?lang=${locale}`}>{en ? "All Mockups" : "Kho Mockup"}</Link>
            <Link href="/studio#workspace">{en ? "3D Studio" : "Studio 3D"}</Link>
            <Link href={`/about?lang=${locale}`}>{en ? "About" : "Giới thiệu"}</Link>
            <Link href={`/contact?lang=${locale}`}>{en ? "Contact" : "Liên hệ"}</Link>
          </nav>
        </footer>
      </article>
    </main>
  );
}
