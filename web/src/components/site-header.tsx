import Link from "next/link";
import { REPO_URL } from "@/lib/site";
import { StageMark } from "@/components/stage-mark";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 h-14 border-b border-white/[0.06] bg-[#08090A]/80 backdrop-blur-xl">
      <div className="mx-auto flex h-full max-w-[1120px] items-center justify-between px-6 sm:px-8">
        {/* Left: Brand mark + lowercase wordmark locked strictly to page column */}
        <Link
          href="/"
          className="inline-flex h-8 items-center gap-2 text-[14.5px] font-medium tracking-[-0.02em] text-[#F7F8F8] transition-opacity hover:opacity-85"
        >
          <StageMark variant="brand" size={16} />
          <span>opencred</span>
        </Link>

        {/* Right: Linear-exact unified navigation + divider + dark-elevated secondary CTA */}
        <div className="flex items-center gap-1 sm:gap-1.5">
          <nav
            aria-label="Primary"
            className="hidden items-center gap-0.5 text-[13px] text-[#8F95A0] md:flex"
          >
            <Link
              href="/#index"
              className="inline-flex h-8 items-center rounded-[6px] px-3 transition-colors hover:bg-white/[0.05] hover:text-[#F7F8F8]"
            >
              Index
            </Link>
            <Link
              href="/#live"
              className="inline-flex h-8 items-center rounded-[6px] px-3 transition-colors hover:bg-white/[0.05] hover:text-[#F7F8F8]"
            >
              Live
            </Link>
            <Link
              href="/#extension"
              className="inline-flex h-8 items-center rounded-[6px] px-3 transition-colors hover:bg-white/[0.05] hover:text-[#F7F8F8]"
            >
              Extension
            </Link>
            <Link
              href="/api/subjects"
              className="inline-flex h-8 items-center rounded-[6px] px-3 transition-colors hover:bg-white/[0.05] hover:text-[#F7F8F8]"
            >
              API
            </Link>
          </nav>

          <span
            aria-hidden="true"
            className="mx-2 hidden h-3.5 w-px bg-white/[0.14] md:block"
          />

          <a
            href={REPO_URL}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-8 items-center rounded-[6px] px-2.5 text-[13px] text-[#8F95A0] transition-colors hover:bg-white/[0.05] hover:text-[#F7F8F8]"
          >
            GitHub
          </a>

          <Link
            href="/#connect"
            className="ml-1 inline-flex h-8 items-center rounded-[7px] border border-white/[0.12] bg-white/[0.08] px-3 text-[13px] font-medium leading-none text-[#F7F8F8] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] transition-colors hover:border-white/[0.18] hover:bg-white/[0.13]"
          >
            Connect agent
          </Link>
        </div>
      </div>
    </header>
  );
}
