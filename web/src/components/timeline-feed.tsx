"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  BlueskyPlatformIcon,
  ChevronRightSmall,
  LightScoreRing,
  LinkedInPlatformIcon,
  XPlatformIcon,
  XVerifiedBadge,
} from "@/components/opencred-icons";

export type TimelinePlatform = "x" | "linkedin" | "bluesky";

export interface TimelineSubScore {
  label: string;
  score: number;
}

export interface TimelinePerson {
  slug: string;
  name: string;
  avatar: string | null;
  score: number;
  nResolved: number;
  xHandle: string;
  bskyHandle: string;
  linkedinHeadline: string;
  linkedinDegree: string;
  subScores: TimelineSubScore[];
  xPost: {
    date: string;
    body: string;
    replies: string;
    reposts: string;
    likes: string;
    views: string;
  };
  linkedinPost: {
    age: string;
    body: string;
  };
  blueskyPost: {
    date: string;
    body: string;
    replies: string;
    reposts: string;
    likes: string;
  };
}

interface TimelineFeedProps {
  people: TimelinePerson[];
  selectedSlug: string;
  onSelectSlug: (slug: string) => void;
  platform: TimelinePlatform;
  onSelectPlatform: (platform: TimelinePlatform) => void;
}

function subScoreColor(score: number): string {
  if (score >= 75) return "#18794E";
  if (score >= 60) return "#1C1C1C";
  return "#C87D28";
}

