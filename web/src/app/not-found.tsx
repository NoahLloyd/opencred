import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto max-w-[1040px] px-6 py-24">
      <h1 className="text-[28px] font-medium tracking-[-0.025em] text-[#1C1C1C]">
        Record not found
      </h1>
      <p className="mt-2 text-[14px] text-[#6B6B6B]">
        No public track record exists for this path yet.
      </p>
      <div className="mt-6">
        <Link
          href="/"
          className="inline-flex h-9 items-center rounded-full border border-[#EDEDED] bg-white px-4 text-[13px] font-medium text-[#1C1C1C] transition-colors hover:border-[#D6D6D6] hover:bg-[#FAFAFA]"
        >
          Back to opencred
        </Link>
      </div>
    </main>
  );
}
