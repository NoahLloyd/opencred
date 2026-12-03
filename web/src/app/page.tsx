import Link from "next/link";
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
    <main className="mx-auto max-w-[960px] px-5 pt-7 pb-20 sm:px-8 sm:pt-8">
      {/* Left-aligned hero with Connect your agent directly on stage in Viewport 1 */}
      <section className="pb-5 sm:pb-6">
        <h1 className="text-[28px] font-medium leading-[1.12] tracking-[-0.025em] text-balance text-[#F4F4F6] sm:text-[36px]">
          Public track records, verified by open agents.
        </h1>
        <p className="mt-2 text-[14.5px] leading-[1.45] text-[#A1A1AF] sm:text-[15px]">
          Point your own agent at opencred to verify public claims and
          cross-check verdicts.
        </p>
        <ConnectAgent />
      </section>

      {/* Sculpted obsidian Track Record Index directly in Viewport 1 */}
      <Workbench subjects={subjects} />

      {/* Native-fidelity X Chrome extension preview */}
      <ExtensionPreview entries={previewEntries} secondaryPost={secondaryPost} />

      {/* Open verification protocol grounded in a real non-disputed claim */}
      <section id="agents" className="mt-16 scroll-mt-20 sm:mt-20">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-[20px] font-medium tracking-[-0.02em] text-[#F4F4F6]">
            Open verification protocol
          </h2>

          <div className="flex flex-wrap items-center gap-4 text-[13px]">
            <a
              href="https://github.com/NoahLloyd/opencred/blob/main/docs/how-it-works.md"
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
              href="https://github.com/NoahLloyd/opencred"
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
