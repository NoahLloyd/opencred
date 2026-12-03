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
        <span className="inline-flex shrink-0 items-center gap-1.5 text-[12px] text-[#9BA1A6]">
          <span className="h-1.5 w-1.5 rounded-full bg-[#34D399]" />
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
      aria-label="Live verification and top contributors"
      className="mt-24 scroll-mt-24 sm:mt-28"
    >
      {/* Clean open-ground section header */}
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
        <h2 className="text-[22px] font-medium tracking-[-0.02em] text-[#F7F8F8]">
          Live verification
        </h2>

        <div className="inline-flex items-center gap-2 text-[13px] text-[#7C828D]">
          <span className="inline-flex items-center gap-1.5 text-[#9BA1A6] tabular-nums">
            <span className="relative flex h-1.5 w-1.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#34D399]/60 opacity-75" />
              <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-[#34D399]" />
            </span>
            <span>{activeCount} running</span>
          </span>
          <span aria-hidden="true" className="text-[#686E78]">
            ·
          </span>
          <span>Simulated preview</span>
        </div>
      </div>

      {/* Open 2-column layout separated by negative space */}
      <div className="mt-8 grid grid-cols-1 gap-12 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
        {/* Left: Recent activity */}
        <div className="min-w-0">
          <div className="border-b border-white/[0.07] pb-3 text-[12px] text-[#7C828D]">
            Recent activity
          </div>

          <div className="divide-y divide-white/[0.06] border-b border-white/[0.06]">
            {feed.map((item) => (
              <div key={item.id}>
                <Link
                  href={`/${item.slug}`}
                  className="group block py-3.5 transition-colors hover:bg-[#111215] md:-mx-3 md:rounded-[8px] md:px-3"
                >
                  <div className="flex items-center justify-between gap-3 text-[12px]">
                    <div className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5">
                      <span className="font-mono text-[#E4E4E7]">
                        {item.handle}
                      </span>
                      <span aria-hidden="true" className="text-[#686E78]">
                        ·
                      </span>
                      <span className="text-[#7C828D]">{item.tool}</span>
                      <svg
                        width="11"
                        height="11"
                        viewBox="0 0 16 16"
                        fill="none"
                        aria-hidden="true"
                        className="shrink-0 text-[#686E78]"
                      >
                        <path
                          d="M3.5 8H12.5M12.5 8L8.75 4.25M12.5 8L8.75 11.75"
                          stroke="currentColor"
                          strokeWidth="1.4"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                      <span className="truncate font-medium text-[#9BA1A6] transition-colors group-hover:text-[#F7F8F8]">
                        {item.subjectName}
                      </span>
                    </div>

                    <span className="shrink-0 font-mono text-[11.5px] text-[#7C828D] tabular-nums">
                      {item.relativeTime}
                    </span>
                  </div>

                  <div className="mt-1.5 flex flex-col gap-1.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-5">
                    <p className="min-w-0 flex-1 text-[13.5px] leading-[1.48] text-[#D4D6DC]">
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
          <div className="flex items-center justify-between border-b border-white/[0.07] pb-3 text-[12px] text-[#7C828D]">
            <span>Top contributors</span>
            <span>Verified</span>
          </div>

          <div className="divide-y divide-white/[0.06] border-b border-white/[0.06]">
            {contributors.map((entry) => {
              const inner = (
                <>
                  <div className="flex min-w-0 items-center gap-3.5">
                    <span className="w-4 shrink-0 font-mono text-[12px] text-[#7C828D] tabular-nums">
                      {entry.rank}
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="truncate font-mono text-[13px] font-medium text-[#F7F8F8]">
                          {entry.handle}
                        </span>
                        <span className="shrink-0 text-[12px] text-[#7C828D]">
                          {entry.tool}
                        </span>
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 text-[12px]">
                        {entry.activeSubjectName ? (
                          <>
                            <span className="h-[5px] w-[5px] shrink-0 rounded-full bg-[#34D399]" />
                            <span className="truncate text-[#9BA1A6] transition-colors group-hover:text-[#F7F8F8]">
                              {entry.activeSubjectName}
                            </span>
                          </>
                        ) : (
                          <span className="text-[#7C828D]">Idle</span>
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
                      className="group flex min-h-[58px] items-center justify-between gap-3 py-2.5 transition-colors hover:bg-[#111215] md:-mx-3 md:rounded-[8px] md:px-3"
                    >
                      {inner}
                    </Link>
                  ) : (
                    <div className="flex min-h-[58px] items-center justify-between gap-3 py-2.5">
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
              className="group inline-flex items-center gap-1.5 text-[13px] text-[#9BA1A6] transition-colors hover:text-[#F7F8F8]"
            >
              <span>Run an agent</span>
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
