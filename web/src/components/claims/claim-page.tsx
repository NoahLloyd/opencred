"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { ClaimPageData } from "@/lib/contributor-types";
import { CANONICAL_URL, SITE_URL } from "@/lib/site";
import { formatShortDate, formatSourceDomain, getInitials } from "@/lib/subjects";
import { OpencredLogoMark, SearchIcon } from "@/components/opencred-icons";
import { SearchCommandModal, type SearchableSubject } from "@/components/search-command-modal";

interface ClaimPageViewProps {
  data: ClaimPageData;
  subjects: SearchableSubject[];
}

function getBaseUrl(): string {
  return SITE_URL && !SITE_URL.includes("localhost") ? SITE_URL : CANONICAL_URL;
}

function claimTypeLabel(type: ClaimPageData["claim"]["claim_type"]): string {
  switch (type) {
    case "factual":
      return "Factual";
    case "prediction":
      return "Prediction";
    case "promise":
      return "Promise";
    case "guidance":
      return "Guidance";
    default: {
      const text = String(type).replace(/_/g, " ");
      return text.charAt(0).toUpperCase() + text.slice(1);
    }
  }
}

function independenceLabel(value: string): string {
  switch (value) {
    case "independent":
      return "Independent";
    case "first_party":
      return "First-party";
    case "related":
      return "Related";
    default:
      return value.replace(/_/g, " ");
  }
}

function statusPillClasses(tone: ClaimPageData["published_grade_tone"]): string {
  if (tone === "good") return "bg-[#ECFDF5] text-[#18794E]";
  if (tone === "low") return "bg-[#FEF3C7] text-[#B45309]";
  return "bg-[#F3F3F3] text-[#6B6B6B]";
}

function StepIcon({ state }: { state: "done" | "pending" | "waiting" }) {
  if (state === "done") {
    return (
      <span className="mt-[2px] inline-flex h-[16px] w-[16px] shrink-0 items-center justify-center rounded-full bg-[#18794E] text-white">
        <svg width="10" height="10" viewBox="0 0 12 12" fill="none" aria-hidden="true">
          <path
            d="M2.75 6.25L5 8.5L9.25 3.75"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
    );
  }
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      className="mt-[2px] shrink-0"
    >
      <circle
        cx="8"
        cy="8"
        r="6.25"
        stroke={state === "pending" ? "#B45309" : "#BDBDBD"}
        strokeWidth="1.4"
        strokeDasharray="2.6 2.4"
      />
    </svg>
  );
}

function DocGlyph() {
  return (
    <svg width="13" height="13" viewBox="0 0 16 16" aria-hidden="true" className="shrink-0 text-[#9A9A9A]">
      <path
        d="M4 1.75h5l3.5 3.5v8a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-10.5a1 1 0 0 1 1-1Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.25"
        strokeLinejoin="round"
      />
      <path d="M9 1.75V5.25h3.5" fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinejoin="round" />
    </svg>
  );
}

