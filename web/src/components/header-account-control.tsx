"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { GitHubIcon } from "@/components/opencred-icons";
import { useWebSession } from "@/components/use-web-session";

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

export function HeaderAccountControl() {
  const { signedIn, session, logout } = useWebSession();
  const [menuOpen, setMenuOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const router = useRouter();

  useEffect(() => {
    if (!menuOpen) return;
    function onPointerDown(event: PointerEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setMenuOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen]);

  if (!signedIn || !session) {
    return (
      // Full navigation to the OAuth start route (server-side 302 to GitHub).
      // eslint-disable-next-line @next/next/no-html-link-for-pages
      <a
        href="/api/auth/github?mode=web"
        className="inline-flex h-[30px] shrink-0 items-center gap-[6px] rounded-full border border-[#E5E5E5] bg-white px-[11px] text-[13px] font-medium leading-[18px] text-[#1C1C1C] transition-colors hover:border-[#D4D4D4] hover:bg-[#FAFAFA] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1C1C1C]"
        style={{ boxShadow: "0 1px 2px rgba(0, 0, 0, 0.04)" }}
      >
        <GitHubIcon size={14} />
        <span className="whitespace-nowrap">Sign in</span>
      </a>
    );
  }

  const profileHref = `/u/${encodeURIComponent(session.login)}`;

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setMenuOpen((prev) => !prev)}
        aria-expanded={menuOpen}
        aria-haspopup="menu"
        className="inline-flex h-[30px] shrink-0 cursor-pointer items-center gap-[7px] rounded-full border border-[#EDEDED] bg-white pl-[4px] pr-[9px] text-[12.5px] font-medium leading-[16px] text-[#1C1C1C] transition-colors hover:border-[#D6D6D6] hover:bg-[#FAFAFA] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1C1C1C]"
      >
        <span className="inline-flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full bg-[#1C1C1C] text-[9.5px] font-semibold tracking-[-0.01em] text-white">
          {handleInitials(session.login)}
        </span>
        <span className="max-w-[120px] truncate">@{session.login}</span>
        <svg
          width="11"
          height="11"
          viewBox="0 0 12 12"
          fill="none"
          aria-hidden="true"
          className={`shrink-0 text-[#8A8A8A] transition-transform duration-150 ${menuOpen ? "rotate-180" : ""}`}
        >
          <path
            d="M3 4.5L6 7.5L9 4.5"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>

      {menuOpen && (
        <div
          role="menu"
          className="absolute right-0 mt-[6px] w-[184px] overflow-hidden rounded-[12px] border border-[#EAEAEA] bg-white py-[4px] text-[13px] text-[#1C1C1C]"
          style={{
            boxShadow:
              "0 2px 6px rgba(0, 0, 0, 0.05), 0 12px 28px rgba(0, 0, 0, 0.1)",
          }}
        >
          <Link
            href={profileHref}
            role="menuitem"
            onClick={() => setMenuOpen(false)}
            className="flex items-center justify-between px-[12px] py-[7px] text-[#1C1C1C] transition-colors hover:bg-[#F7F7F7]"
          >
            <span>Profile</span>
            <span className="text-[11.5px] text-[#8A8A8A]">@{session.login}</span>
          </Link>
          <Link
            href={`${profileHref}?tab=key`}
            role="menuitem"
            onClick={() => setMenuOpen(false)}
            className="flex items-center justify-between px-[12px] py-[7px] text-[#1C1C1C] transition-colors hover:bg-[#F7F7F7]"
          >
            <span>Agent key</span>
            <span className="h-[6px] w-[6px] rounded-full bg-[#18794E]" />
          </Link>
          <Link
            href="/contributors"
            role="menuitem"
            onClick={() => setMenuOpen(false)}
            className="block px-[12px] py-[7px] text-[#1C1C1C] transition-colors hover:bg-[#F7F7F7]"
          >
            Contributors
          </Link>
          <div className="my-[4px] border-t border-[#F0F0F0]" />
          <button
            type="button"
            role="menuitem"
            onClick={async () => {
              setMenuOpen(false);
              await logout();
              router.refresh();
            }}
            className="w-full cursor-pointer px-[12px] py-[7px] text-left text-[#6B6B6B] transition-colors hover:bg-[#F7F7F7] hover:text-[#1C1C1C]"
          >
            Sign out
          </button>
        </div>
      )}
    </div>
  );
}
