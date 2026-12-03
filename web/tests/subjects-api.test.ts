/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, expect, it } from "bun:test";
import { GET as getSubjects } from "../src/app/api/subjects/route";
import { GET as getSubject } from "../src/app/api/subjects/[slug]/route";
import { seedFilePath } from "../src/lib/contributions/seed";
import { sortDirectory, toDirectorySubject } from "../src/lib/directory";
import { getSlimSubjects } from "../src/lib/subjects";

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

describe("bundled record files", () => {
  it("locates a record file from a file URL and from a page bundle's served asset path", () => {
    expect(seedFilePath(new URL("file:///srv/app/data/etak/persons.json.gz"))).toBe("/srv/app/data/etak/persons.json.gz");
    const served = { href: "/_next/static/media/persons.json.abc123.gz" } as unknown as URL;
    expect(seedFilePath(served)).toBe(process.cwd() + "/.next/static/media/persons.json.abc123.gz");
    expect(() => seedFilePath({ href: "https://example.org/persons.json.gz" } as unknown as URL)).toThrow();
  });
});

describe("home page directory", () => {
  it("lists subjects by resolved claims, hiding sub-scores at low confidence", () => {
    const directory = sortDirectory(getSlimSubjects().map(toDirectorySubject));
    expect(directory.length).toBe(getSlimSubjects().length);
    for (let i = 1; i < directory.length; i++) expect(directory[i - 1]!.n_resolved).toBeGreaterThanOrEqual(directory[i]!.n_resolved);
    const lowSub = getSlimSubjects().find((s) => Object.values(s.sub_scores).some((sub) => sub?.confidence === "low"));
    if (lowSub) {
      const row = toDirectorySubject(lowSub);
      const hidden = [row.factualScore, row.predictionsScore, row.promisesScore].filter((value) => value === null);
      expect(hidden.length).toBeGreaterThan(0);
    }
  });
});
