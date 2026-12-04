import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { handleSignInCallback, handleSignInStart } from "../src/lib/contributions/github-sign-in";
import { handleWhoAmIGet } from "../src/lib/contributions/handlers";
import type { ApiContext } from "../src/lib/contributions/service";
import { FileSystemRecordStore } from "../src/lib/contributions/store";
import { CLI_PUBLISHED } from "../src/lib/site";

/**
 * Sign-in as a person meets it: the first sign-in shows a key; a later one asks before replacing
 * it, because a new key stops the old one working; and the key is never part of the line a person
 * pastes into their agent.
 */
const ORIGIN = "https://opencred.ai";
let dir: string;
let context: ApiContext;
let now: number;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "opencred-signin-"));
  now = Date.parse("2026-12-04T09:30:00.000Z");
  let counter = 0;
  // Sign-in uses the record store, the clock, random values, the auditor names and the GitHub App.
  context = {
    store: new FileSystemRecordStore(dir),
    auditorKeys: new Map([["etak-labs", "auditor-secret"]]),
    clock: { now: () => new Date(now), sleep: async () => {} },
    randomHex: (bytes: number) => (++counter).toString(16).padStart(bytes * 2, "0"),
    github: {
      clientId: "Iv1.test",
      clientSecret: "shh",
      fetch: async (input: string) =>
        input === "https://github.com/login/oauth/access_token" ? Response.json({ access_token: "gho_token" }) : Response.json({ id: 42, login: "Octo-Cat" }),
    },
  } as unknown as ApiContext;
});

afterEach(() => rmSync(dir, { recursive: true, force: true }));

/** A browser's cookie jar for the site: applies every Set-Cookie of a response. */
class Browser {
  private readonly jar = new Map<string, string>();

  private take(response: Response): Response {
    for (const header of response.headers.getSetCookie()) {
      const [pair, ...attributes] = header.split(";").map((part) => part.trim());
      const [name, ...value] = pair!.split("=");
      expect(attributes).toContain("HttpOnly");
      expect(attributes).toContain("SameSite=Lax");
      expect(attributes).toContain("Path=/api/auth");
      expect(attributes).toContain("Secure");
      if (attributes.includes("Max-Age=0")) this.jar.delete(name!);
      else this.jar.set(name!, value.join("="));
    }
    return response;
  }

  cookies(): string[] {
    return [...this.jar.keys()].sort();
  }

  private request(path: string): Request {
    return new Request(ORIGIN + path, { headers: { cookie: [...this.jar].map(([name, value]) => name + "=" + value).join("; ") } });
  }

  /** Follows /api/auth/github (or a link to it) to GitHub and back, as GitHub would redirect. */
  async signIn(path = "/api/auth/github"): Promise<Response> {
    const start = this.take(handleSignInStart(this.request(path), context));
    expect(start.status).toBe(302);
    const state = new URL(start.headers.get("location")!).searchParams.get("state")!;
    return this.take(await handleSignInCallback(this.request("/api/auth/github/callback?code=the-code&state=" + state), context));
  }
}

async function whoami(key: string): Promise<number> {
  return (await handleWhoAmIGet(new Request("http://localhost/api/auth/whoami", { headers: { authorization: "Bearer " + key } }), context)).status;
}

const keyIn = (html: string) => /oc_[0-9a-f]{48}/.exec(html)?.[0] ?? null;

