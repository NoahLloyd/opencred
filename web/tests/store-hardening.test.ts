/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, unlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Document, Person } from "@opencred/core";
import { HostRateLimiter, PageArchiver, PageFetcher, type TransportRequest, type TransportResponse, type VerifierClock } from "@opencred/verifier";
import { afterFailedAttempt, DEFAULT_ARCHIVE_RETRY } from "../src/lib/contributions/archive-attempts";
import { RecordStoreArchiveStore } from "../src/lib/contributions/archive-store";
import { issueAgentKey } from "../src/lib/contributions/auth";
import { processPendingWork } from "../src/lib/contributions/cron";
import {
  handleContributionsGet,
  handleContributionsPost,
  handleCronGet,
  handleMaintainerFlagsGet,
  handleMcpRequest,
  handleWorkGet,
  MAX_BODY_BYTES,
} from "../src/lib/contributions/handlers";
import { MCP_MAX_BATCH_MESSAGES, MCP_MAX_TOOL_CALLS_PER_REQUEST } from "../src/lib/contributions/mcp";
import { reserveHourlySubmission } from "../src/lib/contributions/rate-limit";
import { readJsonRecords, unreadableRecords } from "../src/lib/contributions/records";
import type { SeedRecords } from "../src/lib/contributions/seed";
import type { ApiContext } from "../src/lib/contributions/service";
import { assembleState, loadState, readStoredRecords } from "../src/lib/contributions/state";
import { FileSystemRecordStore, MAX_OPEN_RECORD_FILES } from "../src/lib/contributions/store";

/*
 * Tests of what keeps the API standing on a large or damaged store: the in-memory state, bounded
 * file reads, unreadable records, request size limits, the hourly limit under parallel requests,
 * the cron job's retry back-off and the completion flag read under the current rule.
 */

const KEYNOTE = "https://news.example/keynote";
const GONE = "https://gone.example/page";
const FLAKY = "https://flaky.example/page";
const PAGES: Record<string, string> = {
  [KEYNOTE]: "<html><body><p>Thank you all for coming. We will ship two million units in 2025, and we will open 14 new markets.</p></body></html>",
  [FLAKY]: "<html><body><p>This page was away for a while and is now back, with enough words to be read as a page of text.</p></body></html>",
};

const ADA: Person = { id: "s_ada", slug: "ada-example", name: "Ada Example", kind: "person", public_links: {} };

function pendingDocument(id: string, url: string): Document {
  return {
    id,
    url,
    title: id,
    published_at: { date: "2024-03-01", precision: "day" },
    text_sha256: null,
    archive_url: null,
    archive_status: "pending",
    added_by: "etak",
    person_ids: ["s_ada"],
    extraction_complete: false,
  };
}

const PENDING_KEYNOTE = pendingDocument("d_keynote", KEYNOTE);
const SEED: SeedRecords = { persons: [ADA], documents: [PENDING_KEYNOTE], claims: [], criteria: [], verdicts: [] };
const META = { model: "claude-opus-5-5", harness: { name: "claude-code", version: "2.1.0" }, method_version: "mv_0123456789abcdef" };
const PROMISE = "We will ship two million units in 2025";
const MAINTAINER = { authorization: "Bearer maintainer-secret" };

/** A clock that moves one second on every reading and can be moved further by hand. */
class TestClock implements VerifierClock {
  time = Date.parse("2026-12-03T12:00:00.000Z");
  now(): Date {
    this.time += 1000;
    return new Date(this.time);
  }
  async sleep(ms: number): Promise<void> {
    this.time += ms;
  }
}

let dir: string;
let fetched: string[];
let down: Set<string>;
let keys: Map<string, string>;

function json(value: unknown): string {
  return JSON.stringify(value, null, 2) + "\n";
}

function makeContext(seed: SeedRecords = SEED): ApiContext & { clock: TestClock } {
  const store = new FileSystemRecordStore(dir);
  const archiveStore = new RecordStoreArchiveStore(store);
  const clock = new TestClock();
  const transport = async (request: TransportRequest): Promise<TransportResponse> => {
    fetched.push(request.url.href);
    const page = down.has(request.url.href) ? undefined : PAGES[request.url.href];
    if (page === undefined) return { status: 404, headers: {}, body: new Uint8Array() };
    return { status: 200, headers: { "content-type": "text/html; charset=utf-8" }, body: new TextEncoder().encode(page) };
  };
  const fetcher = new PageFetcher({ transport, resolveHost: async () => ["93.184.216.34"], rateLimiter: new HostRateLimiter({ intervalMs: 0, clock }) });
  let counter = 0;
  return {
    store,
    archiveStore,
    archiver: new PageArchiver({ fetcher, store: archiveStore, snapshots: null, clock }),
    seed: async () => seed,
    methodVersion: META.method_version,
    auditorKeys: new Map([["etak-labs", "auditor-secret"]]),
    maintainerKeys: new Map([["alex", "maintainer-secret"]]),
    github: null,
    clock,
    randomHex: (bytes) => (counter++).toString(16).padStart(bytes * 2, "0"),
    randomIndex: () => 0,
    waitUntil: () => {},
  };
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "opencred-hardening-"));
  fetched = [];
  down = new Set();
  keys = new Map();
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

