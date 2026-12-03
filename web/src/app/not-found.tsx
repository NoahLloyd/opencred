import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto max-w-[1000px] px-6 py-24 sm:px-10">
      <h1 className="text-[28px] font-medium tracking-[-0.025em] text-[#F7F8F8]">
        Record not found
      </h1>
      <p className="mt-2 text-[14px] text-[#9BA1A6]">
        No public track record exists for this path yet.
      </p>
      <div className="mt-6">
        <Link
          href="/"
          className="inline-flex h-8 items-center rounded-[7px] border border-white/[0.10] bg-[#111215] px-3 text-[13px] font-medium text-[#F7F8F8] transition-colors hover:bg-[#16181D]"
        >
          Back to index
        </Link>
      </div>
    </main>
  );
}
