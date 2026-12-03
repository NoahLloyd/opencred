import { describe, expect, it } from "bun:test";
import {
  QUOTE_CHECKER_VERSION,
  validateContribution,
  type Claim,
  type Contribution,
  type ContributionCheckResults,
  type Criteria,
  type Document,
  type EvidenceItemInput,
} from "@opencred/core";
import {
  ContributionVerifier,
  HostRateLimiter,
  InMemoryArchiveStore,
  InMemoryVerifierRecords,
  PageArchiver,
  PageFetcher,
  type SnapshotRequester,
  type WaybackSnapshotOutcome,
} from "../src/index.js";
import { FakeClock, FakeTransport, fakeResolver, readFixture, redirect } from "./helpers.js";

const NOW = "2026-12-03T12:00:00.000Z";
const KEYNOTE_TEXT = "Thank you all for coming.\nWe will ship two million units in 2025, and we will open 14 new markets.";

const base = {
  model: "gpt-5.4",
  harness: { name: "codex", version: "1.2.0" },
  method_version: "mv_0123456789abcdef",
  submitted_at: "2026-12-03T11:00:00Z",
  check_results: { status: "skipped" as const },
};

function evidence(url: string, quote: string, note: string): EvidenceItemInput {
  return { url, publisher: "Example News", published_at: { date: "2026-01-10", precision: "day" }, quote, note, independence: "independent" };
}

function research(evidenceItems: EvidenceItemInput[], extra: Record<string, unknown> = {}): Contribution {
  return {
    ...base,
    id: "ct_research_1",
    contributor: "researcher-1",
    kind: "research",
    payload: { claim_id: "c_1", criteria_id: "cr_1", evidence: evidenceItems },
    ...extra,
  } as Contribution;
}

const claim: Claim = {
  id: "c_1",
  person_id: "s_acme",
  document_id: "d_keynote",
  quote: "We will ship two million units in 2025",
  context: KEYNOTE_TEXT,
  quote_check: { verified: true, checker_version: QUOTE_CHECKER_VERSION, fuzzy_similarity: 1 },
  said_on: { date: "2024-11-02", precision: "day" },
  claim_type: "promise",
  proposition: "Acme will ship two million units in 2025.",
  due_date: { date: "2025", precision: "year" },
  stated_probability: null,
  hedging: null,
  topic: "Shipments",
  intake_kind: "document_extraction",
};

const criteria: Criteria = {
  id: "cr_1",
  claim_id: "c_1",
  grade_standards: { true: "2,000,000 or more", mostly_true: "1.9m+", mixed: "1.5m+", mostly_false: "1m+", false: "under 1m" },
  judge_at: "2025-12-31",
  evidence_needed: ["Acme's reported 2025 shipments"],
  submitted_at: "2026-12-01T00:00:00Z",
  reviews: [{ id: "rv_1", reviewer: "etak-labs", reviewer_slot: "etak-labs", decision: "accept", notes: "Clear.", submitted_at: "2026-12-02T00:00:00Z" }],
};

function pendingSnapshots() {
  let release: (outcome: WaybackSnapshotOutcome) => void = () => {};
  const gate = new Promise<WaybackSnapshotOutcome>((resolve) => (release = resolve));
  const requested: string[] = [];
  const requester: SnapshotRequester = {
    requestSnapshot: (url) => {
      requested.push(url);
      return gate;
    },
  };
  return { requester, requested, release: (o: WaybackSnapshotOutcome) => release(o) };
}

