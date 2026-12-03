/**
 * Converts Etak Labs' reliability dataset on Hugging Face (alexcsaky/reliability-dataset) into
 * @opencred/core records under data/etak/, and refreshes the claims picked for the site in
 * web/src/data/subjects.json, and the extension's smaller copy in extension/src/data/subjects.json,
 * from the same dataset revision. The site's scores are opencred's score ranges (scoreRanges in
 * @opencred/core) over the converted verdicts; Etak's own scores stay in etak-persons.json.gz.
 * Deterministic: the same input always produces the same file contents. Every record is validated
 * against packages/core/schemas.
 *
 * Run from the repo root:
 *   bun packages/core/scripts/convert-etak.ts                      reconvert the revision pinned in data/etak/manifest.json
 *   bun packages/core/scripts/convert-etak.ts --latest             convert the dataset's newest revision (the sync workflow)
 *   bun packages/core/scripts/convert-etak.ts --revision <sha>     convert one dataset commit
 * Offline input (tests): --input <claims.jsonl[.gz]> --revision <label> --release <folder>
 * Output paths: --out <dir> (default data/etak), --site <file> (default web/src/data/subjects.json),
 * --extension <file> (default extension/src/data/subjects.json, only when --site is not given)
 * Mapping rules and known losses: docs/decisions.md ("Etak records from the Hugging Face dataset").
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync, gzipSync } from "node:zlib";
import { formatExtensionSubjects, readJsonArray, refreshExtensionSubjects } from "./extension-subjects.js";
import type {
  Claim,
  ClaimType,
  Criteria,
  CriteriaGradeStandards,
  DateWithPrecision,
  Document,
  EvidenceItem,
  OriginMarker,
  Person,
  Verdict,
  VerdictGrade,
} from "../src/generated/types.js";
import {
  CLAIM_TYPES,
  countWords,
  MAX_EVIDENCE_QUOTE_WORDS,
  VERDICT_GRADES,
  assertValidRecord,
  validateRecord,
} from "../src/validate.js";
import { type CheckedClaim, type ScoreRange, scoreRanges } from "../src/score-ranges.js";

interface EtakSource {
  url: string;
  title: string;
  outlet: string;
  published: string | null;
  archive_url: string | null;
  post_id: string | null;
  from_x: boolean;
}

interface EtakEvidence {
  url: string;
  title: string;
  publisher: string;
  published: string | null;
  quote: string;
  independent_of_subject: boolean;
}

interface EtakRowBase {
  subject_id: string;
  subject_name: string;
  report_id: string;
  report_generated_at: string;
  method_version: string;
}

interface EtakSubjectRow extends EtakRowBase {
  record: "subject";
  kind: Person["kind"];
  description: string;
  urls: string[];
  stale: boolean;
  backend: string;
}

interface EtakScoreRow extends EtakRowBase {
  record: "score";
  claim_type: string;
  score: number | null;
  interval_80_low: number | null;
  interval_80_high: number | null;
  n_resolved: number;
  confidence: string;
}

interface EtakClaimRow extends EtakRowBase {
  record: "claim";
  claim_id: string;
  claim_type: string;
  quote: string;
  quote_verified: boolean;
  proposition: string;
  said_on: string | null;
  speaker: string;
  shared_record: boolean;
  broad_topic: string | null;
  political: boolean;
  source: EtakSource;
  outcome: string;
  on_time: boolean | null;
  rationale: string | null;
  resolution_criteria: string | null;
  evidence: EtakEvidence[];
  judges_disagree: boolean;
  evidence_basis: string | null;
  disagreement_note: string | null;
  verdict_since: string | null;
  history: unknown[];
}

type EtakRow = EtakSubjectRow | EtakScoreRow | EtakClaimRow;

interface SiteSubScore {
  score: number;
  interval_80: [number, number];
  n_resolved: number;
  confidence: string;
}

interface SiteScoreRange {
  midpoint: number;
  range: [number, number];
  confidence: string;
  inputs: ScoreRange["inputs"];
}

interface SiteClaim {
  id: string;
  type: string;
  outcome: string;
  quote: string;
  proposition: string;
  said_on: string | null;
  source_title: string;
  source_url: string;
  /** Public Wayback Machine snapshot of the source; present only when one exists. */
  source_archive_url?: string;
  rationale: string | null;
  resolution_criteria: string | null;
  judges_disagree: boolean;
  disagreement_note: string | null;
  quote_verified: boolean;
  evidence: { title: string; url: string; published: string | null }[];
}

interface SiteSubject {
  id: string;
  slug: string;
  name: string;
  kind: string;
  role: string | null;
  group: Person["group"];
  description: string;
  avatar: string | null;
  x_handle: string | null;
  linkedin_slug: string | null;
  bluesky_handle?: string | null;
  score: number;
  interval_80: [number, number];
  confidence: string;
  n_resolved: number;
  n_total_claims: number;
  sub_scores: Record<string, SiteSubScore>;
  score_ranges: Record<string, SiteScoreRange>;
  report_id: string;
  generated_at: string;
  etak_url: string;
  claims: SiteClaim[];
}

