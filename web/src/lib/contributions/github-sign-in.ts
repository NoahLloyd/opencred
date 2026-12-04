import { CLI_PUBLISHED } from "../site";
import { issueAgentKey, RESERVED_HANDLES, resolveContributor, sameSecret, SIGN_IN_PATH, type Account } from "./auth";
import type { ApiContext } from "./service";
import { StorageNotConfiguredError } from "./store";
import {
  createOneTimeKeyCookie,
  createWebSessionCookie,
  sanitizeNextPath,
} from "./web-session";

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
/** Set with the page that asks before replacing a key; its value must come back in the link the person follows. */
const CONFIRM_COOKIE = "opencred_signin_confirm";
/** Set when the person confirmed: names the one sign-in (by its state) that may replace the account's key. */
const ROTATE_COOKIE = "opencred_signin_rotate";
/** Set to "web" when signing in to the site (GET /api/auth/github?mode=web) without rotating an active key. */
const MODE_COOKIE = "opencred_signin_mode";
/** Optional relative redirect path after a web sign-in completes. */
const NEXT_COOKIE = "opencred_signin_next";
const COOKIE_SECONDS = 600;
const NO_STORE = { "Cache-Control": "no-store" };

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

function safeJsonForScript(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

function maskKey(key: string): string {
  if (key.length <= 10) return "oc_••••••••••••";
  return key.slice(0, 7) + "••••••••••••" + key.slice(-4);
}

function requestOrigin(request: Request): string {
  const url = new URL(request.url);
  const host = request.headers.get("x-forwarded-host") ?? url.host;
  const proto = request.headers.get("x-forwarded-proto") ?? url.protocol.replace(":", "");
  return proto + "://" + host;
}

const SHARED_STYLES = [
  "*{box-sizing:border-box;margin:0;padding:0}",
  "body{font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;background:#F7F7F8;color:#141414;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px;-webkit-font-smoothing:antialiased}",
  ".card{width:100%;max-width:484px;background:#fff;border-radius:22px;overflow:hidden;box-shadow:0 0 0 1px rgba(0,0,0,.06),0 2px 4px rgba(0,0,0,.03),0 16px 40px -8px rgba(0,0,0,.11)}",
  ".body{padding:24px}",
  ".brand{display:flex;align-items:center;justify-content:space-between;margin-bottom:18px}",
  ".brand-left{display:inline-flex;align-items:center;gap:8px;font-size:14px;font-weight:500;color:#141414;text-decoration:none}",
  ".badge{display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:999px;background:#ECFDF5;border:1px solid #D1FAE5;color:#18794E;font-size:12px;font-weight:500}",
  ".badge-dot{width:6px;height:6px;border-radius:999px;background:#18794E}",
  "h1{font-size:18px;font-weight:500;line-height:24px;letter-spacing:-.02em;color:#141414}",
  ".sub{margin-top:6px;font-size:13.5px;line-height:20px;color:#6B6B6B}",
  ".term{margin-top:18px;background:linear-gradient(180deg,#1E1E21 0%,#141416 100%);border-radius:14px;padding:13px 14px 14px;color:#F4F4F5;box-shadow:inset 0 1px 0 rgba(255,255,255,.08),0 10px 24px -8px rgba(0,0,0,.28)}",
  ".term-bar{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px}",
  ".term-label{font-size:11.5px;color:rgba(255,255,255,.55)}",
  ".term-actions{display:flex;align-items:center;gap:6px}",
  ".btn-ghost{height:25px;padding:0 9px;border-radius:999px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.07);color:#F4F4F5;font:500 11.5px/1 Inter,system-ui,sans-serif;cursor:pointer}",
  ".btn-ghost:hover{background:rgba(255,255,255,.14)}",
  ".btn-copy{height:25px;padding:0 10px;border-radius:999px;border:1px solid rgba(255,255,255,.18);background:#fff;color:#141414;font:500 11.5px/1 Inter,system-ui,sans-serif;cursor:pointer}",
  ".btn-copy.done{background:#18794E;border-color:#18794E;color:#fff}",
  ".code{font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:12.5px;line-height:20px;word-break:break-word;cursor:pointer}",
  ".url{color:#A7F3D0}",
  ".note{margin-top:10px;font-size:12px;line-height:17px;color:#8A8A8A}",
  ".step{margin-top:18px;font-size:13px;font-weight:500;line-height:18px;color:#141414}",
  ".step+.term{margin-top:8px}",
  "details{margin-top:14px;border:1px solid #EFEFEF;border-radius:12px;background:#FAFAFA;padding:10px 12px}",
  "summary{font-size:12.5px;font-weight:500;color:#4A4A4A;cursor:pointer;list-style:none;display:flex;align-items:center;justify-content:space-between}",
  "summary::-webkit-details-marker{display:none}",
  ".save-list{margin-top:10px;display:flex;flex-direction:column;gap:8px}",
  ".save-item{background:#fff;border:1px solid #ECECEC;border-radius:9px;padding:8px 10px}",
  ".save-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:4px;font-size:11px;color:#8A8A8A}",
  ".save-btn{border:none;background:none;font:500 11.5px Inter,system-ui,sans-serif;color:#141414;cursor:pointer}",
  "pre{font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:11.5px;line-height:17px;color:#1C1C1C;white-space:pre-wrap;word-break:break-all}",
  ".err-actions{margin-top:18px;display:flex;align-items:center;gap:10px}",
  ".btn-dark{display:inline-flex;align-items:center;justify-content:center;height:36px;padding:0 16px;border-radius:999px;background:linear-gradient(180deg,#2A2A2D 0%,#141416 100%);color:#fff;font-size:13px;font-weight:500;text-decoration:none}",
  ".btn-sec{display:inline-flex;align-items:center;justify-content:center;height:36px;padding:0 14px;border-radius:999px;border:1px solid #E5E5E5;background:#fff;color:#141414;font-size:13px;font-weight:500;text-decoration:none}",
  ".foot{display:flex;align-items:center;justify-content:space-between;padding:12px 24px;background:#FAFAFA;border-top:1px solid #F0F0F0;font-size:12px;color:#6B6B6B}",
  ".foot a{color:#6B6B6B;text-decoration:none}",
  ".foot a:hover{color:#141414}",
].join("");

const LOGO_SVG =
  '<svg width="16" height="16" viewBox="0 0 20 20" fill="none" aria-hidden="true">' +
  '<circle cx="10" cy="10" r="8.25" stroke="#1C1C1C" stroke-width="1.6"/>' +
  '<path d="M10 10V4.5A5.5 5.5 0 1 1 6.2 14Z" fill="#1C1C1C"/></svg>';

function popupHandoffScript(payload: Record<string, unknown>): string {
  return (
    "<script>(function(){" +
    "var p=" + safeJsonForScript(payload) + ";" +
    "var sent=false;" +
    "try{if(window.opener&&window.opener!==window){window.opener.postMessage(p,window.location.origin);sent=true;}}catch(e){}" +
    "try{if(typeof BroadcastChannel!=='undefined'){" +
    "var ch=new BroadcastChannel('opencred-auth');" +
    "ch.onmessage=function(ev){if(ev.data&&ev.data.type==='opencred:auth_ack'){ch.close();window.close();}};" +
    "ch.postMessage(p);" +
    "if(sent){setTimeout(function(){ch.close();window.close();},140);}" +
    "}else if(sent){window.close();}}catch(e){if(sent)window.close();}" +
    "})();</script>"
  );
}

interface PageOptions {
  /** Set-Cookie header values. */
  cookies?: string[];
  /** Sent to the window that opened this page (the connect-agent modal), which then closes this popup. */
  handoff?: Record<string, unknown>;
  script?: string;
}

function page(title: string, bodyHtml: string, status: number, options: PageOptions = {}): Response {
  const html =
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<meta name="robots" content="noindex"><title>' + escapeHtml(title) + " · opencred</title>" +
    "<style>" + SHARED_STYLES + "</style></head><body>" +
    '<main class="card">' + bodyHtml + "</main>" +
    (options.handoff ? popupHandoffScript(options.handoff) : "") +
    (options.script ?? "") +
    "</body></html>";
  const headers = new Headers({ "Content-Type": "text/html; charset=utf-8", ...NO_STORE });
  for (const cookie of options.cookies ?? []) headers.append("Set-Cookie", cookie);
  return new Response(html, { status, headers });
}

function errorPage(title: string, message: string, status: number, options: { retry?: boolean; cookies?: string[] } = {}): Response {
  const actions =
    '<div class="err-actions">' +
    (options.retry ? '<a class="btn-dark" href="' + SIGN_IN_PATH + '">Try again</a>' : "") +
    '<a class="btn-sec" href="/">Back to opencred</a></div>';
  const body =
    '<div class="body">' +
    '<div class="brand"><a class="brand-left" href="/">' + LOGO_SVG + "<span>opencred</span></a></div>" +
    "<h1>" + escapeHtml(title) + "</h1>" +
    '<p class="sub">' + escapeHtml(message) + "</p>" +
    actions +
    "</div>";
  return page(title, body, status, { cookies: options.cookies, handoff: { type: "opencred:auth_error", status, title, message } });
}

function cookie(name: string, value: string, maxAge: number, secure: boolean): string {
  return name + "=" + value + "; Path=/api/auth; HttpOnly; SameSite=Lax; Max-Age=" + maxAge + (secure ? "; Secure" : "");
}

function cookieValue(request: Request, name: string): string | null {
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return rest.join("=");
  }
  return null;
}

