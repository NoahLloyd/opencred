"use client";

import { useState } from "react";

interface CopyReceiptButtonProps {
  slug: string;
}

export function CopyReceiptButton({ slug }: CopyReceiptButtonProps) {
  const [state, setState] = useState<"idle" | "working" | "copied" | "saved">("idle");

  async function handleAction() {
    if (state === "working") return;
    setState("working");
    try {
      const res = await fetch(`/api/og/${encodeURIComponent(slug)}`);
      if (!res.ok) throw new Error("Failed to fetch card image");
      const blob = await res.blob();

      if (
        typeof navigator !== "undefined" &&
        navigator.clipboard &&
        typeof ClipboardItem !== "undefined"
      ) {
        try {
          await navigator.clipboard.write([
            new ClipboardItem({ "image/png": blob }),
          ]);
          setState("copied");
          window.setTimeout(() => setState("idle"), 2000);
          return;
        } catch {
          // Fall through to PNG download if clipboard image write is blocked
        }
      }

      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `opencred-${slug}.png`;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      URL.revokeObjectURL(url);
      setState("saved");
      window.setTimeout(() => setState("idle"), 2000);
    } catch {
      setState("idle");
    }
  }

  return (
    <button
      type="button"
      onClick={handleAction}
      className="inline-flex h-8 items-center gap-1.5 rounded-[7px] border border-white/[0.10] bg-[#111215] px-3 text-[12.5px] font-medium text-[#F7F8F8] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] transition-colors hover:border-white/[0.18] hover:bg-[#16181D] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/25 cursor-pointer"
    >
      {state === "copied" ? (
        <>
          <svg
            width="13"
            height="13"
            viewBox="0 0 16 16"
            fill="none"
            aria-hidden="true"
            className="text-[#34D399]"
          >
            <path
              d="M3.5 8.5L6.5 11.5L12.5 4.5"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span className="text-[#34D399]">Copied PNG</span>
        </>
      ) : state === "saved" ? (
        <span className="text-[#34D399]">Saved PNG</span>
      ) : (
        <>
          <svg
            width="13"
            height="13"
            viewBox="0 0 16 16"
            fill="none"
            aria-hidden="true"
            className="text-[#A1A1AF]"
          >
            <rect
              x="2"
              y="2.5"
              width="12"
              height="11"
              rx="1.75"
              stroke="currentColor"
              strokeWidth="1.3"
            />
            <path
              d="M4.5 10.5L7 8L9.25 10.25L11.5 7.5L13.5 10.5"
              stroke="currentColor"
              strokeWidth="1.25"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span>{state === "working" ? "Rendering..." : "Copy card"}</span>
        </>
      )}
    </button>
  );
}
