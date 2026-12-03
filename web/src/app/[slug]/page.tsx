import type { Metadata } from "next";
import { redirect } from "next/navigation";
import {
  formatScore,
  getAllSubjects,
  normalizeConfidence,
  resolveSubjectParam,
} from "@/lib/subjects";
import { LegacyDarkShell } from "@/components/legacy-dark-shell";
import { SubjectView } from "@/components/subject-view";

export function generateStaticParams() {
  return getAllSubjects().map((subject) => ({
    slug: subject.slug,
  }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const resolved = resolveSubjectParam(slug);
  if (!resolved) {
    // People who exist only in the contribution store have no static record to describe here.
    return {
      title: "Public track record",
    };
  }

  const { subject } = resolved;
  const confidence = normalizeConfidence(subject.confidence);
  const scoreText = formatScore(subject.score);
  const title =
    confidence === "low"
      ? `${subject.name} (Low confidence)`
      : `${subject.name} (${scoreText})`;
  const description =
    confidence === "low"
      ? `${subject.name} (${subject.role}) public track record on opencred: low confidence across ${subject.n_resolved} resolved claims.`
      : `${subject.name} (${subject.role}) public track record on opencred: ${scoreText} across ${subject.n_resolved} resolved claims.`;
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
  // A person who exists only in the contribution store has no imported record and loads the same way.
  return (
    <LegacyDarkShell>
      <SubjectView
        slug={resolved?.subject.slug ?? slug}
        initial={resolved?.subject ?? null}
      />
    </LegacyDarkShell>
  );
}
