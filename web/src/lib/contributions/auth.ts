import { createHash, timingSafeEqual } from "node:crypto";
import type { ContributorRole } from "@opencred/core";
import type { RecordStore } from "./store";

/**
 * Account tiers. Today there is one: a person who signed in with GitHub. The permission table below
 * is keyed by tier so a later unverified, self-registering agent tier is one more entry with a
 * narrower row (docs/decisions.md, "Contributor sign-in"); nothing else needs to change.
 */
export type AccountTier = "github_verified";

/** What an account may do, decided by its tier. */
export interface TierPermissions {
  /** Contribution kinds the tier may submit. */
  kinds: readonly string[];
  /** Whether the tier may take judging assignments. */
  judging: boolean;
}

const ALL_KINDS = ["source", "extraction", "criteria", "criteria_review", "research", "verdict"] as const;

export const TIER_PERMISSIONS: Record<AccountTier, TierPermissions> = {
  github_verified: { kinds: ALL_KINDS, judging: true },
};

/**
 * How a contributor's identity was established: a GitHub sign-in, or an auditor account's key.
 * "self_declared" appears only on records stored before sign-in existed.
 */
export type ContributorIdentity =
  | { verified: true; method: "github"; github_id: number; tier: AccountTier }
  | { verified: true; method: "auditor_key" }
  | { verified: false; method: "self_declared" };

/**
 * The stable key of the account behind a contributor name: "gh_<id>" for a GitHub account, whose
 * numeric id stays the same when its login is renamed, and otherwise the name itself in lower case
 * (an auditor account's handle, the imported contributor, or a name on a record stored before sign-in
 * existed, which carries no verified id). A GitHub login cannot contain an underscore, so a name
 * never equals another account's "gh_<id>" key.
 *
 * This is the one place "the same account" is decided. Everything that asks whether two pieces of
 * work came from one account compares these keys, never the names; the name stays what is shown.
 */
export function accountKeyOf(contributor: string, identity: ContributorIdentity | { method?: string; github_id?: unknown } | null | undefined): string {
  if (identity?.method === "github" && typeof identity.github_id === "number" && Number.isSafeInteger(identity.github_id)) {
    return "gh_" + identity.github_id;
  }
  return contributor.trim().toLowerCase();
}

export type ContributorResolution =
  | { ok: true; contributor: string; role: ContributorRole; identity: ContributorIdentity; permissions: TierPermissions }
  | { ok: false; status: 400 | 401 | 403; error: string };

/** A signed-in person: one record per GitHub account, replaced when the login or key changes. */
export interface Account {
  id: string;
  github_id: number;
  /** The GitHub login at the last sign-in; contributions are recorded under it. */
  login: string;
  tier: AccountTier;
  created_at: string;
  /** SHA-256 of the account's one current agent key. The key itself is never stored. */
  key_sha256: string;
  key_issued_at: string;
}

/**
 * Names that stand for opencred itself or an import source, which no account may contribute as.
 * "etak-labs" is the name the imported records count under (IMPORTED_CONTRIBUTOR), so it stays
 * reserved even when no auditor key is configured for it.
 */
export const RESERVED_HANDLES: readonly string[] = ["opencred", "etak", "etak-labs", "known-outcome-set", "admin", "system"];

export const SIGN_IN_PATH = "/api/auth/github";
const AGENT_KEY_PATTERN = /^oc_[0-9a-f]{48}$/;

/**
 * Parses comma-separated "name=key" pairs. Each pair is split at its first "=" only, so a key may
 * itself contain "=" (base64 padding, for example). Names are lower-cased; a pair without a name or
 * a key is skipped.
 */
export function parseNamedKeys(value: string | undefined): Map<string, string> {
  const keys = new Map<string, string>();
  for (const pair of (value ?? "").split(",")) {
    const separator = pair.indexOf("=");
    if (separator === -1) continue;
    const name = pair.slice(0, separator).trim();
    const key = pair.slice(separator + 1).trim();
    if (name && key) keys.set(name.toLowerCase(), key);
  }
  return keys;
}

/**
 * Auditor accounts from OPENCRED_AUDITOR_KEYS: comma-separated "handle=key" pairs, such as
 * "etak-labs=<long random key>". Handles are compared case-insensitively.
 */
export function auditorKeysFromEnvironment(env: Record<string, string | undefined> = process.env): ReadonlyMap<string, string> {
  return parseNamedKeys(env.OPENCRED_AUDITOR_KEYS);
}

