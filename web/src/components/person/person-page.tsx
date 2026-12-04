"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import {
  normalizeConfidence,
  type Claim,
  type ConfidenceLevel,
  type SubScoreKey,
  type Subject,
} from "@/lib/subjects";
import {
  claimLabel,
  claimTypeLabel,
  detectSourceKind,
  extractYear,
  formatDateHuman,
  formatDateMonthYear,
  hostLabel,
  judgesLabel,
  outcomeMeta,
  parseRationaleParts,
  RECEIPT_COLORS,
  safeHttpUrl,
  scoreInk,
} from "@/lib/receipt-format";
import { AgentClusterIcons, XPlatformIcon } from "@/components/opencred-icons";
import {
  SearchCommandModal,
  type SearchableSubject,
} from "@/components/search-command-modal";
import { startVisiblePoll } from "@/components/visible-poll";

/** How often the page asks the subjects API for the person's current record. */
const REFRESH_MS = 60_000;

const CONTRIBUTE_URL = "/about#contribute";

type SortOrder = "featured" | "newest" | "oldest";

const CATEGORY_ORDER: { key: SubScoreKey; label: string; type: Claim["type"] | null }[] = [
  { key: "factual", label: "Factual", type: "factual" },
  { key: "promise", label: "Promises", type: "promise" },
  { key: "prediction", label: "Predictions", type: "prediction" },
  { key: "guidance", label: "Guidance", type: null },
];

// ------------------------------------------------------------------ marks and icons

function piePath(share: number): string {
  const clamped = Math.max(0, Math.min(1, share));
  const angle = clamped * 2 * Math.PI;
  const x = Math.round((7 + 3.5 * Math.sin(angle)) * 100) / 100;
  const y = Math.round((7 - 3.5 * Math.cos(angle)) * 100) / 100;
  return `M7 7V3.5A3.5 3.5 0 ${clamped > 0.5 ? 1 : 0} 1 ${x} ${y}Z`;
}

/** The pie ring used for scores and outcomes; dashed and empty when there is nothing to fill. */
function PieRing({
  share,
  color,
  size,
  dashed = false,
  segmented = false,
}: {
  share: number | null;
  color: string;
  size: number;
  /** An empty dashed ring: nothing to show yet. */
  dashed?: boolean;
  /** A segmented ring around the fill: a medium-confidence score. */
  segmented?: boolean;
}) {
  return (
    <svg width={size} height={size} viewBox="0 0 14 14" aria-hidden="true" className="block shrink-0">
      <circle
        cx="7"
        cy="7"
        r="5.5"
        fill="none"
        stroke={color}
        strokeWidth={dashed ? 1.4 : 1.5}
        pathLength={segmented ? 16 : undefined}
        strokeDasharray={dashed ? "2.4 2.2" : segmented ? "1.15 0.85" : undefined}
        strokeDashoffset={segmented ? 0.5 : undefined}
      />
      {share !== null &&
        (share >= 0.995 ? (
          <circle cx="7" cy="7" r="3.5" fill={color} />
        ) : share > 0.005 ? (
          <path d={piePath(share)} fill={color} />
        ) : null)}
    </svg>
  );
}

function ScoreRing({ score, confidence, size }: { score: number; confidence: ConfidenceLevel; size: number }) {
  if (confidence === "low") return <PieRing share={null} color={RECEIPT_COLORS.faint} size={size} dashed />;
  return <PieRing share={score / 100} color={scoreInk(score).mark} size={size} segmented={confidence === "medium"} />;
}

const OUTCOME_SHARE: Record<string, { share: number; color: string }> = {
  true: { share: 1, color: RECEIPT_COLORS.good },
  mostly_true: { share: 0.75, color: RECEIPT_COLORS.good },
  mixed: { share: 0.5, color: RECEIPT_COLORS.neutral },
  mostly_false: { share: 0.25, color: RECEIPT_COLORS.lowMark },
  false: { share: 0.1, color: RECEIPT_COLORS.lowMark },
};

function OutcomeRing({ outcome, size = 15 }: { outcome: string; size?: number }) {
  const meta = OUTCOME_SHARE[(outcome ?? "").toLowerCase()];
  if (!meta) return <PieRing share={null} color={RECEIPT_COLORS.faint} size={size} dashed />;
  return <PieRing share={meta.share} color={meta.color} size={size} />;
}

function OpencredMark({ size = 15, color = "#1C1C1C" }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true" className="block shrink-0">
      <circle cx="10" cy="10" r="8.25" fill="none" stroke={color} strokeWidth="1.6" />
      <path d="M10 10V4.5A5.5 5.5 0 1 1 6.2 14Z" fill={color} />
    </svg>
  );
}

