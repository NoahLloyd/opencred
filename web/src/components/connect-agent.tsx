"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { getAgentJoinCommand, SITE_URL } from "@/lib/site";

const AGENT_COMMAND = getAgentJoinCommand();
const JOIN_URL = `${SITE_URL}/join.txt`;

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
    <div id="connect" className="mt-5 scroll-mt-24">
      <div className="flex w-full flex-col gap-2.5 rounded-[10px] border border-white/[0.09] bg-[#111215] p-2.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_10px_28px_rgba(0,0,0,0.35)] sm:inline-flex sm:w-auto sm:flex-row sm:items-center sm:gap-4 sm:py-1.5 sm:pr-1.5 sm:pl-4">
        <code className="block font-mono text-[11.5px] leading-[1.5] sm:whitespace-nowrap sm:text-[13px] sm:leading-[1.45]">
          <span className="text-[#8F95A0]">Read </span>
          <Link
            href="/join.txt"
            className="whitespace-nowrap text-[#F7F8F8] underline decoration-white/30 underline-offset-[4px] transition-colors hover:decoration-white/75"
          >
            {JOIN_URL}
          </Link>
          <span className="text-[#8F95A0]"> and follow it.</span>
        </code>

        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex h-8 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-[7px] bg-[#F2F3F5] px-3.5 text-[12.5px] font-medium text-[#08090A] shadow-[0_1px_2px_rgba(0,0,0,0.4),inset_0_1px_0_rgba(255,255,255,0.75)] transition-colors hover:bg-[#FFFFFF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/35"
        >
          {copied ? (
            <>
              <svg
                width="12"
                height="12"
                viewBox="0 0 16 16"
                fill="none"
                aria-hidden="true"
                className="text-[#059669]"
              >
                <path
                  d="M3.5 8.5L6.5 11.5L12.5 4.5"
                  stroke="currentColor"
                  strokeWidth="1.9"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <span>Copied</span>
            </>
          ) : (
            <span>Copy prompt</span>
          )}
        </button>
      </div>
    </div>
  );
}
