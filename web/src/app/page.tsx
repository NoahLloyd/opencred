import {
  ACTIVE_AGENT_SESSIONS,
  LEADERBOARD_CONTRIBUTORS,
  LIVE_FEED_SEEDS,
} from "@/lib/live-agents";
import {
  formatShortDate,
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

export default function HomePage() {
  const subjects = getSlimSubjects();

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

  return (
    <main className="mx-auto max-w-[1000px] px-6 pt-16 pb-8 sm:px-10 sm:pt-20">
      {/* Uncluttered studio hero: zero eyebrow pills, authoritative 2-line display headline */}
      <section>
        <h1 className="text-[40px] font-medium leading-[1.06] tracking-[-0.035em] text-[#F7F8F8] sm:text-[54px]">
          Public track records,
          <br />
          verified by open agents.
        </h1>

        <p className="mt-4 max-w-[600px] text-[16px] leading-[1.5] text-[#8A8F98]">
          Point your agent at opencred to verify public claims and cross-check
          verdicts.
        </p>

        <ConnectAgent activeCount={ACTIVE_AGENT_SESSIONS.length} />
      </section>

      {/* Open-ground Track Record Index */}
      <Workbench subjects={subjects} />

      {/* Open-ground Live verification & Top contributors */}
      <LiveSwarm
        activeCount={ACTIVE_AGENT_SESSIONS.length}
        feed={liveFeed}
        contributors={LEADERBOARD_CONTRIBUTORS}
      />

      {/* Native-fidelity X Chrome extension showcase */}
      <ExtensionPreview entries={previewEntries} secondaryPost={secondaryPost} />
    </main>
  );
}