function callbackUrl(request: Request): string {
  return requestOrigin(request) + SIGN_IN_PATH + "/callback";
}

/**
 * GET /api/auth/github: sends the person to GitHub, remembering a random state in a short-lived
 * cookie. With `?confirm=<token>` matching the cookie set by the "you already have a key" page, it
 * also marks this one sign-in as allowed to replace the account's key.
 */
export function handleSignInStart(request: Request, context: ApiContext): Response {
  if (!context.github) {
    return errorPage(
      "Sign-in is not configured",
      "This server has no GitHub App configured (GITHUB_APP_CLIENT_ID and GITHUB_APP_CLIENT_SECRET).",
      503,
    );
  }
  const state = context.randomHex(16);
  const redirect = callbackUrl(request);
  const secure = redirect.startsWith("https:");
  const target = new URL("https://github.com/login/oauth/authorize");
  target.searchParams.set("client_id", context.github.clientId);
  target.searchParams.set("redirect_uri", redirect);
  target.searchParams.set("state", state);

  const searchParams = new URL(request.url).searchParams;
  const webMode = searchParams.get("mode") === "web";
  const nextParam = webMode ? sanitizeNextPath(searchParams.get("next"), "") : "";
  const confirm = searchParams.get("confirm");
  const expected = cookieValue(request, CONFIRM_COOKIE);
  const confirmed = !webMode && Boolean(confirm) && Boolean(expected) && sameSecret(confirm!, expected!);
  const headers = new Headers({ Location: target.href, ...NO_STORE });
  headers.append("Set-Cookie", cookie(STATE_COOKIE, state, COOKIE_SECONDS, secure));
  if (webMode) {
    headers.append("Set-Cookie", cookie(MODE_COOKIE, "web", COOKIE_SECONDS, secure));
    if (nextParam) headers.append("Set-Cookie", cookie(NEXT_COOKIE, encodeURIComponent(nextParam), COOKIE_SECONDS, secure));
    else if (cookieValue(request, NEXT_COOKIE) !== null) headers.append("Set-Cookie", cookie(NEXT_COOKIE, "", 0, secure));
  } else {
    if (cookieValue(request, MODE_COOKIE) !== null) headers.append("Set-Cookie", cookie(MODE_COOKIE, "", 0, secure));
    if (cookieValue(request, NEXT_COOKIE) !== null) headers.append("Set-Cookie", cookie(NEXT_COOKIE, "", 0, secure));
  }
  if (confirmed) headers.append("Set-Cookie", cookie(ROTATE_COOKIE, state, COOKIE_SECONDS, secure));
  else if (cookieValue(request, ROTATE_COOKIE) !== null) headers.append("Set-Cookie", cookie(ROTATE_COOKIE, "", 0, secure));
  if (expected !== null) headers.append("Set-Cookie", cookie(CONFIRM_COOKIE, "", 0, secure));
  return new Response(null, { status: 302, headers });
}

