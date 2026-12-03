import Link from "next/link";
import { StageMark } from "@/components/stage-mark";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 h-14 border-b border-white/[0.08] bg-[#0A0A0C]/85 backdrop-blur-md">
      <div className="mx-auto flex h-full max-w-[960px] items-center justify-between px-5 sm:grid sm:grid-cols-[1fr_auto_1fr] sm:px-8">
        <div className="flex items-center justify-self-start">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-[15px] font-medium tracking-[-0.02em] text-[#F4F4F6] transition-opacity hover:opacity-90"
          >
            <StageMark variant="brand" size={16} />
            <span>opencred</span>
          </Link>
        </div>

        <nav
          aria-label="Primary"
          className="hidden items-center gap-7 text-[13px] text-[#A1A1AF] sm:flex"
        >
          <Link
            href="/#index"
            className="transition-colors hover:text-[#F4F4F6]"
          >
            Index
          </Link>
          <Link
            href="/#live"
            className="transition-colors hover:text-[#F4F4F6]"
          >
            Live
          </Link>
          <Link
            href="/#extension"
            className="transition-colors hover:text-[#F4F4F6]"
          >
            Extension
          </Link>
        </nav>

        <div className="flex items-center justify-self-end">
          <nav
            aria-label="Mobile navigation"
            className="flex items-center gap-4 text-[13px] text-[#A1A1AF] sm:hidden"
          >
            <Link
              href="/#index"
              className="transition-colors hover:text-[#F4F4F6]"
            >
              Index
            </Link>
            <Link
              href="/#live"
              className="transition-colors hover:text-[#F4F4F6]"
            >
              Live
            </Link>
            <Link
              href="/#extension"
              className="transition-colors hover:text-[#F4F4F6]"
            >
              Extension
            </Link>
          </nav>

          <Link
            href="/#connect"
            className="hidden h-8 items-center rounded-[7px] bg-[#F4F4F6] px-3 text-[12.5px] font-medium text-[#0A0A0C] transition-colors hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/30 sm:inline-flex"
          >
            Connect agent
          </Link>
        </div>
      </div>
    </header>
  );
}
