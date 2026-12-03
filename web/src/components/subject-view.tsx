"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  formatConfidenceLabel,
  formatRange,
  formatScore,
  getOrderedSubScores,
  getScoreTone,
  normalizeConfidence,
  type Subject,
  TONE_TEXT_CLASS,
} from "@/lib/subjects";
import { Avatar } from "@/components/avatar";
import { ClaimsList } from "@/components/claims-list";
import { CopyReceiptButton } from "@/components/copy-receipt-button";
import { RunAgentButton } from "@/components/run-agent-button";
import { ScoreBar } from "@/components/score-bar";
import { StageMark } from "@/components/stage-mark";

/** How often the page asks the subjects API for the person's current record. */
const REFRESH_MS = 60_000;

/**
 * A person's page. It starts from the imported record rendered with the page (or nothing, for a
 * person who exists only in the contribution store) and follows the subjects API from then on, so
 * newly published claims and recomputed scores appear without a reload.
 */
export function SubjectView({ slug, initial }: { slug: string; initial: Subject | null }) {
  const [live, setLive] = useState<Subject | null>(null);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const refresh = async () => {
      try {
        const response = await fetch(`/api/subjects/${encodeURIComponent(slug)}`, { cache: "no-store" });
        if (cancelled) return;
        if (response.status === 404) return setMissing(true);
        if (!response.ok) return;
        const body = (await response.json()) as Subject;
        if (!cancelled && Array.isArray(body.claims)) setLive(body);
      } catch {
        // Keep showing what is already on the page.
      }
    };
    void refresh();
    const timer = setInterval(refresh, REFRESH_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [slug]);

  const subject = live ?? initial;
  if (!subject) {
    return (
      <main className="mx-auto max-w-[1000px] px-6 pt-10 pb-12 sm:px-10">
        <p className="text-[14px] text-[#9BA1A6]">
          {missing ? "Record not found." : "Loading the record."}{" "}
          <Link href="/" className="underline decoration-white/20 underline-offset-4 hover:text-[#F7F8F8]">
            Back to the index
          </Link>
        </p>
      </main>
    );
  }
  const confidence = normalizeConfidence(subject.confidence);
  const scoreTone = getScoreTone(subject.score);
  const scoreToneText = TONE_TEXT_CLASS[scoreTone];
  const subScores = getOrderedSubScores(subject.sub_scores);
  const rangeText = formatRange(subject.interval_80);

  const subScoreGridClass =
    subScores.length === 1
      ? "grid-cols-1"
      : subScores.length === 3
        ? "grid-cols-1 sm:grid-cols-3"
        : subScores.length >= 4
          ? "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4"
          : "grid-cols-1 sm:grid-cols-2";

  return (
    <main className="mx-auto max-w-[1000px] px-6 pt-10 pb-12 sm:px-10">
      {/* Back navigation */}
      <div>
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-[13px] text-[#9BA1A6] transition-colors hover:text-[#F7F8F8]"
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

      {/* Subject header on open obsidian ground */}
      <section className="mt-8 flex flex-col gap-6 border-b border-white/[0.07] pb-9 md:flex-row md:items-start md:justify-between">
        <div className="flex items-start gap-4">
          <Avatar src={subject.avatar} name={subject.name} size={48} />
          <div className="min-w-0">
            <h1 className="text-[30px] font-medium leading-[1.12] tracking-[-0.03em] text-[#F7F8F8] sm:text-[34px]">
              {subject.name}
            </h1>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[14px] text-[#9BA1A6]">
              <span>{subject.role}</span>
              {subject.x_handle && (
                <>
                  <span className="text-[#525760]" aria-hidden="true">
                    ·
                  </span>
                  <a
                    href={`https://x.com/${subject.x_handle}`}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[13.5px] text-[#7C828D] transition-colors hover:text-[#F7F8F8]"
                  >
                    @{subject.x_handle}
                  </a>
                </>
              )}
              {subject.bluesky_handle && (
                <>
                  <span className="text-[#525760]" aria-hidden="true">
                    ·
                  </span>
                  <a
                    href={`https://bsky.app/profile/${subject.bluesky_handle}`}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[13.5px] text-[#7C828D] transition-colors hover:text-[#F7F8F8]"
                  >
                    @{subject.bluesky_handle}
                  </a>
                </>
              )}
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-2">
              <RunAgentButton subjectName={subject.name} />
              <CopyReceiptButton slug={subject.slug} />
              <Link
                href={`/api/subjects/${subject.slug}`}
                className="inline-flex h-8 items-center rounded-[7px] border border-white/[0.10] bg-[#111215] px-3 font-mono text-[12px] text-[#9BA1A6] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] transition-colors hover:border-white/[0.18] hover:bg-[#16181D] hover:text-[#F7F8F8]"
              >
                JSON
              </Link>
            </div>
          </div>
        </div>

        {/* Confidence-aware score lockup */}
        {subject.insufficient_record ? (
          <div className="flex flex-col items-start gap-1.5 md:items-end">
            <span className="text-[20px] font-medium leading-tight tracking-[-0.02em] text-[#9BA1A6]">
              Insufficient record
            </span>
            <span className="text-[13px] text-[#7C828D] tabular-nums">
              {subject.n_resolved}{" "}
              {subject.n_resolved === 1 ? "claim" : "claims"} · a score needs
              five
            </span>
          </div>
        ) : confidence === "low" ? (
          <div className="flex flex-col items-start gap-1.5 md:items-end">
            <span className="text-[20px] font-medium leading-tight tracking-[-0.02em] text-[#9BA1A6]">
              Low confidence
            </span>
            <span className="text-[13px] text-[#7C828D] tabular-nums">
              {subject.n_resolved}{" "}
              {subject.n_resolved === 1 ? "claim" : "claims"} · {rangeText}{" "}
              range · midpoint {formatScore(subject.score)}
            </span>
          </div>
        ) : (
          <div className="flex flex-col items-start gap-2 md:items-end">
            <div className="inline-flex items-center gap-2.5">
              {confidence === "medium" && (
                <StageMark
                  variant="score"
                  score={subject.score}
                  confidence="medium"
                  size={20}
                />
              )}
              <span
                className={`text-[36px] font-medium leading-none tracking-[-0.03em] tabular-nums ${
                  confidence === "medium" ? "text-[#D4D6DC]" : scoreToneText
                }`}
              >
                {formatScore(subject.score)}
              </span>
            </div>
            <ScoreBar
              score={subject.score}
              confidence={confidence}
              size="lg"
            />
            <span className="text-[12.5px] text-[#7C828D] tabular-nums">
              {subject.n_resolved}{" "}
              {subject.n_resolved === 1 ? "claim" : "claims"} ·{" "}
              {formatConfidenceLabel(confidence)} · {rangeText} range
            </span>
          </div>
        )}
      </section>

      {/* Open-ground sub-score breakdown separated by clean hairlines */}
      {subScores.length > 0 && (
        <section
          aria-label="Score breakdown"
          className="border-b border-white/[0.07] py-7"
        >
          <div className={`grid gap-y-6 ${subScoreGridClass}`}>
            {subScores.map((item, idx) => {
              const subConfidence = normalizeConfidence(item.data.confidence);
              const subTone = getScoreTone(item.data.score);
              const textClass = TONE_TEXT_CLASS[subTone];
              const dividerClass =
                subScores.length >= 4
                  ? idx === 0
                    ? "sm:pr-8"
                    : idx === 1
                      ? "sm:border-l sm:border-white/[0.07] sm:pl-8 lg:pr-8"
                      : idx === 2
                        ? "sm:pr-8 lg:border-l lg:border-white/[0.07] lg:pl-8"
                        : "sm:border-l sm:border-white/[0.07] sm:pl-8"
                  : idx === 0
                    ? "sm:pr-8"
                    : idx === subScores.length - 1
                      ? "sm:border-l sm:border-white/[0.07] sm:pl-8"
                      : "sm:border-l sm:border-white/[0.07] sm:px-8";

              return (
                <div key={item.key} className={`min-w-0 ${dividerClass}`}>
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="text-[13px] text-[#9BA1A6]">
                      {item.label}
                    </span>
                    <span className="text-[12px] text-[#7C828D] tabular-nums">
                      {item.data.n_resolved}{" "}
                      {item.data.n_resolved === 1 ? "claim" : "claims"}
                    </span>
                  </div>

                  {subConfidence === "low" ? (
                    <div className="mt-2.5 flex items-baseline justify-between gap-3">
                      <span className="text-[14px] text-[#7C828D]">
                        Low confidence
                      </span>
                      <span className="text-[12px] text-[#525760] tabular-nums">
                        {formatRange(item.data.interval_80)} · midpoint{" "}
                        {formatScore(item.data.score)}
                      </span>
                    </div>
                  ) : (
                    <div className="mt-2.5 flex items-center justify-between gap-4">
                      <div className="inline-flex items-baseline gap-2">
                        <span
                          className={`text-[22px] font-medium leading-none tracking-[-0.02em] tabular-nums ${textClass} ${
                            subConfidence === "medium" ? "opacity-75" : ""
                          }`}
                        >
                          {formatScore(item.data.score)}
                        </span>
                        {subConfidence === "medium" && (
                          <span className="text-[11.5px] text-[#7C828D]">
                            Med
                          </span>
                        )}
                      </div>
                      <ScoreBar
                        score={item.data.score}
                        confidence={subConfidence}
                        size="md"
                      />
                    </div>
                  )}
                  {subConfidence !== "low" && (
                    <div className="mt-2 text-[12px] text-[#525760] tabular-nums">
                      {formatRange(item.data.interval_80)} range ·{" "}
                      {formatConfidenceLabel(subConfidence)}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Filterable verified claims */}
      <ClaimsList
        slug={subject.slug}
        claims={subject.claims}
        nResolved={subject.n_resolved}
        etakUrl={subject.etak_url}
      />
    </main>
  );
}
