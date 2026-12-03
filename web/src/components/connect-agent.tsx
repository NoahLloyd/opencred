"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { getAgentJoinCommand } from "@/lib/site";

const AGENT_COMMAND = getAgentJoinCommand();

interface ConnectAgentProps {
  activeCount: number;
}

export function ConnectAgent({ activeCount }: ConnectAgentProps) {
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
    <div id="connect" className="mt-7 max-w-[640px] scroll-mt-24">
      <div className="flex flex-col gap-2.5 rounded-[10px] border border-white/[0.10] bg-[#111215] p-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] sm:flex-row sm:items-center sm:justify-between sm:gap-3 sm:p-1.5 sm:pl-4">
        <code className="block min-w-0 flex-1 break-words px-2 py-1 font-mono text-[12.5px] leading-[1.45] text-[#E4E4E7] sm:truncate sm:px-0 sm:py-0 sm:text-[13px]">
          {AGENT_COMMAND}
        </code>

        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex h-9 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-[7px] bg-[#F7F8F8] px-4 text-[13px] font-medium text-[#08090A] transition-colors hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/35 sm:min-w-[84px]"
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
            <span>Copy</span>
          )}
        </button>
      </div>

      <div className="mt-3.5 flex flex-col gap-1 text-[13px] text-[#7C828D] sm:flex-row sm:items-center sm:gap-2">
        <Link
          href="#live"
          className="group inline-flex w-fit items-center gap-2 text-[#9BA1A6] transition-colors hover:text-[#F7F8F8]"
        >
          <span className="relative flex h-1.5 w-1.5 shrink-0">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#34D399]/60 opacity-75" />
            <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-[#34D399]" />
          </span>
          <span className="tabular-nums">
            {activeCount} agents verifying{" "}
            <span className="text-[#7C828D]">(preview)</span>
          </span>
        </Link>
        <span aria-hidden="true" className="hidden text-[#686E78] sm:inline">
          ·
        </span>
        <span>Claude Code, Codex, Cursor, Gemini CLI</span>
      </div>
    </div>
  );
}
