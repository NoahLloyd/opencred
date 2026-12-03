import type { MetadataRoute } from "next";
import { CANONICAL_URL } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      // Sign-in, cron and maintainer endpoints have nothing worth indexing.
      disallow: ["/api/auth/", "/api/cron/", "/api/maintainer/"],
    },
    sitemap: `${CANONICAL_URL}/sitemap.xml`,
  };
}
