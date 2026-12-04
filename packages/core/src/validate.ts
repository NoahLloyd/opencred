import _Ajv2020, { type ErrorObject, type ValidateFunction } from "ajv/dist/2020.js";
import _addFormats from "ajv-formats";
import type {
  Claim,
  ClaimType,
  Contribution,
  Criteria,
  CriteriaContributionPayload,
  CriteriaReviewContributionPayload,
  Document,
  ExtractionContributionPayload,
  EvidenceItem,
  GradedVerdict,
  Person,
  ResearchContributionPayload,
  ScoredClaimType,
  SourceContributionPayload,
  Verdict,
  VerdictChange,
  VerdictContributionPayload,
  VerdictGrade,
} from "./generated/types.js";
import { ALL_SCHEMAS, RECORD_SCHEMAS, type RecordSchemaName } from "./schemas.js";

export const MAX_EVIDENCE_QUOTE_WORDS = 60;

export const SCORED_CLAIM_TYPES: readonly ScoredClaimType[] = [
  "factual",
  "promise",
  "prediction",
  "guidance",
] as const;

export const CLAIM_TYPES: readonly ClaimType[] = [
  "factual",
  "promise",
  "prediction",
  "guidance",
  "not_checkable",
] as const;

export const GRADED_VERDICTS: readonly GradedVerdict[] = [
  "true",
  "mostly_true",
  "mixed",
  "mostly_false",
  "false",
] as const;

export const VERDICT_GRADES: readonly VerdictGrade[] = [
  "true",
  "mostly_true",
  "mixed",
  "mostly_false",
  "false",
  "unresolvable",
  "not_yet_due",
] as const;

export const STATED_PROBABILITY_KINDS = ["exact", "at_least", "at_most"] as const;
export const EVIDENCE_BASES = ["independent", "official_record", "self_statement", "none"] as const;
export const CONTRIBUTION_KINDS = [
  "source",
  "extraction",
  "criteria",
  "criteria_review",
  "research",
  "verdict",
] as const;
export const VERDICT_CHANGE_REASONS = ["new_evidence", "method_change", "record_fix"] as const;

const SCORED_CLAIM_TYPE_SET: ReadonlySet<string> = new Set(SCORED_CLAIM_TYPES);
const GRADED_VERDICT_SET: ReadonlySet<string> = new Set(GRADED_VERDICTS);

/** Returns true if a claim type receives a track-record score (excludes `not_checkable`). */
export function isScoredClaimType(type: ClaimType | string): type is ScoredClaimType {
  return SCORED_CLAIM_TYPE_SET.has(type);
}

/** Returns true if a verdict grade contributes to numeric scoring (excludes `unresolvable` and `not_yet_due`). */
export function isGradedVerdict(grade: VerdictGrade | string): grade is GradedVerdict {
  return GRADED_VERDICT_SET.has(grade);
}

/** Counts whitespace-delimited words in a string. */
export function countWords(text: string): number {
  const trimmed = text.trim();
  if (trimmed.length === 0) return 0;
  return trimmed.split(/\s+/).length;
}

export interface RecordTypeMap {
  person: Person;
  document: Document;
  claim: Claim;
  criteria: Criteria;
  evidence_item: EvidenceItem;
  verdict: Verdict;
  contribution: Contribution;
  verdict_change: VerdictChange;
}

export interface ValidationErrorDetail {
  path: string;
  keyword: string;
  message: string;
  params: Record<string, unknown>;
}

export type ValidationResult<T> =
  | { valid: true; data: T; errors: [] }
  | { valid: false; errors: ValidationErrorDetail[] };

export class SchemaValidationError extends Error {
  readonly schemaName: RecordSchemaName;
  readonly errors: ValidationErrorDetail[];

  constructor(schemaName: RecordSchemaName, errors: ValidationErrorDetail[]) {
    const summary = errors
      .map((e) => `${e.path || "/"}: ${e.message}`)
      .join("; ");
    super(`Invalid ${schemaName} record: ${summary}`);
    this.name = "SchemaValidationError";
    this.schemaName = schemaName;
    this.errors = errors;
  }
}

