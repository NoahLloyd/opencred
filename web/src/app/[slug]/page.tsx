import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import {
  formatScore,
  getAllSubjects,
  getOrderedSubScores,
  getScoreTone,
  resolveSubjectParam,
  TONE_TEXT_CLASS,
} from "@/lib/subjects";
import { Avatar } from "@/components/avatar";
import { ClaimsList } from "@/components/claims-list";
import { CopyReceiptButton } from "@/components/copy-receipt-button";
import { RunAgentButton } from "@/components/run-agent-button";
import { ScoreBar } from "@/components/score-bar";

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
    return {
      title: "Record not found",
    };
  }

  const { subject } = resolved;
  const scoreText = formatScore(subject.score);
  const title = `${subject.name} (${scoreText})`;
  const description = `${subject.name} (${subject.role}) public track record on opencred: ${scoreText} across ${subject.n_resolved} resolved claims.`;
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

  if (!resolved) {
    notFound();
  }

  if (resolved.isAlias) {
    redirect(`/${resolved.subject.slug}`);
  }

  const { subject } = resolved;
  const scoreTone = getScoreTone(subject.score);
  const scoreToneText = TONE_TEXT_CLASS[scoreTone];
  const subScores = getOrderedSubScores(subject.sub_scores);

  const subScoreGridClass =
    subScores.length === 1
      ? "grid-cols-1"
      : subScores.length === 3
        ? "grid-cols-1 sm:grid-cols-3"
        : "grid-cols-1 sm:grid-cols-2";

  return (
    <main className="mx-auto max-w-[960px] px-5 pt-8 pb-24 sm:px-8">
      {/* Back navigation */}
      <div>
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-[13px] text-[#A1A1AF] transition-colors hover:text-[#F4F4F6]"
        >
          <svg
            width="14"
            height="14"
            viewBox="0 0 16 16"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M10 3.75L5.75 8L10 12.25"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span>Index</span>
        </Link>
      </div>

      {/* Subject header */}
      <section className="mt-6 flex flex-col gap-6 border-b border-white/[0.08] pb-8 md:flex-row md:items-start md:justify-between">
        <div className="flex items-start gap-4">
          <Avatar src={subject.avatar} name={subject.name} size={48} />
          <div className="min-w-0">
            <h1 className="text-[28px] font-medium leading-[1.14] tracking-[-0.025em] text-[#F4F4F6] sm:text-[32px]">
              {subject.name}
            </h1>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13.5px] text-[#A1A1AF]">
              <span>{subject.role}</span>
              {subject.x_handle && (
                <>
                  <span className="text-[#858594]" aria-hidden="true">
                    ·
                  </span>
                  <a
                    href={`https://x.com/${subject.x_handle}`}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[13px] text-[#858594] transition-colors hover:text-[#F4F4F6]"
                  >
                    @{subject.x_handle}
                  </a>
                </>
              )}
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <RunAgentButton subjectName={subject.name} />
              <CopyReceiptButton slug={subject.slug} />
              <Link
                href={`/api/subjects/${subject.slug}`}
                className="inline-flex h-8 items-center rounded-[7px] border border-white/[0.1] bg-[#101014] px-3 font-mono text-[12px] text-[#A1A1AF] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] transition-colors hover:border-white/[0.18] hover:bg-[#16161D] hover:text-[#F4F4F6]"
              >
                JSON
              </Link>
            </div>
          </div>
        </div>

        {/* Clean unified score lockup: Geist sans tabular-nums + segmented ScoreBar */}
        <div className="flex flex-col items-start gap-2 md:items-end">
          <span
            className={`text-[36px] font-medium leading-none tracking-[-0.03em] tabular-nums ${scoreToneText}`}
          >
            {formatScore(subject.score)}
          </span>
          <ScoreBar score={subject.score} size="lg" />
          <span className="text-[12.5px] text-[#858594] tabular-nums">
            {subject.n_resolved} resolved claims
          </span>
        </div>
      </section>

      {/* Tight horizontal sub-score metric strip using the same segmented ScoreBar */}
      {subScores.length > 0 && (
        <section aria-label="Score breakdown" className="mt-7">
          <div
            className={`grid gap-px overflow-hidden rounded-[12px] border border-white/[0.08] bg-white/[0.08] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] ${subScoreGridClass}`}
          >
            {subScores.map((item) => {
              const subTone = getScoreTone(item.data.score);
              const textClass = TONE_TEXT_CLASS[subTone];

              return (
                <div key={item.key} className="bg-[#101014] px-5 py-4">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="text-[13px] font-medium text-[#A1A1AF]">
                      {item.label}
                    </span>
                    <span className="text-[12px] text-[#858594] tabular-nums">
                      {item.data.n_resolved}{" "}
                      {item.data.n_resolved === 1 ? "claim" : "claims"}
                    </span>
                  </div>

                  <div className="mt-2.5 flex items-center justify-between gap-4">
                    <span
                      className={`text-[22px] font-medium leading-none tracking-[-0.02em] tabular-nums ${textClass}`}
                    >
                      {formatScore(item.data.score)}
                    </span>
                    <ScoreBar score={item.data.score} size="md" />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Filterable verified claims with self-contained propositions */}
      <ClaimsList
        slug={subject.slug}
        claims={subject.claims}
        nResolved={subject.n_resolved}
        etakUrl={subject.etak_url}
      />
    </main>
  );
}
