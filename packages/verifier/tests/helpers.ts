import type { TransportRequest, TransportResponse, VerifierClock } from "../src/index.js";

/** A clock that stands still until a test advances it; sleeps are recorded and return at once. */
export class FakeClock implements VerifierClock {
  readonly sleeps: number[] = [];
  private time: number;

  constructor(start = "2026-12-03T00:00:00.000Z") {
    this.time = Date.parse(start);
  }

  now(): Date {
    return new Date(this.time);
  }

  async sleep(ms: number): Promise<void> {
    this.sleeps.push(ms);
  }

  advance(ms: number): void {
    this.time += ms;
  }
}

export type FakeRoute = TransportResponse | ((request: TransportRequest) => Promise<TransportResponse> | TransportResponse);

/** Transport that answers from a table of URLs and records every request; it never touches the network. */
export class FakeTransport {
  readonly requests: TransportRequest[] = [];

  constructor(private readonly routes: Record<string, FakeRoute>) {}

  readonly send = async (request: TransportRequest): Promise<TransportResponse> => {
    this.requests.push(request);
    const route = this.routes[request.url.href];
    if (route === undefined) return { status: 404, headers: {}, body: new Uint8Array() };
    return typeof route === "function" ? route(request) : route;
  };
}

export function html(body: string, status = 200): TransportResponse {
  return { status, headers: { "content-type": "text/html; charset=utf-8" }, body: new TextEncoder().encode(body) };
}

function escapeHtml(text: string): string {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

function cutWithEllipsis(text: string, length: number): string {
  return text.length <= length ? text : `${text.slice(0, length - 1)}…`;
}

export interface XStatusPageOptions {
  /** Display name of the account. */
  name: string;
  /** Full text of the main post. */
  text: string;
  /** og:description content; defaults to the text cut to 300 characters with an ellipsis. null leaves the tag out. */
  description?: string | null;
  /** Quoted text in the <title>; defaults to the text cut to 280 characters with an ellipsis. null leaves the title out. */
  titleText?: string | null;
  /** Quoted text in the <h1>; defaults to the full text. null leaves the heading out. */
  headingText?: string | null;
  /** Replies and other posts shown under the main post, as [account name, text]. */
  others?: readonly (readonly [string, string])[];
}

/**
 * A page shaped like an X status page as the verifier's fetcher receives it: the post in the <title>
 * and og:description (cut short with an ellipsis when long), the full post in the first <h1>, and a
 * body that also carries sign-in text, replies and other accounts' posts.
 */
export function xStatusPage(options: XStatusPageOptions): string {
  const { name, text, others = [] } = options;
  const description = options.description === undefined ? cutWithEllipsis(text, 300) : options.description;
  const titleText = options.titleText === undefined ? cutWithEllipsis(text, 280) : options.titleText;
  const headingText = options.headingText === undefined ? text : options.headingText;
  return [
    "<!DOCTYPE html>",
    '<html lang="en"><head><meta charset="utf-8">',
    titleText === null ? "" : `<title>${escapeHtml(`${name} on X: "${titleText}" / X`)}</title>`,
    '<meta property="og:type" content="article">',
    `<meta property="og:title" content="${escapeHtml(`${name} on X`)}">`,
    description === null ? "" : `<meta property="og:description" content="${escapeHtml(description)}">`,
    "</head><body><div>",
    headingText === null ? "" : `<h1>${escapeHtml(`${name} on X: "${headingText}"`)}</h1>`,
    "<div>Don’t miss what’s happening</div><div>People on X are the first to know.</div>",
    '<a href="/login">Log in</a><a href="/i/flow/signup">Sign up</a>',
    `<article><div>${escapeHtml(name)}</div><div><span>${escapeHtml(text)}</span></div><div>9:15 AM · Jan 6, 2026</div></article>`,
    ...others.map(([account, post]) => `<article><div>${escapeHtml(account)}</div><div><span>${escapeHtml(post)}</span></div></article>`),
    "<div>New to X?</div><div>Sign up now to get your own personalized timeline!</div>",
    "</div></body></html>",
  ].join("\n");
}

export function redirect(location: string, status = 302): TransportResponse {
  return { status, headers: { location }, body: new Uint8Array() };
}

/** DNS answers from a table; unknown names fail like NXDOMAIN. */
export function fakeResolver(table: Record<string, string[]>) {
  const lookups: string[] = [];
  const resolve = async (hostname: string): Promise<string[]> => {
    lookups.push(hostname);
    const answer = table[hostname];
    if (!answer) throw new Error(`ENOTFOUND ${hostname}`);
    return answer;
  };
  return { resolve, lookups };
}

export async function readFixture(name: string): Promise<Uint8Array> {
  return new Uint8Array(await Bun.file(new URL(`./fixtures/${name}`, import.meta.url)).arrayBuffer());
}
