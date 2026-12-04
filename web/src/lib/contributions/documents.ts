import type { Document, Person } from "@opencred/core";
import type { ApiContext } from "./service";
import { loadState, type ApiState } from "./state";
import { StorageNotConfiguredError } from "./store";

/**
 * Read-only views of source documents, for the steps that start from a document or a person rather
 * than a claim: who speaks in a document and where it was published (the extraction task), which
 * pages a person's source list already holds (the source task), and opencred's archived text of a
 * document, which is the text extraction quotes are checked against.
 */

/** Most characters of archived text one response carries; longer texts are read in parts with `offset`. */
export const MAX_DOCUMENT_TEXT_CHARS = 200_000;
/** Most documents one listing carries. */
export const MAX_DOCUMENT_LIST = 500;

const READ_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Cache-Control": "no-store",
};

const TEXT_HEADER_NAMES = [
  "X-Opencred-Document-Id",
  "X-Opencred-Text-Sha256",
  "X-Opencred-Text-Chars",
  "X-Opencred-Text-Offset",
  "X-Opencred-Text-Returned",
  "X-Opencred-Text-Truncated",
  "X-Opencred-Text-Next-Offset",
];

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body, null, 2) + "\n", { status, headers: { ...READ_HEADERS, "Content-Type": "application/json; charset=utf-8" } });
}

export function documentsPreflight(): Response {
  return new Response(null, { status: 204, headers: READ_HEADERS });
}

/**
 * The records these views read: the state every other route reads (loadState), in which a record the
 * store holds replaces the seed record of the same id. It is kept in memory between requests, so a
 * view costs no read of every stored document, and a stored record that does not parse is skipped
 * and reported there rather than failing the request.
 */
async function records(context: ApiContext): Promise<ApiState> {
  return loadState(context.store, await context.seed());
}

function personView(person: Person) {
  return {
    id: person.id,
    slug: person.slug,
    name: person.name,
    kind: person.kind,
    role: person.role ?? null,
    description: person.description ?? null,
    aliases: person.aliases ?? [],
    public_links: person.public_links,
  };
}

function isArchived(document: Document): boolean {
  return document.archive_status !== "pending" && typeof document.text_sha256 === "string";
}

function documentView(document: Document) {
  return {
    id: document.id,
    url: document.url,
    title: document.title,
    publisher: document.publisher ?? null,
    published_at: document.published_at ?? null,
    source_kind: document.source_kind ?? null,
    forward_looking: document.forward_looking ?? null,
    archive_status: document.archive_status ?? "archived",
    person_ids: document.person_ids ?? [],
  };
}

function textPath(documentId: string): string {
  return "/api/documents/" + documentId + "/text";
}

async function guarded(run: () => Promise<Response>): Promise<Response> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof StorageNotConfiguredError) return json({ error: error.message }, 503);
    throw error;
  }
}

/** GET /api/documents/<document_id>: the document, the tracked people who speak in it, and where its archived text is. */
export function handleDocumentGet(context: ApiContext, documentId: string): Promise<Response> {
  return guarded(async () => {
    const state = await records(context);
    const document = state.documents.get(documentId);
    if (!document) return json({ error: "Document not found", document_id: documentId }, 404);
    const persons = (document.person_ids ?? []).map((id) => state.persons.get(id)).filter((p): p is Person => p !== undefined);
    return json(
      {
        document: documentView(document),
        persons: persons.map(personView),
        text_url: isArchived(document) ? textPath(document.id) : null,
      },
      200,
    );
  });
}

function listLimit(value: string | null): number {
  const n = value === null || value === "" ? MAX_DOCUMENT_LIST : Number(value);
  return Number.isInteger(n) && n > 0 ? Math.min(n, MAX_DOCUMENT_LIST) : MAX_DOCUMENT_LIST;
}

