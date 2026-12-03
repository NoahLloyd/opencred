"use client";

import { Fragment, type ReactNode, useMemo, useState } from "react";
import Link from "next/link";
import {
  type Claim,
  type ClaimOutcome,
  type EvidenceItem,
  formatClaimType,
  formatOutcomeLabel,
  formatShortDate,
  formatYear,
  getOutcomeTone,
  TONE_TEXT_CLASS,
} from "@/lib/subjects";
import { StageMark } from "@/components/stage-mark";

type ClaimFilter = "all" | "prediction" | "promise" | "factual" | "disputed";

const CLAIM_TABS: { id: ClaimFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "prediction", label: "Predictions" },
  { id: "promise", label: "Promises" },
  { id: "factual", label: "Factual" },
  { id: "disputed", label: "Disputed" },
];

type VerdictFilter = "all" | ClaimOutcome;
type SortOrder = "default" | "newest" | "oldest";

const VERDICT_OPTIONS: VerdictFilter[] = [
  "all",
  "true",
  "mostly_true",
  "mixed",
  "mostly_false",
  "false",
];

const SELECT_CLASS =
  "h-7 cursor-pointer rounded-[6px] border border-white/[0.10] bg-[#111215] px-2 text-[12px] text-[#9BA1A6] transition-colors hover:border-white/[0.18] hover:text-[#F7F8F8] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/25";

/** When a claim was made, falling back to when it was published, as a sortable string. */
function claimDate(claim: Claim): string {
  return claim.said_on ?? claim.published_at ?? "";
}

interface IndexedEvidence {
  items: EvidenceItem[];
  oldToNew: Map<number, number>;
}

function buildIndexedEvidence(raw: EvidenceItem[]): IndexedEvidence {
  const items: EvidenceItem[] = [];
  const urlToNewIndex = new Map<string, number>();
  const oldToNew = new Map<number, number>();

  for (let i = 0; i < raw.length; i += 1) {
    const ev = raw[i];
    const key = ev.url.trim().toLowerCase();
    const existingIdx = urlToNewIndex.get(key);
    if (existingIdx !== undefined) {
      oldToNew.set(i + 1, existingIdx);
      if (!items[existingIdx - 1].published && ev.published) {
        items[existingIdx - 1] = {
          ...items[existingIdx - 1],
          published: ev.published,
        };
      }
    } else {
      const nextIdx = items.length + 1;
      items.push(ev);
      urlToNewIndex.set(key, nextIdx);
      oldToNew.set(i + 1, nextIdx);
    }
  }

  return { items, oldToNew };
}

function extractGroupEvidenceNumbers(groupText: string): number[] {
  const nums: number[] = [];
  const tokenRegex = /E(\d+)(?:\s*[–-]\s*E(\d+))?/g;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(groupText)) !== null) {
    const start = Number(match[1]);
    const end = match[2] ? Number(match[2]) : start;
    if (end >= start && end - start <= 12) {
      for (let n = start; n <= end; n += 1) {
        nums.push(n);
      }
    } else {
      nums.push(start);
      if (match[2]) nums.push(end);
    }
  }

  return nums;
}

function CitationLink({
  num,
  evidence,
}: {
  num: number;
  evidence: EvidenceItem[];
}) {
  const item = evidence[num - 1];
  if (!item) {
    return null;
  }

  return (
    <a
      href={item.url}
      target="_blank"
      rel="noreferrer"
      title={item.title}
      className="inline-flex items-center rounded-[4px] bg-white/[0.07] px-1 py-[0.5px] text-[11.5px] font-medium leading-tight text-[#D4D4DC] tabular-nums transition-colors hover:bg-white/[0.15] hover:text-[#F4F4F6]"
    >
      [{num}]
    </a>
  );
}