type Ajv2020Constructor = typeof _Ajv2020.default;
type AddFormatsFn = typeof _addFormats.default;

function unwrapCjsDefault<T>(mod: T | { default: T }): T {
  if (mod && typeof mod === "object" && "default" in mod) {
    return mod.default;
  }
  return mod;
}

const Ajv2020Ctor = unwrapCjsDefault<Ajv2020Constructor>(_Ajv2020);
const addFormats = unwrapCjsDefault<AddFormatsFn>(_addFormats);

const ajv = new Ajv2020Ctor({
  allErrors: true,
  strict: true,
  strictRequired: false,
});
addFormats(ajv);

for (const schema of Object.values(ALL_SCHEMAS)) {
  ajv.addSchema(schema);
}

const compiledValidators = new Map<RecordSchemaName, ValidateFunction>();

function getValidator(name: RecordSchemaName): ValidateFunction {
  const existing = compiledValidators.get(name);
  if (existing) return existing;

  const schemaId = RECORD_SCHEMAS[name].$id;
  const validator = ajv.getSchema(schemaId);
  if (!validator) {
    throw new Error(`Schema validator not registered for ${name} (${schemaId})`);
  }
  compiledValidators.set(name, validator);
  return validator;
}

function formatAjvErrors(errors: ErrorObject[] | null | undefined): ValidationErrorDetail[] {
  if (!errors || errors.length === 0) return [];
  return errors.map((err) => ({
    path: err.instancePath || "/",
    keyword: err.keyword,
    message: err.message ?? "schema validation failed",
    params: err.params as Record<string, unknown>,
  }));
}

/** Validates an unknown value against one of the canonical opencred record schemas. */
export function validateRecord<K extends RecordSchemaName>(
  schemaName: K,
  value: unknown
): ValidationResult<RecordTypeMap[K]> {
  const validate = getValidator(schemaName);
  if (validate(value)) {
    return { valid: true, data: value as RecordTypeMap[K], errors: [] };
  }
  return { valid: false, errors: formatAjvErrors(validate.errors) };
}

/** Validates an unknown value and returns the typed record, or throws SchemaValidationError. */
export function assertValidRecord<K extends RecordSchemaName>(
  schemaName: K,
  value: unknown
): RecordTypeMap[K] {
  const result = validateRecord(schemaName, value);
  if (!result.valid) {
    throw new SchemaValidationError(schemaName, result.errors);
  }
  return result.data;
}

export function validatePerson(value: unknown): ValidationResult<Person> {
  return validateRecord("person", value);
}

export function validateDocument(value: unknown): ValidationResult<Document> {
  return validateRecord("document", value);
}

export function validateClaim(value: unknown): ValidationResult<Claim> {
  return validateRecord("claim", value);
}

export function validateCriteria(value: unknown): ValidationResult<Criteria> {
  return validateRecord("criteria", value);
}

export function validateEvidenceItem(value: unknown): ValidationResult<EvidenceItem> {
  return validateRecord("evidence_item", value);
}

export function validateVerdict(value: unknown): ValidationResult<Verdict> {
  return validateRecord("verdict", value);
}

/** The schema definition of each contribution kind: one branch of the Contribution schema's oneOf. */
const CONTRIBUTION_DEFINITIONS: Record<(typeof CONTRIBUTION_KINDS)[number], string> = {
  source: "SourceContribution",
  extraction: "ExtractionContribution",
  criteria: "CriteriaContribution",
  criteria_review: "CriteriaReviewContribution",
  research: "ResearchContribution",
  verdict: "VerdictContribution",
};

function contributionDefinitionValidator(definition: string): ValidateFunction {
  const validate = ajv.getSchema(`${RECORD_SCHEMAS.contribution.$id}#/$defs/${definition}`);
  if (!validate) throw new Error(`Schema validator not registered for ${definition}`);
  return validate;
}

