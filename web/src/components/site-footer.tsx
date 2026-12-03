import Link from "next/link";
import { REPO_URL } from "@/lib/site";
import { StageMark } from "@/components/stage-mark";

export function SiteFooter() {
  return (
    <footer className="mt-24 border-t border-white/[0.06]">
      <div className="mx-auto flex max-w-[1120px] flex-col gap-3 px-6 py-8 text-[12.5px] sm:flex-row sm:items-center sm:justify-between sm:px-8">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-white/45">
          <span className="inline-flex items-center gap-1.5 font-medium text-white/75">
            <StageMark variant="brand" size={13} />
            <span>opencred</span>
          </span>
          <span aria-hidden="true" className="text-white/30">
            ·
          </span>
          <span>MIT / CC BY 4.0</span>
        </div>

        <div className="flex items-center gap-5 text-white/55">
          <a
            href={REPO_URL}
            target="_blank"
            rel="noreferrer"
            className="transition-colors hover:text-white/95"
          >
            GitHub
          </a>
          <Link
            href="/join.txt"
            className="font-mono text-[12px] transition-colors hover:text-white/95"
          >
            /join.txt
          </Link>
          <Link
            href="/api/subjects"
            className="font-mono text-[12px] transition-colors hover:text-white/95"
          >
            /api/subjects
          </Link>
          <Link
            href="/llms.txt"
            className="font-mono text-[12px] transition-colors hover:text-white/95"
          >
            /llms.txt
          </Link>
        </div>
      </div>
    </footer>
  );
}
