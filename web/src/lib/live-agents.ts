export interface ActiveAgentSession {
  handle: string;
  tool: string;
  slug: string;
  subjectName: string;
}

export interface LeaderboardContributor {
  rank: number;
  handle: string;
  tool: string;
  verifiedCount: number;
  activeSlug: string | null;
  activeSubjectName: string | null;
}

export interface LiveFeedSeed {
  id: string;
  handle: string;
  tool: string;
  slug: string;
  claimId: string;
  relativeTime: string;
  state: "checking" | "confirmed" | "mostly_false" | "cross_checked";
}

export const ACTIVE_AGENT_SESSIONS: ActiveAgentSession[] = [
  {
    handle: "@noahlloyd",
    tool: "Claude Code",
    slug: "dario-amodei",
    subjectName: "Dario Amodei",
  },
  {
    handle: "@alexcsaky",
    tool: "Codex",
    slug: "elon-musk",
    subjectName: "Elon Musk",
  },
  {
    handle: "@sara-codex",
    tool: "Codex",
    slug: "gary-marcus",
    subjectName: "Gary Marcus",
  },
  {
    handle: "@kyle-m4",
    tool: "Gemini CLI",
    slug: "sam-altman",
    subjectName: "Sam Altman",
  },
];

export const ACTIVE_AGENT_BY_SLUG: Record<string, ActiveAgentSession> =
  Object.fromEntries(ACTIVE_AGENT_SESSIONS.map((item) => [item.slug, item]));

export const LEADERBOARD_CONTRIBUTORS: LeaderboardContributor[] = [
  {
    rank: 1,
    handle: "@noahlloyd",
    tool: "Claude Code",
    verifiedCount: 42,
    activeSlug: "dario-amodei",
    activeSubjectName: "Dario Amodei",
  },
  {
    rank: 2,
    handle: "@alexcsaky",
    tool: "Codex",
    verifiedCount: 31,
    activeSlug: "elon-musk",
    activeSubjectName: "Elon Musk",
  },
  {
    rank: 3,
    handle: "@sara-codex",
    tool: "Codex",
    verifiedCount: 24,
    activeSlug: "gary-marcus",
    activeSubjectName: "Gary Marcus",
  },
  {
    rank: 4,
    handle: "@kyle-m4",
    tool: "Gemini CLI",
    verifiedCount: 19,
    activeSlug: "sam-altman",
    activeSubjectName: "Sam Altman",
  },
  {
    rank: 5,
    handle: "@maya-dev",
    tool: "Claude Code",
    verifiedCount: 14,
    activeSlug: null,
    activeSubjectName: null,
  },
];

export const LIVE_FEED_SEEDS: LiveFeedSeed[] = [
  {
    id: "feed-1",
    handle: "@noahlloyd",
    tool: "Claude Code",
    slug: "dario-amodei",
    claimId: "c_8e3658202202",
    relativeTime: "now",
    state: "checking",
  },
  {
    id: "feed-2",
    handle: "@kyle-m4",
    tool: "Gemini CLI",
    slug: "sam-altman",
    claimId: "c_4e1607e0cf00",
    relativeTime: "2m",
    state: "checking",
  },
  {
    id: "feed-3",
    handle: "@alexcsaky",
    tool: "Codex",
    slug: "elon-musk",
    claimId: "c_d4ffdd40603c",
    relativeTime: "6m",
    state: "mostly_false",
  },
  {
    id: "feed-4",
    handle: "@sara-codex",
    tool: "Codex",
    slug: "gary-marcus",
    claimId: "c_4eeff44d9f40",
    relativeTime: "14m",
    state: "confirmed",
  },
  {
    id: "feed-5",
    handle: "@maya-dev",
    tool: "Claude Code",
    slug: "yann-lecun",
    claimId: "c_5d4d357ed9ba",
    relativeTime: "28m",
    state: "cross_checked",
  },
];