interface DatasetInput {
  revision: string;
  release: string;
  sha256: string;
  bytes: Buffer;
}

interface PinnedDataset {
  repo: string;
  revision: string;
  release: string;
  file: string;
  sha256: string;
}

const DATASET_REPO = "alexcsaky/reliability-dataset";
const DATASET_FILE = "claims.jsonl.gz";
const HF = "https://huggingface.co";
const CONTRIBUTOR = "Etak Labs";
const UNKNOWN = "unknown";
const NOT_CHECKED_VERSION = "not_checked";

const ETAK_TYPE_MAP: Record<string, ClaimType> = {
  ...Object.fromEntries(CLAIM_TYPES.map((type) => [type, type])),
  citation: "not_checkable",
};
const ETAK_OUTCOMES_WITHOUT_GRADE: ReadonlySet<string> = new Set([
  "not_checkable",
  "not_researched",
  "self_record_only",
  "research_failed",
]);
const VERDICT_GRADE_SET: ReadonlySet<string> = new Set(VERDICT_GRADES);
const SITE_CLAIM_TYPES: ReadonlySet<string> = new Set(["factual", "prediction", "promise"]);
const SITE_OUTCOMES: ReadonlySet<string> = new Set(["true", "mostly_true", "mixed", "mostly_false", "false"]);
const GRADE_KEYS = ["true", "mostly_true", "mixed", "mostly_false", "false"] as const;
const GRADE_LABEL_RE =
  /(?:^|(?<=[.!?;)"\u201d\u2019]\s))(true|mostly true|mixed|mostly false|false)(?=\s*:\s| if\b| when\b| \()/gi;

const RECORD_FILES = {
  person: "persons.json.gz",
  document: "documents.json.gz",
  claim: "claims.json.gz",
  criteria: "criteria.json.gz",
  evidence_item: "evidence-items.json.gz",
  verdict: "verdicts.json.gz",
} as const;
const ETAK_PERSONS_FILE = "etak-persons.json.gz";
const ETAK_CLAIMS_FILE = "etak-claims.json.gz";
const MANIFEST_FILE = "manifest.json";

const thisDir = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(thisDir, "../../..");
const DEFAULT_OUT_DIR = join(REPO_ROOT, "data/etak");
const DEFAULT_SITE_PATH = join(REPO_ROOT, "web/src/data/subjects.json");
const DEFAULT_EXTENSION_PATH = join(REPO_ROOT, "extension/src/data/subjects.json");
const CACHE_DIR = join(REPO_ROOT, "node_modules/.cache/opencred-etak");

function sha256(data: string | Buffer): string {
  return createHash("sha256").update(data).digest("hex");
}

function compareIds(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function byId<T extends { id: string }>(a: T, b: T): number {
  return compareIds(a.id, b.id);
}

function sortedObject<T>(entries: Iterable<[string, T]>): Record<string, T> {
  return Object.fromEntries([...entries].sort(([a], [b]) => compareIds(a, b)));
}

function countBy(values: Iterable<string>): Record<string, number> {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return sortedObject(counts);
}

function parseEtakDate(value: string | null): DateWithPrecision | null {
  if (value === null || value === "") return null;
  if (/^\d{4}$/.test(value)) return { date: value, precision: "year" };
  if (/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) return { date: value, precision: "month" };
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return { date: value, precision: "day" };
  throw new Error("Unrecognised Etak date " + JSON.stringify(value));
}

function documentId(url: string): string {
  return "d_" + sha256(url).slice(0, 12);
}

const SLUG_LETTERS: Record<string, string> = {
  "\u00f8": "o",
  "\u00e6": "ae",
  "\u0153": "oe",
  "\u00df": "ss",
  "\u0111": "d",
  "\u0142": "l",
  "\u00fe": "th",
};

function slugify(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/./gu, (ch) => SLUG_LETTERS[ch] ?? ch)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function reportUrl(reportId: string): string {
  return "https://etaklabs.com/v1/reports/" + reportId + "/html";
}

function parseGradeStandards(text: string): { standards: CriteriaGradeStandards; missing: string[]; repeated: boolean } {
  const matches = [...text.matchAll(GRADE_LABEL_RE)];
  const found = new Map<string, string>();
  let repeated = false;
  matches.forEach((match, i) => {
    const key = (match[1] ?? "").toLowerCase().replace(" ", "_");
    if (found.has(key)) repeated = true;
    const end = matches[i + 1]?.index ?? text.length;
    found.set(key, text.slice(match.index, end).trim());
  });
  if (repeated) found.clear();
  const missing = GRADE_KEYS.filter((key) => !found.has(key));
  const standards = Object.fromEntries(GRADE_KEYS.map((key) => [key, found.get(key) ?? UNKNOWN]));
  return { standards: standards as unknown as CriteriaGradeStandards, missing, repeated };
}

function parseRows(bytes: Buffer): EtakRow[] {
  const text = (bytes[0] === 0x1f && bytes[1] === 0x8b ? gunzipSync(bytes) : bytes).toString("utf8");
  return text
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line) => {
      const row = JSON.parse(line) as EtakRow;
      if (row.record !== "subject" && row.record !== "score" && row.record !== "claim") {
        throw new Error("Unknown Etak record kind " + JSON.stringify((row as { record: unknown }).record));
      }
      return row;
    });
}

/** Python json.dumps(value, indent=2) byte for byte, the format web/src/data/subjects.json is written in. */
function pythonJson(value: unknown, floatKeys: ReadonlySet<string>, indent = "", isFloat = false): string {
  if (value === null) return "null";
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new Error("Non-finite number in site data");
    return isFloat && Number.isInteger(value) ? value.toFixed(1) : String(value);
  }
  if (typeof value === "string") {
    return JSON.stringify(value).replace(/[\u007f-\uffff]/g, (ch) =>
      ch === "\u007f" ? ch : "\\u" + ch.charCodeAt(0).toString(16).padStart(4, "0")
    );
  }
  const inner = indent + "  ";
  if (Array.isArray(value)) {
    if (value.length === 0) return "[]";
    const items = value.map((item) => inner + pythonJson(item, floatKeys, inner, isFloat));
    return "[\n" + items.join(",\n") + "\n" + indent + "]";
  }
  const entries = Object.entries(value as Record<string, unknown>);
  if (entries.length === 0) return "{}";
  const items = entries.map(
    ([key, item]) => inner + pythonJson(key, floatKeys) + ": " + pythonJson(item, floatKeys, inner, floatKeys.has(key))
  );
  return "{\n" + items.join(",\n") + "\n" + indent + "}";
}