async function keyFor(context: ApiContext, login: string): Promise<string> {
  const known = keys.get(login);
  if (known) return known;
  const issued = await issueAgentKey(
    context.store,
    { github_id: 1000 + keys.size, login },
    { now: new Date("2026-12-01T00:00:00Z"), randomHex: (bytes) => (keys.size + 1).toString(16).padStart(bytes * 2, "a"), auditorKeys: context.auditorKeys },
  );
  if (!issued.ok) throw new Error(issued.error);
  keys.set(login, issued.key);
  return issued.key;
}

async function submit(context: ApiContext, body: Record<string, unknown>) {
  const headers = { authorization: "Bearer " + (await keyFor(context, body.contributor as string)) };
  const request = new Request("http://localhost/api/contributions", { method: "POST", headers, body: JSON.stringify({ ...META, ...body }) });
  const response = await handleContributionsPost(request, context);
  return { status: response.status, body: (await response.json()) as any };
}

function extraction(contributor: string, intake_kind: "single_submission" | "document_extraction", quotes: string[]) {
  return {
    contributor,
    kind: "extraction",
    payload: {
      person_id: "s_ada",
      document_id: "d_keynote",
      intake_kind,
      claims: quotes.map((quote) => ({
        quote,
        said_on: { date: "2024-03-01", precision: "day" },
        claim_type: "promise",
        proposition: "Ada Example's company would ship two million units in 2025.",
        due_date: { date: "2025", precision: "year" },
        stated_probability: null,
        hedging: null,
        topic: "shipments",
      })),
    },
  };
}

async function getJson(response: Promise<Response> | Response) {
  const answer = await response;
  return { status: answer.status, body: (await answer.json()) as any };
}

const contributions = (context: ApiContext) => getJson(handleContributionsGet(new Request("http://localhost/api/contributions"), context));
const work = (context: ApiContext) => getJson(handleWorkGet(new Request("http://localhost/api/work"), context));
const flags = (context: ApiContext) => getJson(handleMaintainerFlagsGet(new Request("http://localhost/api/maintainer/flags", { headers: MAINTAINER }), context));
const cron = (context: ApiContext) => getJson(handleCronGet(new Request("http://localhost/api/cron", { headers: { authorization: "Bearer cron-secret" } }), context, "cron-secret"));

/** Writes a file straight into the store's directory, as another process or a maintainer's shell would: nothing in this process is told. */
function writeRaw(key: string, body: string): void {
  mkdirSync(join(dir, key, ".."), { recursive: true });
  writeFileSync(join(dir, key), body);
}

