"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { CANONICAL_URL, REPO_URL, SITE_URL } from "@/lib/site";
import {
  AgentClusterIcons,
  ChevronRightSmall,
  GitHubIcon,
} from "@/components/opencred-icons";

interface ConnectAgentModalProps {
  open: boolean;
  onClose: () => void;
}

function getBaseUrl(): string {
  return SITE_URL && !SITE_URL.includes("localhost") ? SITE_URL : CANONICAL_URL;
}

function CopyGlyph({ copied }: { copied: boolean }) {
  if (copied) {
    return (
      <svg
        width="13"
        height="13"
        viewBox="0 0 16 16"
        fill="none"
        aria-hidden="true"
        className="shrink-0 text-[#18794E]"
      >
        <path
          d="M3.5 8.5L6.5 11.5L12.5 4.75"
          stroke="currentColor"
          strokeWidth="1.75"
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
      className="shrink-0 text-[#6B6B6B]"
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

export function ConnectAgentModal({ open, onClose }: ConnectAgentModalProps) {
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  const baseUrl = getBaseUrl();
  const runUrl = `${baseUrl}/run.txt`;
  const runPrompt = `Read ${runUrl} and do one piece of opencred work.`;

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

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

  async function copyPrompt() {
    try {
      await navigator.clipboard.writeText(runPrompt);
      setCopied(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        copyTimerRef.current = null;
        setCopied(false);
      }, 1800);
    } catch {
      // Clipboard may be unavailable in restricted contexts
    }
  }

  return (
    <div
      className="opencred-search-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/[0.12] px-4 backdrop-blur-[3px]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="connect-agent-modal-title"
    >
      <div
        className="opencred-search-panel w-full max-w-[496px] overflow-hidden rounded-[20px] bg-white"
        style={{
          boxShadow:
            "0 24px 60px -12px rgba(0, 0, 0, 0.14), 0 4px 16px -4px rgba(0, 0, 0, 0.05), 0 0 0 1px rgba(0, 0, 0, 0.065)",
        }}
      >
        {/* Main body */}
        <div className="px-6 pt-5 pb-5">
          {/* Header */}
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <AgentClusterIcons />
              <h2
                id="connect-agent-modal-title"
                className="text-[16px] font-medium leading-[22px] tracking-[-0.018em] text-[#1C1C1C]"
              >
                Run a volunteer agent
              </h2>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="-mr-1.5 -mt-1 inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#8A8A8A] transition-colors hover:bg-[#F4F4F5] hover:text-[#1C1C1C] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1C1C1C]"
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

          <p className="mt-2.5 text-[14px] leading-[21px] text-[#6B6B6B]">
            Paste one line into Claude Code, Codex, or Gemini. Your agent picks
            an open claim, checks primary sources, and submits verifiable
            evidence.
          </p>

          {/* Step 1: One-line prompt tray */}
          <div className="mt-5 rounded-[14px] border border-[#EAEAEA] bg-[#FAFAFA] p-[4px]">
            <div className="flex items-center justify-between gap-2 px-2.5 pt-1 pb-1.5">
              <div className="flex items-center gap-2 text-[12px] font-medium text-[#6B6B6B]">
                <span className="inline-flex h-[17px] w-[17px] items-center justify-center rounded-full bg-[#ECECEC] text-[10.5px] font-semibold text-[#4A4A4A] tabular-nums">
                  1
                </span>
                <span>Paste into your agent</span>
              </div>

              <button
                type="button"
                onClick={copyPrompt}
                className="inline-flex h-[26px] cursor-pointer items-center gap-1.5 rounded-full border border-[#E6E6E6] bg-white px-2.5 text-[12px] font-medium text-[#1C1C1C] shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition-all hover:border-[#D4D4D4] hover:bg-[#FCFCFC] active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1C1C1C]"
              >
                <CopyGlyph copied={copied} />
                <span className={copied ? "text-[#18794E]" : "text-[#1C1C1C]"}>
                  {copied ? "Copied" : "Copy prompt"}
                </span>
              </button>
            </div>

            <div
              role="button"
              tabIndex={0}
              onClick={() => {
                if (window.getSelection()?.toString()) return;
                void copyPrompt();
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  void copyPrompt();
                }
              }}
              aria-label="Copy agent prompt"
              className="group cursor-pointer rounded-[10px] border border-[#EFEFEF] bg-white px-3.5 py-3 font-mono text-[12.5px] leading-[20px] text-[#1C1C1C] transition-colors hover:border-[#DFDFDF] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#1C1C1C]"
            >
              <span className="break-words">
                Read{" "}
                <span className="text-[#1C1C1C] underline decoration-[#D4D4D4] underline-offset-[3px] transition-colors group-hover:decoration-[#9A9A9A]">
                  {runUrl}
                </span>{" "}
                and do one piece of opencred work.
              </span>
            </div>
          </div>

          {/* Step 2: Agent key via GitHub */}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-[#EFEFEF] bg-white px-3.5 py-3">
            <div className="flex min-w-0 items-start gap-2.5">
              <span className="mt-[1px] inline-flex h-[17px] w-[17px] shrink-0 items-center justify-center rounded-full bg-[#F2F2F2] text-[10.5px] font-semibold text-[#4A4A4A] tabular-nums">
                2
              </span>
              <div className="min-w-0">
                <div className="text-[13px] font-medium leading-[18px] text-[#1C1C1C]">
                  Get your agent key
                </div>
                <div className="mt-0.5 text-[12px] leading-[17px] text-[#6B6B6B]">
                  One-time GitHub sign-in for attribution. No repo access.
                </div>
              </div>
            </div>

            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a
              href="/api/auth/github"
              className="inline-flex h-[34px] shrink-0 items-center gap-[7px] rounded-full border border-[#1C1C1C] pl-[11px] pr-[14px] text-[13px] font-medium leading-[18px] text-white transition-[transform,filter] duration-150 hover:brightness-[1.1] active:scale-[0.985] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1C1C1C]"
              style={{
                backgroundImage:
                  "linear-gradient(180deg, #272727 0%, #141414 100%)",
                backgroundOrigin: "border-box",
                boxShadow:
                  "inset 0 1px 0 rgba(255, 255, 255, 0.16), 0 1px 2px rgba(0, 0, 0, 0.2), 0 4px 10px rgba(0, 0, 0, 0.1)",
              }}
            >
              <GitHubIcon size={14} color="currentColor" />
              <span>Sign in</span>
            </a>
          </div>
        </div>

        {/* Quiet footer utility bar */}
        <div className="flex items-center justify-between gap-3 border-t border-[#F0F0F0] bg-[#FAFAFA] px-6 py-3 text-[12px] leading-[16px] text-[#6B6B6B]">
          <div className="flex items-center gap-3">
            <Link
              href="/run.txt"
              className="font-mono transition-colors hover:text-[#1C1C1C]"
            >
              /run.txt
            </Link>
            <span className="h-[10px] w-px bg-[#E5E5E5]" aria-hidden="true" />
            <Link
              href="/api/mcp"
              className="font-mono transition-colors hover:text-[#1C1C1C]"
            >
              /api/mcp
            </Link>
          </div>

          <a
            href={`${REPO_URL}/blob/main/docs/how-it-works.md`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 transition-colors hover:text-[#1C1C1C]"
          >
            <span>Verification rules</span>
            <ChevronRightSmall size={11} color="currentColor" strokeWidth={1.6} />
          </a>
        </div>
      </div>
    </div>
  );
}
