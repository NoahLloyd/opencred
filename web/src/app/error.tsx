"use client"; // Error boundaries must be Client Components.

import { useEffect } from "react";
import Link from "next/link";

const BUTTON_CLASS =
  "inline-flex h-9 cursor-pointer items-center rounded-full border border-[#EDEDED] bg-white px-4 text-[13px] font-medium text-[#1C1C1C] transition-colors hover:border-[#D6D6D6] hover:bg-[#FAFAFA]";

/** Shown in place of a page that failed to render, for example when the record store cannot be read. */
export default function PageError({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="mx-auto max-w-[1040px] px-6 py-24">
      <h1 className="text-[28px] font-medium tracking-[-0.025em] text-[#1C1C1C]">
        This page could not be loaded
      </h1>
      <p className="mt-2 text-[14px] text-[#6B6B6B]">
        Something went wrong while loading it. Try again in a moment.
      </p>
      <div className="mt-6 flex flex-wrap items-center gap-2.5">
        <button type="button" onClick={() => retry()} className={BUTTON_CLASS}>
          Try again
        </button>
        <Link href="/" className={BUTTON_CLASS}>
          Back to opencred
        </Link>
      </div>
    </main>
  );
}
