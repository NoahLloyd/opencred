import { Parser } from "htmlparser2";
import { extractText, getDocumentProxy } from "unpdf";

export type ExtractedTextFormat = "html" | "pdf" | "text";

export interface ExtractedPageText {
  format: ExtractedTextFormat;
  /** Readable text: block elements and PDF lines on their own lines, inline whitespace collapsed. */
  text: string;
  /** The HTML <title> or the PDF's Title metadata, if any. */
  title: string | null;
}

export class TextExtractionError extends Error {
  constructor(
    readonly code: "unsupported_content_type" | "extraction_failed",
    message: string,
  ) {
    super(`${code}: ${message}`);
    this.name = "TextExtractionError";
  }
}

const SKIPPED_ELEMENTS: ReadonlySet<string> = new Set([
  "script",
  "style",
  "noscript",
  "template",
  "svg",
  "math",
  "iframe",
  "object",
  "embed",
  "canvas",
]);

const BLOCK_ELEMENTS: ReadonlySet<string> = new Set([
  "address", "article", "aside", "blockquote", "body", "br", "caption", "dd", "details", "dialog", "div",
  "dl", "dt", "fieldset", "figcaption", "figure", "footer", "form", "h1", "h2", "h3", "h4", "h5", "h6",
  "header", "hgroup", "hr", "html", "li", "main", "nav", "ol", "p", "pre", "section", "summary", "table",
  "tbody", "td", "tfoot", "th", "thead", "tr", "ul",
]);

const PREFORMATTED_ELEMENTS: ReadonlySet<string> = new Set(["pre", "textarea", "listing", "plaintext"]);

function tidyLines(text: string): string {
  return text
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Extracts readable text from HTML: entities decoded, script, style and other non-text elements
 * dropped, inline whitespace collapsed as a browser renders it, and a line break at every block
 * element boundary and <br>. The <title> is returned separately and is not part of the text.
 */
export function extractHtmlText(html: string): { text: string; title: string | null } {
  const parts: string[] = [];
  let title = "";
  let skipDepth = 0;
  let preDepth = 0;
  let inTitle = false;
  const parser = new Parser(
    {
      onopentag(name) {
        if (skipDepth > 0 || SKIPPED_ELEMENTS.has(name)) {
          skipDepth++;
          return;
        }
        if (name === "title") inTitle = true;
        if (PREFORMATTED_ELEMENTS.has(name)) preDepth++;
        if (BLOCK_ELEMENTS.has(name)) parts.push("\n");
      },
      onclosetag(name) {
        if (skipDepth > 0) {
          skipDepth--;
          return;
        }
        if (name === "title") inTitle = false;
        if (PREFORMATTED_ELEMENTS.has(name) && preDepth > 0) preDepth--;
        if (BLOCK_ELEMENTS.has(name)) parts.push("\n");
      },
      ontext(text) {
        if (skipDepth > 0) return;
        if (inTitle) {
          title += text;
          return;
        }
        parts.push(preDepth > 0 ? text : text.replace(/[ \t\n\r\f]+/g, " "));
      },
    },
    { decodeEntities: true, lowerCaseTags: true, recognizeSelfClosing: false },
  );
  parser.write(html);
  parser.end();
  const cleanTitle = title.replace(/[ \t\n\r\f]+/g, " ").trim();
  return { text: tidyLines(parts.join("")), title: cleanTitle === "" ? null : cleanTitle };
}

/**
 * Extracts the text layer of a PDF with PDF.js (through unpdf), keeping each text line on its own
 * line and pages separated by a line break, so the quote check can see line-break hyphenation.
 */
export async function extractPdfText(bytes: Uint8Array): Promise<{ text: string; title: string | null }> {
  const pdf = await getDocumentProxy(new Uint8Array(bytes), { verbosity: 0 });
  try {
    const { text } = await extractText(pdf, { mergePages: true });
    const metadata = await pdf.getMetadata().catch(() => null);
    const info = metadata?.info as { Title?: unknown } | undefined;
    const rawTitle = typeof info?.Title === "string" ? info.Title.trim() : "";
    return { text: tidyLines(text), title: rawTitle === "" ? null : rawTitle };
  } finally {
    await pdf.loadingTask.destroy();
  }
}

function mediaType(contentType: string | null): string {
  return (contentType ?? "").split(";")[0]!.trim().toLowerCase();
}

function declaredCharset(contentType: string | null): string | null {
  const match = /;\s*charset\s*=\s*"?([^";\s]+)/i.exec(contentType ?? "");
  return match?.[1] ?? null;
}

function decode(bytes: Uint8Array, charset: string | null): string {
  if (charset !== null) {
    try {
      return new TextDecoder(charset as ConstructorParameters<typeof TextDecoder>[0]).decode(bytes);
    } catch {
      // Unknown label: fall back to UTF-8 below.
    }
  }
  return new TextDecoder("utf-8").decode(bytes);
}

function startsWithBytes(bytes: Uint8Array, prefix: string): boolean {
  for (let i = 0; i < prefix.length; i++) if (bytes[i] !== prefix.charCodeAt(i)) return false;
  return true;
}

function looksLikeHtml(bytes: Uint8Array): boolean {
  const head = new TextDecoder("utf-8").decode(bytes.subarray(0, 512)).trimStart().toLowerCase();
  return head.startsWith("<!doctype html") || head.startsWith("<html");
}

function htmlCharset(bytes: Uint8Array): string | null {
  const head = new TextDecoder("latin1").decode(bytes.subarray(0, 1024));
  return /<meta[^>]+charset\s*=\s*["']?([\w-]+)/i.exec(head)?.[1] ?? null;
}

/**
 * Turns a fetched body into text by format. PDF is recognised by its media type or its %PDF- header;
 * HTML by text/html or application/xhtml+xml (or an HTML start when no type is given); plain text by
 * text/plain. Other types are refused. Text is decoded with the declared charset (for HTML, the HTTP
 * header first, then a <meta> charset), falling back to UTF-8.
 */
export async function extractPageText(body: Uint8Array, contentType: string | null): Promise<ExtractedPageText> {
  const type = mediaType(contentType);
  if (type === "application/pdf" || startsWithBytes(body, "%PDF-")) {
    try {
      return { format: "pdf", ...(await extractPdfText(body)) };
    } catch (error) {
      throw new TextExtractionError("extraction_failed", `could not read PDF: ${(error as Error).message}`);
    }
  }
  if (type === "text/html" || type === "application/xhtml+xml" || (type === "" && looksLikeHtml(body))) {
    const html = decode(body, declaredCharset(contentType) ?? htmlCharset(body));
    return { format: "html", ...extractHtmlText(html) };
  }
  if (type === "text/plain") {
    return { format: "text", text: tidyLines(decode(body, declaredCharset(contentType)).replace(/\r\n?/g, "\n")), title: null };
  }
  throw new TextExtractionError("unsupported_content_type", `cannot extract text from ${type === "" ? "an untyped body" : type}`);
}
