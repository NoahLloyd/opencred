"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ACTIVE_AGENT_BY_SLUG } from "@/lib/live-agents";
import {
  formatScore,
  getScoreTone,
  type SlimSubject,
  type SubjectGroup,
  TONE_TEXT_CLASS,
} from "@/lib/subjects";
import { Avatar } from "@/components/avatar";
import { ScoreBar } from "@/components/score-bar";

type FilterTab = "ai" | "tech" | "finance" | "commentators" | "orgs" | "all";

const TABS: { id: FilterTab; label: string }[] = [
  { id: "ai", label: "AI" },
  { id: "tech", label: "Tech" },
  { id: "finance", label: "Finance" },
  { id: "commentators", label: "Commentators" },
  { id: "orgs", label: "Orgs" },
  { id: "all", label: "All" },
];

interface WorkbenchProps {
  subjects: SlimSubject[];
}

export function Workbench({ subjects }: WorkbenchProps) {
  const [activeTab, setActiveTab] = useState<FilterTab>("ai");
  const [query, setQuery] = useState("");

  const filteredSubjects = useMemo(() => {
    const trimmed = query.trim().toLowerCase().replace(/^@/, "");
    if (trimmed) {
      return subjects.filter((s) => {
        const nameMatch = s.name.toLowerCase().includes(trimmed);
        const slugMatch = s.slug.toLowerCase().includes(trimmed);
        const handleMatch = s.x_handle?.toLowerCase().includes(trimmed) ?? false;
        const roleMatch = s.role.toLowerCase().includes(trimmed);
        return nameMatch || slugMatch || handleMatch || roleMatch;
      });
    }

    if (activeTab === "all") return subjects;
    return subjects.filter((s) => s.group === (activeTab as SubjectGroup));
  }, [subjects, activeTab, query]);

  return (
    <section
      id="index"
      aria-label="Track record index"
      className="scroll-mt-20 overflow-hidden rounded-[12px] border border-white/[0.08] bg-[#101014] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
    >
      {/* Toolbar */}
      <div className="flex flex-col gap-3 border-b border-white/[0.08] px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
        <div
          role="tablist"
          aria-label="Filter by category"
          className="flex flex-nowrap items-center gap-0.5 overflow-x-auto sm:gap-1"
        >
          {TABS.map((tab) => {
            const isActive = !query.trim() && activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => {
                  setActiveTab(tab.id);
                  if (query) setQuery("");
                }}
                className={`h-7 shrink-0 rounded-[6px] px-2 text-[12px] font-medium transition-colors cursor-pointer sm:px-2.5 sm:text-[12.5px] ${
                  isActive
                    ? "bg-[#1F1F28] text-[#F4F4F6] ring-1 ring-white/[0.14] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
                    : "text-[#A1A1AF] hover:bg-white/[0.04] hover:text-[#F4F4F6]"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-[228px]">
          <svg
            width="14"
            height="14"
            viewBox="0 0 16 16"
            fill="none"
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-[#858594]"
          >
            <circle
              cx="7"
              cy="7"
              r="4.75"
              stroke="currentColor"
              strokeWidth="1.4"
            />
            <path
              d="M10.7 10.7L13.8 13.8"
              stroke="currentColor"
              strokeWidth="1.4"
              strokeLinecap="round"
            />
          </svg>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search people or @handle"
            aria-label="Search people or handle"
            className="h-8 w-full rounded-[7px] border border-white/[0.08] bg-[#0A0A0C] pr-3 pl-8 text-[13px] text-[#F4F4F6] placeholder:text-[#858594] transition-colors focus:border-white/[0.22] focus:outline-none"
          />
        </div>
      </div>

      {/* Column headers */}
      <div
        aria-hidden="true"
        className="hidden h-9 grid-cols-[minmax(0,1fr)_70px_82px_60px_164px_18px] items-center gap-4 border-b border-white/[0.06] bg-white/[0.015] px-5 text-[11px] font-medium tracking-[0.04em] uppercase text-[#858594] md:grid"
      >
        <span>Person</span>
        <span className="text-right">Factual</span>
        <span className="text-right">Predictions</span>
        <span className="text-right">Claims</span>
        <span className="text-right">Score</span>
        <span />
      </div>

      {/* Rows */}
      {filteredSubjects.length === 0 ? (
        <div className="px-5 py-12 text-center text-[13px] text-[#A1A1AF]">
          No matching records for &ldquo;{query}&rdquo;.
        </div>
      ) : (
        <div className="divide-y divide-white/[0.06]">
          {filteredSubjects.map((subject) => {
            const scoreToneClass = TONE_TEXT_CLASS[getScoreTone(subject.score)];
            const factual = subject.sub_scores.factual;
            const prediction = subject.sub_scores.prediction;
            const activeAgent = ACTIVE_AGENT_BY_SLUG[subject.slug];

            return (
              <Link
                key={subject.slug}
                href={`/${subject.slug}`}
                className="group flex min-h-[52px] items-center justify-between gap-3 px-4 py-2.5 transition-colors hover:bg-[#16161D] md:grid md:h-[52px] md:grid-cols-[minmax(0,1fr)_70px_82px_60px_164px_18px] md:gap-4 md:px-5 md:py-0"
              >
                {/* Person + consistent sans role + quiet live agent indicator on desktop */}
                <div className="flex min-w-0 items-center gap-3">
                  <Avatar src={subject.avatar} name={subject.name} size={28} />
                  <div className="flex min-w-0 flex-1 flex-col md:flex-row md:items-center md:gap-2.5">
                    <span className="shrink-0 truncate text-[14px] font-medium text-[#F4F4F6]">
                      {subject.name}
                    </span>
                    <span className="truncate text-[12px] text-[#858594] md:text-[12.5px]">
                      {subject.role}
                    </span>
                    {activeAgent && (
                      <span
                        title={`${activeAgent.handle} (${activeAgent.tool}) verifying now`}
                        className="hidden shrink-0 items-center gap-1.5 font-mono text-[11.5px] text-[#858594] md:inline-flex"
                      >
                        <span className="relative flex h-1.5 w-1.5">
                          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#34D399]/60 opacity-75" />
                          <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-[#34D399]" />
                        </span>
                        <span>{activeAgent.handle}</span>
                      </span>
                    )}
                  </div>
                </div>

                {/* Factual */}
                <span className="hidden text-right text-[13px] text-[#A1A1AF] tabular-nums md:block">
                  {factual ? formatScore(factual.score) : "-"}
                </span>

                {/* Predictions */}
                <span className="hidden text-right text-[13px] text-[#A1A1AF] tabular-nums md:block">
                  {prediction ? formatScore(prediction.score) : "-"}
                </span>

                {/* Claims */}
                <span className="hidden text-right text-[13px] text-[#858594] tabular-nums md:block">
                  {subject.n_resolved}
                </span>

                {/* Score + fractional segmented bar */}
                <div className="flex shrink-0 items-center justify-end gap-2.5 md:gap-3.5">
                  <span className="inline-flex md:hidden">
                    <ScoreBar score={subject.score} size="sm" />
                  </span>
                  <span className="hidden md:inline-flex">
                    <ScoreBar score={subject.score} size="md" />
                  </span>
                  <span
                    className={`w-[38px] text-right text-[14px] font-medium tabular-nums ${scoreToneClass}`}
                  >
                    {formatScore(subject.score)}
                  </span>
                </div>

                {/* Row chevron */}
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 16 16"
                  fill="none"
                  aria-hidden="true"
                  className="hidden shrink-0 text-[#858594] transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-[#F4F4F6] md:block"
                >
                  <path
                    d="M6 3.75L10.25 8L6 12.25"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </Link>
            );
          })}
        </div>
      )}
    </section>
  );
}