function InlineScoreTrigger({
  person,
  expanded,
  placement,
  onActivate,
  onNavigate,
}: {
  person: TimelinePerson;
  expanded: boolean;
  placement: "above" | "below";
  onActivate: () => void;
  onNavigate: () => void;
}) {
  const rounded = Math.round(person.score);

  return (
    <span
      className="relative inline-flex shrink-0 items-center"
      onMouseEnter={onActivate}
    >
      {/* Single morphing trigger: quiet 15px ring at rest -> blooms smoothly into 22px white score pill */}
      <button
        type="button"
        onClick={(event) => {
          event.stopPropagation();
          if (expanded) {
            onNavigate();
          } else {
            onActivate();
          }
        }}
        onFocus={onActivate}
        aria-label={`${person.name}, opencred score ${rounded}`}
        aria-expanded={expanded}
        className="inline-flex h-[22px] cursor-pointer items-center rounded-full border focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1C1C1C]"
        style={{
          paddingLeft: expanded ? "4px" : "2px",
          paddingRight: expanded ? "8px" : "2px",
          backgroundColor: expanded ? "#FFFFFF" : "rgba(255, 255, 255, 0)",
          borderColor: expanded ? "#E2E2E2" : "rgba(226, 226, 226, 0)",
          boxShadow: expanded
            ? "0 1px 4px rgba(0, 0, 0, 0.08)"
            : "0 0 0 rgba(0, 0, 0, 0)",
          transitionProperty:
            "padding-left, padding-right, background-color, border-color, box-shadow",
          transitionDuration: "220ms",
          transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
        }}
      >
        <LightScoreRing score={rounded} size={15} />
        <span
          className="overflow-hidden whitespace-nowrap text-[12.5px] font-medium leading-[16px] text-[#1C1C1C] tabular-nums"
          style={{
            maxWidth: expanded ? "34px" : "0px",
            marginLeft: expanded ? "5px" : "0px",
            opacity: expanded ? 1 : 0,
            transitionProperty: "max-width, margin-left, opacity",
            transitionDuration: "220ms",
            transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
          }}
        >
          {rounded}
        </span>
      </button>

      {/* Smoothly animated Chrome-extension breakdown card with invisible hover bridge */}
      <div
        aria-hidden={!expanded}
        className={`absolute z-30 w-[216px] text-left ${
          placement === "above"
            ? "left-[12px] bottom-full pb-[8px]"
            : "left-0 top-full pt-[8px]"
        } ${expanded ? "pointer-events-auto" : "pointer-events-none"}`}
        style={{
          opacity: expanded ? 1 : 0,
          transform: expanded
            ? "translate3d(0, 0, 0) scale(1)"
            : placement === "above"
              ? "translate3d(0, 6px, 0) scale(0.97)"
              : "translate3d(0, -6px, 0) scale(0.97)",
          transformOrigin: placement === "above" ? "left bottom" : "left top",
          transitionProperty: "opacity, transform",
          transitionDuration: expanded ? "210ms" : "150ms",
          transitionTimingFunction: expanded
            ? "cubic-bezier(0.16, 1, 0.3, 1)"
            : "cubic-bezier(0.4, 0, 1, 1)",
        }}
      >
        <div
          className="overflow-hidden rounded-[12px] border border-[#E6E6E6] bg-white"
          style={{
            boxShadow:
              "0 1px 2px rgba(0, 0, 0, 0.04), 0 10px 30px rgba(0, 0, 0, 0.09)",
          }}
        >
          <Link
            href={`/${person.slug}`}
            tabIndex={expanded ? 0 : -1}
            onClick={(event) => event.stopPropagation()}
            className="flex items-center justify-between border-b border-[#EFEFEF] px-[12px] py-[10px] transition-colors hover:bg-[#FAFAFA]"
          >
            <span className="inline-flex items-center gap-[6px]">
              <LightScoreRing score={rounded} size={15} />
              <span className="text-[13.5px] font-semibold leading-[18px] text-[#1C1C1C] tabular-nums">
                {rounded}
              </span>
            </span>
            <span className="inline-flex items-center gap-[2px] text-[12px] leading-[16px] text-[#6B6B6B] tabular-nums">
              <span>{person.nResolved} claims</span>
              <ChevronRightSmall size={12} color="#8A8A8A" strokeWidth={1.4} />
            </span>
          </Link>
          <div className="flex flex-col gap-[6px] px-[12px] pt-[8px] pb-[10px]">
            {person.subScores.map((item) => (
              <div
                key={item.label}
                className="flex items-center justify-between text-[12.5px] leading-[18px]"
              >
                <span className="text-[#6B6B6B]">{item.label}</span>
                <span
                  className="font-medium tabular-nums"
                  style={{ color: subScoreColor(item.score) }}
                >
                  {item.score}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </span>
  );
}

function PostAvatar({
  src,
  name,
  size,
}: {
  src: string | null;
  name: string;
  size: number;
}) {
  return (
    <span
      className="shrink-0 overflow-hidden rounded-full border border-black/[0.08] bg-[#F3F4F6]"
      style={{ width: size, height: size }}
    >
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={name} className="h-full w-full object-cover" />
      ) : (
        <span className="flex h-full w-full items-center justify-center text-[11px] font-medium text-[#6B6B6B]">
          {name.slice(0, 2).toUpperCase()}
        </span>
      )}
    </span>
  );
}

export function TimelineFeed({
  people,
  selectedSlug,
  onSelectSlug,
  platform,
  onSelectPlatform,
}: TimelineFeedProps) {
  const router = useRouter();
  const tabRefs = useRef<Record<TimelinePlatform, HTMLButtonElement | null>>({
    x: null,
    linkedin: null,
    bluesky: null,
  });
  const [thumbStyle, setThumbStyle] = useState<{
    left: number;
    width: number;
    ready: boolean;
  }>({ left: 3, width: 40, ready: false });

  const hoverIntentTimerRef = useRef<number | null>(null);

  useLayoutEffect(() => {
    const btn = tabRefs.current[platform];
    if (!btn) return;
    setThumbStyle({
      left: btn.offsetLeft,
      width: btn.offsetWidth,
      ready: true,
    });
  }, [platform]);

  useEffect(() => {
    return () => {
      if (hoverIntentTimerRef.current !== null) {
        window.clearTimeout(hoverIntentTimerRef.current);
      }
    };
  }, []);

  // Gentle hover-intent activation (45ms) so sweeping across posts feels calm and never twitchy
  function scheduleHoverSelect(slug: string) {
    if (hoverIntentTimerRef.current !== null) {
      window.clearTimeout(hoverIntentTimerRef.current);
    }
    if (slug === selectedSlug) return;
    hoverIntentTimerRef.current = window.setTimeout(() => {
      hoverIntentTimerRef.current = null;
      onSelectSlug(slug);
    }, 45);
  }

  function immediateSelect(slug: string) {
    if (hoverIntentTimerRef.current !== null) {
      window.clearTimeout(hoverIntentTimerRef.current);
      hoverIntentTimerRef.current = null;
    }
    onSelectSlug(slug);
  }

  const bySlug = new Map(people.map((p) => [p.slug, p]));

  // Fixed, stable card order per platform (all 4 visible, never scrolls or reorders)
  const orderedForX = people;
  const orderedForBluesky = [
    bySlug.get("warren-buffett"),
    bySlug.get("dario-amodei"),
    bySlug.get("elon-musk"),
    bySlug.get("nassim-taleb"),
  ].filter((p): p is TimelinePerson => Boolean(p));

  const orderedForLinkedIn = [
    bySlug.get("warren-buffett"),
    bySlug.get("elon-musk"),
    bySlug.get("dario-amodei"),
    bySlug.get("nassim-taleb"),
  ].filter((p): p is TimelinePerson => Boolean(p));

  return (
    <div className="flex w-full flex-col items-start gap-[12px] min-[1088px]:w-[584px]">
      {/* Platform switcher with smooth sliding active thumb */}
      <div
        role="tablist"
        aria-label="Preview platform"
        className="relative inline-flex items-center gap-[2px] rounded-full border border-[#EAEAEA] bg-[#F4F4F4] p-[3px]"
      >
        {/* Sliding white active pill */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-[3px] bottom-[3px] rounded-full bg-white shadow-[0_1px_2px_rgba(0,0,0,0.06)]"
          style={{
            left: `${thumbStyle.left}px`,
            width: `${thumbStyle.width}px`,
            transitionProperty: thumbStyle.ready ? "left, width" : "none",
            transitionDuration: "260ms",
            transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
          }}
        />

        <button
          ref={(el) => {
            tabRefs.current.x = el;
          }}
          type="button"
          role="tab"
          aria-selected={platform === "x"}
          aria-label="X"
          onClick={() => onSelectPlatform("x")}
          className={`relative z-10 inline-flex h-[28px] cursor-pointer items-center justify-center rounded-full px-[14px] transition-colors duration-200 ${
            platform === "x"
              ? "text-[#1C1C1C]"
              : "text-[#6B6B6B] hover:text-[#1C1C1C]"
          }`}
        >
          <XPlatformIcon size={12} color="currentColor" />
        </button>

        <button
          ref={(el) => {
            tabRefs.current.linkedin = el;
          }}
          type="button"
          role="tab"
          aria-selected={platform === "linkedin"}
          onClick={() => onSelectPlatform("linkedin")}
          className={`relative z-10 inline-flex h-[28px] cursor-pointer items-center gap-[6px] rounded-full px-[12px] text-[13px] font-[450] leading-[16px] transition-colors duration-200 ${
            platform === "linkedin"
              ? "text-[#1C1C1C]"
              : "text-[#6B6B6B] hover:text-[#1C1C1C]"
          }`}
        >
          <LinkedInPlatformIcon size={12} color="currentColor" />
          <span>LinkedIn</span>
        </button>

        <button
          ref={(el) => {
            tabRefs.current.bluesky = el;
          }}
          type="button"
          role="tab"
          aria-selected={platform === "bluesky"}
          onClick={() => onSelectPlatform("bluesky")}
          className={`relative z-10 inline-flex h-[28px] cursor-pointer items-center gap-[6px] rounded-full px-[12px] text-[13px] font-[450] leading-[16px] transition-colors duration-200 ${
            platform === "bluesky"
              ? "text-[#1C1C1C]"
              : "text-[#6B6B6B] hover:text-[#1C1C1C]"
          }`}
        >
          <BlueskyPlatformIcon size={13} color="currentColor" />
          <span>Bluesky</span>
        </button>
      </div>

      {/* Feed tray — 584x548 exact r6-fixed spec */}
      <div className="h-[548px] w-full rounded-[18px] border border-[#EFEFEF] bg-[#FAFAFA] p-[4px]">
        <div
          className="relative flex h-full w-full flex-col overflow-hidden rounded-[14px] border border-[#E8E8E8] transition-colors duration-300"
          style={{
            backgroundColor: platform === "linkedin" ? "#F4F2EE" : "#FFFFFF",
          }}
        >
          {platform === "x" && (
            <div
              key="x"
              className="opencred-feed-enter flex h-full w-full flex-col"
            >
              {/* X Tab bar */}
              <div className="flex h-[44px] shrink-0 border-b border-[#EFEFEF]">
                <div className="flex flex-1 flex-col items-center justify-end">
                  <span className="pb-[10px] text-[14px] font-semibold leading-[20px] text-[#1C1C1C]">
                    For you
                  </span>
                  <span className="h-[2.5px] w-[52px] rounded-[2px] bg-[#1D9BF0]" />
                </div>
                <div className="flex flex-1 flex-col items-center justify-end">
                  <span className="pb-[12.5px] text-[14px] leading-[20px] text-[#737373]">
                    Following
                  </span>
                </div>
              </div>

              {/* X Posts */}
              <div className="flex flex-1 flex-col">
                {orderedForX.map((person, idx) => {
                  const selected = person.slug === selectedSlug;
                  return (
                    <div
                      key={person.slug}
                      onMouseEnter={() => scheduleHoverSelect(person.slug)}
                      onClick={() => immediateSelect(person.slug)}
                      className={`flex cursor-pointer gap-[12px] border-b border-[#EFEFEF] px-[18px] py-[13px] transition-colors duration-150 ${
                        selected ? "bg-[#FAFAFA]/55" : "hover:bg-[#FAFAFA]/40"
                      }`}
                    >
                      <PostAvatar
                        src={person.avatar}
                        name={person.name}
                        size={38}
                      />
                      <div className="flex min-w-0 flex-1 flex-col gap-[2px]">
                        <div className="flex h-[22px] items-center gap-[4px]">
                          <span className="truncate text-[14.5px] font-semibold leading-[20px] text-[#1C1C1C]">
                            {person.name}
                          </span>
                          <XVerifiedBadge size={16} />
                          <InlineScoreTrigger
                            person={person}
                            expanded={selected}
                            placement={idx === 0 ? "below" : "above"}
                            onActivate={() => immediateSelect(person.slug)}
                            onNavigate={() => router.push(`/${person.slug}`)}
                          />
                          <span className="truncate pl-[3px] text-[14px] leading-[20px] text-[#737373]">
                            @{person.xHandle} · {person.xPost.date}
                          </span>
                        </div>

                        <p className="text-[14.5px] leading-[21px] text-[#1C1C1C]">
                          {person.xPost.body}
                        </p>

                        <div className="flex items-center justify-between pt-[8px] pr-[24px] text-[12.5px] leading-[16px] text-[#8A8A8A]">
                          <span className="inline-flex items-center gap-[6px]">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
                              <path
                                d="M4 11.5a7.5 7.5 0 0 1 7.5-7h1a7.5 7.5 0 0 1 0 14H11l-5 3v-3.8A7 7 0 0 1 4 11.5z"
                                stroke="#8A8A8A"
                                strokeWidth="1.8"
                                strokeLinejoin="round"
                              />
                            </svg>
                            <span className="tabular-nums">{person.xPost.replies}</span>
                          </span>
                          <span className="inline-flex items-center gap-[6px]">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
                              <path
                                d="M7 4L3.5 7.5 7 11M3.5 7.5H16a4 4 0 0 1 4 4V13M17 20l3.5-3.5L17 13M20.5 16.5H8a4 4 0 0 1-4-4V11"
                                stroke="#8A8A8A"
                                strokeWidth="1.8"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              />
                            </svg>
                            <span className="tabular-nums">{person.xPost.reposts}</span>
                          </span>
                          <span className="inline-flex items-center gap-[6px]">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
                              <path
                                d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20z"
                                stroke="#8A8A8A"
                                strokeWidth="1.8"
                                strokeLinejoin="round"
                              />
                            </svg>
                            <span className="tabular-nums">{person.xPost.likes}</span>
                          </span>
                          <span className="inline-flex items-center gap-[6px]">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
                              <path
                                d="M5 20V13M10 20V8M15 20V11M20 20V4"
                                stroke="#8A8A8A"
                                strokeWidth="1.8"
                                strokeLinecap="round"
                              />
                            </svg>
                            <span className="tabular-nums">{person.xPost.views}</span>
                          </span>
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
                            <path
                              d="M6.5 3.5h11v17L12 16.5l-5.5 4z"
                              stroke="#8A8A8A"
                              strokeWidth="1.8"
                              strokeLinejoin="round"
                            />
                          </svg>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div
                className="pointer-events-none absolute inset-x-0 bottom-0 h-[44px]"
                style={{
                  backgroundImage:
                    "linear-gradient(180deg, rgba(255,255,255,0) 0%, #FFFFFF 100%)",
                }}
              />
            </div>
          )}

          {platform === "linkedin" && (
            <div
              key="linkedin"
              className="opencred-feed-enter relative flex h-full w-full flex-col overflow-hidden"
            >
              <div className="flex flex-1 flex-col gap-[5px] overflow-hidden p-[7px]">
                {orderedForLinkedIn.map((person, idx) => {
                  const selected = person.slug === selectedSlug;
                  return (
                    <div
                      key={person.slug}
                      onMouseEnter={() => scheduleHoverSelect(person.slug)}
                      onClick={() => immediateSelect(person.slug)}
                      className={`flex shrink-0 cursor-pointer flex-col rounded-[10px] border bg-white px-[14px] pt-[8px] pb-[2px] transition-colors duration-150 ${
                        selected ? "border-[#D6D3CD]" : "border-[#E5E3DF]"
                      }`}
                    >
                      <div className="flex items-start gap-[8px]">
                        <PostAvatar
                          src={person.avatar}
                          name={person.name}
                          size={38}
                        />
                        <div className="flex min-w-0 flex-1 flex-col">
                          <div className="flex h-[20px] items-center gap-[5px]">
                            <span className="truncate text-[13.5px] font-semibold leading-[18px] text-[#1C1C1C]">
                              {person.name}
                            </span>
                            <InlineScoreTrigger
                              person={person}
                              expanded={selected}
                              placement={idx === 0 ? "below" : "above"}
                              onActivate={() => immediateSelect(person.slug)}
                              onNavigate={() => router.push(`/${person.slug}`)}
                            />
                            <span className="pl-[2px] text-[12px] leading-[16px] text-[#6B6B6B]">
                              • {person.linkedinDegree}
                            </span>
                          </div>
                          <div className="truncate text-[11.5px] leading-[15px] text-[#6B6B6B]">
                            {person.linkedinHeadline}
                          </div>
                          <div className="flex h-[14px] items-center gap-[4px] text-[11px] leading-[14px] text-[#8A8A8A]">
                            <span>{person.linkedinPost.age} •</span>
                            <svg width="10" height="10" viewBox="0 0 16 16" fill="none">
                              <circle
                                cx="8"
                                cy="8"
                                r="6.5"
                                stroke="#8A8A8A"
                                strokeWidth="1.4"
                              />
                              <path
                                d="M1.5 8h13M8 1.5c2 2 2.8 4.2 2.8 6.5S10 12.5 8 14.5C6 12.5 5.2 10.3 5.2 8S6 3.5 8 1.5z"
                                stroke="#8A8A8A"
                                strokeWidth="1.2"
                              />
                            </svg>
                          </div>
                        </div>
                      </div>

                      <p className="pt-[6px] text-[13px] leading-[18px] text-[#1C1C1C]">
                        {person.linkedinPost.body}
                      </p>

                      <div className="flex items-center justify-between pt-[4px] text-[11.5px] font-medium leading-[16px] text-[#6B6B6B]">
                        <span className="flex h-[28px] flex-1 items-center justify-center gap-[5px]">
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none">
                            <path
                              d="M7 10v10H4V10h3zm0 0l4-7c1.5 0 2.5 1 2.2 2.6L12.6 9H19a2 2 0 0 1 2 2.3l-1.2 7A2 2 0 0 1 17.8 20H7"
                              stroke="#6B6B6B"
                              strokeWidth="1.7"
                              strokeLinejoin="round"
                            />
                          </svg>
                          <span>Like</span>
                        </span>
                        <span className="flex h-[28px] flex-1 items-center justify-center gap-[5px]">
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none">
                            <path
                              d="M4 5h16v11H9l-5 4V5z"
                              stroke="#6B6B6B"
                              strokeWidth="1.7"
                              strokeLinejoin="round"
                            />
                          </svg>
                          <span>Comment</span>
                        </span>
                        <span className="flex h-[28px] flex-1 items-center justify-center gap-[5px]">
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none">
                            <path
                              d="M7 4L3.5 7.5 7 11M3.5 7.5H16a4 4 0 0 1 4 4V13M17 20l3.5-3.5L17 13M20.5 16.5H8a4 4 0 0 1-4-4V11"
                              stroke="#6B6B6B"
                              strokeWidth="1.7"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                          </svg>
                          <span>Repost</span>
                        </span>
                        <span className="flex h-[28px] flex-1 items-center justify-center gap-[5px]">
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none">
                            <path
                              d="M21 3L3 10.5l7 2.5 2.5 7L21 3zM10 13l5-5"
                              stroke="#6B6B6B"
                              strokeWidth="1.7"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                          </svg>
                          <span>Send</span>
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div
                className="pointer-events-none absolute inset-x-0 bottom-0 h-[16px]"
                style={{
                  backgroundImage:
                    "linear-gradient(180deg, rgba(244,242,238,0) 0%, #F4F2EE 100%)",
                }}
              />
            </div>
          )}

          {platform === "bluesky" && (
            <div
              key="bluesky"
              className="opencred-feed-enter flex h-full w-full flex-col"
            >
              {/* Bluesky Tab bar */}
              <div className="flex h-[44px] shrink-0 border-b border-[#E8EDF2]">
                <div className="flex flex-1 flex-col items-center justify-end">
                  <span className="pb-[12.5px] text-[14px] leading-[20px] text-[#737373]">
                    Discover
                  </span>
                </div>
                <div className="flex flex-1 flex-col items-center justify-end">
                  <span className="pb-[10px] text-[14px] font-semibold leading-[20px] text-[#1C1C1C]">
                    Following
                  </span>
                  <span className="h-[2.5px] w-[64px] rounded-[2px] bg-[#0085FF]" />
                </div>
              </div>

              {/* Bluesky Posts */}
              <div className="flex flex-1 flex-col">
                {orderedForBluesky.map((person, idx) => {
                  const selected = person.slug === selectedSlug;
                  return (
                    <div
                      key={person.slug}
                      onMouseEnter={() => scheduleHoverSelect(person.slug)}
                      onClick={() => immediateSelect(person.slug)}
                      className={`flex cursor-pointer gap-[10px] border-b border-[#E8EDF2] px-[16px] py-[12px] transition-colors duration-150 ${
                        selected ? "bg-[#FAFAFA]/55" : "hover:bg-[#FAFAFA]/40"
                      }`}
                    >
                      <PostAvatar
                        src={person.avatar}
                        name={person.name}
                        size={38}
                      />
                      <div className="flex min-w-0 flex-1 flex-col gap-[2px]">
                        <div className="flex h-[22px] items-center gap-[5px]">
                          <span className="truncate text-[14px] font-semibold leading-[20px] text-[#1C1C1C]">
                            {person.name}
                          </span>
                          <InlineScoreTrigger
                            person={person}
                            expanded={selected}
                            placement={idx === 0 ? "below" : "above"}
                            onActivate={() => immediateSelect(person.slug)}
                            onNavigate={() => router.push(`/${person.slug}`)}
                          />
                          <span className="truncate pl-[2px] text-[13px] leading-[20px] text-[#6B6B6B]">
                            @{person.bskyHandle} · {person.blueskyPost.date}
                          </span>
                        </div>

                        <p className="text-[14.5px] leading-[20px] text-[#1C1C1C]">
                          {person.blueskyPost.body}
                        </p>

                        <div className="flex items-center justify-between pt-[8px] pr-[40px] text-[12.5px] leading-[16px] text-[#6B6B6B]">
                          <span className="inline-flex items-center gap-[5px]">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
                              <path
                                d="M4 11.5a7.5 7.5 0 0 1 7.5-7h1a7.5 7.5 0 0 1 0 14H11l-5 3v-3.8A7 7 0 0 1 4 11.5z"
                                stroke="#6B6B6B"
                                strokeWidth="1.8"
                                strokeLinejoin="round"
                              />
                            </svg>
                            <span className="tabular-nums">
                              {person.blueskyPost.replies}
                            </span>
                          </span>
                          <span className="inline-flex items-center gap-[5px]">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
                              <path
                                d="M7 4L3.5 7.5 7 11M3.5 7.5H16a4 4 0 0 1 4 4V13M17 20l3.5-3.5L17 13M20.5 16.5H8a4 4 0 0 1-4-4V11"
                                stroke="#6B6B6B"
                                strokeWidth="1.8"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              />
                            </svg>
                            <span className="tabular-nums">
                              {person.blueskyPost.reposts}
                            </span>
                          </span>
                          <span className="inline-flex items-center gap-[5px]">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
                              <path
                                d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20z"
                                stroke="#6B6B6B"
                                strokeWidth="1.8"
                                strokeLinejoin="round"
                              />
                            </svg>
                            <span className="tabular-nums">
                              {person.blueskyPost.likes}
                            </span>
                          </span>
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
                            <circle cx="6" cy="12" r="1.4" fill="#6B6B6B" />
                            <circle cx="12" cy="12" r="1.4" fill="#6B6B6B" />
                            <circle cx="18" cy="12" r="1.4" fill="#6B6B6B" />
                          </svg>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div
                className="pointer-events-none absolute inset-x-0 bottom-0 h-[28px]"
                style={{
                  backgroundImage:
                    "linear-gradient(180deg, rgba(255,255,255,0) 0%, #FFFFFF 100%)",
                }}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
