"use client";

import { useState } from "react";
import Link from "next/link";
import {
  type Claim,
  type ClaimOutcome,
  formatScore,
  formatSourceDomain,
  formatYear,
  getOrderedSubScores,
  getOutcomeTone,
  getScoreTone,
  type Subject,
  TONE_HEX,
} from "@/lib/subjects";
import { Avatar } from "@/components/avatar";
import { StageMark } from "@/components/stage-mark";

export interface PreviewEntry {
  subject: Subject;
  postText: string;
  dateLabel: string;
  popoverClaim: Claim;
}

export interface SecondaryFeedPost {
  subject: Subject;
  postText: string;
  dateLabel: string;
}

interface ExtensionPreviewProps {
  entries: PreviewEntry[];
  secondaryPost: SecondaryFeedPost | null;
}

function formatPopoverOutcomeLabel(outcome: ClaimOutcome): string {
  switch (outcome) {
    case "true":
      return "True";
    case "mostly_true":
      return "Mostly true";
    case "mixed":
      return "Mixed";
    case "mostly_false":
      return "Mostly false";
    case "false":
      return "False";
  }
}

function formatClaimSource(claim: Claim): string {
  const host = formatSourceDomain(claim.source_url);
  const year = formatYear(claim.said_on);
  if (host && year) return `${host}, ${year}`;
  if (host) return host;
  if (year) return year;
  return "";
}

function VerifiedBadge() {
  return (
    <svg
      width="17"
      height="17"
      viewBox="0 0 22 22"
      aria-hidden="true"
      className="shrink-0 text-[#1D9BF0]"
    >
      <path
        fill="currentColor"
        d="M20.396 11c-.018-.646-.215-1.275-.57-1.816-.354-.54-.852-.972-1.438-1.246.223-.607.27-1.264.14-1.897-.131-.634-.437-1.218-.882-1.687-.47-.445-1.053-.75-1.687-.882-.633-.13-1.29-.083-1.897.14-.273-.587-.704-1.086-1.245-1.44S11.647 1.62 11 1.604c-.646.017-1.273.213-1.813.568s-.969.854-1.24 1.44c-.608-.223-1.267-.272-1.902-.14-.635.13-1.22.436-1.69.882-.445.47-.749 1.055-.878 1.688-.13.633-.08 1.29.144 1.896-.587.274-1.087.705-1.443 1.245-.356.54-.555 1.17-.574 1.817.02.647.218 1.276.574 1.817.356.54.856.972 1.443 1.245-.224.606-.274 1.263-.144 1.896.13.634.433 1.218.877 1.688.47.443 1.054.747 1.687.878.633.132 1.29.084 1.897-.136.274.586.705 1.084 1.246 1.439.54.354 1.17.551 1.816.569.647-.016 1.276-.213 1.817-.567s.972-.854 1.245-1.44c.604.239 1.266.296 1.903.164.636-.132 1.22-.447 1.68-.907.46-.46.776-1.044.908-1.681s.075-1.299-.165-1.903c.586-.274 1.084-.705 1.439-1.246.354-.54.551-1.17.569-1.816zM9.662 14.85l-3.429-3.428 1.293-1.302 2.072 2.072 4.4-4.794 1.347 1.246z"
      />
    </svg>
  );
}