/** Replaces a file the way the store does (write beside it, then rename), again without telling this process. */
function replaceRaw(key: string, body: string): void {
  writeFileSync(join(dir, key + ".raw"), body);
  renameSync(join(dir, key + ".raw"), join(dir, key));
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe("state kept in memory", () => {
  it("equals a full read of the store after every write, and is not assembled again when nothing changed", async () => {
    const context = makeContext();
    const fullRead = async () => assembleState(SEED, await readStoredRecords(new FileSystemRecordStore(dir)));
    expect(await loadState(context.store, SEED)).toEqual(await fullRead());

    expect((await submit(context, extraction("alice", "single_submission", [PROMISE]))).status).toBe(201);
    expect(await loadState(context.store, SEED)).toEqual(await fullRead());
    expect((await submit(context, extraction("bob", "document_extraction", [PROMISE, "we will open 14 new markets"]))).status).toBe(201);
    const state = await loadState(context.store, SEED);
    expect(state).toEqual(await fullRead());
    expect(state.contributions).toHaveLength(2);
    expect(state.claims.size).toBeGreaterThanOrEqual(2);

    // Each request builds its own store object on the same directory; they share one state.
    expect(await loadState(new FileSystemRecordStore(dir), SEED)).toBe(state);
    expect(await loadState(context.store, SEED)).toBe(state);
    // Another seed is another state, and the first is not disturbed.
    const otherSeed: SeedRecords = { ...SEED, persons: [ADA, { ...ADA, id: "s_bo", slug: "bo", name: "Bo" }] };
    expect((await loadState(context.store, otherSeed)).persons.has("s_bo")).toBe(true);
    expect((await loadState(context.store, SEED)).persons.has("s_bo")).toBe(false);
  });

  it("sees a record replaced through another store object in this process at once, as the cron route replaces documents", async () => {
    const context = makeContext();
    expect((await loadState(context.store, SEED)).documents.get("d_keynote")?.title).toBe("d_keynote");
    await new FileSystemRecordStore(dir).write("documents/d_keynote.json", json({ ...PENDING_KEYNOTE, title: "Archived by cron" }));
    expect((await loadState(context.store, SEED)).documents.get("d_keynote")?.title).toBe("Archived by cron");
    await new FileSystemRecordStore(dir).write("documents/d_keynote.json", json({ ...PENDING_KEYNOTE, title: "Archived again" }));
    expect((await loadState(context.store, SEED)).documents.get("d_keynote")?.title).toBe("Archived again");
  });

  it("sees records added, replaced and removed by something outside this process", async () => {
    const context = makeContext();
    expect((await submit(context, extraction("alice", "single_submission", [PROMISE]))).status).toBe(201);
    const before = await loadState(context.store, SEED);
    expect(before.claims.size).toBe(1);

    const claimFile = readdirSync(join(dir, "claims"))[0]!;
    const claim = JSON.parse(readFileSync(join(dir, "claims", claimFile), "utf8"));
    writeRaw("claims/c_from_outside.json", json({ ...claim, id: "c_from_outside" }));
    const added = await loadState(context.store, SEED);
    expect(added.claims.has("c_from_outside")).toBe(true);
    expect(added).toEqual(assembleState(SEED, await readStoredRecords(context.store)));

    // A moment later, so the directory's modification time moves on from the one last seen.
    await pause(30);
    const stored = JSON.parse(readFileSync(join(dir, "documents/d_keynote.json"), "utf8"));
    replaceRaw("documents/d_keynote.json", json({ ...stored, title: "Edited by a maintainer" }));
    expect((await loadState(context.store, SEED)).documents.get("d_keynote")?.title).toBe("Edited by a maintainer");

    unlinkSync(join(dir, "claims/c_from_outside.json"));
    const removed = await loadState(context.store, SEED);
    expect(removed.claims.has("c_from_outside")).toBe(false);
    expect(removed).toEqual(assembleState(SEED, await readStoredRecords(context.store)));
  });

  it("leaves the shared state untouched when a submission is refused part-way", async () => {
    const context = makeContext();
    const before = await loadState(context.store, SEED);
    const refused = await submit(context, extraction("alice", "single_submission", ["words the page does not contain at all"]));
    expect(refused.body.contribution?.check_results.status ?? "failed").toBe("failed");
    const after = await loadState(context.store, SEED);
    expect(after.claims.size).toBe(0);
    expect(after.documents).toEqual(before.documents);
  });
});

describe("bounded file reads", () => {
  it.skipIf(!Bun.which("node"))("reads thousands of records under Node with few file descriptors allowed", async () => {
    const records = 4000;
    mkdirSync(join(dir, "contributions"), { recursive: true });
    for (let i = 0; i < records; i++) writeFileSync(join(dir, "contributions", "ct_" + String(i).padStart(5, "0") + ".json"), json({ n: i, filler: "x".repeat(200) }));

    // The store as Node runs it in production: bundled, then run with a descriptor limit far below the number of records.
    const build = mkdtempSync(join(tmpdir(), "opencred-node-read-"));
    try {
      const entry = join(build, "read-all.ts");
      writeFileSync(
        entry,
        [
          "import { FileSystemRecordStore } from " + JSON.stringify(join(import.meta.dir, "../src/lib/contributions/store.ts")) + ";",
          "import { readJsonRecords } from " + JSON.stringify(join(import.meta.dir, "../src/lib/contributions/records.ts")) + ";",
          "const store = new FileSystemRecordStore(process.argv[2]);",
          "const records = await readJsonRecords(store, 'contributions/');",
          "console.log(JSON.stringify({ count: records.length }));",
        ].join("\n"),
      );
      const built = await Bun.build({ entrypoints: [entry], target: "node", format: "esm", outdir: build, naming: "read-all.mjs" });
      expect(built.success).toBe(true);
      const limit = MAX_OPEN_RECORD_FILES + 64;
      const run = Bun.spawnSync(["sh", "-c", 'ulimit -n "$0" && exec node "$1" "$2"', String(limit), join(build, "read-all.mjs"), dir]);
      expect(run.stderr.toString()).toBe("");
      expect(run.exitCode).toBe(0);
      expect(JSON.parse(run.stdout.toString())).toEqual({ count: records });
    } finally {
      rmSync(build, { recursive: true, force: true });
    }
  }, 60_000);
});

describe("unreadable records", () => {
  it("skips records that do not parse, on every route, and lists them for maintainers until they are repaired", async () => {
    const context = makeContext();
    expect((await submit(context, extraction("alice", "single_submission", [PROMISE]))).status).toBe(201);

    writeRaw("contributions/ct_cut_short.json", '{"contribution": {"id": "ct_cut_short", "kind": "extr');
    writeRaw("claims/c_empty.json", "");
    writeRaw("documents/d_array.json", "[]");
    writeRaw("disputes/c_not_json.json", "not json at all");
    writeRaw("spot-checks/tasks/t_wrong_shape.json", "{}");

    const list = await contributions(context);
    expect(list.status).toBe(200);
    expect(list.body.total).toBe(1);
    expect((await work(context)).status).toBe(200);
    const state = await loadState(context.store, SEED);
    expect(state.contributions).toHaveLength(1);
    expect(state.claims.size).toBe(1);
    expect(state.documents.has("d_array")).toBe(false);

    const ran = await cron(context);
    expect(ran.status).toBe(200);
    expect(ran.body.unreadable_records).toBe(5);

    const view = await flags(context);
    expect(view.status).toBe(200);
    expect(view.body.unreadable_records.count).toBe(5);
    expect(view.body.unreadable_records.records.map((record: { key: string }) => record.key)).toEqual([
      "claims/c_empty.json",
      "contributions/ct_cut_short.json",
      "disputes/c_not_json.json",
      "documents/d_array.json",
      "spot-checks/tasks/t_wrong_shape.json",
    ]);
    const reasons = Object.fromEntries(view.body.unreadable_records.records.map((record: { key: string; reason: string }) => [record.key, record.reason]));
    expect(reasons["claims/c_empty.json"]).toBe("the file is empty");
    expect(reasons["contributions/ct_cut_short.json"]).toContain("not valid JSON");
    expect(reasons["documents/d_array.json"]).toBe("not a document record");
    expect(reasons["spot-checks/tasks/t_wrong_shape.json"]).toBe("not a spot-check task");

    // Repairing a record, or removing it, takes it off the list.
    unlinkSync(join(dir, "contributions/ct_cut_short.json"));
    unlinkSync(join(dir, "disputes/c_not_json.json"));
    replaceRaw("documents/d_array.json", json(pendingDocument("d_array", "https://news.example/other")));
    await pause(30);
    const repaired = await flags(context);
    expect(repaired.body.unreadable_records.records.map((record: { key: string }) => record.key)).toEqual(["claims/c_empty.json", "spot-checks/tasks/t_wrong_shape.json"]);
    expect((await loadState(context.store, SEED)).documents.has("d_array")).toBe(true);
    expect(unreadableRecords(context.store)).toHaveLength(2);
  });

  it("treats an archive record or index that does not parse as absent, so the page is archived afresh", async () => {
    const context = makeContext();
    expect((await submit(context, extraction("alice", "single_submission", [PROMISE]))).status).toBe(201);
    for (const name of readdirSync(join(dir, "archive/records"))) writeRaw("archive/records/" + name, '{"id": "cut');
    for (const name of readdirSync(join(dir, "archive/urls"))) writeRaw("archive/urls/" + name, "");
    const recordIds = readdirSync(join(dir, "archive/records")).map((name) => name.replace(/\.json$/, ""));
    expect(await context.archiveStore.getRecord(recordIds[0]!)).toBeNull();
    expect(await context.archiveStore.latestRecordForUrl(KEYNOTE)).toBeNull();
    // Requests that only need the archived text still work, and archiving the page again writes a fresh record and index.
    const again = await submit(context, extraction("bob", "single_submission", [PROMISE]));
    expect(again.status).toBe(201);
    expect(again.body.contribution.check_results.status).toBe("passed");
    const page = await context.archiver.archive(KEYNOTE);
    expect(page.record.url).toBe(KEYNOTE);
    expect((await context.archiveStore.latestRecordForUrl(KEYNOTE))?.id).toBe(page.record.id);
    expect(unreadableRecords(context.store).map((record) => record.key)).toEqual(recordIds.map((id) => "archive/records/" + id + ".json"));
  });

  it("ignores temp files an interrupted write left behind and removes them once they are stale", async () => {
    const context = makeContext();
    expect((await submit(context, extraction("alice", "single_submission", [PROMISE]))).status).toBe(201);
    const stale = "contributions/ct_interrupted.json.0123456789ab.tmp";
    const fresh = "claims/c_in_progress.json.abcdefabcdef.tmp";
    writeRaw(stale, '{"contribution": {');
    writeRaw(fresh, '{"id": ');
    const tenMinutesAgo = new Date(Date.now() - 10 * 60_000);
    utimesSync(join(dir, stale), tenMinutesAgo, tenMinutesAgo);

    expect((await contributions(context)).body.total).toBe(1);
    expect(await readJsonRecords(context.store, "claims/")).toHaveLength(1);
    expect(unreadableRecords(context.store)).toEqual([]);

    // Listing a prefix removes its stale temp files in passing.
    expect(readdirSync(join(dir, "contributions")).filter((name) => name.endsWith(".tmp"))).toEqual([]);

    // The cron job sweeps the whole store, including directories no request ever lists.
    const other = "archive/texts/" + "0".repeat(64) + ".txt.00000000ffff.tmp";
    writeRaw(other, "half a page");
    utimesSync(join(dir, other), tenMinutesAgo, tenMinutesAgo);
    const ran = await cron(context);
    expect(ran.status).toBe(200);
    expect(ran.body.temp_files_removed).toBe(1);
    expect(readdirSync(join(dir, "archive/texts")).filter((name) => name.endsWith(".tmp"))).toEqual([]);
    // A write still in progress is left alone.
    expect(readdirSync(join(dir, "claims")).filter((name) => name.endsWith(".tmp"))).toEqual(["c_in_progress.json.abcdefabcdef.tmp"]);
  });
});

describe("request limits", () => {
  const tooLong = JSON.stringify({ ...META, filler: "x".repeat(MAX_BODY_BYTES) });

  /** A body of 16 MiB sent in 64 KiB chunks with no declared length, counting what was actually taken from it. */
  function streamedBody() {
    const chunk = new Uint8Array(65_536).fill(120);
    const taken = { bytes: 0 };
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (taken.bytes >= 16 * 1_048_576) return controller.close();
        taken.bytes += chunk.byteLength;
        controller.enqueue(chunk);
      },
    });
    return { body, taken };
  }

  it("refuses a body over 1 MiB with 413 on POST /api/contributions, by its declared length or by what arrives", async () => {
    const context = makeContext();
    const declared = new Request("http://localhost/api/contributions", { method: "POST", headers: { "content-length": String(tooLong.length) }, body: tooLong });
    const first = await getJson(handleContributionsPost(declared, context));
    expect(first.status).toBe(413);
    expect(first.body.error).toContain(String(MAX_BODY_BYTES));

    const undeclared = new Request("http://localhost/api/contributions", { method: "POST", body: tooLong });
    undeclared.headers.delete("content-length");
    expect((await handleContributionsPost(undeclared, context)).status).toBe(413);

    const { body, taken } = streamedBody();
    const streamed = new Request("http://localhost/api/contributions", { method: "POST", body, duplex: "half" } as RequestInit);
    expect((await handleContributionsPost(streamed, context)).status).toBe(413);
    // Reading stopped soon after the limit instead of taking all 16 MiB.
    expect(taken.bytes).toBeLessThan(2 * MAX_BODY_BYTES);

    // A body at the limit is read and judged as usual.
    const atLimit = JSON.stringify({ filler: "x".repeat(MAX_BODY_BYTES - 13) });
    expect(atLimit.length).toBe(MAX_BODY_BYTES);
    expect((await handleContributionsPost(new Request("http://localhost/api/contributions", { method: "POST", body: atLimit }), context)).status).not.toBe(413);
    expect((await contributions(context)).body.total).toBe(0);
  });

  it("refuses a body over 1 MiB with 413 on POST /api/mcp", async () => {
    const context = makeContext();
    const big = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "submit_contribution", arguments: { filler: "x".repeat(MAX_BODY_BYTES) } } });
    const answer = await getJson(handleMcpRequest(new Request("http://localhost/api/mcp", { method: "POST", body: big }), context));
    expect(answer.status).toBe(413);
    expect(answer.body.error).toMatchObject({ code: -32600 });
    expect(answer.body.error.message).toContain(String(MAX_BODY_BYTES));

    const { body, taken } = streamedBody();
    expect((await handleMcpRequest(new Request("http://localhost/api/mcp", { method: "POST", body, duplex: "half" } as RequestInit), context)).status).toBe(413);
    expect(taken.bytes).toBeLessThan(2 * MAX_BODY_BYTES);
  });

  it("refuses an MCP batch that is too long or calls too many tools, whole, and says which limit", async () => {
    const context = makeContext();
    const mcp = (messages: unknown) => getJson(handleMcpRequest(new Request("http://localhost/api/mcp", { method: "POST", body: JSON.stringify(messages) }), context));
    const ping = (id: number) => ({ jsonrpc: "2.0", id, method: "ping" });
    const submitCall = (id: number) => ({
      jsonrpc: "2.0",
      id,
      method: "tools/call",
      params: { name: "submit_contribution", arguments: { contribution: { ...META, ...extraction("alice", "single_submission", [PROMISE]) } } },
    });
    const listCall = (id: number) => ({ jsonrpc: "2.0", id, method: "tools/call", params: { name: "list_open_work", arguments: { limit: 1 } } });

    const longBatch = await mcp(Array.from({ length: MCP_MAX_BATCH_MESSAGES + 1 }, (_, i) => ping(i)));
    expect(longBatch.status).toBe(400);
    expect(longBatch.body.error.code).toBe(-32600);
    expect(longBatch.body.error.message).toContain("at most " + MCP_MAX_BATCH_MESSAGES + " messages");
    expect(longBatch.body.error.message).toContain("holds " + (MCP_MAX_BATCH_MESSAGES + 1));

    const manyCalls = await mcp(Array.from({ length: MCP_MAX_TOOL_CALLS_PER_REQUEST + 1 }, (_, i) => submitCall(i)));
    expect(manyCalls.status).toBe(400);
    expect(manyCalls.body.error.message).toContain("at most " + MCP_MAX_TOOL_CALLS_PER_REQUEST + " tools/call messages");
    // Nothing in a refused batch ran: no page was fetched and nothing was stored.
    expect(fetched).toEqual([]);
    expect((await contributions(context)).body.total).toBe(0);

    const full = await mcp(Array.from({ length: MCP_MAX_BATCH_MESSAGES }, (_, i) => ping(i)));
    expect(full.status).toBe(200);
    expect(full.body).toHaveLength(MCP_MAX_BATCH_MESSAGES);
    const allowedCalls = await mcp([...Array.from({ length: MCP_MAX_TOOL_CALLS_PER_REQUEST }, (_, i) => listCall(i)), ping(99)]);
    expect(allowedCalls.status).toBe(200);
    expect(allowedCalls.body).toHaveLength(MCP_MAX_TOOL_CALLS_PER_REQUEST + 1);
    expect(allowedCalls.body.filter((answer: any) => answer.result?.isError === false)).toHaveLength(MCP_MAX_TOOL_CALLS_PER_REQUEST);
  });

  it("answers get_activity with what GET /api/activity holds", async () => {
    const context = makeContext();
    expect((await submit(context, extraction("alice", "single_submission", [PROMISE]))).status).toBe(201);
    const call = { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "get_activity", arguments: { limit: 3 } } };
    const answer = await getJson(handleMcpRequest(new Request("http://localhost/api/mcp", { method: "POST", body: JSON.stringify(call) }), context));
    expect(answer.status).toBe(200);
    expect(answer.body.result.isError).toBe(false);
    expect(Array.isArray(answer.body.result.structuredContent.recent)).toBe(true);
    expect(JSON.stringify(answer.body.result.structuredContent)).toContain("alice");
  });
});

