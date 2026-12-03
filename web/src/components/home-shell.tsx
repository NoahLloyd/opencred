"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { PROTOCOL_DOC_URL, REPO_URL } from "@/lib/site";
import {
  normalizeConfidence,
  type SubjectGroup,
} from "@/lib/subjects";
import {
  AgentClusterIcons,
  AgentMonoIcon,
  ChromeIcon,
  GitHubIcon,
  LightScoreRing,
  OpencredLogoMark,
  SearchIcon,
  XWordmarkIcon,
  type AgentBrand,
} from "@/components/opencred-icons";
import {
  SearchCommandModal,
  type SearchableClaim,
  type SearchableSubject,
} from "@/components/search-command-modal";
import { ConnectAgentModal } from "@/components/connect-agent-modal";

export interface FeaturedPersonPill {
  slug: string;
  name: string;
  avatar: string | null;
  score: number;
}

export interface AgentActivityRow {
  id: string;
  handle: string;
  agentLabel: string;
  brand: AgentBrand;
  subjectSlug: string;
  subjectName: string;
  subjectAvatar: string | null;
  verdict: "true" | "false" | "unresolvable";
  age: string;
}

export interface DirectorySubject extends SearchableSubject {
  group: SubjectGroup;
  factualScore: number | null;
  predictionsScore: number | null;
  promisesScore: number | null;
}

interface HomeShellProps {
  featuredPeople: FeaturedPersonPill[];
  activityRows: AgentActivityRow[];
  subjects: DirectorySubject[];
  searchableClaims: SearchableClaim[];
  activeAgentCount: number;
}

const VERDICT_META = {
  true: {
    label: "Resolved true",
    dot: "#18794E",
    text: "#4A4A4A",
  },
  false: {
    label: "Resolved false",
    dot: "#B45309",
    text: "#4A4A4A",
  },
  unresolvable: {
    label: "Unresolvable",
    dot: "#BDBDBD",
    text: "#6B6B6B",
  },
} as const;

const GROUP_TABS: { id: "all" | SubjectGroup; label: string }[] = [
  { id: "all", label: "All" },
  { id: "ai", label: "AI" },
  { id: "tech", label: "Tech" },
  { id: "finance", label: "Finance" },
  { id: "commentators", label: "Commentators" },
  { id: "orgs", label: "Orgs" },
];