function QuietActionRow() {
  return (
    <div
      aria-hidden="true"
      className="mt-3 flex max-w-[380px] items-center justify-between text-[#71767B]"
    >
      {/* Reply */}
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
        <path
          d="M1.751 10c0-4.42 3.584-8 8.005-8h4.366c4.49 0 8.129 3.64 8.129 8.13 0 2.96-1.607 5.68-4.196 7.11l-8.054 4.46v-3.69h-.067c-4.49.1-8.183-3.51-8.183-8.01z"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
      </svg>

      {/* Repost */}
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
        <path
          d="M4.5 3.88l4.432 4.14-1.364 1.46L5.5 7.55V16c0 1.1.896 2 2 2H13v2H7.5c-2.209 0-4-1.79-4-4V7.55L1.432 9.48.068 8.02 4.5 3.88zM16.5 6H11V4h5.5c2.209 0 4 1.79 4 4v8.45l2.068-1.93 1.364 1.46-4.432 4.14-4.432-4.14 1.364-1.46 2.068 1.93V8c0-1.1-.896-2-2-2z"
          fill="currentColor"
        />
      </svg>

      {/* Like */}
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
        <path
          d="M16.697 5.5c-1.222-.06-2.679.51-3.89 2.16l-.805 1.09-.806-1.09C9.984 6.01 8.526 5.44 7.304 5.5c-1.243.07-2.349.78-2.91 1.91-.552 1.12-.633 2.78.479 4.82 1.074 1.97 3.257 4.27 7.129 6.61 3.87-2.34 6.052-4.64 7.126-6.61 1.111-2.04 1.03-3.7.477-4.82-.561-1.13-1.666-1.84-2.908-1.91z"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
      </svg>

      {/* Bookmark */}
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none">
        <path
          d="M4 4.5C4 3.12 5.119 2 6.5 2h11C18.881 2 20 3.12 20 4.5v18.44l-8-5.71-8 5.71V4.5z"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
      </svg>

      {/* Share */}
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none">
        <path
          d="M12 2.59l5.7 5.7-1.41 1.42L13 6.41V16h-2V6.41l-3.3 3.3-1.41-1.42L12 2.59zM21 15l-.02 3.51c0 1.38-1.12 2.49-2.5 2.49H5.5C4.11 21 3 19.88 3 18.5V15h2v3.5c0 .28.22.5.5.5h12.98c.28 0 .5-.22.5-.5L19 15h2z"
          fill="currentColor"
        />
      </svg>
    </div>
  );
}

