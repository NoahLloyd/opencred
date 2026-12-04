import type { TimelinePerson } from "@/components/timeline-feed";

/**
 * The illustrative social posts on the home page. The platform chrome (handles, counts, ages) is
 * illustrative, but every `body` is attributed to a real person, so each one must be a claim quote
 * of that person in web/src/data/subjects.json, word for word and character for character. A test
 * (web/tests/featured-posts.test.ts) fails if one is not. Where a post shows a calendar date, it is
 * the date the dataset records for that quote.
 */
export const FEATURED_POSTS: Record<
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
      date: "Dec 29, 2023",
      body: "Congrats to the SpaceX team on achieving 96 launches in 2023!",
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
      body: "As we’ve demonstrated today, humans can collaborate with AI to perform the experiments, validate key results in a few weeks and, if necessary, work with the AI to iterate on what they find.",
      replies: "412",
      reposts: "1.1K",
      likes: "6.8K",
      views: "1.4M",
    },
    linkedinPost: {
      age: "5d",
      body: "As we’ve demonstrated today, humans can collaborate with AI to perform the experiments, validate key results in a few weeks and, if necessary, work with the AI to iterate on what they find.",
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
      body: "scientists that come up with new ideas & frameworks are more often the experienced ones, not the young as we tend to believe.",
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

export const FEATURED_SLUGS = [
  "warren-buffett",
  "elon-musk",
  "dario-amodei",
  "nassim-taleb",
] as const;
