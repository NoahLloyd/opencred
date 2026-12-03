"use client";

import { useState } from "react";
import Link from "next/link";
import {
  formatRange,
  formatScore,
  getOrderedSubScores,
  normalizeConfidence,
  type Subject,
} from "@/lib/subjects";
import { Avatar } from "@/components/avatar";
import { ScoreBar } from "@/components/score-bar";
import { StageMark } from "@/components/stage-mark";

export interface PreviewEntry {
  subject: Subject;
  postText: string;
  dateLabel: string;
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

function VerifiedBadge() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 22 22"
      aria-hidden="true"
      className="ml-[3px] shrink-0 text-[#1D9BF0]"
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
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none">
        <path
          d="M1.751 10c0-4.42 3.584-8 8.005-8h4.366c4.49 0 8.129 3.64 8.129 8.13 0 2.96-1.607 5.68-4.196 7.11l-8.054 4.46v-3.69h-.067c-4.49.1-8.183-3.51-8.183-8.01z"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
      </svg>

      {/* Repost */}
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none">
        <path
          d="M17 2l4 4-4 4M3 11V9a4 4 0 0 1 4-4h14M7 22l-4-4 4-4M21 13v2a4 4 0 0 1-4 4H3"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>

      {/* Like */}
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none">
        <path
          d="M16.697 5.5c-1.222-.06-2.679.51-3.89 2.16l-.805 1.09-.806-1.09C9.984 6.01 8.526 5.44 7.304 5.5c-1.243.07-2.349.78-2.91 1.91-.552 1.12-.633 2.78.479 4.82 1.074 1.97 3.257 4.27 7.129 6.61 3.87-2.34 6.052-4.64 7.126-6.61 1.111-2.04 1.03-3.7.477-4.82-.561-1.13-1.666-1.84-2.908-1.91z"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
      </svg>

      {/* Bookmark */}
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none">
        <path
          d="M5 4.5C5 3.12 6.12 2 7.5 2h9C17.88 2 19 3.12 19 4.5v17.2l-7-4.9-7 4.9V4.5z"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
      </svg>

      {/* Share */}
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none">
        <path
          d="M12 3v12M8 7l4-4 4 4M4 15v3.5A2.5 2.5 0 0 0 6.5 21h11a2.5 2.5 0 0 0 2.5-2.5V15"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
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

  const { subject, postText, dateLabel } = active;
  const confidence = normalizeConfidence(subject.confidence);
  const isMedium = confidence === "medium";
  const isLow = confidence === "low";
  // Omit low-confidence sub-scores in the hover card (e.g. Elon Musk's 5-claim Guidance)
  const subScores = getOrderedSubScores(subject.sub_scores, {
    excludeLowConfidence: true,
  });
  // When only one sub-score exists and matches the headline score, qualify the claim count instead of repeating a 1-row breakdown.
  const redundantSingleSub =
    subScores.length === 1 &&
    Math.abs(subScores[0].data.score - subject.score) < 0.5
      ? subScores[0]
      : null;
  const visibleSubScores = redundantSingleSub ? [] : subScores;

  const rangeLow = Math.max(0, Math.min(100, subject.interval_80[0]));
  const rangeHigh = Math.max(rangeLow, Math.min(100, subject.interval_80[1]));
  const pointPos = Math.max(0, Math.min(100, subject.score));

  const claimsLabel = redundantSingleSub
    ? `${subject.n_resolved} ${redundantSingleSub.label.toLowerCase()} ${
        subject.n_resolved === 1 ? "claim" : "claims"
      }`
    : `${subject.n_resolved} ${subject.n_resolved === 1 ? "claim" : "claims"}`;

