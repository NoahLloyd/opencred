import Link from "next/link";
import { EXTENSION_INSTALL_URL } from "@/lib/links";
import { REPO_URL } from "@/lib/site";
import { StageMark } from "@/components/stage-mark";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 h-14 border-b border-white/[0.06] bg-[#08090A]/85 backdrop-blur-xl">
      <div className="mx-auto grid h-full max-w-[1120px] grid-cols-[auto_1fr_auto] items-center gap-4 px-6 sm:px-8">
        {/* Left: Brand mark + lowercase wordmark */}
        <Link
          href="/"
          className="inline-flex h-8 items-center gap-2 text-[14.5px] font-medium tracking-[-0.02em] text-[#F7F8F8] transition-opacity hover:opacity-85"
        >
          <StageMark variant="brand" size={16} />
          <span>opencred</span>
        </Link>

        {/* Center: Primary navigation */}
        <nav
          aria-label="Primary"
          className="hidden items-center justify-center gap-1 text-[13px] text-[#8F95A0] md:flex"
        >
          <Link
            href="/#index"
            className="inline-flex h-8 items-center rounded-[6px] px-3 transition-colors hover:text-[#F7F8F8]"
          >
            Index
          </Link>
          <a
            href={EXTENSION_INSTALL_URL}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-8 items-center rounded-[6px] px-3 transition-colors hover:text-[#F7F8F8]"
          >
            Extension
          </a>
          <Link
            href="/about#method"
            className="inline-flex h-8 items-center rounded-[6px] px-3 transition-colors hover:text-[#F7F8F8]"
          >
            How it works
          </Link>
          <Link
            href="/measurement"
            className="inline-flex h-8 items-center rounded-[6px] px-3 transition-colors hover:text-[#F7F8F8]"
          >
            Measurement
          </Link>
          <Link
            href="/about#contribute"
            className="inline-flex h-8 items-center rounded-[6px] px-3 transition-colors hover:text-[#F7F8F8]"
          >
            Contribute
          </Link>
        </nav>

        {/* Right: Repo & agent entry */}
        <div className="flex items-center justify-end gap-2">
          <a
            href={REPO_URL}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-8 items-center rounded-[6px] px-2.5 text-[13px] text-[#8F95A0] transition-colors hover:text-[#F7F8F8]"
          >
            GitHub
          </a>
          <Link
            href="/about#contribute"
            className="inline-flex h-8 items-center rounded-[7px] border border-white/[0.11] bg-white/[0.06] px-3 text-[13px] font-medium leading-none text-[#F7F8F8] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] transition-colors hover:border-white/[0.18] hover:bg-white/[0.10]"
          >
            Run agent
          </Link>
        </div>
      </div>
    </header>
  );
}
