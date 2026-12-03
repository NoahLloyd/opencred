import type { Claim, ScoredClaimType } from "./generated/types.js";
import { isScoredClaimType, SCORED_CLAIM_TYPES } from "./validate.js";

export const DEFAULT_SAMPLE_CAP = 60;
export const DEFAULT_SAMPLE_MAX_PER_TYPE = 40;

export type SampleableClaim = Pick<Claim, "id" | "document_id" | "claim_type">;

export interface ScoringSampleOptions {
  /** Public seed; the same seed and the same set of claims always give the same sample. */
  seed: string;
  /** Maximum number of claims in the sample. Defaults to 60. */
  cap?: number;
  /** Maximum number of claims of one scored type in the sample. Defaults to 40. */
  max_per_type?: number;
}

export interface ScoringSampleParams {
  seed: string;
  cap: number;
  max_per_type: number;
}

export interface ScoringSampleTypeCounts {
  total: number;
  sampled: number;
  unsampled: number;
}

export interface ScoringSampleCounts {
  total: number;
  sampled: number;
  unsampled: number;
  /** Claims of an unscored type (`not_checkable`); never sampled. */
  excluded: number;
  by_type: Record<ScoredClaimType, ScoringSampleTypeCounts>;
}

export interface ScoringSample<T extends SampleableClaim> {
  /** Claims that count toward scores, in draw order. */
  sampled: T[];
  /** Scored-type claims left out by the cap, ordered by claim id; still counted and shown. */
  unsampled: T[];
  /** Unscored claims (`not_checkable`), ordered by claim id. */
  excluded: T[];
  counts: ScoringSampleCounts;
  params: ScoringSampleParams;
}

/**
 * Picks which of a person's claims count toward scores.
 *
 * Claims are first sorted by id, so input order never matters. Each scored type gets its own
 * draw order: its documents are shuffled, the claims inside each document are shuffled, and the
 * type then takes one claim from each document in turn. Types take turns (in a seeded order),
 * one claim each per round, until the sample reaches `cap` or a type reaches `max_per_type`.
 * All randomness comes from a zero-dependency PRNG derived from `seed`, so anyone can rerun it.
 */
export function sampleClaimsForScoring<T extends SampleableClaim>(
  claims: readonly T[],
  options: ScoringSampleOptions,
): ScoringSample<T> {
  const params: ScoringSampleParams = {
    seed: options.seed,
    cap: options.cap ?? DEFAULT_SAMPLE_CAP,
    max_per_type: options.max_per_type ?? DEFAULT_SAMPLE_MAX_PER_TYPE,
  };
  for (const [name, value] of [
    ["cap", params.cap],
    ["max_per_type", params.max_per_type],
  ] as const) {
    if (!Number.isInteger(value) || value < 0) {
      throw new RangeError(`${name} must be a non-negative integer, got ${value}`);
    }
  }

  const sorted = [...claims].sort((a, b) => compareIds(a.id, b.id));
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i]!.id === sorted[i - 1]!.id) {
      throw new Error(`Duplicate claim id: ${sorted[i]!.id}`);
    }
  }

  const queues = new Map(
    SCORED_CLAIM_TYPES.map((type) => [
      type,
      drawOrder(
        sorted.filter((claim) => claim.claim_type === type),
        seededRandom(params.seed, type),
      ),
    ]),
  );
  const typeOrder = shuffle(SCORED_CLAIM_TYPES, seededRandom(params.seed, "types"));

  const sampled: T[] = [];
  for (let round = 0; round < params.max_per_type && sampled.length < params.cap; round++) {
    let drew = false;
    for (const type of typeOrder) {
      const claim = queues.get(type)![round];
      if (!claim || sampled.length >= params.cap) continue;
      sampled.push(claim);
      drew = true;
    }
    if (!drew) break;
  }

  const sampledIds = new Set(sampled.map((claim) => claim.id));
  const scored = sorted.filter((claim) => isScoredClaimType(claim.claim_type));
  const unsampled = scored.filter((claim) => !sampledIds.has(claim.id));
  const excluded = sorted.filter((claim) => !isScoredClaimType(claim.claim_type));

  const byType = Object.fromEntries(
    SCORED_CLAIM_TYPES.map((type) => {
      const total = queues.get(type)!.length;
      const sampledOfType = sampled.filter((claim) => claim.claim_type === type).length;
      return [type, { total, sampled: sampledOfType, unsampled: total - sampledOfType }];
    }),
  ) as Record<ScoredClaimType, ScoringSampleTypeCounts>;

  return {
    sampled,
    unsampled,
    excluded,
    counts: {
      total: sorted.length,
      sampled: sampled.length,
      unsampled: unsampled.length,
      excluded: excluded.length,
      by_type: byType,
    },
    params,
  };
}

function drawOrder<T extends SampleableClaim>(claims: T[], next: () => number): T[] {
  const byDocument = new Map<string, T[]>();
  for (const claim of claims) {
    const group = byDocument.get(claim.document_id);
    if (group) group.push(claim);
    else byDocument.set(claim.document_id, [claim]);
  }
  const documents = shuffle([...byDocument.keys()].sort(compareIds), next).map((id) =>
    shuffle(byDocument.get(id)!, next),
  );

  const order: T[] = [];
  for (let round = 0; order.length < claims.length; round++) {
    for (const group of documents) {
      const claim = group[round];
      if (claim) order.push(claim);
    }
  }
  return order;
}

function compareIds(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function shuffle<T>(items: readonly T[], next: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = randomBelow(i + 1, next);
    const item = out[i]!;
    out[i] = out[j]!;
    out[j] = item;
  }
  return out;
}

function randomBelow(n: number, next: () => number): number {
  const limit = 0x100000000 - (0x100000000 % n);
  let value = next();
  while (value >= limit) value = next();
  return value % n;
}

/** mulberry32 seeded with the 32-bit FNV-1a hash of the UTF-8 bytes of `seed + "\0" + stream`. */
function seededRandom(seed: string, stream: string): () => number {
  let hash = 0x811c9dc5;
  for (const char of `${seed}\u0000${stream}`) {
    const cp = char.codePointAt(0)!;
    const bytes =
      cp < 0x80
        ? [cp]
        : cp < 0x800
          ? [0xc0 | (cp >> 6), 0x80 | (cp & 0x3f)]
          : cp < 0x10000
            ? [0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f)]
            : [0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f)];
    for (const byte of bytes) {
      hash ^= byte;
      hash = Math.imul(hash, 0x01000193);
    }
  }

  let state = hash >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (t ^ (t >>> 14)) >>> 0;
  };
}