describe("hourly limit under parallel requests", () => {
  it("stores exactly the limit when more submissions than it allows arrive together", async () => {
    const limit = 3;
    const context: ApiContext = { ...makeContext(), rateLimitPerHour: limit };
    await keyFor(context, "zoe");
    await keyFor(context, "yan");
    const answers = await Promise.all(Array.from({ length: 12 }, () => submit(context, extraction("zoe", "single_submission", [PROMISE]))));
    expect(answers.filter((answer) => answer.status === 201)).toHaveLength(limit);
    expect(answers.filter((answer) => answer.status === 429)).toHaveLength(12 - limit);
    expect(answers.find((answer) => answer.status === 429)!.body.error).toContain("in the last hour");
    expect((await contributions(context)).body.total).toBe(limit);
    expect((await loadState(context.store, SEED)).claims.size).toBe(limit);

    // Another account is not held back by the first, and has its own limit.
    const others = await Promise.all(Array.from({ length: 5 }, () => submit(context, extraction("yan", "single_submission", [PROMISE]))));
    expect(others.filter((answer) => answer.status === 201)).toHaveLength(limit);
    expect((await contributions(context)).body.total).toBe(2 * limit);
    expect((await submit(context, extraction("zoe", "single_submission", [PROMISE]))).status).toBe(429);
  });

  it("allows `limit` reservations in any hour: the next is free once the one `limit` places back is an hour old", async () => {
    const store = new FileSystemRecordStore(dir);
    const t0 = Date.parse("2026-12-03T12:00:00.000Z");
    const reserve = (offsetMs: number, account = "gh_7") => reserveHourlySubmission(store, account, 2, new Date(t0 + offsetMs), "ct_test");
    expect(await reserve(0)).toBe(true);
    expect(await reserve(1000)).toBe(true);
    expect(await reserve(2000)).toBe(false);
    expect(await reserve(3_599_000)).toBe(false);
    expect(await reserve(2000, "gh_8")).toBe(true);
    expect(await reserve(3_600_000)).toBe(true);
    expect(await reserve(3_600_500)).toBe(false);
    expect(await reserve(3_601_000)).toBe(true);
    expect(await reserve(3_601_500)).toBe(false);

    // Twenty at once against a fresh account: exactly two win.
    const together = await Promise.all(Array.from({ length: 20 }, () => reserve(0, "gh_9")));
    expect(together.filter(Boolean)).toHaveLength(2);
  });
});

