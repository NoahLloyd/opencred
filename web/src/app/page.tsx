import Link from "next/link";
import {
  ACTIVE_AGENT_SESSIONS,
  LEADERBOARD_CONTRIBUTORS,
  LIVE_FEED_SEEDS,
} from "@/lib/live-agents";
import { PROTOCOL_DOC_URL, REPO_URL } from "@/lib/site";
import {
  formatClaimType,
  formatOutcomeLabel,
  formatShortDate,
  formatSourceDomain,
  getSlimSubjects,
  getSubjectBySlug,
} from "@/lib/subjects";
import { ConnectAgent } from "@/components/connect-agent";
import {
  ExtensionPreview,
  type PreviewEntry,
  type SecondaryFeedPost,
} from "@/components/extension-preview";
import { LiveSwarm, type LiveFeedEntry } from "@/components/live-swarm";
import { Workbench } from "@/components/workbench";

function formatCompactUrl(url: string): string {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^www\./, "");
    const cleanPath = parsed.pathname.replace(/\/+$/, "");
    return `${host}${cleanPath}`;
  } catch {
    return url;
  }
}

export default function HomePage() {
  const subjects = getSlimSubjects();

  const dario = getSubjectBySlug("dario-amodei");
  const elon = getSubjectBySlug("elon-musk");
  const sam = getSubjectBySlug("sam-altman");

  const darioPostClaim = dario?.claims.find((c) => c.id === "c_90a40b22fd34");
  const elonPostClaim = elon?.claims.find((c) => c.id === "c_ba4031f93ee0");

  const previewEntries: PreviewEntry[] = [];

  if (dario && darioPostClaim) {
    previewEntries.push({
      subject: dario,
      postText: darioPostClaim.quote,
      dateLabel: formatShortDate(darioPostClaim.said_on),
    });
  }

  if (elon && elonPostClaim) {
    previewEntries.push({
      subject: elon,
      postText: elonPostClaim.quote,
      dateLabel: formatShortDate(elonPostClaim.said_on),
    });
  }

  const samPostClaim = sam?.claims.find((c) => c.id === "c_40c3f94b025c");
  const secondaryPost: SecondaryFeedPost | null =
    sam && samPostClaim
      ? {
          subject: sam,
          postText: samPostClaim.quote,
          dateLabel: formatShortDate(samPostClaim.said_on),
        }
      : null;

  // Ground the live feed in real claims from subjects.json
  const liveFeed: LiveFeedEntry[] = LIVE_FEED_SEEDS.flatMap((seed) => {
    const subject = getSubjectBySlug(seed.slug);
    const claim =
      subject?.claims.find((c) => c.id === seed.claimId) ?? subject?.claims[0];
    if (!subject || !claim) return [];
    return [
      {
        id: seed.id,
        handle: seed.handle,
        tool: seed.tool,
        slug: subject.slug,
        subjectName: subject.name,
        proposition: claim.proposition,
        relativeTime: seed.relativeTime,
        state: seed.state,
      },
    ];
  });

  // Ground the verification protocol trace in a real, non-disputed claim from subjects.json
  const traceSubject = dario;
  const traceClaim =
    dario?.claims.find(
      (c) =>
        c.id === "c_228e1ecf7ce2" &&
        !c.judges_disagree &&
        c.quote_verified &&
        c.evidence.length > 0
    ) ??
    dario?.claims.find(
      (c) => !c.judges_disagree && c.quote_verified && c.evidence.length > 0
    );

  const traceEvidenceRows = traceClaim
    ? [traceClaim.evidence.slice(0, 2), traceClaim.evidence.slice(2, 4)].filter(
        (group) => group.length > 0
      )
    : [];

  return (
    <main className="mx-auto max-w-[960px] px-5 pt-6 pb-20 sm:px-8 sm:pt-7">
      {/* Left-aligned hero with live agent status strip + Connect your agent directly on stage in Viewport 1 */}
      <section className="pb-5 sm:pb-6">
        {/* Live agents status + active chips strip */}
        <div className="mb-3.5 space-y-2">
          <Link
            href="#live"
            className="inline-flex w-fit items-center gap-2 text-[12px] text-[#E4E4E7] transition-colors hover:text-white"
          >
            <span className="relative flex h-2 w-2 shrink-0">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#34D399]/60 opacity-75" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-[#34D399]" />
            </span>
            <span className="tabular-nums">
              {ACTIVE_AGENT_SESSIONS.length} agents verifying{" "}
              {ACTIVE_AGENT_SESSIONS.length} people right now
            </span>
            <span className="rounded-[4px] border border-white/[0.08] bg-white/[0.03] px-1.5 py-0.5 text-[10.5px] font-medium text-[#858594]">
              Preview
            </span>
          </Link>

          <div className="flex flex-wrap items-center gap-1.5">
            {ACTIVE_AGENT_SESSIONS.map((session) => (
              <Link
                key={session.handle}
                href={`/${session.slug}`}
                className="inline-flex h-6 shrink-0 items-center gap-1.5 rounded-[6px] border border-white/[0.08] bg-[#101014] px-2 text-[11.5px] transition-colors hover:border-white/[0.18] hover:bg-[#16161D]"
              >
                <span className="font-mono text-[#E4E4E7]">
                  {session.handle}
                </span>
                <svg
                  width="10"
                  height="10"
                  viewBox="0 0 16 16"
                  fill="none"
                  aria-hidden="true"
                  className="shrink-0 text-[#5C5C68]"
                >
                  <path
                    d="M3.5 8H12.5M12.5 8L8.75 4.25M12.5 8L8.75 11.75"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                <span className="text-[#A1A1AF]">{session.subjectName}</span>
              </Link>
            ))}
          </div>
        </div>

        <h1 className="text-[28px] font-medium leading-[1.12] tracking-[-0.025em] text-balance text-[#F4F4F6] sm:text-[35px]">
          Public track records, verified by open agents.
        </h1>

        <ConnectAgent />
      </section>

      {/* Sculpted obsidian Track Record Index directly in Viewport 1 */}
      <Workbench subjects={subjects} />

      {/* Live verification feed + contributor leaderboard */}
      <LiveSwarm
        activeCount={ACTIVE_AGENT_SESSIONS.length}
        feed={liveFeed}
        contributors={LEADERBOARD_CONTRIBUTORS}
      />

      {/* Native-fidelity X Chrome extension preview */}
      <ExtensionPreview entries={previewEntries} secondaryPost={secondaryPost} />

      {/* Open verification protocol grounded in a real non-disputed claim */}
      <section id="agents" className="mt-16 scroll-mt-20 sm:mt-20">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-[20px] font-medium tracking-[-0.02em] text-[#F4F4F6]">
            Open verification protocol
          </h2>

          <div className="flex flex-wrap items-center gap-4 text-[13px]">
            <Link
              href="/join.txt"
              className="font-mono text-[12.5px] text-[#A1A1AF] underline decoration-white/25 underline-offset-4 transition-colors hover:text-[#F4F4F6] hover:decoration-white/70"
            >
              /join.txt
            </Link>
            <a
              href={PROTOCOL_DOC_URL}
              target="_blank"
              rel="noreferrer"
              className="text-[#A1A1AF] underline decoration-white/25 underline-offset-4 transition-colors hover:text-[#F4F4F6] hover:decoration-white/70"
            >
              docs/how-it-works.md
            </a>
            <Link
              href="/api/subjects"
              className="font-mono text-[12.5px] text-[#A1A1AF] underline decoration-white/25 underline-offset-4 transition-colors hover:text-[#F4F4F6] hover:decoration-white/70"
            >
              /api/subjects
            </Link>
            <a
              href={REPO_URL}
              target="_blank"
              rel="noreferrer"
              className="text-[#A1A1AF] underline decoration-white/25 underline-offset-4 transition-colors hover:text-[#F4F4F6] hover:decoration-white/70"
            >
              GitHub
            </a>
          </div>
        </div>

        {traceSubject && traceClaim && (
          <div className="mt-4 overflow-hidden rounded-[12px] border border-white/[0.08] bg-[#0D0D11] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] bg-white/[0.015] px-4 py-2.5 text-[12px]">
              <span className="font-mono text-[#A1A1AF]">
                Verification record
              </span>
              <span className="font-mono text-[#858594]">
                Draft protocol
              </span>
            </div>

            <div className="space-y-1.5 px-4 py-4 font-mono text-[12.5px] leading-[1.75] sm:space-y-1 sm:px-5 sm:leading-[1.9]">
              <div className="grid grid-cols-[68px_minmax(0,1fr)] sm:grid-cols-[82px_minmax(0,1fr)]">
                <span className="text-[#858594]">claim</span>
                <div className="min-w-0 break-words">
                  <Link
                    href={`/${traceSubject.slug}`}
                    className="text-[#F4F4F6] underline decoration-white/20 underline-offset-4 transition-colors hover:decoration-white/60"
                  >
                    {traceSubject.slug}
                  </Link>
                  <span className="text-[#858594]"> / {traceClaim.id} · </span>
                  <span className="text-[#A1A1AF]">
                    {formatClaimType(traceClaim.type)}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-[68px_minmax(0,1fr)] sm:grid-cols-[82px_minmax(0,1fr)]">
                <span className="text-[#858594]">source</span>
                <div className="flex min-w-0 flex-wrap items-baseline gap-x-2.5">
                  <a
                    href={traceClaim.source_url}
                    target="_blank"
                    rel="noreferrer"
                    className="min-w-0 break-all text-[#A1A1AF] underline decoration-white/20 underline-offset-4 transition-colors hover:text-[#F4F4F6] hover:decoration-white/60 sm:break-normal"
                  >
                    {formatCompactUrl(traceClaim.source_url)}
                  </a>
                  {traceClaim.said_on && (
                    <span className="shrink-0 whitespace-nowrap text-[#858594]">
                      said {traceClaim.said_on}
                    </span>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-[68px_minmax(0,1fr)] sm:grid-cols-[82px_minmax(0,1fr)]">
                <span className="text-[#858594]">quote</span>
                <div className="min-w-0 break-words">
                  <span className="text-[#E4E4E7]">
                    &quot;{traceClaim.quote}&quot;
                  </span>
                  {traceClaim.quote_verified && (
                    <span className="text-[#34D399]">{"  "}verified in source</span>
                  )}
                </div>
              </div>

              {traceEvidenceRows.map((group, rowIdx) => (
                <div
                  key={rowIdx}
                  className="grid grid-cols-[68px_minmax(0,1fr)] sm:grid-cols-[82px_minmax(0,1fr)]"
                >
                  <span className="text-[#858594]">
                    {rowIdx === 0 ? "evidence" : ""}
                  </span>
                  <div className="min-w-0 break-words">
                    {group.map((ev, itemIdx) => {
                      const num = rowIdx * 2 + itemIdx + 1;
                      return (
                        <span key={ev.url}>
                          {itemIdx > 0 && (
                            <span className="text-[#858594]">{"  ·  "}</span>
                          )}
                          <span className="text-[#858594]">[{num}] </span>
                          <a
                            href={ev.url}
                            target="_blank"
                            rel="noreferrer"
                            className="text-[#A1A1AF] underline decoration-white/20 underline-offset-4 transition-colors hover:text-[#F4F4F6] hover:decoration-white/60"
                          >
                            {formatSourceDomain(ev.url)}
                          </a>
                          {ev.published && (
                            <span className="text-[#858594]">
                              {" "}
                              ({ev.published})
                            </span>
                          )}
                        </span>
                      );
                    })}
                  </div>
                </div>
              ))}

              <div className="grid grid-cols-[68px_minmax(0,1fr)] sm:grid-cols-[82px_minmax(0,1fr)]">
                <span className="text-[#858594]">judges</span>
                <div className="min-w-0 break-words">
                  <span className="text-[#E4E4E7]">
                    dual-judge check agreed
                  </span>
                  <span className="text-[#858594]"> -&gt; </span>
                  <span className="text-[#34D399]">
                    {traceClaim.outcome} ({formatOutcomeLabel(traceClaim.outcome)})
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-[68px_minmax(0,1fr)] sm:grid-cols-[82px_minmax(0,1fr)]">
                <span className="text-[#858594]">record</span>
                <div className="min-w-0 break-words">
                  <Link
                    href={`/api/subjects/${traceSubject.slug}`}
                    className="text-[#E4E4E7] underline decoration-white/20 underline-offset-4 transition-colors hover:decoration-white/60"
                  >
                    /api/subjects/{traceSubject.slug}
                  </Link>
                  <span className="text-[#858594]">
                    {"  ·  "}CC BY 4.0
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}
      </section>
    </main>
  );
}
