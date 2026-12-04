import Link from "next/link";
import { SITE_PAGES } from "@/lib/links";
import { PROTOCOL_DOC_URL, REPO_URL } from "@/lib/site";
import { StageMark } from "@/components/stage-mark";

export function SiteFooter() {
  return (
    <footer className="mt-28 border-t border-white/[0.07]">
      <div className="mx-auto flex max-w-[1120px] flex-col gap-4 px-6 py-8 text-[12.5px] sm:flex-row sm:items-center sm:justify-between sm:px-8">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[#7C828D]">
          <span className="inline-flex items-center gap-1.5 font-medium text-[#D4D6DC]">
            <StageMark variant="brand" size={13} />
            <span>opencred</span>
          </span>
          <span>MIT code</span>
          <span>CC BY 4.0 data</span>
        </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[#8F95A0]">
          {SITE_PAGES.map((page) => (
            <Link
              key={page.href}
              href={page.href}
              className="transition-colors hover:text-[#F7F8F8]"
            >
              {page.label}
            </Link>
          ))}
          <a
            href={PROTOCOL_DOC_URL}
            target="_blank"
            rel="noreferrer"
            className="transition-colors hover:text-[#F7F8F8]"
          >
            Protocol
          </a>
          <a
            href={REPO_URL}
            target="_blank"
            rel="noreferrer"
            className="transition-colors hover:text-[#F7F8F8]"
          >
            GitHub
          </a>
          {/* These serve text and data, not pages, so nothing is fetched before the click. */}
          <a
            href="/run.txt"
            className="font-mono text-[12px] transition-colors hover:text-[#F7F8F8]"
          >
            /run.txt
          </a>
          <Link
            href="/api/subjects"
            prefetch={false}
            className="font-mono text-[12px] transition-colors hover:text-[#F7F8F8]"
          >
            /api/subjects
          </Link>
          <a
            href="/llms.txt"
            className="font-mono text-[12px] transition-colors hover:text-[#F7F8F8]"
          >
            /llms.txt
          </a>
        </div>
      </div>
    </footer>
  );
}