async function setup(options: { contributions?: Contribution[]; criteria?: Criteria[]; claims?: Claim[] } = {}) {
  const clock = new FakeClock(NOW);
  const transport = new FakeTransport({
    "https://news.example.com/acme-2025": { status: 200, headers: { "content-type": "text/html; charset=utf-8" }, body: await readFixture("article.html") },
    "https://example.org/annual": redirect("https://example.org/report.pdf", 301),
    "https://example.org/report.pdf": { status: 200, headers: { "content-type": "application/pdf" }, body: await readFixture("report.pdf") },
    "https://acme.example.com/keynote": { status: 200, headers: { "content-type": "text/plain" }, body: new TextEncoder().encode(KEYNOTE_TEXT) },
  });
  const dns = fakeResolver({
    "news.example.com": ["93.184.216.34"],
    "example.org": ["93.184.216.35"],
    "acme.example.com": ["93.184.216.36"],
    "intranet.example.com": ["10.20.30.40"],
  });
  const store = new InMemoryArchiveStore();
  const snapshots = pendingSnapshots();
  const archiver = new PageArchiver({
    fetcher: new PageFetcher({ transport: transport.send, resolveHost: dns.resolve, rateLimiter: new HostRateLimiter({ intervalMs: 1_000, clock }) }),
    store,
    snapshots: snapshots.requester,
    clock,
  });
  const keynoteSha = await store.putText(KEYNOTE_TEXT);
  const documents: Document[] = [
    { id: "d_keynote", url: "https://acme.example.com/keynote", title: "Keynote", published_at: null, text_sha256: keynoteSha, archive_url: null, added_by: "alice" },
    { id: "d_pending", url: "https://example.org/report.pdf", title: "Annual report", published_at: null, text_sha256: null, archive_url: null, archive_status: "pending", added_by: "etak" },
  ];
  const records = new InMemoryVerifierRecords({
    documents,
    claims: options.claims ?? [claim],
    criteria: options.criteria ?? [criteria],
    contributions: options.contributions ?? [],
  });
  return { verifier: new ContributionVerifier({ archiver, store, records, clock }), transport, snapshots, store };
}

/** Check results must be schema-valid wherever they are stored: embed them in a valid contribution. */
function expectSchemaValid(results: ContributionCheckResults) {
  const host = { ...research([evidence("https://news.example.com/acme-2025", "q", "n")]), check_results: results };
  const validation = validateContribution(host);
  expect(validation.errors).toEqual([]);
  expect(validation.valid).toBe(true);
}

