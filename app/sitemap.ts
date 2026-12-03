import type { MetadataRoute } from "next";
import { SEO_MOCKUP_PAGES } from "@/lib/seo/mockups";
import { SEO_LAST_MODIFIED_ISO, SITE_URL } from "@/lib/seo/site";

function bilingualAlternates(path: string) {
  const base = path === "/" ? `${SITE_URL}/` : `${SITE_URL}${path}`;
  return {
    languages: {
      vi: `${base}?lang=vi`,
      en: `${base}?lang=en`,
      "x-default": path === "/" ? SITE_URL : base,
    },
  };
}

export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date(SEO_LAST_MODIFIED_ISO);
  const mockupEntries: MetadataRoute.Sitemap = SEO_MOCKUP_PAGES.map((item) => ({
    url: `${SITE_URL}/mockups/${item.slug}`,
    lastModified,
    changeFrequency: "weekly",
    priority: item.priority,
    alternates: bilingualAlternates(`/mockups/${item.slug}`),
  }));

  return [
    {
      url: SITE_URL,
      lastModified,
      changeFrequency: "weekly",
      priority: 1,
      alternates: bilingualAlternates("/"),
    },
    {
      url: `${SITE_URL}/studio`,
      lastModified,
      changeFrequency: "weekly",
      priority: 0.95,
      alternates: bilingualAlternates("/studio"),
    },
    {
      url: `${SITE_URL}/mockups`,
      lastModified,
      changeFrequency: "weekly",
      priority: 0.95,
      alternates: bilingualAlternates("/mockups"),
    },
    ...mockupEntries,
    {
      url: `${SITE_URL}/about`,
      lastModified,
      changeFrequency: "monthly",
      priority: 0.8,
      alternates: bilingualAlternates("/about"),
    },
    {
      url: `${SITE_URL}/contact`,
      lastModified,
      changeFrequency: "monthly",
      priority: 0.75,
      alternates: bilingualAlternates("/contact"),
    },
    {
      url: `${SITE_URL}/legal/terms`,
      lastModified,
      changeFrequency: "monthly",
      priority: 0.4,
      alternates: bilingualAlternates("/legal/terms"),
    },
    {
      url: `${SITE_URL}/legal/privacy`,
      lastModified,
      changeFrequency: "monthly",
      priority: 0.4,
      alternates: bilingualAlternates("/legal/privacy"),
    },
    {
      url: `${SITE_URL}/legal/refund`,
      lastModified,
      changeFrequency: "monthly",
      priority: 0.4,
      alternates: bilingualAlternates("/legal/refund"),
    },
    {
      url: `${SITE_URL}/legal/complaints`,
      lastModified,
      changeFrequency: "monthly",
      priority: 0.4,
      alternates: bilingualAlternates("/legal/complaints"),
    },
  ];
}
