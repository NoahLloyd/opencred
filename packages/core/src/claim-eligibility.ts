import { compareDocumentExtractions, type ExtractionComparison } from "./extraction-comparison.js";
import type { Claim, Document, IntakeKind } from "./generated/types.js";

/**
 * Full-document extractions with at least one verified claim that a document needs before its
 * extraction is complete. One: a single contributor can take a document, and a claim from it, end to
 * end. Further extractions are welcome and are compared with the first as information, but nothing
 * waits for them.
 */
export const FULL_EXTRACTIONS_REQUIRED = 1;

/**
 * Contributors who must each have extracted a document in full and found no checkable claims before
 * the document is complete without any claim. Two: one empty extraction cannot close a document, so
 * a single account cannot mark documents as holding nothing.
 */
export const EMPTY_FULL_EXTRACTIONS_REQUIRED = 2;

/** One accepted extraction contribution on a document, as the completeness rule reads it. */
export interface DocumentExtractionEntry {
  contributor: string;
  intake_kind: IntakeKind;
  /** The extraction's quotes that passed the quote check (see verifiedExtractionQuotes). */
  verified_quotes: readonly string[];
}

/** Two full extractions from different contributors, compared. Indexes point into the entries passed in. */
export interface DocumentExtractionPairComparison {
  a: { index: number; contributor: string };
  b: { index: number; contributor: string };
  comparison: ExtractionComparison;
}

export interface DocumentExtractionProgress {
  document_id: string;
  /** Distinct contributors who submitted a full-document extraction, sorted. */
  full_extractors: string[];
  /** Distinct contributors with a full-document extraction that holds no verified claim, sorted. */
  empty_full_extractors: string[];
  /** Full extractions still needed; 0 once complete. */
  extractions_needed: number;
  /**
   * True when the document record says so, when a full extraction produced at least one verified
   * claim, or when EMPTY_FULL_EXTRACTIONS_REQUIRED different contributors each extracted the document
   * in full and found no checkable claims.
   */
  complete: boolean;
  /**
   * True when at least two contributors extracted the document in full and no pair of their extractions
   * broadly matches (compareDocumentExtractions). Information for readers and spot checks; it does not
   * reopen the document.
   */
  extractions_disagree: boolean;
  /** Every pair of full extractions from different contributors, compared, in entry order. */
  comparisons: DocumentExtractionPairComparison[];
  /** True when at least one single claim was submitted from this document, which puts it on the open work list. */
  single_claim_submitted: boolean;
}

function compareStrings(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Extraction progress of one document. A document is complete when its record already has
 * extraction_complete true, when FULL_EXTRACTIONS_REQUIRED (one) full extraction produced at least
 * one verified claim, or when EMPTY_FULL_EXTRACTIONS_REQUIRED (two) different contributors each
 * extracted it in full and found no checkable claims. One empty full extraction on its own never
 * completes a document: the next full extraction settles it, by producing a verified claim or by
 * being a second contributor's empty one. Every pair of full extractions from different contributors
 * is still compared by verified quote and reported. Single-claim submissions never count towards
 * completion.
 */
export function documentExtractionProgress(
  document: Pick<Document, "id" | "extraction_complete">,
  extractions: readonly DocumentExtractionEntry[],
): DocumentExtractionProgress {
  const full = extractions.map((entry, index) => ({ entry, index })).filter(({ entry }) => entry.intake_kind === "document_extraction");
  const fullExtractors = [...new Set(full.map(({ entry }) => entry.contributor))].sort(compareStrings);
  const productive = full.filter(({ entry }) => entry.verified_quotes.length > 0).length;
  const emptyExtractors = [...new Set(full.filter(({ entry }) => entry.verified_quotes.length === 0).map(({ entry }) => entry.contributor))].sort(compareStrings);
  const comparisons: DocumentExtractionPairComparison[] = [];
  for (let i = 0; i < full.length; i++) {
    for (let j = i + 1; j < full.length; j++) {
      const a = full[i]!;
      const b = full[j]!;
      if (a.entry.contributor === b.entry.contributor) continue;
      comparisons.push({
        a: { index: a.index, contributor: a.entry.contributor },
        b: { index: b.index, contributor: b.entry.contributor },
        comparison: compareDocumentExtractions(a.entry.verified_quotes, b.entry.verified_quotes),
      });
    }
  }
  const matched = comparisons.some((pair) => pair.comparison.broadly_match);
  const complete =
    document.extraction_complete === true || productive >= FULL_EXTRACTIONS_REQUIRED || emptyExtractors.length >= EMPTY_FULL_EXTRACTIONS_REQUIRED;
  return {
    document_id: document.id,
    full_extractors: fullExtractors,
    empty_full_extractors: emptyExtractors,
    // Short of completion there is no extraction with a verified claim and at most one contributor's
    // empty one, so one more settles it: one with a verified claim, or another contributor's empty one.
    extractions_needed: complete ? 0 : 1,
    complete,
    extractions_disagree: fullExtractors.length >= 2 && !matched,
    comparisons,
    single_claim_submitted: extractions.some((entry) => entry.intake_kind === "single_submission"),
  };
}

/**
 * Single-claim rule: a claim that came in as a single submission counts towards scores only once its
 * document's full extraction is complete. Claims from document extraction always count. Fails closed:
 * a single submission whose document is unknown does not count.
 */
export function isClaimScoreEligible(
  claim: Pick<Claim, "document_id"> & Partial<Pick<Claim, "intake_kind">>,
  documentsById: ReadonlyMap<string, Pick<Document, "id" | "extraction_complete">>,
): boolean {
  if (claim.intake_kind !== "single_submission") return true;
  return documentsById.get(claim.document_id)?.extraction_complete === true;
}