describe("ContributionVerifier: research", () => {
  it("checks quotes against opencred's own archived text and notes against their quotes", async () => {
    const { verifier, transport } = await setup();
    const result = await verifier.verify(
      research([
        evidence("https://news.example.com/acme-2025", "it had shipped 1,808,581 units in 2025, short of its \u201Ctwo million\u201D target", "Acme shipped about 1.81 million units in 2025, short of its 2 million target."),
        evidence("https://example.org/annual", "Revenue rose to $5.2 billion as the international expansion continued across 14 markets.", "Revenue reached $5.2bn across 15 markets."),
      ]),
    );
    const checks = result.check_results;
    expect(checks.status).toBe("passed");
    expect(checks.schema_valid).toBe(true);
    expect(checks.checked_at).toBe(NOW);
    expect(checks.quote_checks!.map((q) => q.verified)).toEqual([true, true]);
    expect(checks.quote_checks!.every((q) => q.checker_version === QUOTE_CHECKER_VERSION && q.checked_at === NOW)).toBe(true);
    expect(checks.figure_checks!.map((f) => f.note_hidden)).toEqual([false, true]);
    expect(checks.figure_checks![1]!.unquoted_figures).toEqual(["15"]);
    expect(checks.criteria_before_evidence).toBe(true);
    expect(checks.judge_independent_of_claim).toBeNull();
    expect(checks.errors).toEqual(["payload.evidence[1].note: states figures its quote lacks (15); note hidden from judges"]);
    expectSchemaValid(checks);

    expect(result.contribution?.check_results).toEqual(checks);
    expect(validateContribution(result.contribution).valid).toBe(true);
    expect(result.quote_targets.map((t) => [t.path, t.url])).toEqual([
      ["payload.evidence[0].quote", "https://news.example.com/acme-2025"],
      ["payload.evidence[1].quote", "https://example.org/annual"],
    ]);
    expect(result.quote_targets.map((t) => t.text_sha256)).toEqual(result.archives.map((a) => a.record.text_sha256));
    expect(result.archives.find((a) => a.record.url === "https://example.org/annual")?.record.final_url).toBe("https://example.org/report.pdf");
    expect(transport.requests.map((r) => r.url.href).sort()).toEqual(["https://example.org/annual", "https://example.org/report.pdf", "https://news.example.com/acme-2025"]);
  });

  it("drops unverified quotes and pages it may not fetch, and passes on the verified rest", async () => {
    const { verifier } = await setup();
    const result = await verifier.verify(
      research([
        evidence("https://news.example.com/acme-2025", "Acme said it shipped 2 million units", "Acme said it shipped 2 million units."),
        evidence("http://intranet.example.com/x", "Anything at all", "Internal page."),
        evidence("https://news.example.com/acme-2025", "Shipments resume in March.", "Shipments restart in March."),
      ]),
    );
    const checks = result.check_results;
    expect(checks.status).toBe("passed");
    expect(checks.quote_checks!.map((q) => q.verified)).toEqual([false, false, true]);
    expect(checks.quote_checks![0]!.fuzzy_similarity).toBeGreaterThan(0);
    expect(checks.quote_checks![0]!.fuzzy_similarity).toBeLessThan(1);
    expect(checks.quote_checks![1]).toEqual({ verified: false, checker_version: QUOTE_CHECKER_VERSION, fuzzy_similarity: null, match_start: null, match_end: null, checked_at: NOW });
    expect(checks.errors![0]).toStartWith("payload.evidence[0].quote: not found word for word in opencred's archived text of https://news.example.com/acme-2025");
    expect(checks.errors![1]).toContain("payload.evidence[1].quote: not checked, could not archive http://intranet.example.com/x: blocked_address");
    expect(result.quote_targets[1]).toEqual({ path: "payload.evidence[1].quote", url: "http://intranet.example.com/x", archive_record_id: null, text_sha256: null });
    expect(result.archives).toHaveLength(1);
    expectSchemaValid(checks);
  });

  it("fails a contribution none of whose quotes verify", async () => {
    const { verifier } = await setup();
    const result = await verifier.verify(research([evidence("https://news.example.com/acme-2025", "Acme beat its target", "Acme beat its target.")]));
    expect(result.check_results.status).toBe("failed");
    expect(result.check_results.errors).toContain("no quote in the contribution verified");
  });

  it("fails research submitted before its claim's criteria were reviewed", async () => {
    const unreviewed = { ...criteria, reviews: [] };
    const { verifier } = await setup({ criteria: [unreviewed] });
    const result = await verifier.verify(research([evidence("https://news.example.com/acme-2025", "Shipments resume in March.", "Restart in March.")]));
    expect(result.check_results.status).toBe("failed");
    expect(result.check_results.criteria_before_evidence).toBe(false);
    expect(result.check_results.errors).toContain(`criteria before evidence: criteria cr_1 had not been accepted by the required reviewers before the research at ${base.submitted_at}`);
    expectSchemaValid(result.check_results);
  });

  it("ignores check results the contributor supplied", async () => {
    const { verifier } = await setup({ criteria: [] });
    const forged = research([evidence("https://news.example.com/acme-2025", "Shipments resume in March.", "Restart in March.")], {
      check_results: { status: "passed", schema_valid: true, criteria_before_evidence: true },
    });
    const result = await verifier.verify(forged);
    expect(result.check_results.status).toBe("failed");
    expect(result.check_results.criteria_before_evidence).toBe(false);
  });

  it("fetches a URL cited twice only once", async () => {
    const { verifier, transport } = await setup();
    await verifier.verify(
      research([
        evidence("https://news.example.com/acme-2025", "Shipments resume in March.", "Restart in March."),
        evidence("https://news.example.com/acme-2025", "Margin: 48.7%", "Margin of 48.7%."),
      ]),
    );
    expect(transport.requests).toHaveLength(1);
  });

  it("does not wait for the Wayback snapshot, which is recorded when it lands", async () => {
    const { verifier, snapshots, store } = await setup();
    const result = await verifier.verify(research([evidence("https://news.example.com/acme-2025", "Shipments resume in March.", "Restart in March.")]));
    expect(result.check_results.status).toBe("passed");
    expect(snapshots.requested).toEqual(["https://news.example.com/acme-2025"]);
    expect(result.archives[0]!.record.snapshot.status).toBe("pending");
    snapshots.release({ status: "saved", archive_url: "https://web.archive.org/web/20261203120000/https://news.example.com/acme-2025" });
    const settled = await result.archives[0]!.snapshot;
    expect(settled.snapshot).toMatchObject({ status: "saved", archive_url: "https://web.archive.org/web/20261203120000/https://news.example.com/acme-2025" });
    expect((await store.getRecord(settled.id))?.snapshot.status).toBe("saved");
  });
});