export function ExtensionPreview({
  entries,
  secondaryPost,
}: ExtensionPreviewProps) {
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [popoverOpen, setPopoverOpen] = useState(true);

  const active = entries[selectedIdx] ?? entries[0];
  if (!active) return null;

  const { subject, postText, dateLabel, popoverClaim } = active;
  const subScores = getOrderedSubScores(subject.sub_scores);
  const outcomeTone = getOutcomeTone(popoverClaim.outcome);
  const outcomeColorHex =
    outcomeTone === "mid" ? "#A1A1AF" : TONE_HEX[outcomeTone];
  const sourceLabel = formatClaimSource(popoverClaim);

  return (
    <section id="extension" className="mt-16 scroll-mt-20 sm:mt-20">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[20px] font-medium tracking-[-0.02em] text-[#F4F4F6]">
          Chrome extension
        </h2>

        <div className="inline-flex items-center gap-1 rounded-[8px] border border-white/[0.08] bg-[#101014] p-1">
          {entries.map((entry, idx) => {
            const isSelected = idx === selectedIdx;
            return (
              <button
                key={entry.subject.slug}
                type="button"
                onClick={() => {
                  setSelectedIdx(idx);
                  setPopoverOpen(true);
                }}
                className={`h-7 rounded-[6px] px-2.5 text-[12.5px] font-medium transition-colors cursor-pointer ${
                  isSelected
                    ? "bg-[#1F1F28] text-[#F4F4F6] ring-1 ring-white/[0.14]"
                    : "text-[#A1A1AF] hover:text-[#F4F4F6]"
                }`}
              >
                {entry.subject.name}
              </button>
            );
          })}
        </div>
      </div>

      {/* Realistic max-w-[560px] X feed column + 1:1 extension popover side-by-side */}
      <div className="mt-4 grid grid-cols-1 items-start gap-4 md:grid-cols-[minmax(0,560px)_312px] md:justify-between md:gap-6">
        <div className="w-full max-w-[560px] overflow-hidden rounded-[12px] border border-[#2F3336] bg-[#000000]">
          {/* Primary post with interactive opencred StageMark */}
          <article className="px-4 py-4 sm:px-5">
            <div className="flex gap-3">
              <Avatar
                src={subject.avatar}
                name={subject.name}
                size={40}
                className="ring-0"
              />

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-1 gap-y-0.5 text-[15px] leading-[20px]">
                  <span className="font-bold text-[#E7E9EA]">
                    {subject.name}
                  </span>

                  <VerifiedBadge />

                  <button
                    type="button"
                    onClick={() => setPopoverOpen((open) => !open)}
                    aria-label={`Toggle opencred record for ${subject.name}`}
                    aria-expanded={popoverOpen}
                    className={`inline-flex h-5 w-5 items-center justify-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/30 cursor-pointer ${
                      popoverOpen
                        ? "bg-white/[0.12] ring-1 ring-white/[0.22]"
                        : "hover:bg-white/[0.12]"
                    }`}
                  >
                    <StageMark
                      variant="score"
                      score={subject.score}
                      size={14}
                    />
                  </button>

                  {subject.x_handle && (
                    <span className="ml-0.5 text-[14px] font-normal text-[#71767B]">
                      @{subject.x_handle} · {dateLabel}
                    </span>
                  )}
                </div>

                <p className="mt-1.5 text-[15px] leading-[1.48] text-[#E7E9EA]">
                  {postText}
                </p>

                <QuietActionRow />
              </div>
            </div>
          </article>

          {/* Second real timeline post below */}
          {secondaryPost && (
            <article className="border-t border-[#2F3336] px-4 py-4 sm:px-5">
              <div className="flex gap-3 opacity-85">
                <Avatar
                  src={secondaryPost.subject.avatar}
                  name={secondaryPost.subject.name}
                  size={40}
                  className="ring-0"
                />

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-1 gap-y-0.5 text-[15px] leading-[20px]">
                    <span className="font-bold text-[#E7E9EA]">
                      {secondaryPost.subject.name}
                    </span>
                    <VerifiedBadge />
                    <span className="inline-flex h-5 w-5 items-center justify-center">
                      <StageMark
                        variant="score"
                        score={secondaryPost.subject.score}
                        size={14}
                      />
                    </span>
                    {secondaryPost.subject.x_handle && (
                      <span className="ml-0.5 text-[14px] font-normal text-[#71767B]">
                        @{secondaryPost.subject.x_handle} ·{" "}
                        {secondaryPost.dateLabel}
                      </span>
                    )}
                  </div>

                  <p className="mt-1.5 text-[15px] leading-[1.48] text-[#E7E9EA]">
                    {secondaryPost.postText}
                  </p>

                  <QuietActionRow />
                </div>
              </div>
            </article>
          )}
        </div>

        {/* 1:1 mirror of extension/src/content/popover.ts */}
        <div className="w-full md:w-[312px]">
          {popoverOpen ? (
            <div
              role="dialog"
              aria-label={`${subject.name} opencred record`}
              className="w-full overflow-hidden rounded-[10px] border border-white/[0.10] bg-[#111215] text-left shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_16px_40px_rgba(0,0,0,0.56),0_4px_14px_rgba(0,0,0,0.36)]"
            >
              {/* Top block: identity on left, StageMark + overall score + claims count on right, horizontal sub-score bars beneath */}
              <div className="px-4 py-3.5">
                <div className="flex items-start justify-between gap-3.5">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[14px] font-semibold leading-[1.3] tracking-[-0.015em] text-[#F4F4F6]">
                      {subject.name}
                    </div>
                    <div className="mt-[2px] truncate text-[12px] leading-[1.35] text-[#858594]">
                      {subject.role}
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-col items-end">
                    <div className="inline-flex items-center gap-[6px]">
                      <StageMark
                        variant="score"
                        score={subject.score}
                        size={15}
                      />
                      <span className="text-[19px] font-semibold leading-none tracking-[-0.025em] text-[#F4F4F6] tabular-nums">
                        {formatScore(subject.score)}
                      </span>
                    </div>
                    <div className="mt-[4px] text-[11px] leading-[1.2] text-[#858594] tabular-nums">
                      {subject.n_resolved}{" "}
                      {subject.n_resolved === 1 ? "claim" : "claims"}
                    </div>
                  </div>
                </div>

                {subScores.length > 0 && (
                  <div className="mt-3.5 flex flex-col gap-[7px]">
                    {subScores.map((item) => {
                      const pct = Math.max(0, Math.min(100, item.data.score));
                      const barColor = TONE_HEX[getScoreTone(item.data.score)];
                      return (
                        <div
                          key={item.key}
                          className="grid grid-cols-[74px_1fr_34px] items-center gap-[10px]"
                        >
                          <span className="text-[12px] leading-[1.2] text-[#A1A1AF]">
                            {item.label}
                          </span>
                          <div className="h-[4px] overflow-hidden rounded-full bg-white/[0.085]">
                            <div
                              className="h-full rounded-full"
                              style={{
                                width: `${pct}%`,
                                backgroundColor: barColor,
                              }}
                            />
                          </div>
                          <span className="text-right text-[12px] font-medium leading-[1.2] text-[#F4F4F6] tabular-nums">
                            {formatScore(item.data.score)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Single quiet hairline separating featured proposition + View record */}
              <div className="border-t border-white/[0.075] px-4 pt-3 pb-2.5">
                <div className="mb-2.5">
                  <p className="line-clamp-3 text-[12.5px] leading-[1.45] text-[#DCDCE4]">
                    {popoverClaim.proposition}
                  </p>
                  <div className="mt-[7px] flex items-center justify-between gap-2.5">
                    <span
                      className="inline-flex shrink-0 items-center gap-[5px] text-[11.5px] font-medium leading-[1.2]"
                      style={{ color: outcomeColorHex }}
                    >
                      <span
                        aria-hidden="true"
                        className="h-[6px] w-[6px] shrink-0 rounded-full"
                        style={{ backgroundColor: outcomeColorHex }}
                      />
                      <span>
                        {formatPopoverOutcomeLabel(popoverClaim.outcome)}
                      </span>
                    </span>

                    {sourceLabel &&
                      (popoverClaim.source_url ? (
                        <a
                          href={popoverClaim.source_url}
                          target="_blank"
                          rel="noreferrer"
                          className="min-w-0 truncate text-[11.5px] leading-[1.2] text-[#858594] tabular-nums transition-colors hover:text-[#F4F4F6]"
                        >
                          {sourceLabel}
                        </a>
                      ) : (
                        <span className="min-w-0 truncate text-[11.5px] leading-[1.2] text-[#858594] tabular-nums">
                          {sourceLabel}
                        </span>
                      ))}
                  </div>
                </div>

                <Link
                  href={`/${subject.slug}`}
                  className="group -mx-2 flex items-center justify-between rounded-[6px] px-2 py-1.5 text-[12px] font-medium leading-[1.2] text-[#A1A1AF] transition-colors hover:bg-white/[0.05] hover:text-[#F4F4F6]"
                >
                  <span>View record</span>
                  <svg
                    width="12"
                    height="12"
                    viewBox="0 0 12 12"
                    fill="none"
                    aria-hidden="true"
                    className="shrink-0 opacity-75 transition-transform group-hover:translate-x-0.5 group-hover:opacity-100"
                  >
                    <path
                      d="M4.5 2.5L8 6L4.5 9.5"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </Link>
              </div>
            </div>
          ) : (
            <div className="rounded-[10px] border border-dashed border-white/[0.1] bg-[#101014]/60 px-4 py-5 text-[12.5px] leading-[1.5] text-[#858594]">
              Click the opencred mark next to {subject.name} to open the record
              card.
            </div>
          )}
        </div>
      </div>

      <div className="mt-3.5">
        <a
          href="https://github.com/NoahLloyd/opencred/tree/main/extension"
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 text-[13px] text-[#A1A1AF] underline decoration-white/25 underline-offset-4 transition-colors hover:text-[#F4F4F6] hover:decoration-white/70"
        >
          Load in Chrome from GitHub
        </a>
      </div>
    </section>
  );
}
