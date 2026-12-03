"use client";

import { useState } from "react";
import Link from "next/link";
import {
  formatClaimType,
  formatScore,
  formatShortDate,
  formatSourceDomain,
  getOutcomeTone,
  getScoreTone,
  normalizeConfidence,
  TONE_TEXT_CLASS,
  type ClaimOutcome,
  type ClaimType,
  type EvidenceItem,
} from "@/lib/subjects";
import { Avatar } from "@/components/avatar";
import { StageMark } from "@/components/stage-mark";

export interface ReceiptSubScore {
  label: string;
  score: number;
  confidence: string;
}

export interface HeroReceiptCase {
  slug: string;
  name: string;
  role: string;
  avatar: string | null;
  score: number;
  confidence: string;
  nResolved: number;
  subScores: ReceiptSubScore[];
  claimId: string;
  claimType: ClaimType;
  outcome: ClaimOutcome;
  quote: string;
  proposition: string;
  saidOn: string | null;
  sourceTitle: string;
  sourceUrl: string;
  criteriaSummary: string;
  outcomeSummary: string;
  judgesDisagree: boolean;
  evidence: EvidenceItem[];
}

interface ClaimReceiptHeroProps {
  cases: HeroReceiptCase[];
}

function formatNeutralVerdict(outcome: ClaimOutcome): string {
  switch (outcome) {
    case "true":
      return "Resolved true";
    case "mostly_true":
      return "Mostly true";
    case "mixed":
      return "Mixed";
    case "mostly_false":
      return "Mostly false";
    case "false":
      return "Resolved false";
  }
}

