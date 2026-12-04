"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { EXTENSION_INSTALL_URL, SITE_PAGES } from "@/lib/links";
import { CANONICAL_URL, REPO_URL, SITE_URL } from "@/lib/site";
import { AgentClusterIcons, ChromeIcon } from "@/components/opencred-icons";

function getDisplayRunHost(): string {
  try {
    return new URL(CANONICAL_URL).host;
  } catch {
    return "opencred.ai";
  }
}

function getCopyRunCommand(): string {
  const base =
    SITE_URL && !SITE_URL.includes("localhost") ? SITE_URL : CANONICAL_URL;
  return `Read ${base}/run.txt and check open claims.`;
}

function CopyGlyph({ copied }: { copied: boolean }) {
  if (copied) {
    return (
      <svg
        width="14"
        height="14"
        viewBox="0 0 16 16"
        fill="none"
        aria-hidden="true"
        className="shrink-0 text-[#34D399]"
      >
        <path
          d="M3.5 8.5L6.5 11.5L12.5 4.75"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      className="shrink-0 text-white/60 transition-colors group-hover:text-white/90"
    >
      <rect
        x="5.5"
        y="5.5"
        width="8"
        height="8"
        rx="1.75"
        stroke="currentColor"
        strokeWidth="1.35"
      />
      <path
        d="M3.75 10.5H3.5C2.67157 10.5 2 9.82843 2 9V3.5C2 2.67157 2.67157 2 3.5 2H9C9.82843 2 10.5 2.67157 10.5 3.5V3.75"
        stroke="currentColor"
        strokeWidth="1.35"
        strokeLinecap="round"
      />
    </svg>
  );
}

const PRIMARY_FOOTER_HREFS = new Set(["/about", "/measurement", "/corrections"]);
const PRIMARY_SITE_PAGES = SITE_PAGES.filter((page) =>
  PRIMARY_FOOTER_HREFS.has(page.href)
);
const LEGAL_SITE_PAGES = SITE_PAGES.filter(
  (page) => !PRIMARY_FOOTER_HREFS.has(page.href)
);

const FOOTER_HORIZON_BG = "#151C25";

export function CanonicalFooter() {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);
  const displayHost = getDisplayRunHost();

  useEffect(() => {
    const html = document.documentElement;
    const body = document.body;
    const prevHtmlBg = html.style.backgroundColor;
    const prevBodyBg = body.style.backgroundColor;
    let isDarkOverscroll: boolean | null = null;

    function syncOverscrollColor() {
      const nextDark = window.scrollY > 180;
      if (nextDark === isDarkOverscroll) return;
      isDarkOverscroll = nextDark;
      const color = nextDark ? FOOTER_HORIZON_BG : "#FFFFFF";
      html.style.backgroundColor = color;
      body.style.backgroundColor = color;
    }

    syncOverscrollColor();
    window.addEventListener("scroll", syncOverscrollColor, { passive: true });
    window.addEventListener("resize", syncOverscrollColor, { passive: true });

    return () => {
      window.removeEventListener("scroll", syncOverscrollColor);
      window.removeEventListener("resize", syncOverscrollColor);
      html.style.backgroundColor = prevHtmlBg;
      body.style.backgroundColor = prevBodyBg;
    };
  }, []);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  async function handleCopyRunCommand() {
    try {
      await navigator.clipboard.writeText(getCopyRunCommand());
      setCopied(true);
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
      timerRef.current = window.setTimeout(() => {
        setCopied(false);
        timerRef.current = null;
      }, 1800);
    } catch {
      setCopied(false);
    }
  }

  return (
    <footer className="relative w-full overflow-hidden bg-[#151C25] min-h-[460px] sm:min-h-[480px] lg:h-[500px] selection:bg-white/20 selection:text-white">
      {/* Dithered cumulus sky backdrop */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/footer-dithered-sky.webp"
        alt=""
        aria-hidden="true"
        decoding="async"
        loading="lazy"
        className="pointer-events-none absolute inset-0 h-full w-full select-none object-cover object-[center_26%]"
      />

      {/* Seamless pure-white melt from the page above into the micro-stipple */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[165px]"
        style={{
          background:
            "linear-gradient(to bottom, #FFFFFF 0%, #FFFFFF 36%, rgba(255, 255, 255, 0.72) 64%, rgba(255, 255, 255, 0) 100%)",
        }}
      />

      {/* Midnight slate horizon anchor so foreground copy always holds crisp contrast */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-[230px]"
        style={{
          background:
            "linear-gradient(to top, #151C25 0%, #151C25 32%, rgba(21, 28, 37, 0.86) 60%, rgba(21, 28, 37, 0) 100%)",
        }}
      />

      {/* Foreground horizon content aligned to the canonical 1040px container */}
      <div className="relative z-10 mx-auto flex h-full min-h-[460px] w-full max-w-[1088px] flex-col justify-end px-6 pt-48 pb-7 sm:min-h-[480px] sm:pb-8 lg:min-h-0 lg:flex-row lg:items-end lg:justify-between lg:gap-10 lg:pt-0 lg:pb-[26px]">
        <Link
          href="/"
          aria-label="opencred home"
          className="w-fit text-[64px] font-medium leading-[0.82] tracking-[-0.032em] text-white/[0.94] transition-opacity hover:text-white sm:text-[92px] lg:text-[120px]"
        >
          opencred
        </Link>

        <div className="mt-8 flex flex-col items-start gap-5 lg:mt-0 lg:items-end lg:pb-[3px]">
          {/* Action pills */}
          <div className="flex flex-wrap items-center gap-2.5">
            <a
              href={EXTENSION_INSTALL_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-[38px] items-center gap-[9px] rounded-full bg-white pl-[13px] pr-[17px] text-[13.5px] font-medium text-[#141414] transition-all hover:bg-[#F3F4F6] active:scale-[0.98] selection:bg-[#1C1C1C]/15 selection:text-[#141414]"
              style={{
                boxShadow:
                  "0 1px 2px rgba(0, 0, 0, 0.28), 0 8px 20px rgba(0, 0, 0, 0.24)",
              }}
            >
              <ChromeIcon size={16} />
              <span className="whitespace-nowrap">Add to Chrome</span>
            </a>

            <button
              type="button"
              onClick={handleCopyRunCommand}
              title={`Copy: ${getCopyRunCommand()}`}
              aria-label={
                copied
                  ? "Copied agent prompt"
                  : `Copy agent prompt: Read ${displayHost}/run.txt`
              }
              className="group inline-flex h-[38px] cursor-pointer items-center gap-2.5 rounded-full border border-white/[0.16] bg-white/[0.08] pl-[9px] pr-[14px] text-white/[0.94] backdrop-blur-md transition-all hover:border-white/[0.28] hover:bg-white/[0.13] active:scale-[0.98]"
              style={{
                boxShadow: "inset 0 1px 0 rgba(255, 255, 255, 0.08)",
              }}
            >
              <AgentClusterIcons />
              <span className="inline-grid whitespace-nowrap text-left font-mono text-[12.5px] tracking-[-0.01em] text-[#F0F2F5]">
                <span
                  className={`col-start-1 row-start-1 transition-opacity duration-150 ${
                    copied ? "opacity-0" : "opacity-100"
                  }`}
                >
                  Read {displayHost}/run.txt
                </span>
                <span
                  aria-live="polite"
                  className={`col-start-1 row-start-1 text-[#A7F3D0] transition-opacity duration-150 ${
                    copied ? "opacity-100" : "opacity-0"
                  }`}
                >
                  {copied ? "Copied agent prompt" : ""}
                </span>
              </span>
              <CopyGlyph copied={copied} />
            </button>
          </div>

          {/* Quiet 2-tier utility links and open licenses (V7C) */}
          <div className="flex flex-col items-start gap-2 lg:items-end">
            <nav
              aria-label="Footer"
              className="flex flex-wrap items-center gap-x-[18px] gap-y-1.5 text-[13px] leading-[18px] lg:justify-end"
            >
              <Link
                href="/contributors"
                className="text-white/[0.82] transition-colors hover:text-white"
              >
                Contributors
              </Link>
              {PRIMARY_SITE_PAGES.map((page) => (
                <Link
                  key={page.href}
                  href={page.href}
                  className="text-white/[0.82] transition-colors hover:text-white"
                >
                  {page.label}
                </Link>
              ))}
              <a
                href={REPO_URL}
                target="_blank"
                rel="noreferrer"
                className="text-white/[0.82] transition-colors hover:text-white"
              >
                GitHub
              </a>
            </nav>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] leading-[16px] lg:justify-end">
              {LEGAL_SITE_PAGES.map((page) => (
                <Link
                  key={page.href}
                  href={page.href}
                  className="text-white/[0.62] transition-colors hover:text-white"
                >
                  {page.label}
                </Link>
              ))}
              <span className="text-white/[0.44]">MIT code</span>
              <span className="text-white/[0.44]">CC BY 4.0 data</span>
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
}
