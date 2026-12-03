import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto max-w-[960px] px-5 py-24 sm:px-8">
      <h1 className="text-[28px] font-medium tracking-[-0.025em] text-[#F4F4F6]">
        Record not found
      </h1>
      <p className="mt-2 text-[14px] text-[#A1A1AF]">
        No public track record exists for this path yet.
      </p>
      <div className="mt-6">
        <Link
          href="/"
          className="inline-flex h-8 items-center rounded-[7px] border border-white/[0.1] bg-[#101014] px-3 text-[13px] font-medium text-[#F4F4F6] transition-colors hover:bg-[#16161D]"
        >
          Back to index
        </Link>
      </div>
    </main>
  );
}
