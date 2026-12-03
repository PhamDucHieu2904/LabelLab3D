import type { Metadata } from "next";
import ComingSoon from "@/components/labellab/ComingSoon";
import LabellabApp from "@/components/labellab/LabellabApp";
import DesktopViewport from "@/components/labellab/DesktopViewport";
import { LocaleProvider } from "@/components/labellab/LocaleProvider";
import { normalizeUiLocale } from "@/lib/i18n/locale";
import { buildBreadcrumbJsonLd, buildPageMetadata, serializeJsonLd } from "@/lib/seo/site";
import { shouldShowComingSoon } from "@/lib/server/launch-gate";
import { readServerLocale } from "@/lib/server/locale";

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
      ? "3D Packaging Mockup Studio — 330 mL Cans, Trays, Cartons, Bottles & 1:1 mm Dielines"
      : "Mockup Studio 3D — Lon 330 mL/320 mL, Khay, Thùng Carton, Chai Lọ & Dieline 1:1 mm",
    description: en
      ? "Wrap label artwork live on 330 mL standard & sleek cans (320 mL), display trays (FEFCO 0421), shipping cartons (FEFCO 0201), mailers, Tetra Prisma, glass & PET bottles, and paper coffee cups in WebGL. Render up to 8K PNG and export 1:1 mm PDF/SVG/DXF dielines."
      : "Bọc nhãn trực tiếp lên lon nhôm 330 mL, lon cao sleek 320 mL, khay trưng bày FEFCO 0421, thùng carton FEFCO 0201, hộp giấy, Tetra Prisma, chai thủy tinh/PET và ly cà phê 3D bằng WebGL. Xuất ảnh PNG 8K và khuôn bế 1:1 mm PDF/SVG/DXF.",
    path: "/studio",
    locale,
    explicitLang: query.lang,
    includeHreflang: true,
    keywords: en
      ? [
          "3D packaging mockup studio",
          "330 ml can mockup",
          "330 ml sleek can mockup",
          "320 ml can mockup",
          "tray mockup FEFCO 0421",
          "carton mockup FEFCO 0201",
          "1:1 mm dieline generator",
          "8K mockup render online",
        ]
      : [
          "studio mockup bao bì 3D",
          "mockup lon 330ml",
          "mockup lon cao 320ml",
          "mockup khay trưng bày FEFCO 0421",
          "mockup thùng carton FEFCO 0201",
          "xuất dieline CAD 1:1 mm",
        ],
  });
}

export default async function Studio({
  searchParams,
}: {
  searchParams: Promise<{ lang?: string }>;
}) {
  if (await shouldShowComingSoon()) {
    return <ComingSoon />;
  }
  const query = await searchParams;
  const locale = await readServerLocale(query.lang);
  const explicitLocale = normalizeUiLocale(query.lang);
  const breadcrumbJsonLd = serializeJsonLd(
    buildBreadcrumbJsonLd([
      { name: locale === "en" ? "Home" : "Trang chủ", path: "/" },
      { name: "Mockup Studio 3D", path: "/studio" },
    ]),
  );
  const workspace = (
    <DesktopViewport layout="studio"><LabellabApp /></DesktopViewport>
  );
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: breadcrumbJsonLd }}
      />
      {explicitLocale ? (
        <LocaleProvider initialLocale={explicitLocale}>{workspace}</LocaleProvider>
      ) : (
        workspace
      )}
    </>
  );
}
