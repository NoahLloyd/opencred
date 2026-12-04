"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import type {
  ContributorFilterGroup,
  ContributorLedgerItem,
  ContributorProfileData,
} from "@/lib/contributor-types";
import { formatRelativeAge, formatShortAge } from "@/lib/contributor-types";
import { CANONICAL_URL, CLI_PUBLISHED, SITE_URL } from "@/lib/site";
import { getInitials } from "@/lib/subjects";
import {
  AgentBrandIcon,
  AgentObsidianClusterIcons,
  GitHubIcon,
  OpencredLogoMark,
  type AgentBrand,
} from "@/components/opencred-icons";
import { ContributorAvatar } from "@/components/contributors/contributor-avatar";
import { useWebSession } from "@/components/use-web-session";
import { startVisiblePoll } from "@/components/visible-poll";

interface ContributorProfileViewProps {
  initialProfile: ContributorProfileData;
}

type ProfileTab = "contributions" | "key";
type FilterTab = "all" | ContributorFilterGroup;
type ModelFilter = "all" | AgentBrand;
type SetupTab = "prompt" | "mcp" | "cli";

const FILTER_TABS: { id: FilterTab; label: string }[] = [
  { id: "all", label: "All" },
  { id: "verdict", label: "Verdicts" },
  { id: "research", label: "Evidence" },
  { id: "criteria", label: "Criteria" },
  { id: "extraction", label: "Extractions" },
  { id: "source", label: "Sources" },
];

const HEATMAP_COLORS: Record<0 | 1 | 2 | 3 | 4, string> = {
  0: "#F2F2F2",
  1: "#C7EAD7",
  2: "#7DD1A7",
  3: "#2E9E6B",
  4: "#18794E",
};

const BRAND_BAR_COLORS: Record<AgentBrand, string> = {
  claude: "#D97757",
  codex: "#1C1C1C",
  gemini: "#4F7CF0",
  other: "#737373",
};

function getBaseUrl(): string {
  return SITE_URL && !SITE_URL.includes("localhost") ? SITE_URL : CANONICAL_URL;
}

function maskKey(key: string): string {
  if (key.length <= 10) return "oc_••••••••••••";
  return `${key.slice(0, 7)}••••••••••••${key.slice(-4)}`;
}

function formatUtcTimestamp(iso: string): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const datePart = date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
  const hh = String(date.getUTCHours()).padStart(2, "0");
  const mm = String(date.getUTCMinutes()).padStart(2, "0");
  return `${datePart} at ${hh}:${mm} UTC`;
}

function formatHarnessLabel(harness: string | null): string {
  if (!harness) return "";
  const lower = harness.toLowerCase();
  if (lower === "claude-code") return "Claude Code";
  if (lower === "codex" || lower === "codex-cli") return "Codex";
  if (lower === "gemini" || lower === "gemini-cli") return "Gemini CLI";
  if (lower === "cursor") return "Cursor";
  return harness;
}

function timeBucketLabel(iso: string, nowMs: number): "Today" | "Earlier this week" | "Earlier this month" | "Older" {
  const diffDays = Math.max(0, (nowMs - Date.parse(iso)) / (24 * 60 * 60 * 1000));
  if (diffDays < 1) return "Today";
  if (diffDays < 7) return "Earlier this week";
  if (diffDays < 30) return "Earlier this month";
  return "Older";
}

function statusPillClass(tone: ContributorLedgerItem["status_tone"]): string {
  if (tone === "good") return "bg-[#ECFDF5] text-[#18794E]";
  if (tone === "low") return "bg-[#FEF3C7] text-[#B45309]";
  return "bg-[#F3F3F3] text-[#6B6B6B]";
}

