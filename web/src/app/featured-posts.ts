/**
 * Platform-native posts shown in the home page timeline preview.
 *
 * Every person listed here has a real opencred record in web/src/data/subjects.json AND a real
 * account on that platform (x_handle on X, linkedin_slug on LinkedIn, bluesky_handle on Bluesky).
 * Every post body is a real public post from that person on that platform with its real calendar
 * date. Where a post's sourceUrl matches a claim in subjects.json, web/tests/featured-posts.test.ts
 * checks that the quote and date match character for character.
 */

export interface FeaturedXPostConfig {
  slug: "warren-buffett" | "elon-musk" | "dario-amodei" | "nassim-taleb";
  date: string;
  body: string;
  sourceUrl: string;
  replies: string;
  reposts: string;
  likes: string;
  views: string;
}

export interface FeaturedLinkedInPostConfig {
  slug: "satya-nadella" | "bill-gates" | "ray-dalio" | "yann-lecun";
  linkedinHeadline: string;
  linkedinDegree: string;
  date: string;
  body: string;
  sourceUrl: string;
}

export interface FeaturedBlueskyPostConfig {
  slug: "gary-marcus" | "yann-lecun" | "bill-gates" | "rodney-brooks";
  date: string;
  body: string;
  sourceUrl: string;
  replies: string;
  reposts: string;
  likes: string;
}

export const FEATURED_X_POSTS: readonly FeaturedXPostConfig[] = [
  {
    slug: "warren-buffett",
    date: "May 2, 2013",
    body: "Warren is in the house.",
    sourceUrl: "https://x.com/WarrenBuffett/status/329993701524918272",
    replies: "11K",
    reposts: "130K",
    likes: "135K",
    views: "12M",
  },
  {
    slug: "elon-musk",
    date: "Dec 31, 2024",
    body: "𝕏 is the number 1 source of news on Earth.",
    sourceUrl: "https://x.com/elonmusk/status/1873928098087117137",
    replies: "21K",
    reposts: "38K",
    likes: "312K",
    views: "48M",
  },
  {
    slug: "dario-amodei",
    date: "Sep 23, 2026",
    body: "As we’ve demonstrated today, humans can collaborate with AI to perform the experiments, validate key results in a few weeks and, if necessary, work with the AI to iterate on what they find.",
    sourceUrl: "https://x.com/DarioAmodei/status/2102831170299834652",
    replies: "412",
    reposts: "1.1K",
    likes: "6.8K",
    views: "1.4M",
  },
  {
    slug: "nassim-taleb",
    date: "Sep 19, 2025",
    body: "scientists that come up with new ideas & frameworks are more often the experienced ones, not the young as we tend to believe.",
    sourceUrl: "https://x.com/nntaleb/status/1969150385521639647",
    replies: "318",
    reposts: "1.4K",
    likes: "11K",
    views: "1.9M",
  },
];

export const FEATURED_LINKEDIN_POSTS: readonly FeaturedLinkedInPostConfig[] = [
  {
    slug: "satya-nadella",
    linkedinHeadline: "Chairman and CEO at Microsoft",
    linkedinDegree: "3rd+",
    date: "Nov 24, 2026",
    body: "Outcome per dollar is the frontier. We're advancing it at every layer: FLOPs-efficient pretraining (MAI Base 2), long RL climbs (Rocket), and token-efficient models.",
    sourceUrl: "https://www.linkedin.com/in/satyanadella",
  },
  {
    slug: "bill-gates",
    linkedinHeadline: "Co-founder, Microsoft · Chair, Gates Foundation",
    linkedinDegree: "3rd+",
    date: "Jul 1, 2022",
    body: "Whether you're a recent grad or a college dropout, I'm sure your resume looks a lot better than mine did 48 years ago.",
    sourceUrl: "https://www.linkedin.com/in/williamhgates",
  },
  {
    slug: "ray-dalio",
    linkedinHeadline: "Founder, CIO Mentor & Member of the Bridgewater Board",
    linkedinDegree: "3rd+",
    date: "Dec 2020",
    body: "When one is in late Stage 5 (like the US is now) the biggest question is how much the system will bend before it breaks.",
    sourceUrl: "https://www.linkedin.com/in/raydalio",
  },
  {
    slug: "yann-lecun",
    linkedinHeadline: "Co-founder, AMI Labs · Professor at NYU",
    linkedinDegree: "2nd",
    date: "Mar 10, 2026",
    body: "We just completed our seed round: $1.03B / 890M€, one of the largest seeds ever, probably the largest for a European company. We're hiring!",
    sourceUrl: "https://www.linkedin.com/in/yann-lecun",
  },
];

export const FEATURED_BLUESKY_POSTS: readonly FeaturedBlueskyPostConfig[] = [
  {
    slug: "gary-marcus",
    date: "Aug 18, 2026",
    body: "Breaking: Young adults are now more concerned about AI than enthusiastic. via @pewresearch.org",
    sourceUrl: "https://bsky.app/profile/garymarcus.bsky.social/post/3mterzsl7yk2h",
    replies: "10",
    reposts: "24",
    likes: "73",
  },
  {
    slug: "yann-lecun",
    date: "Dec 2, 2024",
    body: "The total distance flown passengers on US airlines since the last crash is 2.3 light-years. That's about 2.2*10^13 km. The last crash was on Feb 12, 2009.",
    sourceUrl: "https://bsky.app/profile/yann-lecun.bsky.social/post/3lce5u5fzqk2v",
    replies: "4",
    reposts: "8",
    likes: "161",
  },
  {
    slug: "bill-gates",
    date: "Oct 29, 2025",
    body: "Climate change is one of the most serious challenges we face, and I’m committed as ever to supporting breakthroughs that will help the world reach net-zero.",
    sourceUrl: "https://bsky.app/profile/billgates.bsky.social/post/3m4ch4hbpy223",
    replies: "137",
    reposts: "38",
    likes: "278",
  },
  {
    slug: "rodney-brooks",
    date: "Jul 22, 2026",
    body: "Report from Tesla's earnings call today. The magical-thinking promises about Optimus have caused so many others to pile on to the humanoid in the sky dream.",
    sourceUrl: "https://bsky.app/profile/rodneyabrooks.bsky.social/post/3mrbbcyejhk2e",
    replies: "0",
    reposts: "3",
    likes: "30",
  },
];
