"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ACTIVE_AGENT_BY_SLUG } from "@/lib/live-agents";
import {
  type ClaimOutcome,
  formatConfidenceLabel,
  formatOutcomeLabel,
  formatRange,
  formatScore,
  formatSourceDomain,
  formatYear,
  getOrderedSubScores,
  getOutcomeTone,
  normalizeConfidence,
  type SlimSubject,
  type SubjectGroup,
} from "@/lib/subjects";
import { Avatar } from "@/components/avatar";
import { ScoreBar } from "@/components/score-bar";
import { StageMark } from "@/components/stage-mark";

type FilterTab = "ai" | "tech" | "finance" | "commentators" | "orgs" | "all";
type SortKey = "claims" | "score";

const TABS: { id: FilterTab; label: string }[] = [
  { id: "ai", label: "AI" },
  { id: "tech", label: "Tech" },
  { id: "finance", label: "Finance" },
  { id: "commentators", label: "Commentators" },
  { id: "orgs", label: "Orgs" },
  { id: "all", label: "All" },
];

const DEFAULT_VISIBLE_ROWS = 8;

export interface WorkbenchClaimPreview {
  id: string;
  outcome: ClaimOutcome;
  proposition: string;
  said_on: string | null;
  source_url: string;
}

export interface WorkbenchSubject extends SlimSubject {
  previewClaims: WorkbenchClaimPreview[];
}

interface WorkbenchProps {
  subjects: WorkbenchSubject[];
}

