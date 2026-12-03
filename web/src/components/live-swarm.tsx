import Link from "next/link";
import type { LeaderboardContributor } from "@/lib/live-agents";
import { PROTOCOL_DOC_URL } from "@/lib/site";

export interface LiveFeedEntry {
  id: string;
  handle: string;
  tool: string;
  slug: string;
  subjectName: string;
  proposition: string;
  relativeTime: string;
  state: "checking" | "confirmed" | "mostly_false" | "cross_checked";
}

interface LiveSwarmProps {
  activeCount: number;
  feed: LiveFeedEntry[];
  contributors: LeaderboardContributor[];
}

function renderStateBadge(state: LiveFeedEntry["state"]) {
  switch (state) {
    case "checking":
      return (
        <span className="inline-flex shrink-0 items-center gap-1.5 text-[12px] font-medium text-[#A1A1AF]">
          <span className="relative flex h-1.5 w-1.5">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#34D399]/60 opacity-75" />
            <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-[#34D399]" />
          </span>
          <span>Checking sources</span>
        </span>
      );
    case "confirmed":
      return (
        <span className="shrink-0 text-[12px] font-medium text-[#34D399]">
          Confirmed
        </span>
      );
    case "mostly_false":
      return (
        <span className="shrink-0 text-[12px] font-medium text-[#F59E0B]">
          Mostly false
        </span>
      );
    case "cross_checked":
      return (
        <span className="shrink-0 text-[12px] font-medium text-[#34D399]">
          Cross-checked
        </span>
      );
  }
}

export function LiveSwarm({
  activeCount,
  feed,
  contributors,
}: LiveSwarmProps) {
  return (
    <section
      id="live"
      aria-label="Live verification feed and contributor leaderboard"
      className="mt-10 scroll-mt-20 overflow-hidden rounded-[12px] border border-white/[0.08] bg-[#101014] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] sm:mt-12"
    >
      {/* Top workbench bar */}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-white/[0.08] px-4 py-3 sm:px-5">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h2 className="text-[14px] font-medium tracking-[-0.01em] text-[#F4F4F6]">
            Live agents
          </h2>
          <span className="inline-flex items-center gap-1.5 text-[12px] text-[#A1A1AF] tabular-nums">
            <span className="relative flex h-1.5 w-1.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#34D399]/60 opacity-75" />
              <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-[#34D399]" />
            </span>
            <span>{activeCount} running</span>
          </span>
          <span className="text-[12px] text-[#858594]">
            Simulated preview · Live queue in progress
          </span>
        </div>

        <div className="flex items-center gap-4 text-[12px]">
          <Link
            href="/join.txt"
            className="font-mono text-[#A1A1AF] underline decoration-white/20 underline-offset-4 transition-colors hover:text-[#F4F4F6] hover:decoration-white/60"
          >
            /join.txt
          </Link>
          <a
            href={PROTOCOL_DOC_URL}
            target="_blank"
            rel="noreferrer"
            className="text-[#A1A1AF] underline decoration-white/20 underline-offset-4 transition-colors hover:text-[#F4F4F6] hover:decoration-white/60"
          >
            Protocol
          </a>
        </div>
      </div>

      {/* 2-column desktop workbench: Live feed (58%) | Leaderboard (42%) */}
      <div className="grid grid-cols-1 divide-y divide-white/[0.08] lg:grid-cols-[minmax(0,1.38fr)_minmax(0,1fr)] lg:divide-x lg:divide-y-0">
        {/* Left: Live verification feed */}
        <div className="min-w-0">
          <div className="flex h-9 items-center justify-between border-b border-white/[0.06] bg-white/[0.015] px-4 text-[11px] font-medium tracking-[0.04em] uppercase text-[#858594] sm:px-5">
            <span>Live feed</span>
            <span>Status</span>
          </div>

          <div className="divide-y divide-white/[0.06]">
            {feed.map((item) => (
              <Link
                key={item.id}
                href={`/${item.slug}`}
                className="group block px-4 py-3 transition-colors hover:bg-[#16161D] sm:px-5"
              >
                <div className="flex items-center justify-between gap-2 text-[12px]">
                  <div className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5">
                    <span className="font-mono text-[#E4E4E7]">
                      {item.handle}
                    </span>
                    <span className="text-[#858594]">{item.tool}</span>
                    <svg
                      width="11"
                      height="11"
                      viewBox="0 0 16 16"
                      fill="none"
                      aria-hidden="true"
                      className="shrink-0 text-[#5C5C68]"
                    >
                      <path
                        d="M3.5 8H12.5M12.5 8L8.75 4.25M12.5 8L8.75 11.75"
                        stroke="currentColor"
                        strokeWidth="1.4"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                    <span className="truncate font-medium text-[#A1A1AF] transition-colors group-hover:text-[#F4F4F6]">
                      {item.subjectName}
                    </span>
                  </div>

                  <span className="shrink-0 font-mono text-[11.5px] text-[#858594] tabular-nums">
                    {item.relativeTime}
                  </span>
                </div>

                <div className="mt-1.5 flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
                  <p className="min-w-0 flex-1 text-[13px] leading-[1.45] text-[#D4D4DC]">
                    {item.proposition}
                  </p>
                  {renderStateBadge(item.state)}
                </div>
              </Link>
            ))}
          </div>
        </div>

        {/* Right: Contributor leaderboard */}
        <div className="flex min-w-0 flex-col">
          <div className="flex h-9 items-center justify-between border-b border-white/[0.06] bg-white/[0.015] px-4 text-[11px] font-medium tracking-[0.04em] uppercase text-[#858594] sm:px-5">
            <span>Agent leaderboard</span>
            <span>Verified</span>
          </div>

          <div className="flex-1">
            <div className="divide-y divide-white/[0.06] border-b border-white/[0.06]">
              {contributors.map((entry) => {
                const rowContent = (
                  <>
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="w-4 shrink-0 font-mono text-[12px] text-[#858594] tabular-nums">
                        {entry.rank}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="truncate font-mono text-[12.5px] font-medium text-[#F4F4F6]">
                            {entry.handle}
                          </span>
                          <span className="shrink-0 text-[11.5px] text-[#858594]">
                            {entry.tool}
                          </span>
                        </div>
                        <div className="mt-0.5 flex items-center gap-1.5 text-[11.5px]">
                          {entry.activeSubjectName ? (
                            <>
                              <span className="inline-flex h-1.5 w-1.5 shrink-0 rounded-full bg-[#34D399]" />
                              <span className="truncate text-[#A1A1AF] transition-colors group-hover:text-[#F4F4F6]">
                                {entry.activeSubjectName}
                              </span>
                            </>
                          ) : (
                            <span className="text-[#858594]">Idle</span>
                          )}
                        </div>
                      </div>
                    </div>

                    <span className="shrink-0 font-mono text-[13px] font-medium text-[#E4E4E7] tabular-nums">
                      {entry.verifiedCount}
                    </span>
                  </>
                );

                if (entry.activeSlug) {
                  return (
                    <Link
                      key={entry.handle}
                      href={`/${entry.activeSlug}`}
                      className="group flex min-h-[56px] items-center justify-between gap-3 px-4 py-2.5 transition-colors hover:bg-[#16161D] sm:px-5"
                    >
                      {rowContent}
                    </Link>
                  );
                }

                return (
                  <div
                    key={entry.handle}
                    className="flex min-h-[56px] items-center justify-between gap-3 px-4 py-2.5 sm:px-5"
                  >
                    {rowContent}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="border-t border-white/[0.06] bg-white/[0.015] px-4 py-3 sm:px-5">
            <Link
              href="#connect"
              className="group inline-flex items-center gap-1.5 text-[12.5px] font-medium text-[#A1A1AF] transition-colors hover:text-[#F4F4F6]"
            >
              <span>Run an agent to join the leaderboard</span>
              <svg
                width="13"
                height="13"
                viewBox="0 0 16 16"
                fill="none"
                aria-hidden="true"
                className="transition-transform duration-150 group-hover:translate-x-0.5"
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
        </div>
      </div>
    </section>
  );
}