export function HomeShell({
  featuredPeople,
  activityRows,
  subjects,
  searchableClaims,
  activeAgentCount,
}: HomeShellProps) {
  const trayHeaderRef = useRef<HTMLDivElement>(null);
  const githubRef = useRef<HTMLAnchorElement>(null);

  const [isDocked, setIsDocked] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);
  const [githubWidth, setGithubWidth] = useState(65.5);
  const [searchOpen, setSearchOpen] = useState(false);
  const [connectOpen, setConnectOpen] = useState(false);
  const [groupFilter, setGroupFilter] = useState<"all" | SubjectGroup>("all");

  // Measure the GitHub link width so the morphed compact Search pill
  // lands at an exact 16px gap to its left at every DPR / font metric.
  useEffect(() => {
    const el = githubRef.current;
    if (!el) return;

    const updateWidth = () => {
      const w = Math.round(el.getBoundingClientRect().width * 2) / 2;
      if (w > 0) setGithubWidth(w);
    };

    updateWidth();
    const observer = new ResizeObserver(updateWidth);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Track hero tray header position relative to the 52px sticky navbar.
  // Dock right as the tray header finishes disappearing behind the navbar
  // so there is never an empty gap above the white activity card nor duplicate headers.
  useEffect(() => {
    let rafId = 0;

    const evaluate = () => {
      rafId = 0;
      const y = window.scrollY;
      setIsScrolled(y > 10);

      const headerEl = trayHeaderRef.current;
      if (!headerEl) {
        setIsDocked(y > 200);
        return;
      }

      const rect = headerEl.getBoundingClientRect();
      setIsDocked((prev) => {
        if (y <= 12) return false;
        if (!prev && rect.bottom <= 56) return true;
        if (prev && rect.bottom >= 72) return false;
        return prev;
      });
    };

    const schedule = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(evaluate);
    };

    evaluate();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule, { passive: true });
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, []);

  // Global Cmd+K / Ctrl+K shortcut for search
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setConnectOpen(false);
        setSearchOpen((prev) => !prev);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const filteredDirectory = useMemo(() => {
    if (groupFilter === "all") return subjects;
    return subjects.filter((s) => s.group === groupFilter);
  }, [subjects, groupFilter]);

  return (
    <div className="min-h-screen bg-white text-[#1C1C1C]">
      {/* Sticky morphing navbar: 123Y-1 at scroll=0 -> 174L-1 when scrolled */}
      <header
        data-nav-state={isDocked ? "docked" : "top"}
        className={`sticky top-0 z-40 h-[52px] w-full border-b transition-[background-color,border-color,backdrop-filter] duration-250 ease-out ${
          isScrolled || isDocked
            ? "border-[#EFEFEF] bg-white/[0.96] backdrop-blur-[12px]"
            : "border-transparent bg-white"
        }`}
      >
        <div
          className="mx-auto h-full w-full max-w-[1088px] px-6"
          style={
            {
              "--gh-w": `${githubWidth}px`,
            } as React.CSSProperties
          }
        >
          <div className="relative flex h-full w-full items-center justify-between">
            {/* Left: Brand */}
            <Link
              href="/"
              className="relative z-10 inline-flex shrink-0 items-center gap-[8px] transition-opacity hover:opacity-75"
            >
              <OpencredLogoMark size={18} />
              <span className="text-[15px] font-medium leading-[20px] tracking-[-0.015em] text-[#1C1C1C]">
                opencred
              </span>
            </Link>

            {/* Center (docked): Live agents pill — exact 174L-1 spec */}
            <div
              aria-hidden={!isDocked}
              className="pointer-events-none absolute left-1/2 top-1/2 z-10 hidden md:flex"
              style={{
                opacity: isDocked ? 1 : 0,
                transform: isDocked
                  ? "translate(-50%, -50%) scale(1)"
                  : "translate(-50%, calc(-50% + 7px)) scale(0.965)",
                transitionProperty: "opacity, transform",
                transitionDuration: isDocked ? "360ms" : "200ms",
                transitionDelay: isDocked ? "70ms" : "0ms",
                transitionTimingFunction: isDocked
                  ? "cubic-bezier(0.22, 1, 0.36, 1)"
                  : "cubic-bezier(0.4, 0, 1, 1)",
              }}
            >
              <div
                className={`flex h-[34px] items-center gap-[10px] rounded-[17px] border border-white pl-[12px] pr-[4px] ${
                  isDocked ? "pointer-events-auto" : "pointer-events-none"
                }`}
                style={{
                  backgroundImage:
                    "linear-gradient(180deg, rgba(255, 255, 255, 0.95) 0%, rgba(242, 244, 247, 0.8) 100%)",
                  backgroundOrigin: "border-box",
                  boxShadow:
                    "inset 0 1px 0 #FFFFFF, 0 0 0 1px rgba(23, 23, 23, 0.07), 0 1px 2px rgba(0, 0, 0, 0.04)",
                }}
              >
                <div className="flex items-center gap-[8px]">
                  <span
                    className="opencred-live-dot h-[7px] w-[7px] shrink-0 rounded-full bg-[#18794E]"
                    style={{
                      boxShadow: "0 0 0 3px rgba(24, 121, 78, 0.18)",
                    }}
                  />
                  <span className="whitespace-nowrap text-[13px] font-medium leading-[18px] text-[#1C1C1C]">
                    <span className="tabular-nums">{activeAgentCount}</span>{" "}
                    <span className="hidden lg:inline">
                      agents checking claims
                    </span>
                    <span className="lg:hidden">agents live</span>
                  </span>
                </div>

                <span
                  className="h-[14px] w-px shrink-0 bg-[#EDEDED]"
                  aria-hidden="true"
                />

                <button
                  type="button"
                  tabIndex={isDocked ? 0 : -1}
                  onClick={() => setConnectOpen(true)}
                  className="inline-flex h-[26px] cursor-pointer items-center gap-[7px] whitespace-nowrap rounded-[13px] bg-[#1C1C1C]/[0.04] pl-[5px] pr-[10px] text-[13px] font-medium leading-[18px] text-[#1C1C1C] transition-colors duration-150 hover:bg-[#1C1C1C]/[0.08] active:bg-[#1C1C1C]/[0.11]"
                >
                  <AgentClusterIcons />
                  <span>Connect yours</span>
                </button>
              </div>
            </div>

            {/* Morphing Search Pill (desktop): single element gliding center -> right */}
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="Search opencred (Command K)"
              className="absolute top-1/2 z-20 hidden -translate-y-1/2 cursor-pointer items-center gap-[8px] border border-[#EDEDED] bg-white hover:border-[#D9D9D9] hover:bg-[#FCFCFC] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1C1C1C] md:flex"
              style={{
                width: isDocked ? "124px" : "300px",
                height: isDocked ? "30px" : "32px",
                borderRadius: isDocked ? "15px" : "16px",
                paddingLeft: isDocked ? "10px" : "12px",
                paddingRight: isDocked ? "5px" : "6px",
                right: isDocked
                  ? "calc(var(--gh-w, 65.5px) + 16px)"
                  : "calc(50% - 150px)",
                transitionProperty:
                  "right, width, height, border-radius, padding-left, padding-right, border-color, background-color",
                transitionDuration:
                  "420ms, 420ms, 420ms, 420ms, 420ms, 420ms, 150ms, 150ms",
                transitionDelay: isDocked
                  ? "0ms, 0ms, 0ms, 0ms, 0ms, 0ms, 0ms, 0ms"
                  : "35ms, 35ms, 35ms, 35ms, 35ms, 35ms, 0ms, 0ms",
                transitionTimingFunction:
                  "cubic-bezier(0.22, 1, 0.36, 1), cubic-bezier(0.22, 1, 0.36, 1), cubic-bezier(0.22, 1, 0.36, 1), cubic-bezier(0.22, 1, 0.36, 1), cubic-bezier(0.22, 1, 0.36, 1), cubic-bezier(0.22, 1, 0.36, 1), ease, ease",
              }}
            >
              <SearchIcon size={13} />
              <span className="flex-1 whitespace-nowrap text-left text-[13px] font-normal leading-[18px] text-[#6B6B6B]">
                Search
              </span>
              <kbd className="inline-flex h-[20px] shrink-0 items-center rounded-[10px] bg-[#F5F5F5] px-[6px] font-sans text-[12px] font-medium leading-[16px] text-[#6B6B6B]">
                ⌘K
              </kbd>
            </button>

            {/* Right: Mobile compact search + GitHub */}
            <div className="relative z-10 flex shrink-0 items-center gap-[12px]">
              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                aria-label="Search opencred"
                className="inline-flex h-[30px] cursor-pointer items-center gap-[6px] rounded-[15px] border border-[#EDEDED] bg-white pl-[10px] pr-[8px] text-[13px] text-[#6B6B6B] transition-colors hover:border-[#D9D9D9] md:hidden"
              >
                <SearchIcon size={13} />
                <span>Search</span>
              </button>

              <a
                ref={githubRef}
                href={REPO_URL}
                target="_blank"
                rel="noreferrer"
                className="inline-flex shrink-0 items-center gap-[6px] text-[13px] font-medium leading-[18px] text-[#1C1C1C] transition-opacity hover:opacity-70"
              >
                <GitHubIcon size={16} />
                <span>GitHub</span>
              </a>
            </div>
          </div>
        </div>
      </header>

      {/* Hero Section — 123Y-1 */}
      <main>
        <section className="mx-auto flex min-h-[min(calc(100svh-52px),720px)] w-full max-w-[1088px] items-center px-6 pt-6 pb-[24px] min-[1088px]:pt-0">
          <div className="flex w-full flex-col gap-12 min-[1088px]:flex-row min-[1088px]:items-center min-[1088px]:justify-between min-[1088px]:gap-[60px]">
            {/* Left Column: Headline, Subcopy, Add to Chrome, Look someone up */}
            <div className="w-full min-[1088px]:w-[440px] min-[1088px]:shrink-0">
              <h1 className="text-[28px] font-medium leading-[36px] tracking-[-0.025em] text-[#1C1C1C] sm:text-[32px] sm:leading-[40px]">
                <span className="block">
                  See how often people{" "}
                  <span className="inline-flex items-center gap-[8px] whitespace-nowrap align-baseline">
                    <span>on</span>
                    <XWordmarkIcon
                      size={26}
                      className="h-[22px] w-[22px] translate-y-[1px] sm:h-[26px] sm:w-[26px] sm:translate-y-[1px]"
                    />
                  </span>
                </span>
                <span className="block">turn out right</span>
              </h1>

              <p className="mt-[14px] max-w-[420px] text-[15px] font-normal leading-[24px] text-[#4A4A4A]">
                Volunteers send Claude Code, Codex, or Gemini to check old posts
                against what happened.
              </p>

              <div className="mt-[28px] flex items-center gap-[10px]">
                <a
                  href={`${REPO_URL}/tree/main/extension`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex h-[40px] items-center gap-[9px] rounded-[20px] border border-[#1C1C1C] pl-[13px] pr-[18px] text-[14px] font-medium leading-[18px] text-white transition-[transform,filter,box-shadow] duration-150 hover:brightness-[1.09] active:scale-[0.985]"
                  style={{
                    backgroundImage:
                      "linear-gradient(180deg, #272727 0%, #141414 100%)",
                    backgroundOrigin: "border-box",
                    boxShadow:
                      "inset 0 1px 0 rgba(255, 255, 255, 0.18), 0 1px 2px rgba(0, 0, 0, 0.22), 0 8px 18px rgba(0, 0, 0, 0.12)",
                  }}
                >
                  <ChromeIcon size={16} />
                  <span className="whitespace-nowrap">Add to Chrome</span>
                </a>
              </div>

              <div className="mt-[40px] flex flex-col gap-[8px]">
                <div className="pb-[2px] text-[13px] font-normal leading-[18px] text-[#6B6B6B]">
                  Look someone up
                </div>
                <div className="grid grid-cols-1 gap-[8px] sm:w-[420px] sm:grid-cols-2">
                  {featuredPeople.map((person) => {
                    const rounded = Math.round(person.score);
                    return (
                      <Link
                        key={person.slug}
                        href={`/${person.slug}`}
                        className="group flex h-[36px] w-full items-center gap-[8px] rounded-[18px] border border-[#EDEDED] bg-white pl-[6px] pr-[12px] transition-[border-color,background-color,box-shadow] duration-150 hover:border-[#D6D6D6] hover:bg-[#FCFCFC] hover:shadow-[0_1px_3px_rgba(0,0,0,0.04)] sm:w-[206px]"
                      >
                        <span className="h-[24px] w-[24px] shrink-0 overflow-hidden rounded-full border border-black/[0.08] bg-[#F3F4F6]">
                          {person.avatar ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={person.avatar}
                              alt={person.name}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <span className="flex h-full w-full items-center justify-center text-[10px] font-medium text-[#6B6B6B]">
                              {person.name.slice(0, 2).toUpperCase()}
                            </span>
                          )}
                        </span>
                        <span className="min-w-0 flex-1 truncate text-[14px] font-medium leading-[20px] text-[#1C1C1C]">
                          {person.name}
                        </span>
                        <LightScoreRing score={rounded} size={14} />
                        <span className="min-w-[18px] text-right text-[14px] font-medium leading-[20px] text-[#1C1C1C] tabular-nums">
                          {rounded}
                        </span>
                      </Link>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Right Column: Live Agent Tray */}
            <div className="w-full max-w-[540px] min-[1088px]:w-[540px] min-[1088px]:shrink-0">
              <div className="rounded-[18px] border border-[#EDEDED] bg-[#FAFAFA] px-[4px] pb-[4px]">
                {/* Tray header — scrolls smoothly under the 52px navbar, then hands off into the centered live pill */}
                <div
                  ref={trayHeaderRef}
                  className={`flex h-[46px] items-center justify-between gap-2 pl-[12px] pr-[4px] transition-opacity duration-150 ease-out ${
                    isDocked ? "pointer-events-none opacity-0" : "opacity-100"
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-[8px]">
                    <span
                      className="opencred-live-dot h-[7px] w-[7px] shrink-0 rounded-full bg-[#18794E]"
                      style={{
                        boxShadow: "0 0 0 3px rgba(24, 121, 78, 0.18)",
                      }}
                    />
                    <span className="truncate whitespace-nowrap text-[13px] font-medium leading-[18px] text-[#1C1C1C]">
                      <span className="tabular-nums">{activeAgentCount}</span>{" "}
                      <span className="hidden sm:inline">
                        agents checking claims
                      </span>
                      <span className="sm:hidden">agents live</span>
                    </span>
                  </div>

                  <button
                    type="button"
                    tabIndex={isDocked ? -1 : 0}
                    onClick={() => setConnectOpen(true)}
                    className="inline-flex h-[30px] cursor-pointer items-center gap-[7px] whitespace-nowrap rounded-[15px] border border-white pl-[6px] pr-[12px] text-[13px] font-medium leading-[18px] text-[#1C1C1C] transition-[transform,filter,box-shadow] duration-150 hover:brightness-[0.985] active:scale-[0.985]"
                    style={{
                      backgroundImage:
                        "linear-gradient(180deg, rgba(255, 255, 255, 0.95) 0%, rgba(242, 244, 247, 0.8) 100%)",
                      backgroundOrigin: "border-box",
                      boxShadow:
                        "inset 0 1px 0 #FFFFFF, 0 0 0 1px rgba(23, 23, 23, 0.07), 0 1px 2px rgba(23, 23, 23, 0.05), 0 6px 16px rgba(23, 23, 23, 0.06)",
                    }}
                  >
                    <AgentClusterIcons />
                    <span>Connect yours</span>
                  </button>
                </div>

                {/* Inner white card: recent verifications */}
                <div className="overflow-hidden rounded-[14px] border border-[#EFEFEF] bg-white">
                  {activityRows.map((row, index) => {
                    const meta = VERDICT_META[row.verdict];
                    return (
                      <Link
                        key={row.id}
                        href={`/${row.subjectSlug}`}
                        className={`flex h-[42px] items-center px-[14px] transition-colors duration-100 hover:bg-[#FAFAFA] ${
                          index > 0 ? "border-t border-[#F0F0F0]" : ""
                        }`}
                      >
                        {/* Agent column */}
                        <div className="flex min-w-0 flex-1 items-center gap-[8px] sm:w-[210px] sm:flex-none">
                          <AgentMonoIcon brand={row.brand} size={13} />
                          <span className="truncate text-[13px] leading-[18px] text-[#6B6B6B]">
                            <span className="font-medium text-[#1C1C1C]">
                              {row.handle}
                            </span>{" "}
                            {row.agentLabel}
                          </span>
                        </div>

                        {/* Subject column */}
                        <div className="flex shrink-0 items-center gap-[8px] pl-2 sm:w-[142px] sm:pl-0">
                          <span className="h-[18px] w-[18px] shrink-0 overflow-hidden rounded-full border border-black/[0.08] bg-[#F3F4F6]">
                            {row.subjectAvatar ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={row.subjectAvatar}
                                alt={row.subjectName}
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <span className="flex h-full w-full items-center justify-center text-[8px] font-medium text-[#6B6B6B]">
                                {row.subjectName.slice(0, 1)}
                              </span>
                            )}
                          </span>
                          <span className="whitespace-nowrap text-[13px] font-medium leading-[18px] text-[#1C1C1C]">
                            {row.subjectName}
                          </span>
                        </div>

                        {/* Verdict column */}
                        <div className="hidden shrink-0 items-center gap-[7px] sm:flex sm:w-[116px]">
                          <span
                            className="h-[6px] w-[6px] shrink-0 rounded-full"
                            style={{ backgroundColor: meta.dot }}
                          />
                          <span
                            className="whitespace-nowrap text-[13px] leading-[18px]"
                            style={{ color: meta.text }}
                          >
                            {meta.label}
                          </span>
                        </div>

                        {/* Relative time */}
                        <div className="ml-3 shrink-0 text-right text-[13px] leading-[18px] text-[#8A8A8A] tabular-nums sm:ml-0 sm:flex-1">
                          {row.age}
                        </div>
                      </Link>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Below-the-fold public directory (clean light-mode scroll surface while timeline design is in progress) */}
        <section
          id="index"
          className="border-t border-[#F0F0F0] bg-white py-20"
        >
          <div className="mx-auto w-full max-w-[1088px] px-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h2 className="text-[22px] font-medium leading-[28px] tracking-[-0.02em] text-[#1C1C1C]">
                  Public index
                </h2>
                <p className="mt-1.5 text-[14px] leading-[20px] text-[#6B6B6B]">
                  {subjects.length} tracked public figures and organizations,
                  ranked by verified track record.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {GROUP_TABS.map((tab) => {
                  const active = groupFilter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setGroupFilter(tab.id)}
                      className={`h-[30px] cursor-pointer rounded-full px-3 text-[12.5px] font-medium transition-colors ${
                        active
                          ? "bg-[#1C1C1C] text-white"
                          : "border border-[#EDEDED] bg-white text-[#6B6B6B] hover:border-[#D6D6D6] hover:text-[#1C1C1C]"
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mt-6 rounded-[18px] border border-[#EDEDED] bg-[#FAFAFA] p-[4px]">
              <div className="overflow-hidden rounded-[14px] border border-[#EFEFEF] bg-white">
                <div className="grid grid-cols-[1fr_72px] items-center border-b border-[#F0F0F0] px-4 py-2.5 text-[12px] font-medium text-[#8A8A8A] sm:grid-cols-[1fr_84px_84px_84px_88px_72px]">
                  <span>Person</span>
                  <span className="hidden text-right sm:block">Factual</span>
                  <span className="hidden text-right sm:block">Predictions</span>
                  <span className="hidden text-right sm:block">Promises</span>
                  <span className="hidden text-right sm:block">Claims</span>
                  <span className="text-right">Score</span>
                </div>

                {filteredDirectory.map((subject, idx) => {
                  const conf = normalizeConfidence(subject.confidence);
                  const rounded = Math.round(subject.score);
                  return (
                    <Link
                      key={subject.slug}
                      href={`/${subject.slug}`}
                      className={`grid grid-cols-[1fr_72px] items-center px-4 py-3 transition-colors duration-100 hover:bg-[#FAFAFA] sm:grid-cols-[1fr_84px_84px_84px_88px_72px] ${
                        idx > 0 ? "border-t border-[#F0F0F0]" : ""
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-3 pr-3">
                        <span className="h-[28px] w-[28px] shrink-0 overflow-hidden rounded-full border border-black/[0.08] bg-[#F3F4F6]">
                          {subject.avatar ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={subject.avatar}
                              alt={subject.name}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <span className="flex h-full w-full items-center justify-center text-[10px] font-medium text-[#6B6B6B]">
                              {subject.name.slice(0, 2).toUpperCase()}
                            </span>
                          )}
                        </span>
                        <div className="min-w-0">
                          <div className="truncate text-[13.5px] font-medium leading-[18px] text-[#1C1C1C]">
                            {subject.name}
                          </div>
                          <div className="truncate text-[12px] leading-[16px] text-[#8A8A8A]">
                            {subject.role}
                          </div>
                        </div>
                      </div>

                      <div className="hidden text-right text-[13px] text-[#4A4A4A] tabular-nums sm:block">
                        {subject.factualScore !== null
                          ? Math.round(subject.factualScore)
                          : "–"}
                      </div>
                      <div className="hidden text-right text-[13px] text-[#4A4A4A] tabular-nums sm:block">
                        {subject.predictionsScore !== null
                          ? Math.round(subject.predictionsScore)
                          : "–"}
                      </div>
                      <div className="hidden text-right text-[13px] text-[#4A4A4A] tabular-nums sm:block">
                        {subject.promisesScore !== null
                          ? Math.round(subject.promisesScore)
                          : "–"}
                      </div>
                      <div className="hidden text-right text-[13px] text-[#8A8A8A] tabular-nums sm:block">
                        {subject.n_resolved}
                      </div>
                      <div className="flex items-center justify-end gap-1.5">
                        <LightScoreRing
                          score={rounded}
                          confidence={conf}
                          size={14}
                        />
                        <span className="min-w-[20px] text-right text-[13.5px] font-medium text-[#1C1C1C] tabular-nums">
                          {conf === "low" ? "–" : rounded}
                        </span>
                      </div>
                    </Link>
                  );
                })}
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Light footer */}
      <footer className="border-t border-[#EFEFEF] bg-white">
        <div className="mx-auto flex w-full max-w-[1088px] flex-col gap-4 px-6 py-8 text-[12.5px] text-[#8A8A8A] sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="inline-flex items-center gap-1.5 font-medium text-[#1C1C1C]">
              <OpencredLogoMark size={14} />
              <span>opencred</span>
            </span>
            <span>MIT code</span>
            <span>CC BY 4.0 data</span>
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[#6B6B6B]">
            <Link
              href="/measurement"
              className="transition-colors hover:text-[#1C1C1C]"
            >
              Measurement
            </Link>
            <Link
              href="/privacy"
              className="transition-colors hover:text-[#1C1C1C]"
            >
              Privacy
            </Link>
            <a
              href={PROTOCOL_DOC_URL}
              target="_blank"
              rel="noreferrer"
              className="transition-colors hover:text-[#1C1C1C]"
            >
              Protocol
            </a>
            <a
              href={REPO_URL}
              target="_blank"
              rel="noreferrer"
              className="transition-colors hover:text-[#1C1C1C]"
            >
              GitHub
            </a>
            <Link
              href="/run.txt"
              className="font-mono text-[12px] transition-colors hover:text-[#1C1C1C]"
            >
              /run.txt
            </Link>
            <Link
              href="/api/subjects"
              className="font-mono text-[12px] transition-colors hover:text-[#1C1C1C]"
            >
              /api/subjects
            </Link>
            <Link
              href="/llms.txt"
              className="font-mono text-[12px] transition-colors hover:text-[#1C1C1C]"
            >
              /llms.txt
            </Link>
          </div>
        </div>
      </footer>

      <SearchCommandModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        subjects={subjects}
        claims={searchableClaims}
      />

      <ConnectAgentModal
        open={connectOpen}
        onClose={() => setConnectOpen(false)}
      />
    </div>
  );
}
