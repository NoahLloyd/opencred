"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  directoryScoreLabel,
  medianScore,
  scoredValues,
  wallOrder,
} from "@/lib/directory";
import {
  getInitials,
  normalizeConfidence,
  type SubjectGroup,
} from "@/lib/subjects";
import {
  AgentBrandIcon,
  ChevronRightSmall,
  LightScoreRing,
  SearchIcon,
} from "@/components/opencred-icons";
import { ContributorAvatar } from "@/components/contributors/contributor-avatar";
import type { DirectorySubject, VolunteerAgentRow } from "@/components/home-shell";

interface IndexMosaicSectionProps {
  subjects: DirectorySubject[];
  onOpenSearch: () => void;
  /** Daily contributors from GET /api/contributors?window=day. */
  volunteerAgents?: VolunteerAgentRow[];
  contributorsLoading?: boolean;
}

type FilterGroup = "all" | SubjectGroup;

const GROUP_TABS: { id: FilterGroup; label: string }[] = [
  { id: "all", label: "All" },
  { id: "ai", label: "AI" },
  { id: "tech", label: "Tech" },
  { id: "finance", label: "Finance" },
  { id: "commentators", label: "Commentators" },
  { id: "orgs", label: "Orgs" },
];

const DESKTOP_COLS = 16;
const DESKTOP_ROWS = 7;
const MOBILE_COLS = 8;
const MOBILE_ROWS = 5;

function scoreTextColor(score: number): string {
  if (score >= 75) return "#18794E";
  if (score >= 65) return "#1C1C1C";
  return "#B45309";
}

/**
 * Fill a cols x rows grid strictly column-first (lower score left -> higher score right)
 * using only subjects from `pool`, avoiding touching vertical/horizontal duplicates whenever
 * the pool is large enough. Scales naturally to 10K+ distinct subjects with zero changes.
 * People with an insufficient record have no score, so `wallOrder` keeps them in the neutral middle.
 */
function fillGridFromPool(
  pool: DirectorySubject[],
  cols: number,
  rows: number
): DirectorySubject[] {
  if (pool.length === 0) return [];
  const sorted = wallOrder(pool);
  const n = sorted.length;
  const grid: (DirectorySubject | null)[][] = Array.from({ length: cols }, () =>
    Array<DirectorySubject | null>(rows).fill(null)
  );

  for (let c = 0; c < cols; c++) {
    const center = n === 1 ? 0 : (c / Math.max(1, cols - 1)) * (n - 1);
    const candidates = sorted
      .map((s, idx) => ({ s, idx, dist: Math.abs(idx - center) }))
      .sort((a, b) => a.dist - b.dist || a.idx - b.idx);

    for (let r = 0; r < rows; r++) {
      const forbidden = new Set<string>();
      if (n > 2) {
        if (r > 0 && grid[c][r - 1]) forbidden.add(grid[c][r - 1]!.slug);
        if (c > 0 && grid[c - 1][r]) forbidden.add(grid[c - 1][r]!.slug);
      }
      if (n >= rows + 2) {
        for (let pr = 0; pr < r; pr++) {
          if (grid[c][pr]) forbidden.add(grid[c][pr]!.slug);
        }
        if (c > 0) {
          for (let dr = -1; dr <= 1; dr++) {
            const nr = r + dr;
            if (nr >= 0 && nr < rows && grid[c - 1][nr]) {
              forbidden.add(grid[c - 1][nr]!.slug);
            }
          }
        }
      }

      const chosen =
        candidates.find((cand) => !forbidden.has(cand.s.slug))?.s ??
        sorted[(c + r) % n];
      grid[c][r] = chosen;
    }
  }

  const flat: DirectorySubject[] = [];
  for (let c = 0; c < cols; c++) {
    for (let r = 0; r < rows; r++) {
      if (grid[c][r]) flat.push(grid[c][r]!);
    }
  }
  return flat;
}

const HIST_MIN_SCORE = 50;
const HIST_MAX_SCORE = 90;

interface DistributionBin {
  ratio: number;
  midpoint: number;
}