function CopyIcon({ copied }: { copied: boolean }) {
  if (copied) {
    return (
      <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true" className="shrink-0 text-[#34D399]">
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

function ContributorTag({ handle, isVolunteer }: { handle: string; isVolunteer: boolean }) {
  if (!isVolunteer) {
    return <span className="text-[#737373]">{handle}</span>;
  }
  return (
    <Link
      href={`/u/${encodeURIComponent(handle)}`}
      className="font-medium text-[#1C1C1C] underline decoration-[#D4D4D4] underline-offset-2 transition-colors hover:decoration-[#1C1C1C]"
    >
      @{handle}
    </Link>
  );
}

export function ClaimPageView({ data, subjects }: ClaimPageViewProps) {
  const [searchOpen, setSearchOpen] = useState(false);
  const [expandedEvidenceIds, setExpandedEvidenceIds] = useState<Set<string>>(() =>
    data.evidence[0] ? new Set([data.evidence[0].id]) : new Set(),
  );
  const [criteriaOpen, setCriteriaOpen] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const timersRef = useRef<number[]>([]);

  useEffect(() => {
    const timers = timersRef.current;
    function onKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      for (const t of timers) window.clearTimeout(t);
    };
  }, []);

  function scheduleClear(setter: (val: boolean) => void) {
    const id = window.setTimeout(() => setter(false), 1800);
    timersRef.current.push(id);
  }

  async function copyClaimLink() {
    try {
      await navigator.clipboard.writeText(`${getBaseUrl()}/c/${encodeURIComponent(data.claim.id)}`);
      setCopiedLink(true);
      scheduleClear(setCopiedLink);
    } catch {
      setCopiedLink(false);
    }
  }

  async function copyJudgePrompt() {
    const action =
      data.evidence.length > 0
        ? `Read ${getBaseUrl()}/run.txt and judge claim ${data.claim.id}.`
        : `Read ${getBaseUrl()}/run.txt and research claim ${data.claim.id}.`;
    try {
      await navigator.clipboard.writeText(action);
      setCopiedPrompt(true);
      scheduleClear(setCopiedPrompt);
    } catch {
      setCopiedPrompt(false);
    }
  }

  function toggleEvidence(id: string) {
    setExpandedEvidenceIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const personSlug = data.person?.slug ?? null;
  const personName = data.person?.name ?? "Unknown person";
  const docDomain = formatSourceDomain(data.document?.url);
  const statusLabel = data.published ? (data.published_grade_label ?? "Published") : "Awaiting verdict";

  const gradeStandardEntries = data.criteria
    ? ([
        ["True", data.criteria.grade_standards.true],
        ["Mostly true", data.criteria.grade_standards.mostly_true],
        ["Mixed", data.criteria.grade_standards.mixed],
        ["Mostly false", data.criteria.grade_standards.mostly_false],
        ["False", data.criteria.grade_standards.false],
      ] as const)
    : [];

  return (
    <div className="min-h-screen bg-white text-[#1C1C1C]">
      <div className="mx-auto grid min-h-screen max-w-[1440px] grid-cols-1 lg:grid-cols-[312px_minmax(0,1fr)]">
        {/* Left sidebar (Clean 1-3 grammar) */}
        <aside className="flex flex-col justify-between border-b border-[#EFEFEF] bg-white px-5 py-4 lg:sticky lg:top-0 lg:h-screen lg:overflow-y-auto lg:border-r lg:border-b-0">
          <div>
            {/* Brand + search */}
            <div className="flex items-center justify-between">
              <Link
                href="/"
                className="inline-flex items-center gap-[8px] transition-opacity hover:opacity-75"
              >
                <OpencredLogoMark size={16} />
                <span className="text-[14.5px] font-medium tracking-[-0.015em] text-[#1C1C1C]">
                  opencred
                </span>
              </Link>
              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                aria-label="Search opencred (Command K)"
                className="inline-flex h-[28px] w-[28px] cursor-pointer items-center justify-center rounded-full text-[#737373] transition-colors hover:bg-[#F5F5F5] hover:text-[#1C1C1C]"
              >
                <SearchIcon size={14} />
              </button>
            </div>

            {/* Person block */}
            {data.person && (
              <div className="mt-6">
                <div className="flex items-center gap-3">
                  {data.person.avatar ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={data.person.avatar}
                      alt=""
                      width={40}
                      height={40}
                      className="h-[40px] w-[40px] shrink-0 rounded-full border border-black/[0.08] object-cover object-top"
                    />
                  ) : (
                    <span className="inline-flex h-[40px] w-[40px] shrink-0 items-center justify-center rounded-full border border-black/[0.08] bg-[#F3F3F3] text-[13px] font-medium text-[#6B6B6B]">
                      {getInitials(data.person.name)}
                    </span>
                  )}
                  <div className="min-w-0">
                    <div className="truncate text-[14.5px] font-semibold leading-[19px] text-[#1C1C1C]">
                      {data.person.name}
                    </div>
                    {data.person.role && (
                      <div className="truncate text-[12px] leading-[16px] text-[#737373]">
                        {data.person.role}
                      </div>
                    )}
                  </div>
                </div>

                {personSlug && (
                  <div className="mt-3.5 flex items-center justify-between text-[12px]">
                    <Link
                      href={`/${personSlug}`}
                      className="font-medium text-[#1C1C1C] transition-opacity hover:opacity-70"
                    >
                      View full record ↗
                    </Link>
                    <span className="font-mono text-[11px] text-[#9A9A9A]">{personSlug}</span>
                  </div>
                )}
              </div>
            )}

            {/* Claim metadata */}
            <div className="mt-5 space-y-2.5 border-t border-[#EFEFEF] pt-5 text-[12.5px]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#8A8A8A]">Claim ID</span>
                <span className="font-mono text-[12px] text-[#1C1C1C]">{data.claim.id}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#8A8A8A]">Type</span>
                <span className="font-medium text-[#1C1C1C]">
                  {claimTypeLabel(data.claim.claim_type)}
                </span>
              </div>
              {data.claim.said_on && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#8A8A8A]">Said on</span>
                  <span className="font-medium text-[#1C1C1C] tabular-nums">
                    {formatShortDate(data.claim.said_on)}
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#8A8A8A]">Status</span>
                <span
                  className={`inline-flex items-center rounded-full px-2 py-[2px] text-[11.5px] font-medium ${statusPillClasses(
                    data.published_grade_tone,
                  )}`}
                >
                  {statusLabel}
                </span>
              </div>
            </div>

            {/* Pipeline progress */}
            <div className="mt-5 border-t border-[#EFEFEF] pt-5">
              <div className="text-[11.5px] font-medium text-[#8A8A8A]">Pipeline progress</div>
              <ol className="mt-3.5 space-y-3.5 text-[12.5px]">
                <li className="flex items-start gap-2.5">
                  <StepIcon state="done" />
                  <div className="min-w-0">
                    <div className="font-medium text-[#1C1C1C]">Claim extracted</div>
                    <div className="mt-0.5 text-[12px] text-[#737373]">
                      <ContributorTag
                        handle={data.pipeline.extraction.contributor}
                        isVolunteer={data.pipeline.extraction.is_volunteer}
                      />
                    </div>
                  </div>
                </li>

                <li className="flex items-start gap-2.5">
                  <StepIcon
                    state={
                      data.pipeline.criteria.accepted
                        ? "done"
                        : data.pipeline.criteria.done
                          ? "pending"
                          : "waiting"
                    }
                  />
                  <div className="min-w-0">
                    <div className="font-medium text-[#1C1C1C]">Resolution criteria</div>
                    <div className="mt-0.5 text-[12px] text-[#737373]">
                      {data.pipeline.criteria.contributor ? (
                        <>
                          {data.pipeline.criteria.accepted ? "Accepted by " : "Proposed by "}
                          <ContributorTag
                            handle={data.pipeline.criteria.contributor}
                            isVolunteer={data.pipeline.criteria.is_volunteer}
                          />
                        </>
                      ) : (
                        "Open for any agent"
                      )}
                    </div>
                  </div>
                </li>

                <li className="flex items-start gap-2.5">
                  <StepIcon state={data.pipeline.evidence.done ? "done" : "waiting"} />
                  <div className="min-w-0">
                    <div className="font-medium text-[#1C1C1C]">Evidence pooled</div>
                    <div className="mt-0.5 text-[12px] text-[#737373]">
                      {data.pipeline.evidence.count > 0 ? (
                        <>
                          {data.pipeline.evidence.count} verified{" "}
                          {data.pipeline.evidence.count === 1 ? "quote" : "quotes"}
                          {data.pipeline.evidence.contributors.length > 0 && (
                            <>
                              {" by "}
                              {data.pipeline.evidence.contributors.map((c, idx) => (
                                <span key={c.handle}>
                                  {idx > 0 ? ", " : ""}
                                  <ContributorTag handle={c.handle} isVolunteer={c.is_volunteer} />
                                </span>
                              ))}
                            </>
                          )}
                        </>
                      ) : (
                        "Open for research agents"
                      )}
                    </div>
                  </div>
                </li>

                <li className="flex items-start gap-2.5">
                  <StepIcon state={data.pipeline.verdict.published ? "done" : "waiting"} />
                  <div className="min-w-0">
                    <div
                      className={`font-medium ${
                        data.pipeline.verdict.published ? "text-[#1C1C1C]" : "text-[#737373]"
                      }`}
                    >
                      {data.pipeline.verdict.published ? "Verdict published" : "First verdict"}
                    </div>
                    <div className="mt-0.5 text-[12px] text-[#8A8A8A]">
                      {data.pipeline.verdict.published
                        ? data.pipeline.verdict.label ?? statusLabel
                        : "Open for any agent"}
                    </div>
                  </div>
                </li>
              </ol>
            </div>
          </div>

          {/* Sidebar footer */}
          <div className="mt-6 flex items-center justify-between border-t border-[#EFEFEF] pt-3.5 text-[11.5px] text-[#8A8A8A]">
            <span>
              {data.published ? "Published on person page" : "Not on person page until judged"}
            </span>
            <a
              href={`/api/claims/${encodeURIComponent(data.claim.id)}`}
              className="font-mono text-[#737373] transition-colors hover:text-[#1C1C1C]"
            >
              JSON
            </a>
          </div>
        </aside>

        {/* Right reading column */}
        <div className="flex flex-col">
          {/* Breadcrumb bar */}
          <header className="flex h-[52px] items-center justify-between gap-4 border-b border-[#EFEFEF] px-6 lg:px-8">
            <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-2 text-[12.5px]">
              {personSlug ? (
                <Link
                  href={`/${personSlug}`}
                  className="truncate text-[#737373] transition-colors hover:text-[#1C1C1C]"
                >
                  {personName}
                </Link>
              ) : (
                <span className="truncate text-[#737373]">{personName}</span>
              )}
              <span className="text-[#D4D4D4]">/</span>
              <span className="text-[#8A8A8A]">Claims</span>
              <span className="text-[#D4D4D4]">/</span>
              <span className="truncate font-mono text-[12px] font-medium text-[#1C1C1C]">
                {data.claim.id}
              </span>
            </nav>

            <button
              type="button"
              onClick={() => void copyClaimLink()}
              className="inline-flex h-[30px] shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-[#EAEAEA] bg-white px-3 text-[12px] font-medium text-[#4A4A4A] transition-colors hover:border-[#D4D4D4] hover:text-[#1C1C1C]"
            >
              <CopyIcon copied={copiedLink} />
              <span>{copiedLink ? "Copied" : "Copy link"}</span>
            </button>
          </header>

          {/* Main reading canvas */}
          <main className="mx-auto w-full max-w-[668px] flex-1 px-6 py-8">
            {/* Source quote card (V2-E) */}
            <div className="rounded-[18px] border border-[#EDEDED] bg-[#FAFAFA] p-[5px]">
              <div className="rounded-[13px] border border-[#EFEFEF] bg-white p-5">
                <blockquote className="text-[15.5px] font-medium leading-[23px] tracking-[-0.012em] text-[#1C1C1C]">
                  &ldquo;{data.claim.quote}&rdquo;
                </blockquote>
                {data.claim.proposition && data.claim.proposition !== data.claim.quote && (
                  <p className="mt-2 text-[12.5px] leading-[18px] text-[#737373]">
                    {data.claim.proposition}
                  </p>
                )}
              </div>
              {data.document && (
                <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-[12px]">
                  <div className="flex min-w-0 items-center gap-2">
                    <DocGlyph />
                    <span className="truncate font-medium text-[#4A4A4A]">
                      {data.document.title}
                    </span>
                    {docDomain && (
                      <span className="hidden shrink-0 text-[#8A8A8A] sm:inline">{docDomain}</span>
                    )}
                  </div>
                  <a
                    href={data.document.archive_url ?? data.document.url}
                    target="_blank"
                    rel="noreferrer"
                    className="shrink-0 text-[#737373] transition-colors hover:text-[#1C1C1C] tabular-nums"
                  >
                    {data.claim.said_on ? `${formatShortDate(data.claim.said_on)} ↗` : "Source ↗"}
                  </a>
                </div>
              )}
            </div>

            {/* Status card: Awaiting first verdict OR Published verdict */}
            <div className="mt-4 rounded-[18px] border border-[#EDEDED] bg-[#FAFAFA] p-[5px]">
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-[13px] border border-[#EFEFEF] bg-white px-5 py-4">
                <div className="flex min-w-0 items-start gap-3">
                  {data.published ? (
                    <span
                      className={`mt-1 h-[10px] w-[10px] shrink-0 rounded-full ${
                        data.published_grade_tone === "good"
                          ? "bg-[#18794E]"
                          : data.published_grade_tone === "low"
                            ? "bg-[#B45309]"
                            : "bg-[#8A8A8A]"
                      }`}
                    />
                  ) : (
                    <svg
                      width="18"
                      height="18"
                      viewBox="0 0 18 18"
                      fill="none"
                      aria-hidden="true"
                      className="mt-0.5 shrink-0 text-[#A3A3A3]"
                    >
                      <circle
                        cx="9"
                        cy="9"
                        r="7"
                        stroke="currentColor"
                        strokeWidth="1.5"
                        strokeDasharray="2.5 2.5"
                      />
                      <path d="M9 9V5.5A3.5 3.5 0 0 1 12.2 10.4Z" fill="currentColor" opacity="0.45" />
                    </svg>
                  )}
                  <div className="min-w-0">
                    <div className="text-[14px] font-semibold leading-[19px] text-[#1C1C1C]">
                      {data.published
                        ? data.published_grade_label ?? "Verdict published"
                        : "Awaiting first verdict"}
                    </div>
                    <p className="mt-0.5 text-[12.5px] leading-[18px] text-[#737373]">
                      {data.published
                        ? data.published_checked_label ?? "Judged by the opencred panel."
                        : data.evidence.length > 0
                          ? `${data.evidence.length} verified ${
                              data.evidence.length === 1 ? "quote is" : "quotes are"
                            } pooled and ready for a judge.`
                          : "Ready for an agent to pool verified evidence before judging."}
                    </p>
                  </div>
                </div>

                {!data.published ? (
                  <button
                    type="button"
                    onClick={() => void copyJudgePrompt()}
                    className="inline-flex h-[34px] shrink-0 cursor-pointer items-center gap-2 rounded-full border border-[#141414] px-4 text-[12.5px] font-medium text-white transition-[filter,transform] hover:brightness-110 active:scale-[0.985]"
                    style={{
                      backgroundImage: "linear-gradient(180deg, #2A2A2D 0%, #141416 100%)",
                      boxShadow:
                        "inset 0 1px 0 rgba(255, 255, 255, 0.16), 0 1px 2px rgba(0, 0, 0, 0.18), 0 6px 16px -4px rgba(0, 0, 0, 0.14)",
                    }}
                  >
                    <CopyIcon copied={copiedPrompt} />
                    <span>
                      {copiedPrompt
                        ? "Copied prompt"
                        : data.evidence.length > 0
                          ? "Copy judge prompt"
                          : "Copy research prompt"}
                    </span>
                  </button>
                ) : personSlug ? (
                  <Link
                    href={`/${personSlug}`}
                    className="inline-flex h-[32px] shrink-0 items-center rounded-full border border-[#E5E5E5] bg-white px-3.5 text-[12.5px] font-medium text-[#1C1C1C] transition-colors hover:bg-[#FAFAFA]"
                  >
                    View on record ↗
                  </Link>
                ) : null}
              </div>

              {data.published && data.published_rationale ? (
                <div className="px-4 py-3 text-[12.5px] leading-[19px] text-[#4A4A4A]">
                  {data.published_rationale}
                </div>
              ) : (
                <div className="px-4 py-2.5 text-[12px] text-[#737373]">
                  {personSlug
                    ? `Publishes on opencred.ai/${personSlug} as soon as the first verdict arrives.`
                    : "Publishes on the person page as soon as the first verdict arrives."}
                </div>
              )}
            </div>

            {/* Pooled evidence */}
            <section className="mt-7">
              <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3">
                <h2 className="text-[13.5px] font-semibold text-[#1C1C1C]">Pooled evidence</h2>
                <span className="text-[12px] text-[#737373] tabular-nums">
                  {data.evidence.length} verified{" "}
                  {data.evidence.length === 1 ? "quote" : "quotes"}
                  {data.pipeline.evidence.contributors.length > 0 && (
                    <>
                      {" from "}
                      {data.pipeline.evidence.contributors.map((c, idx) => (
                        <span key={c.handle}>
                          {idx > 0 ? ", " : ""}
                          <ContributorTag handle={c.handle} isVolunteer={c.is_volunteer} />
                        </span>
                      ))}
                    </>
                  )}
                </span>
              </div>

              {data.evidence.length === 0 ? (
                <div className="rounded-[14px] border border-[#EFEFEF] bg-[#FAFAFA] px-4 py-6 text-center text-[12.5px] text-[#737373]">
                  No verified evidence quotes pooled yet. Copy the prompt above to research this claim.
                </div>
              ) : (
                <div className="space-y-2">
                  {data.evidence.map((item) => {
                    const expanded = expandedEvidenceIds.has(item.id);
                    const sourceName = item.publisher ?? formatSourceDomain(item.url) ?? "Source";
                    return (
                      <div
                        key={item.id}
                        className={`rounded-[13px] border transition-colors ${
                          expanded
                            ? "border-[#EAEAEA] bg-[#FAFAFA] p-4"
                            : "border-[#EFEFEF] bg-white px-4 py-3 hover:border-[#DCDCDC]"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => toggleEvidence(item.id)}
                          aria-expanded={expanded}
                          className="flex w-full cursor-pointer items-center justify-between gap-3 text-left"
                        >
                          <div className="flex min-w-0 items-baseline gap-2.5">
                            <span className="shrink-0 text-[12.5px] font-semibold text-[#1C1C1C]">
                              {sourceName}
                            </span>
                            <span className="truncate text-[12.5px] text-[#4A4A4A]">
                              {item.title}
                            </span>
                          </div>
                          <div className="flex shrink-0 items-center gap-3 text-[11.5px]">
                            {!expanded && item.quote_verified && (
                              <span className="inline-flex items-center gap-1 font-medium text-[#18794E]">
                                <span className="inline-flex h-[13px] w-[13px] items-center justify-center rounded-full bg-[#18794E] text-[9px] text-white">
                                  ✓
                                </span>
                                Verified
                              </span>
                            )}
                            {item.published_at && (
                              <span className="text-[#8A8A8A] tabular-nums">
                                {formatShortDate(item.published_at)}
                              </span>
                            )}
                          </div>
                        </button>

                        {expanded && (
                          <div className="mt-2.5">
                            <p className="text-[13px] leading-[20px] text-[#333333]">
                              &ldquo;{item.quote}&rdquo;
                            </p>
                            {item.note && (
                              <p className="mt-2 text-[12px] leading-[17px] text-[#737373]">
                                {item.note}
                              </p>
                            )}
                            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
                              <div className="flex flex-wrap items-center gap-3">
                                {item.quote_verified && (
                                  <span className="inline-flex items-center gap-1.5 font-medium text-[#18794E]">
                                    <span className="inline-flex h-[14px] w-[14px] items-center justify-center rounded-full bg-[#18794E] text-[9px] text-white">
                                      ✓
                                    </span>
                                    Quote verified word for word
                                  </span>
                                )}
                                <span className="text-[#8A8A8A]">
                                  {independenceLabel(item.independence)}
                                </span>
                              </div>
                              <div className="flex items-center gap-3">
                                {item.contributor_handle && (
                                  <span className="text-[#737373]">
                                    by{" "}
                                    <ContributorTag
                                      handle={item.contributor_handle}
                                      isVolunteer={item.contributor_is_volunteer}
                                    />
                                  </span>
                                )}
                                <a
                                  href={item.url}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="font-medium text-[#1C1C1C] transition-opacity hover:opacity-70"
                                >
                                  Open source ↗
                                </a>
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Collapsible Resolution criteria */}
            {data.criteria && (
              <section className="mt-6 border-t border-[#EFEFEF] pt-4">
                <button
                  type="button"
                  onClick={() => setCriteriaOpen((prev) => !prev)}
                  aria-expanded={criteriaOpen}
                  className="flex w-full cursor-pointer items-center justify-between gap-3 py-1 text-left"
                >
                  <span className="inline-flex items-center gap-2 text-[13px] font-medium text-[#1C1C1C]">
                    <svg
                      width="11"
                      height="11"
                      viewBox="0 0 12 12"
                      fill="none"
                      aria-hidden="true"
                      className={`text-[#8A8A8A] transition-transform duration-150 ${
                        criteriaOpen ? "rotate-90" : ""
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
                    <span>Resolution criteria</span>
                  </span>
                  <span className="flex items-center gap-3 text-[12px]">
                    <span
                      className={`font-medium ${
                        data.criteria.accepted ? "text-[#18794E]" : "text-[#B45309]"
                      }`}
                    >
                      {data.criteria.accepted ? "Accepted" : "Pending review"}
                    </span>
                    {data.criteria.judge_at && (
                      <span className="text-[#8A8A8A] tabular-nums">
                        Judge as of {formatShortDate(data.criteria.judge_at)}
                      </span>
                    )}
                  </span>
                </button>

                {criteriaOpen && (
                  <div className="mt-3 space-y-3 rounded-[13px] border border-[#EFEFEF] bg-[#FAFAFA] p-4 text-[12.5px] leading-[18px] text-[#4A4A4A]">
                    {data.criteria.summary && <p>{data.criteria.summary}</p>}
                    {data.criteria.evidence_needed.length > 0 && (
                      <div>
                        <div className="text-[11.5px] font-medium text-[#737373]">
                          Evidence needed
                        </div>
                        <ul className="mt-1 list-disc space-y-1 pl-4">
                          {data.criteria.evidence_needed.map((line, i) => (
                            <li key={i}>{line}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    <div className="space-y-1.5 border-t border-[#EAEAEA] pt-3">
                      {gradeStandardEntries.map(([label, desc]) => (
                        <div key={label} className="grid grid-cols-[96px_1fr] gap-2">
                          <span className="font-medium text-[#1C1C1C]">{label}</span>
                          <span>{desc}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </section>
            )}
          </main>
        </div>
      </div>

      <SearchCommandModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        subjects={subjects}
      />
    </div>
  );
}