const SITE_FLOAT_KEYS: ReadonlySet<string> = new Set(["score", "interval_80", "midpoint", "range", "weighted_claims"]);
const SITE_SUB_SCORE_ORDER = ["factual", "prediction", "promise", "guidance"];

function siteTypeRank(type: string): number {
  const rank = SITE_SUB_SCORE_ORDER.indexOf(type);
  return rank === -1 ? SITE_SUB_SCORE_ORDER.length : rank;
}

function siteScoreRange(range: ScoreRange & { status: "scored" }): SiteScoreRange {
  return { midpoint: range.midpoint, range: range.range, confidence: range.confidence, inputs: range.inputs };
}

/**
 * Score ranges from the converted claims and their imported verdicts. Each imported claim has one
 * verdict, no recorded model and no spot check, so every claim counts at the single-verdict weight.
 */
function importedScoreRanges(claims: readonly Claim[], verdicts: readonly Verdict[]) {
  const claimsById = new Map(claims.map((claim) => [claim.id, claim]));
  const byPerson = new Map<string, CheckedClaim[]>();
  for (const verdict of verdicts) {
    const claim = claimsById.get(verdict.claim_id);
    if (!claim) throw new Error("Verdict " + verdict.id + " has no claim");
    const list = byPerson.get(claim.person_id) ?? [];
    list.push({ claim_type: claim.claim_type, grade: verdict.grade, verdicts: 1, model_families: [null], spot_checks_passed: 0 });
    byPerson.set(claim.person_id, list);
  }
  return new Map([...byPerson].map(([person, list]) => [person, scoreRanges(list)]));
}