describe("the page a first sign-in shows", () => {
  it("shows the key as a shell line and a paste line that does not contain it", async () => {
    const browser = new Browser();
    const response = await browser.signIn();
    expect(response.status).toBe(200);
    const html = await response.text();
    const key = keyIn(html)!;
    expect(await whoami(key)).toBe(200);
    expect(browser.cookies()).toEqual([]);

    expect(html).toContain("Your agent key is ready");
    expect(html).toContain("1. Set your key in the shell your agent runs in");
    expect(html).toContain("Or give it to your agent as a secret. Do not paste the key into the prompt");
    expect(html).toContain("2. Paste this line into Claude Code, Codex or Gemini");
    // What the CLI's `signin` tells people to look for.
    expect(html).toContain('export OPENCRED_KEY=&quot;<span id="key-span">oc_0000••••••••••••');
    expect(html).toContain(">Show key</button>");
    expect(html).toContain(">Copy</button>");

    // The visible page shows the key masked; the full key exists only in the page's script, for the Show and Copy buttons.
    const visible = html.replace(/<script>[\s\S]*?<\/script>/g, "");
    expect(visible).not.toContain(key);
    // The line to paste, wherever it appears, never carries the key.
    const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((match) => match[1]!).join("\n");
    expect(scripts).toContain('var prompt="Read ' + ORIGIN + '/run.txt and check open claims.";');
    expect(html).not.toMatch(/check open claims\.[^<"]*OPENCRED_KEY/);
    expect(html).not.toContain("Use OPENCRED_KEY=");
    expect(html).not.toContain("--key");
    // npx is offered only once the CLI is on npm.
    expect(html.includes("npx opencred")).toBe(CLI_PUBLISHED);
  });
});

describe("signing in when the account already has a key", () => {
  it("asks first, with the date the key was issued, and changes nothing until the person confirms", async () => {
    const browser = new Browser();
    const first = keyIn(await (await browser.signIn()).text())!;

    now = Date.parse("2026-12-20T18:00:00.000Z");
    const asked = await browser.signIn();
    expect(asked.status).toBe(200);
    const html = await asked.text();
    expect(html).toContain("You already have a key, issued 4 December 2026. Issuing a new one stops the old one working.");
    expect(html).toContain(">Issue a new key</a>");
    expect(html).toContain(">Keep my current key</a>");
    expect(keyIn(html)).toBeNull();
    // Nothing is handed to the window that opened the popup as a new key.
    expect(html).not.toContain('"opencred:auth"');
    expect(html).toContain('"opencred:auth_kept"');
    expect(await whoami(first)).toBe(200);
    expect(browser.cookies()).toEqual(["opencred_signin_confirm"]);

    // Asking again (closing the page, signing in once more) still only asks.
    expect(keyIn(await (await new Browser().signIn()).text())).toBeNull();
    expect(await whoami(first)).toBe(200);

    // "Issue a new key" is a link that carries the confirmation; following it replaces the key.
    const link = /href="(\/api\/auth\/github\?confirm=[0-9a-f]+)"/.exec(html)![1]!;
    const replaced = await browser.signIn(link);
    const second = keyIn(await replaced.text())!;
    expect(second).not.toBe(first);
    expect(await whoami(first)).toBe(401);
    expect(await whoami(second)).toBe(200);
    expect(browser.cookies()).toEqual([]);

    // The confirmation was for that one sign-in: the next sign-in asks again.
    expect(keyIn(await (await browser.signIn()).text())).toBeNull();
    expect(await whoami(second)).toBe(200);
  });

  it("does not replace the key for a confirm link the browser was not given by the page", async () => {
    const first = keyIn(await (await new Browser().signIn()).text())!;
    // A link someone else made up, in a browser that never saw the question.
    const stranger = new Browser();
    expect(keyIn(await (await stranger.signIn("/api/auth/github?confirm=" + "0".repeat(32))).text())).toBeNull();
    // A browser that saw the question, following a link with another token.
    const asked = new Browser();
    await asked.signIn();
    expect(keyIn(await (await asked.signIn("/api/auth/github?confirm=" + "f".repeat(32))).text())).toBeNull();
    expect(keyIn(await (await asked.signIn("/api/auth/github?confirm=")).text())).toBeNull();
    expect(await whoami(first)).toBe(200);
  });

  it("does not let a confirmation for one sign-in be replayed with another sign-in's state", async () => {
    const browser = new Browser();
    const first = keyIn(await (await browser.signIn()).text())!;
    const html = await (await browser.signIn()).text();
    const link = /href="(\/api\/auth\/github\?confirm=[0-9a-f]+)"/.exec(html)![1]!;
    // The confirmed sign-in is started (its cookies name its state) but never completed...
    const started = handleSignInStart(new Request(ORIGIN + link, { headers: { cookie: "opencred_signin_confirm=" + link.split("=")[1] } }), context);
    const rotate = started.headers.getSetCookie().find((header) => header.startsWith("opencred_signin_rotate="))!.split(";")[0]!;
    // ...and a different sign-in comes back carrying that rotate cookie.
    const other = handleSignInStart(new Request(ORIGIN + "/api/auth/github"), context);
    const otherState = new URL(other.headers.get("location")!).searchParams.get("state")!;
    const response = await handleSignInCallback(
      new Request(ORIGIN + "/api/auth/github/callback?code=the-code&state=" + otherState, { headers: { cookie: "opencred_signin_state=" + otherState + "; " + rotate } }),
      context,
    );
    expect(keyIn(await response.text())).toBeNull();
    expect(await whoami(first)).toBe(200);
  });
});
