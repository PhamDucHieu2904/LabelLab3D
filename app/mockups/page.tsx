import type { Metadata } from "next";
import Link from "next/link";
import { Sparkles } from "lucide-react";
import PageLangSwitch from "@/components/labellab/PageLangSwitch";
import {
  getSeoMockupText,
  SEO_MOCKUP_CATEGORIES,
  SEO_MOCKUP_PAGES,
} from "@/lib/seo/mockups";
import {
  buildBreadcrumbJsonLd,
  buildMockupCollectionJsonLd,
  buildPageMetadata,
  serializeJsonLd,
  SITE_NAME,
} from "@/lib/seo/site";
import { readServerLocale } from "@/lib/server/locale";
import MockupsCatalogClient, { type CatalogCategoryGroup } from "./MockupsCatalogClient";
import styles from "./mockups.module.css";

function normalizeSearchBlob(parts: ReadonlyArray<string | undefined>): string {
  return parts
    .filter(Boolean)
    .join(" ")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "d")
    .toLowerCase();
}

export const dynamic = "force-dynamic";

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ lang?: string }>;
}): Promise<Metadata> {
  const query = await searchParams;
  const locale = await readServerLocale(query.lang);
  const en = locale === "en";

  return buildPageMetadata({
    title: en
      ? "3D Packaging Mockup Library — 330 mL Cans, Sleek Cans, Trays, Cartons & Bottles"
      : "Thư Viện Mockup Bao Bì 3D — Lon 330 mL/320 mL, Khay, Thùng Carton, Chai Lọ & Ly Giấy",
    description: en
      ? "Browse all online 3D packaging mockups on HyperMockup: 330 mL standard & sleek cans (320 mL), 250 mL slim & 500 mL cans, FEFCO 0421 display trays, FEFCO 0201 cartons, mailers, folding & rigid boxes, Tetra Prisma, glass & PET bottles, coffee cups & stick packs."
      : "Khám phá kho mockup bao bì 3D trực tuyến trên HyperMockup: lon nhôm 330 mL, lon cao sleek 320 mL, lon 250 mL & 500 mL, khay trưng bày FEFCO 0421, thùng carton FEFCO 0201, hộp mailer, hộp giấy, Tetra Prisma, chai thủy tinh/PET và ly cà phê.",
    path: "/mockups",
    locale,
    explicitLang: query.lang,
    includeHreflang: true,
    keywords: en
      ? [
          "3D packaging mockup library",
          "330 ml can mockup",
          "330 ml sleek can mockup",
          "320 ml can mockup",
          "display tray mockup FEFCO 0421",
          "shipping carton mockup FEFCO 0201",
          "mailer box mockup FEFCO 0427",
          "tetra prisma mockup",
          "glass bottle mockup 3D",
          "PET bottle mockup 3D",
          "paper coffee cup mockup",
          "coffee stick pack mockup",
        ]
      : [
          "thư viện mockup bao bì 3D",
          "mockup lon 330ml",
          "mockup lon cao 320ml",
          "mockup khay trưng bày FEFCO 0421",
          "mockup thùng carton 3D",
          "mockup hộp giấy 3D",
          "mockup hộp sữa tetra prisma",
          "mockup chai thủy tinh PET PP",
          "mockup ly giấy cà phê",
        ],
  });
}

