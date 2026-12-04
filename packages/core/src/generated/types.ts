// AUTO-GENERATED FILE — DO NOT EDIT DIRECTLY.
// Generated from packages/core/schemas/*.schema.json via `bun run generate:types`.

/** Stable record identifier. Recommended prefixes: s_ (person/organisation), d_ (document), c_ (claim), cr_ (criteria), e_ (evidence item), v_ (verdict), ct_ (contribution), vc_ (verdict change). */
export type RecordId = string;

/** URL-safe lowercase hyphenated slug matching opencred site routes (e.g. 'jeff-bezos'). */
export type Slug = string;

/** Lowercase 64-character hexadecimal SHA-256 digest. */
export type Sha256Hex = string;

/** Method version: 'mv_' plus the first 16 lowercase hex characters of the SHA-256 over the method-defining files (computeMethodVersion). */
export type MethodVersion = string;

/** Public HTTP or HTTPS URL. */
export type HttpUrl = string;

/** ISO-8601 calendar date in YYYY-MM-DD format. */
export type IsoDate = string;

/** RFC 3339 / ISO-8601 timestamp with timezone offset (e.g. '2026-12-03T02:22:14Z'). */
export type IsoDateTime = string;

/** Known calendar precision of a date value. */
export type DatePrecision = "year" | "month" | "day" | "exact";

/** A date or timestamp paired with its known precision; the date string format must match the precision. */
export type DateWithPrecision = {
  /** Four-digit calendar year (YYYY). */
  date: string;
  precision: "year";
} | {
  /** Calendar year and month (YYYY-MM). */
  date: string;
  precision: "month";
} | {
  /** Calendar date (YYYY-MM-DD). */
  date: string;
  precision: "day";
} | {
  /** Exact RFC 3339 timestamp with timezone offset. */
  date: string;
  precision: "exact";
};

/** Whether the tracked subject is an individual person or an organisation. */
export type SubjectKind = "person" | "organisation";

/** Display category used on the opencred site. */
export type SubjectGroup = "ai" | "tech" | "commentators" | "finance" | "orgs";

/** Score confidence tier derived from resolved claim count and 80% posterior interval width. */
export type ConfidenceLevel = "high" | "medium" | "low";

/** 80% Beta posterior credible interval [low, high] on the 0–100 score scale. */
export type Interval80 = [number, number];

/** Claim types that receive separate track-record sub-scores. */
export type ScoredClaimType = "factual" | "promise" | "prediction" | "guidance";

/** All claim classifications; only factual, promise, prediction, and guidance are scored. */
export type ClaimType = "factual" | "promise" | "prediction" | "guidance" | "not_checkable";

/** The five numeric-scored verdict grades (1, 0.75, 0.5, 0.25, 0). */
export type GradedVerdict = "true" | "mostly_true" | "mixed" | "mostly_false" | "false";

/** All possible verdict outcomes; unresolvable and not_yet_due are counted but not scored. */
export type VerdictGrade = "true" | "mostly_true" | "mixed" | "mostly_false" | "false" | "unresolvable" | "not_yet_due";

/** Per-claim-type track record sub-score compatible with the opencred site and extension. */
export interface SubScore {
  /** Bayesian-shrunk score in [0, 100]. */
  score: number;
  interval_80: Interval80;
  /** Number of scored verdicts included in this sub-score. */
  n_resolved: number;
  confidence: ConfidenceLevel;
  /** Optional mean Brier score for predictions carrying a stated exact probability. */
  brier_score?: number | null;
}

/** Map of sub-scores keyed by scored claim type. */
export interface SubScores {
  factual?: SubScore;
  prediction?: SubScore;
  promise?: SubScore;
  guidance?: SubScore;
}

/** Result of opencred's deterministic word-for-word quote check against archived source text. */
export interface QuoteCheckResult {
  /** True only on an exact normalised substring match; fuzzy similarity never verifies a quote. */
  verified: boolean;
  /** Version identifier of the quote checker that produced this result. */
  checker_version: string;
  /** Diagnostic fuzzy similarity score in [0, 1] (null if not computed); never used for verification. */
  fuzzy_similarity: number | null;
  /** Optional start character offset in the normalised source text. */
  match_start?: number | null;
  /** Optional end character offset in the normalised source text. */
  match_end?: number | null;
  checked_at?: IsoDateTime;
}

