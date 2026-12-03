/**
 * Who the contributor is, and how that was established.
 *
 * Sign-in is still open (docs/open-questions.md, "Contributor sign-in"), so today an identity is a
 * handle the contributor typed about themselves and the API marks every contribution unverified.
 * `resolveIdentity` is the one place that decision is made: when GitHub sign-in lands, it returns a
 * verified identity from the stored session instead, and nothing else in the CLI changes.
 */
export interface Identity {
  handle: string;
  verified: boolean;
  method: "self_declared" | "auditor_key";
  /** Auditor accounts send their key as a bearer token; ordinary contributors have none. */
  auditorKey?: string;
}

export interface IdentityError {
  error: string;
}

/** Same rule the API applies (web/src/lib/contributions/auth.ts), so a bad handle fails here first. */
export const HANDLE_PATTERN = /^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/;

/** Handles that name opencred itself or an import source; the API refuses them too. */
export const RESERVED_HANDLES: readonly string[] = ["opencred", "etak", "known-outcome-set", "admin", "system"];

export function checkHandle(handle: string): string | null {
  if (!HANDLE_PATTERN.test(handle)) {
    return "a handle is 1 to 39 letters, digits or single hyphens, not starting or ending with a hyphen";
  }
  if (RESERVED_HANDLES.includes(handle.toLowerCase())) return "the handle " + handle + " is reserved";
  return null;
}

export interface IdentitySources {
  /** From the command line or OPENCRED_HANDLE. */
  handle?: string;
  /** From the stored config file. */
  storedHandle?: string;
  /** From the command line or OPENCRED_AUDITOR_KEY. */
  auditorKey?: string;
  storedAuditorKey?: string;
}

/**
 * The single decision point for contributor identity. A self-declared handle is unverified by
 * design; an auditor key does not verify the person, it only lets a server-configured auditor
 * account submit under its own handle.
 */
export function resolveIdentity(sources: IdentitySources): Identity | IdentityError {
  const handle = (sources.handle ?? sources.storedHandle ?? "").trim();
  if (!handle) {
    return { error: "not signed in: run `npx opencred signin --handle <your handle>` first" };
  }
  const problem = checkHandle(handle);
  if (problem) return { error: "invalid handle: " + problem };
  const auditorKey = (sources.auditorKey ?? sources.storedAuditorKey ?? "").trim();
  if (auditorKey) return { handle, verified: true, method: "auditor_key", auditorKey };
  return { handle, verified: false, method: "self_declared" };
}