function refreshSite(
  site: SiteSubject[],
  subjects: Map<string, EtakSubjectRow>,
  ranges: Map<string, ReturnType<typeof scoreRanges>>,
  claims: Map<string, EtakClaimRow>,
  claimCounts: Map<string, number>
) {
  const droppedSubjects: { id: string; reason: string }[] = [];
  const droppedClaims: { id: string; reason: string }[] = [];
  const refreshed: SiteSubject[] = [];
  for (const shown of site) {
    const subject = subjects.get(shown.id);
    if (!subject) {
      droppedSubjects.push({ id: shown.id, reason: "subject not in the dataset" });
      continue;
    }
    const subjectRanges = ranges.get(shown.id);
    const overall = subjectRanges?.overall;
    if (!overall || overall.status !== "scored") {
      throw new Error("Subject " + shown.id + " has fewer than five resolved claims, so no overall score");
    }
    const subScores: [string, SiteSubScore][] = [];
    const siteRanges: [string, SiteScoreRange][] = [["overall", siteScoreRange(overall)]];
    for (const [type, range] of Object.entries(subjectRanges.by_type)) {
      if (range.status !== "scored") continue;
      subScores.push([type, { score: range.midpoint, interval_80: range.range, n_resolved: range.inputs.n_resolved, confidence: range.record_confidence }]);
      siteRanges.push([type, siteScoreRange(range)]);
    }
    const shownClaims: SiteClaim[] = [];
    for (const pick of shown.claims) {
      const claim = claims.get(pick.id);
      if (!claim || claim.subject_id !== shown.id) {
        droppedClaims.push({ id: pick.id, reason: "claim not in the dataset" });
        continue;
      }
      if (!SITE_CLAIM_TYPES.has(claim.claim_type) || !SITE_OUTCOMES.has(claim.outcome)) {
        droppedClaims.push({ id: pick.id, reason: "now " + claim.claim_type + " / " + claim.outcome + ", which the site cannot show" });
        continue;
      }
      shownClaims.push({
        id: claim.claim_id,
        type: claim.claim_type,
        outcome: claim.outcome,
        quote: claim.quote,
        proposition: claim.proposition,
        said_on: claim.said_on,
        source_title: claim.source.title,
        source_url: claim.source.url,
        ...(claim.source.archive_url?.startsWith("https://web.archive.org/") ? { source_archive_url: claim.source.archive_url } : {}),
        rationale: claim.rationale,
        resolution_criteria: claim.resolution_criteria,
        judges_disagree: claim.judges_disagree,
        disagreement_note: claim.disagreement_note,
        quote_verified: claim.quote_verified,
        evidence: claim.evidence.map((item) => ({ title: item.title, url: item.url, published: item.published || null })),
      });
    }
    refreshed.push({
      id: shown.id,
      slug: shown.slug,
      name: subject.subject_name,
      kind: subject.kind,
      role: shown.role,
      group: shown.group,
      description: subject.description,
      avatar: shown.avatar,
      x_handle: shown.x_handle,
      linkedin_slug: shown.linkedin_slug,
      bluesky_handle: shown.bluesky_handle ?? null,
      score: overall.midpoint,
      interval_80: overall.range,
      confidence: overall.record_confidence,
      n_resolved: overall.inputs.n_resolved,
      n_total_claims: claimCounts.get(shown.id) ?? 0,
      sub_scores: Object.fromEntries(subScores.sort(([a], [b]) => siteTypeRank(a) - siteTypeRank(b) || compareIds(a, b))),
      score_ranges: Object.fromEntries(siteRanges.sort(([a], [b]) => (a === "overall" ? -1 : b === "overall" ? 1 : siteTypeRank(a) - siteTypeRank(b)))),
      report_id: subject.report_id,
      generated_at: subject.report_generated_at,
      etak_url: reportUrl(subject.report_id),
      claims: shownClaims,
    });
  }
  const shownIds = new Set(site.map((s) => s.id));
  const notDisplayed = [...subjects.keys()].filter((id) => !shownIds.has(id)).sort(compareIds);
  return {
    site: refreshed,
    dropped: [...droppedSubjects, ...droppedClaims],
    summary: {
      subjects: refreshed.length,
      claims: refreshed.reduce((n, s) => n + s.claims.length, 0),
      subjects_not_displayed: notDisplayed,
    },
  };
}

