"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  formatRange,
  formatScore,
  getScoreTone,
  normalizeConfidence,
  TONE_TEXT_CLASS,
  type SubScore,
  type SubScoreKey,
  type SubjectGroup,
} from "@/lib/subjects";
import { Avatar } from "@/components/avatar";
import { StageMark } from "@/components/stage-mark";

export interface IndexSubject {
  id: string;
  slug: string;
  name: string;
  role: string;
  group: SubjectGroup;
  avatar: string | null;
  x_handle: string | null;
  bluesky_handle?: string | null;
  score: number;
  interval_80: [number, number];
  confidence: string;
  n_resolved: number;
  sub_scores: Partial<Record<SubScoreKey, SubScore>>;
}

interface PublicIndexProps {
  subjects: IndexSubject[];
  totalClaims: number;
}

type CategoryTab = "all" | SubjectGroup;
type SortKey = "claims" | "highest" | "lowest";

const CATEGORY_TABS: { id: CategoryTab; label: string }[] = [
  { id: "all", label: "All" },
  { id: "ai", label: "AI" },
  { id: "tech", label: "Tech" },
  { id: "finance", label: "Finance" },
  { id: "commentators", label: "Commentators" },
  { id: "orgs", label: "Orgs" },
];

const SORT_OPTIONS: { id: SortKey; label: string }[] = [
  { id: "claims", label: "Most claims" },
  { id: "highest", label: "Highest" },
  { id: "lowest", label: "Lowest" },
];

const DEFAULT_VISIBLE = 10;

function SubScoreCell({ sub }: { sub?: SubScore }) {
  if (!sub || normalizeConfidence(sub.confidence) === "low") {
    return (
      <span className="text-[13px] text-[#454A54] tabular-nums" title="Insufficient resolved claims">
        –
      </span>
    );
  }
  const isLow = sub.score < 65;
  const isMediumConf = normalizeConfidence(sub.confidence) === "medium";
  return (
    <span
      className={`text-[13.5px] tabular-nums ${
        isLow
          ? "text-[#F59E0B]"
          : isMediumConf
            ? "text-[#9BA1A6]"
            : "text-[#D4D6DC]"
      }`}
    >
      {formatScore(sub.score)}
    </span>
  );
}

