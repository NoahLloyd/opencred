import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { gunzip } from "node:zlib";
import { MODEL_NOT_RECORDED, type Claim, type Criteria, type Document, type Person, type Verdict } from "@opencred/core";

/**
 * Records the API starts from before any contribution: the converted Etak Labs records in data/etak/.
 * They are Etak Labs' contribution, counted like any contributor's: its extractions (the claims), its
 * criteria and its verdicts.
 */
export interface SeedRecords {
  persons: readonly Person[];
  documents: readonly Document[];
  claims: readonly Claim[];
  criteria: readonly Criteria[];
  /** The imported verdicts: at most one per claim, the first verdict on that claim's panel. */
  verdicts: readonly Verdict[];
}

/**
 * The contributor the imported records count under. It is the name of Etak Labs' auditor account and
 * a reserved handle (RESERVED_HANDLES), so nobody can sign in with it.
 */
export const IMPORTED_CONTRIBUTOR = "etak-labs";

/**
 * The model recorded for an imported verdict. Etak's dataset names no model, and this says so: it
 * matches no model family (modelFamilyOf returns null), so an imported verdict counts as one verdict
 * with no known family.
 */
export const IMPORTED_VERDICT_MODEL = MODEL_NOT_RECORDED;

const gunzipAsync = promisify(gunzip);

/**
 * The gzipped Etak record files the API reads. Written as new URL(…, import.meta.url) so the bundler
 * copies each file into the server output and traces it for deployment. Evidence items are not read:
 * the API pools only evidence opencred has archived and checked itself.
 */
const ETAK_FILES = {
  persons: new URL("../../../../data/etak/persons.json.gz", import.meta.url),
  documents: new URL("../../../../data/etak/documents.json.gz", import.meta.url),
  claims: new URL("../../../../data/etak/claims.json.gz", import.meta.url),
  criteria: new URL("../../../../data/etak/criteria.json.gz", import.meta.url),
  verdicts: new URL("../../../../data/etak/verdicts.json.gz", import.meta.url),
};

/**
 * The file path of a bundled record file. In API routes the URL is a file: URL. In page bundles the
 * bundler emits the file as a static asset and the URL is its served path ("/_next/static/media/…"),
 * which lives under the build output directory next to the running server.
 */
export function seedFilePath(url: URL): string {
  const href = String(url.href ?? url);
  if (href.startsWith("file:")) return fileURLToPath(href);
  const served = href.replace(/^[a-z]+:\/\/[^/]+/i, "");
  if (served.startsWith("/_next/")) return join(process.cwd(), ".next", decodeURIComponent(served.slice("/_next/".length)));
  throw new Error("Cannot locate bundled record file: " + href);
}

async function readGzipJson<T>(url: URL): Promise<T[]> {
  return JSON.parse((await gunzipAsync(await readFile(seedFilePath(url)))).toString("utf8")) as T[];
}

let etakSeed: Promise<SeedRecords> | null = null;

/**
 * The Etak seed, read and parsed once per server instance and shared by every request after that
 * (about 40 MB of JSON once unzipped). A failed read is not cached, so the next request retries.
 */
export function loadEtakSeed(): Promise<SeedRecords> {
  etakSeed ??= (async () => {
    const [persons, documents, claims, criteria, verdicts] = await Promise.all([
      readGzipJson<Person>(ETAK_FILES.persons),
      readGzipJson<Document>(ETAK_FILES.documents),
      readGzipJson<Claim>(ETAK_FILES.claims),
      readGzipJson<Criteria>(ETAK_FILES.criteria),
      readGzipJson<Verdict>(ETAK_FILES.verdicts),
    ]);
    return { persons, documents, claims, criteria, verdicts };
  })().catch((error: unknown) => {
    etakSeed = null;
    throw error;
  });
  return etakSeed;
}
