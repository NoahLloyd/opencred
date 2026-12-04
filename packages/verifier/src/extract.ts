import { countQuoteWords, MIN_QUOTE_WORDS, normalizeQuoteCheckText } from "@opencred/core";
import { Parser } from "htmlparser2";
import { extractText, getDocumentProxy } from "unpdf";

export type ExtractedTextFormat = "html" | "pdf" | "text";

/** What part of a page an extracted text covers when it is not the whole page. */
export type ExtractedTextScope = "main_post";

export interface ExtractedPageText {
  format: ExtractedTextFormat;
  /** Readable text: block elements and PDF lines on their own lines, inline whitespace collapsed. */
  text: string;
  /** The HTML <title> or the PDF's Title metadata, if any. */
  title: string | null;
  /**
   * Present when the text is only part of the page. "main_post": the main post of an X (Twitter)
   * status page and nothing else on it (no replies, no other accounts' posts, no site text).
   */
  text_scope?: ExtractedTextScope;
  /**
   * True when the page gave only the start of the main post (its metadata cuts a long post short and
   * the full text could not be read consistently), so the text is that start, cut back to a whole word.
   */
  text_truncated?: true;
}

/**
 * Why a fetched body gave no text to archive:
 *
 * - unsupported_content_type, extraction_failed: the body is not HTML, PDF or plain text, or could not be read.
 * - no_main_post: the page is on X (Twitter) and is not a status page, or its metadata does not hold the post.
 * - no_text: the page has fewer words of text than the shortest quote that can verify.
 * - sign_in_redirect: the fetch was redirected to a sign-in page.
 * - interstitial: a short page carrying the wording of a robot check or sign-in wall.
 */
export type TextExtractionErrorCode =
  | "unsupported_content_type"
  | "extraction_failed"
  | "no_main_post"
  | "no_text"
  | "sign_in_redirect"
  | "interstitial";

