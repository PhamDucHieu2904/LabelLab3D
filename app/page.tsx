import type { Metadata } from "next";
import ComingSoon from "@/components/labellab/ComingSoon";
import HomePage from "@/components/labellab/HomePage";
import DesktopViewport from "@/components/labellab/DesktopViewport";
import type { PublicLegalInfo } from "@/components/labellab/LegalFooter";
import { LocaleProvider } from "@/components/labellab/LocaleProvider";
import { normalizeUiLocale } from "@/lib/i18n/locale";
import { isValidMoitUrl } from "@/lib/legal/policies";
import { buildRootMetadata } from "@/lib/seo/site";
import { env } from "@/lib/server/http";
import { extractOperatorInfo } from "@/lib/server/legal";
import { shouldShowComingSoon } from "@/lib/server/launch-gate";
import { readServerLocale } from "@/lib/server/locale";
import { DEFAULT_SITE_SETTINGS, getLiveSiteSettings } from "@/lib/server/site-config";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ lang?: string }>;
}): Promise<Metadata> {
  const query = await searchParams;
  const locale = await readServerLocale(query.lang);
  return buildRootMetadata(locale, query.lang);
}

async function loadInitialLegal(): Promise<PublicLegalInfo> {
  try {
    const settings = await getLiveSiteSettings(await env());
    const operator = extractOperatorInfo(settings);
    return {
      ownerName: operator.ownerName,
      ownerTaxId: operator.ownerTaxId,
      ownerAddress: operator.ownerAddress,
      ownerPhone: operator.ownerPhone,
      contactEmail: operator.contactEmail,
      domain: operator.domain,
      moitStatusUrl: isValidMoitUrl(operator.moitStatusUrl) ? operator.moitStatusUrl : "",
    };
  } catch {
    return {
      ownerName: DEFAULT_SITE_SETTINGS.ownerName,
      ownerTaxId: DEFAULT_SITE_SETTINGS.ownerTaxId,
      ownerAddress: DEFAULT_SITE_SETTINGS.ownerAddress,
      ownerPhone: DEFAULT_SITE_SETTINGS.ownerPhone,
      contactEmail: DEFAULT_SITE_SETTINGS.contact,
      domain: DEFAULT_SITE_SETTINGS.domain,
      moitStatusUrl: "",
    };
  }
}

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ lang?: string }>;
}) {
  if (await shouldShowComingSoon()) {
    return <ComingSoon />;
  }
  const [query, initialLegal] = await Promise.all([searchParams, loadInitialLegal()]);
  const explicitLocale = normalizeUiLocale(query.lang);
  const content = (
    <DesktopViewport>
      <HomePage initialLegal={initialLegal} />
    </DesktopViewport>
  );
  return explicitLocale ? (
    <LocaleProvider initialLocale={explicitLocale}>{content}</LocaleProvider>
  ) : (
    content
  );
}
