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
