import { timingSafeEqual } from "node:crypto";
import type { ContributorRole } from "@opencred/core";

/** How a contributor's identity was established: a self-declared handle, or an auditor account's key. */
export type ContributorIdentity = { verified: false; method: "self_declared" } | { verified: true; method: "auditor_key" };

export type ContributorResolution =
  | { ok: true; contributor: string; role: ContributorRole; identity: ContributorIdentity }
  | { ok: false; status: 400 | 401; error: string };

/** GitHub login rules, so a later GitHub sign-in can map accounts onto the same handles. */
const HANDLE_PATTERN = /^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/;

/** Handles that name opencred itself or an import source, which contributors may not claim. */
export const RESERVED_HANDLES: readonly string[] = ["opencred", "etak", "known-outcome-set", "admin", "system"];

/**
 * Auditor accounts from OPENCRED_AUDITOR_KEYS: comma-separated "handle=key" pairs, such as
 * "etak-labs=<long random key>". Handles are compared case-insensitively.
 */
export function auditorKeysFromEnvironment(env: Record<string, string | undefined> = process.env): ReadonlyMap<string, string> {
  const keys = new Map<string, string>();
  for (const pair of (env.OPENCRED_AUDITOR_KEYS ?? "").split(",")) {
    const [handle, key] = pair.split("=").map((part) => part.trim());
    if (handle && key) keys.set(handle.toLowerCase(), key);
  }
  return keys;
}

function bearerToken(request: Request): string | null {
  const match = /^Bearer\s+(.+)$/i.exec(request.headers.get("authorization") ?? "");
  return match ? match[1]!.trim() : null;
}

function sameSecret(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

/**
 * The one place the API decides who is contributing and in which role. Until sign-in is decided it
 * accepts the handle the contributor declares and marks the identity unverified. Handles listed as
 * auditor accounts are the exception: they must send their key as "Authorization: Bearer <key>", and
 * only they get the auditor role. A GitHub sign-in replaces this function's body (reading the session
 * from the request) without changing its callers.
 */
export function resolveContributor(request: Request, declaredHandle: unknown, auditorKeys: ReadonlyMap<string, string>): ContributorResolution {
  if (typeof declaredHandle !== "string" || !HANDLE_PATTERN.test(declaredHandle)) {
    return { ok: false, status: 400, error: "contributor must be a handle of 1 to 39 letters, digits or single hyphens, not starting or ending with a hyphen" };
  }
  if (RESERVED_HANDLES.includes(declaredHandle.toLowerCase())) {
    return { ok: false, status: 400, error: "contributor handle " + declaredHandle + " is reserved" };
  }
  const auditorKey = auditorKeys.get(declaredHandle.toLowerCase());
  if (auditorKey !== undefined) {
    const token = bearerToken(request);
    if (token === null || !sameSecret(token, auditorKey)) {
      return { ok: false, status: 401, error: declaredHandle + " is an auditor account; send its key as Authorization: Bearer <key>" };
    }
    return { ok: true, contributor: declaredHandle, role: "auditor", identity: { verified: true, method: "auditor_key" } };
  }
  return { ok: true, contributor: declaredHandle, role: "contributor", identity: { verified: false, method: "self_declared" } };
}
