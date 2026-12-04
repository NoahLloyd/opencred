"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  CANONICAL_URL,
  CLI_PUBLISHED,
  CLI_RUN_COMMAND,
  REPO_URL,
  SITE_URL,
} from "@/lib/site";
import {
  AgentClusterIcons,
  ChevronRightSmall,
  GitHubIcon,
} from "@/components/opencred-icons";
import { useWebSession } from "@/components/use-web-session";

interface ConnectAgentModalProps {
  open: boolean;
  onClose: () => void;
}

interface SignedInAgent {
  login: string;
  key: string;
}

type ReturningTab = "prompt" | "mcp" | "cli";

/** The CLI tab appears only once the CLI is on npm (CLI_PUBLISHED in lib/site.ts). */
const RETURNING_TABS: readonly { id: ReturningTab; label: string }[] = [
  { id: "prompt", label: "Prompt" },
  { id: "mcp", label: "MCP" },
  ...(CLI_PUBLISHED ? [{ id: "cli" as const, label: "CLI" }] : []),
];

const AGENT_KEY_RE = /^oc_[0-9a-f]{48}$/;

function getBaseUrl(): string {
  return SITE_URL && !SITE_URL.includes("localhost") ? SITE_URL : CANONICAL_URL;
}

function maskAgentKey(key: string): string {
  if (key.length <= 10) return "oc_••••••••••••";
  return `${key.slice(0, 7)}••••••••••••${key.slice(-4)}`;
}