function VerdictIcon({ outcome }: { outcome: ClaimOutcome }) {
  const tone = getOutcomeTone(outcome);
  if (tone === "high") {
    return (
      <svg
        width="15"
        height="15"
        viewBox="0 0 16 16"
        fill="none"
        aria-hidden="true"
        className="shrink-0 text-[#34D399]"
      >
        <circle cx="8" cy="8" r="6.5" fill="currentColor" fillOpacity="0.16" />
        <path
          d="M5.25 8.15L7.1 10L10.85 6.1"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  if (tone === "low") {
    return (
      <svg
        width="15"
        height="15"
        viewBox="0 0 16 16"
        fill="none"
        aria-hidden="true"
        className="shrink-0 text-[#F59E0B]"
      >
        <circle cx="8" cy="8" r="6.5" fill="currentColor" fillOpacity="0.16" />
        <path
          d="M5.8 5.8L10.2 10.2M10.2 5.8L5.8 10.2"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
      </svg>
    );
  }
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      className="shrink-0 text-[#D4D6DC]"
    >
      <circle cx="8" cy="8" r="6.5" fill="currentColor" fillOpacity="0.14" />
      <path
        d="M5.5 8H10.5"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function ClaimReceiptHero({ cases }: ClaimReceiptHeroProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const current = cases[activeIndex] ?? cases[0];

  if (!current) return null;

  const confidence = normalizeConfidence(current.confidence);
  const outcomeTone = getOutcomeTone(current.outcome);
  const outcomeColor =
    outcomeTone === "high"
      ? "text-[#34D399]"
      : outcomeTone === "low"
        ? "text-[#F59E0B]"
        : "text-[#D4D6DC]";

  const scoreTone = getScoreTone(current.score);
  const scoreColor =
    confidence === "medium" ? "text-[#D4D6DC]" : TONE_TEXT_CLASS[scoreTone];

  return (
    <div className="mt-10 overflow-hidden rounded-[12px] border border-white/[0.09] bg-[#0D0E11] shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_28px_72px_-32px_rgba(0,0,0,0.92)]">
      {/* Top tab strip: switch real verified cases */}
      <div className="flex h-12 items-center justify-between gap-3 border-b border-white/[0.07] px-4 sm:px-6">
        <div
          role="tablist"
          aria-label="Verified claim examples"
          className="flex h-full items-center gap-1 overflow-x-auto"
        >
          {cases.map((item, index) => {
            const isActive = index === activeIndex;
            return (
              <button
                key={item.claimId}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveIndex(index)}
                className={`relative inline-flex h-full shrink-0 cursor-pointer items-center px-3 text-[13px] transition-colors first:pl-0 ${
                  isActive
                    ? "font-medium text-[#F7F8F8]"
                    : "text-[#7C828D] hover:text-[#D4D6DC]"
                }`}
              >
                <span className="truncate">{item.name}</span>
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 h-[1.5px] bg-[#F7F8F8]"
                  />
                )}
              </button>
            );
          })}
        </div>

        <Link
          href={`/${current.slug}`}
          className="group hidden h-8 shrink-0 items-center gap-1.5 text-[12.5px] text-[#8F95A0] transition-colors hover:text-[#F7F8F8] sm:inline-flex"
        >
          <span>Full record</span>
          <svg
            width="12"
            height="12"
            viewBox="0 0 16 16"
            fill="none"
            aria-hidden="true"
            className="transition-transform duration-150 group-hover:translate-x-0.5"
          >
            <path
              d="M3.5 8H12.5M12.5 8L8.75 4.25M12.5 8L8.75 11.75"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </Link>
      </div>

      {/* Main 2-column claim -> verdict anatomy */}
      <div className="grid grid-cols-1 lg:grid-cols-[1.02fr_1.18fr]">
        {/* Left: Who said what + their track record */}
        <div className="flex flex-col justify-between p-6 lg:border-r lg:border-white/[0.07]">
          <div>
            {/* Person header + score */}
            <div className="flex items-start justify-between gap-4">
              <div className="flex min-w-0 items-center gap-3">
                <Avatar src={current.avatar} name={current.name} size={40} />
                <div className="min-w-0">
                  <Link
                    href={`/${current.slug}`}
                    className="block truncate text-[15px] font-medium tracking-[-0.015em] text-[#F7F8F8] hover:underline hover:decoration-white/25 hover:underline-offset-3"
                  >
                    {current.name}
                  </Link>
                  <div className="truncate text-[12.5px] text-[#8F95A0]">
                    {current.role}
                  </div>
                </div>
              </div>

              <div className="shrink-0 text-right">
                <div className="inline-flex items-center gap-1.5">
                  <StageMark
                    variant="score"
                    score={current.score}
                    confidence={confidence}
                    size={15}
                  />
                  <span
                    className={`text-[18px] font-medium leading-none tracking-[-0.02em] tabular-nums ${scoreColor}`}
                  >
                    {formatScore(current.score)}
                  </span>
                </div>
                <div className="mt-1 text-[11.5px] text-[#7C828D] tabular-nums">
                  {current.nResolved} claims
                </div>
              </div>
            </div>

            {/* Verbatim quote */}
            <div className="mt-6">
              <div className="flex items-baseline justify-between gap-3 text-[12px] text-[#7C828D]">
                <span>Verbatim quote</span>
                {current.saidOn && (
                  <span className="tabular-nums">
                    {formatShortDate(current.saidOn)}
                  </span>
                )}
              </div>

              <blockquote className="mt-2.5 text-[17.5px] font-normal leading-[1.48] tracking-[-0.014em] text-[#F7F8F8]">
                &ldquo;{current.quote}&rdquo;
              </blockquote>

              <p className="mt-3 text-[13px] leading-[1.52] text-[#8F95A0]">
                {current.proposition}
              </p>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 text-[12.5px]">
                <a
                  href={current.sourceUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-w-0 max-w-full items-center gap-1.5 text-[#9BA1A6] transition-colors hover:text-[#F7F8F8]"
                >
                  <span className="truncate">
                    {formatSourceDomain(current.sourceUrl)}
                  </span>
                  <svg
                    width="11"
                    height="11"
                    viewBox="0 0 16 16"
                    fill="none"
                    aria-hidden="true"
                    className="shrink-0 opacity-70"
                  >
                    <path
                      d="M5.5 4.5H11.5V10.5M11.25 4.75L4.75 11.25"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </a>
                <span className="inline-flex items-center gap-1.5 text-[12px] text-[#7C828D]">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#34D399]" />
                  <span>Matched word-for-word</span>
                </span>
              </div>
            </div>
          </div>

          {/* Person's breakdown by claim type */}
          {current.subScores.length > 0 && (
            <div className="mt-6 flex flex-wrap items-end justify-between gap-4 border-t border-white/[0.06] pt-4">
              <div className="flex flex-wrap items-center gap-x-8 gap-y-2">
                {current.subScores.map((sub) => {
                  const subTone = getScoreTone(sub.score);
                  const subColor =
                    sub.score < 65
                      ? "text-[#F59E0B]"
                      : normalizeConfidence(sub.confidence) === "medium"
                        ? "text-[#D4D6DC]"
                        : TONE_TEXT_CLASS[subTone];
                  return (
                    <div key={sub.label} className="min-w-0">
                      <div className="text-[11.5px] text-[#7C828D]">
                        {sub.label}
                      </div>
                      <div
                        className={`mt-1 text-[16px] font-medium leading-none tracking-[-0.02em] tabular-nums ${subColor}`}
                      >
                        {formatScore(sub.score)}
                      </div>
                    </div>
                  );
                })}
              </div>

              <Link
                href={`/${current.slug}`}
                className="inline-flex items-center gap-1 text-[12.5px] text-[#8F95A0] transition-colors hover:text-[#F7F8F8] sm:hidden"
              >
                <span>Full record</span>
                <svg
                  width="11"
                  height="11"
                  viewBox="0 0 16 16"
                  fill="none"
                  aria-hidden="true"
                >
                  <path
                    d="M3.5 8H12.5M12.5 8L8.75 4.25M12.5 8L8.75 11.75"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </Link>
            </div>
          )}
        </div>

        {/* Right: Locked criteria, outcome, and primary sources */}
        <div className="flex flex-col justify-between bg-[#0A0B0E]/75 p-6">
          <div>
            {/* Outcome header */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] pb-4">
              <div className="inline-flex items-center gap-2">
                <VerdictIcon outcome={current.outcome} />
                <span className={`text-[14px] font-medium ${outcomeColor}`}>
                  {formatNeutralVerdict(current.outcome)}
                </span>
              </div>

              <div className="flex items-center gap-3 text-[12px] text-[#7C828D]">
                <span>{formatClaimType(current.claimType)}</span>
                <span>
                  {current.judgesDisagree
                    ? "Judges split"
                    : "Cross-family judges agreed"}
                </span>
              </div>
            </div>

            {/* Locked criteria */}
            <div className="mt-4">
              <div className="text-[11.5px] text-[#7C828D]">
                Resolution criteria locked before evidence
              </div>
              <p className="mt-1.5 text-[13.5px] leading-[1.52] text-[#E4E4E7]">
                {current.criteriaSummary}
              </p>
            </div>

            {/* What happened */}
            <div className="mt-4">
              <div className="text-[11.5px] text-[#7C828D]">What happened</div>
              <p className="mt-1.5 text-[13.5px] leading-[1.56] text-[#9BA1A6]">
                {current.outcomeSummary}
              </p>
            </div>
          </div>

          {/* Primary evidence links */}
          <div className="mt-5 border-t border-white/[0.06] pt-4">
            <div className="text-[11.5px] text-[#7C828D]">Primary sources</div>
            <ul className="mt-2 divide-y divide-white/[0.05]">
              {current.evidence.slice(0, 3).map((ev) => (
                <li key={ev.url}>
                  <a
                    href={ev.url}
                    target="_blank"
                    rel="noreferrer"
                    className="group flex items-baseline justify-between gap-4 py-2 text-[12.5px] transition-colors"
                  >
                    <span className="truncate text-[#C4C8D0] group-hover:text-[#F7F8F8]">
                      {ev.title}
                    </span>
                    <span className="shrink-0 text-[12px] text-[#7C828D] tabular-nums">
                      {ev.published
                        ? formatShortDate(ev.published)
                        : formatSourceDomain(ev.url)}
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