function convertEtak(dataset: PinnedDataset, rows: EtakRow[], site: SiteSubject[]) {
  const subjects = new Map<string, EtakSubjectRow>();
  const scores = new Map<string, Map<string, EtakScoreRow>>();
  const etakClaims = new Map<string, EtakClaimRow>();
  for (const row of rows) {
    if (row.record === "subject") {
      if (subjects.has(row.subject_id)) throw new Error("Duplicate Etak subject " + row.subject_id);
      subjects.set(row.subject_id, row);
    } else if (row.record === "score") {
      const bySubject = scores.get(row.subject_id) ?? new Map<string, EtakScoreRow>();
      if (bySubject.has(row.claim_type)) throw new Error("Duplicate Etak score " + row.subject_id + " " + row.claim_type);
      scores.set(row.subject_id, bySubject.set(row.claim_type, row));
    } else {
      if (etakClaims.has(row.claim_id)) throw new Error("Duplicate Etak claim " + row.claim_id);
      etakClaims.set(row.claim_id, row);
    }
  }
  const siteById = new Map(site.map((s) => [s.id, s]));
  const claimCounts = new Map<string, number>();
  for (const claim of etakClaims.values()) {
    if (!subjects.has(claim.subject_id)) throw new Error("Etak claim " + claim.claim_id + " has no subject row");
    claimCounts.set(claim.subject_id, (claimCounts.get(claim.subject_id) ?? 0) + 1);
  }

  const persons: Person[] = [];
  const etakPersons: Record<string, unknown>[] = [];
  for (const subject of [...subjects.values()].sort((a, b) => compareIds(a.subject_id, b.subject_id))) {
    const shown = siteById.get(subject.subject_id);
    const etakUrl = reportUrl(subject.report_id);
    persons.push(
      assertValidRecord("person", {
        id: subject.subject_id,
        slug: shown?.slug ?? slugify(subject.subject_name),
        name: subject.subject_name,
        kind: subject.kind,
        public_links: {
          x_handle: shown?.x_handle ?? null,
          linkedin_slug: shown?.linkedin_slug ?? null,
          bluesky_handle: shown?.bluesky_handle ?? null,
          urls: subject.urls,
        },
        role: shown?.role ?? null,
        group: shown?.group ?? null,
        description: subject.description,
        avatar: shown?.avatar ?? null,
        added_by: CONTRIBUTOR,
        origin: { source: "etak", source_id: subject.subject_id, source_url: etakUrl, imported_at: null },
      })
    );
    const subjectScores = [...(scores.get(subject.subject_id) ?? new Map<string, EtakScoreRow>()).values()];
    etakPersons.push({
      id: subject.subject_id,
      report_id: subject.report_id,
      report_generated_at: subject.report_generated_at,
      method_version: subject.method_version,
      backend: subject.backend,
      stale: subject.stale,
      etak_url: etakUrl,
      n_claims: claimCounts.get(subject.subject_id) ?? 0,
      scores: sortedObject(
        subjectScores.map((row) => [
          row.claim_type,
          {
            score: row.score,
            interval_80: row.interval_80_low === null || row.interval_80_high === null ? null : [row.interval_80_low, row.interval_80_high],
            n_resolved: row.n_resolved,
            confidence: row.confidence,
          },
        ])
      ),
    });
  }

  const claims: Claim[] = [];
  const criteria: Criteria[] = [];
  const verdicts: Verdict[] = [];
  const evidenceItems: EvidenceItem[] = [];
  const etakClaimRecords: Record<string, unknown>[] = [];
  const documents = new Map<string, { source: EtakSource; person_ids: Set<string> }>();
  const noVerdict = { outcome_without_grade: [] as string[], no_resolution_criteria: [] as string[] };
  const evidenceNotMapped: string[] = [];
  const unmappedClaims: { id: string; claim_type: string; outcome: string; reason: string }[] = [];
  const missingGrades: Record<string, number> = {};
  let criteriaWithoutAnyGrade = 0;
  let criteriaWithRepeatedLabels = 0;

  for (const etak of [...etakClaims.values()].sort((a, b) => compareIds(a.claim_id, b.claim_id))) {
    const hex = /^c_([0-9a-f]+)$/.exec(etak.claim_id)?.[1];
    if (!hex) throw new Error("Unexpected Etak claim id " + etak.claim_id);
    const claimType = ETAK_TYPE_MAP[etak.claim_type];
    if (!claimType) throw new Error("Unknown Etak claim type " + JSON.stringify(etak.claim_type) + " on " + etak.claim_id);
    const hasGrade = VERDICT_GRADE_SET.has(etak.outcome);
    if (!hasGrade && !ETAK_OUTCOMES_WITHOUT_GRADE.has(etak.outcome)) {
      throw new Error("Unknown Etak outcome " + JSON.stringify(etak.outcome) + " on " + etak.claim_id);
    }
    if (claimType !== "not_checkable" && etak.proposition.trim() === "") {
      unmappedClaims.push({ id: etak.claim_id, claim_type: etak.claim_type, outcome: etak.outcome, reason: "empty proposition" });
      continue;
    }
    const origin: OriginMarker = {
      source: "etak",
      source_id: etak.claim_id,
      source_url: reportUrl(etak.report_id),
      imported_at: null,
    };

    const docId = documentId(etak.source.url);
    const document = documents.get(docId);
    if (document) {
      const { url, title, outlet, published, from_x } = document.source;
      const s = etak.source;
      if (url !== s.url || title !== s.title || outlet !== s.outlet || published !== s.published || from_x !== s.from_x) {
        throw new Error("Document id collision or conflicting metadata for " + s.url);
      }
      document.person_ids.add(etak.subject_id);
    } else {
      documents.set(docId, { source: etak.source, person_ids: new Set([etak.subject_id]) });
    }

    claims.push(
      assertValidRecord("claim", {
        id: etak.claim_id,
        person_id: etak.subject_id,
        document_id: docId,
        quote: etak.quote,
        context: "",
        quote_check: { verified: false, checker_version: NOT_CHECKED_VERSION, fuzzy_similarity: null },
        said_on: parseEtakDate(etak.said_on),
        claim_type: claimType,
        proposition: etak.proposition,
        due_date: null,
        stated_probability: null,
        hedging: null,
        topic: etak.broad_topic || UNKNOWN,
        intake_kind: "document_extraction",
        origin,
      })
    );

    const mappedEvidence = new Map<number, string>();
    const unmappedEvidence: Record<string, unknown>[] = [];
    etak.evidence.forEach((item, i) => {
      const ref = i + 1;
      if (countWords(item.quote) > MAX_EVIDENCE_QUOTE_WORDS) {
        unmappedEvidence.push({ rationale_ref: "E" + ref, ...item, reason: "quote over " + MAX_EVIDENCE_QUOTE_WORDS + " words" });
        evidenceNotMapped.push(etak.claim_id + " E" + ref);
        return;
      }
      const id = "e_" + hex + "_" + ref;
      const record = {
        id,
        claim_id: etak.claim_id,
        url: item.url,
        title: item.title,
        publisher: item.publisher,
        published_at: parseEtakDate(item.published),
        quote: item.quote,
        independence: item.independent_of_subject ? ("independent" as const) : ("affiliated" as const),
        quote_check: { verified: false, checker_version: NOT_CHECKED_VERSION, fuzzy_similarity: null },
        origin,
      };
      const result = validateRecord("evidence_item", record);
      if (!result.valid && result.errors.every((error) => error.path === "/url")) {
        unmappedEvidence.push({ rationale_ref: "E" + ref, ...item, reason: "URL fails the HttpUrl format check" });
        evidenceNotMapped.push(etak.claim_id + " E" + ref);
        return;
      }
      mappedEvidence.set(ref, id);
      evidenceItems.push(assertValidRecord("evidence_item", record));
    });

    let noVerdictReason: string | null = null;
    if (etak.resolution_criteria) {
      const { standards, missing, repeated } = parseGradeStandards(etak.resolution_criteria);
      if (repeated) criteriaWithRepeatedLabels += 1;
      for (const key of missing) missingGrades[key] = (missingGrades[key] ?? 0) + 1;
      if (missing.length === GRADE_KEYS.length) criteriaWithoutAnyGrade += 1;
      criteria.push(
        assertValidRecord("criteria", {
          id: "cr_" + hex,
          claim_id: etak.claim_id,
          grade_standards: standards,
          judge_at: etak.report_generated_at.slice(0, 10),
          evidence_needed: [UNKNOWN],
          submitted_at: etak.report_generated_at,
          reviews: [],
          summary: etak.resolution_criteria,
          origin,
        })
      );
    }
    if (!hasGrade) {
      noVerdictReason = "Etak outcome " + etak.outcome + " has no opencred grade";
      noVerdict.outcome_without_grade.push(etak.outcome);
    } else if (!etak.resolution_criteria) {
      noVerdictReason = "no resolution criteria";
      noVerdict.no_resolution_criteria.push(etak.outcome);
    } else {
      const cited = new Set([...(etak.rationale ?? "").matchAll(/\bE(\d+)\b/g)].map((m) => Number(m[1])));
      verdicts.push(
        assertValidRecord("verdict", {
          id: "v_" + hex,
          claim_id: etak.claim_id,
          criteria_id: "cr_" + hex,
          grade: etak.outcome as VerdictGrade,
          on_time: etak.on_time,
          rationale: etak.rationale,
          evidence_used: [...mappedEvidence].filter(([ref]) => cited.has(ref)).map(([, id]) => id),
          evidence_basis: "none",
          origin,
        })
      );
    }

    etakClaimRecords.push({
      id: etak.claim_id,
      report_id: etak.report_id,
      method_version: etak.method_version,
      claim_type: etak.claim_type,
      outcome: etak.outcome,
      no_verdict_reason: noVerdictReason,
      evidence_basis: etak.evidence_basis,
      verdict_since: etak.verdict_since,
      history: etak.history,
      quote_verified: etak.quote_verified,
      judges_disagree: etak.judges_disagree,
      disagreement_note: etak.disagreement_note,
      speaker: etak.speaker,
      shared_record: etak.shared_record,
      political: etak.political,
      source: { archive_url: etak.source.archive_url, post_id: etak.source.post_id, from_x: etak.source.from_x },
      evidence_not_mapped: unmappedEvidence,
    });
  }

  const documentRecords: Document[] = [...documents]
    .map(([id, { source, person_ids }]) =>
      assertValidRecord("document", {
        id,
        url: source.url,
        title: source.title,
        published_at: parseEtakDate(source.published),
        text_sha256: null,
        archive_url: null,
        archive_status: "pending",
        added_by: CONTRIBUTOR,
        person_ids: [...person_ids].sort(compareIds),
        publisher: source.outlet || null,
        ...(source.from_x ? { source_kind: "post" as const } : {}),
        extraction_complete: false,
        origin: { source: "etak", source_id: null, source_url: null, imported_at: null },
      })
    )
    .sort(byId);

  const records = {
    person: persons,
    document: documentRecords,
    claim: claims,
    criteria,
    evidence_item: evidenceItems,
    verdict: verdicts,
  };
  const ids = Object.values(records).flatMap((list) => list.map((r) => r.id));
  if (new Set(ids).size !== ids.length) throw new Error("Duplicate record id in Etak conversion output");
  for (const list of Object.values(records)) list.sort(byId);

  const json = (value: unknown) => JSON.stringify(value, null, 2) + "\n";
  const contents = new Map<string, string>();
  const fileSummary: Record<string, { records: number; sha256: string }> = {};
  const addFile = (name: string, list: unknown[]) => {
    const content = json(list);
    contents.set(name, content);
    fileSummary[name] = { records: list.length, sha256: sha256(content) };
  };
  for (const [kind, name] of Object.entries(RECORD_FILES)) addFile(name, records[kind as keyof typeof records]);
  addFile(ETAK_PERSONS_FILE, etakPersons);
  addFile(ETAK_CLAIMS_FILE, etakClaimRecords);

  const ranges = importedScoreRanges(records.claim, records.verdict);
  const { site: refreshedSite, dropped, summary: siteSummary } = refreshSite(site, subjects, ranges, etakClaims, claimCounts);
  const allClaims = [...etakClaims.values()];
  const manifest = {
    source: "etak",
    contributor: CONTRIBUTOR,
    dataset: {
      ...dataset,
      url: HF + "/datasets/" + dataset.repo + "/blob/" + dataset.revision + "/" + dataset.file,
      licence: "CC BY 4.0",
      citation: "Reliability dataset " + dataset.release + ", etaklabs.com",
    },
    script: "packages/core/scripts/convert-etak.ts",
    files: sortedObject(Object.entries(fileSummary)),
    records: Object.fromEntries(Object.entries(records).map(([kind, list]) => [kind, list.length])),
    etak: {
      subjects: subjects.size,
      claims: etakClaims.size,
      claims_by_type: countBy(allClaims.map((c) => c.claim_type)),
      claims_by_outcome: countBy(allClaims.map((c) => c.outcome)),
      evidence_links: allClaims.reduce((n, c) => n + c.evidence.length, 0),
      quote_verified_false: allClaims.filter((c) => !c.quote_verified).length,
      judges_disagree: allClaims.filter((c) => c.judges_disagree).length,
      verdict_history_entries: allClaims.reduce((n, c) => n + c.history.length, 0),
    },
    mapped_with_loss: {
      citation_claims_as_not_checkable: allClaims.filter((c) => c.claim_type === "citation").length,
    },
    not_mapped: {
      claims: {
        count: unmappedClaims.length,
        reason:
          "Only not_checkable claims may have an empty proposition; a checkable claim without one is left out rather than given a placeholder restatement.",
        items: unmappedClaims,
      },
      verdicts: {
        outcome_without_grade: countBy(noVerdict.outcome_without_grade),
        no_resolution_criteria: countBy(noVerdict.no_resolution_criteria),
        reason:
          "A Verdict needs an opencred grade and the Criteria it was judged against; these claims keep Etak's outcome in etak-claims.json.gz and enter the pipeline as needing work.",
      },
      evidence_items: {
        count: evidenceNotMapped.length,
        reason:
          "Quotes over " +
          MAX_EVIDENCE_QUOTE_WORDS +
          " words (never truncated) and URLs that fail the HttpUrl format check (never rewritten) stay in etak-claims.json.gz under evidence_not_mapped.",
        items: evidenceNotMapped,
      },
    },
    criteria_grades_not_stated: Object.fromEntries(GRADE_KEYS.map((key) => [key, missingGrades[key] ?? 0])),
    criteria_without_any_parsed_grade: criteriaWithoutAnyGrade,
    criteria_with_repeated_grade_labels: criteriaWithRepeatedLabels,
    site: { path: "web/src/data/subjects.json", ...siteSummary },
  };
  contents.set(MANIFEST_FILE, json(manifest));
  return { contents, site: pythonJson(refreshedSite, SITE_FLOAT_KEYS), dropped };
}