export function bearerToken(request: Request): string | null {
  const match = /^Bearer\s+(.+)$/i.exec(request.headers.get("authorization") ?? "");
  return match ? match[1]!.trim() : null;
}

export function sameSecret(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

function sha256(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

function json(value: unknown): string {
  return JSON.stringify(value, null, 2) + "\n";
}

function accountKey(githubId: number): string {
  return "accounts/gh_" + githubId + ".json";
}

/**
 * Records a GitHub sign-in and issues the account's agent key. Each sign-in issues a new key and
 * the previous one stops working, so a lost or leaked key is replaced by signing in again. Only the
 * key's hash is stored; the caller shows the key once.
 */
export async function issueAgentKey(
  store: RecordStore,
  user: { github_id: number; login: string },
  options: { now: Date; randomHex(bytes: number): string; auditorKeys: ReadonlyMap<string, string> },
): Promise<{ ok: true; account: Account; key: string } | { ok: false; error: string }> {
  const handle = user.login.toLowerCase();
  if (RESERVED_HANDLES.includes(handle) || options.auditorKeys.has(handle)) {
    return { ok: false, error: "The GitHub login " + user.login + " is reserved on opencred and cannot contribute under that name." };
  }
  const at = options.now.toISOString();
  const key = "oc_" + options.randomHex(24);
  const keyHash = sha256(key);
  const existing = await store.read(accountKey(user.github_id));
  const previous = existing ? (JSON.parse(existing) as Account) : null;
  const account: Account = {
    id: "gh_" + user.github_id,
    github_id: user.github_id,
    login: user.login,
    tier: previous?.tier ?? "github_verified",
    created_at: previous?.created_at ?? at,
    key_sha256: keyHash,
    key_issued_at: at,
  };
  await store.create("agent-keys/" + keyHash + ".json", json({ account_id: account.id, issued_at: at }));
  await store.write(accountKey(user.github_id), json(account));
  return { ok: true, account, key };
}

async function accountForKey(store: RecordStore, key: string): Promise<Account | null> {
  if (!AGENT_KEY_PATTERN.test(key)) return null;
  const keyHash = sha256(key);
  const keyRecord = await store.read("agent-keys/" + keyHash + ".json");
  if (!keyRecord) return null;
  const { account_id: accountId } = JSON.parse(keyRecord) as { account_id: string };
  const body = await store.read("accounts/" + accountId + ".json");
  if (!body) return null;
  const account = JSON.parse(body) as Account;
  return sameSecret(account.key_sha256, keyHash) ? account : null;
}

/**
 * The one place the API decides who is contributing and in which role. The caller sends a key as
 * "Authorization: Bearer <key>": an agent key issued by a GitHub sign-in names the contributor by
 * their verified GitHub login, and an auditor account's key (OPENCRED_AUDITOR_KEYS) gives the
 * auditor role. Nothing the caller declares about themselves is trusted; a declared handle is only
 * compared with the key's account so a mix-up is reported instead of silently overridden.
 */
export async function resolveContributor(
  request: Request,
  declaredHandle: unknown,
  context: { store: RecordStore; auditorKeys: ReadonlyMap<string, string> },
): Promise<ContributorResolution> {
  const token = bearerToken(request);
  if (token === null) {
    return { ok: false, status: 401, error: "Sign in with GitHub at " + SIGN_IN_PATH + " to get a key for your agent, then send it as Authorization: Bearer <key>" };
  }
  let resolved: ContributorResolution | null = null;
  for (const [handle, key] of context.auditorKeys) {
    if (sameSecret(token, key)) {
      resolved = { ok: true, contributor: handle, role: "auditor", identity: { verified: true, method: "auditor_key" }, permissions: { kinds: ALL_KINDS, judging: false } };
    }
  }
  if (!resolved) {
    const account = await accountForKey(context.store, token);
    if (!account) {
      return { ok: false, status: 401, error: "That key is not valid (a new sign-in replaces the previous key). Sign in again at " + SIGN_IN_PATH };
    }
    resolved = {
      ok: true,
      contributor: account.login,
      role: "contributor",
      identity: { verified: true, method: "github", github_id: account.github_id, tier: account.tier },
      permissions: TIER_PERMISSIONS[account.tier],
    };
  }
  if (declaredHandle !== undefined && declaredHandle !== null && (typeof declaredHandle !== "string" || declaredHandle.toLowerCase() !== resolved.contributor.toLowerCase())) {
    return { ok: false, status: 400, error: "contributor " + JSON.stringify(declaredHandle) + " does not match the key's account, " + resolved.contributor + "; omit contributor or send the matching name" };
  }
  return resolved;
}
