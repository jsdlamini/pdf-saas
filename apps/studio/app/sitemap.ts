import type { MetadataRoute } from "next";
import { SEO_LANDING_PAGES } from "@wiserfiles/shared/seo-landing-pages";

// Sitemap for the Research Studio app. The /tools/* pages and the marketing
// pages live in the tools app, which serves its own sitemap.
const DEFAULT_SITE_URL = "http://localhost:3000";

function getSiteUrl() {
  const raw = process.env.NEXT_PUBLIC_SITE_URL || DEFAULT_SITE_URL;
  try {
    return new URL(raw);
  } catch {
    return new URL(DEFAULT_SITE_URL);
  }
}

export default function sitemap(): MetadataRoute.Sitemap {
  const siteUrl = getSiteUrl().toString().replace(/\/$/, "");
  const now = new Date();

  const staticPages: MetadataRoute.Sitemap = [
    {
      url: `${siteUrl}/research-studio`,
      lastModified: now,
      changeFrequency: "weekly",
      priority: 1,
    },
  ];

  const landingPages: MetadataRoute.Sitemap = SEO_LANDING_PAGES.map((landing) => ({
    url: `${siteUrl}/online/${landing.slug}`,
    lastModified: now,
    changeFrequency: "weekly",
    priority: 0.8,
  }));

  return [...staticPages, ...landingPages];
}