/** Result of checking whether an evidence note states any numeric figures absent from its verbatim quote. */
export interface FigureCheckResult {
  /** True when every figure stated in the note is present in the verbatim quote. */
  passed: boolean;
  /** Version identifier of the figure checker that produced this result. */
  checker_version: string;
  /** Figures detected in the evidence note that do not appear in the verbatim quote. */
  unquoted_figures: string[];
  /** True when the note is hidden from judges because it states figures missing from its quote. */
  note_hidden: boolean;
  checked_at?: IsoDateTime;
}

/** How the speaker qualified a stated probability. */
export type StatedProbabilityKind = "exact" | "at_least" | "at_most";

/** Explicit probability stated by the speaker in a claim. */
export interface StatedProbability {
  /** Probability normalised to [0, 1] (e.g. 0.75 for 75%). */
  value: number;
  kind: StatedProbabilityKind;
  /** Optional verbatim probability phrase from the quote (e.g. 'at least 80%'). */
  raw_text?: string | null;
}

/** Whether a claim arrived via an individual submission or full-document extraction. */
export type IntakeKind = "single_submission" | "document_extraction";

/** Upstream provenance system for a record. */
export type OriginSource = "opencred" | "etak" | "known_outcome_set";

/** Provenance metadata for records imported from external sources such as Etak Labs or known-outcome sets. */
export interface OriginMarker {
  source: OriginSource;
  /** Identifier in the upstream system (e.g. Etak report_id or claim id). */
  source_id?: string | null;
  /** Reference URL in the upstream system (e.g. etak_url). */
  source_url?: HttpUrl | null;
  /** Timestamp when the record was imported into opencred. */
  imported_at?: IsoDateTime | null;
}

/** Category of public source document for coverage reporting. */
export type DocumentSourceKind = "interview" | "podcast" | "post" | "article" | "paper" | "speech" | "filing" | "blog" | "pledge" | "report" | "other";

/** Whether opencred has fetched and hashed its own copy of a document's text. 'pending' documents (such as imported records awaiting the archiver) have no text hash or archive link yet. */
export type DocumentArchiveStatus = "pending" | "archived";

/** Outcome of opencred's Wayback Machine snapshot request for an archived document: 'saved' (archive_url holds the snapshot link), 'skipped' (the host is on opencred's snapshot skip list, so no request was made), or 'failed' (every attempt failed). The public archive link is optional: no value counts for or against a claim, a contributor or a score. */
export type DocumentSnapshotStatus = "saved" | "skipped" | "failed";

/** Relationship between the evidence source and the tracked person or organisation. */
export type EvidenceIndependence = "independent" | "official_record" | "affiliated" | "self_statement";

/** Strongest evidentiary basis supporting a verdict. */
export type EvidenceBasis = "independent" | "official_record" | "self_statement" | "none";

/** Outcome of a peer review on resolution criteria. */
export type CriteriaReviewDecision = "accept" | "revise" | "reject";

/** Agent harness name and version that produced a contribution. */
export interface HarnessInfo {
  /** Harness identifier (e.g. 'claude-code', 'codex', 'direct-api', 'opencred-cli'). */
  name: string;
  /** Exact harness version string. */
  version: string;
}

/** Pipeline step performed by a contribution. */
export type ContributionKind = "source" | "extraction" | "criteria" | "criteria_review" | "research" | "verdict";

/** Audited reason why a published verdict changed. */
export type VerdictChangeReason = "new_evidence" | "method_change" | "record_fix";

/** Aggregate outcome of mechanical verification checks on a contribution. */
export type CheckStatus = "passed" | "failed" | "skipped";

/** Verbatim quote copied from an evidence page, containing between 1 and 60 words. */
export type EvidenceQuote = string;

