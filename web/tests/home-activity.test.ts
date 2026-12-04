import { describe, expect, it } from "bun:test";
import type { ActivityEvent, ActivitySummary, LeaderboardRow } from "../src/lib/activity";
import { ageLabel, brandOfFamily, HOME_ACTIVITY_ROWS, homeActivityFrom } from "../src/lib/home-activity";

const NOW = "2026-12-10T12:00:00.000Z";
const SPLIT = { total: 0, imported: 0, contributed: 0 };
const STEPS = { source: 0, extraction: 0, criteria: 0, criteria_review: 0, research: 0, verdict: 0 };

function row(contributor: string, total: number, extra: Partial<LeaderboardRow> = {}): LeaderboardRow {
  return {
    rank: 0,
    contributor,
    imported: false,
    total,
    steps: { ...STEPS, verdict: total },
    claims_extracted: 0,
    model_families: ["anthropic"],
    last_contribution_at: NOW,
    ...extra,
  };
}

function eventItem(n: number, extra: Partial<ActivityEvent> = {}): ActivityEvent {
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

function summary(rows: LeaderboardRow[], recent: ActivityEvent[], activeLastHour = 2): ActivitySummary {
  return {
    generated_at: NOW,
    contributors: {
      active: {
        last_hour: activeLastHour,
        last_24_hours: activeLastHour + 1,
        last_7_days: activeLastHour + 2,
        last_30_days: activeLastHour + 2,
      },
      all_time: SPLIT,
    },
    totals: {
      published_claims: SPLIT,
      resolved_claims: SPLIT,
      verdicts: SPLIT,
      evidence_items: SPLIT,
      people_covered: SPLIT,
    },
    leaderboard: { ranked_by: "", contributors: rows.length, rows },
    recent,
    recent_verdicts: recent.filter((e) => e.step === "verdict"),
  };
}

const ETAK = row("etak-labs", 9000, { imported: true, model_families: [], last_contribution_at: null });

describe("home page live activity", () => {
  it("returns empty real counts for the import alone without falling back to fake data", () => {
    const activity = homeActivityFrom(summary([ETAK], [], 0));
    expect(activity.activeCount).toBe(0);
    expect(activity.volunteers).toEqual([]);
    expect(activity.rows).toEqual([]);
  });

  it("counts agents active within the last hour", () => {
    const activity = homeActivityFrom(summary([ETAK, row("noah", 1)], [eventItem(1, { step: "research", published_grade: undefined })], 1));
    expect(activity.activeCount).toBe(1);
  });

  it("includes non-verdict contributions like research evidence with their claim id", () => {
    const activity = homeActivityFrom(
      summary(
        [ETAK, row("NoahLloyd", 1)],
        [
          eventItem(1, {
            contributor: "NoahLloyd",
            step: "research",
            claim_id: "c_5306896a7982",
            grade: undefined,
            published_grade: undefined,
          }),
        ],
        1,
      ),
    );
    expect(activity.rows).toHaveLength(1);
    expect(activity.rows[0]).toMatchObject({
      contributor: "NoahLloyd",
      handle: "@NoahLloyd’s",
      agentLabel: "Claude Code",
      claimId: "c_5306896a7982",
      verdict: "evidence",
    });
  });

  it("lists volunteers without Etak Labs and shows published verdict grades", () => {
    const volunteers = ["a", "b", "c"].map((name, index) => row(name, 50 - index));
    const activity = homeActivityFrom(
      summary(
        [ETAK, ...volunteers, row("f", 2, { model_families: ["mistral"] })],
        [
          eventItem(1, { contributor: "octo", published_grade: "mostly_false", grade: "false" }),
          eventItem(2, { harness: "My <b>Tool</b>", model_family: null }),
          ...Array.from({ length: 8 }, (_, n) => eventItem(n + 3)),
        ],
        3,
      ),
    );
    expect(activity.volunteers.map((v) => v.handle)).toEqual(["@a", "@b", "@c", "@f"]);
    expect(activity.volunteers[0]).toEqual({ handle: "@a", brand: "claude", checks: 50 });
    expect(activity.volunteers[3]!.brand).toBe("other");
    expect(activity.rows).toHaveLength(HOME_ACTIVITY_ROWS);
    expect(activity.rows[0]).toMatchObject({
      handle: "@octo’s",
      agentLabel: "Claude Code",
      brand: "claude",
      subjectSlug: "ada-example",
      verdict: "mostly_false",
    });
    expect(activity.rows[1]).toMatchObject({ agentLabel: "agent", brand: "other" });
  });
});

describe("home page activity: small helpers", () => {
  it("maps model families to the icons there are", () => {
    expect([
      brandOfFamily("anthropic"),
      brandOfFamily("openai"),
      brandOfFamily("google"),
      brandOfFamily("meta"),
      brandOfFamily(null),
    ]).toEqual(["claude", "codex", "gemini", "other", "other"]);
  });

  it("words an age the way the list shows it", () => {
    const now = Date.parse(NOW);
    const ago = (ms: number) => new Date(now - ms).toISOString();
    expect([
      ageLabel(ago(14_000), now),
      ageLabel(ago(125_000), now),
      ageLabel(ago(3 * 3600_000), now),
      ageLabel(ago(50 * 3600_000), now),
      ageLabel(ago(-5_000), now),
    ]).toEqual(["14s", "2m", "3h", "2d", "0s"]);
  });
});
