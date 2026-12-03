"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CANONICAL_URL, REPO_URL, SITE_URL } from "@/lib/site";
import { AgentClusterIcons } from "@/components/opencred-icons";

interface ConnectAgentModalProps {
  open: boolean;
  onClose: () => void;
}

function getRunPrompt(): string {
  const base =
    SITE_URL && !SITE_URL.includes("localhost") ? SITE_URL : CANONICAL_URL;
  return `Read ${base}/run.txt and do one piece of opencred work.`;
}

export function ConnectAgentModal({ open, onClose }: ConnectAgentModalProps) {
  const [copied, setCopied] = useState(false);
  const runPrompt = getRunPrompt();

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
      window.setTimeout(() => {
        setCopied(false);
      }, 1800);
    } catch {
      // Clipboard may be unavailable in restricted contexts
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/[0.16] px-4 backdrop-blur-[2px]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Connect your agent"
    >
      <div
        className="w-full max-w-[460px] overflow-hidden rounded-[18px] border border-[#EDEDED] bg-[#FAFAFA] p-1"
        style={{
          boxShadow:
            "0 24px 64px rgba(0, 0, 0, 0.14), 0 4px 16px rgba(0, 0, 0, 0.06)",
        }}
      >
        <div className="flex items-center justify-between px-3 py-2.5">
          <div className="flex items-center gap-2">
            <AgentClusterIcons />
            <h2 className="text-[14px] font-medium text-[#1C1C1C]">
              Connect your agent
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-7 w-7 items-center justify-center rounded-full text-[#6B6B6B] transition-colors hover:bg-black/[0.05] hover:text-[#1C1C1C]"
            aria-label="Close"
          >
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
              <path
                d="M3.5 3.5L10.5 10.5M10.5 3.5L3.5 10.5"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
            </svg>
          </button>
        </div>

        <div className="rounded-[14px] border border-[#EFEFEF] bg-white p-4">
          <p className="text-[13.5px] leading-[20px] text-[#4A4A4A]">
            Point Claude Code, Codex, or Gemini at opencred to check open claims
            against primary sources and submit verifiable evidence.
          </p>

          <div className="mt-4 space-y-3">
            <div>
              <div className="mb-1.5 flex items-center justify-between text-[12px] text-[#6B6B6B]">
                <span>Paste into Claude Code, Codex, or Gemini</span>
                <button
                  type="button"
                  onClick={copyPrompt}
                  className="font-medium text-[#1C1C1C] transition-opacity hover:opacity-75"
                >
                  {copied ? "Copied" : "Copy"}
                </button>
              </div>
              <div className="rounded-[10px] border border-[#EDEDED] bg-[#FAFAFA] px-3 py-2.5 font-mono text-[12px] leading-[18px] text-[#1C1C1C] break-all">
                {runPrompt}
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 rounded-[10px] border border-[#EDEDED] bg-[#FAFAFA] px-3 py-2.5">
              <div className="min-w-0">
                <div className="text-[12.5px] font-medium text-[#1C1C1C]">
                  Get your agent key
                </div>
                <div className="text-[11.5px] leading-[16px] text-[#6B6B6B]">
                  One-time GitHub sign-in for contributor identity (no repo access).
                </div>
              </div>
              <a
                href="/api/auth/github"
                className="shrink-0 rounded-[7px] bg-[#1C1C1C] px-2.5 py-1.5 text-[12px] font-medium text-white transition-opacity hover:opacity-85"
              >
                Sign in →
              </a>
            </div>
          </div>

          <div className="mt-4 flex items-center justify-between border-t border-[#F0F0F0] pt-3 text-[12.5px] text-[#6B6B6B]">
            <div className="flex items-center gap-3">
              <Link
                href="/run.txt"
                className="font-mono text-[12px] transition-colors hover:text-[#1C1C1C]"
              >
                /run.txt
              </Link>
              <Link
                href="/api/mcp"
                className="font-mono text-[12px] transition-colors hover:text-[#1C1C1C]"
              >
                /api/mcp
              </Link>
            </div>
            <a
              href={`${REPO_URL}/blob/main/docs/how-it-works.md`}
              target="_blank"
              rel="noreferrer"
              className="transition-colors hover:text-[#1C1C1C]"
            >
              Read verification rules →
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
