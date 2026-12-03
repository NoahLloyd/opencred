import { readFile } from "node:fs/promises";
import { promisify } from "node:util";
import { gunzip } from "node:zlib";
import type { Claim, Criteria, Document, Person } from "@opencred/core";

/** Records the API starts from before any contribution: the converted Etak Labs records in data/etak/. */
export interface SeedRecords {
  persons: readonly Person[];
  documents: readonly Document[];
  claims: readonly Claim[];
  criteria: readonly Criteria[];
}

const gunzipAsync = promisify(gunzip);

/**
 * The gzipped Etak record files the API reads. Written as new URL(…, import.meta.url) so the bundler
 * copies each file into the server output and traces it for deployment; verdicts and evidence items
 * are not read, since the API pools only evidence opencred has checked and publishes only its own panels.
 */
const ETAK_FILES = {
  persons: new URL("../../../../data/etak/persons.json.gz", import.meta.url),
  documents: new URL("../../../../data/etak/documents.json.gz", import.meta.url),
  claims: new URL("../../../../data/etak/claims.json.gz", import.meta.url),
  criteria: new URL("../../../../data/etak/criteria.json.gz", import.meta.url),
};

async function readGzipJson<T>(url: URL): Promise<T[]> {
  return JSON.parse((await gunzipAsync(await readFile(url))).toString("utf8")) as T[];
}

let etakSeed: Promise<SeedRecords> | null = null;

/**
 * The Etak seed, read and parsed once per server instance and shared by every request after that
 * (about 35 MB of JSON once unzipped). A failed read is not cached, so the next request retries.
 */
export function loadEtakSeed(): Promise<SeedRecords> {
  etakSeed ??= (async () => {
    const [persons, documents, claims, criteria] = await Promise.all([
      readGzipJson<Person>(ETAK_FILES.persons),
      readGzipJson<Document>(ETAK_FILES.documents),
      readGzipJson<Claim>(ETAK_FILES.claims),
      readGzipJson<Criteria>(ETAK_FILES.criteria),
    ]);
    return { persons, documents, claims, criteria };
  })().catch((error: unknown) => {
    etakSeed = null;
    throw error;
  });
  return etakSeed;
}