describe("ContributionVerifier: schema", () => {
  it("fails contributions that do not match the schema, with schema-valid results", async () => {
    const { verifier, transport } = await setup();
    const missingModel = research([evidence("https://news.example.com/acme-2025", "Shipments resume in March.", "Restart.")]) as unknown as Record<string, unknown>;
    delete missingModel.model;
    for (const input of [missingModel, { ...research([]), extra: 1 }, "not an object", null, [research([])]]) {
      const result = await verifier.verify(input);
      expect(result.check_results.status).toBe("failed");
      expect(result.check_results.schema_valid).toBe(false);
      expect(result.check_results.errors!.length).toBeGreaterThan(0);
      expect(result.check_results.errors!.every((e) => e.startsWith("schema: "))).toBe(true);
      expect(result.contribution).toBeNull();
      expectSchemaValid(result.check_results);
    }
    expect(transport.requests).toHaveLength(0);
  });

  it("refuses an evidence quote over 60 words before fetching anything", async () => {
    const { verifier, transport } = await setup();
    const long = Array.from({ length: 61 }, (_, i) => `word${i}`).join(" ");
    const result = await verifier.verify(research([evidence("https://news.example.com/acme-2025", long, "Long.")]));
    expect(result.check_results.schema_valid).toBe(false);
    expect(transport.requests).toHaveLength(0);
  });
});

describe("ContributionVerifier: extraction and sources", () => {
  function extraction(documentId: string, quotes: string[], documentUrl?: string): Contribution {
    return {
      ...base,
      id: "ct_extract_1",
      contributor: "extractor-1",
      kind: "extraction",
      payload: {
        person_id: "s_acme",
        document_id: documentId,
        ...(documentUrl ? { document_url: documentUrl } : {}),
        intake_kind: "document_extraction",
        claims: quotes.map((quote) => ({
          quote,
          said_on: null,
          claim_type: "promise" as const,
          proposition: quote,
          due_date: null,
          stated_probability: null,
          hedging: null,
          topic: "Shipments",
        })),
      },
    };
  }

  it("checks claim quotes against the stored document text without fetching", async () => {
    const { verifier, transport, store } = await setup();
    const result = await verifier.verify(extraction("d_keynote", ["\u201CWe will ship two million units in 2025\u201D", "We will open 15 new markets"]));
    expect(result.check_results.status).toBe("passed");
    expect(result.check_results.quote_checks!.map((q) => q.verified)).toEqual([true, false]);
    expect(result.quote_targets[0]).toEqual({ path: "payload.claims[0].quote", url: "https://acme.example.com/keynote", archive_record_id: null, text_sha256: await store.putText(KEYNOTE_TEXT) });
    expect(result.check_results.figure_checks).toEqual([]);
    expect(transport.requests).toHaveLength(0);
    expectSchemaValid(result.check_results);
  });

  it("archives a new document from its document_url", async () => {
    const { verifier, transport } = await setup();
    const result = await verifier.verify(extraction("d_new", ["Revenue rose to $5.2 billion"], "https://example.org/report.pdf"));
    expect(result.check_results.status).toBe("passed");
    expect(result.archives[0]!.record.format).toBe("pdf");
    expect(transport.requests).toHaveLength(1);
  });

  it("archives a pending document from its own URL", async () => {
    const { verifier, transport } = await setup();
    const result = await verifier.verify(extraction("d_pending", ["We expect revenue growth of 10-12% next year."], "https://example.com/ignored"));
    expect(result.check_results.status).toBe("passed");
    expect(result.quote_targets[0]!.url).toBe("https://example.org/report.pdf");
    expect(transport.requests.map((r) => r.url.href)).toEqual(["https://example.org/report.pdf"]);
  });

  it("fails claims from a document opencred cannot find", async () => {
    const { verifier } = await setup();
    const result = await verifier.verify(extraction("d_unknown", ["Anything"]));
    expect(result.check_results.status).toBe("failed");
    expect(result.check_results.errors![0]).toBe("payload.claims[0].quote: not checked, document d_unknown is not archived and the contribution gives no document_url");
  });

  it("checks each source's sample quote against the fetched source", async () => {
    const { verifier } = await setup();
    const source: Contribution = {
      ...base,
      id: "ct_source_1",
      contributor: "alice",
      kind: "source",
      payload: {
        person_id: "s_acme",
        sources: [
          { url: "https://news.example.com/acme-2025", sample_quote: "We didn't hit the goal, but demand is strong" },
          { url: "https://example.org/report.pdf", sample_quote: "We expect revenue growth of 10-12% next year." },
        ],
      },
    };
    const result = await verifier.verify(source);
    expect(result.check_results.status).toBe("passed");
    expect(result.check_results.quote_checks!.map((q) => q.verified)).toEqual([true, true]);
    expect(result.quote_targets.map((t) => t.path)).toEqual(["payload.sources[0].sample_quote", "payload.sources[1].sample_quote"]);
  });
});