function gzipDeterministic(content: string): Buffer {
  const out = gzipSync(Buffer.from(content, "utf8"), { level: 9 });
  out.writeUInt32LE(0, 4);
  out[9] = 255;
  return out;
}

function readExisting(path: string): string | null {
  if (!existsSync(path)) return null;
  const bytes = readFileSync(path);
  return (path.endsWith(".gz") ? gunzipSync(bytes) : bytes).toString("utf8");
}

function writeOutput(outDir: string, contents: Map<string, string>, sitePath: string, site: string): void {
  mkdirSync(outDir, { recursive: true });
  for (const name of readdirSync(outDir)) {
    if (!contents.has(name) && /\.json(\.gz)?$/.test(name)) rmSync(join(outDir, name));
  }
  for (const [name, content] of contents) {
    const path = join(outDir, name);
    if (readExisting(path) === content) continue;
    writeFileSync(path, name.endsWith(".gz") ? gzipDeterministic(content) : content);
  }
  if (readExisting(sitePath) !== site) writeFileSync(sitePath, site);
}

async function fetchJson<T>(url: string): Promise<T> {
  const response = await fetch(url);
  if (!response.ok) throw new Error("GET " + url + " failed: " + response.status);
  return (await response.json()) as T;
}

function compareReleases(a: string, b: string): number {
  const pa = a.slice(1).split(".").map(Number);
  const pb = b.slice(1).split(".").map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

async function resolveRelease(revision: string): Promise<{ release: string; sha256: string }> {
  type TreeEntry = { type: string; path: string; lfs?: { oid: string } };
  const api = HF + "/api/datasets/" + DATASET_REPO + "/tree/" + revision;
  const folders = (await fetchJson<TreeEntry[]>(api))
    .filter((e) => e.type === "directory" && /^v\d+(\.\d+)*$/.test(e.path))
    .map((e) => e.path)
    .sort(compareReleases)
    .reverse();
  for (const folder of folders) {
    const file = (await fetchJson<TreeEntry[]>(api + "/" + folder)).find((e) => e.path === folder + "/" + DATASET_FILE);
    if (file?.lfs?.oid) return { release: folder, sha256: file.lfs.oid };
  }
  throw new Error("No release folder with " + DATASET_FILE + " at revision " + revision);
}

async function download(revision: string, release: string, expectedSha256: string): Promise<Buffer> {
  const cached = join(CACHE_DIR, expectedSha256 + ".jsonl.gz");
  if (existsSync(cached)) return readFileSync(cached);
  const url = HF + "/datasets/" + DATASET_REPO + "/resolve/" + revision + "/" + release + "/" + DATASET_FILE;
  const response = await fetch(url);
  if (!response.ok) throw new Error("GET " + url + " failed: " + response.status);
  const bytes = Buffer.from(await response.arrayBuffer());
  const actual = sha256(bytes);
  if (actual !== expectedSha256) throw new Error("SHA-256 mismatch for " + url + ": " + actual + " != " + expectedSha256);
  mkdirSync(CACHE_DIR, { recursive: true });
  writeFileSync(cached, bytes);
  return bytes;
}

function readPinned(outDir: string): PinnedDataset | null {
  const text = readExisting(join(outDir, MANIFEST_FILE));
  const dataset = text === null ? undefined : (JSON.parse(text) as { dataset?: PinnedDataset }).dataset;
  return dataset ? { repo: dataset.repo, revision: dataset.revision, release: dataset.release, file: dataset.file, sha256: dataset.sha256 } : null;
}

async function loadInput(args: Map<string, string | true>, pinned: PinnedDataset | null): Promise<DatasetInput> {
  const input = args.get("--input");
  const revisionArg = args.get("--revision");
  if (typeof input === "string") {
    const release = args.get("--release");
    if (typeof revisionArg !== "string" || typeof release !== "string") {
      throw new Error("--input needs --revision and --release labels");
    }
    const bytes = readFileSync(resolve(input));
    return { revision: revisionArg, release, sha256: sha256(bytes), bytes };
  }
  if (args.has("--latest") || typeof revisionArg === "string") {
    const revision =
      typeof revisionArg === "string"
        ? revisionArg
        : (await fetchJson<{ sha: string }>(HF + "/api/datasets/" + DATASET_REPO)).sha;
    const { release, sha256: fileSha } = await resolveRelease(revision);
    if (pinned && pinned.sha256 === fileSha) {
      console.log("Dataset file unchanged at " + revision + "; keeping pinned revision " + pinned.revision);
      return { revision: pinned.revision, release: pinned.release, sha256: fileSha, bytes: await download(pinned.revision, pinned.release, fileSha) };
    }
    return { revision, release, sha256: fileSha, bytes: await download(revision, release, fileSha) };
  }
  if (!pinned) throw new Error("No dataset revision pinned in the manifest; run with --latest or --revision <sha>");
  return { ...pinned, bytes: await download(pinned.revision, pinned.release, pinned.sha256) };
}

function parseArgs(argv: string[]): Map<string, string | true> {
  const args = new Map<string, string | true>();
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i] ?? "";
    if (flag === "--latest") args.set(flag, true);
    else if (["--input", "--revision", "--release", "--out", "--site", "--extension"].includes(flag) && argv[i + 1] !== undefined) {
      args.set(flag, argv[++i] as string);
    } else throw new Error("Unknown argument " + JSON.stringify(flag));
  }
  return args;
}

