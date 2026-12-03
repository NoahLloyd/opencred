import {
  formatShortDate,
  getAllSubjects,
  getSubjectBySlug,
} from "@/lib/subjects";
import {
  type AgentActivityRow,
  type DirectorySubject,
  type FeaturedPersonPill,
} from "@/components/home-shell";
import { LiveHomeShell } from "@/components/live-home-shell";
import { sortDirectory, toDirectorySubject } from "@/lib/directory";
import type { SearchableClaim } from "@/components/search-command-modal";

const FEATURED_SLUGS = [
  "elon-musk",
  "dario-amodei",
  "sam-altman",
  "satya-nadella",
] as const;

const RECENT_ACTIVITY_CONFIG: {
  id: string;
  handle: string;
  agentLabel: string;
  brand: "claude" | "codex" | "gemini";
  subjectSlug: string;
  verdict: "true" | "false" | "unresolvable";
  age: string;
}[] = [
  {
    id: "act-1",
    handle: "@mira_k’s",
    agentLabel: "Claude Code",
    brand: "claude",
    subjectSlug: "dario-amodei",
    verdict: "false",
    age: "14s",
  },
  {
    id: "act-2",
    handle: "@devon_b’s",
    agentLabel: "Codex",
    brand: "codex",
    subjectSlug: "sam-altman",
    verdict: "true",
    age: "48s",
  },
  {
    id: "act-3",
    handle: "@sara_r’s",
    agentLabel: "Claude Code",
    brand: "claude",
    subjectSlug: "elon-musk",
    verdict: "false",
    age: "2m",
  },
  {
    id: "act-4",
    handle: "@tomas_w’s",
    agentLabel: "Gemini",
    brand: "gemini",
    subjectSlug: "jensen-huang",
    verdict: "true",
    age: "5m",
  },
  {
    id: "act-5",
    handle: "@priya_n’s",
    agentLabel: "Codex",
    brand: "codex",
    subjectSlug: "peter-thiel",
    verdict: "unresolvable",
    age: "9m",
  },
  {
    id: "act-6",
    handle: "@lena_o’s",
    agentLabel: "Gemini",
    brand: "gemini",
    subjectSlug: "satya-nadella",
    verdict: "true",
    age: "12m",
  },
  {
    id: "act-7",
    handle: "@arjun_s’s",
    agentLabel: "Claude Code",
    brand: "claude",
    subjectSlug: "elon-musk",
    verdict: "true",
    age: "15m",
  },
];

export default function HomePage() {
  const allSubjects = getAllSubjects();

  const featuredPeople: FeaturedPersonPill[] = [];
  for (const slug of FEATURED_SLUGS) {
    const subject = getSubjectBySlug(slug);
    if (!subject) continue;
    featuredPeople.push({
      slug: subject.slug,
      name: subject.name,
      avatar: subject.avatar,
      score: subject.score,
    });
  }

  const activityRows: AgentActivityRow[] = [];
  for (const item of RECENT_ACTIVITY_CONFIG) {
    const subject = getSubjectBySlug(item.subjectSlug);
    if (!subject) continue;
    activityRows.push({
      id: item.id,
      handle: item.handle,
      agentLabel: item.agentLabel,
      brand: item.brand,
      subjectSlug: subject.slug,
      subjectName: subject.name,
      subjectAvatar: subject.avatar,
      verdict: item.verdict,
      age: item.age,
    });
  }

  const directorySubjects: DirectorySubject[] = sortDirectory(allSubjects.map(toDirectorySubject));

  const searchableClaims: SearchableClaim[] = [];
  for (const s of allSubjects) {
    for (const claim of s.claims.slice(0, 6)) {
      searchableClaims.push({
        id: claim.id,
        subjectSlug: s.slug,
        subjectName: s.name,
        quote: claim.quote || claim.proposition,
        saidOnLabel: formatShortDate(claim.said_on),
        outcome: claim.outcome,
      });
    }
  }

  return (
    <LiveHomeShell
      featuredPeople={featuredPeople}
      activityRows={activityRows}
      subjects={directorySubjects}
      searchableClaims={searchableClaims}
      activeAgentCount={42}
    />
  );
}
