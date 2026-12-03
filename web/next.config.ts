import type { NextConfig } from "next";
import subjects from "./src/data/subjects.json";

const handleRedirects = subjects
  .filter(
    (s): s is typeof s & { x_handle: string } =>
      typeof s.x_handle === "string" &&
      s.x_handle.length > 0 &&
      s.x_handle.toLowerCase() !== s.slug.toLowerCase()
  )
  .map((s) => ({
    source: `/${s.x_handle}`,
    destination: `/${s.slug}`,
    permanent: false,
  }));

// The public URL is NEXT_PUBLIC_SITE_URL when set, otherwise the Railway service's public domain.
const siteUrl =
  process.env.NEXT_PUBLIC_SITE_URL ||
  (process.env.RAILWAY_PUBLIC_DOMAIN ? `https://${process.env.RAILWAY_PUBLIC_DOMAIN}` : undefined);

const nextConfig: NextConfig = {
  devIndicators: false,
  env: siteUrl ? { NEXT_PUBLIC_SITE_URL: siteUrl } : {},
  cacheComponents: true,
  partialPrefetching: true,
  async redirects() {
    return handleRedirects;
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