function VerdictGlyph({ outcome }: { outcome: ClaimOutcome }) {
  const tone = getOutcomeTone(outcome);

  if (tone === "high") {
    return (
      <svg
        width="14"
        height="14"
        viewBox="0 0 16 16"
        fill="none"
        aria-hidden="true"
        className="mt-[2px] shrink-0 text-[#34D399]"
      >
        <circle cx="8" cy="8" r="6.5" fill="currentColor" fillOpacity="0.16" />
        <path
          d="M5.25 8.15L7.1 10L10.85 6.15"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  if (tone === "low") {
    return (
      <svg
        width="14"
        height="14"
        viewBox="0 0 16 16"
        fill="none"
        aria-hidden="true"
        className="mt-[2px] shrink-0 text-[#F59E0B]"
      >
        <circle cx="8" cy="8" r="6.5" fill="currentColor" fillOpacity="0.16" />
        <path
          d="M5.75 5.75L10.25 10.25M10.25 5.75L5.75 10.25"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      className="mt-[2px] shrink-0 text-[#9BA1A6]"
    >
      <circle cx="8" cy="8" r="6.5" fill="currentColor" fillOpacity="0.16" />
      <path
        d="M5.5 8H10.5"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

function verdictTextClass(outcome: ClaimOutcome): string {
  const tone = getOutcomeTone(outcome);
  if (tone === "high") return "text-[#34D399]/90";
  if (tone === "low") return "text-[#F59E0B]/90";
  return "text-[#9BA1A6]";
}

export function Workbench({ subjects }: WorkbenchProps) {
  const [activeTab, setActiveTab] = useState<FilterTab>("ai");
  const [sortKey, setSortKey] = useState<SortKey>("claims");
  const [query, setQuery] = useState("");
  const [selectedSlug, setSelectedSlug] = useState<string>(
    subjects.find((s) => s.slug === "dario-amodei")?.slug ??
      subjects[0]?.slug ??
      ""
  );
  const [expanded, setExpanded] = useState(false);

  const filteredSubjects = useMemo(() => {
    const trimmed = query.trim().toLowerCase().replace(/^@/, "");
    const base = trimmed
      ? subjects.filter((s) => {
          const nameMatch = s.name.toLowerCase().includes(trimmed);
          const slugMatch = s.slug.toLowerCase().includes(trimmed);
          const handleMatch =
            s.x_handle?.toLowerCase().includes(trimmed) ?? false;
          const roleMatch = s.role.toLowerCase().includes(trimmed);
          return nameMatch || slugMatch || handleMatch || roleMatch;
        })
      : activeTab === "all"
        ? subjects
        : subjects.filter((s) => s.group === (activeTab as SubjectGroup));

    return base.slice().sort((a, b) => {
      if (sortKey === "claims") {
        if (b.n_resolved !== a.n_resolved) return b.n_resolved - a.n_resolved;
        return b.score - a.score;
      }
      return b.score - a.score;
    });
  }, [subjects, activeTab, query, sortKey]);

  const visibleSubjects =
    expanded || query.trim().length > 0
      ? filteredSubjects
      : filteredSubjects.slice(0, DEFAULT_VISIBLE_ROWS);

  const selectedSubject =
    filteredSubjects.find((s) => s.slug === selectedSlug) ??
    filteredSubjects[0] ??
    subjects[0] ??
    null;

  const selectedConfidence = selectedSubject
    ? normalizeConfidence(selectedSubject.confidence)
    : "high";
  const selectedSubScores = selectedSubject
    ? getOrderedSubScores(selectedSubject.sub_scores, {
        excludeLowConfidence: true,
      })
    : [];
  const selectedActiveAgent = selectedSubject
    ? ACTIVE_AGENT_BY_SLUG[selectedSubject.slug]
    : undefined;

  const hasSubBreakdown = selectedSubScores.length > 1;
  const inspectorClaims = selectedSubject
    ? selectedSubject.previewClaims.slice(0, hasSubBreakdown ? 3 : 4)
    : [];

  return (
    <section
      id="index"
      aria-label="Track record index"
      className="mt-8 scroll-mt-24 sm:mt-9"
    >
      {/* Framed multi-pane software stage (Linear hero app shell + Lightbound dark workspace) */}
      <div className="relative overflow-hidden rounded-[12px] border border-white/[0.08] bg-[#0E0F12] shadow-[inset_0_1px_0_rgba(255,255,255,0.07),0_32px_96px_rgba(0,0,0,0.65)]">
        {/* Specular top lip highlight */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/[0.22] to-transparent"
        />

        {/* Integrated app toolbar */}
        <div className="flex flex-col gap-2.5 border-b border-white/[0.06] bg-[#121317] px-4 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          {/* Quiet borderless text/fill tabs with edge-to-edge mobile scroll */}
          <div className="relative -mx-4 min-w-0 sm:mx-0">
            <div
              role="tablist"
              aria-label="Filter by category"
              className="flex flex-nowrap items-center gap-0.5 overflow-x-auto px-4 pr-8 sm:px-0"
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
                      setExpanded(false);
                      if (query) setQuery("");
                      const inTab =
                        tab.id === "all"
                          ? subjects
                          : subjects.filter((s) => s.group === tab.id);
                      const sorted = inTab
                        .slice()
                        .sort((a, b) =>
                          sortKey === "claims"
                            ? b.n_resolved - a.n_resolved || b.score - a.score
                            : b.score - a.score
                        );
                      if (sorted[0]) setSelectedSlug(sorted[0].slug);
                    }}
                    className={`shrink-0 cursor-pointer rounded-[6px] px-2.5 py-1.5 text-[12.5px] leading-none transition-colors ${
                      isActive
                        ? "bg-white/[0.09] font-medium text-[#F7F8F8] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
                        : "text-[#8F95A0] hover:bg-white/[0.04] hover:text-[#E4E4E7]"
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-[#121317] to-transparent sm:hidden"
            />
          </div>

          <div className="relative w-full sm:w-[216px]">
            <svg
              width="13"
              height="13"
              viewBox="0 0 16 16"
              fill="none"
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-[#8F95A0]"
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
              placeholder="Search person or @handle"
              aria-label="Search people or handle"
              className="h-[30px] w-full rounded-[6px] border border-white/[0.08] bg-[#0A0B0D] pr-2.5 pl-8 text-[12.5px] text-[#F7F8F8] placeholder:text-[#7C828D] transition-colors hover:border-white/[0.14] focus:border-white/[0.22] focus:bg-[#0E0F12] focus:outline-none"
            />
          </div>
        </div>

        {/* Multi-pane body: Left track-record ledger | Right live evidence inspector */}
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.56fr)_minmax(350px,1fr)] lg:divide-x lg:divide-white/[0.06]">
          {/* Left Pane: Track record list */}
          <div className="min-w-0">
            <div className="hidden h-[34px] grid-cols-[minmax(185px,1fr)_minmax(0,0.95fr)_62px_138px] items-center gap-3 border-b border-white/[0.05] bg-[#0C0D10] px-5 text-[12px] font-normal text-[#8F95A0] md:grid">
              <span>Person</span>
              <span>Role</span>
              <button
                type="button"
                onClick={() => setSortKey("claims")}
                className={`cursor-pointer text-right transition-colors hover:text-[#F7F8F8] ${
                  sortKey === "claims" ? "font-medium text-[#D4D6DC]" : ""
                }`}
              >
                Claims{sortKey === "claims" ? " ↓" : ""}
              </button>
              <button
                type="button"
                onClick={() => setSortKey("score")}
                className={`cursor-pointer text-right transition-colors hover:text-[#F7F8F8] ${
                  sortKey === "score" ? "font-medium text-[#D4D6DC]" : ""
                }`}
              >
                Score{sortKey === "score" ? " ↓" : ""}
              </button>
            </div>

            {filteredSubjects.length === 0 ? (
              <div className="py-14 text-center text-[13.5px] text-[#8F95A0]">
                No matching records for &ldquo;{query}&rdquo;.
              </div>
            ) : (
              <div className="divide-y divide-white/[0.05]">
                {visibleSubjects.map((subject) => {
                  const confidence = normalizeConfidence(subject.confidence);
                  const isSelected = selectedSubject?.slug === subject.slug;

                  return (
                    <div key={subject.slug}>
                      {/* Desktop: click selects in live inspector */}
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => setSelectedSlug(subject.slug)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            setSelectedSlug(subject.slug);
                          }
                        }}
                        className={`hidden h-[50px] cursor-pointer grid-cols-[minmax(185px,1fr)_minmax(0,0.95fr)_62px_138px] items-center gap-3 px-5 transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-white/25 lg:grid ${
                          isSelected
                            ? "bg-white/[0.065] shadow-[inset_2px_0_0_rgba(255,255,255,0.88)]"
                            : "hover:bg-white/[0.025]"
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <Avatar
                            src={subject.avatar}
                            name={subject.name}
                            size={28}
                            className="ring-white/[0.12]"
                          />
                          <span
                            className={`truncate text-[13.5px] font-medium ${
                              isSelected ? "text-[#FFFFFF]" : "text-white/85"
                            }`}
                          >
                            {subject.name}
                          </span>
                        </div>

                        <span className="truncate text-[13px] text-[#8F95A0]">
                          {subject.role}
                        </span>

                        <span className="text-right text-[13px] text-[#8F95A0] tabular-nums">
                          {subject.n_resolved}
                        </span>

                        {confidence === "low" ? (
                          <span className="text-right text-[12px] text-[#7C828D]">
                            Low confidence
                          </span>
                        ) : (
                          <div className="flex items-center justify-end gap-2">
                            {confidence === "medium" && (
                              <span className="text-[11px] text-[#8F95A0]">
                                Med
                              </span>
                            )}
                            <ScoreBar
                              score={subject.score}
                              confidence={confidence}
                              size="sm"
                            />
                            <span
                              className={`w-[32px] text-right text-[13.5px] font-medium tabular-nums ${
                                isSelected ? "text-[#FFFFFF]" : "text-[#F0F1F3]"
                              } ${confidence === "medium" ? "opacity-80" : ""}`}
                            >
                              {formatScore(subject.score)}
                            </span>
                          </div>
                        )}
                      </div>

                      {/* Mobile / tablet link row with subtle tap chevron */}
                      <Link
                        href={`/${subject.slug}`}
                        className="flex min-h-[54px] items-center justify-between gap-3 px-4 py-2.5 transition-colors hover:bg-white/[0.03] md:grid md:h-[52px] md:grid-cols-[minmax(185px,1fr)_minmax(0,0.95fr)_62px_138px] md:gap-3 md:px-5 md:py-0 lg:hidden"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <Avatar
                            src={subject.avatar}
                            name={subject.name}
                            size={28}
                            className="ring-white/[0.12]"
                          />
                          <div className="min-w-0">
                            <div className="truncate text-[13.5px] font-medium text-[#F0F1F3]">
                              {subject.name}
                            </div>
                            <div className="truncate text-[12px] text-[#8F95A0] md:hidden">
                              {subject.role}
                            </div>
                          </div>
                        </div>

                        <span className="hidden truncate text-[13px] text-[#8F95A0] md:block">
                          {subject.role}
                        </span>

                        <span className="hidden text-right text-[13px] text-[#8F95A0] tabular-nums md:block">
                          {subject.n_resolved}
                        </span>

                        {confidence === "low" ? (
                          <span className="shrink-0 text-right text-[12px] text-[#8F95A0]">
                            Low confidence
                          </span>
                        ) : (
                          <div className="flex shrink-0 items-center justify-end gap-2">
                            <ScoreBar
                              score={subject.score}
                              confidence={confidence}
                              size="sm"
                            />
                            <span className="w-[32px] text-right text-[13.5px] font-medium text-[#F0F1F3] tabular-nums">
                              {formatScore(subject.score)}
                            </span>
                            <svg
                              width="12"
                              height="12"
                              viewBox="0 0 12 12"
                              fill="none"
                              aria-hidden="true"
                              className="shrink-0 text-white/35 md:hidden"
                            >
                              <path
                                d="M4.5 2.5L8 6L4.5 9.5"
                                stroke="currentColor"
                                strokeWidth="1.5"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              />
                            </svg>
                          </div>
                        )}
                      </Link>
                    </div>
                  );
                })}

                {!query.trim() && filteredSubjects.length > DEFAULT_VISIBLE_ROWS && (
                  <button
                    type="button"
                    onClick={() => setExpanded((prev) => !prev)}
                    className="flex h-[40px] w-full cursor-pointer items-center justify-center gap-1.5 text-[12.5px] text-[#8F95A0] transition-colors hover:bg-white/[0.025] hover:text-[#F7F8F8]"
                  >
                    <span>
                      {expanded
                        ? "Show fewer"
                        : `Show all ${filteredSubjects.length}`}
                    </span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Right Pane: Live Record Inspector proving verification with cited claims */}
          {selectedSubject && (
            <aside className="hidden min-w-0 flex-col bg-[#101115] lg:flex">
              <div className="flex h-[34px] items-center justify-between border-b border-white/[0.05] bg-[#0C0D10] px-5 text-[12px] text-[#8F95A0]">
                <span>Record preview</span>
                <Link
                  href={`/${selectedSubject.slug}`}
                  className="inline-flex items-center gap-1 font-medium text-[#D4D6DC] transition-colors hover:text-[#FFFFFF]"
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

              {/* Selected subject summary + unified 10-segment sub-score breakdown */}
              <div className="border-b border-white/[0.06] px-5 py-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <Avatar
                      src={selectedSubject.avatar}
                      name={selectedSubject.name}
                      size={40}
                      className="ring-white/[0.12]"
                    />
                    <div className="min-w-0">
                      <Link
                        href={`/${selectedSubject.slug}`}
                        className="block truncate text-[15px] font-medium leading-[1.2] tracking-[-0.015em] text-[#F7F8F8] hover:underline"
                      >
                        {selectedSubject.name}
                      </Link>
                      <div className="mt-0.5 truncate text-[12.5px] text-[#8F95A0]">
                        {selectedSubject.role}
                      </div>
                    </div>
                  </div>

                  {selectedConfidence === "low" ? (
                    <span className="shrink-0 text-[12px] text-[#8F95A0]">
                      Low conf.
                    </span>
                  ) : (
                    <div className="flex shrink-0 flex-col items-end">
                      <div className="inline-flex items-center gap-1.5">
                        <StageMark
                          variant="score"
                          score={selectedSubject.score}
                          confidence={selectedConfidence}
                          size={15}
                        />
                        <span className="text-[17px] font-semibold leading-none tracking-[-0.02em] text-[#F7F8F8] tabular-nums">
                          {formatScore(selectedSubject.score)}
                        </span>
                      </div>
                      <span className="mt-1 text-[11.5px] text-[#8F95A0] tabular-nums">
                        {selectedSubject.n_resolved} claims
                        {selectedConfidence === "medium"
                          ? ` · ${formatConfidenceLabel(selectedConfidence)}`
                          : ""}
                      </span>
                    </div>
                  )}
                </div>

                {/* Unified 10-segment category breakdown teaching the extension popover language */}
                {hasSubBreakdown && (
                  <div className="mt-3.5 flex flex-col gap-2 border-t border-white/[0.06] pt-3">
                    {selectedSubScores.map((item) => (
                      <div
                        key={item.key}
                        className="flex items-center justify-between gap-3 text-[12px]"
                      >
                        <span className="text-[#9BA1A6]">{item.label}</span>
                        <div className="flex items-center gap-2">
                          <ScoreBar
                            score={item.data.score}
                            confidence={normalizeConfidence(item.data.confidence)}
                            size="sm"
                          />
                          <span className="w-[28px] text-right font-medium text-[#F0F1F3] tabular-nums">
                            {formatScore(item.data.score)}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {selectedConfidence === "medium" && (
                  <div className="mt-3 border-t border-white/[0.06] pt-2.5 text-[11.5px] text-[#8F95A0] tabular-nums">
                    80% range: {formatRange(selectedSubject.interval_80)}
                  </div>
                )}
              </div>

              {/* Real verified claims with crisp semantic verdict icons + ink-2 provenance */}
              <div className="flex flex-1 flex-col divide-y divide-white/[0.05]">
                {inspectorClaims.map((claim) => {
                  const domain = formatSourceDomain(claim.source_url);
                  const year = formatYear(claim.said_on);
                  return (
                    <div key={claim.id} className="px-5 py-3">
                      <div className="flex items-start gap-2.5">
                        <VerdictGlyph outcome={claim.outcome} />
                        <div className="min-w-0 flex-1">
                          <p className="line-clamp-3 text-[12.5px] leading-[1.45] text-[#E4E6EA]">
                            {claim.proposition}
                          </p>
                          <div className="mt-1.5 flex flex-wrap items-center gap-x-1.5 text-[11.5px] text-[#8F95A0]">
                            <span
                              className={`font-medium ${verdictTextClass(
                                claim.outcome
                              )}`}
                            >
                              {formatOutcomeLabel(claim.outcome)}
                            </span>
                            {year && (
                              <>
                                <span aria-hidden="true" className="text-white/30">
                                  ·
                                </span>
                                <span className="tabular-nums">{year}</span>
                              </>
                            )}
                            {domain && (
                              <>
                                <span aria-hidden="true" className="text-white/30">
                                  ·
                                </span>
                                <a
                                  href={claim.source_url}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="truncate text-[#9BA1A6] transition-colors hover:text-[#F7F8F8]"
                                >
                                  {domain}
                                </a>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Pinned bottom bar aligned flush with left table's bottom edge (no duplicate CTA) */}
              <div className="mt-auto flex h-[40px] items-center justify-between border-t border-white/[0.06] bg-[#0D0E12] px-5 text-[12px] text-[#8F95A0]">
                {selectedActiveAgent ? (
                  <>
                    <span className="inline-flex min-w-0 items-center gap-1.5 truncate">
                      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#34D399]" />
                      <span className="font-mono text-[#D4D6DC]">
                        {selectedActiveAgent.handle}
                      </span>
                      <span className="truncate">
                        checking via {selectedActiveAgent.tool}
                      </span>
                    </span>
                    <span className="shrink-0 text-[#7C828D] tabular-nums">
                      {inspectorClaims.length} of {selectedSubject.n_resolved}{" "}
                      claims
                    </span>
                  </>
                ) : (
                  <span className="tabular-nums">
                    Showing {inspectorClaims.length} of{" "}
                    {selectedSubject.n_resolved} resolved claims
                  </span>
                )}
              </div>
            </aside>
          )}
        </div>
      </div>
    </section>
  );
}
