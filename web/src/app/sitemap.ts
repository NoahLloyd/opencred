import type { MetadataRoute } from "next";
import { CANONICAL_URL } from "@/lib/site";
import { getAllSubjects } from "@/lib/subjects";

export default function sitemap(): MetadataRoute.Sitemap {
  const pages: MetadataRoute.Sitemap = [
    { url: CANONICAL_URL, changeFrequency: "daily", priority: 1 },
    { url: `${CANONICAL_URL}/measurement`, changeFrequency: "weekly", priority: 0.6 },
    { url: `${CANONICAL_URL}/privacy`, changeFrequency: "yearly", priority: 0.2 },
  ];

  const people: MetadataRoute.Sitemap = getAllSubjects().map((subject) => ({
    url: `${CANONICAL_URL}/${subject.slug}`,
    changeFrequency: "weekly",
    priority: 0.8,
  }));

  return [...pages, ...people];
}
