import type { Claim, Document, IntakeKind } from "./generated/types.js";

/** Distinct contributors who must each submit a full-document extraction before a document's extraction is complete. */
export const FULL_EXTRACTIONS_REQUIRED = 2;

/** One accepted extraction contribution on a document, as the completeness rule reads it. */
export interface DocumentExtractionEntry {
  contributor: string;
  intake_kind: IntakeKind;
}

export interface DocumentExtractionProgress {
  document_id: string;
  /** Distinct contributors who submitted a full-document extraction, sorted. */
  full_extractors: string[];
  /** Full extractions still needed from new contributors; 0 once complete. */
  extractions_needed: number;
  /** True when the document record says so or enough distinct contributors extracted it in full. */
  complete: boolean;
  /** True when at least one single claim was submitted from this document, which puts it on the open work list. */
  single_claim_submitted: boolean;
}

function compareStrings(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Extraction progress of one document. A document is complete when its record already has
 * extraction_complete true, or when FULL_EXTRACTIONS_REQUIRED distinct contributors have each submitted
 * a full-document extraction; single-claim submissions never count towards completion.
 */
export function documentExtractionProgress(
  document: Pick<Document, "id" | "extraction_complete">,
  extractions: readonly DocumentExtractionEntry[],
): DocumentExtractionProgress {
  const fullExtractors = [
    ...new Set(extractions.filter((entry) => entry.intake_kind === "document_extraction").map((entry) => entry.contributor)),
  ].sort(compareStrings);
  const complete = document.extraction_complete === true || fullExtractors.length >= FULL_EXTRACTIONS_REQUIRED;
  return {
    document_id: document.id,
    full_extractors: fullExtractors,
    extractions_needed: complete ? 0 : FULL_EXTRACTIONS_REQUIRED - fullExtractors.length,
    complete,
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