function withoutRepeats(errors: ValidationErrorDetail[]): ValidationErrorDetail[] {
  const seen = new Set<string>();
  return errors.filter((error) => {
    const key = JSON.stringify([error.path, error.keyword, error.message, error.params]);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * The errors worth reporting for a contribution the schema refuses. The Contribution schema is a
 * choice between one branch per kind, so validating against the whole schema reports every branch's
 * complaints, nearly all of them about kinds the contribution never claimed to be. When `kind` names
 * a known kind, only that kind's branch is reported. When it is missing or unknown, that is said
 * once, with whatever is wrong in the fields every kind shares.
 */
function contributionErrors(value: unknown, whole: ValidationErrorDetail[]): ValidationErrorDetail[] {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return [{ path: "/", keyword: "type", message: "must be object", params: { type: "object" } }];
  }
  const kind = (value as { kind?: unknown }).kind;
  if (typeof kind === "string" && Object.hasOwn(CONTRIBUTION_DEFINITIONS, kind)) {
    const validate = contributionDefinitionValidator(CONTRIBUTION_DEFINITIONS[kind as keyof typeof CONTRIBUTION_DEFINITIONS]);
    // The branch cannot pass when the whole schema fails; should it ever, the whole schema's errors stand.
    return validate(value) ? whole : withoutRepeats(formatAjvErrors(validate.errors));
  }
  const kindError: ValidationErrorDetail =
    kind === undefined
      ? { path: "/", keyword: "required", message: "must have required property 'kind'", params: { missingProperty: "kind" } }
      : { path: "/kind", keyword: "enum", message: "must be equal to one of the allowed values: " + CONTRIBUTION_KINDS.join(", "), params: { allowedValues: [...CONTRIBUTION_KINDS] } };
  const base = contributionDefinitionValidator("ContributionBase");
  return withoutRepeats([kindError, ...(base(value) ? [] : formatAjvErrors(base.errors))]);
}

/**
 * Validates a contribution against the Contribution schema. Whether it is valid is exactly what
 * validateRecord("contribution", value) says; only the errors of an invalid one differ, being those
 * of the contribution's own kind rather than of every kind (contributionErrors).
 */
export function validateContribution(value: unknown): ValidationResult<Contribution> {
  const result = validateRecord("contribution", value);
  return result.valid ? result : { valid: false, errors: contributionErrors(value, result.errors) };
}

export function validateVerdictChange(value: unknown): ValidationResult<VerdictChange> {
  return validateRecord("verdict_change", value);
}

/** Each contribution kind's payload, in the shape an agent's step output takes. */
export type ContributionPayloadMap = {
  source: SourceContributionPayload;
  extraction: ExtractionContributionPayload;
  criteria: CriteriaContributionPayload;
  criteria_review: CriteriaReviewContributionPayload;
  research: ResearchContributionPayload;
  verdict: VerdictContributionPayload;
};

const PAYLOAD_DEFINITIONS: Record<keyof ContributionPayloadMap, string> = {
  source: "SourceContributionPayload",
  extraction: "ExtractionContributionPayload",
  criteria: "CriteriaContributionPayload",
  criteria_review: "CriteriaReviewContributionPayload",
  research: "ResearchContributionPayload",
  verdict: "VerdictContributionPayload",
};

/**
 * Validates one step's agent output: the payload of a contribution of the given kind, the same
 * definition each `agent/prompts/<kind>.schema.json` output schema refers to.
 */
export function validateContributionPayload<K extends keyof ContributionPayloadMap>(
  kind: K,
  value: unknown
): ValidationResult<ContributionPayloadMap[K]> {
  const definition = PAYLOAD_DEFINITIONS[kind];
  if (!definition) throw new Error(`Unknown contribution kind: ${String(kind)}`);
  const validate = ajv.getSchema(`${RECORD_SCHEMAS.contribution.$id}#/$defs/${definition}`);
  if (!validate) throw new Error(`Schema validator not registered for ${definition}`);
  if (validate(value)) {
    return { valid: true, data: value as ContributionPayloadMap[K], errors: [] };
  }
  return { valid: false, errors: formatAjvErrors(validate.errors) };
}

