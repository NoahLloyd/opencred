import { describe, expect, it } from "bun:test";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { checkQuote, validateRecord, VERDICT_GRADES, type Claim, type Document, type Person, type RecordSchemaName } from "../src/index.js";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const devSetPath = resolve(repoRoot, "data/known-outcomes/development.json");

interface KnownOutcomeRecord {
  set: string;
  claim: Claim;
  known_outcome: {
    grade: string;
    grader: string;
    grader_kind: string;
    grading_url: string;
    judgement_call: boolean;
    judgement_note: string | null;
    mapping_rule: string;
  };
}

interface DevSet {
  meta: {
    sets: Record<string, { grader_kind: string }>;
    composition: Record<string, number>;
    split: { development_records: number };
  };
  persons: Person[];
  documents: Document[];
  records: KnownOutcomeRecord[];
}

const devSet = JSON.parse(readFileSync(devSetPath, "utf8")) as DevSet;

function schemaErrors(name: RecordSchemaName, value: { id: string }): string[] {
  const result = validateRecord(name, value);
  return result.valid ? [] : result.errors.map((e) => name + " " + value.id + " " + e.path + ": " + e.message);
}

interface QuoteRecheck {
  checked: number;
  skipped: number;
  failures: string[];
}

/**
 * opencred's own archive of the set's documents, written by
 * packages/verifier/scripts/archive-known-outcomes.ts: per document, the hash of opencred's archived
 * text, or why it could not be archived (including formats opencred cannot read yet).
 */
interface ArchiveCheck {
  documents: { document_id: string; url: string; status: "archived" | "unreadable_format" | "not_archived"; opencred_text_sha256?: string; error?: string }[];
}

const archiveCheckPath = resolve(repoRoot, "data/known-outcomes/archive-check.json");
const archiveCheck = JSON.parse(readFileSync(archiveCheckPath, "utf8")) as ArchiveCheck;

/** Where archived text with this hash sits under root: the verifier's FileSystemArchiveStore layout, or the contribution API's record store layout. */
function archivedTextPath(root: string, sha: string): string | null {
  for (const path of [join(root, "texts", sha.slice(0, 2), sha + ".txt"), join(root, "archive", "texts", sha + ".txt")]) {
    if (existsSync(path)) return path;
  }
  return null;
}

/**
 * Re-runs the quote check for every record whose document text is already on disk under archiveRoot,
 * in the layout of @opencred/verifier's FileSystemArchiveStore (texts/<first two hex>/<sha256>.txt)
 * or of the contribution API's record store (archive/texts/<sha256>.txt, as under OPENCRED_DATA_DIR).
 * A document's text is used only when its SHA-256 equals the recorded text_sha256 or the hash of
 * opencred's own archived copy listed in archive-check.json. Never fetches: a record whose text is
 * absent is skipped.
 */
function recheckQuotes(
  records: readonly KnownOutcomeRecord[],
  documents: readonly Document[],
  archiveRoot: string | undefined,
  opencredHashes: ReadonlyMap<string, string> = new Map(),
): QuoteRecheck {
  const result: QuoteRecheck = { checked: 0, skipped: 0, failures: [] };
  const byId = new Map(documents.map((d) => [d.id, d]));
  for (const record of records) {
    const hashes = [byId.get(record.claim.document_id)?.text_sha256, opencredHashes.get(record.claim.document_id)].filter((h): h is string => !!h);
    let found: { path: string; sha: string } | null = null;
    for (const sha of hashes) {
      const path = archiveRoot ? archivedTextPath(archiveRoot, sha) : null;
      if (path) {
        found = { path, sha };
        break;
      }
    }
    if (!found) {
      result.skipped += 1;
      continue;
    }
    result.checked += 1;
    const text = readFileSync(found.path, "utf8");
    if (createHash("sha256").update(text, "utf8").digest("hex") !== found.sha) {
      result.failures.push(record.claim.id + ": archived text does not match text_sha256");
      continue;
    }
    if (!checkQuote(record.claim.quote, text).verified) result.failures.push(record.claim.id + ": quote not found in its document");
  }
  return result;
}

