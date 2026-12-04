import type { StepKind } from "./steps.js";

export interface DateWithPrecision {
  date: string;
  precision: "year" | "month" | "day";
}

export interface StatedProbability {
  kind: "exact" | "at_least" | "at_most";
  value: number;
}

/** A person opencred has too few sources for, and what the selection rule suggests adding. */
export interface WorkPerson {
  person_id: string;
  slug: string;
  name: string;
  documents: number;
  suggested_sources: { rank: number; year: number | null; forward_looking: boolean }[];
}

export interface WorkDocument {
  document_id: string;
  url: string;
  title: string;
  person_ids: string[];
  archive_status: string;
  full_extractors: number;
  extractions_needed: number;
  single_claim_submitted: boolean;
}

export interface JudgeableClaim {
  claim_id: string;
  criteria_id: string;
  verdicts: number;
  /** Different accounts behind those verdicts; the queue orders by this. Absent from older servers. */
  contributors?: number;
  model_families: string[];
  published: boolean;
}

export interface JudgingAssignment {
  id: string;
  contributor: string;
  claim_id: string;
  criteria_id: string;
  assigned_at: string;
  identity: { verified: boolean; method: string };
}

interface Section<T> {
  total: number;
  items: T[];
}

/** GET /api/work. */
export interface WorkResponse {
  generated_at: string;
  /** The method version the site accepts contributions under; any other is refused with 409. */
  method_version?: string;
  /** How the lists are ordered, in words. */
  ordering?: string;
  /** How criteria review works, in words. */
  criteria_review?: { how: string };
  /** The criteria reviewer slots in force, with the prompt each applies. */
  criteria_reviewer_slots?: { id: string; label: string; prompt: string; required: boolean }[];
  people_with_coverage_gaps: Section<WorkPerson>;
  documents_needing_extraction: Section<WorkDocument>;
  claims_needing_criteria: Section<{
    claim_id: string;
    person_id: string;
    proposition: string;
    /** Set when a reviewer turned the claim's criteria back: the new version must supersede these. */
    turned_back?: { criteria_id: string; reviews: Record<string, number> };
  }>;
  criteria_needing_review: Section<{
    claim_id: string;
    criteria_id: string;
    submitted_at: string;
    reviews: Record<string, number>;
    /** Required reviewer slots that have not reviewed these criteria yet. No slot is required today. */
    awaiting_reviewers?: string[];
    /** Reviewer slots, required or not, that have not reviewed these criteria yet: what a slot's own account works through. */
    open_reviewer_slots?: string[];
  }>;
  claims_needing_research: Section<{ claim_id: string; criteria_id: string; evidence_items: number; verdicts?: number }>;
  /** Claims that can take a verdict, least checked first (fewest accounts that have judged, then fewest model families). */
  claims_needing_verdicts?: Section<JudgeableClaim>;
  judging: {
    claims_awaiting_judges: number;
    assignment: JudgingAssignment | null;
    /** Claims the caller may judge without an assignment: those their accepted extraction produced, or whose evidence pool holds a verified item from their accepted research. */
    own_claims?: JudgeableClaim[];
    how: string;
  };
}

export interface PublicLinks {
  x_handle?: string | null;
  linkedin_slug?: string | null;
  bluesky_handle?: string | null;
  website?: string | null;
  wikipedia_url?: string | null;
  urls?: string[];
}

export interface ClaimPerson {
  id: string;
  slug: string;
  name: string;
  kind: "person" | "organisation";
  role: string | null;
  description: string | null;
  aliases: string[];
  public_links: PublicLinks;
}

export interface ClaimDocument {
  id: string;
  url: string;
  title: string;
  publisher: string | null;
  published_at: DateWithPrecision | null;
  archive_status: string;
}

/** A claim as the API publishes it: no quote-check bookkeeping and no verdicts. */
export interface ClaimView {
  id: string;
  person_id: string;
  document_id: string;
  quote: string;
  context: string;
  proposition: string;
  claim_type: string;
  said_on: DateWithPrecision | null;
  due_date: DateWithPrecision | null;
  stated_probability: StatedProbability | null;
  hedging: string | null;
  topic: string;
  intake_kind: string;
}

export interface CriteriaGradeStandards {
  true: string;
  mostly_true: string;
  mixed: string;
  mostly_false: string;
  false: string;
}