describe("schema errors and the stale method answer", () => {
  it("reports only the errors of the kind a contribution names", async () => {
    const context = makeContext();
    const invalid = await submit(context, { contributor: "alice", kind: "extraction", payload: { person_id: "s_ada" } });
    expect(invalid.status).toBe(400);
    expect(invalid.body.errors.map((error: { path: string; message: string }) => error.path + " " + error.message)).toEqual([
      "/payload must have required property 'document_id'",
      "/payload must have required property 'intake_kind'",
      "/payload must have required property 'claims'",
    ]);

    const wrongGrade = await submit(context, {
      contributor: "alice",
      kind: "verdict",
      payload: { claim_id: "c_1", criteria_id: "cr_1", grade: "yes", on_time: true, rationale: "x", evidence_used: [], evidence_basis: "none" },
    });
    expect(wrongGrade.status).toBe(400);
    expect(wrongGrade.body.errors.every((error: { path: string }) => error.path.startsWith("/payload"))).toBe(true);
    expect(wrongGrade.body.errors.map((error: { path: string }) => error.path)).toContain("/payload/grade");
    expect(wrongGrade.body.errors.length).toBeLessThan(6);
  });

  it("says in the 409 for another method version what each kind of client does next", async () => {
    const context = makeContext();
    const stale = await submit(context, { ...extraction("alice", "single_submission", [PROMISE]), method_version: "mv_ffffffffffffffff" });
    expect(stale.status).toBe(409);
    expect(stale.body.method_version).toBe(META.method_version);
    expect(stale.body.error).toContain("mv_ffffffffffffffff");
    expect(stale.body.error).toContain(META.method_version);
    expect(stale.body.error).toContain("nothing was stored");
    expect(stale.body.error).toContain("opencred CLI");
    expect(stale.body.error).toContain("/api/method");
    expect(stale.body.error).toContain("/run.txt");
    expect((await contributions(context)).body.total).toBe(0);
  });
});

