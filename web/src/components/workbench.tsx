"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ACTIVE_AGENT_BY_SLUG } from "@/lib/live-agents";
import {
  formatRange,
  formatScore,
  getScoreTone,
  normalizeConfidence,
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
      className="mt-14 scroll-mt-24 sm:mt-16"
    >
      {/* Borderless studio toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between sm:border-b sm:border-white/[0.07]">
        <div
          role="tablist"
          aria-label="Filter by category"
          className="flex flex-nowrap items-center gap-5 overflow-x-auto border-b border-white/[0.07] sm:gap-6 sm:border-b-0"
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
                className={`relative shrink-0 cursor-pointer pb-3 text-[13.5px] transition-colors ${
                  isActive
                    ? "font-medium text-[#F7F8F8] after:absolute after:right-0 after:bottom-0 after:left-0 after:h-[1.5px] after:bg-[#F7F8F8]"
                    : "text-[#7C828D] hover:text-[#F7F8F8]"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="relative mb-1 w-full sm:mb-2 sm:w-[200px]">
          <svg
            width="14"
            height="14"
            viewBox="0 0 16 16"
            fill="none"
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-[#7C828D]"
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
            placeholder="Search..."
            aria-label="Search people or handle"
            className="h-8 w-full rounded-[7px] border border-white/[0.08] bg-white/[0.02] pr-2.5 pl-8 text-[13px] text-[#F7F8F8] placeholder:text-[#7C828D] transition-colors hover:border-white/[0.14] focus:border-white/[0.20] focus:bg-[#111215] focus:outline-none"
          />
        </div>
      </div>

      {/* Sentence-case quiet column headers */}
      <div
        aria-hidden="true"
        className="hidden h-10 grid-cols-[minmax(220px,1.05fr)_minmax(0,1fr)_72px_176px_16px] items-center gap-4 border-b border-white/[0.06] text-[12px] font-normal text-[#7C828D] md:grid"
      >
        <span>Person</span>
        <span>Role</span>
        <span className="text-right">Claims</span>
        <span className="text-right">Score</span>
        <span />
      </div>

      {/* Open-ground rows */}
      {filteredSubjects.length === 0 ? (
        <div className="py-14 text-center text-[13.5px] text-[#9BA1A6]">
          No matching records for &ldquo;{query}&rdquo;.
        </div>
      ) : (
        <div className="divide-y divide-white/[0.06] border-b border-white/[0.06]">
          {filteredSubjects.map((subject) => {
            const confidence = normalizeConfidence(subject.confidence);
            const scoreToneClass = TONE_TEXT_CLASS[getScoreTone(subject.score)];
            const activeAgent = ACTIVE_AGENT_BY_SLUG[subject.slug];

            return (
              <div key={subject.slug}>
                <Link
                  href={`/${subject.slug}`}
                  className="group flex min-h-[56px] items-center justify-between gap-3 py-2.5 transition-colors hover:bg-[#111215] md:-mx-3 md:grid md:h-[56px] md:grid-cols-[minmax(220px,1.05fr)_minmax(0,1fr)_72px_176px_16px] md:gap-4 md:rounded-[8px] md:px-3 md:py-0"
                >
                  {/* Person + optional live agent handle (role stacks below on mobile) */}
                  <div className="flex min-w-0 items-center gap-3">
                    <Avatar src={subject.avatar} name={subject.name} size={28} />
                    <div className="flex min-w-0 flex-1 flex-col md:flex-row md:items-center md:gap-2.5">
                      <span className="shrink-0 truncate text-[14px] font-medium text-[#F7F8F8]">
                        {subject.name}
                      </span>
                      <span className="truncate text-[12.5px] text-[#7C828D] md:hidden">
                        {subject.role}
                      </span>
                      {activeAgent && (
                        <span
                          title={`${activeAgent.handle} (${activeAgent.tool}) verifying now`}
                          className="hidden shrink-0 items-center gap-1.5 font-mono text-[11.5px] text-[#7C828D] md:inline-flex"
                        >
                          <span className="h-[5px] w-[5px] rounded-full bg-[#34D399]" />
                          <span>{activeAgent.handle}</span>
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Role (clean aligned column on desktop) */}
                  <span className="hidden truncate text-[13px] text-[#9BA1A6] md:block">
                    {subject.role}
                  </span>

                  {/* Claims */}
                  <span className="hidden text-right text-[13px] text-[#7C828D] tabular-nums md:block">
                    {subject.n_resolved}
                  </span>

                  {/* Confidence-aware Score column */}
                  {confidence === "low" ? (
                    <div
                      title={`Low confidence (${subject.n_resolved} claims, 80% range ${formatRange(subject.interval_80)})`}
                      className="flex shrink-0 items-center justify-end"
                    >
                      <span className="text-[12.5px] text-[#7C828D]">
                        Low confidence
                      </span>
                    </div>
                  ) : (
                    <div
                      title={
                        confidence === "medium"
                          ? `Medium confidence (${subject.n_resolved} claims, 80% range ${formatRange(subject.interval_80)})`
                          : undefined
                      }
                      className="flex shrink-0 items-center justify-end gap-2.5 md:gap-3"
                    >
                      {confidence === "medium" && (
                        <span className="text-[11px] text-[#7C828D]">Med</span>
                      )}
                      <span className="inline-flex md:hidden">
                        <ScoreBar
                          score={subject.score}
                          confidence={confidence}
                          size="sm"
                        />
                      </span>
                      <span className="hidden md:inline-flex">
                        <ScoreBar
                          score={subject.score}
                          confidence={confidence}
                          size="md"
                        />
                      </span>
                      <span
                        className={`w-[38px] text-right text-[14px] font-medium tabular-nums ${scoreToneClass} ${
                          confidence === "medium" ? "opacity-75" : ""
                        }`}
                      >
                        {formatScore(subject.score)}
                      </span>
                    </div>
                  )}

                  {/* Row chevron */}
                  <svg
                    width="14"
                    height="14"
                    viewBox="0 0 16 16"
                    fill="none"
                    aria-hidden="true"
                    className="hidden shrink-0 text-[#525760] transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-[#F7F8F8] md:block"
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
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
