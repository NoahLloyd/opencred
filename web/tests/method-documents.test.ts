/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { computeMethodVersion, type Document, type Person } from "@opencred/core";
import { CURRENT_METHOD_VERSION } from "@opencred/core/current-method-version";
import { computeRepoMethodVersion } from "@opencred/core/method-version-node";
import { GET as getMethod } from "../src/app/api/method/route";
import { GET as getMethodPrompt } from "../src/app/api/method/prompts/[file]/route";
import { GET as getMethodSchema } from "../src/app/api/method/schemas/[file]/route";
import { GET as getRunTxt } from "../src/app/run.txt/route";
import { RecordStoreArchiveStore } from "../src/lib/contributions/archive-store";
import { MAX_DOCUMENT_TEXT_CHARS, handleDocumentGet, handleDocumentTextGet, handleDocumentsGet } from "../src/lib/contributions/documents";
import { inlineSchemaReferences } from "../src/lib/contributions/method";
import type { SeedRecords } from "../src/lib/contributions/seed";
import type { ApiContext } from "../src/lib/contributions/service";
import { FileSystemRecordStore } from "../src/lib/contributions/store";
import { SITE_URL } from "../src/lib/site";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const STEPS = ["criteria", "criteria_review", "criteria_rubric_review", "extraction", "research", "source", "verdict"];

const params = <T>(value: T) => ({ params: Promise.resolve(value) }) as any;

/** Every `$ref` in a schema, wherever it is. */
function references(node: unknown, found: string[] = []): string[] {
  if (Array.isArray(node)) for (const item of node) references(item, found);
  else if (typeof node === "object" && node !== null) {
    for (const [key, value] of Object.entries(node)) {
      if (key === "$ref" && typeof value === "string") found.push(value);
      else references(value, found);
    }
  }
  return found;
}

