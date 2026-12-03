"use client";

import { useState } from "react";
import Link from "next/link";
import { REPO_URL } from "@/lib/site";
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

interface ExtensionPreviewProps {
  entries: PreviewEntry[];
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
      className="mt-3 flex max-w-[360px] items-center justify-between text-[#71767B]"
    >
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none">
        <path
          d="M1.751 10c0-4.42 3.584-8 8.005-8h4.366c4.49 0 8.129 3.64 8.129 8.13 0 2.96-1.607 5.68-4.196 7.11l-8.054 4.46v-3.69h-.067c-4.49.1-8.183-3.51-8.183-8.01z"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
      </svg>
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none">
        <path
          d="M17 2l4 4-4 4M3 11V9a4 4 0 0 1 4-4h14M7 22l-4-4 4-4M21 13v2a4 4 0 0 1-4 4H3"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none">
        <path
          d="M16.697 5.5c-1.222-.06-2.679.51-3.89 2.16l-.805 1.09-.806-1.09C9.984 6.01 8.526 5.44 7.304 5.5c-1.243.07-2.349.78-2.91 1.91-.552 1.12-.633 2.78.479 4.82 1.074 1.97 3.257 4.27 7.129 6.61 3.87-2.34 6.052-4.64 7.126-6.61 1.111-2.04 1.03-3.7.477-4.82-.561-1.13-1.666-1.84-2.908-1.91z"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
      </svg>
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none">
        <path
          d="M5 4.5C5 3.12 6.12 2 7.5 2h9C17.88 2 19 3.12 19 4.5v17.2l-7-4.9-7 4.9V4.5z"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
      </svg>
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

export function ExtensionPreview({ entries }: ExtensionPreviewProps) {
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [popoverOpen, setPopoverOpen] = useState(true);

  const active = entries[selectedIdx] ?? entries[0];
  if (!active) return null;

  const { subject, postText, dateLabel } = active;
  const confidence = normalizeConfidence(subject.confidence);
  const isMedium = confidence === "medium";
  const isLow = confidence === "low";
  const subScores = getOrderedSubScores(subject.sub_scores, {
    excludeLowConfidence: true,
  });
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

      <div className="border-t border-white/[0.075]">
        <Link
          href={`/${subject.slug}`}
          className="group flex items-center justify-between px-4 py-[10px] text-[12px] font-medium leading-[1.2] text-[#C8CCD4] transition-colors hover:bg-white/[0.05] hover:text-[#F7F8F8] focus-visible:bg-white/[0.05] focus-visible:text-[#F7F8F8] focus-visible:outline-none"
        >
          <span>View record</span>
          <svg
            width="12"
            height="12"
            viewBox="0 0 16 16"
            fill="none"
            aria-hidden="true"
            className="text-[#7C828D] transition-all duration-150 group-hover:translate-x-[1.5px] group-hover:text-[#F7F8F8]"
          >
            <path
              d="M6 3.5L10.5 8L6 12.5"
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
    <section
      id="extension"
      className="mt-28 scroll-mt-20 border-t border-white/[0.07] pt-16"
    >
      <div className="grid grid-cols-1 gap-12 lg:grid-cols-[0.88fr_1.12fr] lg:items-center">
        {/* Left: Why the extension is useful + confidence mark legend */}
        <div>
          <h2 className="text-[26px] font-medium leading-[1.15] tracking-[-0.028em] text-[#F7F8F8] sm:text-[28px]">
            On X and LinkedIn
          </h2>
          <p className="mt-3.5 max-w-[400px] text-[15px] leading-[1.56] text-[#8F95A0]">
            The Chrome extension places a quiet mark next to tracked names on
            x.com and linkedin.com. Hover for their track record, or click
            through to the exact quotes and sources.
          </p>

          {/* 3-state confidence legend using real StageMarks */}
          <dl className="mt-7 divide-y divide-white/[0.06] border-y border-white/[0.07]">
            <div className="flex items-center justify-between gap-4 py-3 text-[13px]">
              <dt className="inline-flex items-center gap-2.5 font-medium text-[#E4E4E7]">
                <StageMark variant="score" score={81.2} confidence="high" size={14} />
                <span>Solid ring</span>
              </dt>
              <dd className="text-[#7C828D]">High confidence</dd>
            </div>
            <div className="flex items-center justify-between gap-4 py-3 text-[13px]">
              <dt className="inline-flex items-center gap-2.5 font-medium text-[#E4E4E7]">
                <StageMark variant="score" score={71.2} confidence="medium" size={14} />
                <span>Dashed ring</span>
              </dt>
              <dd className="text-[#7C828D]">Medium confidence</dd>
            </div>
            <div className="flex items-center justify-between gap-4 py-3 text-[13px]">
              <dt className="inline-flex items-center gap-2.5 font-medium text-[#8F95A0]">
                <span
                  aria-hidden="true"
                  className="inline-block h-[14px] w-[14px] rounded-full border border-dashed border-white/[0.16]"
                />
                <span>No mark shown</span>
              </dt>
              <dd className="text-[#7C828D]">Insufficient record</dd>
            </div>
          </dl>

          <div className="mt-6 flex flex-wrap items-center gap-4">
            <a
              href={`${REPO_URL}/tree/main/extension`}
              target="_blank"
              rel="noreferrer"
              className="group inline-flex h-9 items-center gap-1.5 rounded-[8px] border border-white/[0.11] bg-white/[0.05] px-4 text-[13px] font-medium text-[#F7F8F8] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] transition-colors hover:border-white/[0.18] hover:bg-white/[0.09]"
            >
              <span>Load unpacked from GitHub</span>
              <svg
                width="12"
                height="12"
                viewBox="0 0 16 16"
                fill="none"
                aria-hidden="true"
                className="text-[#8F95A0] transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-[#F7F8F8]"
              >
                <path
                  d="M3.5 8H12.5M12.5 8L8.75 4.25M12.5 8L8.75 11.75"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </a>
            <span className="text-[12.5px] text-[#7C828D]">
              Chrome &amp; Chromium
            </span>
          </div>
        </div>

        {/* Right: Focused native X post + cleanly anchored hover card */}
        <div className="overflow-hidden rounded-[12px] border border-white/[0.09] bg-[#0B0C0F] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
          {/* Switcher bar */}
          <div className="flex items-center justify-between gap-3 border-b border-white/[0.07] px-4">
            <div
              role="tablist"
              aria-label="Preview extension on sample accounts"
              className="flex items-center gap-1 overflow-x-auto"
            >
              {entries.map((entry, idx) => {
                const isActive = idx === selectedIdx;
                return (
                  <button
                    key={entry.subject.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => {
                      setSelectedIdx(idx);
                      setPopoverOpen(true);
                    }}
                    className={`relative h-11 shrink-0 cursor-pointer px-2.5 text-[12.5px] transition-colors first:pl-0 ${
                      isActive
                        ? "font-medium text-[#F7F8F8]"
                        : "text-[#7C828D] hover:text-[#D4D6DC]"
                    }`}
                  >
                    {entry.subject.name}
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
            <span className="shrink-0 text-[11.5px] text-[#6B717C]">
              x.com preview
            </span>
          </div>

          {/* Native X tweet surface + floating hover card cleanly arranged */}
          <div className="bg-[#000000] px-5 pt-6 pb-7 sm:px-7">
            <div className="flex items-start gap-3">
              <Avatar src={subject.avatar} name={subject.name} size={40} />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center leading-[1.25]">
                  <span className="text-[15px] font-bold text-[#E7E9EA]">
                    {subject.name}
                  </span>
                  <VerifiedBadge />
                  <span className="relative ml-[3px] mr-[5px] inline-flex items-center">
                    <button
                      type="button"
                      onClick={() => setPopoverOpen((prev) => !prev)}
                      aria-expanded={popoverOpen}
                      aria-label={`Toggle ${subject.name} opencred card`}
                      className={`inline-flex h-[18px] w-[18px] cursor-pointer items-center justify-center rounded-full transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-white/40 ${
                        popoverOpen
                          ? "bg-white/[0.14] ring-1 ring-white/[0.22]"
                          : "hover:bg-white/[0.10]"
                      }`}
                    >
                      <StageMark
                        variant="score"
                        score={subject.score}
                        confidence={confidence}
                        size={14}
                      />
                    </button>
                  </span>
                  {subject.x_handle && (
                    <span className="text-[14.5px] text-[#71767B]">
                      @{subject.x_handle}
                    </span>
                  )}
                  <span className="ml-2 text-[14px] text-[#71767B]">
                    {dateLabel}
                  </span>
                </div>

                <p className="mt-1.5 text-[15px] leading-[1.45] text-[#E7E9EA]">
                  {postText}
                </p>

                <QuietActionRow />
              </div>
            </div>

            {/* Anchored hover card sitting cleanly beneath the inline mark */}
            {popoverOpen && (
              <div className="mt-5 flex justify-start pl-[52px] sm:pl-[84px]">
                {popoverCard}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