/** Role of the account behind a contribution, set by opencred from the account and never by the contributor's agent. 'auditor' marks an external auditor (such as Etak Labs) whose contributions are spot-check re-runs. */
export type ContributorRole = "contributor" | "auditor";

/** Public profile handles and reference URLs for a tracked person or organisation. */
export interface PublicLinks {
  /** X (Twitter) handle without leading '@'. */
  x_handle?: string | null;
  /** LinkedIn profile or company path slug (e.g. 'company/givewell'). */
  linkedin_slug?: string | null;
  /** Bluesky handle without leading '@' (e.g. 'garymarcus.bsky.social' or a custom domain). */
  bluesky_handle?: string | null;
  /** Primary official website URL. */
  website?: HttpUrl | null;
  /** Wikipedia page URL, if one exists. */
  wikipedia_url?: HttpUrl | null;
  /** Additional public profile or archive URLs. */
  urls?: HttpUrl[];
}

/** A tracked public figure or organisation and their public links and profile metadata. */
export interface Person {
  id: RecordId;
  slug: Slug;
  /** Canonical display name of the person or organisation. */
  name: string;
  kind: SubjectKind;
  public_links: PublicLinks;
  /** Short current or primary role label (aligned with site Subject.role). */
  role?: string | null;
  /** Optional site category grouping (aligned with site Subject.group). */
  group?: SubjectGroup | null;
  /** Short neutral biography or organisational summary. */
  description?: string | null;
  /** Optional avatar image path or URL. */
  avatar?: string | null;
  /** Alternate names or spellings used to match public statements. */
  aliases?: string[];
  /** Contributor identifier who added this person or organisation. */
  added_by?: string | null;
  created_at?: IsoDateTime;
  origin?: OriginMarker;
}

/** A public source document from which claims are extracted, archived by opencred or awaiting archiving. */
export interface Document {
  id: RecordId;
  /** Canonical public URL of the source document. */
  url: HttpUrl;
  /** Document title. */
  title: string;
  /** Publication date with known precision, or null when undetermined. */
  published_at: DateWithPrecision | null;
  /** SHA-256 hash of the archived document text held by opencred; null only while archive_status is 'pending'. */
  text_sha256: Sha256Hex | null;
  /** Optional public archive link such as a Wayback Machine snapshot URL, or null when there is none (yet, or at all); always null while archive_status is 'pending'. opencred's own archived text, not this link, is what quotes are checked against. */
  archive_url: HttpUrl | null;
  /** Set to 'pending' for a document opencred has not archived yet; omitted or 'archived' once opencred holds the text and its hash. */
  archive_status?: DocumentArchiveStatus;
  /** Outcome of the Wayback snapshot request for this document; omitted until there is one (no request yet, or one still in flight) and always omitted while archive_status is 'pending'. */
  snapshot_status?: DocumentSnapshotStatus;
  /** Contributor identifier who submitted this source document. */
  added_by: string;
  /** Tracked people or organisations who speak in this document. */
  person_ids?: RecordId[];
  /** Publication, outlet, or platform name. */
  publisher?: string | null;
  source_kind?: DocumentSourceKind;
  /** True when the document primarily covers plans, forecasts, or outlook (used for coverage guidance). */
  forward_looking?: boolean;
  /** Timestamp when opencred fetched and hashed the document text. */
  archived_at?: IsoDateTime | null;
  /** True once full-document extraction has been completed and reconciled. */
  extraction_complete?: boolean;
  origin?: OriginMarker;
}