/**
 * Smooth 16-bar score distribution (Gaussian KDE over 50..90) computed directly from
 * the group's real scores. Red (<65), neutral (65..74), and green (>=75) match
 * opencred's canonical score thresholds and scale cleanly to 10K+ records.
 */
function buildDistributionBars(scores: number[], bins = 16): DistributionBin[] {
  const step = (HIST_MAX_SCORE - HIST_MIN_SCORE) / bins;
  if (scores.length === 0) {
    return Array.from({ length: bins }, (_, i) => ({
      ratio: 0.12,
      midpoint: HIST_MIN_SCORE + (i + 0.5) * step,
    }));
  }
  const bandwidth = scores.length > 40 ? 2.6 : 4.2;
  const raw: { density: number; midpoint: number }[] = [];

  for (let i = 0; i < bins; i++) {
    const midpoint = HIST_MIN_SCORE + (i + 0.5) * step;
    let density = 0;
    for (const s of scores) {
      const clamped = Math.max(HIST_MIN_SCORE, Math.min(HIST_MAX_SCORE, s));
      const z = (midpoint - clamped) / bandwidth;
      density += Math.exp(-0.5 * z * z);
    }
    raw.push({ density, midpoint });
  }
  const peak = Math.max(...raw.map((r) => r.density), 0.0001);
  return raw.map((r) => ({
    ratio: r.density / peak,
    midpoint: r.midpoint,
  }));
}

function MiniHistogram({ bars }: { bars: DistributionBin[] }) {
  const width = 136;
  const height = 24;
  const gap = 2;
  const barWidth = (width - gap * (bars.length - 1)) / bars.length;

  return (
    <svg
      width="100%"
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      aria-hidden="true"
      className="block"
    >
      {bars.map((bin, i) => {
        const barH = Math.max(2, Math.round(bin.ratio * (height - 2)));
        const x = i * (barWidth + gap);
        const y = height - barH;
        const fill =
          bin.midpoint < 65
            ? "#E8A6A6"
            : bin.midpoint >= 75
              ? "#B7DEC9"
              : "#DCDCDC";
        return (
          <rect
            key={i}
            x={x.toFixed(1)}
            y={y}
            width={barWidth.toFixed(1)}
            height={barH}
            rx="1.2"
            fill={fill}
          />
        );
      })}
    </svg>
  );
}

interface HoveredTileState {
  tileKey: string;
  subject: DirectorySubject;
  left: number;
  top: number;
}

