import { describe, expect, it } from "bun:test";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { validateRecord, type RecordSchemaName } from "../src/index.js";

const thisDir = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(thisDir, "../../..");
const scriptPath = resolve(thisDir, "../scripts/convert-etak.ts");
const committedDir = join(repoRoot, "data/etak");

const RECORD_FILES: Record<string, RecordSchemaName> = {
  "persons.json": "person",
  "documents.json": "document",
  "claims.json": "claim",
  "criteria.json": "criteria",
  "verdicts.json": "verdict",
};

type Row = Record<string, unknown> & { id: string; origin: { source: string; source_id: string } };

function readRecords(file: string): Row[] {
  return JSON.parse(readFileSync(join(committedDir, file), "utf8")) as Row[];
}

function runScript(outDir: string): void {
  const result = spawnSync(process.execPath, [scriptPath, outDir], { cwd: repoRoot, encoding: "utf8" });
  expect(result.stderr).toBe("");
  expect(result.status).toBe(0);
}

describe("Etak conversion (data/etak)", () => {
  it("re-running the script reproduces the committed output byte for byte", () => {
    const runA = mkdtempSync(join(tmpdir(), "etak-a-"));
    const runB = mkdtempSync(join(tmpdir(), "etak-b-"));
    try {
      runScript(runA);
      runScript(runB);
      const committed = readdirSync(committedDir).sort();
      expect(readdirSync(runA).sort()).toEqual(committed);
      expect(readdirSync(runB).sort()).toEqual(committed);
      for (const file of committed) {
        const expected = readFileSync(join(committedDir, file));
        expect(readFileSync(join(runA, file)).equals(expected)).toBe(true);
        expect(readFileSync(join(runB, file)).equals(expected)).toBe(true);
      }
    } finally {
      rmSync(runA, { recursive: true, force: true });
      rmSync(runB, { recursive: true, force: true });
    }
  });

  it("every output record validates against the core schemas and is marked as coming from Etak", () => {
    for (const [file, schema] of Object.entries(RECORD_FILES)) {
      const records = readRecords(file);
      expect(records.length).toBeGreaterThan(0);
      const failures = records.flatMap((record) => {
        const result = validateRecord(schema, record);
        return result.valid ? [] : [{ id: record.id, errors: result.errors }];
      });
      expect(failures).toEqual([]);
      for (const record of records) expect(record.origin.source).toBe("etak");
    }
  });

  it("keeps Etak text verbatim, links records, and leaves quote checks to opencred", () => {
    const subjects = JSON.parse(readFileSync(join(repoRoot, "web/src/data/subjects.json"), "utf8")) as {
      id: string;
      claims: {
        id: string;
        quote: string;
        proposition: string;
        rationale: string;
        resolution_criteria: string;
        outcome: string;
        source_url: string;
        source_title: string;
      }[];
    }[];
    const etakClaims = new Map(subjects.flatMap((s) => s.claims.map((c) => [c.id, { ...c, person_id: s.id }] as const)));
    const persons = new Set(readRecords("persons.json").map((p) => p.id));
    const documents = new Map(readRecords("documents.json").map((d) => [d.id, d]));
    const claims = new Map(readRecords("claims.json").map((c) => [c.id, c]));
    const criteria = new Map(readRecords("criteria.json").map((c) => [c.id, c]));
    const verdicts = readRecords("verdicts.json");
    const manifest = JSON.parse(readFileSync(join(committedDir, "manifest.json"), "utf8")) as {
      records: Record<string, number>;
    };

    expect(persons.size).toBe(subjects.length);
    expect(claims.size).toBe(etakClaims.size);
    expect(manifest.records).toEqual({
      person: persons.size,
      document: documents.size,
      claim: claims.size,
      criteria: criteria.size,
      evidence_item: 0,
      verdict: verdicts.length,
    });

    for (const claim of claims.values()) {
      const etak = etakClaims.get(claim.id);
      expect(etak).toBeDefined();
      expect(claim.quote).toBe(etak?.quote);
      expect(claim.proposition).toBe(etak?.proposition);
      expect(claim.person_id).toBe(etak?.person_id);
      expect(persons.has(claim.person_id as string)).toBe(true);
      const document = documents.get(claim.document_id as string);
      expect(document?.url).toBe(etak?.source_url);
      expect(document?.title).toBe(etak?.source_title);
      expect(document?.person_ids).toContain(claim.person_id);
      expect((claim.quote_check as { verified: boolean }).verified).toBe(false);
    }
    const referenced = new Set([...claims.values()].map((c) => c.document_id as string));
    expect(new Set(documents.keys())).toEqual(referenced);
    for (const document of documents.values()) {
      expect(document.archive_status).toBe("pending");
      expect(document.text_sha256).toBeNull();
      expect(document.archive_url).toBeNull();
      for (const personId of document.person_ids as string[]) expect(persons.has(personId)).toBe(true);
    }
    for (const record of criteria.values()) {
      expect(record.summary).toBe(etakClaims.get(record.claim_id as string)?.resolution_criteria);
    }
    for (const verdict of verdicts) {
      const etak = etakClaims.get(verdict.claim_id as string);
      expect(verdict.rationale).toBe(etak?.rationale);
      expect(verdict.grade).toBe(etak?.outcome);
      expect(criteria.get(verdict.criteria_id as string)?.claim_id).toBe(verdict.claim_id);
    }
  });
});
