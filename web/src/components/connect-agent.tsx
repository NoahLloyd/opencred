"use client";

import { useEffect, useRef, useState } from "react";

type ConnectMode = "prompt" | "cli";

const CLI_COMMAND = "npx opencred run";
const AGENT_PROMPT =
  "Read https://github.com/NoahLloyd/opencred/blob/main/docs/how-it-works.md, verify a public claim against independent sources, and open a PR with the evidence.";

export function ConnectAgent() {
  const [mode, setMode] = useState<ConnectMode>("prompt");
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const activeText = mode === "cli" ? CLI_COMMAND : AGENT_PROMPT;

  function selectMode(next: ConnectMode) {
    setMode(next);
    setCopied(false);
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(activeText);
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = activeText;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
    }

    setCopied(true);
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => {
      setCopied(false);
      timerRef.current = null;
    }, 1800);
  }

  return (
    <div
      id="connect"
      className="mt-5 scroll-mt-20 overflow-hidden rounded-[10px] border border-white/[0.09] bg-[#101014] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
    >
      {/* Top mode switcher + honest runner status */}
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-white/[0.07] bg-white/[0.015] px-3.5 py-2 sm:px-4">
        <div
          role="tablist"
          aria-label="Connect your agent"
          className="inline-flex items-center gap-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === "prompt"}
            onClick={() => selectMode("prompt")}
            className={`h-[26px] rounded-[6px] px-2.5 text-[12px] font-medium transition-colors cursor-pointer ${
              mode === "prompt"
                ? "bg-[#1F1F28] text-[#F4F4F6] ring-1 ring-white/[0.14] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
                : "text-[#A1A1AF] hover:bg-white/[0.04] hover:text-[#F4F4F6]"
            }`}
          >
            Agent prompt
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "cli"}
            onClick={() => selectMode("cli")}
            className={`h-[26px] rounded-[6px] px-2.5 text-[12px] font-medium transition-colors cursor-pointer ${
              mode === "cli"
                ? "bg-[#1F1F28] text-[#F4F4F6] ring-1 ring-white/[0.14] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
                : "text-[#A1A1AF] hover:bg-white/[0.04] hover:text-[#F4F4F6]"
            }`}
          >
            Planned CLI
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px]">
          <span className="text-[#858594]">
            {mode === "prompt" ? "Works in Claude Code & Codex" : "Runner in progress"}
          </span>
          <span aria-hidden="true" className="text-[#52525E]">
            ·
          </span>
          <a
            href="https://github.com/NoahLloyd/opencred"
            target="_blank"
            rel="noreferrer"
            className="text-[#A1A1AF] underline decoration-white/25 underline-offset-4 transition-colors hover:text-[#F4F4F6] hover:decoration-white/70"
          >
            Help build it on GitHub
          </a>
        </div>
      </div>

      {/* Main command / prompt row */}
      <div
        className={`flex justify-between gap-3 px-3.5 py-2.5 sm:px-4 sm:py-3 ${
          mode === "prompt" ? "items-start" : "items-center"
        }`}
      >
        <div
          className={`flex min-w-0 flex-1 gap-2.5 ${
            mode === "prompt" ? "items-start" : "items-center"
          }`}
        >
          {mode === "cli" && (
            <span
              aria-hidden="true"
              className="shrink-0 font-mono text-[13px] text-[#5C5C68] select-none"
            >
              $
            </span>
          )}
          <code
            className={`block min-w-0 flex-1 font-mono ${
              mode === "cli"
                ? "truncate text-[13px] text-[#858594]"
                : "whitespace-normal break-words text-[12.5px] leading-[1.55] text-[#E4E4E7]"
            }`}
          >
            {activeText}
          </code>
        </div>

        {mode === "prompt" ? (
          <button
            type="button"
            onClick={handleCopy}
            aria-label="Copy agent prompt"
            className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-[6px] border border-white/[0.1] bg-[#16161D] px-2.5 text-[12px] font-medium text-[#E4E4E7] shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] transition-colors hover:border-white/[0.18] hover:bg-[#1F1F28] hover:text-[#F4F4F6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/30 cursor-pointer"
          >
            {copied ? (
              <>
                <svg
                  width="13"
                  height="13"
                  viewBox="0 0 16 16"
                  fill="none"
                  aria-hidden="true"
                  className="text-[#34D399]"
                >
                  <path
                    d="M3.5 8.5L6.5 11.5L12.5 4.5"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                <span className="text-[#34D399]">Copied</span>
              </>
            ) : (
              <>
                <svg
                  width="13"
                  height="13"
                  viewBox="0 0 16 16"
                  fill="none"
                  aria-hidden="true"
                  className="text-[#A1A1AF]"
                >
                  <rect
                    x="5.5"
                    y="5.5"
                    width="8"
                    height="8"
                    rx="1.5"
                    stroke="currentColor"
                    strokeWidth="1.3"
                  />
                  <path
                    d="M3.5 10.5H3A1.5 1.5 0 0 1 1.5 9V3A1.5 1.5 0 0 1 3 1.5H9A1.5 1.5 0 0 1 10.5 3V3.5"
                    stroke="currentColor"
                    strokeWidth="1.3"
                    strokeLinecap="round"
                  />
                </svg>
                <span>Copy</span>
              </>
            )}
          </button>
        ) : (
          <a
            href="https://github.com/NoahLloyd/opencred/blob/main/docs/how-it-works.md"
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-7 shrink-0 items-center rounded-[6px] border border-white/[0.09] bg-[#16161D] px-2.5 text-[12px] font-medium text-[#A1A1AF] transition-colors hover:border-white/[0.16] hover:text-[#F4F4F6]"
          >
            Spec
          </a>
        )}
      </div>
    </div>
  );
}
