import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from "node:crypto";
import { modelFamilyOf } from "@opencred/core";
import { accountKeyOf, issueAgentKey, sameSecret, type Account } from "./auth";
import { hourlyLimitFor, submissionsInLastHour } from "./oversight";
import type { ApiContext } from "./service";
import { accountOf, entersRecord, loadState } from "./state";
import { StorageNotConfiguredError, type RecordStore } from "./store";

export const WEB_SESSION_COOKIE = "opencred_session";
export const ONE_TIME_KEY_COOKIE = "opencred_new_key";

const SESSION_TTL_SECONDS = 30 * 24 * 60 * 60;
const ONE_TIME_KEY_TTL_SECONDS = 5 * 60;
const NO_STORE = { "Cache-Control": "no-store" };

export interface WebSession {
  github_id: number;
  login: string;
  exp: number;
}

export interface SessionInfoResponse {
  signed_in: true;
  login: string;
  created_at: string;
  key_issued_at: string;
  key_hash_preview: string;
  hourly_submissions: number;
  /** Null when the account has no hourly limit (a trusted contributor). */
  rate_limit_per_hour: number | null;
  last_active_at: string | null;
  last_harness: string | null;
  last_model_family: string | null;
  one_time_key?: string;
}

export function requestOrigin(request: Request): string {
  const url = new URL(request.url);
  const host = request.headers.get("x-forwarded-host") ?? url.host;
  const proto = request.headers.get("x-forwarded-proto") ?? url.protocol.replace(":", "");
  return `${proto}://${host}`;
}

export function isSecureRequest(request: Request): boolean {
  return requestOrigin(request).startsWith("https:");
}

export function cookieValue(request: Request, name: string): string | null {
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return rest.join("=");
  }
  return null;
}

export function sanitizeNextPath(next: string | null | undefined, fallback: string): string {
  if (!next) return fallback;
  const trimmed = next.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.startsWith("/\\")) return fallback;
  if (/[\r\n]/.test(trimmed)) return fallback;
  return trimmed;
}

export function formatHashPreview(sha256Hex: string): string {
  if (sha256Hex.length < 16) return `sha256:${sha256Hex}`;
  return `sha256:${sha256Hex.slice(0, 8)}...${sha256Hex.slice(-6)}`;
}

function sessionSecret(context: Pick<ApiContext, "github">, env: Record<string, string | undefined> = process.env): string | null {
  const secret = env.OPENCRED_SESSION_SECRET || context.github?.clientSecret || "";
  return secret.length > 0 ? secret : null;
}

function signPayload(payloadB64: string, secret: string): string {
  return createHmac("sha256", secret).update(payloadB64).digest("base64url");
}

function derivedCipherKey(secret: string): Buffer {
  return createHash("sha256").update("opencred:one-time-key:" + secret).digest();
}

export function serializeCookie(
  name: string,
  value: string,
  options: { path: string; maxAge: number; secure: boolean },
): string {
  return (
    `${name}=${value}; Path=${options.path}; HttpOnly; SameSite=Lax; Max-Age=${options.maxAge}` +
    (options.secure ? "; Secure" : "")
  );
}