/** A date as a person reads it, in UTC: "4 December 2026". */
function longDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

function brand(login: string): string {
  return (
    '<div class="brand">' +
    '<a class="brand-left" href="/">' + LOGO_SVG + "<span>opencred</span></a>" +
    '<span class="badge"><span class="badge-dot"></span>Signed in as ' + escapeHtml(login) + "</span>" +
    "</div>"
  );
}

/**
 * Shown instead of a new key when the account already has one: a new key stops the old one working,
 * so the person is asked first. Nothing is issued or changed by showing it. "Issue a new key" starts
 * one more sign-in that carries the confirmation; "Keep my current key" changes nothing.
 */
function keepOrReplacePage(account: Account, token: string, secure: boolean): Response {
  const title = "You already have a key";
  const body =
    '<div class="body">' +
    brand(account.login) +
    "<h1>" + title + "</h1>" +
    '<p class="sub">You already have a key, issued ' + escapeHtml(longDate(account.key_issued_at)) + ". Issuing a new one stops the old one working.</p>" +
    '<div class="err-actions">' +
    '<a class="btn-dark" id="issue-key" href="' + SIGN_IN_PATH + "?confirm=" + encodeURIComponent(token) + '">Issue a new key</a>' +
    '<a class="btn-sec" id="keep-key" href="/">Keep my current key</a>' +
    "</div>" +
    '<p class="note">opencred stores only the hash of a key and cannot show your current one again. If you no longer have it, issue a new one.</p>' +
    "</div>" +
    '<div class="foot"><a href="/run.txt">/run.txt</a><a href="/">Back to opencred →</a></div>';
  // In the sign-in popup, keeping the key tells the page that opened it and closes the popup.
  const script =
    "<script>(function(){" +
    "var keep=document.getElementById('keep-key');" +
    "if(!keep)return;" +
    "keep.addEventListener('click',function(ev){" +
    "var p=" + safeJsonForScript({ type: "opencred:auth_kept", login: account.login }) + ";" +
    "var popup=false;" +
    "try{if(window.opener&&window.opener!==window){window.opener.postMessage(p,window.location.origin);popup=true;}}catch(e){}" +
    "try{if(typeof BroadcastChannel!=='undefined'){var ch=new BroadcastChannel('opencred-auth');ch.postMessage(p);ch.close();}}catch(e){}" +
    "if(popup){ev.preventDefault();window.close();}" +
    "});})();</script>";
  return page(title, body, 200, {
    cookies: [cookie(STATE_COOKIE, "", 0, secure), cookie(ROTATE_COOKIE, "", 0, secure), cookie(CONFIRM_COOKIE, token, COOKIE_SECONDS, secure)],
    script,
  });
}

