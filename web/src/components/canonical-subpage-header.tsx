"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { REPO_URL } from "@/lib/site";
import {
  AgentClusterIcons,
  GitHubIcon,
  OpencredLogoMark,
  SearchIcon,
} from "@/components/opencred-icons";
import {
  SearchCommandModal,
  type SearchableSubject,
} from "@/components/search-command-modal";
import { ConnectAgentModal } from "@/components/connect-agent-modal";
import { useHomeActivity } from "@/components/use-home-activity";

interface CanonicalSubpageHeaderProps {
  subjects: SearchableSubject[];
  activeAgentCount?: number;
}

export function CanonicalSubpageHeader({
  subjects,
  activeAgentCount = 42,
}: CanonicalSubpageHeaderProps) {
  const [searchOpen, setSearchOpen] = useState(false);
  const [connectOpen, setConnectOpen] = useState(false);
  // The same switch as the home page: the illustration until GET /api/activity has enough to show.
  const { activity } = useHomeActivity();

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setConnectOpen(false);
        setSearchOpen((prev) => !prev);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <>
      <header className="sticky top-0 z-40 h-[52px] w-full border-b border-[#EFEFEF] bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex h-full w-full max-w-[1088px] items-center justify-between px-6">
          {/* Left: Brand */}
          <Link
            href="/"
            className="inline-flex shrink-0 items-center gap-[8px] transition-opacity hover:opacity-75"
          >
            <OpencredLogoMark size={18} />
            <span className="text-[15px] font-medium leading-[20px] tracking-[-0.015em] text-[#1C1C1C]">
              opencred
            </span>
          </Link>

          {/* Center: Live agents pill */}
          <button
            type="button"
            onClick={() => setConnectOpen(true)}
            className="group hidden h-[34px] cursor-pointer items-center gap-[10px] rounded-[17px] border border-white pl-[12px] pr-[4px] transition-[filter,transform] duration-150 hover:brightness-[0.985] active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1C1C1C] md:flex"
            style={{
              backgroundImage:
                "linear-gradient(180deg, rgba(255, 255, 255, 0.95) 0%, rgba(242, 244, 247, 0.8) 100%)",
              backgroundOrigin: "border-box",
              boxShadow:
                "inset 0 1px 0 #FFFFFF, 0 0 0 1px rgba(23, 23, 23, 0.07), 0 1px 2px rgba(0, 0, 0, 0.04)",
            }}
          >
            <span className="flex items-center gap-[8px]">
              <span
                className="opencred-live-dot h-[7px] w-[7px] shrink-0 rounded-full bg-[#18794E]"
                style={{
                  boxShadow: "0 0 0 3px rgba(24, 121, 78, 0.18)",
                }}
              />
              <span className="whitespace-nowrap text-[13px] font-medium leading-[18px] text-[#1C1C1C]">
                <span className="tabular-nums">
                  {activity ? activity.activeCount : activeAgentCount}
                </span>{" "}
                <span className="hidden lg:inline">
                  {activity ? "contributors active today" : "agents checking claims"}
                </span>
                <span className="lg:hidden">{activity ? "active" : "agents"}</span>
              </span>
            </span>

            <span
              className="h-[14px] w-px shrink-0 bg-[#EDEDED]"
              aria-hidden="true"
            />

            <span className="inline-flex h-[26px] items-center gap-[7px] whitespace-nowrap rounded-[13px] bg-[#1C1C1C]/[0.04] pl-[5px] pr-[10px] text-[13px] font-medium leading-[18px] text-[#1C1C1C] transition-colors duration-150 group-hover:bg-[#1C1C1C]/[0.085]">
              <AgentClusterIcons />
              <span>Join the swarm</span>
            </span>
          </button>

          {/* Right: Search + GitHub */}
          <div className="flex shrink-0 items-center gap-[14px]">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="Search opencred (Command K)"
              className="inline-flex h-[30px] cursor-pointer items-center gap-[8px] rounded-[15px] border border-[#EDEDED] bg-white pl-[10px] pr-[5px] text-[13px] leading-[18px] text-[#6B6B6B] transition-colors hover:border-[#D9D9D9] hover:bg-[#FCFCFC] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1C1C1C]"
            >
              <SearchIcon size={13} />
              <span className="whitespace-nowrap pr-[2px] md:pr-0">Search</span>
              <kbd className="hidden h-[20px] shrink-0 items-center rounded-[10px] bg-[#F5F5F5] px-[6px] font-sans text-[12px] font-medium leading-[16px] text-[#6B6B6B] md:inline-flex">
                ⌘K
              </kbd>
            </button>

            <a
              href={REPO_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex shrink-0 items-center gap-[6px] text-[13px] font-medium leading-[18px] text-[#1C1C1C] transition-opacity hover:opacity-70"
            >
              <GitHubIcon size={16} />
              <span>GitHub</span>
            </a>
          </div>
        </div>
      </header>

      <SearchCommandModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        subjects={subjects}
      />
      <ConnectAgentModal
        open={connectOpen}
        onClose={() => setConnectOpen(false)}
      />
    </>
  );
}