describe("GET /api/method", () => {
  it("states the version the site accepts and serves each step's prompt and self-contained schema", async () => {
    const response = getMethod(new Request("http://localhost/api/method"));
    expect(response.status).toBe(200);
    expect(response.headers.get("access-control-allow-origin")).toBe("*");
    const body = (await response.json()) as any;
    expect(body.method_version).toBe(CURRENT_METHOD_VERSION.version);
    expect(Object.keys(body.steps).sort()).toEqual(STEPS);
    expect(body.files).toBeUndefined();
    for (const step of STEPS) {
      const entry = body.steps[step];
      expect(entry.prompt).toBe(readFileSync(join(repoRoot, "agent/prompts", step + ".md"), "utf8").replace(/\r\n/g, "\n"));
      expect(entry.prompt_url).toBe(SITE_URL + "/api/method/prompts/" + step + ".md");
      expect(entry.schema_url).toBe(SITE_URL + "/api/method/schemas/" + step + ".schema.json");
      expect(entry.schema.$id).toBe(entry.schema_url);
      // Self-contained: every reference points inside the schema, at a definition that is there.
      const refs = references(entry.schema);
      expect(refs.length).toBeGreaterThan(0);
      for (const ref of refs) {
        expect(ref.startsWith("#/$defs/")).toBe(true);
        expect(entry.schema.$defs[ref.slice("#/$defs/".length)]).toBeDefined();
      }
      expect(JSON.stringify(entry.schema)).not.toContain("opencred.org/schemas");
    }
  });

  it("serves, with ?files=1, exactly the files that hash to the version it states: the files of this checkout", async () => {
    const body = (await getMethod(new Request("http://localhost/api/method?files=1")).json()) as any;
    const files = body.files as { path: string; content: string }[];
    expect(files.map((file) => file.path)).toEqual(body.paths);
    const recomputed = await computeMethodVersion(files);
    expect(recomputed.version).toBe(body.method_version);
    expect(recomputed.hash).toBe(body.hash);
    // The site was built from this checkout, so the same version comes from reading the repository.
    expect((await computeRepoMethodVersion(repoRoot)).version).toBe(body.method_version);
    for (const file of files) {
      expect(file.content).toBe(readFileSync(join(repoRoot, file.path), "utf8").replace(/\r\n/g, "\n"));
    }
  });

  it("serves prompts and schemas as plain files, and nothing else by name", async () => {
    for (const step of STEPS) {
      const prompt = await getMethodPrompt(new Request("http://localhost/x"), params({ file: step + ".md" }));
      expect(prompt.status).toBe(200);
      expect(prompt.headers.get("content-type")).toBe("text/markdown; charset=utf-8");
      expect(await prompt.text()).toBe(readFileSync(join(repoRoot, "agent/prompts", step + ".md"), "utf8").replace(/\r\n/g, "\n"));

      const schema = await getMethodSchema(new Request("http://localhost/x"), params({ file: step + ".schema.json" }));
      expect(schema.status).toBe(200);
      expect(schema.headers.get("content-type")).toBe("application/schema+json; charset=utf-8");
      const parsed = (await schema.json()) as any;
      expect(parsed.$id).toBe(SITE_URL + "/api/method/schemas/" + step + ".schema.json");
      expect(references(parsed).every((ref) => ref.startsWith("#/$defs/"))).toBe(true);
    }
    for (const name of ["nope.md", "research", "research.schema.json", "../prompts/research.md", "..%2Fresearch.md", "Research.md", ""]) {
      const response = await getMethodPrompt(new Request("http://localhost/x"), params({ file: name }));
      expect([name, response.status]).toEqual([name, 404]);
      expect(((await response.json()) as any).steps).toEqual(STEPS);
    }
    for (const name of ["nope.schema.json", "research.md", "research.json", "../../packages/core/schemas/claim.schema.json"]) {
      expect([name, (await getMethodSchema(new Request("http://localhost/x"), params({ file: name }))).status]).toEqual([name, 404]);
    }
  });

  it("inlines references across schema files, keeps data keywords as data, and refuses a reference it cannot resolve", () => {
    const common = { $id: "https://x.example/common.json", $defs: { Id: { type: "string", pattern: "^c_" }, Pair: { type: "array", items: { $ref: "#/$defs/Id" } } } };
    const other = { $id: "https://x.example/other.json", $defs: { Id: { type: "integer" } }, type: "object", properties: { n: { $ref: "#/$defs/Id" } } };
    const root = {
      $id: "https://x.example/root.json",
      type: "object",
      properties: {
        pair: { $ref: "./common.json#/$defs/Pair" },
        other: { $ref: "https://x.example/other.json" },
        literal: { const: { $ref: "not a reference" } },
        own: { $ref: "#/$defs/Local" },
      },
      $defs: { Local: { enum: ["a"] } },
    };
    const inlined = inlineSchemaReferences(root, [common, other]) as any;
    expect(inlined.properties.pair).toEqual({ $ref: "#/$defs/Pair" });
    expect(inlined.$defs.Pair).toEqual({ type: "array", items: { $ref: "#/$defs/Id" } });
    expect(inlined.$defs.Id).toEqual({ type: "string", pattern: "^c_" });
    // A second definition with the same name from another file gets its own name.
    expect(inlined.$defs.other).toEqual({ type: "object", properties: { n: { $ref: "#/$defs/other_Id" } } });
    expect(inlined.$defs.other_Id).toEqual({ type: "integer" });
    expect(inlined.properties.literal).toEqual({ const: { $ref: "not a reference" } });
    expect(inlined.properties.own).toEqual({ $ref: "#/$defs/Local" });
    expect(inlined.$defs.Local).toEqual({ enum: ["a"] });
    expect(() => inlineSchemaReferences({ $ref: "https://x.example/missing.json" }, [common])).toThrow("not a method file");
  });

  it("is what /run.txt points agents at, instead of the repository's main branch", async () => {
    const text = await (await getRunTxt()).text();
    expect(text).toContain(SITE_URL + "/api/method/prompts/<step>.md");
    expect(text).toContain(SITE_URL + "/api/method/schemas/<step>.schema.json");
    expect(text).not.toContain("raw.githubusercontent.com");
    expect(text).not.toContain("/tree/main/agent/prompts");
    expect(text).toContain('"method_version": "' + CURRENT_METHOD_VERSION.version + '"');
    // The key is named only as an environment variable, never asked for in the conversation.
    expect(text).toContain("$OPENCRED_KEY");
    expect(text).toContain("rather than to paste the key to you");
    expect(text).not.toMatch(/npx opencred/);
    // Document text: where it is, that quotes come from it, and how much one response carries.
    expect(text).toContain(SITE_URL + "/api/documents/<document_id>/text");
    expect(text).toContain("copy every quote from it");
    expect(text).toContain(MAX_DOCUMENT_TEXT_CHARS.toLocaleString("en-US") + " characters");
  });
});

