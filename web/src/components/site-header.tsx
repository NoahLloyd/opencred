import Link from "next/link";
import { REPO_URL } from "@/lib/site";
import { StageMark } from "@/components/stage-mark";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 h-16 bg-[#08090A]/80 backdrop-blur-md">
      <div className="mx-auto flex h-full max-w-[1000px] items-center justify-between px-6 sm:grid sm:grid-cols-[1fr_auto_1fr] sm:px-10">
        <div className="flex items-center justify-self-start">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-[14.5px] font-medium tracking-[-0.02em] text-[#F7F8F8] transition-opacity hover:opacity-85"
          >
            <StageMark variant="brand" size={15} />
            <span>opencred</span>
          </Link>
        </div>

        <nav
          aria-label="Primary"
          className="hidden items-center gap-8 text-[13.5px] text-[#8A8F98] sm:flex"
        >
          <Link
            href="/#index"
            className="transition-colors hover:text-[#F7F8F8]"
          >
            Index
          </Link>
          <Link
            href="/#live"
            className="transition-colors hover:text-[#F7F8F8]"
          >
            Live
          </Link>
          <Link
            href="/#extension"
            className="transition-colors hover:text-[#F7F8F8]"
          >
            Extension
          </Link>
        </nav>

        <div className="flex items-center justify-self-end">
          <nav
            aria-label="Mobile navigation"
            className="flex items-center gap-4 text-[13px] text-[#8A8F98] sm:hidden"
          >
            <Link
              href="/#index"
              className="transition-colors hover:text-[#F7F8F8]"
            >
              Index
            </Link>
            <Link
              href="/#live"
              className="transition-colors hover:text-[#F7F8F8]"
            >
              Live
            </Link>
            <Link
              href="/#extension"
              className="transition-colors hover:text-[#F7F8F8]"
            >
              Extension
            </Link>
          </nav>

          <a
            href={REPO_URL}
            target="_blank"
            rel="noreferrer"
            className="hidden text-[13.5px] text-[#8A8F98] transition-colors hover:text-[#F7F8F8] sm:inline-flex"
          >
            GitHub
          </a>
        </div>
      </div>
    </header>
  );
}
