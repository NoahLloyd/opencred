import { describe, expect, it } from "bun:test";
import {
  DEFAULT_SAMPLE_CAP,
  DEFAULT_SAMPLE_MAX_PER_TYPE,
  sampleClaimsForScoring,
  SCORED_CLAIM_TYPES,
  type ClaimType,
  type SampleableClaim,
} from "../src/index.js";

function claimsOf(type: ClaimType, documents: number, perDocument: number, prefix: string = type): SampleableClaim[] {
  return Array.from({ length: documents * perDocument }, (_, i) => ({
    id: `c_${prefix}_${String(i).padStart(4, "0")}`,
    document_id: `d_${prefix}_${Math.floor(i / perDocument)}`,
    claim_type: type,
  }));
}

function ids(claims: readonly SampleableClaim[]): string[] {
  return claims.map((claim) => claim.id);
}

function permute<T>(items: readonly T[], step: number): T[] {
  return items.map((_, i) => items[(i * step) % items.length]!);
}

const mixed: SampleableClaim[] = [
  ...claimsOf("factual", 30, 2),
  ...claimsOf("promise", 12, 3),
  ...claimsOf("prediction", 25, 1),
  ...claimsOf("guidance", 4, 5),
  ...claimsOf("not_checkable", 6, 1),
];

