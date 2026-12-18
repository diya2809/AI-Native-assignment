import type { MetadataRoute } from "next";

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "https://ajaia-docs.amplify.app";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/login",
      disallow: ["/", "/docs/", "/api/"],
    },
    sitemap: `${siteUrl}/sitemap.xml`,
  };
}
