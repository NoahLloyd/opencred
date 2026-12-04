"use client";

import { useState } from "react";

export function handleInitials(handle: string): string {
  const clean = handle.replace(/^@/, "").trim();
  if (!clean) return "?";
  const parts = clean.split(/[-_.\s]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase();
  }
  const caps = clean.match(/[A-Z]/g);
  if (caps && caps.length >= 2) {
    return `${caps[0]}${caps[1]}`;
  }
  return clean.slice(0, 2).toUpperCase();
}

export function githubAvatarUrl(handle: string, size: number): string {
  const clean = handle.replace(/^@/, "").trim();
  const px = Math.max(64, Math.min(256, size * 2));
  return `https://github.com/${encodeURIComponent(clean)}.png?size=${px}`;
}

export function ContributorAvatar({
  handle,
  size = 26,
  tone = "light",
}: {
  handle: string;
  size?: number;
  tone?: "dark" | "light";
}) {
  const [failed, setFailed] = useState(false);
  const clean = handle.replace(/^@/, "").trim();
  const fontSize = Math.max(9, Math.round(size * 0.37));

  if (failed || !clean) {
    return (
      <span
        aria-hidden="true"
        style={{ width: size, height: size, fontSize }}
        className={`inline-flex shrink-0 select-none items-center justify-center rounded-full font-semibold tracking-[-0.01em] ${
          tone === "dark" ? "bg-[#1C1C1C] text-white" : "bg-[#F3F3F3] text-[#6B6B6B]"
        }`}
      >
        {handleInitials(clean)}
      </span>
    );
  }

  return (
    // GitHub public avatar endpoint (falls back to initials on error).
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={githubAvatarUrl(clean, size)}
      alt=""
      width={size}
      height={size}
      loading="lazy"
      onError={() => setFailed(true)}
      style={{ width: size, height: size }}
      className="shrink-0 rounded-full border border-black/[0.08] bg-[#F3F3F3] object-cover"
    />
  );
}
