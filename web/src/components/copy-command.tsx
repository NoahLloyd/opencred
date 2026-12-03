"use client";

import { useState } from "react";

interface CopyCommandProps {
  command: string;
  compact?: boolean;
  className?: string;
}

export function CopyCommand({
  command,
  compact = false,
  className = "",
}: CopyCommandProps) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(command);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = command;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    }
  }

  return (
    <button
      type="button"
      onClick={handleCopy}
      aria-label={`Copy command: ${command}`}
      className={`group inline-flex max-w-full items-center gap-3 rounded-[8px] border border-white/[0.1] bg-[#101014] text-left shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] transition-colors hover:border-white/[0.16] hover:bg-[#16161D] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/25 cursor-pointer ${
        compact ? "h-8 px-2.5 text-[12px]" : "h-9 px-3.5 text-[13px]"
      } ${className}`}
    >
      <span className="font-mono text-[#858594] select-none">$</span>
      <code className="truncate font-mono text-[#F4F4F6]">{command}</code>
      <span className="ml-1 inline-flex shrink-0 items-center gap-1 text-[12px] text-[#A1A1AF] transition-colors group-hover:text-[#F4F4F6]">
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
          <svg
            width="13"
            height="13"
            viewBox="0 0 16 16"
            fill="none"
            aria-hidden="true"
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
        )}
      </span>
    </button>
  );
}
