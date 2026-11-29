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
      ? "3D Packaging Mockup Studio — Bottles, Cans, Boxes & 1:1 mm Dielines"
      : "Mockup Studio 3D — Chai, Lon, Hộp & Dieline CAD 1:1 mm",
    description: en
      ? "Wrap label artwork live on 3D glass bottles, aluminum cans, PET containers, and parametric CAD boxes in WebGL. Render up to 8K PNG, export 1:1 mm PDF/SVG/DXF dielines, and share interactive 3D client links."
      : "Bọc nhãn trực tiếp lên chai thủy tinh, lon nhôm, chai PET và hộp giấy CAD tham số 3D bằng WebGL. Xuất ảnh PNG tới 8K, khuôn bế 1:1 mm PDF/SVG/DXF và chia sẻ link duyệt mẫu 3D.",
    path: "/studio",
    locale,
    explicitLang: query.lang,
    includeHreflang: true,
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