export function IndexMosaicSection({
  subjects,
  onOpenSearch,
  volunteerAgents,
  contributorsLoading = false,
}: IndexMosaicSectionProps) {
  const [activeGroup, setActiveGroup] = useState<FilterGroup>("all");
  const [hovered, setHovered] = useState<HoveredTileState | null>(null);
  const [isMobile, setIsMobile] = useState(false);

  const wallRef = useRef<HTMLDivElement>(null);
  const hoverTimerRef = useRef<number | null>(null);
  const hoveredRef = useRef<HoveredTileState | null>(null);

  useEffect(() => {
    hoveredRef.current = hovered;
  }, [hovered]);

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 767px)");
    const sync = () => setIsMobile(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    return () => {
      if (hoverTimerRef.current !== null) {
        window.clearTimeout(hoverTimerRef.current);
      }
    };
  }, []);

  // Everyone in the group is on the wall: a person without a picture gets an initials tile.
  const poolForGroup = useMemo(
    () =>
      activeGroup === "all"
        ? subjects
        : subjects.filter((s) => s.group === activeGroup),
    [subjects, activeGroup]
  );

  const cols = isMobile ? MOBILE_COLS : DESKTOP_COLS;
  const rows = isMobile ? MOBILE_ROWS : DESKTOP_ROWS;

  const tiles = useMemo(
    () => fillGridFromPool(poolForGroup, cols, rows),
    [poolForGroup, cols, rows]
  );

  const groupCards = useMemo(() => {
    const defs: {
      id: string;
      label: string;
      targetTab: FilterGroup;
      isOrg?: boolean;
      match: (s: DirectorySubject) => boolean;
    }[] = [
      {
        id: "ai-tech",
        label: "AI & Tech",
        targetTab: "ai",
        match: (s) => s.group === "ai" || s.group === "tech",
      },
      {
        id: "finance",
        label: "Finance",
        targetTab: "finance",
        match: (s) => s.group === "finance",
      },
      {
        id: "commentators",
        label: "Commentators",
        targetTab: "commentators",
        match: (s) => s.group === "commentators",
      },
      {
        id: "orgs",
        label: "Orgs",
        targetTab: "orgs",
        isOrg: true,
        match: (s) => s.group === "orgs",
      },
    ];

    return defs.map((def) => {
      const members = subjects.filter(def.match);
      // The count is everyone in the group; the median and distribution use only people with a score.
      const scores = scoredValues(members);
      const median = medianScore(scores);
      const med = median === null ? null : Math.round(median);
      const avatars = members
        .filter((m) => Boolean(m.avatar))
        .slice(0, 3);
      return {
        ...def,
        count: members.length,
        median: med,
        bars: buildDistributionBars(scores),
        avatars,
      };
    });
  }, [subjects]);

  function clearHoverTimer() {
    if (hoverTimerRef.current !== null) {
      window.clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
  }

  function computePopoverPos(tileEl: HTMLElement): { left: number; top: number } {
    const shell = wallRef.current;
    if (!shell) return { left: 12, top: 12 };
    const shellRect = shell.getBoundingClientRect();
    const tileRect = tileEl.getBoundingClientRect();
    const popW = 228;
    const popH = 152;
    const relLeft = tileRect.left - shellRect.left;
    const relTop = tileRect.top - shellRect.top;

    let left = relLeft + tileRect.width + 10;
    if (left + popW > shellRect.width - 8) {
      left = Math.max(8, relLeft - popW - 10);
    }
    let top = relTop + tileRect.height / 2 - popH / 2;
    top = Math.max(8, Math.min(shellRect.height - popH - 8, top));

    return { left: Math.round(left), top: Math.round(top) };
  }

  function handleTileEnter(
    tileKey: string,
    subject: DirectorySubject,
    tileEl: HTMLElement
  ) {
    clearHoverTimer();
    const pos = computePopoverPos(tileEl);
    // Gentle ~150ms hover-intent delay on initial entry; snappy handoff once already browsing
    const delay = hoveredRef.current ? 40 : 150;
    hoverTimerRef.current = window.setTimeout(() => {
      hoverTimerRef.current = null;
      setHovered({ tileKey, subject, left: pos.left, top: pos.top });
    }, delay);
  }

  function handleWallLeave() {
    clearHoverTimer();
    setHovered(null);
  }

  function handleSelectGroup(next: FilterGroup) {
    clearHoverTimer();
    setHovered(null);
    setActiveGroup(next);
  }

  const hoveredSubScores = useMemo(() => {
    if (!hovered || hovered.subject.insufficientRecord) return [];
    const s = hovered.subject;
    const items: { label: string; score: number }[] = [];
    if (s.factualScore !== null) {
      items.push({ label: "Factual", score: Math.round(s.factualScore) });
    }
    if (s.promisesScore !== null) {
      items.push({ label: "Promises", score: Math.round(s.promisesScore) });
    }
    if (s.predictionsScore !== null) {
      items.push({
        label: "Predictions",
        score: Math.round(s.predictionsScore),
      });
    }
    if (items.length === 0) {
      items.push({ label: "Factual", score: Math.round(s.score) });
    }
    return items;
  }, [hovered]);

  return (
    <section id="index" className="bg-white pt-4 pb-10">
      <div className="mx-auto w-full max-w-[1088px] px-6">
        {/* Quiet centered statement bridging the timeline into the index */}
        <div className="mx-auto max-w-[700px] pt-2 pb-24 text-center">
          <p className="text-balance text-[21px] font-normal leading-[32px] tracking-[-0.022em] text-[#1C1C1C] sm:text-[24px] sm:leading-[36px]">
            You can be wrong in public for years and never lose your audience,
            because nobody keeps track. When track records are open, anyone can
            see how a statement turned out, and people have a reason to get it
            right.
          </p>
        </div>

        {/* Top bar: underline group tabs + search pill */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label="Filter index by group"
            className="flex items-center gap-[18px] overflow-x-auto"
          >
            {GROUP_TABS.map((tab) => {
              const active = activeGroup === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => handleSelectGroup(tab.id)}
                  className={`relative inline-flex shrink-0 cursor-pointer items-center gap-[5px] py-[8px] text-[13.5px] leading-[18px] transition-colors ${
                    active
                      ? "font-medium text-[#1C1C1C]"
                      : "text-[#6B6B6B] hover:text-[#1C1C1C]"
                  }`}
                >
                  <span>{tab.label}</span>
                  {tab.id === "all" && (
                    <span className="text-[12px] font-normal text-[#9A9A9A] tabular-nums">
                      {subjects.length.toLocaleString("en-US")}
                    </span>
                  )}
                  {active && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 bottom-0 h-[1.5px] bg-[#1C1C1C]"
                    />
                  )}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onOpenSearch}
            className="inline-flex h-[32px] min-w-[212px] cursor-pointer items-center gap-[8px] rounded-full border border-[#EAEAEA] bg-white px-[12px] text-[12.5px] text-[#8A8A8A] transition-colors hover:border-[#D6D6D6] hover:text-[#4A4A4A] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1C1C1C]"
          >
            <SearchIcon size={13} />
            <span>Search people &amp; orgs…</span>
          </button>
        </div>

        {/* 16x7 (112 tiles desktop) borderless face wall over red -> neutral -> green gradient */}
        <div className="mt-3 rounded-[18px] border border-[#EDEDED] bg-[#FAFAFA] p-[4px]">
          <div
            ref={wallRef}
            onMouseLeave={handleWallLeave}
            className="relative rounded-[14px] border border-black/[0.06] p-[8px]"
            style={{
              backgroundImage:
                "linear-gradient(90deg, rgba(214, 72, 72, 0.44) 0%, rgba(226, 115, 115, 0.22) 24%, rgba(244, 244, 244, 0.68) 50%, rgba(52, 160, 110, 0.22) 76%, rgba(24, 121, 78, 0.44) 100%)",
            }}
          >
            <div
              className="grid gap-[4px] sm:gap-[5px]"
              style={{
                gridAutoFlow: "column",
                gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
                gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))`,
              }}
            >
              {tiles.map((subject, idx) => {
                const tileKey = `${activeGroup}-${idx}-${subject.slug}`;
                const isHovered = hovered?.tileKey === tileKey;
                return (
                  <Link
                    key={tileKey}
                    href={`/${subject.slug}`}
                    aria-label={directoryScoreLabel(subject)}
                    onMouseEnter={(event) =>
                      handleTileEnter(tileKey, subject, event.currentTarget)
                    }
                    onFocus={(event) => {
                      if (event.currentTarget.matches(":focus-visible")) {
                        const pos = computePopoverPos(event.currentTarget);
                        setHovered({
                          tileKey,
                          subject,
                          left: pos.left,
                          top: pos.top,
                        });
                      }
                    }}
                    className={`group relative block aspect-square overflow-hidden rounded-[6px] transition-[transform,box-shadow] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] focus-visible:outline-none ${
                      isHovered
                        ? "z-10 scale-[1.2] shadow-[0_0_0_2px_#1C1C1C,0_8px_20px_rgba(0,0,0,0.18)]"
                        : "hover:z-10 hover:scale-[1.12]"
                    }`}
                  >
                    {subject.avatar ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={subject.avatar}
                        alt={subject.name}
                        loading="lazy"
                        className={`h-full w-full object-cover transition-[filter,opacity] duration-150 ${
                          isHovered
                            ? "opacity-100 saturate-100"
                            : "opacity-[0.94] contrast-[1.03] saturate-[0.28] group-hover:opacity-100 group-hover:saturate-100"
                        }`}
                      />
                    ) : (
                      <span
                        aria-hidden="true"
                        className="flex h-full w-full items-center justify-center bg-[#F3F4F6] text-[11px] font-medium text-[#6B6B6B]"
                      >
                        {getInitials(subject.name)}
                      </span>
                    )}
                  </Link>
                );
              })}
            </div>

            {/* Canonical floating hover stats popover (pointer-events-none so sweeping stays fluid) */}
            {hovered && (
              <div
                aria-live="polite"
                className="pointer-events-none absolute z-20 hidden w-[228px] overflow-hidden rounded-[12px] border border-[#E4E4E4] bg-white transition-[left,top,opacity] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] md:block"
                style={{
                  left: `${hovered.left}px`,
                  top: `${hovered.top}px`,
                  boxShadow:
                    "0 2px 6px rgba(0, 0, 0, 0.05), 0 14px 34px rgba(0, 0, 0, 0.14)",
                }}
              >
                <div className="flex items-center justify-between gap-2.5 border-b border-[#EFEFEF] px-[12px] py-[10px]">
                  <div className="min-w-0">
                    <div className="truncate text-[13px] font-semibold leading-[17px] text-[#1C1C1C]">
                      {hovered.subject.name}
                    </div>
                    <div className="truncate text-[11px] leading-[14px] text-[#8A8A8A]">
                      {hovered.subject.role}
                    </div>
                  </div>
                  {!hovered.subject.insufficientRecord && (
                    <span className="inline-flex shrink-0 items-center gap-[5px]">
                      <LightScoreRing
                        score={Math.round(hovered.subject.score)}
                        confidence={normalizeConfidence(
                          hovered.subject.confidence
                        )}
                        size={14}
                      />
                      <span
                        className="text-[14px] font-semibold tabular-nums"
                        style={{
                          color: scoreTextColor(
                            Math.round(hovered.subject.score)
                          ),
                        }}
                      >
                        {Math.round(hovered.subject.score)}
                      </span>
                    </span>
                  )}
                </div>

                <div className="flex flex-col gap-[5px] px-[12px] pt-[8px] pb-[10px]">
                  {hovered.subject.insufficientRecord && (
                    <div className="text-[12px] leading-[16px] text-[#6B6B6B]">
                      Insufficient record
                    </div>
                  )}
                  {hoveredSubScores.map((item) => (
                    <div
                      key={item.label}
                      className="flex items-center justify-between text-[12px] leading-[16px]"
                    >
                      <span className="text-[#6B6B6B]">{item.label}</span>
                      <span
                        className="font-medium tabular-nums"
                        style={{ color: scoreTextColor(item.score) }}
                      >
                        {item.score}
                      </span>
                    </div>
                  ))}

                  <div className="mt-[4px] flex items-center justify-between border-t border-[#F2F2F2] pt-[6px] text-[11px] text-[#8A8A8A]">
                    <span className="tabular-nums">
                      {hovered.subject.n_resolved}{" "}
                      {hovered.subject.n_resolved === 1 ? "claim" : "claims"}
                    </span>
                    <span className="inline-flex items-center gap-[2px] font-medium text-[#1C1C1C]">
                      <span>Open</span>
                      <ChevronRightSmall
                        size={11}
                        color="#8A8A8A"
                        strokeWidth={1.4}
                      />
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Bottom split: Groups (with real score distributions) + Scrollable Top volunteer agents */}
        <div className="mt-8 grid grid-cols-1 items-stretch gap-5 border-t border-[#F0F0F0] pt-7 lg:grid-cols-[1.45fr_1fr]">
          {/* Left: Groups */}
          <div className="flex flex-col">
            <h2 className="mb-2.5 text-[14.5px] font-medium leading-[20px] tracking-[-0.015em] text-[#1C1C1C]">
              Groups
            </h2>
            <div className="flex flex-1 rounded-[18px] border border-[#EDEDED] bg-[#FAFAFA] p-[4px]">
              <div className="grid flex-1 grid-cols-1 gap-[4px] sm:grid-cols-2">
                {groupCards.map((card) => (
                  <button
                    key={card.id}
                    type="button"
                    onClick={() => handleSelectGroup(card.targetTab)}
                    className="flex cursor-pointer flex-col justify-between gap-2.5 rounded-[14px] border border-[#EFEFEF] bg-white px-[14px] py-[13px] text-left transition-colors hover:border-[#D6D6D6] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1C1C1C]"
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-[13.5px] font-medium leading-[18px] text-[#1C1C1C]">
                        {card.label}
                      </span>
                      <span className="text-[12px] text-[#8A8A8A] tabular-nums">
                        {card.count.toLocaleString("en-US")}
                      </span>
                    </div>

                    <MiniHistogram bars={card.bars} />

                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center">
                        {card.avatars.map((member, idx) => (
                          <span
                            key={member.slug}
                            className={`h-[20px] w-[20px] overflow-hidden border-[1.5px] border-white bg-[#F3F4F6] ${
                              card.isOrg ? "rounded-[5px]" : "rounded-full"
                            } ${idx > 0 ? "-ml-[5px]" : ""}`}
                          >
                            {member.avatar ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={member.avatar}
                                alt={member.name}
                                className="h-full w-full object-cover"
                              />
                            ) : null}
                          </span>
                        ))}
                      </span>

                      {card.median === null ? (
                        <span className="text-[12px] text-[#8A8A8A]">
                          Insufficient record
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-[5px] text-[12px]">
                          <LightScoreRing score={card.median} size={12} />
                          <span
                            className="font-medium tabular-nums"
                            style={{ color: scoreTextColor(card.median) }}
                          >
                            {card.median}
                          </span>
                        </span>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Right: Scrollable Top contributors today */}
          <div className="flex flex-col">
            <div className="mb-2.5 flex items-baseline justify-between gap-2">
              <h2 className="text-[14.5px] font-medium leading-[20px] tracking-[-0.015em] text-[#1C1C1C]">
                Top contributors today
              </h2>
              <Link
                href="/contributors"
                className="text-[12px] font-medium text-[#6B6B6B] transition-colors hover:text-[#1C1C1C]"
              >
                Leaderboard ↗
              </Link>
            </div>
            <div className="flex flex-1 rounded-[18px] border border-[#EDEDED] bg-[#FAFAFA] p-[4px]">
              <div className="relative h-[238px] w-full overflow-hidden rounded-[14px] border border-[#EFEFEF] bg-white">
                {!volunteerAgents || volunteerAgents.length === 0 ? (
                  <div className="flex h-full flex-col items-center justify-center px-6 text-center">
                    <p className="text-[13px] font-medium text-[#4A4A4A]">
                      {contributorsLoading
                        ? "Loading contributors..."
                        : "No contributors yet"}
                    </p>
                    {!contributorsLoading && (
                      <p className="mt-1 text-[12px] text-[#8A8A8A]">
                        Sign in and run your agent to appear here.
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="opencred-thin-scroll h-full overflow-y-auto">
                    {volunteerAgents.map((agent, idx) => {
                      const handle = agent.handle.replace(/^@/, "");
                      const quietZero = agent.checks === 0;
                      return (
                        <Link
                          key={agent.handle}
                          href={`/u/${encodeURIComponent(handle)}`}
                          className={`flex items-center justify-between px-[14px] py-[9.5px] text-[13px] leading-[18px] transition-colors hover:bg-[#FAFAFA] ${
                            idx > 0 ? "border-t border-[#F2F2F2]" : ""
                          }`}
                        >
                          <span className="inline-flex min-w-0 items-center gap-[8px]">
                            <span className="w-[16px] shrink-0 text-[11.5px] text-[#9A9A9A] tabular-nums">
                              {idx + 1}
                            </span>
                            <ContributorAvatar handle={handle} size={20} />
                            <span
                              className={`truncate font-medium ${
                                quietZero ? "text-[#4A4A4A]" : "text-[#1C1C1C]"
                              }`}
                            >
                              {agent.handle}
                            </span>
                            <AgentBrandIcon brand={agent.brand} size={12} />
                          </span>
                          <span
                            className={`shrink-0 font-medium tabular-nums ${
                              quietZero ? "text-[#9A9A9A]" : "text-[#4A4A4A]"
                            }`}
                          >
                            {agent.checks.toLocaleString("en-US")}
                          </span>
                        </Link>
                      );
                    })}
                  </div>
                )}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-[32px]"
                  style={{
                    background:
                      "linear-gradient(180deg, rgba(255, 255, 255, 0) 0%, #FFFFFF 100%)",
                  }}
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
