import Link from "next/link";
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
          <Link
            href="/measurement"
            className="transition-colors hover:text-[#F7F8F8]"
          >
            Measurement
          </Link>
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
          <Link
            href="/privacy"
            className="transition-colors hover:text-[#F7F8F8]"
          >
            Privacy
          </Link>
          <Link
            href="/run.txt"
            className="font-mono text-[12px] transition-colors hover:text-[#F7F8F8]"
          >
            /run.txt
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
