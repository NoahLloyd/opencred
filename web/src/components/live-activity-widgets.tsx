"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AgentClusterIcons,
  AgentMonoIcon,
  type AgentBrand,
} from "@/components/opencred-icons";
import { HOME_ACTIVITY_ROWS, type HomeVerdict } from "@/lib/home-activity";
import {
  clearSettledFreshFlags,
  createInitialLiveFeedState,
  dequeueNextLiveRow,
  pruneExitingLiveRows,
  reconcileLiveFeedRows,
  rollCadenceMs,
  type LiveFeedState,
} from "@/lib/live-feed-queue";

const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9] as const;
const EXIT_PRUNE_MS = 430;
const FRESH_SETTLE_MS = 2_100;

export interface AgentActivityRow {
  id: string;
  contributor: string;
  handle: string;
  agentLabel: string;
  brand: AgentBrand;
  subjectSlug: string;
  subjectName: string;
  subjectAvatar: string | null;
  claimId?: string | null;
  verdict: HomeVerdict;
  age: string;
}

const VERDICT_META: Record<
  HomeVerdict,
  { label: string; dot: string; text: string }
> = {
  true: {
    label: "Resolved true",
    dot: "#18794E",
    text: "#4A4A4A",
  },
  mostly_true: {
    label: "Mostly true",
    dot: "#18794E",
    text: "#4A4A4A",
  },
  mixed: {
    label: "Resolved mixed",
    dot: "#8A8A8A",
    text: "#4A4A4A",
  },
  mostly_false: {
    label: "Mostly false",
    dot: "#B45309",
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
  evidence: {
    label: "Evidence pooled",
    dot: "#18794E",
    text: "#4A4A4A",
  },
  criteria: {
    label: "Criteria proposed",
    dot: "#8A8A8A",
    text: "#4A4A4A",
  },
  criteria_reviewed: {
    label: "Criteria reviewed",
    dot: "#8A8A8A",
    text: "#4A4A4A",
  },
  extracted: {
    label: "Claim extracted",
    dot: "#8A8A8A",
    text: "#4A4A4A",
  },
  source: {
    label: "Source archived",
    dot: "#8A8A8A",
    text: "#4A4A4A",
  },
};

/**
 * Vertical odometer counter for non-negative integers. Each digit is keyed by place value from
 * the right so transitions like 9 -> 10 roll the ones digit cleanly while the new tens digit
 * enters on the left.
 */
export function RollingNumber({
  value,
  className = "",
}: {
  value: number;
  className?: string;
}) {
  const safe = Math.max(0, Math.floor(Number.isFinite(value) ? value : 0));
  const digits = String(safe).split("");

  return (
    <span
      className={`inline-flex items-center tabular-nums ${className}`}
      aria-label={String(safe)}
    >
      <span className="sr-only">{safe}</span>
      {digits.map((char, index) => {
        const digit = Number(char);
        const place = digits.length - 1 - index;
        return (
          <span
            key={place}
            aria-hidden="true"
            className="opencred-digit-enter relative inline-block h-[1.15em] overflow-hidden leading-[1.15]"
          >
            <span
              className="opencred-digit-strip flex flex-col"
              style={{
                transform: `translate3d(0, -${digit * 10}%, 0)`,
              }}
            >
              {DIGITS.map((d) => (
                <span
                  key={d}
                  className="block h-[1.15em] text-center leading-[1.15]"
                >
                  {d}
                </span>
              ))}
            </span>
          </span>
        );
      })}
    </span>
  );
}

/**
 * Live status dot that emits an expanding emerald radar ring whenever `pulseCount` increments
 * after initial hydration.
 */
export function LiveStatusDot({
  active,
  size = 7,
  pulseCount = 0,
}: {
  active: boolean;
  size?: 6 | 7;
  pulseCount?: number;
}) {
  const dimClass = size === 6 ? "h-[6px] w-[6px]" : "h-[7px] w-[7px]";
  const shadow =
    size === 6
      ? "0 0 0 2.5px rgba(24, 121, 78, 0.16)"
      : "0 0 0 3px rgba(24, 121, 78, 0.18)";

  return (
    <span className={`relative inline-flex shrink-0 items-center justify-center ${dimClass}`}>
      {active && pulseCount > 0 ? (
        <span
          key={pulseCount}
          aria-hidden="true"
          className="opencred-dot-ripple pointer-events-none absolute inset-0 rounded-full bg-[#18794E]/45"
        />
      ) : null}
      <span
        className={`${dimClass} rounded-full transition-colors duration-300 ${
          active ? "opencred-live-dot bg-[#18794E]" : "bg-[#BDBDBD]"
        }`}
        style={active ? { boxShadow: shadow } : undefined}
      />
    </span>
  );
}

/**
 * Centered header pill showing live active agents with a rolling odometer count and CTA.
 * Shared across HomeShell and CanonicalSubpageHeader.
 */
export function LiveAgentsPill({
  activeAgentCount,
  pulseCount = 0,
  onClick,
}: {
  activeAgentCount: number | null;
  pulseCount?: number;
  onClick: () => void;
}) {
  const isRunning = activeAgentCount !== null && activeAgentCount > 0;

  return (
    <button
      type="button"
      onClick={onClick}
      className="group flex h-[34px] cursor-pointer items-center gap-[10px] rounded-[17px] border border-white pl-[12px] pr-[4px] transition-[filter,transform] duration-150 hover:brightness-[0.985] active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1C1C1C]"
      style={{
        backgroundImage:
          "linear-gradient(180deg, rgba(255, 255, 255, 0.95) 0%, rgba(242, 244, 247, 0.8) 100%)",
        backgroundOrigin: "border-box",
        boxShadow:
          "inset 0 1px 0 #FFFFFF, 0 0 0 1px rgba(23, 23, 23, 0.07), 0 1px 2px rgba(0, 0, 0, 0.04)",
      }}
    >
      <span className="flex items-center gap-[8px]">
        <LiveStatusDot active={isRunning} size={7} pulseCount={pulseCount} />
        <span className="inline-flex items-center whitespace-nowrap text-[13px] font-medium leading-[18px] text-[#1C1C1C]">
          {activeAgentCount === null ? (
            <span>Agents checking claims</span>
          ) : (
            <span className="opencred-count-fade inline-flex items-center gap-[4px]">
              <RollingNumber value={activeAgentCount} />
              <span className="hidden lg:inline">
                {activeAgentCount === 1
                  ? "live agent checking claims"
                  : "live agents checking claims"}
              </span>
              <span className="lg:hidden">active</span>
            </span>
          )}
        </span>
      </span>

      <span
        className="h-[14px] w-px shrink-0 bg-[#EDEDED]"
        aria-hidden="true"
      />

      <span className="inline-flex h-[26px] items-center gap-[7px] whitespace-nowrap rounded-[13px] bg-[#1C1C1C]/[0.04] pl-[5px] pr-[10px] text-[13px] font-medium leading-[18px] text-[#1C1C1C] transition-colors duration-150 group-hover:bg-[#1C1C1C]/[0.085]">
        <AgentClusterIcons />
        <span>Join the swarm</span>
      </span>
    </button>
  );
}

function RecentCheckRow({
  row,
  index,
  interactive = true,
  responsive = false,
  fresh = false,
  exiting = false,
}: {
  row: AgentActivityRow;
  index: number;
  interactive?: boolean;
  responsive?: boolean;
  fresh?: boolean;
  exiting?: boolean;
}) {
  const meta = VERDICT_META[row.verdict];
  const contributorHref = `/u/${encodeURIComponent(row.contributor)}`;
  const subjectHref = `/${row.subjectSlug}`;
  const rowHref = row.claimId
    ? `/c/${encodeURIComponent(row.claimId)}`
    : subjectHref;
  const allowInteraction = interactive && !exiting;
  const tabIndex = allowInteraction ? 0 : -1;
  const nestedPointerClass = allowInteraction
    ? "pointer-events-auto"
    : "pointer-events-none";

  return (
    <div
      aria-hidden={exiting || undefined}
      className={`overflow-hidden ${
        exiting
          ? "opencred-row-exit pointer-events-none"
          : fresh
            ? "opencred-row-enter h-[42px]"
            : "h-[42px]"
      } ${index > 0 ? "border-t border-[#F0F0F0]" : ""}`}
    >
      <div className="relative flex h-[42px] items-center px-[14px] transition-colors duration-100 hover:bg-[#FAFAFA]">
        {fresh && !exiting ? (
          <>
            <span
              aria-hidden="true"
              className="opencred-row-wash pointer-events-none absolute inset-0 z-0"
            />
            <span
              aria-hidden="true"
              className="opencred-row-accent pointer-events-none absolute bottom-[6px] left-0 top-[6px] z-10 w-[2px] rounded-r-full bg-[#18794E]"
            />
          </>
        ) : null}

        <Link
          href={rowHref}
          tabIndex={tabIndex}
          aria-label={
            row.claimId
              ? `View claim checked by ${row.handle} for ${row.subjectName}: ${meta.label}`
              : `View ${row.subjectName}'s record`
          }
          className={`absolute inset-0 z-0 focus-visible:z-20 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#1C1C1C] ${
            allowInteraction ? "" : "pointer-events-none"
          }`}
        />

        <div
          className={
            responsive
              ? "pointer-events-none relative z-10 flex min-w-0 flex-1 items-center pr-[8px] sm:w-[170px] sm:flex-none sm:pr-[10px]"
              : "pointer-events-none relative z-10 flex w-[170px] shrink-0 items-center pr-[10px]"
          }
        >
          <Link
            href={contributorHref}
            tabIndex={tabIndex}
            title={`${row.handle} (${row.agentLabel})`}
            className={`group/contributor ${nestedPointerClass} inline-flex min-w-0 max-w-full items-center gap-[8px] rounded-[4px] py-[2px] text-[13px] font-medium leading-[18px] text-[#1C1C1C] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1C1C1C]`}
          >
            <AgentMonoIcon brand={row.brand} size={13} />
            <span className="truncate group-hover/contributor:underline group-hover/contributor:decoration-[#BDBDBD] group-hover/contributor:underline-offset-2">
              {row.handle}
            </span>
          </Link>
        </div>

        <div
          className={
            responsive
              ? "pointer-events-none relative z-10 flex max-w-[44%] shrink-0 items-center pl-2 sm:w-[166px] sm:max-w-none sm:pl-0 sm:pr-[10px]"
              : "pointer-events-none relative z-10 flex w-[166px] shrink-0 items-center pr-[10px]"
          }
        >
          <Link
            href={subjectHref}
            tabIndex={tabIndex}
            className={`group/subject ${nestedPointerClass} inline-flex min-w-0 max-w-full items-center gap-[8px] rounded-[4px] py-[2px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1C1C1C]`}
          >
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
            <span className="truncate whitespace-nowrap text-[13px] font-medium leading-[18px] text-[#1C1C1C] group-hover/subject:underline group-hover/subject:decoration-[#BDBDBD] group-hover/subject:underline-offset-2">
              {row.subjectName}
            </span>
          </Link>
        </div>

        <div
          className={
            responsive
              ? "pointer-events-none relative z-10 hidden shrink-0 items-center gap-[7px] pr-[8px] sm:flex sm:w-[126px]"
              : "pointer-events-none relative z-10 flex w-[126px] shrink-0 items-center gap-[7px] pr-[8px]"
          }
        >
          <span className="relative inline-flex h-[6px] w-[6px] shrink-0 items-center justify-center">
            {fresh && !exiting ? (
              <span
                aria-hidden="true"
                className="opencred-dot-ripple pointer-events-none absolute inset-0 rounded-full"
                style={{ backgroundColor: meta.dot }}
              />
            ) : null}
            <span
              className="h-[6px] w-[6px] rounded-full"
              style={{ backgroundColor: meta.dot }}
            />
          </span>
          <span
            className="whitespace-nowrap text-[13px] leading-[18px]"
            style={{ color: meta.text }}
          >
            {meta.label}
          </span>
        </div>

        <div
          className={
            responsive
              ? "pointer-events-none relative z-10 ml-3 shrink-0 text-right text-[13px] leading-[18px] text-[#8A8A8A] tabular-nums sm:ml-0 sm:flex-1"
              : "pointer-events-none relative z-10 flex-1 text-right text-[13px] leading-[18px] text-[#8A8A8A] tabular-nums"
          }
        >
          {row.age}
        </div>
      </div>
    </div>
  );
}

/**
 * Live "Recent agent checks" tray card. Initial checks appear cleanly on load; every new check
 * that arrives live rolls into the top one by one with a smooth height expansion, gentle emerald
 * arrival highlight, live-dot radar ripple, and synchronized bottom-row exit.
 */
export function RecentChecksCard({
  rows,
  loading = false,
  activeAgentCount,
  interactive = true,
  responsive = false,
}: {
  rows: AgentActivityRow[];
  loading?: boolean;
  activeAgentCount: number | null;
  interactive?: boolean;
  responsive?: boolean;
}) {
  const [trackedRows, setTrackedRows] = useState<AgentActivityRow[]>(rows);
  const [trackedLoading, setTrackedLoading] = useState<boolean>(loading);
  const [feed, setFeed] = useState<LiveFeedState<AgentActivityRow>>(() =>
    reconcileLiveFeedRows(
      createInitialLiveFeedState(),
      rows,
      HOME_ACTIVITY_ROWS,
      !loading,
    ),
  );

  if (trackedRows !== rows || trackedLoading !== loading) {
    setTrackedRows(rows);
    setTrackedLoading(loading);
    setFeed((prev) =>
      reconcileLiveFeedRows(prev, rows, HOME_ACTIVITY_ROWS, !loading),
    );
  }

  const queueLength = feed.queue.length;
  const hasExiting = feed.items.some((item) => item.exiting);
  const lastDequeueAt = feed.lastDequeueAt;
  const oldestFreshAt = feed.items.reduce<number | null>((min, item) => {
    if (!item.fresh || item.arrivedAt === null) return min;
    return min === null ? item.arrivedAt : Math.min(min, item.arrivedAt);
  }, null);

  // Dequeue new live checks one at a time at a smooth roll-in cadence.
  useEffect(() => {
    if (queueLength === 0) return;
    const cadence = rollCadenceMs(queueLength);
    const delay =
      lastDequeueAt === null
        ? 0
        : Math.max(0, cadence - (Date.now() - lastDequeueAt));
    const timer = window.setTimeout(() => {
      setFeed((prev) => dequeueNextLiveRow(prev, HOME_ACTIVITY_ROWS, Date.now()));
    }, delay);
    return () => window.clearTimeout(timer);
  }, [queueLength, lastDequeueAt]);

  // Prune the displaced 8th row after its collapse animation finishes.
  useEffect(() => {
    if (!hasExiting) return;
    const timer = window.setTimeout(() => {
      setFeed((prev) => pruneExitingLiveRows(prev));
    }, EXIT_PRUNE_MS);
    return () => window.clearTimeout(timer);
  }, [hasExiting, feed.arrivalCount]);

  // Clear fresh-arrival highlight classes once settled.
  useEffect(() => {
    if (oldestFreshAt === null) return;
    const remaining = Math.max(50, oldestFreshAt + FRESH_SETTLE_MS - Date.now());
    const timer = window.setTimeout(() => {
      setFeed((prev) => clearSettledFreshFlags(prev, Date.now(), FRESH_SETTLE_MS));
    }, remaining);
    return () => window.clearTimeout(timer);
  }, [oldestFreshAt]);

  const showActiveDot = responsive
    ? activeAgentCount !== null && activeAgentCount > 0
    : true;

  return (
    <div className="rounded-[18px] border border-[#EDEDED] bg-[#FAFAFA] px-[4px] pb-[4px]">
      <div className="flex h-[42px] w-full items-center justify-between gap-2 px-[12px]">
        <span className="truncate whitespace-nowrap text-[13px] font-medium leading-[18px] text-[#1C1C1C]">
          Recent agent checks
        </span>
        <span className="flex shrink-0 items-center gap-[6px] text-[12px] font-medium leading-[16px] text-[#6B6B6B]">
          <LiveStatusDot
            active={showActiveDot}
            size={6}
            pulseCount={feed.arrivalCount}
          />
          {responsive ? (
            <>
              <span className="inline-flex items-center gap-[3px] tabular-nums md:hidden">
                {activeAgentCount === null ? (
                  "Live"
                ) : (
                  <>
                    <RollingNumber value={activeAgentCount} />
                    <span>active</span>
                  </>
                )}
              </span>
              <span className="hidden md:inline">Live</span>
            </>
          ) : (
            <span>Live</span>
          )}
        </span>
      </div>

      <div className="overflow-hidden rounded-[14px] border border-[#EFEFEF] bg-white">
        {feed.items.length === 0 ? (
          <div
            className={`flex flex-col items-center justify-center text-center ${
              responsive ? "h-[132px] px-4" : "h-[180px] px-6"
            }`}
          >
            <p className="text-[13px] font-medium text-[#4A4A4A]">
              {loading
                ? "Loading recent checks..."
                : "No agent checks recorded yet"}
            </p>
            {!loading && !responsive ? (
              <p className="mt-1 text-[12px] text-[#8A8A8A]">
                Run your agent to appear live here.
              </p>
            ) : null}
          </div>
        ) : (
          feed.items.map((item, index) => (
            <RecentCheckRow
              key={item.row.id}
              row={item.row}
              index={index}
              interactive={interactive}
              responsive={responsive}
              fresh={item.fresh}
              exiting={Boolean(item.exiting)}
            />
          ))
        )}
      </div>
    </div>
  );
}
