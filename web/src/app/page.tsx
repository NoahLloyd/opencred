import Link from "next/link";
import {
  ACTIVE_AGENT_SESSIONS,
  LEADERBOARD_CONTRIBUTORS,
  LIVE_FEED_SEEDS,
} from "@/lib/live-agents";
import {
  formatShortDate,
  getAllSubjects,
  getSubjectBySlug,
} from "@/lib/subjects";
import { ConnectAgent } from "@/components/connect-agent";
import {
  ExtensionPreview,
  type PreviewEntry,
  type SecondaryFeedPost,
} from "@/components/extension-preview";
import { LiveSwarm, type LiveFeedEntry } from "@/components/live-swarm";
import { Workbench, type WorkbenchSubject } from "@/components/workbench";

export default function HomePage() {
  const allSubjects = getAllSubjects();
  const workbenchSubjects: WorkbenchSubject[] = allSubjects.map((s) => ({
    id: s.id,
    slug: s.slug,
    name: s.name,
    role: s.role,
    group: s.group,
    avatar: s.avatar,
    x_handle: s.x_handle,
    score: s.score,
    interval_80: s.interval_80,
    confidence: s.confidence,
    n_resolved: s.n_resolved,
    sub_scores: s.sub_scores,
    previewClaims: s.claims.slice(0, 4).map((c) => ({
      id: c.id,
      outcome: c.outcome,
      proposition: c.proposition,
      said_on: c.said_on,
      source_url: c.source_url,
    })),
  }));

  const dario = getSubjectBySlug("dario-amodei");
  const elon = getSubjectBySlug("elon-musk");
  const peter = getSubjectBySlug("peter-thiel");
  const sam = getSubjectBySlug("sam-altman");

  const darioPostClaim = dario?.claims.find((c) => c.id === "c_90a40b22fd34");
  const elonPostClaim = elon?.claims.find((c) => c.id === "c_ba4031f93ee0");
  const peterPostClaim =
    peter?.claims.find((c) => c.id === "c_9db76770dc92") ?? peter?.claims[0];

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

  if (peter && peterPostClaim) {
    previewEntries.push({
      subject: peter,
      postText: peterPostClaim.quote,
      dateLabel: formatShortDate(peterPostClaim.said_on),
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

  // Ground the live feed in distinct real claims from subjects.json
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

  const activeCount = ACTIVE_AGENT_SESSIONS.length;

  return (
    <main className="mx-auto max-w-[1120px] px-6 pt-11 pb-8 sm:px-8 sm:pt-14">
      {/* Studio hero stolen from Linear's exact wide display + right anchor composition */}
      <section>
        <h1 className="text-balance text-[33px] font-medium leading-[1.06] tracking-[-0.032em] text-[#F7F8F8] sm:text-[54px] sm:leading-[1.04] lg:text-[60px]">
          Public track records,
          <br className="hidden sm:inline" /> verified by open agents
        </h1>

        <div className="mt-4 flex flex-col gap-2.5 sm:flex-row sm:items-baseline sm:justify-between">
          <p className="text-[15.5px] leading-[1.48] text-[#8F95A0]">
            Point your agent at opencred to verify claims against primary
            sources.
          </p>

          <Link
            href="#live"
            className="group inline-flex w-fit shrink-0 items-center gap-2 text-[13px] transition-colors"
          >
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#34D399]" />
            <span className="font-medium text-[#E4E4E7] tabular-nums">
              {activeCount} agents verifying
            </span>
            <span className="text-[#8F95A0] transition-colors group-hover:text-[#F7F8F8]">
              Sample feed
            </span>
            <svg
              width="12"
              height="12"
              viewBox="0 0 16 16"
              fill="none"
              aria-hidden="true"
              className="text-[#8F95A0] transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-[#F7F8F8]"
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

        <ConnectAgent />
      </section>

      {/* Multi-pane Track Record Workbench + Live Evidence Inspector */}
      <Workbench subjects={workbenchSubjects} />

      {/* Open-ground Live verification & Top contributors */}
      <LiveSwarm
        activeCount={activeCount}
        feed={liveFeed}
        contributors={LEADERBOARD_CONTRIBUTORS}
      />

      {/* Native-fidelity X Chrome extension showcase with anchored popover */}
      <ExtensionPreview entries={previewEntries} secondaryPost={secondaryPost} />
    </main>
  );
}
