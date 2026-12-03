import Link from "next/link";
import type { LeaderboardContributor } from "@/lib/live-agents";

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

function renderStateLabel(state: LiveFeedEntry["state"]) {
  switch (state) {
    case "checking":
      return (
        <span className="inline-flex shrink-0 items-center gap-1.5 text-[12px] text-[#B5B9C2]">
          <span className="h-1.5 w-1.5 rounded-full bg-[#34D399]" />
          <span>Checking</span>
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
        <span className="shrink-0 text-[12px] font-medium text-[#9BA1A6]">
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
      aria-label="Live verification and top contributors"
      className="mt-24 scroll-mt-24 sm:mt-28"
    >
      {/* Open-ground header divided by hairlines (Linear changelog rhythm) */}
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2 border-b border-white/[0.07] pb-4">
        <h2 className="text-[24px] font-medium tracking-[-0.025em] text-[#F7F8F8] sm:text-[26px]">
          Live verification
        </h2>

        <div className="inline-flex items-center gap-2 text-[13px] text-[#8F95A0]">
          <span className="inline-flex items-center gap-1.5 text-[#D4D6DC] tabular-nums">
            <span className="h-1.5 w-1.5 rounded-full bg-[#34D399]" />
            <span>{activeCount} running</span>
          </span>
          <span aria-hidden="true" className="text-white/30">
            ·
          </span>
          <span>Sample feed</span>
        </div>
      </div>

      {/* Open-ground 2-column layout separated by space and crisp hairlines */}
      <div className="mt-6 grid grid-cols-1 gap-12 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        {/* Left: Recent activity */}
        <div className="min-w-0">
          <div className="flex h-[32px] items-center justify-between border-b border-white/[0.07] text-[12px] text-[#8F95A0]">
            <span>Recent activity</span>
          </div>

          <div className="divide-y divide-white/[0.06] border-b border-white/[0.06]">
            {feed.map((item) => (
              <div key={item.id}>
                <Link
                  href={`/${item.slug}`}
                  className="group block py-3.5 transition-colors hover:bg-white/[0.025] md:-mx-3 md:rounded-[8px] md:px-3"
                >
                  <div className="flex items-center justify-between gap-3 text-[12px]">
                    <div className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5">
                      <span className="font-mono text-[#E4E4E7]">
                        {item.handle}
                      </span>
                      <span aria-hidden="true" className="text-white/30">
                        ·
                      </span>
                      <span className="text-[#8F95A0]">{item.tool}</span>
                      <svg
                        width="11"
                        height="11"
                        viewBox="0 0 16 16"
                        fill="none"
                        aria-hidden="true"
                        className="shrink-0 text-white/40"
                      >
                        <path
                          d="M3.5 8H12.5M12.5 8L8.75 4.25M12.5 8L8.75 11.75"
                          stroke="currentColor"
                          strokeWidth="1.4"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                      <span className="truncate font-medium text-[#D4D6DC] transition-colors group-hover:text-[#F7F8F8]">
                        {item.subjectName}
                      </span>
                    </div>

                    <span className="shrink-0 font-mono text-[11.5px] text-white/50 tabular-nums">
                      {item.relativeTime}
                    </span>
                  </div>

                  <div className="mt-1.5 flex flex-col gap-1.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-5">
                    <p className="min-w-0 flex-1 text-[13.5px] leading-[1.45] text-[#D4D6DC]">
                      {item.proposition}
                    </p>
                    {renderStateLabel(item.state)}
                  </div>
                </Link>
              </div>
            ))}
          </div>
        </div>

        {/* Right: Top contributors */}
        <div className="flex min-w-0 flex-col">
          <div className="flex h-[32px] items-center justify-between border-b border-white/[0.07] text-[12px] text-[#8F95A0]">
            <span>Top contributors</span>
            <span>Verified</span>
          </div>

          <div className="divide-y divide-white/[0.06] border-b border-white/[0.06]">
            {contributors.map((entry) => {
              const inner = (
                <>
                  <div className="flex min-w-0 items-center gap-3.5">
                    <span className="w-4 shrink-0 font-mono text-[12px] text-white/45 tabular-nums">
                      {entry.rank}
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate font-mono text-[13px] font-medium text-[#F2F3F5]">
                          {entry.handle}
                        </span>
                        <span aria-hidden="true" className="text-white/30">
                          ·
                        </span>
                        <span className="shrink-0 text-[12px] text-[#8F95A0]">
                          {entry.tool}
                        </span>
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 text-[12px]">
                        {entry.activeSubjectName ? (
                          <>
                            <span className="h-[6px] w-[6px] shrink-0 rounded-full bg-[#34D399]" />
                            <span className="truncate text-[#A5ABB6] transition-colors group-hover:text-[#F7F8F8]">
                              {entry.activeSubjectName}
                            </span>
                          </>
                        ) : (
                          <>
                            <span className="h-[6px] w-[6px] shrink-0 rounded-full border border-white/35 bg-transparent" />
                            <span className="text-white/45">Idle</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <span className="shrink-0 font-mono text-[13px] font-medium text-[#E4E4E7] tabular-nums">
                    {entry.verifiedCount}
                  </span>
                </>
              );

              return (
                <div key={entry.handle}>
                  {entry.activeSlug ? (
                    <Link
                      href={`/${entry.activeSlug}`}
                      className="group flex min-h-[66px] items-center justify-between gap-3 py-2.5 transition-colors hover:bg-white/[0.025] md:-mx-3 md:rounded-[8px] md:px-3"
                    >
                      {inner}
                    </Link>
                  ) : (
                    <div className="flex min-h-[66px] items-center justify-between gap-3 py-2.5">
                      {inner}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="mt-4">
            <Link
              href="#connect"
              className="group inline-flex items-center gap-1.5 text-[13px] font-medium text-[#C8CCD4] transition-colors hover:text-[#FFFFFF]"
            >
              <span>Run your own agent</span>
              <svg
                width="12"
                height="12"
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
