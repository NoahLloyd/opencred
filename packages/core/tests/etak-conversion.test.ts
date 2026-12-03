import { describe, expect, it } from "bun:test";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import {
  VERDICT_GRADES,
  countWords,
  scoreRanges,
  validateRecord,
  type CheckedClaim,
  type ClaimType,
  type RecordSchemaName,
  type ScoreRange,
  type VerdictGrade,
} from "../src/index.js";

const thisDir = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(thisDir, "../../..");
const scriptPath = resolve(thisDir, "../scripts/convert-etak.ts");
const committedDir = join(repoRoot, "data/etak");
const committedSite = join(repoRoot, "web/src/data/subjects.json");
const fixtureInput = join(thisDir, "fixtures/etak-dataset-sample.jsonl");
const fixtureSite = join(thisDir, "fixtures/etak-site-sample.json");
const SLOW = 120_000;

const RECORD_FILES: Record<string, RecordSchemaName> = {
  "persons.json.gz": "person",
  "documents.json.gz": "document",
  "claims.json.gz": "claim",
  "criteria.json.gz": "criteria",
  "evidence-items.json.gz": "evidence_item",
  "verdicts.json.gz": "verdict",
};

type Row = Record<string, unknown> & { id: string; origin: { source: string; source_id: string | null } };

interface Manifest {
  contributor: string;
  dataset: { revision: string; release: string; sha256: string };
  files: Record<string, { records: number; sha256: string }>;
  records: Record<string, number>;
  not_mapped: {
    claims: { items: { id: string }[] };
    evidence_items: { count: number; items: string[] };
  };
  site: { subjects: number; claims: number; subjects_not_displayed: string[] };
}

interface EtakRow {
  record: string;
  subject_id: string;
  claim_id?: string;
  claim_type?: string;
  outcome?: string;
  quote?: string;
  proposition?: string;
  rationale?: string | null;
  resolution_criteria?: string | null;
  judges_disagree?: boolean | null;
  source?: { url: string; title: string; outlet: string };
  evidence?: { url: string; quote: string; independent_of_subject: boolean }[];
}

interface SiteSubject {
  id: string;
  slug: string;
  role: string | null;
  group: string | null;
  avatar: string | null;
  x_handle: string | null;
  linkedin_slug: string | null;
  bluesky_handle?: string | null;
  score: number;
  interval_80: [number, number];
  confidence: string;
  n_resolved: number;
  sub_scores: Record<string, { score: number; interval_80: [number, number]; n_resolved: number; confidence: string }>;
  score_ranges: Record<string, { midpoint: number; range: [number, number]; confidence: string; inputs: ScoreRange["inputs"] }>;
  n_total_claims: number;
  claims: { id: string; quote: string; proposition: string; outcome: string; judges_disagree: boolean | null }[];
}

function readOutput(dir: string): Map<string, string> {
  const files = new Map<string, string>();
  for (const name of readdirSync(dir).sort()) {
    const bytes = readFileSync(join(dir, name));
    files.set(name, (name.endsWith(".gz") ? gunzipSync(bytes) : bytes).toString("utf8"));
  }
  return files;
}

function records(files: Map<string, string>, name: string): Row[] {
  return JSON.parse(files.get(name) ?? "[]") as Row[];
}

function runScript(args: string[]): string {
  const result = spawnSync(process.execPath, [scriptPath, ...args], { cwd: repoRoot, encoding: "utf8" });
  expect(result.stderr).toBe("");
  expect(result.status).toBe(0);
  return result.stdout;
}

function convertFixture(dir: string): string {
  if (!existsSync(join(dir, "subjects.json"))) copyFileSync(fixtureSite, join(dir, "subjects.json"));
  return runScript([
    "--input",
    fixtureInput,
    "--revision",
    "fixture-revision",
    "--release",
    "v-fixture",
    "--out",
    join(dir, "out"),
    "--site",
    join(dir, "subjects.json"),
  ]);
}

