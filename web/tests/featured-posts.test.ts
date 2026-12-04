import { describe, expect, it } from "bun:test";
import { FEATURED_POSTS, FEATURED_SLUGS } from "../src/app/featured-posts";
import { formatShortDate, getSubjectBySlug } from "../src/lib/subjects";

const VARIANTS = ["xPost", "linkedinPost", "blueskyPost"] as const;

describe("home page mock posts", () => {
  it("covers every featured person", () => {
    expect(Object.keys(FEATURED_POSTS).sort()).toEqual([...FEATURED_SLUGS].sort());
  });

  for (const slug of FEATURED_SLUGS) {
    for (const variant of VARIANTS) {
      it(`${slug} ${variant} is a claim quote of that person, character for character`, () => {
        const subject = getSubjectBySlug(slug);
        expect(subject).toBeDefined();
        const post = FEATURED_POSTS[slug][variant];
        const claim = subject!.claims.find((candidate) => candidate.quote === post.body);
        if (!claim) {
          throw new Error(`"${post.body}" is not the quote of any claim by ${subject!.name} in web/src/data/subjects.json`);
        }
        // The dataset checked the quote against its source.
        expect(claim.quote_verified).toBe(true);
        // A post that shows a calendar date ("Sep 23" or "Sep 23, 2026", not an age such as "4d")
        // shows the date the dataset records for the quote.
        if ("date" in post && /^[A-Z][a-z]{2} \d/.test(post.date)) {
          expect(formatShortDate(claim.said_on).startsWith(post.date)).toBe(true);
        }
      });
    }
  }
});