  const popoverCard = (
    <div
      role="dialog"
      aria-label={`${subject.name} opencred record`}
      className="w-[272px] overflow-hidden rounded-[10px] bg-[#111215] text-left shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_0_0_1px_rgba(255,255,255,0.09),0_20px_50px_-12px_rgba(0,0,0,0.85),0_4px_12px_rgba(0,0,0,0.40)]"
    >
      {/* Header: 1:1 parity with extension/src/content/popover.ts */}
      <div className="px-4 pt-[14px]">
        <div className="flex items-center justify-between gap-2.5">
          <div className="min-w-0 flex-1 truncate text-[14px] font-semibold leading-[1.2] tracking-[-0.015em] text-[#F7F8F8]">
            {subject.name}
          </div>

          <div className="inline-flex shrink-0 items-center gap-[6px]">
            <StageMark
              variant="score"
              score={subject.score}
              confidence={confidence}
              size={15}
            />
            <span className="text-[15px] font-semibold leading-none tracking-[-0.02em] text-[#F7F8F8] tabular-nums">
              {formatScore(subject.score)}
            </span>
          </div>
        </div>

        <div className="mt-[3px] flex items-center justify-between gap-3 text-[11.5px] font-normal leading-[1.3] text-[#7C828D]">
          <span className="min-w-0 truncate">{claimsLabel}</span>
          {(isMedium || isLow) && (
            <span className="shrink-0 whitespace-nowrap">
              {isMedium ? "Medium confidence" : "Low confidence"}
            </span>
          )}
        </div>
      </div>

      {/* Body: 80% range for medium confidence + unified fractional 10-segment pill bars */}
      {(isMedium || visibleSubScores.length > 0) && (
        <div className="px-4 pt-[14px] pb-[14px]">
          {isMedium && (
            <div
              className={
                visibleSubScores.length > 0
                  ? "mb-[12px] border-b border-white/[0.075] pb-[12px]"
                  : ""
              }
            >
              <div className="flex items-center justify-between text-[12px] leading-[1.25] tabular-nums">
                <span className="font-normal text-[#9BA1A6]">80% range</span>
                <span className="font-medium text-[#F7F8F8]">
                  {formatRange(subject.interval_80)}
                </span>
              </div>
              <div className="relative mt-[8px] h-[4px] rounded-full bg-white/[0.11]">
                <div
                  className="absolute top-0 bottom-0 rounded-full bg-white/[0.28]"
                  style={{
                    left: `${rangeLow}%`,
                    width: `${Math.max(4, rangeHigh - rangeLow)}%`,
                  }}
                />
                <div
                  className="absolute top-1/2 h-[8px] w-[2px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#F7F8F8] shadow-[0_0_0_1px_#111215]"
                  style={{ left: `${pointPos}%` }}
                />
              </div>
            </div>
          )}

          {visibleSubScores.length > 0 && (
            <div className="flex flex-col gap-[8px]">
              {visibleSubScores.map((item) => (
                <div
                  key={item.key}
                  className="flex items-center justify-between gap-3"
                >
                  <span className="whitespace-nowrap text-[12px] font-normal leading-[1.2] text-[#9BA1A6]">
                    {item.label}
                  </span>
                  <div className="inline-flex shrink-0 items-center gap-[8px]">
                    <ScoreBar
                      score={item.data.score}
                      confidence={normalizeConfidence(item.data.confidence)}
                      size="sm"
                    />
                    <span className="w-[28px] text-right text-[12px] font-medium leading-[1.2] text-[#F7F8F8] tabular-nums">
                      {formatScore(item.data.score)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Footer: full-row interactive action link with right-edge flush chevron */}
      <div className="border-t border-white/[0.075]">
        <Link
          href={`/${subject.slug}`}
          className="group flex items-center justify-between px-4 py-[10px] text-[12px] font-medium leading-[1.2] text-[#C8CCD4] transition-colors hover:bg-white/[0.05] hover:text-[#F7F8F8] focus-visible:bg-white/[0.05] focus-visible:text-[#F7F8F8] focus-visible:outline-none"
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
              d="M6 2.5L9.5 6L6 9.5"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </Link>
      </div>
    </div>
  );

  return (
    <section id="extension" className="mt-24 scroll-mt-24 sm:mt-28">
      <div className="flex flex-col gap-3 border-b border-white/[0.07] pb-4 sm:flex-row sm:items-center sm:justify-between">
        <h2 className="text-[24px] font-medium tracking-[-0.025em] text-[#F7F8F8] sm:text-[26px]">
          In your feed
        </h2>

        {/* Clean borderless switcher matching Workbench tabs */}
        <div
          role="tablist"
          aria-label="Preview account"
          className="inline-flex w-fit items-center gap-0.5"
        >
          {entries.map((entry, idx) => {
            const isSelected = idx === selectedIdx;
            return (
              <button
                key={entry.subject.slug}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => {
                  setSelectedIdx(idx);
                  setPopoverOpen(true);
                }}
                className={`cursor-pointer rounded-[6px] px-2.5 py-1.5 text-[12.5px] leading-none transition-colors ${
                  isSelected
                    ? "bg-white/[0.09] font-medium text-[#F7F8F8] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
                    : "text-[#8F95A0] hover:bg-white/[0.04] hover:text-[#E4E4E7]"
                }`}
              >
                {entry.subject.name}
              </button>
            );
          })}
        </div>
      </div>

      {/* Studio stage with generous top clearance for tallest (3-row) anchored popover */}
      <div className="relative mt-6 overflow-visible rounded-[12px] border border-white/[0.08] bg-[#0B0C0F] bg-[radial-gradient(60%_50%_at_50%_0%,rgba(255,255,255,0.035),transparent_72%)] px-4 pt-10 pb-6 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] sm:px-8 sm:pt-20 sm:pb-9">
        <div className="mx-auto max-w-[640px] rounded-[10px] border border-white/[0.06] bg-[#000000]">
          {/* Context post above: softly masked & dimmed while popover floats above the active mark */}
          {secondaryPost && (
            <article
              className={`border-b border-white/[0.07] px-4 py-4 transition-opacity duration-150 sm:px-5 ${
                popoverOpen
                  ? "opacity-[0.18] [mask-image:linear-gradient(to_bottom,transparent_0%,black_40%,black_100%)]"
                  : "opacity-80"
              }`}
            >
              <div className="flex gap-3">
                <Avatar
                  src={secondaryPost.subject.avatar}
                  name={secondaryPost.subject.name}
                  size={40}
                  className="ring-0"
                />

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-y-0.5 text-[15px] leading-[20px]">
                    <span className="font-bold text-[#E7E9EA]">
                      {secondaryPost.subject.name}
                    </span>
                    <VerifiedBadge />
                    <span className="ml-[3px] inline-flex h-[15px] w-[15px] shrink-0 items-center justify-center">
                      <StageMark
                        variant="score"
                        score={secondaryPost.subject.score}
                        confidence={normalizeConfidence(
                          secondaryPost.subject.confidence
                        )}
                        size={15}
                      />
                    </span>
                    {secondaryPost.subject.x_handle && (
                      <span className="ml-[5px] text-[14px] font-normal text-[#71767B]">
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

          {/* Active post with exact 3px / 3px / 5px StageMark spacing and anchored popover directly above the mark */}
          <article className="px-4 py-4 sm:px-5">
            <div className="flex gap-3">
              <Avatar
                src={subject.avatar}
                name={subject.name}
                size={40}
                className="ring-0"
              />

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-y-0.5 text-[15px] leading-[20px]">
                  <span className="font-bold text-[#E7E9EA]">
                    {subject.name}
                  </span>

                  <VerifiedBadge />

                  <span className="relative ml-[3px] inline-flex h-[15px] w-[15px] shrink-0 items-center justify-center">
                    <button
                      type="button"
                      onClick={() => setPopoverOpen((open) => !open)}
                      aria-label={`Toggle opencred record for ${subject.name}`}
                      aria-expanded={popoverOpen}
                      className={`relative inline-flex h-[15px] w-[15px] shrink-0 cursor-pointer items-center justify-center rounded-full p-0 transition-[transform,box-shadow] duration-150 after:absolute after:-inset-1 after:content-[''] hover:scale-[1.06] focus-visible:outline-none focus-visible:shadow-[0_0_0_2px_rgba(255,255,255,0.36)] ${
                        popoverOpen
                          ? "ring-1 ring-white/[0.24] ring-offset-[2.5px] ring-offset-[#000000]"
                          : "hover:ring-1 hover:ring-white/[0.18] hover:ring-offset-[2px] hover:ring-offset-[#000000]"
                      }`}
                    >
                      <StageMark
                        variant="score"
                        score={subject.score}
                        confidence={confidence}
                        size={15}
                      />
                    </button>

                    {/* Desktop anchored popover floating directly above the active StageMark (exact -16px / +8px geometry) */}
                    {popoverOpen && (
                      <div className="pointer-events-auto absolute bottom-[calc(100%+8px)] left-[-16px] z-20 hidden sm:block">
                        {popoverCard}
                      </div>
                    )}
                  </span>

                  {subject.x_handle && (
                    <span className="ml-[5px] text-[14px] font-normal text-[#71767B]">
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
        </div>

        {/* Mobile popover neatly centered below feed */}
        {popoverOpen && (
          <div className="mt-4 flex justify-center sm:hidden">
            {popoverCard}
          </div>
        )}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-[13px]">
        <span className="text-[#8F95A0]">Works on x.com and linkedin.com</span>
        <a
          href="https://github.com/opencred-ai/opencred/tree/main/extension"
          target="_blank"
          rel="noreferrer"
          className="group inline-flex items-center gap-1.5 font-medium text-[#D4D6DC] transition-colors hover:text-[#FFFFFF]"
        >
          <span>Load unpacked from GitHub</span>
          <svg
            width="13"
            height="13"
            viewBox="0 0 16 16"
            fill="none"
            aria-hidden="true"
            className="text-[#8F95A0] transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-[#FFFFFF]"
          >
            <path
              d="M3.5 8H12.5M12.5 8L8.5 4M12.5 8L8.5 12"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </a>
      </div>
    </section>
  );
}