function SearchGlyph({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className="block shrink-0">
      <circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <path d="M16 16l4.5 4.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function LinkGlyph({ size = 13 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className="block shrink-0">
      <path
        d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function ExternalGlyph({ size = 13 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className="block shrink-0">
      <path
        d="M14 4h6v6M20 4l-9 9M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function ShareGlyph({ size = 13 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className="block shrink-0">
      <path
        d="M12 15V3M7.5 7.5 12 3l4.5 4.5M5 12v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function DocGlyph() {
  return (
    <svg width="13" height="13" viewBox="0 0 16 16" aria-hidden="true" className="block shrink-0">
      <path
        d="M4 1.75h5l3.5 3.5v8a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-10.5a1 1 0 0 1 1-1Z"
        fill="none"
        stroke="#A3A3A3"
        strokeWidth="1.25"
        strokeLinejoin="round"
      />
      <path d="M9 1.75V5.25h3.5" fill="none" stroke="#A3A3A3" strokeWidth="1.25" strokeLinejoin="round" />
    </svg>
  );
}

function Chevron({ direction = "right", size = 11, color = "#A3A3A3" }: { direction?: "right" | "down" | "left"; size?: number; color?: string }) {
  const d = direction === "down" ? "M7 10l5 5 5-5" : direction === "left" ? "M14 7l-5 5 5 5" : "M10 7l5 5-5 5";
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className="block shrink-0">
      <path d={d} fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function PersonAvatar({ subject, size, rounded = "full" }: { subject: Subject; size: number; rounded?: "full" }) {
  const initials = subject.name
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
  if (!subject.avatar) {
    return (
      <span
        aria-hidden="true"
        style={{ width: size, height: size, fontSize: Math.max(9, Math.round(size * 0.36)) }}
        className={`inline-flex shrink-0 select-none items-center justify-center rounded-${rounded} border border-black/[0.08] bg-[#F3F3F3] font-medium text-[#6B6B6B]`}
      >
        {initials}
      </span>
    );
  }
  return (
    // Local static portraits under /public/avatars.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={subject.avatar}
      alt=""
      width={size}
      height={size}
      style={{ width: size, height: size }}
      className="shrink-0 rounded-full border border-black/[0.08] object-cover object-top"
    />
  );
}

// ------------------------------------------------------------------ record helpers

interface CategoryRow {
  key: SubScoreKey;
  label: string;
  type: Claim["type"] | null;
  score: number;
  count: number;
  confidence: ConfidenceLevel;
}

function categoryRows(subject: Subject): CategoryRow[] {
  if (subject.insufficient_record) return [];
  const rows: CategoryRow[] = [];
  for (const item of CATEGORY_ORDER) {
    const data = subject.sub_scores?.[item.key];
    if (!data) continue;
    rows.push({
      key: item.key,
      label: item.label,
      type: item.type,
      score: data.score,
      count: Math.round(data.n_resolved),
      confidence: normalizeConfidence(data.confidence),
    });
  }
  return rows;
}

function claimTime(claim: Claim): string {
  return claim.said_on ?? claim.published_at ?? "";
}

function sortClaims(claims: Claim[], order: SortOrder): Claim[] {
  if (order === "featured") return claims;
  const sorted = claims.slice().sort((a, b) => claimTime(a).localeCompare(claimTime(b)));
  return order === "newest" ? sorted.reverse() : sorted;
}

interface SourceRow {
  num: number;
  title: string;
  url: string;
  host: string;
  date: string;
}

/**
 * The claim's sources, listed once each. A record can cite the same address more than once (E1 and E2
 * both pointing at one filing), so repeats are folded into the first and `numberFor` maps every
 * citation in the rationale onto the row it now belongs to.
 */
function claimSources(claim: Claim): { rows: SourceRow[]; numberFor: Map<number, number> } {
  const rows: SourceRow[] = [];
  const numberFor = new Map<number, number>();
  const byUrl = new Map<string, number>();
  (claim.evidence ?? []).forEach((item, idx) => {
    const url = safeHttpUrl(item?.url);
    if (!item?.title || !url) return;
    const key = url.toLowerCase();
    const existing = byUrl.get(key);
    if (existing !== undefined) {
      numberFor.set(idx + 1, existing);
      const row = rows[existing - 1];
      if (row && !row.date && item.published) row.date = formatDateMonthYear(item.published);
      return;
    }
    const num = rows.length + 1;
    byUrl.set(key, num);
    numberFor.set(idx + 1, num);
    rows.push({ num, title: item.title, url, host: hostLabel(url), date: formatDateMonthYear(item.published) });
  });
  return { rows, numberFor };
}

// ------------------------------------------------------------------ score lockup

function ScoreLockup({ subject, compact = false }: { subject: Subject; compact?: boolean }) {
  const confidence = normalizeConfidence(subject.confidence);
  const range = Array.isArray(subject.interval_80) && subject.interval_80.length === 2 ? subject.interval_80 : null;

  if (subject.insufficient_record) {
    return (
      <div className="flex items-baseline justify-between pt-[14px]">
        <span className="text-[14px] font-medium leading-[20px] text-[#4A4A4A]">Insufficient record</span>
        <span className="text-[12px] leading-[16px] text-[#8A8A8A] tabular-nums">
          {subject.n_resolved} of 5 claims
        </span>
      </div>
    );
  }

  const ink = confidence === "low" ? { mark: RECEIPT_COLORS.faint, text: "#4A4A4A" } : scoreInk(subject.score);
  const lo = range ? Math.max(0, Math.min(100, range[0])) : null;
  const hi = range ? Math.max(0, Math.min(100, range[1])) : null;

  return (
    <>
      <div className="flex items-baseline justify-between pt-[14px]">
        <div className="flex items-baseline gap-[6px]">
          <span className="self-center">
            <ScoreRing score={subject.score} confidence={confidence} size={16} />
          </span>
          {confidence === "low" ? (
            <span className="text-[14px] font-medium leading-[20px] text-[#4A4A4A]">Low confidence</span>
          ) : (
            <span
              className={`${compact ? "text-[20px]" : "text-[20px]"} font-medium leading-[20px] tracking-[-0.02em] tabular-nums`}
              style={{ color: ink.text }}
            >
              {Math.round(subject.score)}
            </span>
          )}
        </div>
        {lo !== null && hi !== null && (
          <span className="text-[12px] leading-[16px] text-[#8A8A8A] tabular-nums">
            {Math.round(lo)} to {Math.round(hi)}
          </span>
        )}
      </div>
      {lo !== null && hi !== null && (
        <div className="pt-[8px]">
          <div
            className="relative h-[10px] w-full"
            role="img"
            aria-label={`80% range ${Math.round(lo)} to ${Math.round(hi)} out of 100`}
          >
            <div className="absolute top-[3px] left-0 h-[4px] w-full rounded-[2px] bg-[#EAEAEA]" />
            <div
              className="absolute top-[3px] h-[4px] rounded-[2px] bg-[#CFCFCF]"
              style={{ left: `${lo}%`, width: `${Math.max(0.5, hi - lo)}%` }}
            />
            {confidence !== "low" && (
              <div
                className="absolute top-0 h-[10px] w-[2px] -translate-x-1/2 rounded-[1px]"
                style={{ left: `${Math.max(0, Math.min(100, subject.score))}%`, backgroundColor: ink.mark }}
              />
            )}
          </div>
        </div>
      )}
    </>
  );
}

// ------------------------------------------------------------------ receipt parts

function ClaimTray({ subject, claim }: { subject: Subject; claim: Claim }) {
  const kind = detectSourceKind(claim.source_url);
  const sourceUrl = safeHttpUrl(claim.source_url);
  const host = hostLabel(sourceUrl);
  const date = formatDateHuman(claim.said_on);
  const isSocial = kind === "x" || kind === "bluesky";
  const text = (claim.quote || claim.proposition || "").trim();
  const handle =
    kind === "x" && subject.x_handle
      ? `@${subject.x_handle}`
      : kind === "bluesky" && subject.bluesky_handle
        ? `@${subject.bluesky_handle}`
        : host;

  let floorLeft: ReactNode;
  let card: ReactNode;
  if (isSocial) {
    card = (
      <div className="flex flex-col gap-[11px] rounded-[10px] border border-[#EAEAEA] bg-white px-[17px] pt-[15px] pb-[14px] shadow-[0_1px_2px_rgba(0,0,0,0.024)]">
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-[10px]">
            <PersonAvatar subject={subject} size={38} />
            <div className="flex min-w-0 flex-col gap-[1px]">
              <span className="truncate text-[14.5px] font-bold leading-[19px] text-[#0F1419]">{subject.name}</span>
              {handle && <span className="truncate text-[13.5px] leading-[17px] text-[#536471]">{handle}</span>}
            </div>
          </div>
          {kind === "x" && <XPlatformIcon size={19} color="#0F1419" />}
        </div>
        <p className="text-[14.5px] leading-[21px] whitespace-pre-line text-[#0F1419] [font-variant-numeric:tabular-nums]">
          {text}
        </p>
      </div>
    );
    floorLeft = (
      <>
        <span className="text-[11.5px] font-medium leading-[15px] text-[#525252]">
          {kind === "x" ? "Post on X" : "Post on Bluesky"}
        </span>
        {handle && <span className="truncate text-[11.5px] leading-[15px] text-[#737373]">{handle}</span>}
      </>
    );
  } else {
    const stripped = text.replace(/^[“"]|[”"]$/g, "").trim();
    card = (
      <div className="rounded-[10px] border border-[#EAEAEA] bg-white px-[19px] pt-[16px] pb-[17px] shadow-[0_1px_2px_rgba(0,0,0,0.024)]">
        <p className="text-[15px] leading-[22px] font-medium tracking-[-0.005em] text-[#1C1C1C] [text-wrap:pretty]">
          {stripped ? `“${stripped}”` : ""}
        </p>
      </div>
    );
    floorLeft = (
      <>
        <PersonAvatar subject={subject} size={18} />
        <span className="shrink-0 text-[11.5px] font-medium leading-[15px] text-[#1C1C1C]">{subject.name}</span>
        {(claim.source_title || host) && (
          <span className="truncate text-[11.5px] leading-[15px] text-[#737373]">{claim.source_title || host}</span>
        )}
      </>
    );
  }

  return (
    <div className="flex flex-col rounded-[14px] border border-[#EBEBEB] bg-[#F7F7F7] p-[5px]">
      {card}
      <div className="flex items-center justify-between gap-4 px-[12px] pt-[8px] pb-[4px]">
        <div className="flex min-w-0 items-center gap-[6px]">{floorLeft}</div>
        {sourceUrl ? (
          <a
            href={sourceUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex shrink-0 items-center gap-[5px] text-[11.5px] leading-[15px] text-[#8A8A8A] tabular-nums transition-colors hover:text-[#1C1C1C]"
          >
            {date || (isSocial ? "Original post" : "Original source")}
            <span aria-hidden="true" className="text-[#A3A3A3]">
              ↗
            </span>
          </a>
        ) : date ? (
          <span className="shrink-0 text-[11.5px] leading-[15px] text-[#8A8A8A] tabular-nums">{date}</span>
        ) : null}
      </div>
    </div>
  );
}

function Verdict({
  claim,
  numberFor,
  onCite,
}: {
  claim: Claim;
  numberFor: Map<number, number>;
  onCite: (num: number) => void;
}) {
  const meta = outcomeMeta(claim.outcome);
  const parts = parseRationaleParts(claim.rationale).map((part) =>
    part.kind === "cite"
      ? {
          kind: "cite" as const,
          nums: [...new Set(part.nums.map((n) => numberFor.get(n)).filter((n): n is number => n !== undefined))],
        }
      : part
  );
  return (
    <div className="flex flex-col pt-[22px]">
      <div className="flex items-center justify-between gap-4 pb-[10px]">
        <div className="flex items-center gap-[8px]">
          <OutcomeRing outcome={claim.outcome} />
          <h2 className="text-[15px] font-semibold leading-[20px] tracking-[-0.015em] text-[#1C1C1C]">{meta.label}</h2>
        </div>
        <Link
          href={CONTRIBUTE_URL}
          className="inline-flex shrink-0 items-center rounded-[7px] border border-[#E2E2E2] bg-white px-[10px] py-[4px] text-[11.5px] font-medium leading-[15px] text-[#1C1C1C] shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition-colors hover:border-[#D0D0D0] hover:bg-[#FCFCFC]"
        >
          Check with your agent ↗
        </Link>
      </div>
      {parts.length > 0 && (
        <p className="text-[13px] leading-[21px] text-[#333333] tabular-nums">
          {parts.map((part, idx) =>
            part.kind === "text" ? (
              <span key={idx}>{part.text}</span>
            ) : (
              <span key={idx}>
                {part.nums.map((num) => (
                  <button
                    key={num}
                    type="button"
                    onClick={() => onCite(num)}
                    aria-label={`Jump to source ${num}`}
                    className="ml-[3px] inline cursor-pointer align-baseline text-[11px] font-medium text-[#8A8A8A] transition-colors hover:text-[#1C1C1C]"
                  >
                    [{num}]
                  </button>
                ))}
              </span>
            )
          )}
        </p>
      )}
      {claim.checked?.counted_in_scores === false && (
        <p className="pt-[8px] text-[12px] leading-[18px] text-[#8A8A8A]">
          Shown on this page, and not yet counted in the scores: fewer than two accounts have judged it.
        </p>
      )}
    </div>
  );
}

function AgentChecks({
  claim,
  expanded,
  onToggle,
}: {
  claim: Claim;
  expanded: boolean;
  onToggle: () => void;
}) {
  const primary = judgesLabel(claim) || claim.checked?.text || "";
  if (!claim.checked && claim.judges_disagree !== true && !claim.disagreement_note) return null;
  if (!primary && !claim.disagreement_note) return null;

  const families = claim.checked?.model_families ?? [];
  const importedWithoutModels = claim.checked?.source === "etak_import" && families.length === 0;
  const rows: { outcome: string; text: string }[] = [];
  if (claim.checked?.text) rows.push({ outcome: claim.outcome, text: claim.checked.text });
  if (claim.disagreement_note) rows.push({ outcome: "unresolvable", text: claim.disagreement_note });
  if (rows.length === 0) rows.push({ outcome: claim.outcome, text: primary });

  return (
    <div className="pt-[18px]">
      <div className="flex flex-col rounded-[12px] border border-[#EBEBEB] bg-[#F7F7F7] p-[4px]">
        <div className="flex flex-col overflow-hidden rounded-[8px] border border-[#EAEAEA] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.02)]">
          <button
            type="button"
            onClick={onToggle}
            aria-expanded={expanded}
            className="flex w-full cursor-pointer items-center justify-between gap-4 px-[14px] py-[10px] text-left transition-colors hover:bg-[#FCFCFC]"
          >
            <span className="flex min-w-0 items-center gap-[10px]">
              {importedWithoutModels ? <OpencredMark size={15} /> : <AgentClusterIcons />}
              <span className="truncate text-[12.5px] font-medium leading-[17px] text-[#1C1C1C] tabular-nums">
                {primary || "Judges disagreed"}
              </span>
            </span>
            <span className="flex shrink-0 items-center gap-[12px]">
              {families.map((family) => (
                <span key={family} className="text-[11.5px] leading-[15px] text-[#737373] tabular-nums">
                  {family}
                </span>
              ))}
              <Chevron direction={expanded ? "down" : "right"} size={12} />
            </span>
          </button>
          {expanded &&
            rows.map((row, idx) => (
              <div
                key={idx}
                className="flex items-start gap-[10px] border-t border-[#F0F0F0] px-[14px] py-[9px] text-[12px] leading-[18px] text-[#4A4A4A]"
              >
                <span className="pt-[3px]">
                  <OutcomeRing outcome={row.outcome} size={12} />
                </span>
                <span>{row.text}</span>
              </div>
            ))}
        </div>
        {expanded && (
          <div className="flex items-center justify-between px-[12px] pt-[8px] pb-[4px] text-[11.5px] leading-[15px]">
            <Link href={CONTRIBUTE_URL} className="text-[#525252] transition-colors hover:text-[#1C1C1C]">
              Add a check with your agent ›
            </Link>
            <span className="text-[#8A8A8A]">
              {claim.checked?.source === "etak_import" ? "Imported record" : "Independent checks"}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

function Sources({ rows, flash }: { rows: SourceRow[]; flash: number | null }) {
  if (rows.length === 0) return null;
  return (
    <div className="flex flex-col pt-[24px]">
      <div className="flex items-center justify-between border-b border-[#EFEFEF] pb-[7px]">
        <h3 className="text-[12px] font-medium leading-[16px] text-[#8A8A8A]">Sources</h3>
        <span className="text-[11.5px] leading-[15px] text-[#A3A3A3] tabular-nums">{rows.length}</span>
      </div>
      {rows.map((row, idx) => (
        <a
          key={row.num}
          id={`source-${row.num}`}
          href={row.url}
          target="_blank"
          rel="noreferrer"
          className={`group flex h-[36px] shrink-0 items-center gap-[10px] transition-colors ${
            idx < rows.length - 1 ? "border-b border-[#F3F3F3]" : ""
          } ${flash === row.num ? "bg-[#F5F5F5]" : "hover:bg-[#FCFCFC]"}`}
        >
          <DocGlyph />
          <span className="min-w-0 flex-1 truncate text-[12.5px] font-medium leading-[17px] text-[#1C1C1C]">{row.title}</span>
          {row.host && (
            <span className="hidden max-w-[180px] truncate text-right text-[11.5px] leading-[15px] text-[#8A8A8A] sm:block">
              {row.host}
            </span>
          )}
          <span className="w-[58px] shrink-0 text-right text-[11.5px] leading-[15px] text-[#8A8A8A] tabular-nums">
            {row.date}
          </span>
          <span aria-hidden="true" className="w-[10px] shrink-0 text-right text-[11.5px] leading-[15px] text-[#B0B0B0] group-hover:text-[#4A4A4A]">
            ↗
          </span>
        </a>
      ))}
    </div>
  );
}

function FooterMeta({
  claim,
  expanded,
  onToggle,
}: {
  claim: Claim;
  expanded: boolean;
  onToggle: () => void;
}) {
  const criteria = (claim.resolution_criteria ?? "").replace(/\s+/g, " ").trim();
  const archiveUrl = safeHttpUrl(claim.source_archive_url);
  const kind = detectSourceKind(claim.source_url);
  const isSocial = kind === "x" || kind === "bluesky";
  if (!criteria && !claim.quote_verified && !archiveUrl) return null;

  return (
    <div className="flex flex-col border-t border-[#EFEFEF] pt-[12px]">
      <div className="flex items-center justify-between gap-4">
        {criteria ? (
          <button
            type="button"
            onClick={onToggle}
            aria-expanded={expanded}
            className="flex cursor-pointer items-center gap-[7px] text-[12px] font-medium leading-[16px] text-[#525252] transition-colors hover:text-[#1C1C1C]"
          >
            <Chevron direction={expanded ? "down" : "right"} size={12} />
            Resolution criteria
          </button>
        ) : (
          <span />
        )}
        <div className="flex items-center gap-[12px] text-[11.5px] leading-[15px] text-[#737373]">
          {claim.quote_verified && <span>Quote verified</span>}
          {archiveUrl && (
            <a href={archiveUrl} target="_blank" rel="noreferrer" className="transition-colors hover:text-[#1C1C1C]">
              {isSocial ? "Archived post" : "Archived source"} ↗
            </a>
          )}
        </div>
      </div>
      {expanded && criteria && (
        <p className="pt-[10px] pl-[19px] text-[12.5px] leading-[20px] text-[#4A4A4A]">{criteria}</p>
      )}
    </div>
  );
}

function Receipt({
  subject,
  claim,
  claims,
  onSelect,
}: {
  subject: Subject;
  claim: Claim;
  claims: Claim[];
  onSelect: (id: string) => void;
}) {
  const [checksOpen, setChecksOpen] = useState(false);
  const [criteriaOpen, setCriteriaOpen] = useState(false);
  const [flash, setFlash] = useState<number | null>(null);
  const flashTimer = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (flashTimer.current) window.clearTimeout(flashTimer.current);
    };
  }, []);

  const onCite = useCallback((num: number) => {
    document.getElementById(`source-${num}`)?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    setFlash(num);
    if (flashTimer.current) window.clearTimeout(flashTimer.current);
    flashTimer.current = window.setTimeout(() => setFlash(null), 900);
  }, []);

  const sources = useMemo(() => claimSources(claim), [claim]);
  const index = Math.max(0, claims.findIndex((c) => c.id === claim.id));
  const next = claims.length > 1 ? claims[(index + 1) % claims.length] : null;

  return (
    <div className="mx-auto flex min-h-full w-full max-w-[620px] flex-col justify-between pt-[24px] pb-[18px]">
      <div className="flex w-full flex-col">
        <ClaimTray subject={subject} claim={claim} />
        <Verdict claim={claim} numberFor={sources.numberFor} onCite={onCite} />
        <AgentChecks claim={claim} expanded={checksOpen} onToggle={() => setChecksOpen((v) => !v)} />
        <Sources rows={sources.rows} flash={flash} />
        <div className="pt-[0px]">
          <FooterMeta claim={claim} expanded={criteriaOpen} onToggle={() => setCriteriaOpen((v) => !v)} />
        </div>
      </div>
      {next && (
        <div className="mt-auto flex items-center justify-between gap-6 pt-[28px] text-[12px] leading-[16px] text-[#8A8A8A]">
          <span className="shrink-0 tabular-nums">
            {index + 1} of {claims.length} receipts
          </span>
          <button
            type="button"
            onClick={() => onSelect(next.id)}
            className="flex min-w-0 cursor-pointer items-center gap-[4px] transition-colors hover:text-[#1C1C1C]"
          >
            <span className="shrink-0">Next:</span>
            <span className="truncate text-[#4A4A4A]">{claimLabel(next)}</span>
            <span aria-hidden="true" className="shrink-0">
              →
            </span>
          </button>
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ page

function subscribeToNothing(): () => void {
  return () => {};
}

function readClaimParam(): string | null {
  return new URLSearchParams(window.location.search).get("claim");
}

export function PersonPage({
  slug,
  initial,
  searchable,
}: {
  slug: string;
  initial: Subject;
  searchable: SearchableSubject[];
}) {
  const [live, setLive] = useState<Subject | null>(null);
  const [category, setCategory] = useState<Claim["type"] | null>(null);
  const [sort, setSort] = useState<SortOrder>("featured");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mobileReceiptChoice, setMobileReceipt] = useState<boolean | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const canvasRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // Follow the subjects API, which merges in claims published through the contribution API.
  useEffect(() => {
    let cancelled = false;
    const refresh = async () => {
      try {
        const response = await fetch(`/api/subjects/${encodeURIComponent(slug)}`, { cache: "no-store" });
        if (cancelled || !response.ok) return;
        const body = (await response.json()) as Subject;
        if (!cancelled && Array.isArray(body.claims)) setLive(body);
      } catch {
        // Keep showing what is already on the page.
      }
    };
    const stop = startVisiblePoll(refresh, REFRESH_MS);
    return () => {
      cancelled = true;
      stop();
    };
  }, [slug]);

  // A claim named in the address (?claim=<id>) opens on load. The server render has no address query,
  // so it starts on the first claim and the browser moves to the named one when it hydrates.
  const urlClaim = useSyncExternalStore(subscribeToNothing, readClaimParam, () => null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearchOpen((open) => !open);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const subject = live ?? initial;
  const allClaims = useMemo(() => subject.claims ?? [], [subject.claims]);
  const rows = categoryRows(subject);
  const claims = useMemo(
    () => sortClaims(category ? allClaims.filter((c) => c.type === category) : allClaims, sort),
    [allClaims, category, sort]
  );
  const wantedId = selectedId ?? urlClaim;
  const active = claims.find((c) => c.id === wantedId) ?? claims[0] ?? null;
  const mobileReceipt = mobileReceiptChoice ?? Boolean(urlClaim && active?.id === urlClaim);

  const select = useCallback((id: string) => {
    setSelectedId(id);
    setMobileReceipt(true);
    const url = new URL(window.location.href);
    url.searchParams.set("claim", id);
    window.history.replaceState(null, "", url);
    canvasRef.current?.scrollTo({ top: 0 });
    listRef.current
      ?.querySelector<HTMLElement>(`[data-claim-id="${CSS.escape(id)}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, []);

  // Up and down step through the list, as in the extension.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
      const target = event.target as HTMLElement | null;
      if (target && (target.closest("input, textarea, select, [role='dialog']") || target.isContentEditable)) return;
      if (!active || claims.length < 2) return;
      event.preventDefault();
      const idx = claims.findIndex((c) => c.id === active.id);
      const nextIdx = event.key === "ArrowDown" ? Math.min(claims.length - 1, idx + 1) : Math.max(0, idx - 1);
      if (nextIdx !== idx) select(claims[nextIdx].id);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, claims, select]);

  const copyLink = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    } catch {
      // Clipboard can be unavailable; the address bar still holds the link.
    }
  }, []);

  const loaded = allClaims.length;
  const sampleNote =
    !category && subject.n_resolved > loaded && loaded > 0
      ? `Showing ${loaded} of ${subject.n_resolved} resolved claims`
      : null;
  const reportUrl = safeHttpUrl(subject.etak_url);
  const activeSource = active ? safeHttpUrl(active.source_url) : null;

  const handles = (
    <>
      {subject.x_handle && (
        <a
          href={`https://x.com/${subject.x_handle}`}
          target="_blank"
          rel="noreferrer"
          className="truncate transition-colors hover:text-[#1C1C1C]"
        >
          @{subject.x_handle}
        </a>
      )}
      {!subject.x_handle && subject.bluesky_handle && (
        <a
          href={`https://bsky.app/profile/${subject.bluesky_handle}`}
          target="_blank"
          rel="noreferrer"
          className="truncate transition-colors hover:text-[#1C1C1C]"
        >
          @{subject.bluesky_handle}
        </a>
      )}
    </>
  );

  const sortControl = (
    <label className="relative flex cursor-pointer items-center gap-[2px] text-[11px] leading-[14px] text-[#8A8A8A] transition-colors hover:text-[#1C1C1C]">
      <span>{sort === "featured" ? "Featured" : sort === "newest" ? "Newest" : "Oldest"}</span>
      <Chevron direction="down" size={11} color="currentColor" />
      <select
        aria-label="Order claims"
        value={sort}
        onChange={(event) => setSort(event.target.value as SortOrder)}
        className="absolute inset-0 cursor-pointer opacity-0"
      >
        <option value="featured">Featured</option>
        <option value="newest">Newest</option>
        <option value="oldest">Oldest</option>
      </select>
    </label>
  );

  const categoryList = rows.length > 0 && (
    <div
      className="flex gap-[8px] overflow-x-auto border-b border-[#EFEFEF] px-[18px] pb-[14px] md:flex-col md:gap-0 md:overflow-visible md:px-[10px] md:pt-[8px] md:pb-[10px] [scrollbar-width:none]"
      role="group"
      aria-label="Filter by claim type"
    >
      {rows.map((row) => {
        const isActive = row.type !== null && category === row.type;
        const content = (
          <>
            <span className="flex items-baseline gap-[6px]">
              <span className="text-[12.5px] leading-[16px] text-[#1C1C1C]">{row.label}</span>
              <span className="hidden text-[11px] leading-[14px] text-[#A3A3A3] tabular-nums md:inline">{row.count}</span>
            </span>
            <span className="flex items-center gap-[6px]">
              <ScoreRing score={row.score} confidence={row.confidence} size={11.5} />
              {row.confidence === "low" ? (
                <span className="w-[24px] text-right text-[11.5px] leading-[16px] text-[#8A8A8A]">Low</span>
              ) : (
                <span
                  className="w-[24px] text-right text-[12px] font-medium leading-[16px] tabular-nums"
                  style={{ color: scoreInk(row.score).text }}
                >
                  {Math.round(row.score)}
                </span>
              )}
            </span>
          </>
        );
        const base =
          "flex shrink-0 items-center justify-between rounded-[9px] border border-[#E8E8E8] bg-white h-[32px] gap-[8px] px-[10px] md:h-[28px] md:gap-0 md:rounded-[7px] md:bg-transparent md:px-[8px]";
        if (row.type === null || !allClaims.some((c) => c.type === row.type)) {
          return (
            <div key={row.key} className={`${base} md:border-transparent`}>
              {content}
            </div>
          );
        }
        return (
          <button
            key={row.key}
            type="button"
            aria-pressed={isActive}
            onClick={() => setCategory(isActive ? null : row.type)}
            className={`${base} cursor-pointer border text-left transition-colors ${
              isActive
                ? "border-[#1C1C1C] md:border-[#E8E8E8] md:bg-white md:shadow-[0_1px_2px_rgba(0,0,0,0.035)]"
                : "md:border-transparent md:hover:bg-[#F2F2F2]"
            }`}
          >
            {content}
          </button>
        );
      })}
    </div>
  );

  return (
    <div className="min-h-dvh bg-white text-[#1C1C1C] md:flex md:h-dvh md:overflow-hidden">
      {/* ---------------- Sidebar (desktop) / record + list (mobile) ---------------- */}
      <aside
        className={`flex-col bg-white md:flex md:h-dvh md:w-[312px] md:shrink-0 md:border-r md:border-[#EFEFEF] md:bg-[#FAFAFA] ${
          mobileReceipt && active ? "hidden" : "flex"
        }`}
      >
        <div className="flex h-[46px] shrink-0 items-center justify-between border-b border-[#EFEFEF] px-[18px] md:border-b-0">
          <Link href="/" className="flex items-center gap-[7px] text-[#4A4A4A] transition-colors hover:text-[#1C1C1C]">
            <OpencredMark size={15} />
            <span className="text-[13px] font-medium leading-[16px] tracking-[-0.01em]">opencred</span>
          </Link>
          <div className="flex items-center gap-[4px]">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="Search people"
              className="inline-flex h-[28px] w-[28px] cursor-pointer items-center justify-center rounded-[7px] text-[#6B6B6B] transition-colors hover:bg-[#EFEFEF] hover:text-[#1C1C1C]"
            >
              <SearchGlyph size={14} />
            </button>
            <button
              type="button"
              onClick={copyLink}
              aria-label={copied ? "Link copied" : "Copy link"}
              className="inline-flex h-[28px] w-[28px] cursor-pointer items-center justify-center rounded-[7px] text-[#6B6B6B] transition-colors hover:bg-[#EFEFEF] hover:text-[#1C1C1C] md:hidden"
            >
              <ShareGlyph size={14} />
            </button>
          </div>
        </div>

        <div className="flex shrink-0 flex-col border-b border-[#EFEFEF] px-[18px] pt-[14px] pb-[14px] md:pt-[10px]">
          <div className="flex items-center gap-[10px]">
            <PersonAvatar subject={subject} size={36} />
            <div className="flex min-w-0 flex-col gap-[1px]">
              <h1 className="truncate text-[15.5px] font-semibold leading-[19px] tracking-[-0.015em] text-[#1C1C1C]">
                {subject.name}
              </h1>
              <div className="flex min-w-0 items-center gap-[10px] text-[11.5px] leading-[15px] text-[#8A8A8A]">
                {subject.role && <span className="truncate">{subject.role}</span>}
                {handles}
              </div>
            </div>
          </div>
          <ScoreLockup subject={subject} />
        </div>

        {categoryList}

        <div className="flex min-h-0 flex-1 flex-col px-[10px] pt-[10px]">
          <div className="flex shrink-0 items-center justify-between px-[8px] pb-[6px]">
            <span className="text-[11px] leading-[14px] text-[#8A8A8A]">
              <span className="tabular-nums">{claims.length}</span> {claims.length === 1 ? "claim" : "claims"}
            </span>
            {sortControl}
          </div>
          <div ref={listRef} className="flex min-h-0 flex-1 flex-col md:overflow-y-auto md:pb-[10px]" role="listbox" aria-label="Checked claims">
            {claims.length === 0 && (
              <div className="px-[8px] py-[12px] text-[12px] leading-[18px] text-[#8A8A8A]">No claims to show yet.</div>
            )}
            {claims.map((claim) => {
              const isSelected = active?.id === claim.id;
              const meta = outcomeMeta(claim.outcome);
              const year = extractYear(claim.said_on ?? claim.published_at ?? null);
              return (
                <button
                  key={claim.id}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  data-claim-id={claim.id}
                  onClick={() => select(claim.id)}
                  className={`group flex shrink-0 cursor-pointer items-center gap-[9px] rounded-[8px] border text-left transition-colors md:h-[30px] md:px-[9px] ${
                    isSelected
                      ? "md:border-[#E8E8E8] md:bg-white md:shadow-[0_1px_2px_rgba(0,0,0,0.035)]"
                      : "border-transparent md:hover:bg-[#F2F2F2]"
                  } max-md:items-start max-md:rounded-none max-md:border-0 max-md:border-b max-md:border-[#F0F0F0] max-md:px-[8px] max-md:py-[13px]`}
                >
                  <span
                    className="h-[6px] w-[6px] shrink-0 rounded-[3px] max-md:mt-[7px]"
                    style={{ backgroundColor: meta.dot }}
                    aria-hidden="true"
                  />
                  {/* Desktop row */}
                  <span
                    className={`hidden min-w-0 flex-1 truncate text-[12.5px] leading-[16px] md:block ${
                      isSelected ? "font-medium text-[#1C1C1C]" : "text-[#4A4A4A]"
                    }`}
                  >
                    {claimLabel(claim)}
                  </span>
                  {year && (
                    <span
                      className={`hidden shrink-0 text-[11px] leading-[14px] tabular-nums md:block ${
                        isSelected ? "text-[#8A8A8A]" : "text-[#A3A3A3]"
                      }`}
                    >
                      {year}
                    </span>
                  )}
                  {/* Mobile row */}
                  <span className="flex min-w-0 flex-1 flex-col gap-[4px] md:hidden">
                    <span className="line-clamp-2 text-[14px] leading-[20px] text-[#1C1C1C]">
                      {"“"}
                      {claimLabel(claim)}
                      {"”"}
                    </span>
                    <span className="flex gap-[8px] text-[11.5px] leading-[15px] text-[#8A8A8A] tabular-nums">
                      <span>{claimTypeLabel(claim.type)}</span>
                      <span>{formatDateMonthYear(claim.said_on ?? claim.published_at ?? null)}</span>
                    </span>
                  </span>
                  <span className="pt-[3px] md:hidden">
                    <Chevron size={14} />
                  </span>
                </button>
              );
            })}
            {sampleNote && (
              <div className="flex flex-col gap-[3px] px-[8px] pt-[12px] pb-[6px] text-[11px] leading-[15px] text-[#8A8A8A]">
                <span className="tabular-nums">{sampleNote}</span>
                {reportUrl && (
                  <a href={reportUrl} target="_blank" rel="noreferrer" className="text-[#4A4A4A] transition-colors hover:text-[#1C1C1C]">
                    Full report ↗
                  </a>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="mt-auto flex shrink-0 items-center justify-between border-t border-[#EFEFEF] px-[16px] py-[10px]">
          <Link
            href={CONTRIBUTE_URL}
            className="flex items-center gap-[6px] text-[11.5px] font-medium leading-[15px] text-[#4A4A4A] transition-colors hover:text-[#1C1C1C]"
          >
            <PieRing share={null} color={RECEIPT_COLORS.faint} size={11} dashed />
            Help check claims
          </Link>
          <div className="flex items-center gap-[10px] text-[#8A8A8A]">
            <a
              href={`/api/subjects/${encodeURIComponent(subject.slug)}`}
              className="font-mono text-[11px] leading-[14px] transition-colors hover:text-[#1C1C1C]"
            >
              JSON
            </a>
            <button
              type="button"
              onClick={copyLink}
              aria-label={copied ? "Link copied" : "Copy link"}
              title={copied ? "Link copied" : "Copy link"}
              className="hidden cursor-pointer text-[#6B6B6B] transition-colors hover:text-[#1C1C1C] md:block"
            >
              <ShareGlyph size={13} />
            </button>
          </div>
        </div>
      </aside>

      {/* ---------------- Receipt canvas ---------------- */}
      <main
        className={`min-w-0 flex-1 flex-col bg-white md:flex md:h-dvh ${mobileReceipt && active ? "flex" : "hidden"}`}
        aria-label="Claim receipt"
      >
        <div className="sticky top-0 z-10 flex h-[52px] shrink-0 items-center justify-between bg-white px-[16px] md:static md:px-[32px]">
          <div className="flex min-w-0 items-center gap-[7px] text-[12px] leading-[16px]">
            <button
              type="button"
              onClick={() => setMobileReceipt(false)}
              className="mr-[4px] flex cursor-pointer items-center gap-[2px] text-[#4A4A4A] md:hidden"
            >
              <Chevron direction="left" size={14} color="#4A4A4A" />
              {subject.name}
            </button>
            {active && (
              <span className="hidden items-center gap-[7px] md:flex">
                <span className="text-[#8A8A8A]">{claimTypeLabel(active.type)}</span>
                {formatDateHuman(active.said_on) && (
                  <>
                    <span className="text-[#A3A3A3]">/</span>
                    <span className="font-medium text-[#4A4A4A] tabular-nums">{formatDateHuman(active.said_on)}</span>
                  </>
                )}
              </span>
            )}
          </div>
          <div className="flex items-center gap-[6px] text-[#8A8A8A]">
            <button
              type="button"
              onClick={copyLink}
              aria-label={copied ? "Link copied" : "Copy link to this claim"}
              title={copied ? "Link copied" : "Copy link to this claim"}
              className="inline-flex h-[28px] w-[28px] cursor-pointer items-center justify-center rounded-[7px] transition-colors hover:bg-[#F3F3F3] hover:text-[#1C1C1C]"
            >
              <LinkGlyph />
            </button>
            {activeSource && (
              <a
                href={activeSource}
                target="_blank"
                rel="noreferrer"
                aria-label="Open the original source"
                title="Open the original source"
                className="inline-flex h-[28px] w-[28px] items-center justify-center rounded-[7px] transition-colors hover:bg-[#F3F3F3] hover:text-[#1C1C1C]"
              >
                <ExternalGlyph />
              </a>
            )}
          </div>
        </div>
        <div ref={canvasRef} className="min-h-0 flex-1 px-[16px] md:overflow-y-auto md:px-[32px]">
          {active ? (
            <Receipt key={active.id} subject={subject} claim={active} claims={claims} onSelect={select} />
          ) : (
            <div className="mx-auto max-w-[620px] pt-[24px] text-[13px] leading-[21px] text-[#8A8A8A]">
              No claims to show yet.
            </div>
          )}
        </div>
      </main>

      <SearchCommandModal open={searchOpen} onClose={() => setSearchOpen(false)} subjects={searchable} />
    </div>
  );
}