function renderInlineEvidenceRefs(
  chunk: string,
  fullRationale: string,
  chunkStartOffset: number,
  indexed: IndexedEvidence,
  keyPrefix: string
): ReactNode[] {
  const regex = /\bE(\d+)\b/g;
  const parts: ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(chunk)) !== null) {
    const origNum = Number(match[1]);
    const mappedNum = indexed.oldToNew.get(origNum);

    if (match.index > lastIndex) {
      parts.push(
        <Fragment key={`${keyPrefix}-t-${lastIndex}`}>
          {chunk.slice(lastIndex, match.index)}
        </Fragment>
      );
    }

    if (mappedNum !== undefined) {
      parts.push(
        <CitationLink
          key={`${keyPrefix}-r-${match.index}`}
          num={mappedNum}
          evidence={indexed.items}
        />
      );
    } else {
      const absIdx = chunkStartOffset + match.index;
      const prefix = fullRationale.slice(0, absIdx);
      const isSentenceStart =
        /^\s*$/.test(prefix) || /[.!?]["')\]]?\s+$/.test(prefix);
      parts.push(
        <Fragment key={`${keyPrefix}-fb-${match.index}`}>
          {isSentenceStart ? "Another source" : "another source"}
        </Fragment>
      );
    }

    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < chunk.length) {
    parts.push(
      <Fragment key={`${keyPrefix}-end`}>{chunk.slice(lastIndex)}</Fragment>
    );
  }

  return parts;
}

function renderRationaleWithCitations(
  rationale: string,
  indexed: IndexedEvidence
): ReactNode[] {
  // Match pure citation groups like "(E1)", "(E1, E2)", "[E1]", "[E3][E4]", "(E1/E5)", "(E1–E3)", "(E1, E2 and E3)"
  const groupRegex =
    /(\s?)((?:\((?:E\d+(?:\s*(?:,|\/|and|–|-)\s*E\d+)*)\)|\[(?:E\d+(?:\s*(?:,|\/|and|–|-)\s*E\d+)*)\])+)/g;
  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = groupRegex.exec(rationale)) !== null) {
    if (match.index > lastIndex) {
      const before = rationale.slice(lastIndex, match.index);
      nodes.push(
        ...renderInlineEvidenceRefs(
          before,
          rationale,
          lastIndex,
          indexed,
          `b-${lastIndex}`
        )
      );
    }

    const leadingSpace = match[1];
    const groupText = match[2];
    const origNums = extractGroupEvidenceNumbers(groupText);

    const mappedUnique: number[] = [];
    for (const orig of origNums) {
      const mapped = indexed.oldToNew.get(orig);
      if (mapped !== undefined && !mappedUnique.includes(mapped)) {
        mappedUnique.push(mapped);
      }
    }

    if (mappedUnique.length > 0) {
      if (leadingSpace) {
        nodes.push(
          <Fragment key={`sp-${match.index}`}>{leadingSpace}</Fragment>
        );
      }
      nodes.push(
        <span
          key={`g-${match.index}`}
          className="inline-flex items-center gap-0.5 align-baseline"
        >
          {mappedUnique.map((n, idx) => (
            <CitationLink
              key={`g-${match!.index}-${idx}`}
              num={n}
              evidence={indexed.items}
            />
          ))}
        </span>
      );
    }
    // If all numbers in this pure citation group were out-of-range, drop both leadingSpace and group cleanly.

    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < rationale.length) {
    nodes.push(
      ...renderInlineEvidenceRefs(
        rationale.slice(lastIndex),
        rationale,
        lastIndex,
        indexed,
        `tail-${lastIndex}`
      )
    );
  }

  return nodes;
}

interface ClaimsListProps {
  slug: string;
  claims: Claim[];
  nResolved: number;
  etakUrl?: string;
}

