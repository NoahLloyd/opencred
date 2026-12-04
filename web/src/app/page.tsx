import {
  getAllSubjects,
  getOrderedSubScores,
  getSubjectBySlug,
} from "@/lib/subjects";
import {
  type AgentActivityRow,
  type DirectorySubject,
} from "@/components/home-shell";
import { LiveHomeShell } from "@/components/live-home-shell";
import { sortDirectory, toDirectorySubject } from "@/lib/directory";
import type { TimelinePerson } from "@/components/timeline-feed";
import { FEATURED_POSTS, FEATURED_SLUGS } from "./featured-posts";
import { pageMetadata } from "./page-metadata";

export const metadata = pageMetadata({ path: "/" });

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
    subjectSlug: "warren-buffett",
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
    subjectSlug: "nassim-taleb",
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

  const featuredPeople: TimelinePerson[] = [];
  for (const slug of FEATURED_SLUGS) {
    const subject = getSubjectBySlug(slug);
    if (!subject) continue;
    const postConfig = FEATURED_POSTS[slug];
    const subScores = getOrderedSubScores(subject.sub_scores, {
      excludeLowConfidence: true,
    })
      .slice(0, 3)
      .map((item) => ({
        label: item.label,
        score: Math.round(item.data.score),
      }));

    featuredPeople.push({
      slug: subject.slug,
      name: subject.name,
      avatar: subject.avatar,
      score: subject.score,
      nResolved: subject.n_resolved,
      xHandle: subject.x_handle ?? slug,
      bskyHandle: postConfig.bskyHandle,
      linkedinHeadline: postConfig.linkedinHeadline,
      linkedinDegree: postConfig.linkedinDegree,
      subScores:
        subScores.length > 0
          ? subScores
          : [{ label: "Factual", score: Math.round(subject.score) }],
      xPost: postConfig.xPost,
      linkedinPost: postConfig.linkedinPost,
      blueskyPost: postConfig.blueskyPost,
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

  const directorySubjects: DirectorySubject[] = sortDirectory(
    allSubjects.map(toDirectorySubject),
  );

  return (
    <LiveHomeShell
      featuredPeople={featuredPeople}
      activityRows={activityRows}
      subjects={directorySubjects}
      activeAgentCount={42}
    />
  );
}