export class TextExtractionError extends Error {
  constructor(
    readonly code: TextExtractionErrorCode,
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

function hostIs(hostname: string, domain: string): boolean {
  return hostname === domain || hostname.endsWith(`.${domain}`);
}

function parseUrl(url: string | null | undefined): URL | null {
  if (!url) return null;
  try {
    return new URL(url);
  } catch {
    return null;
  }
}

/** True for a URL on x.com or twitter.com, or a subdomain of either. */
export function isXUrl(url: string | null | undefined): boolean {
  const parsed = parseUrl(url);
  if (!parsed) return false;
  const host = parsed.hostname.toLowerCase();
  return hostIs(host, "x.com") || hostIs(host, "twitter.com");
}

const X_STATUS_PATH = /^\/(?:i\/web\/|i\/|[^/]+\/)status(?:es)?\/\d+(?:\/|$)/;

/** True for the URL of one post on X (Twitter): /<account>/status/<id>, /i/status/<id> or /i/web/status/<id>. */
export function isXStatusUrl(url: string | null | undefined): boolean {
  const parsed = parseUrl(url);
  return parsed !== null && isXUrl(url) && X_STATUS_PATH.test(parsed.pathname);
}

const X_TITLE = /^[\s\S]*? on (?:X|Twitter): "([\s\S]*)" \/ (?:X|Twitter)$/;
const X_HEADING = /^[\s\S]*? on (?:X|Twitter): "([\s\S]*)"$/;
const ELLIPSIS_END = /(?:…|\.\.\.)$/;

function squash(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

/** The text without a final ellipsis, and whether it had one. */
function withoutEllipsis(text: string): { stem: string; cut: boolean } {
  const trimmed = text.trim();
  return ELLIPSIS_END.test(trimmed) ? { stem: trimmed.replace(ELLIPSIS_END, ""), cut: true } : { stem: trimmed, cut: false };
}

/**
 * Reads the main post of an X (Twitter) status page from the page's own metadata, and nothing else:
 * the body of a status page also carries replies, other accounts' posts and sign-in text, none of
 * which the account in the URL said.
 *
 * The post text is the og:description (or, without one, the quoted part of the <title>
 * `Name on X: "text" / X`); when the page has both they must agree, one being the start of the other.
 * X cuts both short for a long post and ends them with an ellipsis. The page's first <h1> then holds
 * `Name on X: "full text"`: it is used only when it starts with the metadata text, so the body is
 * never trusted for more than completing what the metadata began. Otherwise the text is the metadata
 * text without the ellipsis, cut back to a whole word, and truncated is true.
 *
 * Returns null when the page has no such metadata (for example a sign-in or error page).
 */
export function extractXMainPost(html: string): { text: string; title: string | null; truncated: boolean } | null {
  let title = "";
  let titles = 0;
  let heading = "";
  let headings = 0;
  let description: string | null = null;
  let inTitle = false;
  let headingDepth = 0;
  let skipDepth = 0;
  const parser = new Parser(
    {
      onopentag(name, attributes) {
        if (skipDepth > 0 || SKIPPED_ELEMENTS.has(name)) {
          skipDepth++;
          return;
        }
        if (name === "title" && ++titles === 1) inTitle = true;
        if (name === "h1") {
          headings++;
          headingDepth++;
        }
        if (name === "meta" && description === null && (attributes.property ?? attributes.name) === "og:description" && attributes.content !== undefined) {
          description = attributes.content;
        }
      },
      onclosetag(name) {
        if (skipDepth > 0) {
          skipDepth--;
          return;
        }
        if (name === "title") inTitle = false;
        if (name === "h1" && headingDepth > 0) headingDepth--;
      },
      ontext(text) {
        if (skipDepth > 0) return;
        if (inTitle) title += text;
        else if (headingDepth > 0 && headings === 1) heading += text;
      },
    },
    { decodeEntities: true, lowerCaseTags: true, recognizeSelfClosing: false },
  );
  parser.write(html);
  parser.end();

  const cleanTitle = squash(title);
  const fromTitle = X_TITLE.exec(title.trim())?.[1] ?? null;
  const metadata = (description as string | null) ?? fromTitle;
  if (metadata === null) return null;
  const { stem, cut } = withoutEllipsis(metadata);
  if (description !== null && fromTitle !== null) {
    const a = squash(stem);
    const b = squash(withoutEllipsis(fromTitle).stem);
    if (!a.startsWith(b) && !b.startsWith(a)) return null;
  }
  let text = metadata.trim();
  let truncated = false;
  if (cut) {
    const full = X_HEADING.exec(heading.trim())?.[1] ?? null;
    if (full !== null && squash(stem) !== "" && squash(full).startsWith(squash(stem))) {
      text = full;
    } else {
      // Only the start of the post is known: drop the ellipsis and the word it cut.
      text = /\s$/.test(stem) ? stem : stem.replace(/\S+$/, "");
      truncated = true;
    }
  }
  text = tidyLines(text.replace(/\r\n?/g, "\n"));
  if (text === "") return null;
  return { text, title: cleanTitle === "" ? null : cleanTitle, truncated };
}

/**
 * Turns a fetched body into text by format. PDF is recognised by its media type or its %PDF- header;
 * HTML by text/html or application/xhtml+xml (or an HTML start when no type is given); plain text by
 * text/plain. Other types are refused. Text is decoded with the declared charset (for HTML, the HTTP
 * header first, then a <meta> charset), falling back to UTF-8.
 *
 * When url (the URL the body came from, after redirects) is on X (Twitter), only the main post of a
 * status page is extracted (see extractXMainPost) and the result says so in text_scope. Any other
 * page there is refused with no_main_post, since its text mixes several accounts' posts with site text.
 */
export async function extractPageText(body: Uint8Array, contentType: string | null, url?: string | null): Promise<ExtractedPageText> {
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
    if (isXUrl(url)) {
      if (!isXStatusUrl(url)) throw new TextExtractionError("no_main_post", "only single posts (status pages) are read from X");
      const post = extractXMainPost(html);
      if (post === null) throw new TextExtractionError("no_main_post", "the page's metadata does not hold the post");
      return { format: "html", text: post.text, title: post.title, text_scope: "main_post", ...(post.truncated ? { text_truncated: true as const } : {}) };
    }
    return { format: "html", ...extractHtmlText(html) };
  }
  if (type === "text/plain") {
    return { format: "text", text: tidyLines(decode(body, declaredCharset(contentType)).replace(/\r\n?/g, "\n")), title: null };
  }
  throw new TextExtractionError("unsupported_content_type", `cannot extract text from ${type === "" ? "an untyped body" : type}`);
}

/** Words of text a page needs to be archived: the length of the shortest quote that can verify. */
export const MIN_ARCHIVE_WORDS = MIN_QUOTE_WORDS;

/** Only HTML pages with less text than this (in characters) are tested for interstitial wording. */
export const INTERSTITIAL_MAX_CHARS = 2000;

/**
 * Wording of robot checks and sign-in walls, lowercase. A page is refused only when its text is
 * shorter than INTERSTITIAL_MAX_CHARS and its title or text contains one of these, so an article
 * that discusses such a page is not refused for it.
 */
export const INTERSTITIAL_MARKERS: readonly string[] = [
  "just a moment...",
  "attention required! | cloudflare",
  "verify you are human",
  "verifying you are human",
  "checking your browser before accessing",
  "checking if the site connection is secure",
  "enable javascript and cookies to continue",
  "unusual traffic from your computer network",
  "are you a robot",
  "pardon our interruption",
  "press & hold to confirm you are",
  "please enable js and disable any ad blocker",
  "javascript is not available.",
  "sign in to continue",
  "log in to continue",
  "sign in to view",
  "log in to view",
  "log in or sign up to view",
  "you must be logged in",
  "you must log in",
];

const SIGN_IN_PATH_SEGMENTS: ReadonlySet<string> = new Set(["login", "log-in", "signin", "sign-in", "sign_in", "authwall"]);

function hasSignInSegment(url: string | null | undefined): boolean {
  const parsed = parseUrl(url);
  if (parsed === null) return false;
  return parsed.pathname
    .toLowerCase()
    .split("/")
    .some((segment) => SIGN_IN_PATH_SEGMENTS.has(segment.replace(/\.[a-z0-9]+$/, "")));
}

/** Where a text came from, for the redirect test of archiveRefusal. */
export interface ArchiveRefusalContext {
  /** The URL as cited. */
  url?: string | null;
  /** The URL the body came from after redirects. */
  finalUrl?: string | null;
}

export interface ArchiveRefusal {
  code: "no_text" | "sign_in_redirect" | "interstitial";
  message: string;
}

/**
 * Says why an extracted text must not be stored as a document's text, or null when it may be. The
 * tests are mechanical and err towards keeping a page:
 *
 * - no_text: the text has fewer than MIN_ARCHIVE_WORDS (three) words, in any format. No quote could
 *   verify against it. A page that needs scripts or a sign-in to show anything extracts to this.
 * - sign_in_redirect: the fetch was redirected to a URL with a path segment login, log-in, signin,
 *   sign-in, sign_in or authwall (with or without a file extension) that the cited URL does not have.
 * - interstitial: an HTML page whose text is shorter than INTERSTITIAL_MAX_CHARS and whose title or
 *   text contains one of INTERSTITIAL_MARKERS. Not applied to a main post, whose text is the post only.
 *
 * A page that passes may still be a wall this does not recognise; quotes are then not found in it.
 */
export function archiveRefusal(
  page: Pick<ExtractedPageText, "format" | "text" | "title" | "text_scope">,
  context: ArchiveRefusalContext = {},
): ArchiveRefusal | null {
  let words = 0;
  for (const token of page.text.matchAll(/\S+/gu)) {
    words += countQuoteWords(normalizeQuoteCheckText(token[0]));
    if (words >= MIN_ARCHIVE_WORDS) break;
  }
  if (words < MIN_ARCHIVE_WORDS) return { code: "no_text", message: `the page has ${words === 0 ? "no" : "almost no"} readable text` };
  if (context.finalUrl && context.url && context.finalUrl !== context.url && hasSignInSegment(context.finalUrl) && !hasSignInSegment(context.url)) {
    return { code: "sign_in_redirect", message: "the page redirects to a sign-in page" };
  }
  if (page.format === "html" && page.text_scope === undefined && page.text.length < INTERSTITIAL_MAX_CHARS) {
    const haystack = `${page.title ?? ""}\n${page.text}`
      .toLowerCase()
      .replace(/[‘’]/g, "'")
      .replace(/…/g, "...")
      .replace(/\s+/g, " ");
    const marker = INTERSTITIAL_MARKERS.find((candidate) => haystack.includes(candidate));
    if (marker !== undefined) return { code: "interstitial", message: `the page is a robot check or sign-in page ("${marker}")` };
  }
  return null;
}