describe("cron retry back-off", () => {
  const seedWith = (...documents: Document[]): SeedRecords => ({ ...SEED, documents });
  const fetchesOf = (url: string) => fetched.filter((href) => href === url).length;

  it("waits longer after each failure and marks a document not archivable after the last allowed one", async () => {
    const context = makeContext(seedWith(PENDING_KEYNOTE, pendingDocument("d_gone", GONE)));
    const first = (await processPendingWork(context)).body as any;
    expect(first).toMatchObject({ pending_documents: 2, archived: ["d_keynote"], remaining: 1, waiting_to_retry: 0, not_archivable: 0, marked_not_archivable: [] });
    expect(first.failed).toHaveLength(1);
    expect(first.failed[0]).toMatchObject({ document_id: "d_gone", code: "http_status", attempts: 1 });
    const firstWait = Date.parse(first.failed[0].next_attempt_at) - context.clock.time;
    expect(firstWait).toBeGreaterThan(DEFAULT_ARCHIVE_RETRY.baseMs - 60_000);
    expect(firstWait).toBeLessThanOrEqual(DEFAULT_ARCHIVE_RETRY.baseMs);
    const fetchesAfterFirst = fetchesOf(GONE);
    expect(fetchesAfterFirst).toBeGreaterThan(0);

    // The next run comes before the retry is due: the page is not fetched.
    const second = (await processPendingWork(context)).body as any;
    expect(second).toMatchObject({ pending_documents: 1, archived: [], failed: [], remaining: 1, waiting_to_retry: 1, not_archivable: 0 });
    expect(fetchesOf(GONE)).toBe(fetchesAfterFirst);

    // Once due it is tried again, and the wait doubles.
    context.clock.time += DEFAULT_ARCHIVE_RETRY.baseMs;
    const third = (await processPendingWork(context)).body as any;
    expect(third.failed[0]).toMatchObject({ document_id: "d_gone", attempts: 2 });
    const secondWait = Date.parse(third.failed[0].next_attempt_at) - context.clock.time;
    expect(secondWait).toBeGreaterThan(2 * DEFAULT_ARCHIVE_RETRY.baseMs - 60_000);
    expect(fetchesOf(GONE)).toBeGreaterThan(fetchesAfterFirst);

    // With a policy that gives up at the fourth failure, two more failures mark it.
    const policy = { archiveRetry: { baseMs: 1000, maxMs: 4000, maxAttempts: 4 } };
    context.clock.time += 3 * DEFAULT_ARCHIVE_RETRY.baseMs;
    const fourth = (await processPendingWork(context, policy)).body as any;
    expect(fourth.failed[0]).toMatchObject({ attempts: 3 });
    expect(fourth.marked_not_archivable).toEqual([]);
    context.clock.time += 10_000;
    const fifth = (await processPendingWork(context, policy)).body as any;
    expect(fifth.failed[0]).toMatchObject({ document_id: "d_gone", attempts: 4, next_attempt_at: null });
    expect(fifth).toMatchObject({ marked_not_archivable: ["d_gone"], not_archivable: 1 });

    // From then on it is left alone, however long passes.
    const fetchesAtGiveUp = fetchesOf(GONE);
    context.clock.time += 90 * 24 * 3_600_000;
    const later = (await processPendingWork(context)).body as any;
    expect(later).toMatchObject({ pending_documents: 1, failed: [], waiting_to_retry: 0, not_archivable: 1, marked_not_archivable: [], stopped_by: "done" });
    expect(fetchesOf(GONE)).toBe(fetchesAtGiveUp);

    // Maintainers see it with the reason; the document record itself is unchanged and still pending.
    const view = await flags(context);
    expect(view.body.archive_failures).toMatchObject({ not_archivable_count: 1, retrying_count: 0 });
    expect(view.body.archive_failures.not_archivable[0]).toMatchObject({ document_id: "d_gone", url: GONE, attempts: 4, status: "not_archivable", next_attempt_at: null, last_error: { code: "http_status" } });
    expect((await loadState(context.store, await context.seed())).documents.get("d_gone")).toMatchObject({ archive_status: "pending", text_sha256: null });

    // Removing the attempts record is how a maintainer has the page tried again.
    unlinkSync(join(dir, "archive-attempts/d_gone.json"));
    const retried = (await processPendingWork(context)).body as any;
    expect(retried.failed[0]).toMatchObject({ document_id: "d_gone", attempts: 1 });
  });

  it("archives a page that comes back, and stops listing it as a failure", async () => {
    down.add(FLAKY);
    const context = makeContext(seedWith(pendingDocument("d_flaky", FLAKY)));
    const first = (await processPendingWork(context)).body as any;
    expect(first.failed[0]).toMatchObject({ document_id: "d_flaky", attempts: 1 });
    expect((await flags(context)).body.archive_failures).toMatchObject({ retrying_count: 1, not_archivable_count: 0 });

    down.delete(FLAKY);
    context.clock.time += DEFAULT_ARCHIVE_RETRY.baseMs;
    const second = (await processPendingWork(context)).body as any;
    expect(second).toMatchObject({ archived: ["d_flaky"], failed: [], remaining: 0 });
    expect((await flags(context)).body.archive_failures).toMatchObject({ retrying_count: 0, not_archivable_count: 0, retrying: [], not_archivable: [] });
  });

  it("gives up at once on a URL that can never be fetched, and never counts a failure that is not the page's", async () => {
    const context = makeContext(seedWith(pendingDocument("d_ftp", "ftp://files.example/report.txt")));
    const refused = (await processPendingWork(context)).body as any;
    expect(refused.failed[0]).toMatchObject({ document_id: "d_ftp", code: "blocked_scheme", attempts: 1, next_attempt_at: null });
    expect(refused.marked_not_archivable).toEqual(["d_ftp"]);
    expect(fetched).toEqual([]);

    // A fault that says nothing about the page (here the archiver itself failing) is reported and tried again next run.
    let calls = 0;
    const broken: ApiContext = {
      ...makeContext(seedWith(pendingDocument("d_keynote_2", KEYNOTE))),
      bulkArchiver: {
        archive: async () => {
          calls += 1;
          throw new Error("no space left on device");
        },
      } as unknown as ApiContext["archiver"],
    };
    for (let run = 1; run <= 2; run++) {
      const answer = (await processPendingWork(broken)).body as any;
      expect(answer.failed).toEqual([{ document_id: "d_keynote_2", error: "no space left on device" }]);
      expect(answer.waiting_to_retry).toBe(0);
      expect(calls).toBe(run);
    }
  });

  it("doubles the wait up to the cap", () => {
    const at = new Date("2026-12-03T12:00:00.000Z");
    const failure = { code: "timeout", message: "timeout" };
    const document = { id: "d_1", url: "https://slow.example/" };
    let record = afterFailedAttempt(undefined, document, failure, at);
    const waits: number[] = [];
    for (;;) {
      if (record.next_attempt_at === null) break;
      waits.push((Date.parse(record.next_attempt_at) - at.getTime()) / 60_000);
      record = afterFailedAttempt(record, document, failure, at);
    }
    expect(waits).toEqual([50, 100, 200, 400, 800, 1600, 3200, 4320, 4320]);
    expect(record).toMatchObject({ attempts: 10, status: "not_archivable", next_attempt_at: null, first_failed_at: at.toISOString(), last_error: failure });
  });
});