/** A single public statement extracted from a source document with code-extracted context and quote verification. */
export interface Claim {
  id: RecordId;
  /** Identifier of the Person record who made the statement. */
  person_id: RecordId;
  /** Identifier of the archived Document record containing the quote. */
  document_id: RecordId;
  /** Verbatim quote as spoken or written in the source document. */
  quote: string;
  /** Surrounding text cut deterministically by code from the archived page; never written by a model. */
  context: string;
  quote_check: QuoteCheckResult;
  /** Date the statement was made with known precision, or null when unknown. */
  said_on: DateWithPrecision | null;
  claim_type: ClaimType;
  /** Self-contained, neutral restatement of the claim preserving all qualifiers; may be empty only when claim_type is not_checkable. */
  proposition: string;
  /** Deadline or target date with precision for predictions, promises, and guidance; null if not applicable. */
  due_date: DateWithPrecision | null;
  /** Explicit probability stated by the speaker, or null if none was stated. */
  stated_probability: StatedProbability | null;
  /** Hedging qualifiers present in the quote (e.g. 'likely', 'probably'), or null if unhedged. */
  hedging: string | null;
  /** Concise subject-matter topic label for the claim. */
  topic: string;
  intake_kind: IntakeKind;
  /** Optional brief explanation when claim_type is not_checkable. */
  not_checkable_reason?: string | null;
  extracted_at?: IsoDateTime;
  origin?: OriginMarker;
}

/** Concrete resolution standard for each graded verdict, with optional guidance for non-graded outcomes. */
export interface CriteriaGradeStandards {
  /** Conditions under which the claim resolves true. */
  true: string;
  /** Conditions under which the claim resolves mostly_true. */
  mostly_true: string;
  /** Conditions under which the claim resolves mixed. */
  mixed: string;
  /** Conditions under which the claim resolves mostly_false. */
  mostly_false: string;
  /** Conditions under which the claim resolves false. */
  false: string;
  /** Optional guidance on what constitutes insufficient evidence to resolve the claim. */
  unresolvable?: string;
  /** Optional guidance on when the claim is still before its resolution date. */
  not_yet_due?: string;
}

/** A review of a criteria record, by another contributor or by a reviewer slot. */
export interface CriteriaReview {
  id: RecordId;
  /** Contributor identifier who reviewed the criteria. */
  reviewer: string;
  decision: CriteriaReviewDecision;
  /** Neutral review notes explaining the decision or requested adjustments. */
  notes: string;
  submitted_at: IsoDateTime;
  /** Optional link to the criteria_review Contribution record. */
  contribution_id?: RecordId;
  /** The reviewer slot this review fills (see CRITERIA_REVIEWER_SLOTS in @opencred/core); absent on reviews from other contributors. */
  reviewer_slot?: string;
}

/** Immutable, peer-reviewed resolution criteria fixed before research evidence is accepted for a claim. */
export interface Criteria {
  id: RecordId;
  /** Identifier of the Claim record these criteria govern. */
  claim_id: RecordId;
  grade_standards: CriteriaGradeStandards;
  /** Calendar date (YYYY-MM-DD) on or after which the claim may be judged. */
  judge_at: IsoDate;
  /** Specific evidence types or independent sources needed to evaluate the claim. */
  evidence_needed: string[];
  /** Immutable submission timestamp; mechanically verified to precede all evidence for the claim. */
  submitted_at: IsoDateTime;
  /** Peer reviews recorded against this criteria version. */
  reviews: CriteriaReview[];
  /** Identifier of an earlier Criteria record replaced by this new immutable version, if any. */
  supersedes_criteria_id?: RecordId | null;
  /** Optional concise prose summary of the criteria. */
  summary?: string | null;
  /** Method version active when these criteria were written. */
  method_version?: MethodVersion;
  origin?: OriginMarker;
}

/** A verified piece of evidence gathered during research, with a verbatim quote of at most 60 words. */
export interface EvidenceItem {
  id: RecordId;
  /** Optional identifier of the Claim record this evidence item belongs to. */
  claim_id?: RecordId;
  /** Public URL of the evidence source page. */
  url: HttpUrl;
  /** Optional title of the evidence page (aligned with site EvidenceItem.title). */
  title?: string | null;
  /** Name of the publisher, outlet, agency, or organisation hosting the page. */
  publisher: string;
  /** Publication date of the evidence page with precision, or null when undetermined. */
  published_at: DateWithPrecision | null;
  quote: EvidenceQuote;
  /** Neutral explanation of what the quote shows; must not introduce figures absent from the quote. */
  note?: string;
  independence: EvidenceIndependence;
  quote_check: QuoteCheckResult;
  figure_check?: FigureCheckResult;
  /** Optional public archive link such as a Wayback Machine snapshot URL. */
  archive_url?: HttpUrl | null;
  /** Optional SHA-256 hash of opencred's archived copy of the evidence page. */
  text_sha256?: Sha256Hex | null;
  submitted_at?: IsoDateTime;
  origin?: OriginMarker;
}

