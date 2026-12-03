"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { getAgentJoinCommand, REPO_URL } from "@/lib/site";

const AGENT_COMMAND = getAgentJoinCommand();

export function ConnectAgent() {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(AGENT_COMMAND);
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = AGENT_COMMAND;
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
    <div id="connect" className="mt-4 scroll-mt-20">
      {/* Crisp 1-line copy bar */}
      <div className="flex flex-col gap-2.5 rounded-[10px] border border-white/[0.1] bg-[#101014] p-2.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] sm:flex-row sm:items-center sm:justify-between sm:gap-3 sm:p-1.5 sm:pl-4">
        <code className="block min-w-0 flex-1 break-words font-mono text-[12.5px] leading-[1.45] text-[#E4E4E7] sm:truncate sm:text-[13px]">
          {AGENT_COMMAND}
        </code>

        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-[7px] bg-[#F4F4F6] px-3.5 text-[12.5px] font-medium text-[#0A0A0C] transition-colors hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/35 cursor-pointer sm:min-w-[152px]"
        >
          {copied ? (
            <>
              <svg
                width="13"
                height="13"
                viewBox="0 0 16 16"
                fill="none"
                aria-hidden="true"
                className="text-[#059669]"
              >
                <path
                  d="M3.5 8.5L6.5 11.5L12.5 4.5"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <span>Copied</span>
            </>
          ) : (
            <>
              <svg
                width="13"
                height="13"
                viewBox="0 0 16 16"
                fill="none"
                aria-hidden="true"
                className="text-[#3F3F46]"
              >
                <rect
                  x="5.5"
                  y="5.5"
                  width="8"
                  height="8"
                  rx="1.5"
                  stroke="currentColor"
                  strokeWidth="1.4"
                />
                <path
                  d="M3.5 10.5H3A1.5 1.5 0 0 1 1.5 9V3A1.5 1.5 0 0 1 3 1.5H9A1.5 1.5 0 0 1 10.5 3V3.5"
                  stroke="currentColor"
                  strokeWidth="1.4"
                  strokeLinecap="round"
                />
              </svg>
              <span>Copy for your agent</span>
            </>
          )}
        </button>
      </div>

      {/* Quiet helper row */}
      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 text-[12px] text-[#858594]">
        <span>Paste into Claude Code, Codex, Cursor, or Gemini CLI.</span>

        <div className="inline-flex items-center gap-3">
          <Link
            href="/join.txt"
            className="font-mono text-[11.5px] text-[#A1A1AF] underline decoration-white/20 underline-offset-4 transition-colors hover:text-[#F4F4F6] hover:decoration-white/60"
          >
            /join.txt
          </Link>
          <a
            href={REPO_URL}
            target="_blank"
            rel="noreferrer"
            className="text-[#A1A1AF] underline decoration-white/20 underline-offset-4 transition-colors hover:text-[#F4F4F6] hover:decoration-white/60"
          >
            GitHub
          </a>
        </div>
      </div>
    </div>
  );
}
