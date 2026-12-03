"use client";

import { useState } from "react";
import Link from "next/link";
import {
  formatRange,
  formatScore,
  getOrderedSubScores,
  getScoreTone,
  normalizeConfidence,
  type Subject,
  TONE_HEX,
} from "@/lib/subjects";
import { Avatar } from "@/components/avatar";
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

  const { subject, postText, dateLabel } = active;
  const confidence = normalizeConfidence(subject.confidence);
  const isMedium = confidence === "medium";
  // Omit low-confidence sub-scores in the hover card (e.g. Elon Musk's 5-claim Guidance)
  const subScores = getOrderedSubScores(subject.sub_scores, {
    excludeLowConfidence: true,
  });

  const rangeLow = Math.max(0, Math.min(100, subject.interval_80[0]));
  const rangeHigh = Math.max(rangeLow, Math.min(100, subject.interval_80[1]));
  const pointPos = Math.max(0, Math.min(100, subject.score));

  return (
    <section id="extension" className="mt-24 scroll-mt-24 sm:mt-28">
      <div className="flex flex-col gap-3 border-b border-white/[0.07] sm:flex-row sm:items-end sm:justify-between">
        <h2 className="text-[22px] font-medium tracking-[-0.02em] text-[#F7F8F8] sm:pb-3">
          In your feed
        </h2>

        <div
          role="tablist"
          aria-label="Preview account"
          className="flex items-center gap-5 sm:gap-6"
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
                className={`relative cursor-pointer pb-3 text-[13.5px] transition-colors ${
                  isSelected
                    ? "font-medium text-[#F7F8F8] after:absolute after:right-0 after:bottom-0 after:left-0 after:h-[1.5px] after:bg-[#F7F8F8]"
                    : "text-[#7C828D] hover:text-[#F7F8F8]"
                }`}
              >
                {entry.subject.name}
              </button>
            );
          })}
        </div>
      </div>

      {/* Native X feed slice + compact 272px handle-only popover */}
      <div className="mt-7 grid grid-cols-1 items-start gap-5 md:grid-cols-[minmax(0,1fr)_272px] md:gap-5">
        <div className="w-full overflow-hidden rounded-[12px] border border-[#2F3336] bg-[#000000]">
          {/* Primary post with interactive opencred StageMark (exact 3px / 3px / 5px spacing) */}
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

                  <button
                    type="button"
                    onClick={() => setPopoverOpen((open) => !open)}
                    aria-label={`Toggle opencred record for ${subject.name}`}
                    aria-expanded={popoverOpen}
                    className="relative ml-[3px] inline-flex h-[15px] w-[15px] shrink-0 cursor-pointer items-center justify-center rounded-full p-0 transition-[transform,box-shadow] duration-150 after:absolute after:-inset-1 after:content-[''] hover:scale-[1.08] hover:shadow-[0_0_0_2.5px_rgba(255,255,255,0.14)] focus-visible:outline-none focus-visible:shadow-[0_0_0_2px_rgba(255,255,255,0.36)]"
                  >
                    <StageMark
                      variant="score"
                      score={subject.score}
                      confidence={confidence}
                      size={15}
                    />
                  </button>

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
        </div>

        {/* 1:1 mirror of handle-only extension popover (272px) */}
        <div className="w-full md:flex md:justify-end">
          {popoverOpen ? (
            <div
              role="dialog"
              aria-label={`${subject.name} opencred record`}
              className="w-full overflow-hidden rounded-[10px] border border-white/[0.10] bg-[#111215] text-left shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_16px_40px_rgba(0,0,0,0.56),0_4px_14px_rgba(0,0,0,0.36)] md:w-[272px]"
            >
              {/* Top section */}
              <div className="px-4 py-[14px]">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 pt-[1px]">
                    <div className="truncate text-[13.5px] font-semibold leading-[1.25] tracking-[-0.015em] text-[#F7F8F8]">
                      {subject.name}
                    </div>
                    <div className="mt-[2px] truncate text-[11.5px] leading-[1.3] text-[#7C828D]">
                      {subject.role}
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-col items-end">
                    <div className="inline-flex items-center gap-[5px]">
                      <StageMark
                        variant="score"
                        score={subject.score}
                        confidence={confidence}
                        size={15}
                      />
                      <span className="text-[18px] font-semibold leading-none tracking-[-0.025em] text-[#F7F8F8] tabular-nums">
                        {formatScore(subject.score)}
                      </span>
                    </div>
                    <div className="mt-[3px] text-[11px] leading-[1.25] text-[#7C828D] tabular-nums">
                      {isMedium ? "Medium · " : ""}
                      {subject.n_resolved}{" "}
                      {subject.n_resolved === 1 ? "claim" : "claims"}
                    </div>
                  </div>
                </div>

                {/* Subtle 80% range bar for medium-confidence records */}
                {isMedium && (
                  <div className="mt-3.5">
                    <div className="flex items-center justify-between text-[11px] text-[#7C828D] tabular-nums">
                      <span>80% range</span>
                      <span>{formatRange(subject.interval_80)}</span>
                    </div>
                    <div className="relative mt-1.5 h-[4px] rounded-full bg-white/[0.08]">
                      <div
                        className="absolute top-0 bottom-0 rounded-full bg-white/[0.28]"
                        style={{
                          left: `${rangeLow}%`,
                          width: `${Math.max(4, rangeHigh - rangeLow)}%`,
                        }}
                      />
                      <div
                        className="absolute top-1/2 h-[8px] w-[2px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#F7F8F8]"
                        style={{ left: `${pointPos}%` }}
                      />
                    </div>
                  </div>
                )}

                {/* Sub-score breakdown (low-confidence sub-scores omitted) */}
                {subScores.length > 0 && (
                  <div className="mt-[14px] flex flex-col gap-[9px]">
                    {subScores.map((item) => {
                      const pct = Math.max(0, Math.min(100, item.data.score));
                      const barColor = TONE_HEX[getScoreTone(item.data.score)];
                      const subMed =
                        normalizeConfidence(item.data.confidence) === "medium";
                      return (
                        <div
                          key={item.key}
                          className="grid grid-cols-[76px_1fr_36px] items-center gap-[10px]"
                        >
                          <span className="whitespace-nowrap text-[12px] leading-[1.2] text-[#9BA1A6]">
                            {item.label}
                          </span>
                          <div className="h-[4px] overflow-hidden rounded-full bg-white/[0.085]">
                            <div
                              className={`h-full rounded-full ${
                                subMed ? "opacity-75" : ""
                              }`}
                              style={{
                                width: `${pct}%`,
                                backgroundColor: barColor,
                              }}
                            />
                          </div>
                          <span className="text-right text-[12px] font-medium leading-[1.2] text-[#F7F8F8] tabular-nums">
                            {formatScore(item.data.score)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Footer: single hairline + full-row hoverable View record link */}
              <div className="border-t border-white/[0.075]">
                <Link
                  href={`/${subject.slug}`}
                  className="group flex items-center justify-between px-4 py-[10px] text-[12px] font-medium leading-[1.2] text-[#9BA1A6] transition-colors hover:bg-white/[0.05] hover:text-[#F7F8F8] focus-visible:bg-white/[0.05] focus-visible:text-[#F7F8F8] focus-visible:outline-none"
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
            <div className="w-full rounded-[10px] border border-dashed border-white/[0.1] px-4 py-4 text-[12.5px] leading-[1.5] text-[#7C828D] md:w-[272px]">
              Click the opencred mark next to {subject.name} to open the record
              card.
            </div>
          )}
        </div>
      </div>

      <div className="mt-4">
        <a
          href="https://github.com/NoahLloyd/opencred/tree/main/extension"
          target="_blank"
          rel="noreferrer"
          className="group inline-flex items-center gap-1.5 text-[13px] text-[#9BA1A6] transition-colors hover:text-[#F7F8F8]"
        >
          <span>Load unpacked from GitHub</span>
          <svg
            width="13"
            height="13"
            viewBox="0 0 16 16"
            fill="none"
            aria-hidden="true"
            className="text-[#7C828D] transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-[#F7F8F8]"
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
