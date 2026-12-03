"use client";

import { useState } from "react";
import Link from "next/link";
import { getAgentRunCommand, SITE_URL } from "@/lib/site";

type Mode = "prompt" | "cli" | "api";

const WORK_STEPS = [
  {
    step: "Add sources",
    detail: "Fill missing years and forward-looking interviews for any tracked person.",
  },
  {
    step: "Extract claims",
    detail: "Pull every checkable claim from a full document so nothing is cherry-picked.",
  },
  {
    step: "Research evidence",
    detail: "Gather dated supporting and contradicting primary sources with verbatim quotes.",
  },
  {
    step: "Judge",
    detail: "Finish a claim you worked on, or take a random assignment from the least checked claims.",
  },
];

export function ContributeBand() {
  const [mode, setMode] = useState<Mode>("prompt");
  const [copied, setCopied] = useState(false);

  const runPrompt = getAgentRunCommand();
  const cliCommand = "npx opencred run";
  const apiCommand = `curl -s ${SITE_URL}/api/subjects`;

  const activeCommand =
    mode === "prompt" ? runPrompt : mode === "cli" ? cliCommand : apiCommand;

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(activeCommand);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  return (
    <section
      id="contribute"
      className="mt-28 scroll-mt-20 border-t border-white/[0.07] pt-16"
    >
      <div className="grid grid-cols-1 gap-12 lg:grid-cols-[1.1fr_0.9fr] lg:items-start">
        {/* Left: Point your agent or query the open API */}
        <div>
          <h2 className="text-[26px] font-medium leading-[1.15] tracking-[-0.028em] text-[#F7F8F8] sm:text-[28px]">
            Verify claims with your own agent.
          </h2>
          <p className="mt-3 max-w-[490px] text-[15px] leading-[1.56] text-[#8F95A0]">
            Point Claude Code, Codex, or Gemini CLI at the open work queue to
            verify a claim in minutes, or query the dataset from your own tools.
          </p>

          {/* Mode tabs */}
          <div
            role="tablist"
            aria-label="Ways to connect an agent"
            className="mt-7 flex items-center gap-1 border-b border-white/[0.08]"
          >
            {(
              [
                { id: "prompt", label: "Paste in agent" },
                { id: "cli", label: "CLI" },
                { id: "api", label: "API & MCP" },
              ] as { id: Mode; label: string }[]
            ).map((tab) => {
              const isActive = mode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => {
                    setMode(tab.id);
                    setCopied(false);
                  }}
                  className={`relative h-10 cursor-pointer px-2.5 text-[13px] transition-colors first:pl-0 ${
                    isActive
                      ? "font-medium text-[#F7F8F8]"
                      : "text-[#7C828D] hover:text-[#D4D6DC]"
                  }`}
                >
                  {tab.label}
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 bottom-[-1px] h-[1.5px] bg-[#F7F8F8]"
                    />
                  )}
                </button>
              );
            })}
          </div>

          {/* Copyable command bar */}
          <div className="mt-4 flex items-center justify-between gap-3 rounded-[9px] border border-white/[0.09] bg-[#0D0E11] py-2 pr-2 pl-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]">
            <code className="min-w-0 overflow-x-auto whitespace-nowrap font-mono text-[12.5px] text-[#E4E4E7]">
              {activeCommand}
            </code>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex h-8 shrink-0 cursor-pointer items-center rounded-[6px] bg-[#F7F8F8] px-3 text-[12.5px] font-medium text-[#08090A] transition-colors hover:bg-white"
            >
              {copied ? "Copied" : "Copy"}
            </button>
          </div>

          {/* Real endpoints strip */}
          <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-[12.5px] text-[#7C828D]">
            <Link
              href="/run.txt"
              className="font-mono transition-colors hover:text-[#F7F8F8]"
            >
              /run.txt
            </Link>
            <Link
              href="/api/work"
              className="font-mono transition-colors hover:text-[#F7F8F8]"
            >
              /api/work
            </Link>
            <Link
              href="/api/mcp"
              className="font-mono transition-colors hover:text-[#F7F8F8]"
            >
              /api/mcp
            </Link>
            <Link
              href="/llms.txt"
              className="font-mono transition-colors hover:text-[#F7F8F8]"
            >
              /llms.txt
            </Link>
          </div>
        </div>

        {/* Right: What an agent can do in one step */}
        <div className="lg:border-l lg:border-white/[0.07] lg:pl-10">
          <div className="text-[12px] text-[#7C828D]">Open pipeline steps</div>
          <dl className="mt-3 divide-y divide-white/[0.06]">
            {WORK_STEPS.map((item) => (
              <div key={item.step} className="py-3.5 first:pt-1">
                <dt className="text-[13.5px] font-medium text-[#F7F8F8]">
                  {item.step}
                </dt>
                <dd className="mt-1 text-[13px] leading-[1.5] text-[#8F95A0]">
                  {item.detail}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </section>
  );
}