describe("known-outcome development set (data/known-outcomes/development.json)", () => {
  it("validates every person, document and claim against the core schemas", () => {
    const errors = [
      ...devSet.persons.flatMap((p) => schemaErrors("person", p)),
      ...devSet.documents.flatMap((d) => schemaErrors("document", d)),
      ...devSet.records.flatMap((r) => schemaErrors("claim", r.claim)),
    ];
    expect(errors).toEqual([]);
  });

  it("links every claim to a listed person and document, with unique ids", () => {
    const persons = new Set(devSet.persons.map((p) => p.id));
    const documents = new Set(devSet.documents.map((d) => d.id));
    const claims = devSet.records.map((r) => r.claim.id);
    expect(persons.size).toBe(devSet.persons.length);
    expect(documents.size).toBe(devSet.documents.length);
    expect(new Set(claims).size).toBe(claims.length);
    const broken = devSet.records.filter((r) => !persons.has(r.claim.person_id) || !documents.has(r.claim.document_id)).map((r) => r.claim.id);
    expect(broken).toEqual([]);
  });

  it("marks every claim as a known-outcome record with a verified quote", () => {
    const bad = devSet.records.filter((r) => r.claim.origin?.source !== "known_outcome_set" || r.claim.quote_check.verified !== true).map((r) => r.claim.id);
    expect(bad).toEqual([]);
  });

  it("gives every known outcome a grade on the scale, its set's grader kind and a judgement note exactly when flagged", () => {
    const problems: string[] = [];
    for (const { set, claim, known_outcome: outcome } of devSet.records) {
      const meta = devSet.meta.sets[set];
      if (!meta) problems.push(claim.id + ": unknown set " + set);
      else if (outcome.grader_kind !== meta.grader_kind) problems.push(claim.id + ": grader kind differs from its set");
      if (!(VERDICT_GRADES as readonly string[]).includes(outcome.grade)) problems.push(claim.id + ": grade " + outcome.grade);
      if (!["independent", "self"].includes(outcome.grader_kind)) problems.push(claim.id + ": grader kind " + outcome.grader_kind);
      if (!/^https?:\/\//.test(outcome.grading_url)) problems.push(claim.id + ": grading_url");
      if (!outcome.grader || !outcome.mapping_rule) problems.push(claim.id + ": grader or mapping rule missing");
      if (typeof outcome.judgement_call !== "boolean" || outcome.judgement_call !== Boolean(outcome.judgement_note)) problems.push(claim.id + ": judgement note");
    }
    expect(problems).toEqual([]);
  });

  it("matches the counts recorded in its meta", () => {
    const composition: Record<string, number> = {};
    for (const r of devSet.records) {
      const key = r.set + "/" + r.claim.claim_type + "/" + r.known_outcome.grade;
      composition[key] = (composition[key] ?? 0) + 1;
    }
    expect(composition).toEqual(devSet.meta.composition);
    expect(devSet.records.length).toBe(devSet.meta.split.development_records);
  });

  it("re-runs the quote check on quotes whose document text is available, without fetching", () => {
    const opencredHashes = new Map(
      archiveCheck.documents.filter((d) => d.opencred_text_sha256).map((d) => [d.document_id, d.opencred_text_sha256!] as const),
    );
    const root = process.env.OPENCRED_ARCHIVE_DIR ?? process.env.OPENCRED_DATA_DIR;
    const result = recheckQuotes(devSet.records, devSet.documents, root, opencredHashes);
    expect(result.failures).toEqual([]);
    expect(result.checked + result.skipped).toBe(devSet.records.length);
  });

  it("has an archive check covering every document once, with a reason for each document not archived", () => {
    expect(archiveCheck.documents.map((d) => d.document_id).sort()).toEqual(devSet.documents.map((d) => d.id).sort());
    for (const d of archiveCheck.documents) {
      expect(d.url).toBe(devSet.documents.find((doc) => doc.id === d.document_id)!.url);
      if (d.status === "archived") expect(d.opencred_text_sha256).toMatch(/^[0-9a-f]{64}$/);
      else expect(d.error).toBeTruthy();
    }
  });
});

describe("recheckQuotes", () => {
  const record = devSet.records[0]!;

  function withArchive(text: string, sha: string, run: (root: string) => void): void {
    const root = mkdtempSync(join(tmpdir(), "ko-archive-"));
    try {
      mkdirSync(join(root, "texts", sha.slice(0, 2)), { recursive: true });
      writeFileSync(join(root, "texts", sha.slice(0, 2), sha + ".txt"), text);
      run(root);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }

  function documentFor(sha: string): Document {
    return { ...devSet.documents.find((d) => d.id === record.claim.document_id)!, text_sha256: sha };
  }

  it("uses opencred's archived copy by its own hash, in the record store layout too", () => {
    const text = "Opencred's copy. " + record.claim.quote + " End.";
    const sha = createHash("sha256").update(text, "utf8").digest("hex");
    const root = mkdtempSync(join(tmpdir(), "ko-archive-"));
    try {
      mkdirSync(join(root, "archive", "texts"), { recursive: true });
      writeFileSync(join(root, "archive", "texts", sha + ".txt"), text);
      const document = documentFor("0".repeat(64));
      expect(recheckQuotes([record], [document], root)).toEqual({ checked: 0, skipped: 1, failures: [] });
      expect(recheckQuotes([record], [document], root, new Map([[document.id, sha]]))).toEqual({ checked: 1, skipped: 0, failures: [] });
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("checks a quote against archived text and skips records with no text", () => {
    const text = "Before. " + record.claim.quote + " After.";
    const sha = createHash("sha256").update(text, "utf8").digest("hex");
    withArchive(text, sha, (root) => {
      expect(recheckQuotes([record], [documentFor(sha)], root)).toEqual({ checked: 1, skipped: 0, failures: [] });
      expect(recheckQuotes([record], [documentFor("0".repeat(64))], root)).toEqual({ checked: 0, skipped: 1, failures: [] });
    });
  });

  it("fails a quote missing from its text and a text that does not match its hash", () => {
    const text = "This page does not contain the quote.";
    const sha = createHash("sha256").update(text, "utf8").digest("hex");
    withArchive(text, sha, (root) => {
      expect(recheckQuotes([record], [documentFor(sha)], root).failures).toEqual([record.claim.id + ": quote not found in its document"]);
    });
    const wrongSha = "f".repeat(64);
    withArchive(text, wrongSha, (root) => {
      expect(recheckQuotes([record], [documentFor(wrongSha)], root).failures).toEqual([record.claim.id + ": archived text does not match text_sha256"]);
    });
  });
});
