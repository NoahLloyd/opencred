"use client";

import { useEffect, useRef, useState } from "react";
import { getSubjectAgentCommand } from "@/lib/site";

interface RunAgentButtonProps {
  subjectName: string;
}

export function RunAgentButton({ subjectName }: RunAgentButtonProps) {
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
    const command = getSubjectAgentCommand(subjectName);
    try {
      await navigator.clipboard.writeText(command);
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = command;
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
    <button
      type="button"
      onClick={handleCopy}
      title={`Copy prompt to verify a claim by ${subjectName}`}
      className="inline-flex h-8 items-center gap-1.5 rounded-[7px] border border-white/[0.10] bg-[#111215] px-3 text-[12.5px] font-medium text-[#F7F8F8] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] transition-colors hover:border-white/[0.18] hover:bg-[#16181D] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/25 cursor-pointer"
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
            <path
              d="M3.25 4.25L6.75 8L3.25 11.75"
              stroke="currentColor"
              strokeWidth="1.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M8.25 11.75H12.75"
              stroke="currentColor"
              strokeWidth="1.4"
              strokeLinecap="round"
            />
          </svg>
          <span>Run agent</span>
        </>
      )}
    </button>
  );
}