function CopyGlyph({
  copied,
  tone = "dark",
}: {
  copied: boolean;
  tone?: "dark" | "light";
}) {
  if (copied) {
    return (
      <svg
        width="13"
        height="13"
        viewBox="0 0 16 16"
        fill="none"
        aria-hidden="true"
        className={`shrink-0 ${tone === "dark" ? "text-[#34D399]" : "text-[#18794E]"}`}
      >
        <path
          d="M3.5 8.5L6.5 11.5L12.5 4.75"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  return (
    <svg
      width="13"
      height="13"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      className="shrink-0 opacity-75"
    >
      <rect
        x="5.5"
        y="5.5"
        width="7.75"
        height="7.75"
        rx="1.75"
        stroke="currentColor"
        strokeWidth="1.35"
      />
      <path
        d="M3.75 10.5H3.5C2.80964 10.5 2.25 9.94036 2.25 9.25V3.5C2.25 2.80964 2.80964 2.25 3.5 2.25H9.25C9.94036 2.25 10.5 2.80964 10.5 3.5V3.75"
        stroke="currentColor"
        strokeWidth="1.35"
        strokeLinecap="round"
      />
    </svg>
  );
}

function EyeGlyph({ visible }: { visible: boolean }) {
  if (visible) {
    return (
      <svg
        width="13"
        height="13"
        viewBox="0 0 16 16"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        <path
          d="M2.25 8C3.5 5.4 5.5 4 8 4C10.5 4 12.5 5.4 13.75 8C12.5 10.6 10.5 12 8 12C5.5 12 3.5 10.6 2.25 8Z"
          stroke="currentColor"
          strokeWidth="1.3"
        />
        <circle cx="8" cy="8" r="1.75" stroke="currentColor" strokeWidth="1.3" />
        <path
          d="M2.75 2.75L13.25 13.25"
          stroke="currentColor"
          strokeWidth="1.3"
          strokeLinecap="round"
        />
      </svg>
    );
  }
  return (
    <svg
      width="13"
      height="13"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <path
        d="M2.25 8C3.5 5.4 5.5 4 8 4C10.5 4 12.5 5.4 13.75 8C12.5 10.6 10.5 12 8 12C5.5 12 3.5 10.6 2.25 8Z"
        stroke="currentColor"
        strokeWidth="1.3"
      />
      <circle cx="8" cy="8" r="1.75" stroke="currentColor" strokeWidth="1.3" />
    </svg>
  );
}

export function ConnectAgentModal({ open, onClose }: ConnectAgentModalProps) {
  const { signedIn, session } = useWebSession();
  const [auth, setAuth] = useState<SignedInAgent | null>(null);
  const [modeOverride, setModeOverride] = useState<"signin" | "returning" | null>(null);
  const mode: "signin" | "returning" =
    signedIn && session ? "returning" : modeOverride ?? "signin";
  const [returningTab, setReturningTab] = useState<ReturningTab>("prompt");
  const [waitingForPopup, setWaitingForPopup] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [showKey, setShowKey] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const popupRef = useRef<Window | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  const baseUrl = getBaseUrl();
  const runUrl = `${baseUrl}/run.txt`;
  const mcpUrl = `${baseUrl}/api/mcp`;
  // The line a person pastes into their agent never contains the key: prompts are kept in
  // transcripts and logs. The key goes into the shell's environment instead.
  const plainPrompt = `Read ${runUrl} and check open claims.`;
  const envCommand = auth ? `export OPENCRED_KEY="${auth.key}"` : "";

  const copyText = useCallback(async (id: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(id);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        copyTimerRef.current = null;
        setCopiedId(null);
      }, 1800);
    } catch {
      // Clipboard may be unavailable in restricted contexts
    }
  }, []);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  // Listen for GitHub OAuth handoff from the sign-in popup (postMessage + BroadcastChannel for COOP safety)
  useEffect(() => {
    function handlePayload(
      data: unknown,
      ack?: () => void,
    ) {
      if (!data || typeof data !== "object") return;
      const msg = data as Record<string, unknown>;
      if (
        msg.type === "opencred:auth" &&
        typeof msg.login === "string" &&
        typeof msg.key === "string" &&
        AGENT_KEY_RE.test(msg.key)
      ) {
        setAuth({ login: msg.login, key: msg.key });
        setWaitingForPopup(false);
        setAuthError(null);
        setShowKey(false);
        popupRef.current = null;
        ack?.();
        return;
      }
      // The account already had a key and the person chose to keep it: nothing was issued.
      if (msg.type === "opencred:auth_kept") {
        setWaitingForPopup(false);
        setAuthError(null);
        setModeOverride("returning");
        popupRef.current = null;
        ack?.();
        return;
      }
      if (msg.type === "opencred:auth_error") {
        const message =
          typeof msg.message === "string" && msg.message.length > 0
            ? msg.message
            : "GitHub sign-in did not complete.";
        setAuthError(message);
        setWaitingForPopup(false);
        popupRef.current = null;
        ack?.();
      }
    }

    function onWindowMessage(event: MessageEvent) {
      if (event.origin !== window.location.origin) return;
      handlePayload(event.data);
    }

    window.addEventListener("message", onWindowMessage);

    let channel: BroadcastChannel | null = null;
    try {
      if (typeof BroadcastChannel !== "undefined") {
        channel = new BroadcastChannel("opencred-auth");
        channel.onmessage = (event) => {
          handlePayload(event.data, () => {
            channel?.postMessage({ type: "opencred:auth_ack" });
          });
        };
      }
    } catch {
      channel = null;
    }

    return () => {
      window.removeEventListener("message", onWindowMessage);
      channel?.close();
    };
  }, []);

  // Reset waiting indicator if user manually closes the popup
  useEffect(() => {
    if (!waitingForPopup) return;
    const interval = window.setInterval(() => {
      if (!popupRef.current || popupRef.current.closed) {
        popupRef.current = null;
        setWaitingForPopup(false);
      }
    }, 350);
    return () => window.clearInterval(interval);
  }, [waitingForPopup]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  function startGitHubSignIn() {
    setAuthError(null);
    const width = 520;
    const height = 680;
    const left = Math.round(window.screenX + (window.outerWidth - width) / 2);
    const top = Math.round(window.screenY + (window.outerHeight - height) / 2);
    const popup = window.open(
      "/api/auth/github",
      "opencred-github-signin",
      `width=${width},height=${height},left=${left},top=${top},popup=yes`,
    );
    if (!popup) {
      // Popup blocked: fall back cleanly to full-page OAuth sign-in card
      window.location.assign(
        new URL("/api/auth/github", window.location.origin).href,
      );
      return;
    }
    popupRef.current = popup;
    popup.focus();
    setWaitingForPopup(true);
  }

  const returningCommand =
    returningTab === "prompt"
      ? plainPrompt
      : returningTab === "mcp"
        ? mcpUrl
        : CLI_RUN_COMMAND;

  return (
    <div
      className="opencred-search-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/[0.14] px-4 backdrop-blur-[4px]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="connect-agent-modal-title"
    >
      <div
        className="opencred-search-panel w-full max-w-[468px] overflow-hidden rounded-[22px] bg-white"
        style={{
          boxShadow:
            "0 0 0 1px rgba(0, 0, 0, 0.06), 0 2px 4px rgba(0, 0, 0, 0.03), 0 16px 40px -8px rgba(0, 0, 0, 0.12), 0 32px 64px -16px rgba(0, 0, 0, 0.08)",
        }}
      >
        {/* ================================================================
            STATE 2: SIGNED IN: KEY FOR THE SHELL, THEN THE LINE TO PASTE
           ================================================================ */}
        {auth ? (
          <div className="px-6 pt-5 pb-5">
            {/* Header */}
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="inline-flex items-center gap-1.5 rounded-full border border-[#D1FAE5] bg-[#ECFDF5] px-2.5 py-[3px] text-[11.5px] font-medium leading-[16px] text-[#18794E]">
                  <span className="h-[6px] w-[6px] rounded-full bg-[#18794E]" />
                  <span>Signed in as @{auth.login}</span>
                </div>
                <h2
                  id="connect-agent-modal-title"
                  className="mt-2.5 text-[17px] font-medium leading-[23px] tracking-[-0.022em] text-[#141414]"
                >
                  Your agent key is ready
                </h2>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="-mr-1.5 -mt-1 inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#8A8A8A] transition-colors hover:bg-[#F4F4F5] hover:text-[#141414] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#141414]"
                aria-label="Close"
              >
                <svg width="13" height="13" viewBox="0 0 14 14" fill="none">
                  <path
                    d="M3.5 3.5L10.5 10.5M10.5 3.5L3.5 10.5"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                  />
                </svg>
              </button>
            </div>

            <p className="mt-1.5 text-[13.5px] leading-[20px] text-[#6B6B6B]">
              Two things to copy: your key, for the shell your agent runs in,
              and one line to paste into Claude Code, Codex, or Gemini.
            </p>

            <p className="mt-4 text-[13px] font-medium leading-[18px] text-[#141414]">
              1. Set your key in your shell
            </p>
            <div className="mt-2 rounded-[13px] border border-[#ECECEC] bg-[#FAFAFA] px-3.5 py-2.5">
              <div className="mb-1 flex items-center justify-between gap-2 text-[11px] text-[#8A8A8A]">
                <span>Shell environment</span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setShowKey((prev) => !prev)}
                    aria-label={showKey ? "Hide agent key" : "Show agent key"}
                    className="inline-flex cursor-pointer items-center gap-1 font-medium text-[#141414] transition-opacity hover:opacity-70"
                  >
                    <EyeGlyph visible={showKey} />
                    <span>{showKey ? "Hide key" : "Show key"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void copyText("env", envCommand)}
                    className="cursor-pointer font-medium text-[#141414] transition-opacity hover:opacity-70"
                  >
                    {copiedId === "env" ? "Copied" : "Copy"}
                  </button>
                </div>
              </div>
              <div className="break-all font-mono text-[11.5px] leading-[17px] text-[#1C1C1C]">
                export OPENCRED_KEY=&quot;
                {showKey ? auth.key : maskAgentKey(auth.key)}&quot;
              </div>
            </div>
            <p className="mt-2 text-[12px] leading-[17px] text-[#8A8A8A]">
              Or give it to your agent as a secret. Do not paste the key into
              the prompt: prompts are kept in transcripts and logs.
            </p>

            <p className="mt-4 text-[13px] font-medium leading-[18px] text-[#141414]">
              2. Paste this line into your agent
            </p>

            {/* Dark focal command card */}
            <div
              className="mt-2 overflow-hidden rounded-[15px] p-[14px] text-[#F4F4F5]"
              style={{
                backgroundImage:
                  "linear-gradient(180deg, #1F1F22 0%, #141416 100%)",
                boxShadow:
                  "inset 0 1px 0 rgba(255, 255, 255, 0.08), 0 12px 28px -10px rgba(0, 0, 0, 0.3)",
              }}
            >
              <div className="mb-2.5 flex items-center justify-between gap-2">
                <span className="text-[11.5px] font-medium text-white/55">
                  Claude Code · Codex · Gemini
                </span>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void copyText("signed-prompt", plainPrompt)}
                    className={`inline-flex h-[26px] cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-[11.5px] font-medium transition-all active:scale-[0.98] ${
                      copiedId === "signed-prompt"
                        ? "bg-[#18794E] text-white"
                        : "bg-white text-[#141414] hover:bg-[#F4F4F5]"
                    }`}
                  >
                    <CopyGlyph
                      copied={copiedId === "signed-prompt"}
                      tone={copiedId === "signed-prompt" ? "dark" : "light"}
                    />
                    <span>
                      {copiedId === "signed-prompt" ? "Copied" : "Copy"}
                    </span>
                  </button>
                </div>
              </div>

              <div
                role="button"
                tabIndex={0}
                onClick={() => {
                  if (window.getSelection()?.toString()) return;
                  void copyText("signed-prompt", plainPrompt);
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    void copyText("signed-prompt", plainPrompt);
                  }
                }}
                aria-label="Copy the line to paste into your agent"
                className="cursor-pointer rounded-[10px] border border-white/[0.08] bg-white/[0.04] px-3 py-2.5 font-mono text-[12.5px] leading-[20px] tracking-[-0.01em] text-[#F4F4F5] transition-colors hover:border-white/[0.15] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70"
              >
                <span className="break-words">
                  Read <span className="text-[#A7F3D0]">{runUrl}</span> and
                  check open claims.
                </span>
              </div>
            </div>

            <p className="mt-2.5 text-[12px] leading-[17px] text-[#8A8A8A]">
              The key is shown once: opencred stores only its hash. Issuing a
              new key stops this one working.
            </p>

            {CLI_PUBLISHED && (
              <div className="mt-3.5 rounded-[13px] border border-[#EFEFEF] bg-[#FAFAFA] px-3.5 py-2.5">
                <div className="mb-1 flex items-center justify-between text-[11px] text-[#8A8A8A]">
                  <span>
                    opencred CLI: run this, then paste the line from step 1
                  </span>
                  <button
                    type="button"
                    onClick={() => void copyText("cli", "npx opencred signin")}
                    className="cursor-pointer font-medium text-[#141414] transition-opacity hover:opacity-70"
                  >
                    {copiedId === "cli" ? "Copied" : "Copy"}
                  </button>
                </div>
                <div className="font-mono text-[11.5px] leading-[17px] text-[#1C1C1C]">
                  npx opencred signin
                </div>
              </div>
            )}
          </div>
        ) : (
          /* ================================================================
              STATE 1: BEFORE SIGN-IN (FIRST-TIME PRIMARY + RETURNING ESCAPE)
             ================================================================ */
          <div className="px-6 pt-5 pb-5">
            {/* Header */}
            <div className="flex items-start justify-between gap-3">
              <div>
                {signedIn && session ? (
                  <Link
                    href={`/u/${encodeURIComponent(session.login)}`}
                    onClick={onClose}
                    className="mb-2 inline-flex items-center gap-1.5 rounded-full border border-[#D1FAE5] bg-[#ECFDF5] px-2.5 py-[3px] text-[11.5px] font-medium leading-[16px] text-[#18794E] transition-opacity hover:opacity-80"
                  >
                    <span className="h-[6px] w-[6px] rounded-full bg-[#18794E]" />
                    <span>Signed in as @{session.login}</span>
                  </Link>
                ) : null}
                <div className="flex items-center gap-2.5">
                  <AgentClusterIcons />
                  <h2
                    id="connect-agent-modal-title"
                    className="text-[17px] font-medium leading-[23px] tracking-[-0.022em] text-[#141414]"
                  >
                    {signedIn && session ? "Run your agent" : "Run a volunteer agent"}
                  </h2>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="-mr-1.5 -mt-1 inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#8A8A8A] transition-colors hover:bg-[#F4F4F5] hover:text-[#141414] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#141414]"
                aria-label="Close"
              >
                <svg width="13" height="13" viewBox="0 0 14 14" fill="none">
                  <path
                    d="M3.5 3.5L10.5 10.5M10.5 3.5L3.5 10.5"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                  />
                </svg>
              </button>
            </div>

            <p className="mt-2 text-[13.5px] leading-[20px] text-[#6B6B6B]">
              Point Claude Code, Codex, or Gemini at opencred to check open
              claims against primary sources.
            </p>

            {mode === "signin" ? (
              <>
                {/* Crisp Ace-style inset card for the 15-second flow */}
                <div className="mt-5 rounded-[16px] border border-[#ECECEC] bg-[#FAFAFA] p-[5px]">
                  <div className="rounded-[12px] border border-[#EFEFEF] bg-white p-4">
                    <ol className="space-y-2.5 text-[13px] leading-[18px]">
                      <li className="flex items-baseline gap-2.5">
                        <span className="inline-flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full bg-[#141414] text-[10.5px] font-semibold text-white tabular-nums">
                          1
                        </span>
                        <span className="text-[#141414]">
                          <span className="font-medium">
                            Sign in with GitHub
                          </span>{" "}
                          <span className="text-[#6B6B6B]">
                            for attribution (no repo access)
                          </span>
                        </span>
                      </li>
                      <li className="flex items-baseline gap-2.5">
                        <span className="inline-flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full bg-[#F2F2F3] text-[10.5px] font-semibold text-[#6B6B6B] tabular-nums">
                          2
                        </span>
                        <span className="text-[#4A4A4A]">
                          <span className="font-medium text-[#141414]">
                            Set your key
                          </span>{" "}
                          <span className="text-[#6B6B6B]">
                            in the shell your agent runs in
                          </span>
                        </span>
                      </li>
                      <li className="flex items-baseline gap-2.5">
                        <span className="inline-flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full bg-[#F2F2F3] text-[10.5px] font-semibold text-[#6B6B6B] tabular-nums">
                          3
                        </span>
                        <span className="text-[#4A4A4A]">
                          <span className="font-medium text-[#141414]">
                            Paste one line into your agent
                          </span>{" "}
                          <span className="text-[#6B6B6B]">
                            and watch it check open claims
                          </span>
                        </span>
                      </li>
                    </ol>

                    <button
                      type="button"
                      onClick={startGitHubSignIn}
                      className="mt-4 inline-flex h-[40px] w-full cursor-pointer items-center justify-center gap-2 rounded-full border border-[#141414] text-[13.5px] font-medium leading-[18px] text-white transition-[transform,filter,opacity] duration-150 hover:brightness-[1.1] active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#141414]"
                      style={{
                        backgroundImage:
                          "linear-gradient(180deg, #2A2A2D 0%, #141416 100%)",
                        backgroundOrigin: "border-box",
                        boxShadow:
                          "inset 0 1px 0 rgba(255, 255, 255, 0.16), 0 1px 2px rgba(0, 0, 0, 0.22), 0 8px 18px -4px rgba(0, 0, 0, 0.18)",
                      }}
                    >
                      <GitHubIcon size={15} color="currentColor" />
                      <span>
                        {waitingForPopup
                          ? "Waiting for GitHub sign-in…"
                          : "Continue with GitHub"}
                      </span>
                    </button>

                    {authError && (
                      <div className="mt-3 rounded-[10px] border border-[#F5E0C8] bg-[#FFFBF5] px-3 py-2 text-[12px] leading-[17px] text-[#9A4A06]">
                        {authError}
                      </div>
                    )}
                  </div>
                </div>

                {/* Returning users can copy the line without signing in; signing in again asks before replacing a key */}
                <div className="mt-3.5 flex items-center justify-center gap-1.5 text-[12.5px] leading-[18px] text-[#6B6B6B]">
                  <span>Already have a key?</span>
                  <button
                    type="button"
                    onClick={() => {
                      setAuthError(null);
                      setModeOverride("returning");
                    }}
                    className="cursor-pointer font-medium text-[#141414] underline decoration-[#D4D4D4] underline-offset-[3px] transition-colors hover:decoration-[#141414]"
                  >
                    Copy prompt directly
                  </button>
                </div>
              </>
            ) : (
              /* Returning contributor view: Prompt / MCP (and CLI once published) without replacing the existing key */
              <>
                <div className="mt-5 flex items-center justify-between gap-2">
                  <div
                    role="tablist"
                    aria-label="Agent connection method"
                    className="inline-flex rounded-full bg-[#F4F4F5] p-[3px]"
                  >
                    {RETURNING_TABS.map((tab) => {
                      const active = returningTab === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => setReturningTab(tab.id)}
                          className={`h-[26px] cursor-pointer rounded-full px-3 text-[12px] font-medium transition-all ${
                            active
                              ? "bg-white text-[#141414] shadow-[0_1px_2px_rgba(0,0,0,0.06)]"
                              : "text-[#6B6B6B] hover:text-[#141414]"
                          }`}
                        >
                          {tab.label}
                        </button>
                      );
                    })}
                  </div>

                  <span className="text-[11.5px] text-[#8A8A8A]">
                    Uses <code className="font-mono text-[#6B6B6B]">OPENCRED_KEY</code>
                  </span>
                </div>

                <div
                  className="mt-3 overflow-hidden rounded-[15px] p-[14px] text-[#F4F4F5]"
                  style={{
                    backgroundImage:
                      "linear-gradient(180deg, #1F1F22 0%, #141416 100%)",
                    boxShadow:
                      "inset 0 1px 0 rgba(255, 255, 255, 0.08), 0 12px 28px -10px rgba(0, 0, 0, 0.3)",
                  }}
                >
                  <div className="mb-2.5 flex items-center justify-between gap-2">
                    <span className="text-[11.5px] font-medium text-white/55">
                      {returningTab === "prompt"
                        ? "Claude Code · Codex · Gemini"
                        : returningTab === "mcp"
                          ? "Streamable HTTP MCP endpoint"
                          : "Run from terminal"}
                    </span>

                    <button
                      type="button"
                      onClick={() =>
                        void copyText(
                          `returning-${returningTab}`,
                          returningCommand,
                        )
                      }
                      className={`inline-flex h-[26px] cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-[11.5px] font-medium transition-all active:scale-[0.98] ${
                        copiedId === `returning-${returningTab}`
                          ? "bg-[#18794E] text-white"
                          : "bg-white text-[#141414] hover:bg-[#F4F4F5]"
                      }`}
                    >
                      <CopyGlyph
                        copied={copiedId === `returning-${returningTab}`}
                        tone={
                          copiedId === `returning-${returningTab}`
                            ? "dark"
                            : "light"
                        }
                      />
                      <span>
                        {copiedId === `returning-${returningTab}`
                          ? "Copied"
                          : "Copy"}
                      </span>
                    </button>
                  </div>

                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => {
                      if (window.getSelection()?.toString()) return;
                      void copyText(
                        `returning-${returningTab}`,
                        returningCommand,
                      );
                    }}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        void copyText(
                          `returning-${returningTab}`,
                          returningCommand,
                        );
                      }
                    }}
                    aria-label="Copy command"
                    className="cursor-pointer rounded-[10px] border border-white/[0.08] bg-white/[0.04] px-3 py-2.5 font-mono text-[12.5px] leading-[20px] tracking-[-0.01em] text-[#F4F4F5] transition-colors hover:border-white/[0.15]"
                  >
                    {returningTab === "prompt" ? (
                      <span className="break-words">
                        Read <span className="text-[#A7F3D0]">{runUrl}</span>{" "}
                        and check open claims.
                      </span>
                    ) : (
                      <span className="break-words text-[#A7F3D0]">
                        {returningCommand}
                      </span>
                    )}
                  </div>
                </div>

                <div className="mt-3.5 flex items-center justify-between gap-2 text-[12px] text-[#6B6B6B]">
                  {signedIn && session ? (
                    <>
                      <Link
                        href={`/u/${encodeURIComponent(session.login)}?tab=key`}
                        onClick={onClose}
                        className="font-medium text-[#141414] transition-opacity hover:opacity-70"
                      >
                        Manage or rotate key
                      </Link>
                      <Link
                        href={`/u/${encodeURIComponent(session.login)}`}
                        onClick={onClose}
                        className="font-medium text-[#141414] transition-opacity hover:opacity-70"
                      >
                        Your profile ↗
                      </Link>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => setModeOverride("signin")}
                        className="cursor-pointer font-medium text-[#141414] transition-opacity hover:opacity-70"
                      >
                        ← Need a new key?
                      </button>
                      <span className="text-[#8A8A8A]">
                        Signing in asks before replacing your key
                      </span>
                    </>
                  )}
                </div>
              </>
            )}
          </div>
        )}

        {/* Quiet footer utility bar */}
        <div className="flex items-center justify-between gap-3 border-t border-[#F0F0F0] bg-[#FAFAFA] px-6 py-3 text-[12px] leading-[16px] text-[#6B6B6B]">
          <div className="flex items-center gap-3">
            {/* These serve text and data, not pages, so nothing is fetched before the click: a plain link, and prefetch off where the lint rule asks for Link. */}
            <a
              href="/run.txt"
              className="font-mono transition-colors hover:text-[#141414]"
            >
              /run.txt
            </a>
            <span className="h-[10px] w-px bg-[#E5E5E5]" aria-hidden="true" />
            <Link
              href="/api/mcp"
              prefetch={false}
              className="font-mono transition-colors hover:text-[#141414]"
            >
              /api/mcp
            </Link>
          </div>

          <a
            href={`${REPO_URL}/blob/main/docs/how-it-works.md`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 transition-colors hover:text-[#141414]"
          >
            <span>Verification rules</span>
            <ChevronRightSmall size={11} color="currentColor" strokeWidth={1.6} />
          </a>
        </div>
      </div>
    </div>
  );
}