/** A blind judge's or published resolution verdict for a claim evaluated against fixed criteria and pooled evidence. */
export interface Verdict {
  id: RecordId;
  /** Identifier of the Claim being judged. */
  claim_id: RecordId;
  /** Identifier of the immutable Criteria record applied by the judge. */
  criteria_id: RecordId;
  grade: VerdictGrade;
  /** For promises: true if delivered on or before the deadline, false if late, null when not applicable or unresolved. */
  on_time: boolean | null;
  /** Short, neutral rationale citing evidence item ids and evaluating public statements without inferring motives. */
  rationale: string;
  /** Identifiers of EvidenceItem records cited in reaching this verdict. */
  evidence_used: RecordId[];
  evidence_basis: EvidenceBasis;
  /** Method version hash under which this verdict was produced. */
  method_version?: MethodVersion;
  judged_at?: IsoDateTime;
  origin?: OriginMarker;
}

/** A candidate public source URL paired with a verbatim quote showing the person speaks in it. */
export interface SourceSubmissionItem {
  url: HttpUrl;
  title?: string | null;
  published_at?: DateWithPrecision | null;
  source_kind?: DocumentSourceKind;
  forward_looking?: boolean;
  /** Verbatim quote from the page verified by opencred to confirm the person speaks in this source. At least three words (a quote in a script written without spaces is counted by the quote check) and at most 1,000 characters. */
  sample_quote: string;
}

/** Payload for a 'source' contribution adding public sources (and optionally a new Person record). */
export interface SourceContributionPayload {
  person_id: RecordId;
  person?: Person;
  sources: SourceSubmissionItem[];
}

/** Contributor-submitted claim fields; context and quote_check are computed by opencred rather than supplied by agents. */
export interface ExtractedClaimInput {
  /** Verbatim quote of the claim. At least three words (a quote in a script written without spaces is counted by the quote check) and at most 1,000 characters; the prompt asks for 60 words or fewer. */
  quote: string;
  said_on: DateWithPrecision | null;
  claim_type: ClaimType;
  proposition: string;
  due_date: DateWithPrecision | null;
  stated_probability: StatedProbability | null;
  hedging: string | null;
  topic: string;
  not_checkable_reason?: string | null;
}

/** Payload for an 'extraction' contribution submitting one or all claims from a document. */
export interface ExtractionContributionPayload {
  person_id: RecordId;
  document_id: RecordId;
  document_url?: HttpUrl;
  intake_kind: IntakeKind;
  claims: ExtractedClaimInput[];
}

/** Payload for a 'criteria' contribution proposing resolution criteria for a claim. */
export interface CriteriaContributionPayload {
  claim_id: RecordId;
  grade_standards: CriteriaGradeStandards;
  judge_at: IsoDate;
  evidence_needed: string[];
  supersedes_criteria_id?: RecordId | null;
}

/** Payload for a 'criteria_review' contribution reviewing proposed criteria. */
export interface CriteriaReviewContributionPayload {
  claim_id: RecordId;
  criteria_id: RecordId;
  decision: CriteriaReviewDecision;
  notes: string;
}

/** Contributor-submitted evidence entry carrying URL, verbatim quote (3 to 60 words, at most 1,000 characters), and note; opencred runs quote and figure checks. */
export interface EvidenceItemInput {
  url: HttpUrl;
  title?: string | null;
  publisher: string;
  published_at: DateWithPrecision | null;
  quote: EvidenceQuote;
  note: string;
  independence: EvidenceIndependence;
}

/** Payload for a 'research' contribution adding evidence items for a claim. */
export interface ResearchContributionPayload {
  claim_id: RecordId;
  criteria_id: RecordId;
  evidence: EvidenceItemInput[];
}

