import type { Claim, ClaimType, DateWithPrecision, Document, IntakeKind } from "./generated/types.js";
import { CLAIM_TYPES, SCORED_CLAIM_TYPES } from "./validate.js";

export const FORWARD_LOOKING_TARGET = { numerator: 1, denominator: 3 } as const;

export interface YearCount {
  year: number;
  documents: number;
}

export interface YearCoverage {
  years: number[];
  first_year: number | null;
  last_year: number | null;
  missing_years: number[];
  documents_per_year: YearCount[];
  undated_documents: number;
}

export interface ForwardLookingCoverage {
  documents: number;
  forward_looking: number;
  share: number | null;
  target_share: number;
  meets_target: boolean;
  forward_looking_needed: number;
}

export interface ClaimTypeCoverage {
  by_type: Record<ClaimType, number>;
  scored: number;
  not_checkable: number;
  total: number;
}

export interface CoverageReport {
  years: YearCoverage;
  forward_looking: ForwardLookingCoverage;
  claims: ClaimTypeCoverage;
  intake: Record<IntakeKind, number>;
}

export interface SourceSuggestionRange {
  reference_year: number;
  start_year?: number;
}

export interface SourceSuggestion {
  rank: number;
  year: number | null;
  forward_looking: boolean;
}

function documentYear(published_at: DateWithPrecision | null): number | null {
  if (published_at === null) return null;
  return Number(published_at.date.slice(0, 4));
}

function forwardLookingCounts(documents: readonly Document[]): { total: number; forward: number } {
  return {
    total: documents.length,
    forward: documents.filter((document) => document.forward_looking === true).length,
  };
}

function meetsForwardLookingTarget(forward: number, total: number): boolean {
  return forward * FORWARD_LOOKING_TARGET.denominator >= total * FORWARD_LOOKING_TARGET.numerator;
}

export function coverageReport(documents: readonly Document[], claims: readonly Claim[]): CoverageReport {
  const perYear = new Map<number, number>();
  let undated = 0;
  for (const document of documents) {
    const year = documentYear(document.published_at);
    if (year === null) {
      undated += 1;
      continue;
    }
    perYear.set(year, (perYear.get(year) ?? 0) + 1);
  }
  const years = [...perYear.keys()].sort((a, b) => a - b);
  const firstYear = years[0] ?? null;
  const lastYear = years[years.length - 1] ?? null;
  const missingYears: number[] = [];
  if (firstYear !== null && lastYear !== null) {
    for (let year = firstYear; year <= lastYear; year += 1) {
      if (!perYear.has(year)) missingYears.push(year);
    }
  }

  const { total, forward } = forwardLookingCounts(documents);
  const { numerator, denominator } = FORWARD_LOOKING_TARGET;
  const deficit = total * numerator - forward * denominator;

  const byType = Object.fromEntries(CLAIM_TYPES.map((type) => [type, 0])) as Record<ClaimType, number>;
  const intake: Record<IntakeKind, number> = { single_submission: 0, document_extraction: 0 };
  for (const claim of claims) {
    byType[claim.claim_type] += 1;
    intake[claim.intake_kind] += 1;
  }

  return {
    years: {
      years,
      first_year: firstYear,
      last_year: lastYear,
      missing_years: missingYears,
      documents_per_year: years.map((year) => ({ year, documents: perYear.get(year) ?? 0 })),
      undated_documents: undated,
    },
    forward_looking: {
      documents: total,
      forward_looking: forward,
      share: total === 0 ? null : forward / total,
      target_share: numerator / denominator,
      meets_target: meetsForwardLookingTarget(forward, total),
      forward_looking_needed: deficit > 0 ? Math.ceil(deficit / (denominator - numerator)) : 0,
    },
    claims: {
      by_type: byType,
      scored: SCORED_CLAIM_TYPES.reduce((sum, type) => sum + byType[type], 0),
      not_checkable: byType.not_checkable,
      total: claims.length,
    },
    intake,
  };
}

export function spreadOrderGaps(covered: Iterable<number>, startYear: number, endYear: number): number[] {
  if (!Number.isInteger(startYear) || !Number.isInteger(endYear)) {
    throw new RangeError(`Year range must be integers, got ${startYear}..${endYear}`);
  }
  if (startYear > endYear) {
    throw new RangeError(`start year ${startYear} is after end year ${endYear}`);
  }
  const selected = new Set<number>();
  for (const year of covered) {
    if (year >= startYear && year <= endYear) selected.add(year);
  }
  const order: number[] = [];
  const pick = (year: number) => {
    if (selected.has(year)) return;
    selected.add(year);
    order.push(year);
  };
  pick(endYear);
  pick(startYear);
  for (;;) {
    const anchors = [...selected].sort((a, b) => a - b);
    let best: { low: number; high: number } | null = null;
    for (let index = 1; index < anchors.length; index += 1) {
      const low = anchors[index - 1]!;
      const high = anchors[index]!;
      if (high - low < 2) continue;
      if (best === null || high - low >= best.high - best.low) best = { low, high };
    }
    if (best === null) return order;
    pick(Math.ceil((best.low + best.high) / 2));
  }
}

export function suggestSources(documents: readonly Document[], range: SourceSuggestionRange): SourceSuggestion[] {
  const datedYears = documents
    .map((document) => documentYear(document.published_at))
    .filter((year): year is number => year !== null);
  const startYear = range.start_year ?? Math.min(range.reference_year, ...datedYears);
  const years = spreadOrderGaps(datedYears, startYear, range.reference_year);

  let { total, forward } = forwardLookingCounts(documents);
  const suggestions: SourceSuggestion[] = [];
  const add = (year: number | null) => {
    const forwardLooking = total > 0 && !meetsForwardLookingTarget(forward, total);
    suggestions.push({ rank: suggestions.length + 1, year, forward_looking: forwardLooking });
    total += 1;
    if (forwardLooking) forward += 1;
  };
  for (const year of years) add(year);
  while (!meetsForwardLookingTarget(forward, total)) add(null);
  return suggestions;
}
