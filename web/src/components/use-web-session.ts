"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";

export interface ClientWebSession {
  signed_in: true;
  login: string;
  created_at: string;
  key_issued_at: string;
  key_hash_preview: string;
  hourly_submissions: number;
  /** Null when the account has no hourly limit. */
  rate_limit_per_hour: number | null;
  last_active_at: string | null;
  last_harness: string | null;
  last_model_family: string | null;
  one_time_key?: string;
}

type SessionState =
  | { status: "loading"; session: null }
  | { status: "signed_out"; session: null }
  | { status: "signed_in"; session: ClientWebSession };

const SERVER_SNAPSHOT: SessionState = { status: "loading", session: null };

let cachedState: SessionState = SERVER_SNAPSHOT;
let inflight: Promise<SessionState> | null = null;
const listeners = new Set<() => void>();

function emit(next: SessionState) {
  cachedState = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): SessionState {
  return cachedState;
}

function getServerSnapshot(): SessionState {
  return SERVER_SNAPSHOT;
}

async function fetchSession(force = false): Promise<SessionState> {
  if (!force && cachedState.status !== "loading") return cachedState;
  if (inflight && !force) return inflight;
  inflight = fetch("/api/auth/session", { credentials: "same-origin", cache: "no-store" })
    .then(async (res) => {
      if (!res.ok) return { status: "signed_out", session: null } as SessionState;
      const data = (await res.json()) as { signed_in?: boolean } & Partial<ClientWebSession>;
      if (data.signed_in && typeof data.login === "string") {
        // Keep any already-received one-time key in memory across re-fetches in the same tab.
        const prevKey = cachedState.status === "signed_in" ? cachedState.session.one_time_key : undefined;
        const session: ClientWebSession = {
          signed_in: true,
          login: data.login,
          created_at: data.created_at ?? "",
          key_issued_at: data.key_issued_at ?? "",
          key_hash_preview: data.key_hash_preview ?? "",
          hourly_submissions: data.hourly_submissions ?? 0,
          rate_limit_per_hour: data.rate_limit_per_hour === undefined ? 120 : data.rate_limit_per_hour,
          last_active_at: data.last_active_at ?? null,
          last_harness: data.last_harness ?? null,
          last_model_family: data.last_model_family ?? null,
          ...(data.one_time_key ?? prevKey ? { one_time_key: data.one_time_key ?? prevKey } : {}),
        };
        return { status: "signed_in", session } as SessionState;
      }
      return { status: "signed_out", session: null } as SessionState;
    })
    .catch(() => ({ status: "signed_out", session: null }) as SessionState)
    .finally(() => {
      inflight = null;
    });
  const result = await inflight;
  emit(result);
  return result;
}

export function useWebSession() {
  const state = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  useEffect(() => {
    if (cachedState.status === "loading") {
      void fetchSession();
    }
  }, []);

  const refresh = useCallback(async () => {
    return fetchSession(true);
  }, []);

  const logout = useCallback(async () => {
    await fetch("/api/auth/session/logout", {
      method: "POST",
      credentials: "same-origin",
    });
    emit({ status: "signed_out", session: null });
  }, []);

  const rotateKey = useCallback(async (): Promise<
    | { ok: true; key: string; key_issued_at: string; key_hash_preview: string }
    | { ok: false; error: string }
  > => {
    const res = await fetch("/api/auth/session/rotate-key", {
      method: "POST",
      credentials: "same-origin",
    });
    const body = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      key?: string;
      key_issued_at?: string;
      key_hash_preview?: string;
      error?: string;
    };
    if (!res.ok || !body.ok || !body.key) {
      return { ok: false, error: body.error ?? "Could not rotate key." };
    }
    if (cachedState.status === "signed_in") {
      emit({
        status: "signed_in",
        session: {
          ...cachedState.session,
          key_issued_at: body.key_issued_at ?? cachedState.session.key_issued_at,
          key_hash_preview: body.key_hash_preview ?? cachedState.session.key_hash_preview,
          one_time_key: body.key,
        },
      });
    }
    return {
      ok: true,
      key: body.key,
      key_issued_at: body.key_issued_at ?? "",
      key_hash_preview: body.key_hash_preview ?? "",
    };
  }, []);

  return {
    loading: state.status === "loading",
    signedIn: state.status === "signed_in",
    session: state.session,
    refresh,
    logout,
    rotateKey,
  };
}
