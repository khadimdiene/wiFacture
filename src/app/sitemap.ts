import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";
import { SOLUTIONS } from "@/lib/seo";

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  return [
    { url: SITE_URL, lastModified: now, changeFrequency: "weekly", priority: 1 },
    ...SOLUTIONS.map((s) => ({
      url: `${SITE_URL}/solutions/${s.slug}`,
      lastModified: now,
      changeFrequency: "monthly" as const,
      priority: 0.9,
    })),
    { url: `${SITE_URL}/login`, changeFrequency: "yearly", priority: 0.3 },
    ...["conditions", "confidentialite", "mentions-legales"].map((d) => ({
      url: `${SITE_URL}/legal/${d}`,
      changeFrequency: "yearly" as const,
      priority: 0.2,
    })),
  ];
}