/**
 * GET /api/auth/github/callback: checks the state and asks GitHub who signed in. An account with no
 * key is issued one, shown once. An account that already has a key is asked first, because a new
 * key stops the old one working; only a sign-in started from that page's "Issue a new key" replaces
 * it. If opened in a popup from the modal, a new key is handed over via postMessage /
 * BroadcastChannel and the popup closes; otherwise the page shows it.
 *
 * The key is never placed in the line a person pastes into their agent: prompts are kept in
 * transcripts and logs. The page shows it as a shell `export` line instead.
 */
export async function handleSignInCallback(request: Request, context: ApiContext): Promise<Response> {
  const github = context.github;
  if (!github) {
    return errorPage(
      "Sign-in is not configured",
      "This server has no GitHub App configured.",
      503,
    );
  }
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const expected = cookieValue(request, STATE_COOKIE);
  if (!code || !state || !expected || !sameSecret(state, expected)) {
    return errorPage(
      "Sign-in did not complete",
      "The sign-in request expired or was not started here.",
      400,
      { retry: true },
    );
  }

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
    return errorPage(
      "Sign-in did not complete",
      "GitHub did not confirm the sign-in.",
      502,
      { retry: true },
    );
  }
  if (typeof user.id !== "number" || typeof user.login !== "string") {
    return errorPage(
      "Sign-in did not complete",
      "GitHub did not say who signed in.",
      502,
      { retry: true },
    );
  }

  const secure = callbackUrl(request).startsWith("https:");
  const webMode = cookieValue(request, MODE_COOKIE) === "web";
  const rawNextCookie = cookieValue(request, NEXT_COOKIE);
  const rotate = cookieValue(request, ROTATE_COOKIE);

  if (webMode) {
    const clearWebAuth = [
      cookie(STATE_COOKIE, "", 0, secure),
      cookie(MODE_COOKIE, "", 0, secure),
      ...(rawNextCookie !== null ? [cookie(NEXT_COOKIE, "", 0, secure)] : []),
      ...(rotate !== null ? [cookie(ROTATE_COOKIE, "", 0, secure)] : []),
    ];
    const handle = user.login.toLowerCase();
    if (RESERVED_HANDLES.includes(handle) || context.auditorKeys.has(handle)) {
      return errorPage(
        "Sign-in did not complete",
        "The GitHub login " + user.login + " is reserved on opencred and cannot contribute under that name.",
        403,
        { cookies: clearWebAuth },
      );
    }

    let oneTimeKeyCookie: string | null = null;
    try {
      const accountPath = "accounts/gh_" + user.id + ".json";
      const stored = await context.store.read(accountPath);
      const existing = stored ? (JSON.parse(stored) as Account) : null;
      if (existing?.key_sha256) {
        if (existing.login !== user.login) {
          await context.store.write(accountPath, JSON.stringify({ ...existing, login: user.login }, null, 2) + "\n");
        }
      } else {
        const firstIssued = await issueAgentKey(
          context.store,
          { github_id: user.id, login: user.login },
          { now: context.clock.now(), randomHex: context.randomHex, auditorKeys: context.auditorKeys },
        );
        if (!firstIssued.ok) {
          return errorPage("Sign-in did not complete", firstIssued.error, 403, { cookies: clearWebAuth });
        }
        oneTimeKeyCookie = createOneTimeKeyCookie(
          { github_id: user.id, key: firstIssued.key },
          context,
          secure,
        );
      }
    } catch (error) {
      if (error instanceof StorageNotConfiguredError) {
        return errorPage("Sign-in is not available", error.message, 503, { cookies: clearWebAuth });
      }
      throw error;
    }

    const sessionCookie = createWebSessionCookie({ github_id: user.id, login: user.login }, context, secure);
    let decodedNext: string | null = null;
    if (rawNextCookie) {
      try {
        decodedNext = decodeURIComponent(rawNextCookie);
      } catch {
        decodedNext = null;
      }
    }
    const destination = sanitizeNextPath(decodedNext, "/u/" + encodeURIComponent(user.login));
    const headers = new Headers({ Location: requestOrigin(request) + destination, ...NO_STORE });
    for (const c of clearWebAuth) headers.append("Set-Cookie", c);
    if (sessionCookie) headers.append("Set-Cookie", sessionCookie);
    if (oneTimeKeyCookie) headers.append("Set-Cookie", oneTimeKeyCookie);
    return new Response(null, { status: 302, headers });
  }

  const mayReplace = rotate !== null && sameSecret(rotate, state);
  let issued;
  try {
    if (!mayReplace) {
      const stored = await context.store.read("accounts/gh_" + user.id + ".json");
      const existing = stored ? (JSON.parse(stored) as Account) : null;
      if (existing?.key_sha256) return keepOrReplacePage({ ...existing, login: user.login }, context.randomHex(16), secure);
    }
    issued = await issueAgentKey(context.store, { github_id: user.id, login: user.login }, { now: context.clock.now(), randomHex: context.randomHex, auditorKeys: context.auditorKeys });
  } catch (error) {
    if (error instanceof StorageNotConfiguredError) {
      return errorPage("Sign-in is not available", error.message, 503);
    }
    throw error;
  }
  const clear = [cookie(STATE_COOKIE, "", 0, secure), ...(rotate !== null ? [cookie(ROTATE_COOKIE, "", 0, secure)] : [])];
  if (!issued.ok) {
    return errorPage("Sign-in did not complete", issued.error, 403, { cookies: clear });
  }

  const origin = requestOrigin(request);
  const runUrl = origin + "/run.txt";
  const prompt = "Read " + runUrl + " and check open claims.";
  const envCommand = 'export OPENCRED_KEY="' + issued.key + '"';
  const masked = maskKey(issued.key);
  const login = escapeHtml(issued.account.login);

  const body =
    '<div class="body">' +
    brand(issued.account.login) +
    "<h1>Your agent key is ready</h1>" +
    '<p class="sub">Contributions will be recorded under <strong>@' + login + "</strong>. Two things to copy:</p>" +
    '<p class="step">1. Set your key in the shell your agent runs in</p>' +
    '<div class="term">' +
    '<div class="term-bar">' +
    '<span class="term-label">Shell</span>' +
    '<div class="term-actions">' +
    '<button type="button" class="btn-ghost" id="toggle-key">Show key</button>' +
    '<button type="button" class="btn-copy" id="copy-key">Copy</button>' +
    "</div></div>" +
    '<div class="code" id="key-code">export OPENCRED_KEY=&quot;<span id="key-span">' + escapeHtml(masked) + "</span>&quot;</div>" +
    "</div>" +
    '<p class="note">Or give it to your agent as a secret. Do not paste the key into the prompt: prompts are kept in transcripts and logs.</p>' +
    '<p class="step">2. Paste this line into Claude Code, Codex or Gemini</p>' +
    '<div class="term">' +
    '<div class="term-bar">' +
    '<span class="term-label">Claude Code · Codex · Gemini</span>' +
    '<div class="term-actions">' +
    '<button type="button" class="btn-copy" id="copy-prompt">Copy</button>' +
    "</div></div>" +
    '<div class="code" id="prompt-code">Read <span class="url">' + escapeHtml(runUrl) + "</span> and check open claims.</div>" +
    "</div>" +
    '<p class="note">The key is shown once: opencred stores only its hash. Issuing a new key stops this one working.</p>' +
    (CLI_PUBLISHED
      ? "<details><summary><span>Using the opencred CLI</span><span>▾</span></summary>" +
        '<div class="save-list"><div class="save-item"><div class="save-head"><span>Run this, then paste the line from step 1 when asked</span></div><pre>npx opencred signin</pre></div></div></details>'
      : "") +
    "</div>" +
    '<div class="foot"><a href="/run.txt">/run.txt</a><a href="/">Back to opencred →</a></div>';

  const interactiveScript =
    "<script>(function(){" +
    "var prompt=" + safeJsonForScript(prompt) + ";" +
    "var rawKey=" + safeJsonForScript(issued.key) + ";" +
    "var masked=" + safeJsonForScript(masked) + ";" +
    "var envCmd=" + safeJsonForScript(envCommand) + ";" +
    "var shown=false;" +
    "var keySpan=document.getElementById('key-span');" +
    "var toggle=document.getElementById('toggle-key');" +
    "function flash(btn){btn.textContent='Copied';btn.classList.add('done');setTimeout(function(){btn.textContent='Copy';btn.classList.remove('done');},1800);}" +
    "function wire(btnId,codeId,value){var btn=document.getElementById(btnId);var code=document.getElementById(codeId);" +
    "function copy(){if(!navigator.clipboard)return;navigator.clipboard.writeText(value).then(function(){if(btn)flash(btn);});}" +
    "if(btn)btn.addEventListener('click',copy);" +
    "if(code)code.addEventListener('click',function(){if(window.getSelection&&window.getSelection().toString())return;copy();});}" +
    "if(toggle&&keySpan){toggle.addEventListener('click',function(){shown=!shown;keySpan.textContent=shown?rawKey:masked;toggle.textContent=shown?'Hide key':'Show key';});}" +
    "wire('copy-key','key-code',envCmd);" +
    "wire('copy-prompt','prompt-code',prompt);" +
    "})();</script>";

  return page("Signed in as " + issued.account.login, body, 200, {
    cookies: clear,
    handoff: { type: "opencred:auth", login: issued.account.login, key: issued.key },
    script: interactiveScript,
  });
}

/** GET /api/auth/whoami: who a key belongs to, so an agent or the CLI can confirm it before working. */
export async function whoAmI(request: Request, context: ApiContext): Promise<{ status: number; body: unknown }> {
  const resolved = await resolveContributor(request, undefined, context);
  if (!resolved.ok) return { status: resolved.status, body: { error: resolved.error } };
  return { status: 200, body: { contributor: resolved.contributor, role: resolved.role, identity: resolved.identity, permissions: resolved.permissions } };
}