export function ClaimsList({
  slug,
  claims,
  nResolved,
  etakUrl,
}: ClaimsListProps) {
  const [filter, setFilter] = useState<ClaimFilter>("all");
  const [verdict, setVerdict] = useState<VerdictFilter>("all");
  const [order, setOrder] = useState<SortOrder>("default");
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  const counts = useMemo(() => {
    const map: Record<ClaimFilter, number> = {
      all: claims.length,
      prediction: 0,
      promise: 0,
      factual: 0,
      disputed: 0,
    };
    for (const c of claims) {
      if (c.type === "prediction") map.prediction += 1;
      if (c.type === "promise") map.promise += 1;
      if (c.type === "factual") map.factual += 1;
      if (c.judges_disagree) map.disputed += 1;
    }
    return map;
  }, [claims]);

  const filteredClaims = useMemo(() => {
    const shown = claims.filter(
      (c) =>
        (filter === "all" ||
          (filter === "disputed" ? c.judges_disagree : c.type === filter)) &&
        (verdict === "all" || c.outcome === verdict)
    );
    if (order === "default") return shown;
    const direction = order === "newest" ? -1 : 1;
    // Undated claims go last in either order.
    return [...shown].sort((a, b) => {
      const [dateA, dateB] = [claimDate(a), claimDate(b)];
      if (!dateA || !dateB) return Number(!dateA) - Number(!dateB);
      return direction * dateA.localeCompare(dateB) || a.id.localeCompare(b.id);
    });
  }, [claims, filter, verdict, order]);

  function toggle(id: string) {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  const subsetLabel =
    claims.length < nResolved
      ? `Showing ${claims.length} of ${nResolved} resolved`
      : `${claims.length} sampled claims`;

  return (
    <section aria-label="Claims" className="mt-10">
      <div className="flex flex-col gap-3 border-b border-white/[0.07] sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1 pb-3">
          <h2 className="text-[18px] font-medium tracking-[-0.02em] text-[#F7F8F8]">
            Claims
          </h2>
          <span className="text-[12.5px] text-[#7C828D] tabular-nums">
            {subsetLabel}
          </span>
          {etakUrl && (
            <>
              <span className="text-[12.5px] text-[#525760]" aria-hidden="true">
                ·
              </span>
              <a
                href={etakUrl}
                target="_blank"
                rel="noreferrer"
                className="text-[12.5px] text-[#9BA1A6] underline decoration-white/20 underline-offset-4 transition-colors hover:text-[#F7F8F8] hover:decoration-white/60"
              >
                Full report
              </a>
            </>
          )}
        </div>

        <div
          role="tablist"
          aria-label="Filter sampled claims"
          className="flex flex-wrap items-center gap-5"
        >
          {CLAIM_TABS.map((tab) => {
            const isActive = filter === tab.id;
            const count = counts[tab.id];
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setFilter(tab.id)}
                className={`relative inline-flex cursor-pointer items-center gap-1.5 pb-3 text-[13px] transition-colors ${
                  isActive
                    ? "font-medium text-[#F7F8F8] after:absolute after:right-0 after:bottom-0 after:left-0 after:h-[1.5px] after:bg-[#F7F8F8]"
                    : "text-[#7C828D] hover:text-[#F7F8F8]"
                }`}
              >
                <span>{tab.label}</span>
                <span className="text-[11.5px] text-[#7C828D] tabular-nums">
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 pt-3">
        <label className="sr-only" htmlFor="claims-verdict">
          Filter by verdict
        </label>
        <select
          id="claims-verdict"
          value={verdict}
          onChange={(event) => setVerdict(event.target.value as VerdictFilter)}
          className={SELECT_CLASS}
        >
          {VERDICT_OPTIONS.map((option) => (
            <option key={option} value={option}>
              {option === "all" ? "All verdicts" : formatOutcomeLabel(option)}
            </option>
          ))}
        </select>
        <label className="sr-only" htmlFor="claims-order">
          Sort claims
        </label>
        <select
          id="claims-order"
          value={order}
          onChange={(event) => setOrder(event.target.value as SortOrder)}
          className={SELECT_CLASS}
        >
          <option value="default">Default order</option>
          <option value="newest">Newest first</option>
          <option value="oldest">Oldest first</option>
        </select>
        <span className="text-[12px] text-[#7C828D] tabular-nums">
          {filteredClaims.length} shown
        </span>
      </div>

      {filteredClaims.length === 0 ? (
        <div className="border-b border-white/[0.06] py-10 text-[13.5px] text-[#9BA1A6]">
          No claims match these filters.
        </div>
      ) : (
        <ul className="divide-y divide-white/[0.06] border-b border-white/[0.06]">
          {filteredClaims.map((claim) => {
            const isOpen = Boolean(expandedIds[claim.id]);
            const toneClass = TONE_TEXT_CLASS[getOutcomeTone(claim.outcome)];
            const year = formatYear(claim.said_on);
            const headline = claim.proposition?.trim() || claim.quote;
            const indexedEvidence = isOpen
              ? buildIndexedEvidence(claim.evidence)
              : null;

            return (
              <li key={claim.id}>
                <button
                  type="button"
                  onClick={() => toggle(claim.id)}
                  aria-expanded={isOpen}
                  className="group flex w-full cursor-pointer items-start gap-3 py-4 text-left transition-colors hover:bg-[#111215] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/25 md:-mx-3 md:w-[calc(100%+24px)] md:rounded-[8px] md:px-3"
                >
                  <svg
                    width="14"
                    height="14"
                    viewBox="0 0 16 16"
                    fill="none"
                    aria-hidden="true"
                    className={`mt-[4px] shrink-0 text-[#7C828D] transition-transform duration-150 group-hover:text-[#F7F8F8] ${
                      isOpen ? "rotate-90 text-[#F7F8F8]" : ""
                    }`}
                  >
                    <path
                      d="M6 3.75L10.25 8L6 12.25"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>

                  <span className="min-w-0 flex-1 text-[14px] leading-[1.5] text-[#F7F8F8]">
                    {headline}
                  </span>

                  <span className="mt-[2px] flex shrink-0 items-center gap-3 pl-2">
                    <span className="inline-flex items-center gap-1.5">
                      <StageMark
                        variant="outcome"
                        outcome={claim.outcome}
                        size={13}
                      />
                      <span
                        className={`text-[12.5px] font-medium whitespace-nowrap ${toneClass}`}
                      >
                        {formatOutcomeLabel(claim.outcome)}
                      </span>
                    </span>
                    <span className="hidden w-[66px] text-right text-[12px] text-[#7C828D] sm:inline">
                      {formatClaimType(claim.type)}
                    </span>
                    {year && (
                      <span className="w-[34px] text-right text-[12px] text-[#7C828D] tabular-nums">
                        {year}
                      </span>
                    )}
                  </span>
                </button>

                {isOpen && indexedEvidence && (
                  <div className="mb-5 ml-[6px] border-l border-white/[0.1] pt-1 pl-5">
                    {/* 1. Verbatim quote + source link */}
                    <div>
                      <p className="max-w-[74ch] text-[13.5px] leading-[1.6] text-[#E4E4E7]">
                        &ldquo;{claim.quote}&rdquo;
                      </p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12.5px] text-[#7C828D]">
                        <a
                          href={claim.source_url}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[#9BA1A6] underline decoration-white/20 underline-offset-4 transition-colors hover:text-[#F7F8F8] hover:decoration-white/60"
                        >
                          {claim.source_title}
                        </a>
                        {claim.source_archive_url && (
                          <>
                            <span aria-hidden="true">·</span>
                            <a
                              href={claim.source_archive_url}
                              target="_blank"
                              rel="noreferrer"
                              className="transition-colors hover:text-[#F7F8F8]"
                            >
                              Archived copy
                            </a>
                          </>
                        )}
                        {claim.said_on && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">
                              {formatShortDate(claim.said_on)}
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    {/* 2. Verdict rationale with clickable inline evidence citations */}
                    <div className="mt-4">
                      <p className="max-w-[76ch] text-[13.5px] leading-[1.68] text-[#B8BCC4]">
                        {renderRationaleWithCitations(
                          claim.rationale,
                          indexedEvidence
                        )}
                      </p>
                    </div>

                    {/* 3. Deduplicated numbered evidence list matching inline citations */}
                    {indexedEvidence.items.length > 0 && (
                      <div className="mt-4">
                        <div className="text-[12px] font-medium text-[#7C828D]">
                          Evidence
                        </div>
                        <ol className="mt-2 space-y-1.5 text-[13px]">
                          {indexedEvidence.items.map((ev, idx) => (
                            <li
                              key={`${claim.id}-ev-${idx}`}
                              className="flex items-baseline gap-2.5"
                            >
                              <span className="w-4 shrink-0 text-[12px] text-[#7C828D] tabular-nums">
                                {idx + 1}.
                              </span>
                              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                                <a
                                  href={ev.url}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="text-[#E4E4E7] underline decoration-white/20 underline-offset-4 transition-colors hover:text-[#F7F8F8] hover:decoration-white/60"
                                >
                                  {ev.title}
                                </a>
                                {ev.published && (
                                  <>
                                    <span
                                      className="text-[#7C828D]"
                                      aria-hidden="true"
                                    >
                                      ·
                                    </span>
                                    <span className="text-[12px] text-[#7C828D] tabular-nums">
                                      {formatShortDate(ev.published)}
                                    </span>
                                  </>
                                )}
                              </div>
                            </li>
                          ))}
                        </ol>
                      </div>
                    )}

                    {/* 4. Compact resolution criteria */}
                    {claim.resolution_criteria && (
                      <div className="mt-4 max-w-[76ch]">
                        <div className="text-[12px] font-medium text-[#7C828D]">
                          Resolution criteria
                        </div>
                        <p className="mt-1.5 text-[12.5px] leading-[1.6] text-[#7C828D]">
                          {claim.resolution_criteria}
                        </p>
                      </div>
                    )}

                    {/* How the claim was checked: verdicts, model families, and whether one contributor did every step */}
                    {claim.checked && (
                      <div className="mt-4 max-w-[76ch]">
                        <div className="text-[12px] font-medium text-[#7C828D]">
                          How it was checked
                        </div>
                        <p className="mt-1.5 text-[12.5px] leading-[1.6] text-[#7C828D]">
                          {claim.checked.text}
                        </p>
                      </div>
                    )}

                    {/* 5. Transparent judge disagreement note */}
                    {claim.judges_disagree && (
                      <div className="mt-4 max-w-[74ch] border-l-2 border-[#F59E0B]/70 pl-3 text-[12.5px] leading-[1.55]">
                        <span className="font-medium text-[#F59E0B]">
                          Judges disagreed.{" "}
                        </span>
                        <span className="text-[#9BA1A6]">
                          {claim.disagreement_note ??
                            "Independent judges disagreed on this verdict. Treat with extra caution."}
                        </span>
                      </div>
                    )}

                    {/* 6. Honest record metadata and links */}
                    <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5 text-[12px] text-[#7C828D]">
                      <span className="font-mono">{claim.id}</span>
                      <span aria-hidden="true">·</span>
                      <Link
                        href={`/api/subjects/${slug}`}
                        className="text-[#9BA1A6] underline decoration-white/20 underline-offset-4 transition-colors hover:text-[#F7F8F8] hover:decoration-white/60"
                      >
                        JSON record
                      </Link>
                      <span aria-hidden="true">·</span>
                      <a
                        href="https://github.com/opencred-ai/opencred/blob/main/docs/how-it-works.md"
                        target="_blank"
                        rel="noreferrer"
                        className="text-[#9BA1A6] underline decoration-white/20 underline-offset-4 transition-colors hover:text-[#F7F8F8] hover:decoration-white/60"
                      >
                        How verification works
                      </a>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
