"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { REPO_URL } from "@/lib/site";
import { normalizeConfidence, type SubjectGroup } from "@/lib/subjects";
import {
  AgentClusterIcons,
  AgentMonoIcon,
  ChevronRightSmall,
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
  type SearchableSubject,
} from "@/components/search-command-modal";
import { ConnectAgentModal } from "@/components/connect-agent-modal";
import { CanonicalFooter } from "@/components/canonical-footer";
import {
  TimelineFeed,
  type TimelinePerson,
  type TimelinePlatform,
} from "@/components/timeline-feed";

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
  featuredPeople: TimelinePerson[];
  activityRows: AgentActivityRow[];
  subjects: DirectorySubject[];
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

const MORPH_RUNWAY_PX = 640;
const STAGE_HEIGHT_PX = 600;

// Exact hero (123Y-1) vs timeline (r6-fixed) coordinates inside the 600px inner stage
const HERO_LEFT_TOP = 113;
const HERO_PILLS_TOP = 391; // 113 + 80 + 14 + 48 + 28 + 40 + 40 + 20 + 8
const TIMELINE_LEFT_TOP = 144; // (600 - 312) / 2
const TIMELINE_PILLS_TOP = 248; // 144 + 80 + 24

function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

function smoothstep(t: number): number {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpRgb(
  a: [number, number, number],
  b: [number, number, number],
  t: number
): string {
  const r = Math.round(lerp(a[0], b[0], t));
  const g = Math.round(lerp(a[1], b[1], t));
  const bl = Math.round(lerp(a[2], b[2], t));
  return `rgb(${r}, ${g}, ${bl})`;
}

export function HomeShell({
  featuredPeople,
  activityRows,
  subjects,
  activeAgentCount,
}: HomeShellProps) {
  const router = useRouter();
  const stageTrackRef = useRef<HTMLDivElement>(null);
  const mobileTrayHeaderRef = useRef<HTMLDivElement>(null);
  const githubRef = useRef<HTMLAnchorElement>(null);

  const [morphProgress, setMorphProgress] = useState(0);
  const [isDesktopViewport, setIsDesktopViewport] = useState(true);
  const [isDocked, setIsDocked] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);
  const [githubWidth, setGithubWidth] = useState(65.5);
  const [searchOpen, setSearchOpen] = useState(false);
  const [connectOpen, setConnectOpen] = useState(false);
  const [groupFilter, setGroupFilter] = useState<"all" | SubjectGroup>("all");

  // None expanded by default; opens on hover over left people list or score icon
  const [activeSlug, setActiveSlug] = useState<string | null>(null);
  const [platform, setPlatform] = useState<TimelinePlatform>("x");
  const closeTimerRef = useRef<number | null>(null);

  function clearCloseTimer() {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }

  function openPreview(slug: string) {
    clearCloseTimer();
    setActiveSlug(slug);
  }

  function scheduleClosePreview(slug?: string) {
    clearCloseTimer();
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      setActiveSlug((prev) => (!slug || prev === slug ? null : prev));
    }, 80);
  }

  useEffect(() => {
    return () => {
      clearCloseTimer();
    };
  }, []);

  useEffect(() => {
    if (!activeSlug) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        clearCloseTimer();
        setActiveSlug(null);
      }
    }

    function handlePointerDown(event: PointerEvent) {
      const target = event.target;
      if (
        target instanceof Element &&
        target.closest("[data-timeline-popover-control]")
      ) {
        return;
      }
      clearCloseTimer();
      setActiveSlug(null);
    }

    window.addEventListener("keydown", handleKeyDown);
    document.addEventListener("pointerdown", handlePointerDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("pointerdown", handlePointerDown);
    };
  }, [activeSlug]);

  // Measure GitHub link width so compact Search pill sits at an exact 16px gap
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

  // Scroll-linked morph progress (desktop >= 1088px) + navbar docking state
  useEffect(() => {
    let rafId = 0;

    const evaluate = () => {
      rafId = 0;
      const y = window.scrollY;
      setIsScrolled(y > 10);

      const isDesktopStage = window.innerWidth >= 1088;
      setIsDesktopViewport(isDesktopStage);
      if (isDesktopStage && stageTrackRef.current) {
        const trackTop =
          stageTrackRef.current.getBoundingClientRect().top + y - 52;
        const rawProgress = clamp01((y - trackTop) / MORPH_RUNWAY_PX);
        setMorphProgress(rawProgress);
        setIsDocked(rawProgress >= 0.45);
        if (rawProgress < 0.5) {
          clearCloseTimer();
          setActiveSlug((prev) => (prev === null ? prev : null));
        }
        return;
      }

      // Mobile / tablet fallback docking from mobile hero tray header
      const headerEl = mobileTrayHeaderRef.current;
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

  // Derived piecewise eases for the desktop scroll choreography.
  // Vertical lanes fan out first (yT) before right-column pills glide left (xT)
  // and widen (wT), guaranteeing zero pill-to-pill overlap at every scroll frame.
  const navBorderT = isDesktopViewport
    ? smoothstep(morphProgress / 0.28)
    : isScrolled || isDocked
      ? 1
      : 0;
  const navSearchT = isDesktopViewport
    ? smoothstep((morphProgress - 0.04) / 0.44)
    : isDocked
      ? 1
      : 0;
  const navLiveT = isDesktopViewport
    ? smoothstep((morphProgress - 0.22) / 0.46)
    : isDocked
      ? 1
      : 0;
  const heroTrayHeaderFade = 1 - smoothstep((morphProgress - 0.08) / 0.26);

  const heroCopyFade = 1 - smoothstep(morphProgress / 0.34);
  const heroCopyY = -36 * smoothstep(morphProgress / 0.38);
  const lookLabelFade = 1 - smoothstep(morphProgress / 0.24);

  const heroTrayFade = 1 - smoothstep(morphProgress / 0.4);
  const heroTrayY = -54 * smoothstep(morphProgress / 0.44);

  const pillYT = smoothstep((morphProgress - 0.08) / 0.44);
  const pillXT = smoothstep((morphProgress - 0.26) / 0.54);
  const pillWT = smoothstep((morphProgress - 0.28) / 0.54);
  const pillStyleT = smoothstep((morphProgress - 0.48) / 0.42);
  const timelineHeadingT = smoothstep((morphProgress - 0.46) / 0.42);
  const timelineFeedT = smoothstep((morphProgress - 0.34) / 0.56);

  const inTimelineMode = morphProgress >= 0.5;
  const navLiveInteractive = navLiveT > 0.35;

  function handleMorphPillClick(slug: string) {
    if (!inTimelineMode) {
      router.push(`/${slug}`);
      return;
    }
    if (activeSlug === slug) {
      router.push(`/${slug}`);
      return;
    }
    openPreview(slug);
  }

  return (
    <div className="min-h-screen bg-white text-[#1C1C1C]">
      {/* Sticky morphing navbar: 123Y-1 at scroll=0 -> 174L-1 continuously on scroll */}
      <header
        data-nav-state={navLiveT > 0.5 ? "docked" : "top"}
        className="sticky top-0 z-40 h-[52px] w-full border-b"
        style={{
          borderBottomColor: `rgba(239, 239, 239, ${navBorderT.toFixed(3)})`,
          backgroundColor: `rgba(255, 255, 255, ${(1 - 0.04 * navBorderT).toFixed(3)})`,
          backdropFilter: navBorderT > 0.05 ? "blur(12px)" : undefined,
        }}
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

            {/* Center (docked): Entire live agents pill is clickable to connect your agent */}
            <div
              aria-hidden={!navLiveInteractive}
              className="pointer-events-none absolute left-1/2 top-1/2 z-10 hidden md:flex"
              style={{
                opacity: navLiveT,
                transform: `translate3d(-50%, calc(-50% + ${(1 - navLiveT) * 14}px), 0) scale(${(0.94 + 0.06 * navLiveT).toFixed(4)})`,
                transitionProperty: isDesktopViewport
                  ? "none"
                  : "opacity, transform",
                transitionDuration: isDesktopViewport ? undefined : "520ms",
                transitionTimingFunction: isDesktopViewport
                  ? undefined
                  : "cubic-bezier(0.22, 1, 0.36, 1)",
              }}
            >
              <button
                type="button"
                tabIndex={navLiveInteractive ? 0 : -1}
                onClick={() => setConnectOpen(true)}
                className={`group flex h-[34px] cursor-pointer items-center gap-[10px] rounded-[17px] border border-white pl-[12px] pr-[4px] transition-[filter,transform] duration-150 hover:brightness-[0.985] active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1C1C1C] ${
                  navLiveInteractive
                    ? "pointer-events-auto"
                    : "pointer-events-none"
                }`}
                style={{
                  backgroundImage:
                    "linear-gradient(180deg, rgba(255, 255, 255, 0.95) 0%, rgba(242, 244, 247, 0.8) 100%)",
                  backgroundOrigin: "border-box",
                  boxShadow:
                    "inset 0 1px 0 #FFFFFF, 0 0 0 1px rgba(23, 23, 23, 0.07), 0 1px 2px rgba(0, 0, 0, 0.04)",
                }}
              >
                <span className="flex items-center gap-[8px]">
                  <span
                    className="opencred-live-dot h-[7px] w-[7px] shrink-0 rounded-full bg-[#18794E]"
                    style={{
                      boxShadow: "0 0 0 3px rgba(24, 121, 78, 0.18)",
                    }}
                  />
                  <span className="whitespace-nowrap text-[13px] font-medium leading-[18px] text-[#1C1C1C]">
                    <span className="tabular-nums">{activeAgentCount}</span>{" "}
                    <span className="hidden lg:inline">
                      live agents checking claims
                    </span>
                    <span className="lg:hidden">live agents</span>
                  </span>
                </span>

                <span
                  className="h-[14px] w-px shrink-0 bg-[#EDEDED]"
                  aria-hidden="true"
                />

                <span className="inline-flex h-[26px] items-center gap-[7px] whitespace-nowrap rounded-[13px] bg-[#1C1C1C]/[0.04] pl-[5px] pr-[10px] text-[13px] font-medium leading-[18px] text-[#1C1C1C] transition-colors duration-150 group-hover:bg-[#1C1C1C]/[0.085]">
                  <AgentClusterIcons />
                  <span>Connect yours</span>
                </span>
              </button>
            </div>

            {/* Morphing Search Pill (desktop): smoothly glides center -> right with scroll */}
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="Search opencred (Command K)"
              className="absolute top-1/2 z-20 hidden -translate-y-1/2 cursor-pointer items-center gap-[8px] border border-[#EDEDED] bg-white hover:border-[#D9D9D9] hover:bg-[#FCFCFC] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1C1C1C] md:flex"
              style={{
                width: `${lerp(300, 124, navSearchT).toFixed(2)}px`,
                height: `${lerp(32, 30, navSearchT).toFixed(2)}px`,
                borderRadius: `${lerp(16, 15, navSearchT).toFixed(2)}px`,
                paddingLeft: `${lerp(12, 10, navSearchT).toFixed(2)}px`,
                paddingRight: `${lerp(6, 5, navSearchT).toFixed(2)}px`,
                right: `calc(${(1 - navSearchT).toFixed(4)} * (50% - 150px) + ${navSearchT.toFixed(4)} * (var(--gh-w, 65.5px) + 16px))`,
                transitionProperty: isDesktopViewport
                  ? "border-color, background-color"
                  : "right, width, height, border-radius, padding-left, padding-right, border-color, background-color",
                transitionDuration: isDesktopViewport
                  ? "150ms, 150ms"
                  : "520ms, 520ms, 520ms, 520ms, 520ms, 520ms, 150ms, 150ms",
                transitionTimingFunction: isDesktopViewport
                  ? "ease, ease"
                  : "cubic-bezier(0.22, 1, 0.36, 1), cubic-bezier(0.22, 1, 0.36, 1), cubic-bezier(0.22, 1, 0.36, 1), cubic-bezier(0.22, 1, 0.36, 1), cubic-bezier(0.22, 1, 0.36, 1), cubic-bezier(0.22, 1, 0.36, 1), ease, ease",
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

      <main>
        {/* ================================================================
            DESKTOP (>= 1088px): Sticky Scroll-Linked Hero -> Timeline Morph
           ================================================================ */}
        <div
          ref={stageTrackRef}
          data-morph-progress={morphProgress.toFixed(3)}
          className="relative hidden min-[1088px]:block"
          style={{
            height: `calc(max(620px, 100svh - 52px) + ${MORPH_RUNWAY_PX}px)`,
          }}
        >
          <div
            className="sticky top-[52px] flex w-full items-center overflow-hidden"
            style={{
              height: "max(620px, calc(100svh - 52px))",
              paddingBottom: "clamp(0px, calc((100svh - 800px) * 0.12), 48px)",
            }}
          >
            <div className="mx-auto w-full max-w-[1088px] px-6">
              <div
                className="relative w-full"
                style={{ height: `${STAGE_HEIGHT_PX}px` }}
              >
                {/* 1. Hero Left Copy (headline, subcopy, Add to Chrome, "Look someone up") */}
                <div
                  aria-hidden={morphProgress > 0.45}
                  className="absolute left-0 w-[440px]"
                  style={{
                    top: `${HERO_LEFT_TOP}px`,
                    opacity: heroCopyFade,
                    transform: `translate3d(0, ${heroCopyY}px, 0)`,
                    pointerEvents: morphProgress > 0.25 ? "none" : "auto",
                  }}
                >
                  <h1 className="text-[32px] font-medium leading-[40px] tracking-[-0.025em] text-[#1C1C1C]">
                    <span className="block">
                      See how often people{" "}
                      <span className="inline-flex items-center gap-[8px] whitespace-nowrap align-baseline">
                        <span>on</span>
                        <XWordmarkIcon
                          size={26}
                          className="h-[26px] w-[26px] translate-y-[1px]"
                        />
                      </span>
                    </span>
                    <span className="block">turn out right</span>
                  </h1>

                  <p className="mt-[14px] max-w-[420px] text-[15px] font-normal leading-[24px] text-[#4A4A4A]">
                    Volunteers send Claude Code, Codex, or Gemini to check old
                    posts against what happened.
                  </p>

                  <div className="mt-[28px] flex items-center gap-[10px]">
                    <a
                      href={`${REPO_URL}/tree/main/extension`}
                      target="_blank"
                      rel="noreferrer"
                      tabIndex={morphProgress > 0.25 ? -1 : 0}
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

                  <div
                    className="mt-[40px] pb-[2px] text-[13px] font-normal leading-[18px] text-[#6B6B6B]"
                    style={{ opacity: lookLabelFade }}
                  >
                    Look someone up
                  </div>
                </div>

                {/* 2. Timeline Left Heading ("Check anyone / while you scroll") */}
                <div
                  aria-hidden={morphProgress < 0.45}
                  className="pointer-events-none absolute left-0 w-[396px]"
                  style={{
                    top: `${TIMELINE_LEFT_TOP}px`,
                    opacity: timelineHeadingT,
                    transform: `translate3d(0, ${lerp(18, 0, timelineHeadingT)}px, 0)`,
                  }}
                >
                  <h2 className="max-w-[320px] text-[32px] font-medium leading-[40px] tracking-[-0.025em] text-[#1C1C1C]">
                    Check anyone
                    <br />
                    while you scroll
                  </h2>
                </div>

                {/* 3. MORPHING PERSON PILLS: exact same 4 elements gliding from 2x2 -> 4x1 */}
                <div className="absolute left-0 top-0 z-20">
                  {featuredPeople.slice(0, 4).map((person, index) => {
                    const col = index % 2;
                    const row = Math.floor(index / 2);

                    const x0 = col * 214; // 206 + 8
                    const y0 = HERO_PILLS_TOP + row * 44; // 36 + 8
                    const x1 = 0;
                    const y1 = TIMELINE_PILLS_TOP + index * 54; // 46 + 8

                    const x = lerp(x0, x1, pillXT);
                    const y = lerp(y0, y1, pillYT);
                    const width = lerp(206, 396, pillWT);
                    const height = lerp(36, 46, pillWT);
                    const padLeft = lerp(6, 14, pillWT);
                    const padRight = lerp(12, 14, pillWT);
                    const avatarNameGap = lerp(8, 10, pillWT);
                    const chevronW = lerp(0, 12, pillWT);
                    const chevronGap = lerp(0, 8, pillWT);

                    const isSelected =
                      inTimelineMode && person.slug === activeSlug;
                    const rounded = Math.round(person.score);

                    // Smoothly blend hero uniform white pill -> timeline active/rest switcher pill
                    const bgColor = isSelected
                      ? "#FFFFFF"
                      : lerpRgb([255, 255, 255], [250, 250, 250], pillStyleT);
                    const borderColor = isSelected
                      ? lerpRgb([237, 237, 237], [220, 220, 220], pillStyleT)
                      : lerpRgb([237, 237, 237], [239, 239, 239], pillStyleT);
                    const nameColor = isSelected
                      ? "#1C1C1C"
                      : lerpRgb([28, 28, 28], [74, 74, 74], pillStyleT);
                    const scoreColor = isSelected
                      ? "#1C1C1C"
                      : lerpRgb([28, 28, 28], [107, 107, 107], pillStyleT);
                    const nameWeight = isSelected
                      ? Math.round(lerp(500, 600, pillStyleT))
                      : Math.round(lerp(500, 450, pillStyleT));
                    const scoreWeight = isSelected
                      ? Math.round(lerp(500, 600, pillStyleT))
                      : Math.round(lerp(500, 400, pillStyleT));
                    const selectedShadowAlpha1 = (0.06 * pillStyleT).toFixed(4);
                    const selectedShadowAlpha2 = (0.03 * pillStyleT).toFixed(4);

                    return (
                      <button
                        key={person.slug}
                        type="button"
                        data-timeline-popover-control=""
                        onClick={() => handleMorphPillClick(person.slug)}
                        onPointerEnter={(event) => {
                          if (inTimelineMode && event.pointerType !== "touch") {
                            openPreview(person.slug);
                          }
                        }}
                        onPointerLeave={(event) => {
                          if (inTimelineMode && event.pointerType !== "touch") {
                            scheduleClosePreview(person.slug);
                          }
                        }}
                        onFocus={(event) => {
                          if (
                            inTimelineMode &&
                            event.currentTarget.matches(":focus-visible")
                          ) {
                            openPreview(person.slug);
                          }
                        }}
                        onBlur={() => {
                          if (inTimelineMode) {
                            scheduleClosePreview(person.slug);
                          }
                        }}
                        aria-pressed={inTimelineMode ? isSelected : undefined}
                        className="group absolute left-0 top-0 flex cursor-pointer items-center rounded-full border text-left transition-[box-shadow,filter] duration-150 hover:brightness-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1C1C1C]"
                        style={{
                          width: `${width}px`,
                          height: `${height}px`,
                          paddingLeft: `${padLeft}px`,
                          paddingRight: `${padRight}px`,
                          transform: `translate3d(${x}px, ${y}px, 0)`,
                          backgroundColor: bgColor,
                          borderColor,
                          boxShadow:
                            isSelected && pillStyleT > 0.02
                              ? `0 2px 8px rgba(0, 0, 0, ${selectedShadowAlpha1}), 0 1px 2px rgba(0, 0, 0, ${selectedShadowAlpha2})`
                              : undefined,
                        }}
                      >
                        <span
                          className="flex min-w-0 flex-1 items-center"
                          style={{ gap: `${avatarNameGap}px` }}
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
                          <span
                            className="min-w-0 flex-1 truncate text-[14px] leading-[20px]"
                            style={{
                              color: nameColor,
                              fontWeight: nameWeight,
                            }}
                          >
                            {person.name}
                          </span>
                        </span>

                        <span className="ml-[8px] flex shrink-0 items-center">
                          <LightScoreRing score={rounded} size={14} />
                          <span
                            className="ml-[8px] min-w-[18px] text-right text-[14px] leading-[20px] tabular-nums"
                            style={{
                              color: scoreColor,
                              fontWeight: scoreWeight,
                            }}
                          >
                            {rounded}
                          </span>
                          <span
                            className="inline-flex shrink-0 items-center justify-center overflow-hidden"
                            style={{
                              width: `${chevronW}px`,
                              marginLeft: `${chevronGap}px`,
                              opacity: isSelected ? pillStyleT : 0,
                            }}
                          >
                            <ChevronRightSmall size={12} color="#6B6B6B" />
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* 4. Hero Right Column: Live Agent Tray */}
                <div
                  aria-hidden={morphProgress > 0.45}
                  className="absolute right-0 w-[540px]"
                  style={{
                    top: "118px",
                    opacity: heroTrayFade,
                    transform: `translate3d(0, ${heroTrayY}px, 0)`,
                    pointerEvents: morphProgress > 0.25 ? "none" : "auto",
                  }}
                >
                  <div className="rounded-[18px] border border-[#EDEDED] bg-[#FAFAFA] px-[4px] pb-[4px]">
                    <button
                      type="button"
                      tabIndex={heroTrayHeaderFade > 0.35 ? 0 : -1}
                      onClick={() => setConnectOpen(true)}
                      className="group flex h-[46px] w-full cursor-pointer items-center justify-between gap-2 pl-[12px] pr-[4px] text-left focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#1C1C1C]"
                      style={{
                        opacity: heroTrayHeaderFade,
                        pointerEvents:
                          heroTrayHeaderFade > 0.35 ? "auto" : "none",
                      }}
                    >
                      <span className="flex min-w-0 items-center gap-[8px]">
                        <span
                          className="opencred-live-dot h-[7px] w-[7px] shrink-0 rounded-full bg-[#18794E]"
                          style={{
                            boxShadow: "0 0 0 3px rgba(24, 121, 78, 0.18)",
                          }}
                        />
                        <span className="truncate whitespace-nowrap text-[13px] font-medium leading-[18px] text-[#1C1C1C]">
                          <span className="tabular-nums">{activeAgentCount}</span>{" "}
                          live agents checking claims
                        </span>
                      </span>

                      <span
                        className="inline-flex h-[30px] items-center gap-[7px] whitespace-nowrap rounded-[15px] border border-white pl-[6px] pr-[12px] text-[13px] font-medium leading-[18px] text-[#1C1C1C] transition-[transform,filter,box-shadow] duration-150 group-hover:brightness-[0.98] group-active:scale-[0.985]"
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
                      </span>
                    </button>

                    <div className="overflow-hidden rounded-[14px] border border-[#EFEFEF] bg-white">
                      {activityRows.map((row, index) => {
                        const meta = VERDICT_META[row.verdict];
                        return (
                          <Link
                            key={row.id}
                            href={`/${row.subjectSlug}`}
                            tabIndex={morphProgress > 0.25 ? -1 : 0}
                            className={`flex h-[42px] items-center px-[14px] transition-colors duration-100 hover:bg-[#FAFAFA] ${
                              index > 0 ? "border-t border-[#F0F0F0]" : ""
                            }`}
                          >
                            <div className="flex w-[210px] shrink-0 items-center gap-[8px]">
                              <AgentMonoIcon brand={row.brand} size={13} />
                              <span className="truncate text-[13px] leading-[18px] text-[#6B6B6B]">
                                <span className="font-medium text-[#1C1C1C]">
                                  {row.handle}
                                </span>{" "}
                                {row.agentLabel}
                              </span>
                            </div>

                            <div className="flex w-[142px] shrink-0 items-center gap-[8px]">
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

                            <div className="flex w-[116px] shrink-0 items-center gap-[7px]">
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

                            <div className="flex-1 text-right text-[13px] leading-[18px] text-[#8A8A8A] tabular-nums">
                              {row.age}
                            </div>
                          </Link>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* 5. Timeline Right Column: Platform Switcher + Interactive Feed Frame */}
                <div
                  aria-hidden={morphProgress < 0.45}
                  className="absolute right-0 top-[2px] w-[584px]"
                  style={{
                    opacity: timelineFeedT,
                    transform: `translate3d(0, ${lerp(72, 0, timelineFeedT)}px, 0)`,
                    pointerEvents: morphProgress < 0.5 ? "none" : "auto",
                  }}
                >
                  <TimelineFeed
                    people={featuredPeople}
                    activeSlug={inTimelineMode ? activeSlug : null}
                    onActivateSlug={openPreview}
                    onDeactivateSlug={scheduleClosePreview}
                    platform={platform}
                    onSelectPlatform={setPlatform}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* ================================================================
            MOBILE & TABLET (< 1088px): Clean Stacked Hero + Interactive Timeline
           ================================================================ */}
        <div className="min-[1088px]:hidden">
          <section className="mx-auto w-full max-w-[1088px] px-6 pt-6 pb-12">
            <div className="flex flex-col gap-10">
              <div>
                <h1 className="text-[28px] font-medium leading-[36px] tracking-[-0.025em] text-[#1C1C1C] sm:text-[32px] sm:leading-[40px]">
                  <span className="block">
                    See how often people{" "}
                    <span className="inline-flex items-center gap-[8px] whitespace-nowrap align-baseline">
                      <span>on</span>
                      <XWordmarkIcon
                        size={26}
                        className="h-[22px] w-[22px] translate-y-[1px] sm:h-[26px] sm:w-[26px]"
                      />
                    </span>
                  </span>
                  <span className="block">turn out right</span>
                </h1>

                <p className="mt-[14px] max-w-[420px] text-[15px] font-normal leading-[24px] text-[#4A4A4A]">
                  Volunteers send Claude Code, Codex, or Gemini to check old
                  posts against what happened.
                </p>

                <div className="mt-[28px]">
                  <a
                    href={`${REPO_URL}/tree/main/extension`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-[40px] items-center gap-[9px] rounded-[20px] border border-[#1C1C1C] pl-[13px] pr-[18px] text-[14px] font-medium leading-[18px] text-white"
                    style={{
                      backgroundImage:
                        "linear-gradient(180deg, #272727 0%, #141414 100%)",
                      backgroundOrigin: "border-box",
                      boxShadow:
                        "inset 0 1px 0 rgba(255, 255, 255, 0.18), 0 1px 2px rgba(0, 0, 0, 0.22), 0 8px 18px rgba(0, 0, 0, 0.12)",
                    }}
                  >
                    <ChromeIcon size={16} />
                    <span>Add to Chrome</span>
                  </a>
                </div>

                <div className="mt-[36px] flex flex-col gap-[8px]">
                  <div className="pb-[2px] text-[13px] leading-[18px] text-[#6B6B6B]">
                    Look someone up
                  </div>
                  <div className="grid grid-cols-1 gap-[8px] sm:w-[420px] sm:grid-cols-2">
                    {featuredPeople.slice(0, 4).map((person) => {
                      const rounded = Math.round(person.score);
                      return (
                        <Link
                          key={person.slug}
                          href={`/${person.slug}`}
                          className="flex h-[36px] w-full items-center gap-[8px] rounded-[18px] border border-[#EDEDED] bg-white pl-[6px] pr-[12px] sm:w-[206px]"
                        >
                          <span className="h-[24px] w-[24px] shrink-0 overflow-hidden rounded-full border border-black/[0.08] bg-[#F3F4F6]">
                            {person.avatar ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={person.avatar}
                                alt={person.name}
                                className="h-full w-full object-cover"
                              />
                            ) : null}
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

              <div className="w-full max-w-[540px]">
                <div className="rounded-[18px] border border-[#EDEDED] bg-[#FAFAFA] px-[4px] pb-[4px]">
                  <div ref={mobileTrayHeaderRef}>
                    <button
                      type="button"
                      onClick={() => setConnectOpen(true)}
                      className="group flex h-[46px] w-full cursor-pointer items-center justify-between gap-2 pl-[12px] pr-[4px] text-left"
                    >
                      <span className="flex min-w-0 items-center gap-[8px]">
                        <span
                          className="opencred-live-dot h-[7px] w-[7px] shrink-0 rounded-full bg-[#18794E]"
                          style={{
                            boxShadow: "0 0 0 3px rgba(24, 121, 78, 0.18)",
                          }}
                        />
                        <span className="truncate whitespace-nowrap text-[13px] font-medium leading-[18px] text-[#1C1C1C]">
                          <span className="tabular-nums">{activeAgentCount}</span>{" "}
                          <span className="hidden sm:inline">
                            live agents checking claims
                          </span>
                          <span className="sm:hidden">live agents</span>
                        </span>
                      </span>

                      <span
                        className="inline-flex h-[30px] items-center gap-[7px] whitespace-nowrap rounded-[15px] border border-white pl-[6px] pr-[12px] text-[13px] font-medium leading-[18px] text-[#1C1C1C] transition-[transform,filter] duration-150 group-hover:brightness-[0.98] group-active:scale-[0.985]"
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
                      </span>
                    </button>
                  </div>

                  <div className="overflow-hidden rounded-[14px] border border-[#EFEFEF] bg-white">
                    {activityRows.map((row, index) => {
                      const meta = VERDICT_META[row.verdict];
                      return (
                        <Link
                          key={row.id}
                          href={`/${row.subjectSlug}`}
                          className={`flex h-[42px] items-center px-[14px] transition-colors hover:bg-[#FAFAFA] ${
                            index > 0 ? "border-t border-[#F0F0F0]" : ""
                          }`}
                        >
                          <div className="flex min-w-0 flex-1 items-center gap-[8px] sm:w-[210px] sm:flex-none">
                            <AgentMonoIcon brand={row.brand} size={13} />
                            <span className="truncate text-[13px] leading-[18px] text-[#6B6B6B]">
                              <span className="font-medium text-[#1C1C1C]">
                                {row.handle}
                              </span>{" "}
                              {row.agentLabel}
                            </span>
                          </div>
                          <div className="flex shrink-0 items-center gap-[8px] pl-2 sm:w-[142px] sm:pl-0">
                            <span className="h-[18px] w-[18px] shrink-0 overflow-hidden rounded-full border border-black/[0.08] bg-[#F3F4F6]">
                              {row.subjectAvatar ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={row.subjectAvatar}
                                  alt={row.subjectName}
                                  className="h-full w-full object-cover"
                                />
                              ) : null}
                            </span>
                            <span className="whitespace-nowrap text-[13px] font-medium leading-[18px] text-[#1C1C1C]">
                              {row.subjectName}
                            </span>
                          </div>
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

          {/* Mobile/tablet Check anyone while you scroll section */}
          <section className="border-t border-[#F0F0F0] bg-white py-14">
            <div className="mx-auto flex w-full max-w-[1088px] flex-col gap-8 px-6">
              <div>
                <h2 className="text-[28px] font-medium leading-[36px] tracking-[-0.025em] text-[#1C1C1C]">
                  Check anyone
                  <br />
                  while you scroll
                </h2>
                <div className="mt-5 flex max-w-[396px] flex-col gap-[8px]">
                  {featuredPeople.slice(0, 4).map((person) => {
                    const isSelected = person.slug === activeSlug;
                    const rounded = Math.round(person.score);
                    return (
                      <button
                        key={person.slug}
                        type="button"
                        data-timeline-popover-control=""
                        onPointerEnter={(event) => {
                          if (event.pointerType !== "touch") {
                            openPreview(person.slug);
                          }
                        }}
                        onPointerLeave={(event) => {
                          if (event.pointerType !== "touch") {
                            scheduleClosePreview(person.slug);
                          }
                        }}
                        onFocus={(event) => {
                          if (event.currentTarget.matches(":focus-visible")) {
                            openPreview(person.slug);
                          }
                        }}
                        onBlur={() => scheduleClosePreview(person.slug)}
                        onClick={() => {
                          if (activeSlug === person.slug) {
                            router.push(`/${person.slug}`);
                          } else {
                            openPreview(person.slug);
                          }
                        }}
                        aria-pressed={isSelected}
                        className={`flex h-[46px] w-full cursor-pointer items-center justify-between rounded-full border px-[14px] text-left transition-all ${
                          isSelected
                            ? "border-[#DCDCDC] bg-white shadow-[0_2px_8px_rgba(0,0,0,0.06),0_1px_2px_rgba(0,0,0,0.03)]"
                            : "border-[#EFEFEF] bg-[#FAFAFA]"
                        }`}
                      >
                        <span className="flex min-w-0 items-center gap-[10px]">
                          <span className="h-[24px] w-[24px] shrink-0 overflow-hidden rounded-full border border-black/[0.08] bg-[#F3F4F6]">
                            {person.avatar ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={person.avatar}
                                alt={person.name}
                                className="h-full w-full object-cover"
                              />
                            ) : null}
                          </span>
                          <span
                            className={`truncate text-[14px] leading-[20px] ${
                              isSelected
                                ? "font-semibold text-[#1C1C1C]"
                                : "font-[450] text-[#4A4A4A]"
                            }`}
                          >
                            {person.name}
                          </span>
                        </span>
                        <span className="flex shrink-0 items-center gap-[8px]">
                          <LightScoreRing score={rounded} size={14} />
                          <span
                            className={`min-w-[18px] text-right text-[14px] leading-[20px] tabular-nums ${
                              isSelected
                                ? "font-semibold text-[#1C1C1C]"
                                : "font-normal text-[#6B6B6B]"
                            }`}
                          >
                            {rounded}
                          </span>
                          <span className="inline-flex h-[12px] w-[12px] items-center justify-center">
                            {isSelected ? (
                              <ChevronRightSmall size={12} color="#6B6B6B" />
                            ) : null}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="max-w-[584px]">
                <TimelineFeed
                  people={featuredPeople}
                  activeSlug={activeSlug}
                  onActivateSlug={openPreview}
                  onDeactivateSlug={scheduleClosePreview}
                  platform={platform}
                  onSelectPlatform={setPlatform}
                />
              </div>
            </div>
          </section>
        </div>

        {/* Public index below the timeline */}
        <section
          id="index"
          className="border-t border-[#F0F0F0] bg-white pt-20 pb-8"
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

      {/* Canonical V6C footer */}
      <CanonicalFooter />

      <SearchCommandModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        subjects={subjects}
      />

      <ConnectAgentModal
        open={connectOpen}
        onClose={() => setConnectOpen(false)}
      />
    </div>
  );
}