const ADA: Person = { id: "s_ada", slug: "ada-example", name: "Ada Example", kind: "person", public_links: { website: "https://ada.example/" }, aliases: ["A. Example"], role: "Founder" };
const ACME: Person = { id: "s_acme", slug: "acme", name: "Acme Labs", kind: "organisation", public_links: {} };
const PENDING: Document = {
  id: "d_keynote",
  url: "https://news.example/keynote",
  title: "Keynote",
  published_at: { date: "2024-03-01", precision: "day" },
  text_sha256: null,
  archive_url: null,
  archive_status: "pending",
  added_by: "etak",
  person_ids: ["s_ada"],
};

describe("GET /api/documents", () => {
  let dir: string;
  let context: ApiContext;
  let archive: RecordStoreArchiveStore;
  let store: FileSystemRecordStore;
  const TEXT = "Thank you all for coming. We will ship two million units in 2025, and we will open 14 new markets.";

  async function archived(id: string, text: string, extra: Partial<Document> = {}): Promise<Document> {
    const sha256 = await archive.putText(text);
    return { id, url: "https://news.example/" + id, title: "Report " + id, published_at: { date: "2025-06-01", precision: "day" }, text_sha256: sha256, archive_url: null, added_by: "etak", person_ids: ["s_ada", "s_acme"], publisher: "News Example", ...extra };
  }

  function makeContext(seed: SeedRecords): ApiContext {
    // The document routes read the record store, the seed and the archive, and nothing else.
    return { store, archiveStore: archive, seed: async () => seed } as unknown as ApiContext;
  }

  const get = (path: string) => new Request("http://localhost" + path);

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "opencred-documents-"));
    store = new FileSystemRecordStore(dir);
    archive = new RecordStoreArchiveStore(store);
    context = makeContext({ persons: [ADA, ACME], documents: [PENDING], claims: [], criteria: [], verdicts: [] });
  });

  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it("returns opencred's archived text as plain text, with its hash and length", async () => {
    const document = await archived("d_report", TEXT);
    await store.write("documents/d_report.json", JSON.stringify(document));
    const response = await handleDocumentTextGet(get("/api/documents/d_report/text"), context, "d_report");
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("text/plain; charset=utf-8");
    expect(await response.text()).toBe(TEXT);
    expect(response.headers.get("x-opencred-text-sha256")).toBe(document.text_sha256);
    expect(response.headers.get("x-opencred-text-chars")).toBe(String(TEXT.length));
    expect(response.headers.get("x-opencred-text-truncated")).toBe("false");
    expect(response.headers.get("x-opencred-text-next-offset")).toBeNull();
    expect(response.headers.get("access-control-expose-headers")).toContain("X-Opencred-Text-Truncated");
  });

  it("answers 404 while a document is pending, for an unknown document, and when the archive holds no text", async () => {
    const pending = await handleDocumentTextGet(get("/api/documents/d_keynote/text"), context, "d_keynote");
    expect(pending.status).toBe(404);
    expect(await pending.json()).toMatchObject({ archive_status: "pending", url: "https://news.example/keynote" });
    expect((await handleDocumentTextGet(get("/x"), context, "d_missing")).status).toBe(404);
    for (const id of ["../accounts/gh_1", "d_a/../../x", "", "a".repeat(200)]) {
      expect([id, (await handleDocumentTextGet(get("/x"), context, id)).status]).toEqual([id, 404]);
      expect([id, (await handleDocumentGet(context, id)).status]).toEqual([id, 404]);
    }
    await store.write("documents/d_lost.json", JSON.stringify({ ...PENDING, id: "d_lost", archive_status: "archived", text_sha256: "0".repeat(64) }));
    const lost = await handleDocumentTextGet(get("/x"), context, "d_lost");
    expect(lost.status).toBe(404);
    expect(((await lost.json()) as any).error).toContain("no archived text");
  });

  it("bounds one response and lets a long text be read in parts that join back into the whole", async () => {
    const long = "é".repeat(10) + "x".repeat(MAX_DOCUMENT_TEXT_CHARS) + "😀".repeat(50) + "end";
    await store.write("documents/d_long.json", JSON.stringify(await archived("d_long", long)));
    const first = await handleDocumentTextGet(get("/api/documents/d_long/text"), context, "d_long");
    const firstText = await first.text();
    expect(firstText.length).toBeLessThanOrEqual(MAX_DOCUMENT_TEXT_CHARS);
    expect(first.headers.get("x-opencred-text-truncated")).toBe("true");
    expect(first.headers.get("x-opencred-text-chars")).toBe(String(long.length));

    // A caller cannot ask for more than the bound, and parts never split a character.
    let whole = "";
    let offset = 0;
    for (let part = 0; part < 200; part++) {
      const response = await handleDocumentTextGet(get("/api/documents/d_long/text?offset=" + offset + "&limit=99999999"), context, "d_long");
      const text = await response.text();
      expect(text.length).toBeLessThanOrEqual(MAX_DOCUMENT_TEXT_CHARS);
      expect(text.isWellFormed()).toBe(true);
      whole += text;
      const next = response.headers.get("x-opencred-text-next-offset");
      if (response.headers.get("x-opencred-text-truncated") !== "true") break;
      offset = Number(next);
    }
    expect(whole).toBe(long);

    const small = await handleDocumentTextGet(get("/x?offset=" + (long.length - 4) + "&limit=1"), context, "d_long");
    expect((await small.text()).isWellFormed()).toBe(true);
    const past = await handleDocumentTextGet(get("/x?offset=99999999"), context, "d_long");
    expect([past.status, await past.text()]).toEqual([200, ""]);
  });

  it("describes a document with the people who speak in it, and says where its text is", async () => {
    await store.write("documents/d_report.json", JSON.stringify(await archived("d_report", TEXT)));
    const body = (await (await handleDocumentGet(context, "d_report")).json()) as any;
    expect(body.document).toMatchObject({ id: "d_report", publisher: "News Example", published_at: { date: "2025-06-01", precision: "day" }, archive_status: "archived", person_ids: ["s_ada", "s_acme"] });
    expect(body.document.text_sha256).toBeUndefined();
    expect(body.persons).toEqual([
      { id: "s_ada", slug: "ada-example", name: "Ada Example", kind: "person", role: "Founder", description: null, aliases: ["A. Example"], public_links: { website: "https://ada.example/" } },
      { id: "s_acme", slug: "acme", name: "Acme Labs", kind: "organisation", role: null, description: null, aliases: [], public_links: {} },
    ]);
    expect(body.text_url).toBe("/api/documents/d_report/text");

    const pending = (await (await handleDocumentGet(context, "d_keynote")).json()) as any;
    expect(pending.document).toMatchObject({ archive_status: "pending", publisher: null });
    expect(pending.text_url).toBeNull();
  });

  it("lists a person's source documents, newest first, with a stored record replacing the seed's", async () => {
    await store.write("documents/d_report.json", JSON.stringify(await archived("d_report", TEXT)));
    await store.write("documents/d_keynote.json", JSON.stringify({ ...PENDING, title: "Keynote (archived)" }));
    await store.write("documents/d_other.json", JSON.stringify(await archived("d_other", "Other.", { person_ids: ["s_acme"] })));
    const body = (await (await handleDocumentsGet(get("/api/documents?person_id=s_ada"), context)).json()) as any;
    expect(body.person).toMatchObject({ id: "s_ada", name: "Ada Example", kind: "person" });
    expect(body.total).toBe(2);
    expect(body.documents.map((d: any) => [d.id, d.title])).toEqual([["d_report", "Report d_report"], ["d_keynote", "Keynote (archived)"]]);
    expect(((await (await handleDocumentsGet(get("/api/documents?person_id=s_ada&limit=1"), context)).json()) as any).documents).toHaveLength(1);
    expect((await handleDocumentsGet(get("/api/documents"), context)).status).toBe(400);
    expect((await handleDocumentsGet(get("/api/documents?person_id=s_nobody"), context)).status).toBe(404);
  });

  it("only reads: no record is written by any of the routes", async () => {
    await store.write("documents/d_report.json", JSON.stringify(await archived("d_report", TEXT)));
    const everything = () => (readdirSync(dir, { recursive: true }) as string[]).sort();
    const before = everything();
    await handleDocumentGet(context, "d_report");
    await handleDocumentTextGet(get("/x"), context, "d_report");
    await handleDocumentsGet(get("/api/documents?person_id=s_ada"), context);
    expect(everything()).toEqual(before);
  });
});
