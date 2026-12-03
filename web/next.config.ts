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

const nextConfig: NextConfig = {
  devIndicators: false,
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
