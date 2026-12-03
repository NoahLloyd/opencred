/**
 * Who the contributor is, and how that was established.
 *
 * A person signs in once with GitHub on the opencred site and is issued a key for their agent. The
 * CLI holds only that key: the API maps it to the verified GitHub login and records contributions
 * under it. Auditor accounts hold a server-configured key instead. `resolveIdentity` is the one
 * place the CLI decides which key it speaks with.
 */
export interface Identity {
  /** The account name the API reported for the key: a GitHub login, or an auditor account. */
  handle: string;
  /** Sent as `Authorization: Bearer <key>` on every request made as this contributor. */
  key: string;
  method: "github" | "auditor_key";
}

export interface IdentityError {
  error: string;
}

export interface IdentitySources {
  /** From OPENCRED_KEY. */
  key?: string;
  /** From the stored config file. */
  storedKey?: string;
  storedHandle?: string;
  storedMethod?: string;
}

/** Where a person signs in to get their agent key. */
export function signInUrl(baseUrl: string): string {
  return baseUrl.replace(/\/+$/, "") + "/api/auth/github";
}

/**
 * The single decision point for contributor identity. A key from the environment wins over the
 * stored one; its account is not known until the API is asked (handle is empty and the caller
 * confirms it with whoami).
 */
export function resolveIdentity(sources: IdentitySources, baseUrl: string): Identity | IdentityError {
  const envKey = (sources.key ?? "").trim();
  const storedKey = (sources.storedKey ?? "").trim();
  const key = envKey || storedKey;
  if (!key) {
    return { error: "not signed in: open " + signInUrl(baseUrl) + " to sign in with GitHub, then run `npx opencred signin --key <your key>`" };
  }
  const known = key === storedKey ? (sources.storedHandle ?? "") : "";
  return { handle: known, key, method: known && sources.storedMethod === "auditor_key" ? "auditor_key" : "github" };
}