export interface CriteriaView {
  id: string;
  claim_id: string;
  grade_standards: CriteriaGradeStandards;
  judge_at: string;
  evidence_needed: string[];
  supersedes_criteria_id: string | null;
  submitted_at: string;
  summary: string | null;
}

export interface CriteriaHistoryEntry extends CriteriaView {
  accepted: boolean;
  reviews: { reviewer: string; decision: "accept" | "revise" | "reject"; notes: string; submitted_at: string }[];
}

/** GET /api/claims/[id]. */
export interface ClaimContext {
  generated_at: string;
  claim: ClaimView;
  person: ClaimPerson | null;
  document: ClaimDocument | null;
  criteria: (CriteriaView & { accepted: boolean }) | null;
  criteria_history: CriteriaHistoryEntry[];
  evidence_pool: { count: number; urls: string[] };
  published: boolean;
}

/** One pooled evidence item, as a judge receives it. */
export interface EvidenceItemView {
  id: string;
  claim_id: string;
  url: string;
  title?: string | null;
  publisher: string;
  published_at: DateWithPrecision | null;
  quote: string;
  note: string | null;
  independence: "independent" | "official_record" | "self_statement" | "none";
  note_hidden?: boolean;
}

/** GET /api/claims/[id]/evidence. */
export interface ClaimEvidence {
  claim: Pick<ClaimView, "id" | "person_id" | "document_id" | "quote" | "proposition" | "claim_type" | "said_on" | "due_date">;
  criteria: (CriteriaView & { accepted: boolean }) | null;
  publication: { status: string; grade?: string; insufficient_evidence_note?: string | null };
  evidence: EvidenceItemView[];
  counts: { pooled: number; dropped_unverified: number; notes_hidden: number };
}

export interface QuoteCheck {
  verified: boolean;
  checker_version: string;
  fuzzy_similarity: number | null;
}

export interface FigureCheck {
  passed: boolean;
  checker_version: string;
  unquoted_figures: string[];
  note_hidden: boolean;
}

export interface ContributionCheckResults {
  status: "passed" | "failed" | "skipped";
  checked_at?: string | null;
  schema_valid?: boolean;
  quote_checks?: QuoteCheck[];
  figure_checks?: FigureCheck[];
  criteria_before_evidence?: boolean | null;
  judge_independent_of_claim?: boolean | null;
  errors?: string[];
}

/** A stored contribution, as the API answers with it. */
export interface StoredContribution {
  contribution: {
    id: string;
    kind: StepKind;
    contributor: string;
    model: string;
    harness: { name: string; version: string };
    method_version: string;
    submitted_at: string;
    check_results: ContributionCheckResults;
    payload: Record<string, unknown>;
  };
  identity?: { verified: boolean; method: string };
  records?: { persons?: string[]; documents?: string[]; claims?: string[]; criteria?: string[]; evidence?: string[] };
  hidden?: string;
}

/** The contribution metadata every submission carries, before the API adds id, time and checks. */
export interface ContributionEnvelope {
  kind: StepKind;
  contributor: string;
  model: string;
  harness: { name: string; version: string };
  method_version: string;
  payload: Record<string, unknown>;
}

/** A source document as the documents API publishes it. */
export interface DocumentView {
  id: string;
  url: string;
  title: string;
  publisher: string | null;
  published_at: DateWithPrecision | null;
  source_kind: string | null;
  forward_looking: boolean | null;
  archive_status: string;
  person_ids: string[];
}

/** GET /api/documents/[id]: the document and the tracked people who speak in it. */
export interface DocumentContext {
  document: DocumentView;
  persons: ClaimPerson[];
  /** Where opencred's archived text of the document is served, or null while it is not archived. */
  text_url: string | null;
}

/** GET /api/documents?person_id=: a person's record and the documents on their source list. */
export interface PersonDocuments {
  person: ClaimPerson;
  total: number;
  documents: DocumentView[];
}

/** GET /api/documents/[id]/text: opencred's archived text, or the first part of a long one. */
export interface DocumentText {
  text: string;
  /** Length of the whole archived text in characters. */
  chars: number;
  truncated: boolean;
  sha256: string | null;
}

/** GET /api/method?files=1: the method the site accepts contributions under. */
export interface MethodResponse {
  method_version: string;
  hash?: string;
  /** Every file the method version is computed over, by repository-relative path. */
  files?: { path: string; content: string }[];
}

/** GET /api/auth/whoami: the account behind a key. */
export interface WhoAmI {
  contributor: string;
  role: "contributor" | "auditor";
  identity: { verified: boolean; method: string };
}