describe("ContributionVerifier: verdicts and other kinds", () => {
  function verdict(contributor: string, claimId = "c_1"): Contribution {
    return {
      ...base,
      id: "ct_verdict_1",
      contributor,
      kind: "verdict",
      payload: { claim_id: claimId, criteria_id: "cr_1", grade: "mostly_false", on_time: false, rationale: "1.81m of 2m shipped.", evidence_used: ["e_1"], evidence_basis: "independent" },
    };
  }
  const prior: Contribution[] = [
    { ...research([evidence("https://news.example.com/acme-2025", "Shipments resume in March.", "Restart.")]), id: "ct_r_old", contributor: "researcher-1" } as Contribution,
    {
      ...base,
      id: "ct_e_old",
      contributor: "extractor-1",
      kind: "extraction",
      payload: { person_id: "s_acme", document_id: "d_keynote", intake_kind: "document_extraction", claims: [] },
    },
  ];

  it("passes an independent judge and fails one who extracted or researched the claim", async () => {
    const { verifier } = await setup({ contributions: prior });
    const independent = await verifier.verify(verdict("judge-1"));
    expect(independent.check_results).toMatchObject({ status: "passed", judge_independent_of_claim: true, criteria_before_evidence: null, quote_checks: [] });
    expectSchemaValid(independent.check_results);

    for (const judge of ["researcher-1", "extractor-1"]) {
      const result = await verifier.verify(verdict(judge));
      expect(result.check_results.status).toBe("failed");
      expect(result.check_results.judge_independent_of_claim).toBe(false);
      expect(result.check_results.errors![0]).toStartWith(`judge independence: judge ${judge}`);
    }
  });

  it("fails a verdict on an unknown claim", async () => {
    const { verifier } = await setup();
    const result = await verifier.verify(verdict("judge-1", "c_missing"));
    expect(result.check_results.status).toBe("failed");
    expect(result.check_results.errors).toEqual(["judge independence: claim c_missing not found"]);
  });

  it("passes criteria and criteria reviews on the schema check alone", async () => {
    const { verifier, transport } = await setup();
    const result = await verifier.verify({
      ...base,
      id: "ct_criteria_1",
      contributor: "writer-1",
      kind: "criteria",
      payload: { claim_id: "c_1", grade_standards: criteria.grade_standards, judge_at: "2025-12-31", evidence_needed: ["Shipment figures"] },
    });
    expect(result.check_results).toEqual({
      status: "passed",
      checked_at: NOW,
      schema_valid: true,
      quote_checks: [],
      figure_checks: [],
      criteria_before_evidence: null,
      judge_independent_of_claim: null,
      errors: [],
    });
    expect(transport.requests).toHaveLength(0);
  });
});
