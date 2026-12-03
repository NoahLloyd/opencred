/**
 * Converts the Etak Labs records Noah imported into web/src/data/subjects.json (read-only input)
 * into @opencred/core records under data/etak/. Deterministic: the same input always produces
 * byte-identical output. Every record is validated against packages/core/schemas before writing.
 *
 * Run from the repo root: bun packages/core/scripts/convert-etak.ts [outDir]
 * Mapping rules and known losses: docs/decisions.md ("Etak record conversion").
 */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type {
  Claim,
  ClaimType,
  Criteria,
  CriteriaGradeStandards,
  DateWithPrecision,
  Document,
  GradedVerdict,
  OriginMarker,
  Person,
  SubjectGroup,
  SubjectKind,
  Verdict,
} from "../src/generated/types.js";
import { assertValidRecord } from "../src/validate.js";

interface EtakEvidence {
  title: string;
  url: string;
  published: string | null;
}

interface EtakClaim {
  id: string;
  type: ClaimType;
  outcome: GradedVerdict;
  quote: string;
  proposition: string;
  said_on: string | null;
  source_title: string;
  source_url: string;
  rationale: string;
  resolution_criteria: string;
  judges_disagree: boolean;
  disagreement_note: string | null;
  quote_verified: boolean;
  evidence: EtakEvidence[];
}

interface EtakSubject {
  id: string;
  slug: string;
  name: string;
  kind: SubjectKind;
  role: string;
  group: SubjectGroup;
  description: string;
  avatar: string | null;
  x_handle: string | null;
  linkedin_slug: string | null;
  score: number;
  interval_80: [number, number];
  confidence: string;
  n_resolved: number;
  n_total_claims: number;
  sub_scores: Record<string, unknown>;
  report_id: string;
  generated_at: string;
  etak_url: string;
  claims: EtakClaim[];
}

const UNKNOWN = "unknown";
const NOT_CHECKED_VERSION = "not_checked";