export function PublicIndex({ subjects, totalClaims }: PublicIndexProps) {
  const [category, setCategory] = useState<CategoryTab>("all");
  const [sortBy, setSortBy] = useState<SortKey>("claims");
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const handleQ = q.replace(/^@/, "");
    const list = subjects.filter((s) => {
      if (category !== "all" && s.group !== category) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.role.toLowerCase().includes(q) ||
        (handleQ.length > 0 && s.x_handle && s.x_handle.toLowerCase().includes(handleQ)) ||
        (handleQ.length > 0 && s.bluesky_handle && s.bluesky_handle.toLowerCase().includes(handleQ))
      );
    });

    return list.slice().sort((a, b) => {
      if (sortBy === "claims") {
        return b.n_resolved - a.n_resolved || b.score - a.score;
      }
      const aLow = normalizeConfidence(a.confidence) === "low";
      const bLow = normalizeConfidence(b.confidence) === "low";
      if (aLow !== bLow) return aLow ? 1 : -1;
      if (sortBy === "highest") {
        return b.score - a.score || b.n_resolved - a.n_resolved;
      }
      return a.score - b.score || b.n_resolved - a.n_resolved;
    });
  }, [subjects, category, sortBy, query]);

  const showAll = expanded || query.trim().length > 0 || category !== "all";
  const visible = showAll ? filtered : filtered.slice(0, DEFAULT_VISIBLE);
  const hasMore = !showAll && filtered.length > DEFAULT_VISIBLE;

  return (
    <section id="index" className="mt-24 scroll-mt-20">
      {/* Header row */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-[26px] font-medium leading-[1.15] tracking-[-0.028em] text-[#F7F8F8] sm:text-[28px]">
            Public index
          </h2>
          <div className="mt-1.5 flex items-center gap-4 text-[13.5px] text-[#8F95A0] tabular-nums">
            <span>{subjects.length} tracked records</span>
            <span>{totalClaims.toLocaleString("en-US")} verified claims</span>
          </div>
        </div>

        {/* Search input */}
        <label className="relative block w-full sm:w-[248px]">
          <span className="sr-only">Search tracked people</span>
          <svg
            width="14"
            height="14"
            viewBox="0 0 16 16"
            fill="none"
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[#6B717C]"
          >
            <circle
              cx="7.25"
              cy="7.25"
              r="4.75"
              stroke="currentColor"
              strokeWidth="1.5"
            />
            <path
              d="M11 11L13.75 13.75"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
          </svg>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search people or roles"
            className="h-9 w-full rounded-[8px] border border-white/[0.09] bg-[#0D0E11] pr-3 pl-9 text-[13px] text-[#F7F8F8] placeholder:text-[#6B717C] transition-colors focus:border-white/[0.22] focus:bg-[#111318] focus:outline-none"
          />
        </label>
      </div>

      {/* Category tabs + Sort toggle */}
      <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.08]">
        <div
          role="tablist"
          aria-label="Filter by category"
          className="flex items-center gap-1 overflow-x-auto"
        >
          {CATEGORY_TABS.map((tab) => {
            const isActive = category === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => {
                  setCategory(tab.id);
                  setExpanded(false);
                }}
                className={`relative h-10 shrink-0 cursor-pointer px-2.5 text-[13px] transition-colors first:pl-0 ${
                  isActive
                    ? "font-medium text-[#F7F8F8]"
                    : "text-[#7C828D] hover:text-[#D4D6DC]"
                }`}
              >
                {tab.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-[-1px] h-[1.5px] bg-[#F7F8F8]"
                  />
                )}
              </button>
            );
          })}
        </div>

        <div
          role="group"
          aria-label="Sort records"
          className="flex items-center gap-1 pb-2 text-[12.5px] sm:pb-0"
        >
          <span className="mr-1 text-[#6B717C]">Sort</span>
          {SORT_OPTIONS.map((option) => {
            const isActive = sortBy === option.id;
            return (
              <button
                key={option.id}
                type="button"
                onClick={() => setSortBy(option.id)}
                className={`h-7 cursor-pointer rounded-[6px] px-2.5 transition-colors ${
                  isActive
                    ? "bg-white/[0.08] font-medium text-[#F7F8F8]"
                    : "text-[#7C828D] hover:text-[#D4D6DC]"
                }`}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Column headers */}
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 border-b border-white/[0.07] py-3 text-[12px] text-[#6B717C] md:grid-cols-[minmax(0,2.2fr)_80px_92px_96px_68px_132px]">
        <div>Person</div>
        <div className="hidden text-right md:block">Factual</div>
        <div className="hidden text-right md:block">Predictions</div>
        <div className="hidden text-right md:block">80% range</div>
        <div className="hidden text-right md:block">Claims</div>
        <div className="text-right">Overall</div>
      </div>

      {/* Rows */}
      {visible.length === 0 ? (
        <div className="py-12 text-center text-[13.5px] text-[#7C828D]">
          No tracked records match &ldquo;{query.trim()}&rdquo;.
        </div>
      ) : (
        <ul className="divide-y divide-white/[0.06]">
          {visible.map((subject) => {
            const confidence = normalizeConfidence(subject.confidence);
            const scoreTone = getScoreTone(subject.score);
            const scoreColor =
              confidence === "medium"
                ? "text-[#D4D6DC]"
                : TONE_TEXT_CLASS[scoreTone];

            return (
              <li key={subject.id}>
                <Link
                  href={`/${subject.slug}`}
                  className="group -mx-3 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 rounded-[8px] px-3 py-3.5 transition-colors hover:bg-white/[0.03] md:grid-cols-[minmax(0,2.2fr)_80px_92px_96px_68px_132px]"
                >
                  {/* Person */}
                  <div className="flex min-w-0 items-center gap-3">
                    <Avatar src={subject.avatar} name={subject.name} size={28} />
                    <div className="min-w-0">
                      <div className="truncate text-[14px] font-medium tracking-[-0.01em] text-[#F7F8F8]">
                        {subject.name}
                      </div>
                      <div className="truncate text-[12.5px] text-[#7C828D]">
                        {subject.role}
                      </div>
                    </div>
                  </div>

                  {/* Factual */}
                  <div className="hidden text-right md:block">
                    <SubScoreCell sub={subject.sub_scores.factual} />
                  </div>

                  {/* Predictions */}
                  <div className="hidden text-right md:block">
                    <SubScoreCell sub={subject.sub_scores.prediction} />
                  </div>

                  {/* 80% uncertainty range */}
                  <div className="hidden text-right text-[13px] text-[#7C828D] tabular-nums md:block">
                    {formatRange(subject.interval_80)}
                  </div>

                  {/* Claims */}
                  <div className="hidden text-right text-[13px] text-[#8F95A0] tabular-nums md:block">
                    {subject.n_resolved}
                  </div>

                  {/* Overall */}
                  <div className="flex items-center justify-end gap-2.5">
                    {confidence === "low" ? (
                      <span className="text-[12.5px] text-[#7C828D]">
                        Low confidence
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5">
                        <StageMark
                          variant="score"
                          score={subject.score}
                          confidence={confidence}
                          size={14}
                        />
                        <span
                          className={`min-w-[34px] text-right text-[14px] font-medium tabular-nums ${scoreColor}`}
                        >
                          {formatScore(subject.score)}
                        </span>
                      </span>
                    )}
                    <svg
                      width="13"
                      height="13"
                      viewBox="0 0 16 16"
                      fill="none"
                      aria-hidden="true"
                      className="shrink-0 text-[#4B505B] transition-all duration-150 group-hover:translate-x-0.5 group-hover:text-[#D4D6DC]"
                    >
                      <path
                        d="M6.25 4L10.25 8L6.25 12"
                        stroke="currentColor"
                        strokeWidth="1.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      {/* Expand footer */}
      {hasMore && (
        <div className="border-t border-white/[0.07] pt-4">
          <button
            type="button"
            onClick={() => setExpanded(true)}
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 text-[13px] font-medium text-[#9BA1A6] transition-colors hover:text-[#F7F8F8]"
          >
            <span>Show all {filtered.length} tracked records</span>
            <svg
              width="12"
              height="12"
              viewBox="0 0 16 16"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M4 6.25L8 10.25L12 6.25"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        </div>
      )}
    </section>
  );
}
