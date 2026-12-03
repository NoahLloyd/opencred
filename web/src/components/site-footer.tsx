import Link from "next/link";

export function SiteFooter() {
  return (
    <footer className="mt-auto border-t border-white/[0.08]">
      <div className="mx-auto flex max-w-[960px] flex-col gap-3 px-5 py-8 text-[12.5px] text-[#858594] sm:flex-row sm:items-center sm:justify-between sm:px-8">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <span className="font-medium text-[#A1A1AF]">opencred</span>
          <span>MIT code, CC BY 4.0 data</span>
          <span>Seeded from Etak Labs v1.1.2</span>
        </div>

        <div className="flex items-center gap-5 text-[#A1A1AF]">
          <a
            href="https://github.com/NoahLloyd/opencred"
            target="_blank"
            rel="noreferrer"
            className="transition-colors hover:text-[#F4F4F6]"
          >
            GitHub
          </a>
          <Link
            href="/join.txt"
            className="font-mono text-[12px] transition-colors hover:text-[#F4F4F6]"
          >
            /join.txt
          </Link>
          <Link
            href="/api/subjects"
            className="font-mono text-[12px] transition-colors hover:text-[#F4F4F6]"
          >
            /api/subjects
          </Link>
          <Link
            href="/llms.txt"
            className="font-mono text-[12px] transition-colors hover:text-[#F4F4F6]"
          >
            /llms.txt
          </Link>
        </div>
      </div>
    </footer>
  );
}
