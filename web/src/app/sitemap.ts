import type { MetadataRoute } from "next";
import { SITE_PAGES } from "@/lib/links";
import { CANONICAL_URL } from "@/lib/site";
import { getLiveSubjects } from "@/lib/live-subjects";
import { getAllSubjects, isReservedSlug } from "@/lib/subjects";

const PAGE_SETTINGS: Record<(typeof SITE_PAGES)[number]["href"], Pick<MetadataRoute.Sitemap[number], "changeFrequency" | "priority">> = {
  "/about": { changeFrequency: "monthly", priority: 0.6 },
  "/measurement": { changeFrequency: "weekly", priority: 0.6 },
  "/corrections": { changeFrequency: "yearly", priority: 0.4 },
  "/privacy": { changeFrequency: "yearly", priority: 0.2 },
  "/terms": { changeFrequency: "yearly", priority: 0.2 },
};

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const pages: MetadataRoute.Sitemap = [
    { url: CANONICAL_URL, changeFrequency: "daily", priority: 1 },
    { url: `${CANONICAL_URL}/contributors`, changeFrequency: "hourly", priority: 0.7 },
    ...SITE_PAGES.map((page) => ({ url: `${CANONICAL_URL}${page.href}`, ...PAGE_SETTINGS[page.href] })),
  ];

  // Includes people added by contributors, who exist only in the contribution store. A person whose
  // slug is one of the site's own routes has no page of their own, so they are left out.
  const subjects = await getLiveSubjects().catch(() => getAllSubjects());
  const people: MetadataRoute.Sitemap = subjects
    .filter((subject) => !isReservedSlug(subject.slug))
    .map((subject) => ({
      url: `${CANONICAL_URL}/${subject.slug}`,
      changeFrequency: "weekly",
      priority: 0.8,
    }));

  return [...pages, ...people];
}
