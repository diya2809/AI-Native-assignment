import type { MetadataRoute } from "next";

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "https://ajaia-docs.amplify.app";

export default function sitemap(): MetadataRoute.Sitemap {
  return [{ url: `${siteUrl}/login`, changeFrequency: "monthly", priority: 1 }];
}