function withTempDirs<T>(count: number, fn: (dirs: string[]) => T): T {
  const dirs = Array.from({ length: count }, () => mkdtempSync(join(tmpdir(), "etak-")));
  try {
    return fn(dirs);
  } finally {
    for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
  }
}

function expectRecordsValid(files: Map<string, string>): void {
  for (const [file, schema] of Object.entries(RECORD_FILES)) {
    const list = records(files, file);
    expect(list.length).toBeGreaterThan(0);
    const failures = list.flatMap((record) => {
      const result = validateRecord(schema, record);
      return result.valid ? [] : [{ id: record.id, errors: result.errors }];
    });
    expect(failures).toEqual([]);
    for (const record of list) expect(record.origin.source).toBe("etak");
    if (schema === "person" || schema === "document") {
      for (const record of list) expect(record.added_by).toBe("Etak Labs");
    }
  }
}

function expectManifestMatches(files: Map<string, string>): Manifest {
  const manifest = JSON.parse(files.get("manifest.json") ?? "null") as Manifest;
  expect(manifest.contributor).toBe("Etak Labs");
  expect(Object.keys(manifest.files).sort()).toEqual([...files.keys()].filter((name) => name !== "manifest.json"));
  for (const [name, entry] of Object.entries(manifest.files)) {
    const content = files.get(name) ?? "";
    expect(createHash("sha256").update(content).digest("hex")).toBe(entry.sha256);
    expect((JSON.parse(content) as unknown[]).length).toBe(entry.records);
  }
  for (const [file, schema] of Object.entries(RECORD_FILES)) {
    expect(manifest.records[schema]).toBe(manifest.files[file]?.records ?? -1);
  }
  return manifest;
}

function expectLinked(files: Map<string, string>): void {
  const persons = new Set(records(files, "persons.json.gz").map((p) => p.id));
  const documents = new Map(records(files, "documents.json.gz").map((d) => [d.id, d]));
  const claims = new Map(records(files, "claims.json.gz").map((c) => [c.id, c]));
  const criteria = new Map(records(files, "criteria.json.gz").map((c) => [c.id, c]));
  const evidence = new Map(records(files, "evidence-items.json.gz").map((e) => [e.id, e]));
  for (const claim of claims.values()) {
    expect(persons.has(claim.person_id as string)).toBe(true);
    expect((documents.get(claim.document_id as string)?.person_ids as string[]).includes(claim.person_id as string)).toBe(true);
    expect((claim.quote_check as { verified: boolean }).verified).toBe(false);
  }
  expect(new Set(documents.keys())).toEqual(new Set([...claims.values()].map((c) => c.document_id as string)));
  for (const document of documents.values()) {
    expect(document.archive_status).toBe("pending");
    expect(document.text_sha256).toBeNull();
    expect(document.archive_url).toBeNull();
  }
  for (const record of criteria.values()) expect(claims.has(record.claim_id as string)).toBe(true);
  for (const item of evidence.values()) {
    expect(claims.has(item.claim_id as string)).toBe(true);
    expect((item.quote_check as { verified: boolean }).verified).toBe(false);
    expect(item.note).toBeUndefined();
  }
  for (const verdict of records(files, "verdicts.json.gz")) {
    expect(criteria.get(verdict.criteria_id as string)?.claim_id).toBe(verdict.claim_id);
    for (const id of verdict.evidence_used as string[]) expect(evidence.get(id)?.claim_id).toBe(verdict.claim_id);
  }
}