/** GET /api/documents?person_id=<id>: the person's record and the documents on their source list, newest first. */
export function handleDocumentsGet(request: Request, context: ApiContext): Promise<Response> {
  return guarded(async () => {
    const query = new URL(request.url).searchParams;
    const personId = query.get("person_id");
    if (!personId) return json({ error: "Give person_id: GET /api/documents?person_id=<person id> lists that person's source documents" }, 400);
    const state = await records(context);
    const person = state.persons.get(personId);
    if (!person) return json({ error: "Person not found", person_id: personId }, 404);
    const documents: Document[] = [];
    for (const document of state.documents.values()) {
      if (document.person_ids?.includes(person.id)) documents.push(document);
    }
    const sorted = documents.sort((a, b) => {
      const left = a.published_at?.date ?? "";
      const right = b.published_at?.date ?? "";
      return left === right ? (a.id < b.id ? -1 : 1) : left < right ? 1 : -1;
    });
    const limit = listLimit(query.get("limit"));
    return json({ person: personView(person), total: sorted.length, documents: sorted.slice(0, limit).map(documentView) }, 200);
  });
}

function wholeNumber(value: string | null, fallback: number): number {
  const n = value === null || value === "" ? fallback : Number(value);
  return Number.isInteger(n) && n >= 0 ? n : fallback;
}

/**
 * GET /api/documents/<document_id>/text[?offset=&limit=]: opencred's archived text of the document
 * as text/plain, exactly the text extraction quotes are checked against. 404 while the document is
 * still waiting to be archived. A response carries at most MAX_DOCUMENT_TEXT_CHARS characters; the
 * X-Opencred-Text-* headers say how long the whole text is and where the next part starts.
 */
export function handleDocumentTextGet(request: Request, context: ApiContext, documentId: string): Promise<Response> {
  return guarded(async () => {
    const document = (await records(context)).documents.get(documentId);
    if (!document) return json({ error: "Document not found", document_id: documentId }, 404);
    if (!isArchived(document)) {
      return json({ error: "opencred has not archived this document yet; fetch the page's raw text yourself", document_id: document.id, url: document.url, archive_status: "pending" }, 404);
    }
    const sha256 = document.text_sha256 as string;
    const text = await context.archiveStore.getText(sha256);
    if (text === null) {
      return json({ error: "opencred holds no archived text for this document; fetch the page's raw text yourself", document_id: document.id, url: document.url, archive_status: document.archive_status ?? "archived" }, 404);
    }
    const query = new URL(request.url).searchParams;
    const isLowSurrogate = (index: number) => index > 0 && index < text.length && (text.charCodeAt(index) & 0xfc00) === 0xdc00 && (text.charCodeAt(index - 1) & 0xfc00) === 0xd800;
    let offset = Math.min(wholeNumber(query.get("offset"), 0), text.length);
    if (isLowSurrogate(offset)) offset -= 1;
    const limit = Math.min(Math.max(wholeNumber(query.get("limit"), MAX_DOCUMENT_TEXT_CHARS), 1), MAX_DOCUMENT_TEXT_CHARS);
    let end = Math.min(offset + limit, text.length);
    // Never cut a character in half: a part ends before a surrogate pair rather than inside it.
    if (isLowSurrogate(end)) end = end - 1 > offset ? end - 1 : end + 1;
    const truncated = end < text.length;
    return new Response(text.slice(offset, end), {
      status: 200,
      headers: {
        ...READ_HEADERS,
        "Content-Type": "text/plain; charset=utf-8",
        "Access-Control-Expose-Headers": TEXT_HEADER_NAMES.join(", "),
        "X-Opencred-Document-Id": document.id,
        "X-Opencred-Text-Sha256": sha256,
        "X-Opencred-Text-Chars": String(text.length),
        "X-Opencred-Text-Offset": String(offset),
        "X-Opencred-Text-Returned": String(end - offset),
        "X-Opencred-Text-Truncated": String(truncated),
        ...(truncated ? { "X-Opencred-Text-Next-Offset": String(end) } : {}),
      },
    });
  });
}
