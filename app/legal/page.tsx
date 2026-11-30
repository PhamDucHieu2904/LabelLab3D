import { permanentRedirect } from "next/navigation";
import { normalizeUiLocale } from "@/lib/i18n/locale";

export default async function LegalIndexPage({
  searchParams,
}: {
  searchParams: Promise<{ lang?: string }>;
}) {
  const query = await searchParams;
  const explicitLocale = normalizeUiLocale(query.lang);
  permanentRedirect(explicitLocale ? `/legal/terms?lang=${explicitLocale}` : "/legal/terms");
}
