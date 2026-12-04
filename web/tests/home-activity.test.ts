import { describe, expect, it } from "bun:test";
import type { ActivityEvent, ActivitySummary, LeaderboardRow } from "../src/lib/activity";
import { ageLabel, brandOfFamily, HOME_ACTIVITY_ROWS, HOME_ACTIVITY_SWITCH, homeActivityFrom } from "../src/lib/home-activity";

const NOW = "2026-12-10T12:00:00.000Z";
const SPLIT = { total: 0, imported: 0, contributed: 0 };
const STEPS = { source: 0, extraction: 0, criteria: 0, criteria_review: 0, research: 0, verdict: 0 };

function row(contributor: string, total: number, extra: Partial<LeaderboardRow> = {}): LeaderboardRow {
  return { rank: 0, contributor, imported: false, total, steps: { ...STEPS, verdict: total }, claims_extracted: 0, model_families: ["anthropic"], last_contribution_at: NOW, ...extra };
}

function verdict(n: number, extra: Partial<ActivityEvent> = {}): ActivityEvent {
  return {
    id: "ct_" + n,
    step: "verdict",
    contributor: "judge" + n,
    at: new Date(Date.parse(NOW) - n * 60_000).toISOString(),
    person: { id: "s_ada", slug: "ada-example", name: "Ada Example" },
    claim_id: "c_" + n,
    grade: "true",
    published_grade: "true",
    model_family: "anthropic",
    harness: "claude-code",
    ...extra,
  };
}

function summary(rows: LeaderboardRow[], verdicts: ActivityEvent[], active = 3): ActivitySummary {
  return {
    generated_at: NOW,
    contributors: { active: { last_24_hours: active, last_7_days: active, last_30_days: active }, all_time: SPLIT },
    totals: { published_claims: SPLIT, resolved_claims: SPLIT, verdicts: SPLIT, evidence_items: SPLIT, people_covered: SPLIT },
    leaderboard: { ranked_by: "", contributors: rows.length, rows },
    recent: verdicts,
    recent_verdicts: verdicts,
  };
}

const ETAK = row("etak-labs", 9000, { imported: true, model_families: [], last_contribution_at: null });
const FIVE = ["a", "b", "c", "d", "e"].map((name, index) => row(name, 50 - index));
const SEVEN = Array.from({ length: HOME_ACTIVITY_SWITCH.min_verdicts_last_week }, (_, n) => verdict(n + 1));

describe("home page activity: the illustrations stay until the record holds enough", () => {
  it("shows nothing real for the import alone", () => {
    expect(homeActivityFrom(summary([ETAK], [], 0))).toBeNull();
  });

  it("needs five volunteer accounts besides Etak Labs", () => {
    expect(homeActivityFrom(summary([ETAK, ...FIVE.slice(0, 4)], SEVEN))).toBeNull();
    expect(homeActivityFrom(summary([ETAK, ...FIVE], SEVEN))).not.toBeNull();
  });

  it("needs seven verdicts on published claims from the last seven days", () => {
    expect(homeActivityFrom(summary(FIVE, SEVEN.slice(0, 6)))).toBeNull();
    const old = SEVEN.map((event, n) => (n === 0 ? { ...event, at: "2026-12-01T00:00:00.000Z" } : event));
    expect(homeActivityFrom(summary(FIVE, old))).toBeNull();
    // A claim that is not yet due, or whose person cannot be found, is not a row and does not count.
    const unusable = [...SEVEN.slice(0, 5), verdict(6, { published_grade: "not_yet_due" }), verdict(7, { person: null })];
    expect(homeActivityFrom(summary(FIVE, unusable))).toBeNull();
  });
});

describe("home page activity: what the page shows once it switches", () => {
  const activity = homeActivityFrom(
    summary(
      [ETAK, ...FIVE, row("f", 2, { model_families: ["mistral"] })],
      [
        verdict(1, { contributor: "octo", published_grade: "mostly_false", grade: "false" }),
        verdict(2, { harness: "My <b>Tool</b>", model_family: null }),
        ...Array.from({ length: 8 }, (_, n) => verdict(n + 3)),
      ],
      4,
    ),
  )!;

  it("counts accounts active in the last 24 hours", () => {
    expect(activity.activeCount).toBe(4);
  });

  it("lists volunteers without Etak Labs, by accepted contributions", () => {
    expect(activity.volunteers.map((v) => v.handle)).toEqual(["@a", "@b", "@c", "@d", "@e", "@f"]);
    expect(activity.volunteers[0]).toEqual({ handle: "@a", brand: "claude", checks: 50 });
    expect(activity.volunteers[5]!.brand).toBe("other");
  });

  it("shows the grade the claim is published with, not the one judge's", () => {
    expect(activity.rows).toHaveLength(HOME_ACTIVITY_ROWS);
    expect(activity.rows[0]).toMatchObject({ handle: "@octo’s", agentLabel: "Claude Code", brand: "claude", subjectSlug: "ada-example", verdict: "mostly_false" });
  });

  it("does not show a harness name it does not know", () => {
    expect(activity.rows[1]).toMatchObject({ agentLabel: "agent", brand: "other" });
  });
});

describe("home page activity: small helpers", () => {
  it("maps model families to the icons there are", () => {
    expect([brandOfFamily("anthropic"), brandOfFamily("openai"), brandOfFamily("google"), brandOfFamily("meta"), brandOfFamily(null)]).toEqual(["claude", "codex", "gemini", "other", "other"]);
  });

  it("words an age the way the list shows it", () => {
    const now = Date.parse(NOW);
    const ago = (ms: number) => new Date(now - ms).toISOString();
    expect([ageLabel(ago(14_000), now), ageLabel(ago(125_000), now), ageLabel(ago(3 * 3600_000), now), ageLabel(ago(50 * 3600_000), now), ageLabel(ago(-5_000), now)]).toEqual(["14s", "2m", "3h", "2d", "0s"]);
  });
});
