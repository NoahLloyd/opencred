import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { resolveLiveSubjectParam } from "@/lib/live-subjects";
import {
  formatScore,
  getAllSubjects,
  normalizeConfidence,
  resolveSubjectParam,
  type Subject,
} from "@/lib/subjects";
import { LegacyDarkShell } from "@/components/legacy-dark-shell";
import { SubjectView } from "@/components/subject-view";

export function generateStaticParams() {
  return getAllSubjects().map((subject) => ({
    slug: subject.slug,
  }));
}

/**
 * A person who exists only in the contribution store (added by contributors, not in the Etak
 * import) is read from the store at request time. Returns null when there is no such person or the
 * store cannot be read.
 */
async function storePerson(slug: string): Promise<{ subject: Subject; isAlias: boolean } | null> {
  await connection();
  try {
    return await resolveLiveSubjectParam(slug);
  } catch (error) {
    console.error("store person lookup failed", error);
    return null;
  }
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
  const ogUrl = `/api/og/${subject.slug}`;

  return {
    title,
    description,
    openGraph: {
      title: `${title} | opencred`,
      description,
      type: "profile",
      url: `/${subject.slug}`,
      images: [
        {
          url: ogUrl,
          width: 1200,
          height: 630,
          alt: `${subject.name} public track record on opencred`,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: `${title} | opencred`,
      description,
      images: [ogUrl],
    },
  };
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const resolved = resolveSubjectParam(slug) ?? (await storePerson(slug));
  return resolved ? subjectMetadata(resolved.subject) : { title: "Record not found" };
}

/** The page of a person who exists only in the contribution store, rendered on the server at request time. */
async function StorePersonPage({ slug }: { slug: string }) {
  const resolved = await storePerson(slug);
  if (!resolved) notFound();
  if (resolved.isAlias) redirect(`/${resolved.subject.slug}`);
  return <SubjectView slug={resolved.subject.slug} initial={resolved.subject} />;
}

export default async function SubjectPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const resolved = resolveSubjectParam(slug);

  if (resolved?.isAlias) {
    redirect(`/${resolved.subject.slug}`);
  }

  // The imported record renders with the page; SubjectView then keeps it current from the subjects
  // API, which merges in claims published through the contribution API and recomputes the scores.
  if (resolved) {
    return (
      <LegacyDarkShell>
        <SubjectView slug={resolved.subject.slug} initial={resolved.subject} />
      </LegacyDarkShell>
    );
  }

  return (
    <LegacyDarkShell>
      <Suspense fallback={null}>
        <StorePersonPage slug={slug} />
      </Suspense>
    </LegacyDarkShell>
  );
}