/** Payload for a 'verdict' contribution from a blind judge. */
export interface VerdictContributionPayload {
  claim_id: RecordId;
  criteria_id: RecordId;
  grade: VerdictGrade;
  on_time: boolean | null;
  rationale: string;
  evidence_used: RecordId[];
  evidence_basis: EvidenceBasis;
}

/** Outcomes of mechanical checks executed by opencred against a contribution. */
export interface ContributionCheckResults {
  status: CheckStatus;
  checked_at?: IsoDateTime | null;
  schema_valid?: boolean;
  quote_checks?: QuoteCheckResult[];
  figure_checks?: FigureCheckResult[];
  /** True when the claim's criteria timestamp precedes this research contribution. */
  criteria_before_evidence?: boolean | null;
  /** True when the judging contributor neither extracted nor researched this claim. Recorded for provenance; false does not fail the contribution. */
  judge_independent_of_claim?: boolean | null;
  errors?: string[];
}

/** Common metadata recorded on every contribution. */
export interface ContributionBase {
  id: RecordId;
  /** Contributor account identifier or handle. */
  contributor: string;
  /** Model identifier that produced the contribution (e.g. 'claude-opus-4-6', 'gpt-5.4'), as declared by the contributor; opencred does not check it. */
  model: string;
  harness: HarnessInfo;
  /** Hash of method-defining files active when the contribution was created. */
  method_version: MethodVersion;
  submitted_at: IsoDateTime;
  check_results: ContributionCheckResults;
  /** The model's family (the lab that trained it) as opencred recognised it from model when the contribution was checked; null when not recognised. opencred records it on every verdict for the claim's label of judges and model diversity. It is never required, and a value sent by the contributor is replaced. */
  model_family?: string | null;
  /** Absent means 'contributor'. 'auditor' contributions are spot-check re-runs: they are compared with the originals and never enter the evidence pool, judging panels or scores. */
  contributor_role?: ContributorRole;
}

export type SourceContribution = ContributionBase & {
  kind: "source";
  payload: SourceContributionPayload;
};

export type ExtractionContribution = ContributionBase & {
  kind: "extraction";
  payload: ExtractionContributionPayload;
};

export type CriteriaContribution = ContributionBase & {
  kind: "criteria";
  payload: CriteriaContributionPayload;
};

export type CriteriaReviewContribution = ContributionBase & {
  kind: "criteria_review";
  payload: CriteriaReviewContributionPayload;
};

export type ResearchContribution = ContributionBase & {
  kind: "research";
  payload: ResearchContributionPayload;
};

export type VerdictContribution = ContributionBase & {
  kind: "verdict";
  payload: VerdictContributionPayload;
};

/** A checked contribution submitted by a contributor's agent for one step of the opencred pipeline, recording model, harness, method version, typed payload, and mechanical check results. */
export type Contribution = SourceContribution | ExtractionContribution | CriteriaContribution | CriteriaReviewContribution | ResearchContribution | VerdictContribution;

/** Immutable public audit log entry recorded whenever a published verdict changes. */
export interface VerdictChange {
  id: RecordId;
  /** Identifier of the Claim whose published verdict changed. */
  claim_id: RecordId;
  /** Previously published verdict grade. */
  old_verdict: VerdictGrade;
  /** Newly published verdict grade. */
  new_verdict: VerdictGrade;
  reason: VerdictChangeReason;
  /** Identifiers of new verified EvidenceItem records that prompted the change (required non-empty when reason is 'new_evidence'). */
  evidence_added: RecordId[];
  /** Timestamp when the verdict change took effect. */
  changed_at: IsoDateTime;
  /** Optional identifier of the superseded Verdict record. */
  old_verdict_id?: RecordId | null;
  /** Optional identifier of the replacement Verdict record. */
  new_verdict_id?: RecordId | null;
  /** Optional concise neutral summary of the change. */
  note?: string | null;
  /** Method version active when the change was recorded. */
  method_version?: MethodVersion;
}