describe("sampleClaimsForScoring", () => {
  it("gives the same sample for the same seed, whatever the input order", () => {
    const first = sampleClaimsForScoring(mixed, { seed: "2026-12-03" });
    const again = sampleClaimsForScoring(mixed, { seed: "2026-12-03" });
    const reversed = sampleClaimsForScoring([...mixed].reverse(), { seed: "2026-12-03" });
    const shuffled = sampleClaimsForScoring(permute(mixed, 37), { seed: "2026-12-03" });

    expect(first.sampled).toHaveLength(DEFAULT_SAMPLE_CAP);
    for (const other of [again, reversed, shuffled]) {
      expect(ids(other.sampled)).toEqual(ids(first.sampled));
      expect(ids(other.unsampled)).toEqual(ids(first.unsampled));
      expect(ids(other.excluded)).toEqual(ids(first.excluded));
      expect(other.counts).toEqual(first.counts);
    }
  });

  it("pins the draw for a fixed seed so rule changes are deliberate", () => {
    const claims = [...claimsOf("factual", 3, 2), ...claimsOf("prediction", 2, 1), ...claimsOf("not_checkable", 1, 1)];
    const sample = sampleClaimsForScoring(claims, { seed: "opencred", cap: 5 });
    expect(ids(sample.sampled)).toEqual(PINNED_DRAW);
  });

  it("gives different samples for different seeds when there is a choice", () => {
    const claims = claimsOf("factual", 20, 3);
    const draws = new Set(
      Array.from({ length: 10 }, (_, i) => ids(sampleClaimsForScoring(claims, { seed: `seed-${i}`, cap: 10 }).sampled).join()),
    );
    expect(draws.size).toBe(10);
    expect(ids(sampleClaimsForScoring(claims, { seed: "a", cap: 10 }).sampled).sort()).not.toEqual(
      ids(sampleClaimsForScoring(claims, { seed: "b", cap: 10 }).sampled).sort(),
    );
  });

  it("samples every scored claim regardless of seed when nothing has to be left out", () => {
    const claims = [...claimsOf("factual", 5, 2), ...claimsOf("promise", 3, 1)];
    for (const seed of ["a", "b", "c"]) {
      const sample = sampleClaimsForScoring(claims, { seed });
      expect(ids(sample.sampled).sort()).toEqual(ids(claims).sort());
      expect(sample.unsampled).toHaveLength(0);
    }
  });

  it("holds the total cap and the per-type cap, with defaults and overrides", () => {
    const plenty = SCORED_CLAIM_TYPES.flatMap((type) => claimsOf(type, 50, 2));
    const byDefault = sampleClaimsForScoring(plenty, { seed: "s" });
    expect(byDefault.sampled).toHaveLength(DEFAULT_SAMPLE_CAP);
    expect(byDefault.params).toEqual({ seed: "s", cap: 60, max_per_type: 40 });

    const lopsided = [...claimsOf("factual", 100, 1), ...claimsOf("prediction", 5, 1)];
    const capped = sampleClaimsForScoring(lopsided, { seed: "s" });
    expect(capped.counts.by_type.factual).toEqual({ total: 100, sampled: DEFAULT_SAMPLE_MAX_PER_TYPE, unsampled: 60 });
    expect(capped.counts.by_type.prediction).toEqual({ total: 5, sampled: 5, unsampled: 0 });
    expect(capped.sampled).toHaveLength(45);

    const overridden = sampleClaimsForScoring(plenty, { seed: "s", cap: 30, max_per_type: 5 });
    expect(overridden.sampled).toHaveLength(20);
    for (const type of SCORED_CLAIM_TYPES) expect(overridden.counts.by_type[type].sampled).toBe(5);
    expect(overridden.params).toEqual({ seed: "s", cap: 30, max_per_type: 5 });

    expect(sampleClaimsForScoring(plenty, { seed: "s", cap: 7 }).sampled).toHaveLength(7);
    expect(sampleClaimsForScoring(plenty, { seed: "s", cap: 0 }).sampled).toHaveLength(0);
  });

  it("does not let a 50-claim document crowd out ten 1-claim documents", () => {
    const big = claimsOf("factual", 1, 50, "big");
    const singles = claimsOf("factual", 10, 1, "single");
    for (const seed of ["a", "b", "c", "d"]) {
      for (const cap of [11, 20, DEFAULT_SAMPLE_CAP]) {
        const sample = sampleClaimsForScoring([...big, ...singles], { seed, cap });
        const sampledIds = new Set(ids(sample.sampled));
        for (const single of singles) expect(sampledIds.has(single.id)).toBe(true);
        expect(sample.sampled.filter((claim) => claim.document_id === "d_big_0")).toHaveLength(
          Math.min(cap, DEFAULT_SAMPLE_MAX_PER_TYPE) - 10,
        );
      }
    }
  });

  it("draws one claim per document in turn within a type", () => {
    const claims = claimsOf("promise", 4, 5);
    const sample = sampleClaimsForScoring(claims, { seed: "turns", cap: 12 });
    for (let round = 0; round < 3; round++) {
      const documents = sample.sampled.slice(round * 4, round * 4 + 4).map((claim) => claim.document_id);
      expect(new Set(documents).size).toBe(4);
    }
  });

  it("lets types take turns fairly", () => {
    const plenty = SCORED_CLAIM_TYPES.flatMap((type) => claimsOf(type, 20, 3));
    const sample = sampleClaimsForScoring(plenty, { seed: "fair" });
    for (const type of SCORED_CLAIM_TYPES) expect(sample.counts.by_type[type].sampled).toBe(15);
    for (let round = 0; round < 15; round++) {
      const types = sample.sampled.slice(round * 4, round * 4 + 4).map((claim) => claim.claim_type);
      expect(new Set(types).size).toBe(4);
    }

    const three = [...claimsOf("factual", 10, 1), ...claimsOf("promise", 10, 1), ...claimsOf("guidance", 10, 1)];
    const counts = Object.values(sampleClaimsForScoring(three, { seed: "fair", cap: 7 }).counts.by_type).map(
      (count) => count.sampled,
    );
    expect(counts.sort()).toEqual([0, 2, 2, 3]);

    const scarce = [...claimsOf("factual", 50, 1), ...claimsOf("prediction", 3, 1)];
    const topUp = sampleClaimsForScoring(scarce, { seed: "fair", cap: 20 });
    expect(topUp.counts.by_type.prediction.sampled).toBe(3);
    expect(topUp.counts.by_type.factual.sampled).toBe(17);
  });

  it("keeps one type's draw stable when claims of another type are added", () => {
    const factual = claimsOf("factual", 15, 2);
    const before = sampleClaimsForScoring(factual, { seed: "stable", cap: 10 });
    const after = sampleClaimsForScoring([...factual, ...claimsOf("guidance", 3, 1)], { seed: "stable", cap: 100 });
    expect(ids(after.sampled.filter((claim) => claim.claim_type === "factual")).slice(0, 10)).toEqual(ids(before.sampled));
  });

  it("excludes and counts not-checkable claims and shows every claim exactly once", () => {
    const sample = sampleClaimsForScoring(mixed, { seed: "partition" });
    expect(sample.excluded.every((claim) => claim.claim_type === "not_checkable")).toBe(true);
    expect(sample.counts).toMatchObject({ total: mixed.length, sampled: 60, excluded: 6, unsampled: mixed.length - 66 });
    expect(sample.counts.by_type.factual.total).toBe(60);
    const all = [...ids(sample.sampled), ...ids(sample.unsampled), ...ids(sample.excluded)];
    expect(new Set(all).size).toBe(mixed.length);
    expect(all.sort()).toEqual(ids(mixed).sort());
    expect(ids(sample.unsampled)).toEqual([...ids(sample.unsampled)].sort());
  });

  it("rejects duplicate claim ids and invalid caps", () => {
    const claims = claimsOf("factual", 2, 1);
    expect(() => sampleClaimsForScoring([...claims, claims[0]!], { seed: "x" })).toThrow("Duplicate claim id");
    expect(() => sampleClaimsForScoring(claims, { seed: "x", cap: -1 })).toThrow(RangeError);
    expect(() => sampleClaimsForScoring(claims, { seed: "x", max_per_type: 1.5 })).toThrow(RangeError);
  });
});

const PINNED_DRAW = ["c_factual_0003", "c_prediction_0001", "c_factual_0004", "c_prediction_0000", "c_factual_0000"];
