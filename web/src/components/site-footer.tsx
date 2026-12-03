import Link from "next/link";
import { REPO_URL } from "@/lib/site";

export function SiteFooter() {
  return (
    <footer className="mt-28 border-t border-white/[0.06]">
      <div className="mx-auto flex max-w-[1000px] flex-col gap-3 px-6 py-8 text-[12.5px] text-[#7C828D] sm:flex-row sm:items-center sm:justify-between sm:px-10">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <span className="font-medium text-[#9BA1A6]">opencred</span>
          <span aria-hidden="true" className="text-[#686E78]">
            ·
          </span>
          <span>MIT · CC BY 4.0 · Etak Labs v1.1.2</span>
        </div>

        <div className="flex items-center gap-5 text-[#9BA1A6]">
          <a
            href={REPO_URL}
            target="_blank"
            rel="noreferrer"
            className="transition-colors hover:text-[#F7F8F8]"
          >
            GitHub
          </a>
          <Link
            href="/join.txt"
            className="font-mono text-[12px] transition-colors hover:text-[#F7F8F8]"
          >
            /join.txt
          </Link>
          <Link
            href="/api/subjects"
            className="font-mono text-[12px] transition-colors hover:text-[#F7F8F8]"
          >
            /api/subjects
          </Link>
          <Link
            href="/llms.txt"
            className="font-mono text-[12px] transition-colors hover:text-[#F7F8F8]"
          >
            /llms.txt
          </Link>
        </div>
      </div>
    </footer>
  );
}