describe("Etak conversion of a dataset sample (tests/fixtures)", () => {
  it("writes identical output on every run, and a re-run over its own output changes nothing", () => {
    withTempDirs(2, ([a, b]) => {
      convertFixture(a as string);
      convertFixture(b as string);
      const outA = join(a as string, "out");
      const names = readdirSync(outA).sort();
      expect(readdirSync(join(b as string, "out")).sort()).toEqual(names);
      const before = names.map((name) => readFileSync(join(outA, name)));
      names.forEach((name, i) => expect(readFileSync(join(b as string, "out", name)).equals(before[i] as Buffer)).toBe(true));
      const siteA = readFileSync(join(a as string, "subjects.json"));
      expect(readFileSync(join(b as string, "subjects.json")).equals(siteA)).toBe(true);
      convertFixture(a as string);
      names.forEach((name, i) => expect(readFileSync(join(outA, name)).equals(before[i] as Buffer)).toBe(true));
      expect(readFileSync(join(a as string, "subjects.json")).equals(siteA)).toBe(true);
    });
  });

  it("maps the dataset as decided, keeps Etak text verbatim, and leaves checks to opencred", () => {
    withTempDirs(1, ([dir]) => {
      convertFixture(dir as string);
      const files = readOutput(join(dir as string, "out"));
      expectRecordsValid(files);
      expectLinked(files);
      const manifest = expectManifestMatches(files);
      expect(manifest.dataset.revision).toBe("fixture-revision");
      expect(manifest.dataset.sha256).toBe(createHash("sha256").update(readFileSync(fixtureInput)).digest("hex"));

      const rows = readFileSync(fixtureInput, "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line) as EtakRow);
      const etak = new Map(rows.filter((r) => r.record === "claim").map((r) => [r.claim_id as string, r]));
      const claims = new Map(records(files, "claims.json.gz").map((c) => [c.id, c]));
      const documents = new Map(records(files, "documents.json.gz").map((d) => [d.id, d]));
      const criteria = new Map(records(files, "criteria.json.gz").map((c) => [c.claim_id as string, c]));
      const verdicts = new Map(records(files, "verdicts.json.gz").map((v) => [v.claim_id as string, v]));
      const evidence = records(files, "evidence-items.json.gz");
      const etakClaims = new Map(records(files, "etak-claims.json.gz").map((c) => [c.id, c]));

      const leftOut = new Set(manifest.not_mapped.claims.items.map((item) => item.id));
      for (const [id, row] of etak) {
        const checkable = row.claim_type !== "not_checkable" && row.claim_type !== "citation";
        expect(leftOut.has(id)).toBe(checkable && (row.proposition ?? "").trim() === "");
        if (leftOut.has(id)) continue;
        const claim = claims.get(id);
        expect(claim?.quote).toBe(row.quote);
        expect(claim?.proposition).toBe(row.proposition);
        expect(claim?.person_id).toBe(row.subject_id);
        expect(claim?.claim_type).toBe(row.claim_type === "citation" ? "not_checkable" : row.claim_type);
        expect(etakClaims.get(id)?.claim_type).toBe(row.claim_type);
        expect(etakClaims.get(id)?.outcome).toBe(row.outcome);
        const document = documents.get(claim?.document_id as string);
        expect(document?.url).toBe(row.source?.url);
        expect(document?.title).toBe(row.source?.title);
        expect(document?.publisher).toBe(row.source?.outlet);
        expect(criteria.get(id)?.summary ?? null).toBe(row.resolution_criteria || null);
        const shouldHaveVerdict = (VERDICT_GRADES as readonly string[]).includes(row.outcome ?? "") && !!row.resolution_criteria;
        expect(verdicts.has(id)).toBe(shouldHaveVerdict);
        if (shouldHaveVerdict) {
          expect(verdicts.get(id)?.grade).toBe(row.outcome);
          expect(verdicts.get(id)?.rationale).toBe(row.rationale);
          expect(verdicts.get(id)?.evidence_basis).toBe("none");
        }
        const hex = id.slice(2);
        (row.evidence ?? []).forEach((item, i) => {
          const mapped = evidence.find((e) => e.id === "e_" + hex + "_" + (i + 1));
          const listed = manifest.not_mapped.evidence_items.items.includes(id + " E" + (i + 1));
          expect(mapped === undefined).toBe(listed);
          if (countWords(item.quote) > 60 || item.url.includes("[]")) expect(listed).toBe(true);
          if (listed) return;
          expect(mapped?.quote).toBe(item.quote);
          expect(mapped?.url).toBe(item.url);
          expect(mapped?.independence).toBe(item.independent_of_subject ? "independent" : "affiliated");
        });
      }
      expect(leftOut.size).toBeGreaterThan(0);
      expect([...etak.values()].some((r) => r.claim_type === "citation")).toBe(true);
      expect(evidence.some((e) => e.independence === "affiliated")).toBe(true);
      expect(manifest.not_mapped.evidence_items.count).toBeGreaterThan(1);
    });
  });

  it("refreshes only the claims picked for the site, keeping the site's own fields", () => {
    withTempDirs(1, ([dir]) => {
      const stdout = convertFixture(dir as string);
      const before = JSON.parse(readFileSync(fixtureSite, "utf8")) as SiteSubject[];
      const after = JSON.parse(readFileSync(join(dir as string, "subjects.json"), "utf8")) as SiteSubject[];
      const manifest = JSON.parse(readOutput(join(dir as string, "out")).get("manifest.json") ?? "null") as Manifest;
      const rows = readFileSync(fixtureInput, "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line) as EtakRow);
      const etak = new Map(rows.filter((r) => r.record === "claim").map((r) => [r.claim_id as string, r]));

      expect(after.map((s) => s.id)).toEqual(before.map((s) => s.id));
      const dropped = new Set(before.flatMap((s) => s.claims.map((c) => c.id)).filter((id) => !etak.has(id)));
      expect(dropped.size).toBeGreaterThan(0);
      for (const id of dropped) expect(stdout).toContain("Removed from the site: " + id);
      expect(after.flatMap((s) => s.claims).some((c) => c.judges_disagree === null)).toBe(true);
      const persons = new Map(records(readOutput(join(dir as string, "out")), "persons.json.gz").map((p) => [p.id, p]));
      for (const [i, subject] of after.entries()) {
        const old = before[i] as SiteSubject;
        for (const key of ["slug", "role", "group", "avatar", "x_handle", "linkedin_slug", "bluesky_handle"] as const) {
          expect(subject[key]).toEqual(old[key]);
        }
        const links = persons.get(subject.id)?.public_links as Record<string, unknown> | undefined;
        expect(links?.bluesky_handle).toEqual(old.bluesky_handle ?? null);
        expect(subject.claims.map((c) => c.id)).toEqual(old.claims.map((c) => c.id).filter((id) => !dropped.has(id)));
        expect(subject.n_total_claims).toBe(rows.filter((r) => r.record === "claim" && r.subject_id === subject.id).length);
        for (const claim of subject.claims) {
          const row = etak.get(claim.id);
          expect(claim.quote).toBe(row?.quote as string);
          expect(claim.outcome).toBe(row?.outcome as string);
          expect(claim.judges_disagree).toBe(row?.judges_disagree as boolean | null);
        }
      }
      expect(manifest.site.claims).toBe(after.reduce((n, s) => n + s.claims.length, 0));
      const shown = new Set(after.map((s) => s.id));
      const subjectsInInput = [...new Set(rows.filter((r) => r.record === "subject").map((r) => r.subject_id))];
      expect(manifest.site.subjects_not_displayed).toEqual(subjectsInInput.filter((id) => !shown.has(id)).sort());
    });
  });
});

describe("Committed Etak records (data/etak)", () => {
  const files = readOutput(committedDir);

  it("lists every committed file in the manifest with its record count and content hash", () => {
    const manifest = expectManifestMatches(files);
    expect(manifest.dataset.revision).toMatch(/^[0-9a-f]{40}$/);
    expect(manifest.dataset.sha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it(
    "validates every record against the core schemas, marks it as from Etak, and links records up",
    () => {
      expectRecordsValid(files);
      expectLinked(files);
    },
    SLOW
  );

  it("shows on the site only committed claims, with the same text, verdicts and scores", () => {
    const site = JSON.parse(readFileSync(committedSite, "utf8")) as SiteSubject[];
    const claims = new Map(records(files, "claims.json.gz").map((c) => [c.id, c]));
    const verdicts = new Map(records(files, "verdicts.json.gz").map((v) => [v.claim_id as string, v]));
    const checked = new Map<string, CheckedClaim[]>();
    for (const verdict of verdicts.values()) {
      const claim = claims.get(verdict.claim_id as string)!;
      const list = checked.get(claim.person_id as string) ?? [];
      list.push({ claim_type: claim.claim_type as ClaimType, grade: verdict.grade as VerdictGrade, verdicts: 1, model_families: [null], spot_checks_passed: 0 });
      checked.set(claim.person_id as string, list);
    }
    for (const subject of site) {
      // Site scores are opencred's score ranges over the committed imported verdicts: one verdict each, no spot checks.
      const ranges = scoreRanges(checked.get(subject.id) ?? []);
      const expected: SiteSubject["score_ranges"] = {};
      for (const [key, range] of [["overall", ranges.overall], ...Object.entries(ranges.by_type)] as [string, ScoreRange][]) {
        if (range.status === "scored") expected[key] = { midpoint: range.midpoint, range: range.range, confidence: range.confidence, inputs: range.inputs };
      }
      expect(subject.score_ranges).toEqual(expected);
      const overall = subject.score_ranges.overall!;
      expect([subject.score, subject.interval_80, subject.confidence, subject.n_resolved]).toEqual([
        overall.midpoint,
        overall.range,
        (ranges.overall as ScoreRange & { status: "scored" }).record_confidence,
        overall.inputs.n_resolved,
      ]);
      expect(Object.keys(subject.sub_scores).sort()).toEqual(Object.keys(expected).filter((key) => key !== "overall").sort());
      for (const [type, sub] of Object.entries(subject.sub_scores)) {
        const range = subject.score_ranges[type]!;
        expect(sub).toEqual({ score: range.midpoint, interval_80: range.range, n_resolved: range.inputs.n_resolved, confidence: (ranges.by_type[type as keyof typeof ranges.by_type] as ScoreRange & { status: "scored" }).record_confidence });
      }
      for (const range of Object.values(subject.score_ranges)) {
        expect(range.inputs.verdicts_per_claim).toEqual({ min: 1, median: 1, max: 1 });
        expect(range.inputs.model_families).toEqual({ distinct: [], per_claim: { min: 0, median: 0, max: 0 } });
        expect(range.inputs.spot_checks_passed).toBe(0);
        expect(range.confidence).toBe("low");
      }
      for (const shown of subject.claims) {
        const claim = claims.get(shown.id);
        expect(claim?.person_id).toBe(subject.id);
        expect(claim?.quote).toBe(shown.quote);
        expect(claim?.proposition).toBe(shown.proposition);
        expect(verdicts.get(shown.id)?.grade).toBe(shown.outcome);
      }
    }
  });

  const pinned = JSON.parse(files.get("manifest.json") ?? "null") as Manifest;
  const cached = existsSync(join(repoRoot, "node_modules/.cache/opencred-etak", pinned.dataset.sha256 + ".jsonl.gz"));
  it.skipIf(!cached)(
    "re-running the script on the pinned dataset revision reproduces the committed records and site data",
    () => {
      withTempDirs(1, ([dir]) => {
        copyFileSync(committedSite, join(dir as string, "subjects.json"));
        runScript(["--out", join(dir as string, "out"), "--site", join(dir as string, "subjects.json")]);
        expect(readOutput(join(dir as string, "out"))).toEqual(files);
        expect(readFileSync(join(dir as string, "subjects.json")).equals(readFileSync(committedSite))).toBe(true);
      });
    },
    SLOW
  );
});
