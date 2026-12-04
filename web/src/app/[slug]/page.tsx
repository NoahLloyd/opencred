import type { Metadata } from "next";
import { cacheLife } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { resolveLiveSubjectParam } from "@/lib/live-subjects";
import {
  cleanSubjectParam,
  formatScore,
  getAllSubjects,
  isReservedSlug,
  isSubjectParamShape,
  normalizeConfidence,
  resolveSubjectParam,
  type Subject,
} from "@/lib/subjects";
import { sortDirectory, toDirectorySubject } from "@/lib/directory";
import { PersonPage } from "@/components/person/person-page";
import { pageMetadata } from "../page-metadata";

/**
 * Every address under this route is answered from static output, so its HTTP status is the true one.
 * People in the import are prerendered at build time. Any other address makes its first request wait
 * while the page is rendered once and stored: an unknown address answers 404, an alias answers a
 * redirect, and a person who exists only in the contribution store answers 200 with their record.
 * Without this, Next.js sends the route's empty fallback shell first, which fixes the status at 200
 * before the page can say the record does not exist.
 *
 * The stored output includes the 404s: Next.js keeps one entry per distinct address requested, in
 * memory (bounded by cacheMaxMemorySize) and on disk under .next/server/route-cache (not bounded),
 * until the next deploy replaces the build.
 */
export const ensureStatic = "navigation";

export function generateStaticParams() {
  return getAllSubjects().map((subject) => ({
    slug: subject.slug,
  }));
}

type Resolved = { subject: Subject; isAlias: boolean };

/**
 * A person who exists only in the contribution store (added by contributors, not in the Etak
 * import), or null when the store has no such person. `name` is a cleaned address
 * (cleanSubjectParam), so addresses that differ only in case or a leading @ share one lookup. The
 * answer is kept for about a minute, so a person added by a contributor gets a page, and an address
 * that was unknown stops answering 404, within that time. SubjectView then keeps the record itself
 * current from the subjects API. A store that cannot be read throws, so the address answers with the
 * error page, not with "not found".
 */
async function storePerson(name: string): Promise<Subject | null> {
  "use cache";
  cacheLife("minutes");
  return (await resolveLiveSubjectParam(name))?.subject ?? null;
}

/**
 * The person an address names, from the import first and then the store. Reserved and malformed
 * addresses name nobody. Only an address shaped like a slug or handle (isSubjectParamShape) is
 * looked up in the store: each lookup reads the store and keeps its answer for a minute, so
 * addresses that cannot name anyone must not cost one. Any address other than the person's own
 * slug is an alias and redirects to it.
 */
async function resolvePerson(slug: string): Promise<Resolved | null> {
  const name = cleanSubjectParam(slug);
  if (name === null || isReservedSlug(slug)) return null;
  const imported = resolveSubjectParam(slug);
  if (imported) return imported;
  if (!isSubjectParamShape(name)) return null;
  const subject = await storePerson(name);
  return subject && { subject, isAlias: slug !== subject.slug };
}

function subjectMetadata(subject: Subject): Metadata {
  const confidence = normalizeConfidence(subject.confidence);
  const scoreText = formatScore(subject.score);
  const role = subject.role ? ` (${subject.role})` : "";
  const unscored = subject.insufficient_record || confidence === "low";
  const claims = `${subject.n_resolved} resolved ${subject.n_resolved === 1 ? "claim" : "claims"}`;
  const title = subject.insufficient_record
    ? `${subject.name} (Insufficient record)`
    : confidence === "low"
      ? `${subject.name} (Low confidence)`
      : `${subject.name} (${scoreText})`;
  const description = unscored
    ? `${subject.name}${role} public track record on opencred: ${subject.insufficient_record ? "insufficient record" : "low confidence"} across ${claims}.`
    : `${subject.name}${role} public track record on opencred: ${scoreText} across ${claims}.`;

  return pageMetadata({
    path: `/${subject.slug}`,
    title,
    description,
    type: "profile",
    image: {
      url: `/api/og/${subject.slug}`,
      alt: `${subject.name} public track record on opencred`,
    },
  });
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const resolved = await resolvePerson(slug);
  return resolved && !resolved.isAlias
    ? subjectMetadata(resolved.subject)
    : { title: "Record not found" };
}

export default async function SubjectPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const resolved = await resolvePerson(slug);

  if (!resolved) notFound();
  if (resolved.isAlias) redirect(`/${resolved.subject.slug}`);

  // The record renders with the page; PersonPage then keeps it current from the subjects API, which
  // merges in claims published through the contribution API and recomputes the scores.
  const searchable = sortDirectory(getAllSubjects().map(toDirectorySubject));
  return <PersonPage slug={resolved.subject.slug} initial={resolved.subject} searchable={searchable} />;
}