const ETAK_CLAIM_TYPES: ReadonlySet<string> = new Set(["factual", "prediction", "promise"]);
const ETAK_OUTCOMES: ReadonlySet<string> = new Set(["true", "mostly_true", "mixed", "mostly_false", "false"]);
const GRADE_KEYS = ["true", "mostly_true", "mixed", "mostly_false", "false"] as const;
const GRADE_LABEL_RE =
  /(?:^|(?<=[.!?;)"\u201d\u2019]\s))(true|mostly true|mixed|mostly false|false)(?=\s*:\s| if\b| when\b| \()/gi;

const thisDir = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(thisDir, "../../..");
const INPUT_PATH = join(REPO_ROOT, "web/src/data/subjects.json");
const DEFAULT_OUT_DIR = join(REPO_ROOT, "data/etak");

function sha256(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

function byId<T extends { id: string }>(a: T, b: T): number {
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function hexOf(etakId: string, prefix: string): string {
  if (!etakId.startsWith(prefix)) throw new Error("Unexpected Etak id " + etakId + ", expected prefix " + prefix);
  return etakId.slice(prefix.length);
}

function parseEtakDate(value: string | null): DateWithPrecision | null {
  if (value === null) return null;
  if (/^\d{4}$/.test(value)) return { date: value, precision: "year" };
  if (/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) return { date: value, precision: "month" };
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return { date: value, precision: "day" };
  throw new Error("Unrecognised Etak date " + JSON.stringify(value));
}

function documentId(url: string): string {
  return "d_" + sha256(url).slice(0, 12);
}

function parseGradeStandards(text: string): { standards: CriteriaGradeStandards; missing: string[] } {
  const matches = [...text.matchAll(GRADE_LABEL_RE)];
  const found = new Map<string, string>();
  matches.forEach((match, i) => {
    const key = (match[1] ?? "").toLowerCase().replace(" ", "_");
    if (found.has(key)) throw new Error("Duplicate grade label " + key + " in criteria: " + text);
    const end = matches[i + 1]?.index ?? text.length;
    found.set(key, text.slice(match.index, end).trim());
  });
  const missing = GRADE_KEYS.filter((key) => !found.has(key));
  const standards = Object.fromEntries(GRADE_KEYS.map((key) => [key, found.get(key) ?? UNKNOWN]));
  return { standards: standards as unknown as CriteriaGradeStandards, missing };
}

function convertEtak(inputText: string): Map<string, string> {
  const subjects = JSON.parse(inputText) as EtakSubject[];
  const persons: Person[] = [];
  const claims: Claim[] = [];
  const criteria: Criteria[] = [];
  const verdicts: Verdict[] = [];
  const sources = new Map<string, { document_id: string; url: string; title: string; person_ids: string[] }>();
  const etakPersons: Record<string, unknown>[] = [];
  const etakClaims: Record<string, unknown>[] = [];
  const unmappedClaims: { id: string; reason: string }[] = [];
  const missingGrades: Record<string, number> = {};
  let criteriaWithoutAnyGrade = 0;

  for (const subject of subjects) {
    const origin = (sourceId: string): OriginMarker => ({
      source: "etak",
      source_id: sourceId,
      source_url: subject.etak_url,
      imported_at: null,
    });

    persons.push(
      assertValidRecord("person", {
        id: subject.id,
        slug: subject.slug,
        name: subject.name,
        kind: subject.kind,
        public_links: { x_handle: subject.x_handle, linkedin_slug: subject.linkedin_slug },
        role: subject.role,
        group: subject.group,
        description: subject.description,
        avatar: subject.avatar,
        added_by: "etak",
        origin: origin(subject.id),
      })
    );
    etakPersons.push({
      id: subject.id,
      report_id: subject.report_id,
      generated_at: subject.generated_at,
      etak_url: subject.etak_url,
      score: subject.score,
      interval_80: subject.interval_80,
      confidence: subject.confidence,
      n_resolved: subject.n_resolved,
      n_total_claims: subject.n_total_claims,
      n_claims_in_export: subject.claims.length,
      sub_scores: subject.sub_scores,
    });

    for (const etak of subject.claims) {
      if (!ETAK_CLAIM_TYPES.has(etak.type)) {
        unmappedClaims.push({ id: etak.id, reason: "unknown Etak claim type " + JSON.stringify(etak.type) });
        continue;
      }
      if (!ETAK_OUTCOMES.has(etak.outcome)) {
        unmappedClaims.push({ id: etak.id, reason: "unknown Etak outcome " + JSON.stringify(etak.outcome) });
        continue;
      }
      const hex = hexOf(etak.id, "c_");
      const docId = documentId(etak.source_url);
      const source = sources.get(docId);
      if (source && (source.url !== etak.source_url || source.title !== etak.source_title)) {
        throw new Error("Document id collision or conflicting title for " + etak.source_url);
      }
      if (source) {
        if (!source.person_ids.includes(subject.id)) source.person_ids.push(subject.id);
      } else {
        sources.set(docId, { document_id: docId, url: etak.source_url, title: etak.source_title, person_ids: [subject.id] });
      }

      claims.push(
        assertValidRecord("claim", {
          id: etak.id,
          person_id: subject.id,
          document_id: docId,
          quote: etak.quote,
          context: "",
          quote_check: { verified: false, checker_version: NOT_CHECKED_VERSION, fuzzy_similarity: null },
          said_on: parseEtakDate(etak.said_on),
          claim_type: etak.type,
          proposition: etak.proposition,
          due_date: null,
          stated_probability: null,
          hedging: null,
          topic: UNKNOWN,
          intake_kind: "document_extraction",
          origin: origin(etak.id),
        })
      );

      const { standards, missing } = parseGradeStandards(etak.resolution_criteria);
      for (const key of missing) missingGrades[key] = (missingGrades[key] ?? 0) + 1;
      if (missing.length === GRADE_KEYS.length) criteriaWithoutAnyGrade += 1;
      criteria.push(
        assertValidRecord("criteria", {
          id: "cr_" + hex,
          claim_id: etak.id,
          grade_standards: standards,
          judge_at: subject.generated_at.slice(0, 10),
          evidence_needed: [UNKNOWN],
          submitted_at: subject.generated_at,
          reviews: [],
          summary: etak.resolution_criteria,
          origin: origin(etak.id),
        })
      );

      verdicts.push(
        assertValidRecord("verdict", {
          id: "v_" + hex,
          claim_id: etak.id,
          criteria_id: "cr_" + hex,
          grade: etak.outcome,
          on_time: null,
          rationale: etak.rationale,
          evidence_used: [],
          evidence_basis: "none",
          origin: origin(etak.id),
        })
      );

      etakClaims.push({
        id: etak.id,
        quote_verified: etak.quote_verified,
        judges_disagree: etak.judges_disagree,
        disagreement_note: etak.disagreement_note,
        evidence: etak.evidence.map((item, i) => ({
          rationale_ref: "E" + (i + 1),
          title: item.title,
          url: item.url,
          published: parseEtakDate(item.published),
        })),
      });
    }
  }

  const ids = [
    ...[...persons, ...claims, ...criteria, ...verdicts].map((r) => r.id),
    ...[...sources.values()].map((s) => s.document_id),
  ];
  if (new Set(ids).size !== ids.length) throw new Error("Duplicate record id in Etak conversion output");

  for (const list of [persons, claims, criteria, verdicts, etakPersons as { id: string }[], etakClaims as { id: string }[]]) {
    list.sort(byId);
  }
  const documents: Document[] = [...sources.values()]
    .map((s) =>
      assertValidRecord("document", {
        id: s.document_id,
        url: s.url,
        title: s.title,
        published_at: null,
        text_sha256: null,
        archive_url: null,
        archive_status: "pending",
        added_by: "etak",
        person_ids: [...s.person_ids].sort(),
        extraction_complete: false,
        origin: { source: "etak", source_id: null, source_url: null, imported_at: null },
      })
    )
    .sort(byId);
  const evidenceLinks = etakClaims.reduce((n, c) => n + (c.evidence as unknown[]).length, 0);

  const manifest = {
    source: "etak",
    input: { path: "web/src/data/subjects.json", sha256: sha256(inputText) },
    script: "packages/core/scripts/convert-etak.ts",
    records: {
      person: persons.length,
      document: documents.length,
      claim: claims.length,
      criteria: criteria.length,
      evidence_item: 0,
      verdict: verdicts.length,
    },
    not_mapped: {
      evidence_items: {
        count: evidenceLinks,
        reason:
          "EvidenceItem requires a verbatim quote, note, publisher and independence; Etak's export has only title, url and published date. Links are kept in etak-unmapped.json as research leads.",
      },
      claims: unmappedClaims,
    },
    criteria_grades_not_stated: Object.fromEntries(GRADE_KEYS.map((key) => [key, missingGrades[key] ?? 0])),
    criteria_without_any_parsed_grade: criteriaWithoutAnyGrade,
    etak_quote_verified_false: etakClaims.filter((c) => c.quote_verified === false).length,
    etak_judges_disagree: etakClaims.filter((c) => c.judges_disagree === true).length,
  };

  const json = (value: unknown) => JSON.stringify(value, null, 2) + "\n";
  return new Map([
    ["manifest.json", json(manifest)],
    ["persons.json", json(persons)],
    ["documents.json", json(documents)],
    ["claims.json", json(claims)],
    ["criteria.json", json(criteria)],
    ["verdicts.json", json(verdicts)],
    ["etak-unmapped.json", json({ persons: etakPersons, claims: etakClaims })],
  ]);
}

function writeEtakConversion(outDir: string): Map<string, string> {
  const files = convertEtak(readFileSync(INPUT_PATH, "utf8"));
  mkdirSync(outDir, { recursive: true });
  for (const [name, content] of files) writeFileSync(join(outDir, name), content);
  return files;
}

if (import.meta.main) {
  const outDir = resolve(process.argv[2] ?? DEFAULT_OUT_DIR);
  const files = writeEtakConversion(outDir);
  console.log("Wrote " + [...files.keys()].join(", ") + " to " + outDir);
  console.log(files.get("manifest.json"));
}
