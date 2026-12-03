import {
  formatShortDate,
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
import type { SearchableClaim } from "@/components/search-command-modal";
import type { TimelinePerson } from "@/components/timeline-feed";

const FEATURED_POSTS: Record<
  "warren-buffett" | "elon-musk" | "dario-amodei" | "nassim-taleb",
  {
    bskyHandle: string;
    linkedinHeadline: string;
    linkedinDegree: string;
    xPost: TimelinePerson["xPost"];
    linkedinPost: TimelinePerson["linkedinPost"];
    blueskyPost: TimelinePerson["blueskyPost"];
  }
> = {
  "warren-buffett": {
    bskyHandle: "warrenbuffett.bsky.social",
    linkedinHeadline: "Chairman and CEO at Berkshire Hathaway",
    linkedinDegree: "3rd+",
    xPost: {
      date: "Feb 28, 2002",
      body: "We will not take cash compensation, restricted stock or option grants that would make our results superior to yours.",
      replies: "840",
      reposts: "3.2K",
      likes: "29K",
      views: "4.6M",
    },
    linkedinPost: {
      age: "1w",
      body: "Greg Abel will become the boss at yearend.",
    },
    blueskyPost: {
      date: "Nov 10, 2025",
      body: "Greg Abel will become the boss at yearend.",
      replies: "215",
      reposts: "410",
      likes: "3.8K",
    },
  },
  "elon-musk": {
    bskyHandle: "elonmusk.bsky.social",
    linkedinHeadline: "CEO at xAI and Tesla",
    linkedinDegree: "3rd+",
    xPost: {
      date: "Dec 31, 2024",
      body: "𝕏 is the number 1 source of news on Earth.",
      replies: "21K",
      reposts: "38K",
      likes: "312K",
      views: "48M",
    },
    linkedinPost: {
      age: "3d",
      body: "𝕏 is the number 1 source of news on Earth.",
    },
    blueskyPost: {
      date: "4d",
      body: "Grok 3 release with live demo on Monday night at 8pm PT. Smartest AI on Earth.",
      replies: "1.1K",
      reposts: "640",
      likes: "5.2K",
    },
  },
  "dario-amodei": {
    bskyHandle: "darioamodei.bsky.social",
    linkedinHeadline: "CEO and Co-founder at Anthropic",
    linkedinDegree: "2nd",
    xPost: {
      date: "Sep 23",
      body: "As we've demonstrated today, humans can collaborate with AI to perform the experiments, validate key results in a few weeks and iterate on what they find.",
      replies: "412",
      reposts: "1.1K",
      likes: "6.8K",
      views: "1.4M",
    },
    linkedinPost: {
      age: "5d",
      body: "As we've demonstrated today, humans can collaborate with AI to perform the experiments and validate key results in a few weeks.",
    },
    blueskyPost: {
      date: "Feb 28, 2025",
      body: "We will have web search very soon.",
      replies: "212",
      reposts: "348",
      likes: "2.9K",
    },
  },
  "nassim-taleb": {
    bskyHandle: "nntaleb.bsky.social",
    linkedinHeadline: "Author & Risk Analyst · NYU Tandon",
    linkedinDegree: "2nd",
    xPost: {
      date: "Sep 19, 2025",
      body: "scientists that come up with new ideas & frameworks are more often the experienced ones, not the young as we tend to believe.",
      replies: "318",
      reposts: "1.4K",
      likes: "11K",
      views: "1.9M",
    },
    linkedinPost: {
      age: "2w",
      body: "Scientists that come up with new ideas and frameworks are more often the experienced ones, not the young as we tend to believe.",
    },
    blueskyPost: {
      date: "Sep 19, 2025",
      body: "scientists that come up with new ideas & frameworks are more often the experienced ones, not the young as we tend to believe.",
      replies: "142",
      reposts: "390",
      likes: "3.4K",
    },
  },
};

const FEATURED_SLUGS = [
  "warren-buffett",
  "elon-musk",
  "dario-amodei",
  "nassim-taleb",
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
