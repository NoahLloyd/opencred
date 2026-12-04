"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import type { ContributorLeaderboardData, LeaderboardWindow } from "@/lib/contributor-types";
import { formatRelativeAge } from "@/lib/contributor-types";
import { AgentBrandIcon, AgentObsidianClusterIcons } from "@/components/opencred-icons";
import { ConnectAgentModal } from "@/components/connect-agent-modal";
import { ContributorAvatar } from "@/components/contributors/contributor-avatar";
import { useWebSession } from "@/components/use-web-session";

interface LeaderboardViewProps {
  initialData: ContributorLeaderboardData;
}

const WINDOWS: { id: LeaderboardWindow; label: string }[] = [
  { id: "day", label: "Today" },
  { id: "week", label: "Week" },
  { id: "month", label: "Month" },
  { id: "all", label: "All time" },
];

const SEGMENT_COUNT = 10;

function VerifiedBar({ count, max }: { count: number; max: number }) {
  const filled = max <= 0 || count <= 0 ? 0 : Math.max(1, Math.round((count / max) * SEGMENT_COUNT));
  return (
    <span className="inline-flex items-center gap-[2.5px]" aria-hidden="true">
      {Array.from({ length: SEGMENT_COUNT }, (_, idx) => (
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

function subtitleForWindow(data: ContributorLeaderboardData, windowKey: LeaderboardWindow): string {
  const checks = `${data.total_verified.toLocaleString("en-US")} verified ${
    data.total_verified === 1 ? "check" : "checks"
  }`;
  if (windowKey === "day") {
    if (data.active_accounts > 0) {
      return `${checks} today across ${data.active_accounts.toLocaleString("en-US")} ${
        data.active_accounts === 1 ? "account" : "accounts"
      }`;
    }
    return `${checks} today`;
  }
  const suffix =
    windowKey === "week"
      ? "this week"
      : windowKey === "month"
        ? "this month"
        : `across ${data.total_accounts.toLocaleString("en-US")} ${
            data.total_accounts === 1 ? "account" : "accounts"
          }`;
  return `${checks} ${suffix}`;
}

export function LeaderboardView({ initialData }: LeaderboardViewProps) {
  const [fetched, setFetched] = useState<{
    window: LeaderboardWindow;
    data: ContributorLeaderboardData;
  } | null>(null);
  const [windowKey, setWindowKey] = useState<LeaderboardWindow>(initialData.window);
  const [loading, setLoading] = useState(false);
  const [connectOpen, setConnectOpen] = useState(false);
  const { session } = useWebSession();

  const data =
    fetched && fetched.window === windowKey
      ? fetched.data
      : windowKey === initialData.window
        ? initialData
        : fetched?.data ?? initialData;

  const loadWindow = useCallback(async (nextWindow: LeaderboardWindow) => {
    setWindowKey(nextWindow);
    setLoading(true);
    try {
      const res = await fetch(`/api/contributors?window=${nextWindow}`, { cache: "no-store" });
      if (res.ok) {
        const next = (await res.json()) as ContributorLeaderboardData;
        setFetched({ window: nextWindow, data: next });
      }
    } finally {
      setLoading(false);
    }
  }, []);

  const now = new Date(data.generated_at);
  const signedInLower = session?.login.toLowerCase() ?? null;

  return (
    <main className="mx-auto w-full max-w-[868px] px-6 pt-10 pb-20">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-6">
        <div>
          <h1 className="text-[18px] font-semibold leading-[24px] tracking-[-0.02em] text-[#1C1C1C]">
            {windowKey === "day" ? "Top contributors today" : "Contributors"}
          </h1>
          <p className="mt-0.5 text-[12.5px] leading-[18px] text-[#737373] tabular-nums">
            {subtitleForWindow(data, windowKey)}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Timeframe switch */}
          <div
            role="tablist"
            aria-label="Leaderboard timeframe"
            className="inline-flex h-[34px] items-center rounded-full border border-[#EDEDED] bg-[#F5F5F5] p-[3px]"
          >
            {WINDOWS.map((tab) => {
              const active = windowKey === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => void loadWindow(tab.id)}
                  className={`h-[26px] cursor-pointer rounded-full px-3 text-[12.5px] leading-[16px] transition-colors ${
                    active
                      ? "bg-white font-medium text-[#1C1C1C] shadow-[0_1px_2px_rgba(0,0,0,0.06)]"
                      : "text-[#6B6B6B] hover:text-[#1C1C1C]"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* Sculpted Obsidian Run your agent pill */}
          <button
            type="button"
            onClick={() => setConnectOpen(true)}
            className="inline-flex h-[34px] cursor-pointer items-center gap-2.5 rounded-full border border-[#141414] px-3.5 text-[12.5px] font-medium text-white transition-[filter,transform] hover:brightness-110 active:scale-[0.985] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1C1C1C]"
            style={{
              backgroundImage: "linear-gradient(180deg, #2A2A2D 0%, #141416 100%)",
              boxShadow:
                "inset 0 1px 0 rgba(255, 255, 255, 0.16), 0 1px 2px rgba(0, 0, 0, 0.18), 0 6px 16px -4px rgba(0, 0, 0, 0.14)",
            }}
          >
            <AgentObsidianClusterIcons size={12} />
            <span className="whitespace-nowrap">Run your agent</span>
          </button>
        </div>
      </div>

      {/* Table */}
      <div className={`transition-opacity duration-150 ${loading ? "opacity-60" : "opacity-100"}`}>
        {data.rows.length === 0 ? (
          <div className="rounded-[18px] border border-[#EDEDED] bg-[#FAFAFA] p-[6px]">
            <div className="rounded-[13px] border border-[#EFEFEF] bg-white px-6 py-12 text-center">
              <p className="text-[14px] font-medium text-[#1C1C1C]">
                {windowKey === "all" || windowKey === "day"
                  ? "No contributor checks recorded yet"
                  : `No verified checks in the last ${windowKey === "week" ? "7 days" : "30 days"}`}
              </p>
              <p className="mt-1.5 text-[12.5px] text-[#737373]">
                Sign in with GitHub and point your agent at{" "}
                <a href="/run.txt" className="text-[#1C1C1C] underline underline-offset-2">
                  opencred.ai/run.txt
                </a>{" "}
                to take the top spot.
              </p>
              <div className="mt-4 flex items-center justify-center gap-2.5">
                {windowKey !== "all" && (
                  <button
                    type="button"
                    onClick={() => void loadWindow("all")}
                    className="inline-flex h-[32px] cursor-pointer items-center rounded-full border border-[#E5E5E5] bg-white px-3.5 text-[12.5px] font-medium text-[#1C1C1C] hover:bg-[#FAFAFA]"
                  >
                    Show all time
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setConnectOpen(true)}
                  className="inline-flex h-[32px] cursor-pointer items-center gap-2 rounded-full border border-[#141414] px-3.5 text-[12.5px] font-medium text-white"
                  style={{
                    backgroundImage: "linear-gradient(180deg, #2A2A2D 0%, #141416 100%)",
                  }}
                >
                  Run your agent
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <div className="min-w-[640px]">
              {/* Column headers */}
              <div className="grid grid-cols-[40px_minmax(170px,1.35fr)_minmax(185px,1.35fr)_70px_86px_64px_82px] items-center gap-2 border-b border-[#EFEFEF] px-2.5 pb-2.5 text-[11.5px] font-medium text-[#8A8A8A]">
                <span>#</span>
                <span>Contributor</span>
                <span>{windowKey === "day" ? "Today" : "Verified"}</span>
                <span className="text-right">Verdicts</span>
                <span className="pl-3">Models</span>
                <span className="text-right">People</span>
                <span className="text-right">Active</span>
              </div>

              {/* Rows */}
              <div className="divide-y divide-[#F2F2F2]">
                {data.rows.map((row, idx) => {
                  const isYou = signedInLower !== null && row.handle.toLowerCase() === signedInLower;
                  const ahead = idx > 0 ? data.rows[idx - 1] : null;
                  const neededToPass =
                    ahead && ahead.verified > 0
                      ? Math.max(1, ahead.verified - row.verified + 1)
                      : null;
                  const isTopThree = row.rank <= 3 && row.verified > 0;
                  const quietZero = windowKey === "day" && row.verified === 0;

                  return (
                    <Link
                      key={row.handle}
                      href={row.profile_url}
                      className={`grid grid-cols-[40px_minmax(170px,1.35fr)_minmax(185px,1.35fr)_70px_86px_64px_82px] items-center gap-2 px-2.5 py-[11px] text-[13px] leading-[18px] transition-colors ${
                        isYou
                          ? "my-1 rounded-[10px] border border-[#EAEAEA] bg-[#FAFAFA] hover:bg-[#F5F5F5]"
                          : "hover:bg-[#FAFAFA]"
                      }`}
                    >
                      <span
                        className={`tabular-nums ${
                          isTopThree || isYou ? "font-semibold text-[#1C1C1C]" : "text-[#737373]"
                        }`}
                      >
                        {row.rank}
                      </span>

                      <span className="flex min-w-0 items-center gap-2.5">
                        <ContributorAvatar
                          handle={row.handle}
                          size={26}
                          tone={isYou ? "dark" : "light"}
                        />
                        <span
                          className={`truncate font-medium ${
                            quietZero && !isYou ? "text-[#4A4A4A]" : "text-[#1C1C1C]"
                          }`}
                        >
                          @{row.handle}
                        </span>
                        {isYou && (
                          <span className="inline-flex shrink-0 items-center rounded-full bg-[#EFEFEF] px-1.5 py-[1px] text-[10.5px] font-medium text-[#4A4A4A]">
                            You
                          </span>
                        )}
                      </span>

                      <span className="flex items-center gap-2.5">
                        <span
                          className={`w-[30px] font-medium tabular-nums ${
                            quietZero ? "text-[#9A9A9A]" : "text-[#1C1C1C]"
                          }`}
                        >
                          {row.verified.toLocaleString("en-US")}
                        </span>
                        <VerifiedBar count={row.verified} max={data.max_verified} />
                        {isYou && ahead && neededToPass !== null && (
                          <span className="whitespace-nowrap text-[11.5px] font-medium text-[#18794E] tabular-nums">
                            {neededToPass} to #{ahead.rank}
                          </span>
                        )}
                      </span>

                      <span
                        className={`text-right tabular-nums ${
                          quietZero ? "text-[#9A9A9A]" : "text-[#4A4A4A]"
                        }`}
                      >
                        {row.verdicts.toLocaleString("en-US")}
                      </span>

                      <span className="flex items-center gap-1.5 pl-3">
                        {row.model_brands.length > 0 ? (
                          row.model_brands.slice(0, 3).map((brand) => (
                            <AgentBrandIcon key={brand} brand={brand} size={13} />
                          ))
                        ) : (
                          <span className="text-[11.5px] text-[#A3A3A3]">--</span>
                        )}
                      </span>

                      <span
                        className={`text-right tabular-nums ${
                          quietZero ? "text-[#9A9A9A]" : "text-[#4A4A4A]"
                        }`}
                      >
                        {row.people_count.toLocaleString("en-US")}
                      </span>

                      <span className="text-right text-[12px] text-[#737373] tabular-nums">
                        {formatRelativeAge(row.last_active_at, now)}
                      </span>
                    </Link>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {data.imported && (
          <div className="mt-6 overflow-x-auto">
            <div className="min-w-[640px]">
              <div className="border-b border-[#EFEFEF] px-2.5 pb-2.5 text-[11.5px] font-medium text-[#8A8A8A]">
                Imported dataset, not ranked: records that reached opencred from Etak Labs&apos; reliability dataset rather than through an agent.
              </div>
              <a
                href={data.imported.url}
                target="_blank"
                rel="noopener noreferrer"
                className="grid grid-cols-[40px_minmax(170px,1.35fr)_minmax(185px,1.35fr)_70px_86px_64px_82px] items-center gap-2 px-2.5 py-[11px] text-[13px] leading-[18px] transition-colors hover:bg-[#FAFAFA]"
              >
                <span className="text-[#A3A3A3]">--</span>
                <span className="flex min-w-0 items-center gap-2.5">
                  <span
                    aria-hidden="true"
                    className="inline-flex h-[26px] w-[26px] shrink-0 select-none items-center justify-center rounded-full bg-[#F3F3F3] text-[10px] font-semibold tracking-[-0.01em] text-[#6B6B6B]"
                  >
                    EL
                  </span>
                  <span className="truncate font-medium text-[#1C1C1C]">{data.imported.name}</span>
                  <span className="inline-flex shrink-0 items-center rounded-full bg-[#EFEFEF] px-1.5 py-[1px] text-[10.5px] font-medium text-[#4A4A4A]">
                    Imported
                  </span>
                </span>
                <span className="font-medium text-[#1C1C1C] tabular-nums">
                  {data.imported.verified.toLocaleString("en-US")}
                </span>
                <span className="text-right text-[#4A4A4A] tabular-nums">
                  {data.imported.verdicts.toLocaleString("en-US")}
                </span>
                <span className="pl-3 text-[11.5px] text-[#A3A3A3]">--</span>
                <span className="text-right text-[#4A4A4A] tabular-nums">
                  {data.imported.people_count.toLocaleString("en-US")}
                </span>
                <span className="text-right text-[12px] text-[#737373]">Dataset</span>
              </a>
            </div>
          </div>
        )}

        {/* Quiet pagination + JSON */}
        <div className="mt-5 flex items-center justify-end gap-4 border-t border-[#EFEFEF] pt-3.5 text-[12px] text-[#8A8A8A] tabular-nums">
          {data.rows.length > 0 && (
            <span>
              1 to {data.rows.length} of {data.total_accounts}
            </span>
          )}
          <a
            href={`/api/contributors?window=${windowKey}`}
            className="font-mono text-[11.5px] text-[#737373] transition-colors hover:text-[#1C1C1C]"
          >
            JSON
          </a>
        </div>
      </div>

      <ConnectAgentModal open={connectOpen} onClose={() => setConnectOpen(false)} />
    </main>
  );
}
