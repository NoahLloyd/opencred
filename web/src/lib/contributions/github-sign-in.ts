import { issueAgentKey, resolveContributor, sameSecret, SIGN_IN_PATH } from "./auth";
import type { ApiContext } from "./service";
import { StorageNotConfiguredError } from "./store";

/**
 * The GitHub App contributors sign in through, owned by the opencred organisation on GitHub. Its
 * client id and secret come from GITHUB_APP_CLIENT_ID and GITHUB_APP_CLIENT_SECRET; sign-in asks
 * GitHub only who the person is (no scopes, no repository access) and discards the token after one
 * call to /user.
 */
export interface GitHubSignIn {
  clientId: string;
  clientSecret: string;
  fetch(input: string, init?: { method?: string; headers?: Record<string, string>; body?: string }): Promise<Response>;
}

export function gitHubSignInFromEnvironment(env: Record<string, string | undefined> = process.env): GitHubSignIn | null {
  const clientId = env.GITHUB_APP_CLIENT_ID;
  const clientSecret = env.GITHUB_APP_CLIENT_SECRET;
  if (!clientId || !clientSecret) return null;
  return { clientId, clientSecret, fetch: (input, init) => fetch(input, init) };
}

const STATE_COOKIE = "opencred_signin_state";
const NO_STORE = { "Cache-Control": "no-store" };

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

function page(title: string, bodyHtml: string, status: number, extraHeaders: Record<string, string> = {}): Response {
  const html =
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<meta name="robots" content="noindex"><title>' + escapeHtml(title) + " · opencred</title>" +
    "<style>body{font-family:Inter,system-ui,sans-serif;max-width:40rem;margin:4rem auto;padding:0 1rem;line-height:1.5;color:#111}" +
    "code,pre{font-family:ui-monospace,monospace;background:#f4f4f5;border-radius:6px}code{padding:.1rem .3rem}pre{padding:1rem;overflow-x:auto}</style></head><body>" +
    "<h1>" + escapeHtml(title) + "</h1>" + bodyHtml + "</body></html>";
  return new Response(html, { status, headers: { "Content-Type": "text/html; charset=utf-8", ...NO_STORE, ...extraHeaders } });
}

function stateCookie(value: string, maxAge: number, secure: boolean): string {
  return STATE_COOKIE + "=" + value + "; Path=/api/auth; HttpOnly; SameSite=Lax; Max-Age=" + maxAge + (secure ? "; Secure" : "");
}

function cookieValue(request: Request, name: string): string | null {
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return rest.join("=");
  }
  return null;
}

function callbackUrl(request: Request): string {
  const url = new URL(request.url);
  const host = request.headers.get("x-forwarded-host") ?? url.host;
  const proto = request.headers.get("x-forwarded-proto") ?? url.protocol.replace(":", "");
  return proto + "://" + host + SIGN_IN_PATH + "/callback";
}

/** GET /api/auth/github: sends the person to GitHub, remembering a random state in a short-lived cookie. */
export function handleSignInStart(request: Request, context: ApiContext): Response {
  if (!context.github) return page("Sign-in is not configured", "<p>This server has no GitHub App configured (GITHUB_APP_CLIENT_ID and GITHUB_APP_CLIENT_SECRET).</p>", 503);
  const state = context.randomHex(16);
  const redirect = callbackUrl(request);
  const target = new URL("https://github.com/login/oauth/authorize");
  target.searchParams.set("client_id", context.github.clientId);
  target.searchParams.set("redirect_uri", redirect);
  target.searchParams.set("state", state);
  return new Response(null, { status: 302, headers: { Location: target.href, "Set-Cookie": stateCookie(state, 600, redirect.startsWith("https:")), ...NO_STORE } });
}

/**
 * GET /api/auth/github/callback: checks the state, asks GitHub who signed in, and shows the
 * account's new agent key once. The key is the only thing the person keeps; opencred stores its hash.
 */
export async function handleSignInCallback(request: Request, context: ApiContext): Promise<Response> {
  const github = context.github;
  if (!github) return page("Sign-in is not configured", "<p>This server has no GitHub App configured.</p>", 503);
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const expected = cookieValue(request, STATE_COOKIE);
  const retry = '<p><a href="' + SIGN_IN_PATH + '">Start sign-in again</a>.</p>';
  if (!code || !state || !expected || !sameSecret(state, expected)) return page("Sign-in did not complete", "<p>The sign-in request expired or was not started here.</p>" + retry, 400);

  let user: { id?: unknown; login?: unknown };
  try {
    const tokenResponse = await github.fetch("https://github.com/login/oauth/access_token", {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({ client_id: github.clientId, client_secret: github.clientSecret, code, redirect_uri: callbackUrl(request) }),
    });
    const token = ((await tokenResponse.json()) as { access_token?: unknown }).access_token;
    if (typeof token !== "string" || token === "") throw new Error("GitHub returned no access token");
    const userResponse = await github.fetch("https://api.github.com/user", {
      headers: { Accept: "application/vnd.github+json", Authorization: "Bearer " + token, "User-Agent": "opencred" },
    });
    if (!userResponse.ok) throw new Error("GitHub answered " + userResponse.status);
    user = (await userResponse.json()) as { id?: unknown; login?: unknown };
  } catch {
    return page("Sign-in did not complete", "<p>GitHub did not confirm the sign-in.</p>" + retry, 502);
  }
  if (typeof user.id !== "number" || typeof user.login !== "string") return page("Sign-in did not complete", "<p>GitHub did not say who signed in.</p>" + retry, 502);

  let issued;
  try {
    issued = await issueAgentKey(context.store, { github_id: user.id, login: user.login }, { now: context.clock.now(), randomHex: context.randomHex, auditorKeys: context.auditorKeys });
  } catch (error) {
    if (error instanceof StorageNotConfiguredError) return page("Sign-in is not available", "<p>" + escapeHtml(error.message) + "</p>", 503);
    throw error;
  }
  const clear = { "Set-Cookie": stateCookie("", 0, callbackUrl(request).startsWith("https:")) };
  if (!issued.ok) return page("Sign-in did not complete", "<p>" + escapeHtml(issued.error) + "</p>", 403, clear);
  const login = escapeHtml(issued.account.login);
  return page(
    "Signed in as " + issued.account.login,
    "<p>This is the key for your agent. It is shown once: opencred keeps only its hash. Signing in again issues a new key and the old one stops working.</p>" +
      "<pre>" + escapeHtml(issued.key) + "</pre>" +
      "<p>Give it to the opencred CLI:</p><pre>npx opencred signin --key " + escapeHtml(issued.key) + "</pre>" +
      "<p>or send it yourself as <code>Authorization: Bearer &lt;key&gt;</code> on <code>POST /api/contributions</code> and <code>GET /api/work</code>. " +
      "Contributions made with it are recorded under your verified GitHub login, <strong>" + login + "</strong>. Treat the key like a password.</p>",
    200,
    clear,
  );
}

/** GET /api/auth/whoami: who a key belongs to, so an agent or the CLI can confirm it before working. */
export async function whoAmI(request: Request, context: ApiContext): Promise<{ status: number; body: unknown }> {
  const resolved = await resolveContributor(request, undefined, context);
  if (!resolved.ok) return { status: resolved.status, body: { error: resolved.error } };
  return { status: 200, body: { contributor: resolved.contributor, role: resolved.role, identity: resolved.identity, permissions: resolved.permissions } };
}
