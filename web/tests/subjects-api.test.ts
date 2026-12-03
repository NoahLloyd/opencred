/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, expect, it } from "bun:test";
import { GET as getSubjects } from "../src/app/api/subjects/route";
import { GET as getSubject } from "../src/app/api/subjects/[slug]/route";

const RANGE_KEYS = ["confidence", "inputs", "midpoint", "range"];
const INPUT_KEYS = ["model_families", "n_resolved", "spot_checks_passed", "verdicts_per_claim", "weighted_claims"];

function expectScoreRange(range: Record<string, unknown>): void {
  expect(Object.keys(range).sort()).toEqual(RANGE_KEYS);
  const [low, high] = range.range as [number, number];
  expect(low).toBeLessThanOrEqual(range.midpoint as number);
  expect(high).toBeGreaterThanOrEqual(range.midpoint as number);
  expect(["low", "medium", "high"]).toContain(range.confidence as string);
  const inputs = range.inputs as Record<string, unknown>;
  expect(Object.keys(inputs).sort()).toEqual(INPUT_KEYS);
  expect(Object.keys(inputs.verdicts_per_claim as object).sort()).toEqual(["max", "median", "min"]);
  expect(Object.keys(inputs.model_families as object).sort()).toEqual(["distinct", "per_claim"]);
}

describe("subjects API score ranges", () => {
  it("returns each subject's midpoint, range, confidence and inputs from /api/subjects", async () => {
    const body = (await (await getSubjects()).json()) as { subjects: Record<string, any>[] };
    expect(body.subjects.length).toBeGreaterThan(0);
    for (const subject of body.subjects) {
      const overall = subject.score_ranges.overall;
      expectScoreRange(overall);
      expect([subject.score, subject.interval_80, subject.confidence, subject.n_resolved]).toEqual([
        overall.midpoint,
        overall.range,
        subject.confidence,
        overall.inputs.n_resolved,
      ]);
      // The checked-ness level stays in score_ranges; the display field is the record-size tier.
      expect(overall.confidence).toBe("low");
      expect(["high", "medium", "low"]).toContain(subject.confidence);
      for (const [type, sub] of Object.entries(subject.sub_scores as Record<string, any>)) {
        expectScoreRange(subject.score_ranges[type]);
        expect(sub.score).toBe(subject.score_ranges[type].midpoint);
      }
    }
  });

  it("returns the same ranges from /api/subjects/[slug]", async () => {
    const list = (await (await getSubjects()).json()) as { subjects: Record<string, any>[] };
    const first = list.subjects[0]!;
    const response = await getSubject(new Request("http://localhost/api/subjects/" + first.slug), { params: Promise.resolve({ slug: first.slug }) });
    const subject = (await response.json()) as Record<string, any>;
    expect(subject.score_ranges).toEqual(first.score_ranges);
  });
});