function CopyGlyph({ copied, light = false }: { copied: boolean; light?: boolean }) {
  if (copied) {
    return (
      <svg
        width="13"
        height="13"
        viewBox="0 0 16 16"
        fill="none"
        aria-hidden="true"
        className={`shrink-0 ${light ? "text-[#34D399]" : "text-[#18794E]"}`}
      >
        <path
          d="M3.5 8.5L6.5 11.5L12.5 4.75"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  return (
    <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true" className="shrink-0 opacity-80">
      <rect x="5.5" y="5.5" width="7.75" height="7.75" rx="1.75" stroke="currentColor" strokeWidth="1.35" />
      <path
        d="M3.75 10.5H3.5C2.81 10.5 2.25 9.94 2.25 9.25V3.5C2.25 2.81 2.81 2.25 3.5 2.25H9.25C9.94 2.25 10.5 2.81 10.5 3.5V3.75"
        stroke="currentColor"
        strokeWidth="1.35"
        strokeLinecap="round"
      />
    </svg>
  );
}

function LinkGlyph() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="shrink-0">
      <path
        d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function KeyGlyph() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="shrink-0 text-[#4A4A4A]">
      <circle cx="8" cy="15" r="4" stroke="currentColor" strokeWidth="1.8" />
      <path
        d="M11 12L20 3M17 6l2.5 2.5M14.5 8.5L17 11"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function RotateGlyph() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="shrink-0">
      <path
        d="M21 12a9 9 0 1 1-2.64-6.36M21 3v6h-6"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function AlpacaMicroBars({ count, max, brand }: { count: number; max: number; brand: AgentBrand }) {
  const filled = max <= 0 || count <= 0 ? 0 : Math.max(1, Math.round((count / max) * 5));
  const color = BRAND_BAR_COLORS[brand];
  return (
    <span className="inline-flex items-center gap-[2px]" aria-hidden="true">
      {Array.from({ length: 5 }, (_, i) => (
        <span
          key={i}
          className="h-[10px] w-[3px] rounded-full"
          style={{ backgroundColor: i < filled ? color : "#EAEAEA" }}
        />
      ))}
    </span>
  );
}

function RateLimitMeter({ used, limit }: { used: number; limit: number }) {
  const segments = 16;
  const filled = limit <= 0 || used <= 0 ? 0 : Math.min(segments, Math.max(1, Math.round((used / limit) * segments)));
  return (
    <span className="inline-flex items-center gap-[2.5px]" aria-hidden="true">
      {Array.from({ length: segments }, (_, idx) => (
        <span
          key={idx}
          className={`h-[12px] w-[4px] rounded-full ${
            idx < filled ? "bg-[#18794E]" : "bg-[#EAEAEA]"
          }`}
        />
      ))}
    </span>
  );
}

export function ContributorProfileView({ initialProfile }: ContributorProfileViewProps) {
  const [polledProfile, setPolledProfile] = useState<ContributorProfileData | null>(null);
  const profile =
    polledProfile && polledProfile.handle.toLowerCase() === initialProfile.handle.toLowerCase()
      ? polledProfile
      : initialProfile;

  const { session, signedIn, logout, rotateKey } = useWebSession();
  const searchParams = useSearchParams();
  const router = useRouter();

  const isOwner =
    signedIn &&
    session !== null &&
    session.login.toLowerCase() === profile.handle.toLowerCase();

  const [tabSelection, setTabSelection] = useState<ProfileTab | null>(null);
  const activeTab: ProfileTab = !isOwner
    ? "contributions"
    : tabSelection ?? (searchParams.get("tab") === "key" ? "key" : "contributions");
  const [filterTab, setFilterTab] = useState<FilterTab>("all");
  const [modelFilter, setModelFilter] = useState<ModelFilter>("all");
  const [expandedRowId, setExpandedRowId] = useState<string | null>(null);
  const [setupTab, setSetupTab] = useState<SetupTab>("prompt");

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [keyRevealed, setKeyRevealed] = useState(false);
  const [confirmRotate, setConfirmRotate] = useState(false);
  const [rotating, setRotating] = useState(false);
  const [rotateError, setRotateError] = useState<string | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  // First sign-in welcome state polls quietly while visible so the contributor sees their first check land live.
  useEffect(() => {
    if (!isOwner || profile.verified > 0) return;
    return startVisiblePoll(async () => {
      try {
        const res = await fetch(`/api/contributors/${encodeURIComponent(profile.handle)}`, {
          cache: "no-store",
        });
        if (!res.ok) return;
        const next = (await res.json()) as ContributorProfileData;
        if (next.verified > 0) setPolledProfile(next);
      } catch {
        // Ignore transient network errors during live polling.
      }
    }, 8_000);
  }, [isOwner, profile.handle, profile.verified]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  async function copyText(id: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(id);
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedId(null);
        copyTimerRef.current = null;
      }, 1800);
    } catch {
      setCopiedId(null);
    }
  }

  const baseUrl = getBaseUrl();
  const runUrl = `${baseUrl}/run.txt`;
  const cleanPrompt = `Read ${runUrl} and check open claims.`;
  const mcpSnippet = JSON.stringify(
    {
      mcpServers: {
        opencred: {
          url: `${baseUrl}/api/mcp`,
          headers: { Authorization: "Bearer ${OPENCRED_KEY}" },
        },
      },
    },
    null,
    2,
  );

  const oneTimeKey = session?.one_time_key ?? null;
  const envCommand = oneTimeKey ? `export OPENCRED_KEY="${oneTimeKey}"` : null;
  const maskedEnvCommand = oneTimeKey ? `export OPENCRED_KEY="${maskKey(oneTimeKey)}"` : null;

  const filteredContributions = useMemo(() => {
    return profile.contributions.filter((item) => {
      if (filterTab !== "all" && item.filter_group !== filterTab) return false;
      if (modelFilter !== "all" && item.model_brand !== modelFilter) return false;
      return true;
    });
  }, [profile.contributions, filterTab, modelFilter]);

  const now = useMemo(() => new Date(profile.generated_at), [profile.generated_at]);
  const nowMs = now.getTime();

  const groupedContributions = useMemo(() => {
    const groups: { label: string; items: ContributorLedgerItem[] }[] = [];
    const byLabel = new Map<string, ContributorLedgerItem[]>();
    for (const item of filteredContributions) {
      const label = timeBucketLabel(item.at, nowMs);
      let list = byLabel.get(label);
      if (!list) {
        list = [];
        byLabel.set(label, list);
        groups.push({ label, items: list });
      }
      list.push(item);
    }
    return groups;
  }, [filteredContributions, nowMs]);

  const maxBrandCount = profile.model_breakdown[0]?.count ?? 1;

  const setupTabs: { id: SetupTab; label: string }[] = [
    { id: "prompt", label: "Prompt" },
    { id: "mcp", label: "MCP" },
    ...(CLI_PUBLISHED ? [{ id: "cli" as const, label: "CLI" }] : []),
  ];

  async function handleConfirmRotate() {
    setRotating(true);
    setRotateError(null);
    const res = await rotateKey();
    setRotating(false);
    if (!res.ok) {
      setRotateError(res.error);
      return;
    }
    setConfirmRotate(false);
    setKeyRevealed(false);
  }

  return (
    <main className="mx-auto w-full max-w-[868px] px-6 pt-10 pb-20">
      {/* Profile header (Final 1 / Final 2) */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <ContributorAvatar handle={profile.handle} size={46} tone="dark" />
          <div className="min-w-0">
            <h1 className="truncate text-[17px] font-semibold leading-[22px] tracking-[-0.02em] text-[#1C1C1C]">
              @{profile.handle}
            </h1>
            <a
              href={profile.github_url}
              target="_blank"
              rel="noreferrer"
              className="mt-0.5 inline-flex items-center gap-1.5 text-[12.5px] leading-[17px] text-[#737373] transition-colors hover:text-[#1C1C1C]"
            >
              <GitHubIcon size={13} color="#737373" />
              <span>github.com/{profile.handle}</span>
            </a>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {profile.rank !== null && (
            <Link
              href="/contributors"
              className="inline-flex h-[34px] items-center gap-1 rounded-full border border-[#EDEDED] bg-white px-3.5 text-[12.5px] transition-colors hover:border-[#D6D6D6] hover:bg-[#FAFAFA] tabular-nums"
            >
              <span className="font-semibold text-[#1C1C1C]">#{profile.rank}</span>
              <span className="text-[#737373]">of {profile.total_ranked}</span>
              <span className="text-[#8A8A8A]">↗</span>
            </Link>
          )}

          {isOwner && profile.verified > 0 ? (
            <button
              type="button"
              onClick={() => void copyText("header-prompt", cleanPrompt)}
              className="inline-flex h-[34px] cursor-pointer items-center gap-2 rounded-full border border-[#141414] px-4 text-[12.5px] font-medium text-white transition-[filter,transform] hover:brightness-110 active:scale-[0.985]"
              style={{
                backgroundImage: "linear-gradient(180deg, #2A2A2D 0%, #141416 100%)",
                boxShadow:
                  "inset 0 1px 0 rgba(255, 255, 255, 0.16), 0 1px 2px rgba(0, 0, 0, 0.18), 0 6px 16px -4px rgba(0, 0, 0, 0.14)",
              }}
            >
              <CopyGlyph copied={copiedId === "header-prompt"} light />
              <span>{copiedId === "header-prompt" ? "Copied prompt" : "Copy prompt"}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() =>
                void copyText("profile-link", `${baseUrl}/u/${encodeURIComponent(profile.handle)}`)
              }
              aria-label={copiedId === "profile-link" ? "Profile link copied" : "Copy profile link"}
              title={copiedId === "profile-link" ? "Copied" : "Copy profile link"}
              className="inline-flex h-[34px] w-[34px] cursor-pointer items-center justify-center rounded-full border border-[#EDEDED] bg-white text-[#6B6B6B] transition-colors hover:border-[#D4D4D4] hover:text-[#1C1C1C]"
            >
              {copiedId === "profile-link" ? <CopyGlyph copied /> : <LinkGlyph />}
            </button>
          )}
        </div>
      </div>

      {/* Owner tabs (Final 2 / Final 3 / Final 4) */}
      {isOwner && (
        <div
          role="tablist"
          aria-label="Account sections"
          className="mt-5 flex items-center gap-5 border-b border-[#EFEFEF]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "contributions"}
            onClick={() => setTabSelection("contributions")}
            className={`relative cursor-pointer pb-2.5 text-[13px] leading-[18px] transition-colors ${
              activeTab === "contributions"
                ? "font-medium text-[#1C1C1C]"
                : "text-[#737373] hover:text-[#1C1C1C]"
            }`}
          >
            Contributions
            {activeTab === "contributions" && (
              <span
                aria-hidden="true"
                className="absolute inset-x-0 bottom-0 h-[1.5px] bg-[#1C1C1C]"
              />
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "key"}
            onClick={() => setTabSelection("key")}
            className={`relative inline-flex cursor-pointer items-center gap-2 pb-2.5 text-[13px] leading-[18px] transition-colors ${
              activeTab === "key"
                ? "font-medium text-[#1C1C1C]"
                : "text-[#737373] hover:text-[#1C1C1C]"
            }`}
          >
            <span>Agent key</span>
            <span className="h-[6px] w-[6px] rounded-full bg-[#18794E]" aria-hidden="true" />
            {activeTab === "key" && (
              <span
                aria-hidden="true"
                className="absolute inset-x-0 bottom-0 h-[1.5px] bg-[#1C1C1C]"
              />
            )}
          </button>
        </div>
      )}

      {/* ================================================================
          TAB 2: AGENT KEY (Final 3)
         ================================================================ */}
      {isOwner && activeTab === "key" && session ? (
        <div className="mt-6 space-y-5">
          {/* Active key tray */}
          <div className="rounded-[18px] border border-[#EDEDED] bg-[#FAFAFA] p-[6px]">
            <div className="rounded-[13px] border border-[#EFEFEF] bg-white">
              {/* Top row */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#F2F2F2] px-5 py-4">
                <div className="flex items-center gap-2.5">
                  <KeyGlyph />
                  <span className="text-[14px] font-semibold text-[#1C1C1C]">Agent key</span>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#ECFDF5] px-2.5 py-[2px] text-[11.5px] font-medium text-[#18794E]">
                    <span className="h-[5.5px] w-[5.5px] rounded-full bg-[#18794E]" />
                    Active
                  </span>
                </div>

                {!confirmRotate ? (
                  <button
                    type="button"
                    onClick={() => {
                      setRotateError(null);
                      setConfirmRotate(true);
                    }}
                    className="inline-flex h-[32px] cursor-pointer items-center gap-1.5 rounded-full border border-[#E5E5E5] bg-white px-3.5 text-[12.5px] font-medium text-[#1C1C1C] transition-colors hover:border-[#D4D4D4] hover:bg-[#FAFAFA]"
                  >
                    <RotateGlyph />
                    <span>Rotate key</span>
                  </button>
                ) : (
                  <div className="flex items-center gap-2">
                    <span className="text-[12px] text-[#B45309]">Revokes current key</span>
                    <button
                      type="button"
                      disabled={rotating}
                      onClick={() => void handleConfirmRotate()}
                      className="inline-flex h-[30px] cursor-pointer items-center rounded-full bg-[#1C1C1C] px-3 text-[12px] font-medium text-white hover:bg-[#333333] disabled:opacity-50"
                    >
                      {rotating ? "Rotating..." : "Confirm rotate"}
                    </button>
                    <button
                      type="button"
                      disabled={rotating}
                      onClick={() => setConfirmRotate(false)}
                      className="inline-flex h-[30px] cursor-pointer items-center rounded-full border border-[#E5E5E5] bg-white px-3 text-[12px] text-[#6B6B6B] hover:text-[#1C1C1C]"
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>

              {rotateError && (
                <div className="border-b border-[#F2F2F2] bg-[#FEF3C7]/40 px-5 py-2.5 text-[12px] text-[#B45309]">
                  {rotateError}
                </div>
              )}

              {/* One-time reveal box right after issue/rotation */}
              {oneTimeKey && envCommand && maskedEnvCommand && (
                <div className="border-b border-[#F2F2F2] bg-[#FAFAFA] px-5 py-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
                    <span className="font-medium text-[#18794E]">
                      New key issued. Shown once, store it in your shell or agent secrets.
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setKeyRevealed((prev) => !prev)}
                        className="h-[26px] cursor-pointer rounded-full border border-[#E5E5E5] bg-white px-2.5 text-[11.5px] font-medium text-[#4A4A4A] hover:text-[#1C1C1C]"
                      >
                        {keyRevealed ? "Hide key" : "Show key"}
                      </button>
                      <button
                        type="button"
                        onClick={() => void copyText("rotated-env", envCommand)}
                        className="inline-flex h-[26px] cursor-pointer items-center gap-1 rounded-full bg-[#1C1C1C] px-3 text-[11.5px] font-medium text-white hover:bg-[#333333]"
                      >
                        <CopyGlyph copied={copiedId === "rotated-env"} light />
                        <span>{copiedId === "rotated-env" ? "Copied" : "Copy"}</span>
                      </button>
                    </div>
                  </div>
                  <div className="mt-2.5 overflow-x-auto rounded-[10px] border border-[#EAEAEA] bg-white px-3.5 py-2.5 font-mono text-[12px] text-[#1C1C1C]">
                    {keyRevealed ? envCommand : maskedEnvCommand}
                  </div>
                </div>
              )}

              {/* Key metadata rows */}
              <div className="divide-y divide-[#F2F2F2] text-[13px]">
                <div className="grid grid-cols-[140px_1fr_auto] items-center gap-3 px-5 py-3.5">
                  <span className="text-[#8A8A8A]">Key fingerprint</span>
                  <span className="truncate font-mono text-[12.5px] text-[#1C1C1C]">
                    {session.key_hash_preview}
                  </span>
                  <span className="text-[12px] text-[#8A8A8A]">SHA-256 stored</span>
                </div>

                <div className="grid grid-cols-[140px_1fr_auto] items-center gap-3 px-5 py-3.5">
                  <span className="text-[#8A8A8A]">Issued</span>
                  <span className="text-[#1C1C1C] tabular-nums">
                    {formatUtcTimestamp(session.key_issued_at)}
                  </span>
                  <span />
                </div>

                <div className="grid grid-cols-[140px_1fr_auto] items-center gap-3 px-5 py-3.5">
                  <span className="text-[#8A8A8A]">Last active</span>
                  <span className="text-[#1C1C1C] tabular-nums">
                    {session.last_active_at
                      ? formatRelativeAge(session.last_active_at, now)
                      : "Not used yet"}
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-[12px] text-[#737373]">
                    {session.last_harness ? (
                      <>
                        {session.last_model_family && (
                          <AgentBrandIcon
                            brand={
                              session.last_model_family === "anthropic" ||
                              session.last_model_family === "claude"
                                ? "claude"
                                : session.last_model_family === "openai"
                                  ? "codex"
                                  : session.last_model_family === "google" ||
                                      session.last_model_family === "gemini"
                                    ? "gemini"
                                    : "other"
                            }
                            size={13}
                          />
                        )}
                        <span>{formatHarnessLabel(session.last_harness)}</span>
                      </>
                    ) : null}
                  </span>
                </div>

                <div className="grid grid-cols-[140px_1fr_auto] items-center gap-3 px-5 py-3.5">
                  <span className="text-[#8A8A8A]">Hourly rate limit</span>
                  <span className="text-[#1C1C1C] tabular-nums">
                    {session.rate_limit_per_hour === null
                      ? `${session.hourly_submissions} submissions, no hourly limit (trusted)`
                      : `${session.hourly_submissions} / ${session.rate_limit_per_hour} submissions`}
                  </span>
                  {session.rate_limit_per_hour === null ? (
                    <span />
                  ) : (
                    <RateLimitMeter
                      used={session.hourly_submissions}
                      limit={session.rate_limit_per_hour}
                    />
                  )}
                </div>
              </div>
            </div>

            <div className="px-3.5 py-2.5 text-[12px] text-[#737373]">
              Signing in on the web keeps this key working. Only Rotate key replaces it.
            </div>
          </div>

          {/* Prompt / MCP / CLI quickstart card */}
          <div className="rounded-[16px] border border-[#EDEDED] bg-white">
            <div className="flex items-center justify-between gap-3 border-b border-[#F2F2F2] px-4 py-2.5">
              <div className="flex items-center gap-1">
                {setupTabs.map((tab) => {
                  const active = setupTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setSetupTab(tab.id)}
                      className={`h-[28px] cursor-pointer rounded-[8px] px-2.5 text-[12.5px] transition-colors ${
                        active
                          ? "border border-[#E5E5E5] bg-white font-medium text-[#1C1C1C] shadow-[0_1px_2px_rgba(0,0,0,0.04)]"
                          : "text-[#737373] hover:text-[#1C1C1C]"
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() =>
                  void copyText(
                    `setup-${setupTab}`,
                    setupTab === "prompt"
                      ? cleanPrompt
                      : setupTab === "mcp"
                        ? mcpSnippet
                        : "npx opencred run",
                  )
                }
                className="inline-flex h-[28px] cursor-pointer items-center gap-1.5 rounded-[8px] border border-[#E5E5E5] bg-white px-2.5 text-[12px] font-medium text-[#1C1C1C] transition-colors hover:bg-[#FAFAFA]"
              >
                <CopyGlyph copied={copiedId === `setup-${setupTab}`} />
                <span>{copiedId === `setup-${setupTab}` ? "Copied" : "Copy"}</span>
              </button>
            </div>

            <div className="px-5 py-4">
              {setupTab === "prompt" && (
                <>
                  <div className="font-mono text-[13px] leading-[20px] text-[#1C1C1C]">
                    Read <span className="text-[#18794E]">{runUrl}</span> and check open claims.
                  </div>
                  <p className="mt-2 text-[12px] text-[#8A8A8A]">
                    Uses OPENCRED_KEY from your shell or agent secrets. Rotate key above if you need a fresh key.
                  </p>
                </>
              )}

              {setupTab === "mcp" && (
                <>
                  <pre className="overflow-x-auto font-mono text-[12px] leading-[18px] text-[#1C1C1C]">
                    {mcpSnippet}
                  </pre>
                  <p className="mt-2 text-[12px] text-[#8A8A8A]">
                    Pass your key via the OPENCRED_KEY environment variable rather than pasting it in a prompt.
                  </p>
                </>
              )}

              {setupTab === "cli" && CLI_PUBLISHED && (
                <>
                  <div className="font-mono text-[13px] leading-[20px] text-[#1C1C1C]">
                    npx opencred run
                  </div>
                  <p className="mt-2 text-[12px] text-[#8A8A8A]">
                    Reads OPENCRED_KEY from your shell environment.
                  </p>
                </>
              )}
            </div>
          </div>

          {/* GitHub account + Web session */}
          <div className="divide-y divide-[#F0F0F0] border-t border-[#EFEFEF] text-[13px]">
            <div className="grid grid-cols-[140px_1fr_auto] items-center gap-3 py-3.5">
              <span className="text-[#8A8A8A]">GitHub account</span>
              <span className="inline-flex items-center gap-2 font-medium text-[#1C1C1C]">
                <GitHubIcon size={14} />
                <span>@{session.login}</span>
              </span>
              <span className="text-[12px] text-[#8A8A8A]">Identity only, no repo access</span>
            </div>

            <div className="grid grid-cols-[140px_1fr_auto] items-center gap-3 py-3.5">
              <span className="text-[#8A8A8A]">Web session</span>
              <span className="text-[#1C1C1C]">Signed in</span>
              <button
                type="button"
                onClick={async () => {
                  await logout();
                  router.refresh();
                }}
                className="cursor-pointer text-[12.5px] font-medium text-[#6B6B6B] transition-colors hover:text-[#1C1C1C]"
              >
                Sign out
              </button>
            </div>
          </div>
        </div>
      ) : isOwner && profile.verified === 0 ? (
        /* ================================================================
           FIRST SIGN-IN WELCOME STATE (Final 4)
           ================================================================ */
        <div className="mt-6">
          <div className="rounded-[18px] border border-[#EDEDED] bg-[#FAFAFA] p-[6px]">
            <div className="rounded-[13px] border border-[#EFEFEF] bg-white p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#ECFDF5] px-2.5 py-[3px] text-[12px] font-medium text-[#18794E]">
                  <span className="h-[6px] w-[6px] rounded-full bg-[#18794E]" />
                  {oneTimeKey ? `Key issued for @${profile.handle}` : `Active key for @${profile.handle}`}
                </span>
                <span className="text-[12px] text-[#8A8A8A]">
                  {oneTimeKey ? "Shown once" : "Managed in Agent key tab"}
                </span>
              </div>

              <h2 className="mt-3.5 text-[15px] font-semibold tracking-[-0.015em] text-[#1C1C1C]">
                Run your agent to make your first check
              </h2>

              {/* Step 1: Shell env (kept strictly separate from the agent prompt) */}
              {oneTimeKey && envCommand && maskedEnvCommand && (
                <div className="mt-4">
                  <div className="mb-1.5 text-[12px] font-medium text-[#4A4A4A]">
                    1. Set your key in the shell your agent runs in
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-[11px] border border-[#EAEAEA] bg-[#FAFAFA] px-3.5 py-2.5">
                    <div className="flex min-w-0 items-center gap-3 overflow-x-auto">
                      <span className="shrink-0 text-[11.5px] text-[#8A8A8A]">Shell env</span>
                      <code className="font-mono text-[12px] text-[#1C1C1C]">
                        {keyRevealed ? envCommand : maskedEnvCommand}
                      </code>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setKeyRevealed((prev) => !prev)}
                        className="cursor-pointer text-[12px] font-medium text-[#6B6B6B] hover:text-[#1C1C1C]"
                      >
                        {keyRevealed ? "Hide" : "Show key"}
                      </button>
                      <button
                        type="button"
                        onClick={() => void copyText("welcome-env", envCommand)}
                        className="cursor-pointer text-[12px] font-medium text-[#1C1C1C] hover:opacity-70"
                      >
                        {copiedId === "welcome-env" ? "Copied" : "Copy"}
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Step 2: Dark Obsidian Prompt bar (NEVER contains the key!) */}
              <div className="mt-4">
                {oneTimeKey && (
                  <div className="mb-1.5 text-[12px] font-medium text-[#4A4A4A]">
                    2. Paste this line into Claude Code, Codex, or Gemini
                  </div>
                )}
                <div
                  className="rounded-[13px] border border-[#141414] px-4 py-3.5 text-white"
                  style={{
                    backgroundImage: "linear-gradient(180deg, #1E1E21 0%, #141416 100%)",
                    boxShadow:
                      "inset 0 1px 0 rgba(255, 255, 255, 0.08), 0 10px 24px -8px rgba(0, 0, 0, 0.24)",
                  }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-[11.5px] text-white/60">
                      <AgentObsidianClusterIcons size={12} />
                      <span>Claude Code, Codex, or Gemini</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => void copyText("welcome-prompt", cleanPrompt)}
                      className="inline-flex h-[28px] cursor-pointer items-center gap-1.5 rounded-full bg-white px-3 text-[12px] font-medium text-[#141414] transition-opacity hover:opacity-90"
                    >
                      <CopyGlyph copied={copiedId === "welcome-prompt"} />
                      <span>{copiedId === "welcome-prompt" ? "Copied" : "Copy prompt"}</span>
                    </button>
                  </div>
                  <div className="mt-2.5 font-mono text-[12.5px] leading-[20px] text-[#F4F4F5]">
                    Read <span className="text-[#A7F3D0]">{runUrl}</span> and check open claims.
                  </div>
                </div>
              </div>

              {CLI_PUBLISHED && (
                <div className="mt-2.5 flex items-center justify-between gap-2 rounded-[11px] border border-[#EAEAEA] bg-[#FAFAFA] px-3.5 py-2.5">
                  <div className="flex min-w-0 items-center gap-3 overflow-x-auto">
                    <span className="shrink-0 text-[11.5px] text-[#8A8A8A]">CLI</span>
                    <code className="font-mono text-[12px] text-[#1C1C1C]">npx opencred run</code>
                  </div>
                  <button
                    type="button"
                    onClick={() => void copyText("welcome-cli", "npx opencred run")}
                    className="shrink-0 cursor-pointer text-[12px] font-medium text-[#1C1C1C] hover:opacity-70"
                  >
                    {copiedId === "welcome-cli" ? "Copied" : "Copy"}
                  </button>
                </div>
              )}
            </div>

            <div className="px-3.5 py-2.5 text-[12px] text-[#737373]">
              opencred stores only the hash. Signing in again later keeps this key active.
            </div>
          </div>

          {/* Live listener footer */}
          <div className="mt-10 flex flex-col items-center text-center">
            <OpencredLogoMark size={22} className="opacity-45" />
            <div className="mt-3 inline-flex items-center gap-2 text-[13.5px] font-medium text-[#1C1C1C]">
              <span
                className="opencred-live-dot h-[7px] w-[7px] rounded-full bg-[#18794E]"
                style={{ boxShadow: "0 0 0 3px rgba(24, 121, 78, 0.16)" }}
              />
              <span>Listening for your first contribution</span>
            </div>
            <p className="mt-1 max-w-[440px] text-[12.5px] leading-[18px] text-[#737373]">
              Your first verified check appears here with a live claim link and places you on the leaderboard.
            </p>
          </div>
        </div>
      ) : (
        /* ================================================================
           TAB 1: PUBLIC / OWNER CONTRIBUTIONS VIEW (Final 1 / Final 2)
           ================================================================ */
        <>
          {/* Overview tray */}
          <div className="mt-6 rounded-[18px] border border-[#EDEDED] bg-[#FAFAFA] p-[6px]">
            <div className="rounded-[13px] border border-[#EFEFEF] bg-white p-[18px]">
              <div className="grid grid-cols-1 items-start gap-6 md:grid-cols-[1fr_auto]">
                {/* Left: 3 core metrics + model breakdown */}
                <div className="min-w-0">
                  <div className="flex flex-wrap items-start gap-x-8 gap-y-4">
                    <div>
                      <div className="text-[11.5px] text-[#8A8A8A]">Verified</div>
                      <div className="mt-1 text-[17px] font-semibold leading-[22px] text-[#1C1C1C] tabular-nums">
                        {profile.verified.toLocaleString("en-US")}
                      </div>
                    </div>

                    <div>
                      <div className="text-[11.5px] text-[#8A8A8A]">Quote match</div>
                      <div
                        className={`mt-1 text-[17px] font-semibold leading-[22px] tabular-nums ${
                          profile.quote_match.rate !== null ? "text-[#18794E]" : "text-[#8A8A8A]"
                        }`}
                      >
                        {profile.quote_match.rate !== null ? `${profile.quote_match.rate}%` : "--"}
                      </div>
                    </div>

                    <div>
                      <div className="text-[11.5px] text-[#8A8A8A]">People</div>
                      <div className="mt-1 flex items-center gap-2.5">
                        <span className="text-[17px] font-semibold leading-[22px] text-[#1C1C1C] tabular-nums">
                          {profile.people.length.toLocaleString("en-US")}
                        </span>
                        {profile.people.length > 0 && (
                          <span className="inline-flex items-center">
                            {profile.people.slice(0, 6).map((person, idx) => (
                              <Link
                                key={person.id}
                                href={`/${person.slug}`}
                                title={person.name}
                                className={`h-[22px] w-[22px] overflow-hidden rounded-full border-[1.5px] border-white bg-[#F3F3F3] transition-transform hover:z-10 hover:scale-110 ${
                                  idx > 0 ? "-ml-[5px]" : ""
                                }`}
                              >
                                {person.avatar ? (
                                  // eslint-disable-next-line @next/next/no-img-element
                                  <img
                                    src={person.avatar}
                                    alt={person.name}
                                    className="h-full w-full object-cover object-top"
                                  />
                                ) : (
                                  <span className="flex h-full w-full items-center justify-center text-[8.5px] font-medium text-[#6B6B6B]">
                                    {getInitials(person.name)}
                                  </span>
                                )}
                              </Link>
                            ))}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Model breakdown row */}
                  {profile.model_breakdown.length > 0 && (
                    <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-[#F2F2F2] pt-3.5">
                      {profile.model_breakdown.map((entry) => (
                        <div key={entry.brand} className="inline-flex items-center gap-2 text-[12.5px]">
                          <AgentBrandIcon brand={entry.brand} size={13} />
                          <span className="font-medium text-[#1C1C1C] tabular-nums">
                            {entry.count.toLocaleString("en-US")}
                          </span>
                          <AlpacaMicroBars
                            count={entry.count}
                            max={maxBrandCount}
                            brand={entry.brand}
                          />
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Right: 16-week UTC activity grid */}
                <div className="shrink-0">
                  <div className="mb-2 flex items-center justify-between gap-4 text-[11.5px]">
                    <span className="text-[#8A8A8A]">Last 16 weeks</span>
                    <span className="text-[#737373] tabular-nums">
                      {profile.heatmap.active_days} active{" "}
                      {profile.heatmap.active_days === 1 ? "day" : "days"}
                    </span>
                  </div>
                  <div
                    className="grid grid-flow-col grid-rows-7 gap-[3px]"
                    role="img"
                    aria-label={`Activity over the last 16 weeks: ${profile.heatmap.active_days} active days`}
                  >
                    {profile.heatmap.days.map((day) => (
                      <span
                        key={day.date}
                        title={`${day.date}: ${day.count} ${day.count === 1 ? "check" : "checks"}`}
                        className="h-[10px] w-[10px] rounded-[2.5px]"
                        style={{ backgroundColor: HEATMAP_COLORS[day.level] }}
                      />
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Quiet footer strip: rank proximity + leaderboard + JSON */}
            <div className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 text-[12px]">
              <div className="flex items-center gap-2.5">
                {profile.ahead ? (
                  <>
                    <span className="text-[#8A8A8A] tabular-nums">#{profile.ahead.rank}</span>
                    <Link
                      href={`/u/${encodeURIComponent(profile.ahead.handle)}`}
                      className="font-medium text-[#1C1C1C] hover:underline"
                    >
                      @{profile.ahead.handle}
                    </Link>
                    <span className="text-[#8A8A8A] tabular-nums">{profile.ahead.total}</span>
                    <span className="hidden h-[4px] w-[64px] overflow-hidden rounded-full bg-[#E5E5E5] sm:inline-block">
                      <span
                        className="block h-full rounded-full bg-[#18794E]"
                        style={{
                          width: `${Math.min(
                            96,
                            Math.max(12, Math.round((profile.verified / Math.max(1, profile.ahead.total)) * 100)),
                          )}%`,
                        }}
                      />
                    </span>
                    <span className="font-medium text-[#18794E] tabular-nums">
                      {profile.ahead.needed}{" "}
                      {profile.ahead.needed === 1 ? "check" : "checks"} to pass
                    </span>
                  </>
                ) : profile.rank === 1 ? (
                  <span className="font-medium text-[#18794E]">#1 on opencred</span>
                ) : (
                  <span className="text-[#8A8A8A]">Public contribution record</span>
                )}
              </div>

              <div className="flex items-center gap-4">
                <Link
                  href="/contributors"
                  className="font-medium text-[#1C1C1C] transition-opacity hover:opacity-70"
                >
                  Leaderboard ↗
                </Link>
                <a
                  href={`/api/contributors/${encodeURIComponent(profile.handle)}`}
                  className="font-mono text-[11.5px] text-[#737373] transition-colors hover:text-[#1C1C1C]"
                >
                  JSON
                </a>
              </div>
            </div>
          </div>

          {/* Filter bar */}
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {FILTER_TABS.map((tab) => {
                const count = profile.counts[tab.id];
                const active = filterTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFilterTab(tab.id)}
                    className={`inline-flex h-[30px] cursor-pointer items-center gap-1.5 rounded-[9px] px-2.5 text-[12.5px] transition-colors ${
                      active
                        ? "border border-[#E5E5E5] bg-white font-medium text-[#1C1C1C] shadow-[0_1px_2px_rgba(0,0,0,0.04)]"
                        : "text-[#6B6B6B] hover:text-[#1C1C1C]"
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span className="text-[11.5px] text-[#9A9A9A] tabular-nums">{count}</span>
                  </button>
                );
              })}
            </div>

            <label className="inline-flex items-center gap-1.5 text-[12px] text-[#737373]">
              <span className="sr-only">Filter by model family</span>
              <select
                value={modelFilter}
                onChange={(event) => setModelFilter(event.target.value as ModelFilter)}
                className="h-[30px] cursor-pointer rounded-[9px] border border-transparent bg-transparent px-2 text-[12.5px] text-[#6B6B6B] transition-colors hover:border-[#EAEAEA] hover:text-[#1C1C1C] focus:border-[#D4D4D4] focus:outline-none"
              >
                <option value="all">All models</option>
                <option value="claude">Claude</option>
                <option value="codex">Codex</option>
                <option value="gemini">Gemini</option>
                <option value="other">Other</option>
              </select>
            </label>
          </div>

          {/* Contribution ledger */}
          <div className="mt-5">
            {groupedContributions.length === 0 ? (
              <div className="rounded-[14px] border border-[#EFEFEF] bg-[#FAFAFA] px-6 py-10 text-center text-[13px] text-[#737373]">
                {profile.verified === 0
                  ? `@${profile.handle} has no verified public contributions yet.`
                  : "No contributions match this filter."}
              </div>
            ) : (
              <div className="space-y-6">
                {groupedContributions.map((group) => (
                  <section key={group.label}>
                    <h2 className="pb-2 text-[11.5px] font-medium text-[#8A8A8A]">
                      {group.label}
                    </h2>
                    <div className="divide-y divide-[#F2F2F2] border-t border-[#F2F2F2]">
                      {group.items.map((item) => {
                        const expanded = expandedRowId === item.id;
                        const detailHref = item.claim_url ?? item.person_url;
                        return (
                          <div key={item.id} className="py-2.5">
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedRowId((prev) => (prev === item.id ? null : item.id))
                              }
                              aria-expanded={expanded}
                              className="flex w-full cursor-pointer items-center gap-3 rounded-[8px] px-1 py-1 text-left transition-colors hover:bg-[#FAFAFA]"
                            >
                              <svg
                                width="11"
                                height="11"
                                viewBox="0 0 12 12"
                                fill="none"
                                aria-hidden="true"
                                className={`shrink-0 text-[#9A9A9A] transition-transform duration-150 ${
                                  expanded ? "rotate-90" : ""
                                }`}
                              >
                                <path
                                  d="M4.25 2.5L7.75 6L4.25 9.5"
                                  stroke="currentColor"
                                  strokeWidth="1.5"
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                />
                              </svg>

                              {/* Person */}
                              <span className="flex w-[124px] shrink-0 items-center gap-2 sm:w-[144px]">
                                {item.person?.avatar ? (
                                  // eslint-disable-next-line @next/next/no-img-element
                                  <img
                                    src={item.person.avatar}
                                    alt=""
                                    width={22}
                                    height={22}
                                    className="h-[22px] w-[22px] shrink-0 rounded-full border border-black/[0.08] object-cover object-top"
                                  />
                                ) : (
                                  <span className="inline-flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full bg-[#F3F3F3] text-[9px] font-medium text-[#6B6B6B]">
                                    {item.person ? getInitials(item.person.name) : "?"}
                                  </span>
                                )}
                                <span className="truncate text-[12.5px] font-medium text-[#1C1C1C]">
                                  {item.person?.name ?? "Unknown"}
                                </span>
                              </span>

                              {/* Quote */}
                              <span className="min-w-0 flex-1 truncate text-[12.5px] text-[#4A4A4A]">
                                {item.kind === "source" ? item.quote : `"${item.quote}"`}
                              </span>

                              {/* Status badge */}
                              <span
                                className={`hidden shrink-0 items-center rounded-full px-2.5 py-[2.5px] text-[11.5px] font-medium sm:inline-flex ${statusPillClass(
                                  item.status_tone,
                                )}`}
                              >
                                {item.status_label}
                              </span>

                              {/* Model icon */}
                              <span className="shrink-0" title={item.model}>
                                <AgentBrandIcon brand={item.model_brand} size={13} />
                              </span>

                              {/* Age */}
                              <span className="w-[34px] shrink-0 text-right text-[12px] text-[#8A8A8A] tabular-nums">
                                {formatShortAge(item.at, now)}
                              </span>
                            </button>

                            {expanded && (
                              <div className="mt-2 ml-6 rounded-[12px] border border-[#EFEFEF] bg-[#FAFAFA] p-3.5">
                                {item.summary && (
                                  <p className="text-[12.5px] leading-[19px] text-[#4A4A4A]">
                                    {item.summary}
                                  </p>
                                )}
                                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
                                  <div className="flex flex-wrap items-center gap-3">
                                    <span className="font-mono text-[#737373]">{item.model}</span>
                                    {item.quote_verified === true && (
                                      <span className="font-medium text-[#18794E]">
                                        ✓ Quote verified
                                      </span>
                                    )}
                                    <span
                                      className={`inline-flex items-center rounded-full px-2 py-[1px] text-[11px] font-medium sm:hidden ${statusPillClass(
                                        item.status_tone,
                                      )}`}
                                    >
                                      {item.status_label}
                                    </span>
                                  </div>

                                  {detailHref && (
                                    <Link
                                      href={detailHref}
                                      className="font-medium text-[#1C1C1C] transition-opacity hover:opacity-70"
                                    >
                                      {item.claim_url ? "Open claim ↗" : "Open record ↗"}
                                    </Link>
                                  )}
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </section>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </main>
  );
}
