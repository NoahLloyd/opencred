import type { MetadataRoute } from "next";
import { CANONICAL_URL } from "@/lib/site";
import { getLiveSubjects } from "@/lib/live-subjects";
import { getAllSubjects } from "@/lib/subjects";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const pages: MetadataRoute.Sitemap = [
    { url: CANONICAL_URL, changeFrequency: "daily", priority: 1 },
    { url: `${CANONICAL_URL}/measurement`, changeFrequency: "weekly", priority: 0.6 },
    { url: `${CANONICAL_URL}/privacy`, changeFrequency: "yearly", priority: 0.2 },
  ];

  // Includes people added by contributors, who exist only in the contribution store.
  const subjects = await getLiveSubjects().catch(() => getAllSubjects());
  const people: MetadataRoute.Sitemap = subjects.map((subject) => ({
    url: `${CANONICAL_URL}/${subject.slug}`,
    changeFrequency: "weekly",
    priority: 0.8,
  }));

  return [...pages, ...people];
}