export function createWebSessionCookie(
  user: { github_id: number; login: string },
  context: Pick<ApiContext, "github" | "clock">,
  secure: boolean,
  env: Record<string, string | undefined> = process.env,
): string | null {
  const secret = sessionSecret(context, env);
  if (!secret) return null;
  const payload: WebSession = {
    github_id: user.github_id,
    login: user.login,
    exp: context.clock.now().getTime() + SESSION_TTL_SECONDS * 1000,
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = signPayload(encoded, secret);
  return serializeCookie(WEB_SESSION_COOKIE, `${encoded}.${sig}`, {
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
    secure,
  });
}

export function clearWebSessionCookie(secure: boolean): string {
  return serializeCookie(WEB_SESSION_COOKIE, "", { path: "/", maxAge: 0, secure });
}

export function createOneTimeKeyCookie(
  user: { github_id: number; key: string },
  context: Pick<ApiContext, "github" | "clock">,
  secure: boolean,
  env: Record<string, string | undefined> = process.env,
): string | null {
  const secret = sessionSecret(context, env);
  if (!secret) return null;
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", derivedCipherKey(secret), iv);
  const body = JSON.stringify({
    github_id: user.github_id,
    key: user.key,
    exp: context.clock.now().getTime() + ONE_TIME_KEY_TTL_SECONDS * 1000,
  });
  const encrypted = Buffer.concat([cipher.update(body, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  const token = [iv.toString("base64url"), tag.toString("base64url"), encrypted.toString("base64url")].join(".");
  return serializeCookie(ONE_TIME_KEY_COOKIE, token, {
    path: "/api/auth/session",
    maxAge: ONE_TIME_KEY_TTL_SECONDS,
    secure,
  });
}

export function clearOneTimeKeyCookie(secure: boolean): string {
  return serializeCookie(ONE_TIME_KEY_COOKIE, "", { path: "/api/auth/session", maxAge: 0, secure });
}

export function parseWebSessionToken(
  raw: string | null | undefined,
  context: Pick<ApiContext, "github" | "clock">,
  env: Record<string, string | undefined> = process.env,
): WebSession | null {
  if (!raw) return null;
  const secret = sessionSecret(context, env);
  if (!secret) return null;
  const dot = raw.indexOf(".");
  if (dot <= 0 || dot === raw.length - 1) return null;
  const encoded = raw.slice(0, dot);
  const sig = raw.slice(dot + 1);
  const expected = signPayload(encoded, secret);
  if (!sameSecret(sig, expected)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as Partial<WebSession>;
    if (
      typeof parsed.github_id !== "number" ||
      !Number.isSafeInteger(parsed.github_id) ||
      typeof parsed.login !== "string" ||
      parsed.login.length === 0 ||
      typeof parsed.exp !== "number" ||
      parsed.exp <= context.clock.now().getTime()
    ) {
      return null;
    }
    return { github_id: parsed.github_id, login: parsed.login, exp: parsed.exp };
  } catch {
    return null;
  }
}

export function readWebSession(
  request: Request,
  context: Pick<ApiContext, "github" | "clock">,
  env: Record<string, string | undefined> = process.env,
): WebSession | null {
  return parseWebSessionToken(cookieValue(request, WEB_SESSION_COOKIE), context, env);
}

function decryptOneTimeKey(
  request: Request,
  expectedGithubId: number,
  context: Pick<ApiContext, "github" | "clock">,
  env: Record<string, string | undefined> = process.env,
): { key: string | null; hadCookie: boolean } {
  const raw = cookieValue(request, ONE_TIME_KEY_COOKIE);
  if (!raw) return { key: null, hadCookie: false };
  const secret = sessionSecret(context, env);
  if (!secret) return { key: null, hadCookie: true };
  const parts = raw.split(".");
  if (parts.length !== 3) return { key: null, hadCookie: true };
  try {
    const iv = Buffer.from(parts[0]!, "base64url");
    const tag = Buffer.from(parts[1]!, "base64url");
    const data = Buffer.from(parts[2]!, "base64url");
    const decipher = createDecipheriv("aes-256-gcm", derivedCipherKey(secret), iv);
    decipher.setAuthTag(tag);
    const plain = Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
    const parsed = JSON.parse(plain) as { github_id?: unknown; key?: unknown; exp?: unknown };
    if (
      parsed.github_id !== expectedGithubId ||
      typeof parsed.key !== "string" ||
      typeof parsed.exp !== "number" ||
      parsed.exp <= context.clock.now().getTime()
    ) {
      return { key: null, hadCookie: true };
    }
    return { key: parsed.key, hadCookie: true };
  } catch {
    return { key: null, hadCookie: true };
  }
}

export function isSameOriginMutation(request: Request): boolean {
  const origin = requestOrigin(request);
  const fetchSite = request.headers.get("sec-fetch-site");
  if (fetchSite && fetchSite !== "same-origin" && fetchSite !== "none") return false;
  const headerOrigin = request.headers.get("origin");
  if (headerOrigin) return headerOrigin === origin;
  const referer = request.headers.get("referer");
  if (referer) return referer.startsWith(origin + "/") || referer === origin;
  return fetchSite === "same-origin";
}

export async function readAccountByGithubId(store: RecordStore, githubId: number): Promise<Account | null> {
  const raw = await store.read(`accounts/gh_${githubId}.json`);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as Account;
  } catch {
    return null;
  }
}

export async function findAccountByLogin(store: RecordStore, login: string): Promise<Account | null> {
  const target = login.trim().toLowerCase();
  if (!target) return null;
  let keys: string[];
  try {
    keys = await store.list("accounts/");
  } catch (error) {
    if (error instanceof StorageNotConfiguredError) return null;
    throw error;
  }
  const bodies = await Promise.all(keys.map((key) => store.read(key)));
  for (const body of bodies) {
    if (!body) continue;
    try {
      const account = JSON.parse(body) as Account;
      if (account.login?.toLowerCase() === target) return account;
    } catch {
      continue;
    }
  }
  return null;
}

function jsonNoStore(body: unknown, status: number, cookies: string[] = []): Response {
  const headers = new Headers({ "Content-Type": "application/json", ...NO_STORE });
  for (const c of cookies) headers.append("Set-Cookie", c);
  return new Response(JSON.stringify(body), { status, headers });
}

export async function handleSessionRead(
  request: Request,
  context: ApiContext,
  env: Record<string, string | undefined> = process.env,
): Promise<Response> {
  const secure = isSecureRequest(request);
  const session = readWebSession(request, context, env);
  if (!session) return jsonNoStore({ signed_in: false }, 200);

  let account: Account | null;
  try {
    account = await readAccountByGithubId(context.store, session.github_id);
  } catch (error) {
    if (error instanceof StorageNotConfiguredError) {
      return jsonNoStore({ signed_in: false }, 200);
    }
    throw error;
  }
  if (!account) {
    return jsonNoStore({ signed_in: false }, 200, [clearWebSessionCookie(secure)]);
  }

  const now = context.clock.now();
  const rateLimit = hourlyLimitFor({ role: "contributor", login: account.login }, context);
  const accountKey = accountKeyOf(account.login, {
    verified: true,
    method: "github",
    github_id: account.github_id,
    tier: account.tier,
  });

  let hourlySubmissions = 0;
  let lastActiveAt: string | null = null;
  let lastHarness: string | null = null;
  let lastModelFamily: string | null = null;
  try {
    const state = await loadState(context.store, await context.seed());
    hourlySubmissions = submissionsInLastHour(state, accountKey, now);
    for (let i = state.contributions.length - 1; i >= 0; i--) {
      const stored = state.contributions[i]!;
      if (accountOf(stored) !== accountKey || !entersRecord(stored)) continue;
      lastActiveAt = stored.contribution.submitted_at;
      lastHarness = stored.contribution.harness.name;
      lastModelFamily = modelFamilyOf(stored.contribution.model);
      break;
    }
  } catch (error) {
    if (!(error instanceof StorageNotConfiguredError)) throw error;
  }

  const { key: oneTimeKey, hadCookie } = decryptOneTimeKey(request, account.github_id, context, env);
  const cookies: string[] = [];
  if (hadCookie) cookies.push(clearOneTimeKeyCookie(secure));

  const payload: SessionInfoResponse = {
    signed_in: true,
    login: account.login,
    created_at: account.created_at,
    key_issued_at: account.key_issued_at,
    key_hash_preview: formatHashPreview(account.key_sha256),
    hourly_submissions: hourlySubmissions,
    rate_limit_per_hour: rateLimit,
    last_active_at: lastActiveAt,
    last_harness: lastHarness,
    last_model_family: lastModelFamily,
    ...(oneTimeKey ? { one_time_key: oneTimeKey } : {}),
  };
  return jsonNoStore(payload, 200, cookies);
}

export async function handleSessionRotateKey(
  request: Request,
  context: ApiContext,
  env: Record<string, string | undefined> = process.env,
): Promise<Response> {
  if (!isSameOriginMutation(request)) {
    return jsonNoStore({ error: "Cross-origin requests are not allowed." }, 403);
  }
  const session = readWebSession(request, context, env);
  if (!session) {
    return jsonNoStore({ error: "Sign in with GitHub to rotate your agent key." }, 401);
  }

  let account: Account | null;
  try {
    account = await readAccountByGithubId(context.store, session.github_id);
  } catch (error) {
    if (error instanceof StorageNotConfiguredError) {
      return jsonNoStore({ error: error.message }, 503);
    }
    throw error;
  }
  if (!account) {
    return jsonNoStore({ error: "Account record not found." }, 401, [clearWebSessionCookie(isSecureRequest(request))]);
  }

  const issued = await issueAgentKey(
    context.store,
    { github_id: account.github_id, login: account.login },
    { now: context.clock.now(), randomHex: context.randomHex, auditorKeys: context.auditorKeys },
  );
  if (!issued.ok) {
    return jsonNoStore({ error: issued.error }, 403);
  }

  const secure = isSecureRequest(request);
  const refreshedCookie = createWebSessionCookie(
    { github_id: issued.account.github_id, login: issued.account.login },
    context,
    secure,
    env,
  );
  return jsonNoStore(
    {
      ok: true,
      login: issued.account.login,
      key: issued.key,
      key_issued_at: issued.account.key_issued_at,
      key_hash_preview: formatHashPreview(issued.account.key_sha256),
    },
    200,
    refreshedCookie ? [refreshedCookie] : [],
  );
}

export function handleSessionLogout(request: Request): Response {
  if (!isSameOriginMutation(request)) {
    return jsonNoStore({ error: "Cross-origin requests are not allowed." }, 403);
  }
  const secure = isSecureRequest(request);
  return jsonNoStore({ ok: true }, 200, [clearWebSessionCookie(secure), clearOneTimeKeyCookie(secure)]);
}