if (import.meta.main) {
  const args = parseArgs(process.argv.slice(2));
  const outArg = args.get("--out");
  const siteArg = args.get("--site");
  const outDir = typeof outArg === "string" ? resolve(outArg) : DEFAULT_OUT_DIR;
  const sitePath = typeof siteArg === "string" ? resolve(siteArg) : DEFAULT_SITE_PATH;
  const pinned = readPinned(outDir) ?? readPinned(DEFAULT_OUT_DIR);
  const input = await loadInput(args, pinned);
  const dataset: PinnedDataset = {
    repo: DATASET_REPO,
    revision: input.revision,
    release: input.release,
    file: input.release + "/" + DATASET_FILE,
    sha256: input.sha256,
  };
  const site = JSON.parse(readFileSync(sitePath, "utf8")) as SiteSubject[];
  const { contents, site: siteText, dropped } = convertEtak(dataset, parseRows(input.bytes), site);
  writeOutput(outDir, contents, sitePath, siteText);
  console.log("Converted " + dataset.file + " at " + dataset.revision + " into " + outDir + " and " + sitePath);
  for (const item of dropped) console.log("Removed from the site: " + item.id + " (" + item.reason + ")");

  // The extension bundles its own smaller copy of the site data; refresh it from the same revision.
  // Written by default only alongside the default site file, so runs with --site never touch the repo.
  const extensionArg = args.get("--extension");
  const extensionPath = typeof extensionArg === "string" ? resolve(extensionArg) : typeof siteArg === "string" ? null : DEFAULT_EXTENSION_PATH;
  if (extensionPath) {
    const extension = refreshExtensionSubjects(readJsonArray(extensionPath), JSON.parse(siteText) as Record<string, unknown>[]);
    const extensionText = formatExtensionSubjects(extension.subjects);
    if (readExisting(extensionPath) !== extensionText) writeFileSync(extensionPath, extensionText);
    console.log("Refreshed " + extensionPath + " from the same revision");
    for (const item of extension.dropped) {
      console.log("Removed from the extension: " + item.slug + (item.claim_id ? " claim " + item.claim_id : "") + " (" + item.reason + ")");
    }
  }
}
