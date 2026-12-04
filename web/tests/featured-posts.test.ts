import { describe, expect, it } from "bun:test";
import {
  FEATURED_BLUESKY_POSTS,
  FEATURED_LINKEDIN_POSTS,
  FEATURED_X_POSTS,
} from "../src/app/featured-posts";
import { formatShortDate, getSubjectBySlug } from "../src/lib/subjects";

const CALENDAR_DATE_PATTERN = /^[A-Z][a-z]{2}( \d{1,2},)? \d{4}$/;

describe("home page timeline posts", () => {
  it("lists four distinct people per platform", () => {
    for (const feed of [
      FEATURED_X_POSTS,
      FEATURED_LINKEDIN_POSTS,
      FEATURED_BLUESKY_POSTS,
    ]) {
      expect(feed.length).toBe(4);
      expect(new Set(feed.map((post) => post.slug)).size).toBe(4);
    }
  });

  for (const post of FEATURED_X_POSTS) {
    it(`X post for ${post.slug} uses a real X account, status URL, and verified date`, () => {
      const subject = getSubjectBySlug(post.slug);
      expect(subject).toBeDefined();
      expect(subject!.n_resolved).toBeGreaterThanOrEqual(5);
      expect(subject!.x_handle).toBeTruthy();
      expect(post.sourceUrl).toMatch(
        new RegExp(`^https://x\\.com/${subject!.x_handle}/status/\\d+$`),
      );
      expect(post.date).toMatch(CALENDAR_DATE_PATTERN);
      expect(post.body.trim().length).toBeGreaterThan(0);

      const matchingClaims = subject!.claims.filter(
        (claim) => claim.source_url === post.sourceUrl,
      );
      if (matchingClaims.length > 0) {
        const claim = matchingClaims.find(
          (candidate) => candidate.quote === post.body,
        );
        if (!claim) {
          throw new Error(
            `"${post.body}" does not match any claim quote for ${post.sourceUrl} in web/src/data/subjects.json`,
          );
        }
        expect(claim.quote_verified).toBe(true);
        expect(formatShortDate(claim.said_on)).toBe(post.date);
      }
    });
  }

  for (const post of FEATURED_LINKEDIN_POSTS) {
    it(`LinkedIn post for ${post.slug} uses a real LinkedIn account and calendar date`, () => {
      const subject = getSubjectBySlug(post.slug);
      expect(subject).toBeDefined();
      expect(subject!.n_resolved).toBeGreaterThanOrEqual(5);
      expect(subject!.linkedin_slug).toBeTruthy();
      expect(post.sourceUrl.startsWith(`https://www.linkedin.com/in/${subject!.linkedin_slug}`)).toBe(true);
      expect(post.date).toMatch(CALENDAR_DATE_PATTERN);
      expect(post.body.trim().length).toBeGreaterThan(0);
    });
  }

  for (const post of FEATURED_BLUESKY_POSTS) {
    it(`Bluesky post for ${post.slug} uses a real Bluesky account, post URL, and calendar date`, () => {
      const subject = getSubjectBySlug(post.slug);
      expect(subject).toBeDefined();
      expect(subject!.n_resolved).toBeGreaterThanOrEqual(5);
      expect(subject!.bluesky_handle).toBeTruthy();
      expect(post.sourceUrl).toMatch(
        new RegExp(
          `^https://bsky\\.app/profile/${subject!.bluesky_handle!.replace(/\./g, "\\.")}/post/[a-z0-9]+$`,
        ),
      );
      expect(post.date).toMatch(CALENDAR_DATE_PATTERN);
      expect(post.body.trim().length).toBeGreaterThan(0);
    });
  }
});