describe("extraction completeness", () => {
  it("reads a stored document's completeness from the current rule, not from the flag it was stored with", async () => {
    const context = makeContext();
    // Stored as complete under an earlier rule, with no extraction on record that completes it today.
    await context.store.write("documents/d_keynote.json", json({ ...PENDING_KEYNOTE, extraction_complete: true }));
    expect((await loadState(context.store, SEED)).documents.get("d_keynote")?.extraction_complete).toBe(false);
    const queue = (await work(context)).body.documents_needing_extraction;
    expect(queue.items.map((item: { document_id: string }) => item.document_id)).toContain("d_keynote");

    // One empty full extraction does not complete it either, whatever the stored flag says.
    expect((await submit(context, extraction("alice", "document_extraction", []))).status).toBe(201);
    await context.store.write("documents/d_keynote.json", json({ ...JSON.parse(readFileSync(join(dir, "documents/d_keynote.json"), "utf8")), extraction_complete: true }));
    expect((await loadState(context.store, SEED)).documents.get("d_keynote")?.extraction_complete).toBe(false);
    expect((await work(context)).body.documents_needing_extraction.items.map((item: { document_id: string }) => item.document_id)).toContain("d_keynote");

    // A full extraction with a verified claim completes it, and a stored flag of false does not hide that.
    expect((await submit(context, extraction("bob", "document_extraction", [PROMISE]))).status).toBe(201);
    await context.store.write("documents/d_keynote.json", json({ ...JSON.parse(readFileSync(join(dir, "documents/d_keynote.json"), "utf8")), extraction_complete: false }));
    expect((await loadState(context.store, SEED)).documents.get("d_keynote")?.extraction_complete).toBe(true);
    expect((await work(context)).body.documents_needing_extraction.items.map((item: { document_id: string }) => item.document_id)).not.toContain("d_keynote");
  });
});