export default async function MockupsHubPage({
  searchParams,
}: {
  searchParams: Promise<{ lang?: string }>;
}) {
  const query = await searchParams;
  const locale = await readServerLocale(query.lang);
  const en = locale === "en";

  const collectionJsonLd = serializeJsonLd(
    buildMockupCollectionJsonLd({
      name: en
        ? "HyperMockup 3D Packaging Mockup Library & CAD Dielines"
        : "Thư Viện Mockup Bao Bì 3D & Khuôn Bế CAD HyperMockup",
      description: en
        ? "Complete catalog of browser-based 3D beverage cans, parametric CAD trays, shipping cartons, folding boxes, aseptic cartons, bottles, coffee cups, and stick packs."
        : "Danh mục đầy đủ các mẫu mockup 3D trực tuyến: lon nhôm, khay trưng bày CAD, thùng carton, hộp giấy, hộp Tetra Prisma, chai lọ, ly cà phê và gói stick pack.",
      path: `/mockups?lang=${locale}`,
      locale,
      items: SEO_MOCKUP_PAGES.map((item) => {
        const text = getSeoMockupText(item, locale);
        return {
          name: text.title,
          path: `/mockups/${item.slug}?lang=${locale}`,
          image: item.poster,
          description: text.metaDescription,
        };
      }),
    }),
  );

  const breadcrumbJsonLd = serializeJsonLd(
    buildBreadcrumbJsonLd([
      { name: en ? "Home" : "Trang chủ", path: "/" },
      { name: en ? "3D Mockup Library" : "Thư viện Mockup 3D", path: "/mockups" },
    ]),
  );

  const catalogGroups: CatalogCategoryGroup[] = SEO_MOCKUP_CATEGORIES.map((cat) => {
    const categoryEntries = SEO_MOCKUP_PAGES.filter((item) => item.category === cat.id);
    const hubEntry = categoryEntries.find((item) => item.isCategoryHub);
    const cardEntries = categoryEntries.filter((item) => !item.isCategoryHub);
    return {
      id: cat.id,
      name: en ? cat.nameEn : cat.nameVi,
      description: en ? cat.descriptionEn : cat.descriptionVi,
      ...(hubEntry
        ? {
            hubHref: `/mockups/${hubEntry.slug}?lang=${locale}`,
            hubLabel: en ? "Category Guide & All Specs" : "Xem tổng quan dòng sản phẩm",
          }
        : {}),
      items: cardEntries.map((item) => {
        const text = getSeoMockupText(item, locale);
        return {
          slug: item.slug,
          category: item.category,
          studioHref: item.studioHref,
          detailHref: `/mockups/${item.slug}?lang=${locale}`,
          poster: item.poster,
          capacityBadge: text.capacityBadge,
          title: text.title,
          intro: text.intro,
          searchBlob: normalizeSearchBlob([
            item.slug,
            item.code,
            item.titleEn,
            item.titleVi,
            item.introEn,
            item.introVi,
            item.capacityBadgeEn,
            item.capacityBadgeVi,
            cat.nameEn,
            cat.nameVi,
            ...item.keywordsEn,
            ...item.keywordsVi,
          ]),
        };
      }),
    };
  }).filter((group) => group.items.length > 0);

  return (
    <main className={styles.page}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: collectionJsonLd }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: breadcrumbJsonLd }}
      />

      <div className={styles.shell}>
        <div className={styles.topBar}>
          <div className={styles.topLeft}>
            <Link className={styles.backLink} href={`/?lang=${locale}`}>
              {en ? `← Back to ${SITE_NAME}` : `← Quay lại ${SITE_NAME}`}
            </Link>
            <Link className={styles.cardPrimaryBtn} href="/studio#workspace">
              <Sparkles size={13} aria-hidden="true" />
              <span>{en ? "Open 3D Studio" : "Mở Studio 3D"}</span>
            </Link>
          </div>
          <PageLangSwitch basePath="/mockups" locale={locale} />
        </div>

        <nav className={styles.breadcrumbs} aria-label={en ? "Breadcrumb" : "Đường dẫn"}>
          <Link href={`/?lang=${locale}`}>{en ? "Home" : "Trang chủ"}</Link>
          <span aria-hidden="true">/</span>
          <span aria-current="page">{en ? "3D Mockup Library" : "Thư viện Mockup 3D"}</span>
        </nav>

        <header className={styles.hubHero}>
          <p className={styles.eyebrow}>
            {SITE_NAME.toUpperCase()} · {en ? "ONLINE 3D PACKAGING CATALOG" : "THƯ VIỆN MOCKUP BAO BÌ 3D TRỰC TUYẾN"}
          </p>
          <h1>
            {en
              ? "3D Packaging Mockups & 1:1 mm CAD Dielines"
              : "Kho Mockup Bao Bì 3D & Khuôn Bế CAD 1:1 mm"}
          </h1>
          <p className={styles.intro}>
            {en
              ? "Select any beverage can (330 mL standard, 330 mL sleek / 320 mL, 250 mL slim, 500 mL), parametric CAD display tray, shipping carton, mailer box, folding carton, Tetra Prisma pack, glass/PET/PP bottle, paper coffee cup, or stick pack. Customize live in WebGL and export transparent 8K PNGs plus 1:1 mm PDF, SVG, and DXF dielines."
              : "Chọn mẫu lon nhôm (330 mL tiêu chuẩn, lon cao 330 mL sleek / 320 mL, 250 mL slim, 500 mL), khay trưng bày CAD FEFCO 0421, thùng carton FEFCO 0201, hộp ship COD, hộp giấy nắp gài, hộp sữa Tetra Prisma, chai thủy tinh/PET/PP, ly giấy cà phê hoặc gói stick 18g. Tùy biến trực tiếp trên trình duyệt và xuất PNG tách nền 8K cùng khuôn bế 1:1 mm."}
          </p>
        </header>

        <MockupsCatalogClient locale={locale} categories={catalogGroups} />

        <footer className={styles.bottomFooter}>
          <span>
            © 2026 {SITE_NAME} ·{" "}
            {en
              ? "100% Original Commercial 3D Packaging Assets & 1:1 mm CAD Dielines"
              : "100% Tài sản 3D Nguyên Bản Thương Mại & Khuôn Bế CAD 1:1 mm"}
          </span>
          <nav aria-label={en ? "Related pages" : "Trang liên quan"}>
            <Link href="/studio#workspace">{en ? "3D Studio" : "Studio 3D"}</Link>
            <Link href={`/about?lang=${locale}`}>{en ? "About" : "Giới thiệu"}</Link>
            <Link href={`/contact?lang=${locale}`}>{en ? "Contact" : "Liên hệ"}</Link>
            <Link href={`/legal/terms?lang=${locale}`}>{en ? "Terms" : "Điều khoản"}</Link>
          </nav>
        </footer>
      </div>
    </main>
  );
}
