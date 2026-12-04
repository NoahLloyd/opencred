"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { normalizeConfidence, type SubjectGroup } from "@/lib/subjects";
import { LightScoreRing, SearchIcon } from "@/components/opencred-icons";

export interface SearchableSubject {
  slug: string;
  name: string;
  role: string;
  group: SubjectGroup;
  avatar: string | null;
  x_handle: string | null;
  score: number;
  confidence: string;
  n_resolved: number;
}

interface SearchCommandModalProps {
  open: boolean;
  onClose: () => void;
  subjects: SearchableSubject[];
}

const GROUP_LABELS: Record<SubjectGroup, string> = {
  ai: "AI",
  tech: "Tech",
  finance: "Finance",
  commentators: "Commentators",
  orgs: "Orgs",
};

const FOCUSABLE_SELECTOR =
  'input:not([disabled]), button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';

function matchesAllTokens(haystack: string, tokens: string[]): boolean {
  for (const token of tokens) {
    if (!haystack.includes(token)) return false;
  }
  return true;
}

function scoreSubjectMatch(subject: SearchableSubject, query: string): number {
  const name = subject.name.toLowerCase();
  const handle = (subject.x_handle ?? "").toLowerCase();
  const role = subject.role.toLowerCase();
  const cleaned = query.replace(/^@/, "");

  let rank = 0;
  if (name === cleaned || handle === cleaned) rank += 120;
  else if (name.startsWith(cleaned) || handle.startsWith(cleaned)) rank += 80;
  else if (name.split(/\s+/).some((w) => w.startsWith(cleaned))) rank += 60;
  else if (name.includes(cleaned) || handle.includes(cleaned)) rank += 40;
  else if (role.includes(cleaned)) rank += 20;

  return rank + subject.n_resolved * 0.01;
}

export function SearchCommandModal(props: SearchCommandModalProps) {
  if (!props.open) return null;
  return <SearchCommandModalInner {...props} />;
}

function SearchCommandModalInner({
  onClose,
  subjects,
}: SearchCommandModalProps) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const rowRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);

  const normalizedQuery = query.trim().toLowerCase();
  const queryTokens = useMemo(
    () =>
      normalizedQuery
        .split(/\s+/)
        .map((t) => t.replace(/^@/, ""))
        .filter(Boolean),
    [normalizedQuery]
  );

  const matchedSubjects = useMemo(() => {
    if (queryTokens.length === 0) {
      return subjects.slice(0, 6);
    }
    return subjects
      .filter((s) => {
        const haystack = [
          s.name,
          s.role,
          s.x_handle ?? "",
          s.group,
          GROUP_LABELS[s.group],
        ]
          .join(" ")
          .toLowerCase();
        return matchesAllTokens(haystack, queryTokens);
      })
      .sort(
        (a, b) =>
          scoreSubjectMatch(b, normalizedQuery) -
          scoreSubjectMatch(a, normalizedQuery)
      )
      .slice(0, 8);
  }, [subjects, queryTokens, normalizedQuery]);

  const safeIndex =
    matchedSubjects.length === 0
      ? 0
      : Math.min(selectedIndex, matchedSubjects.length - 1);

  // Focus moves into the dialog when it opens and returns to whatever had it when the dialog closes.
  useEffect(() => {
    const opener =
      document.activeElement instanceof HTMLElement &&
      document.activeElement !== document.body
        ? document.activeElement
        : null;
    const frame = requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
    return () => {
      cancelAnimationFrame(frame);
      if (opener?.isConnected) opener.focus();
    };
  }, []);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key === "Tab") {
        // Keep Tab and Shift+Tab inside the dialog, wrapping at either end.
        const dialog = dialogRef.current;
        if (!dialog) return;
        const focusable = Array.from(
          dialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
        );
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (!first || !last) {
          event.preventDefault();
          return;
        }
        const active = document.activeElement;
        const inside = active instanceof Node && dialog.contains(active);
        if (event.shiftKey && (!inside || active === first)) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && (!inside || active === last)) {
          event.preventDefault();
          first.focus();
        }
        return;
      }
      if (event.key === "ArrowDown") {
        event.preventDefault();
        setSelectedIndex((prev) => {
          if (matchedSubjects.length === 0) return 0;
          const next = (prev + 1) % matchedSubjects.length;
          const subject = matchedSubjects[next];
          if (subject) {
            rowRefs.current[subject.slug]?.scrollIntoView({ block: "nearest" });
          }
          return next;
        });
        return;
      }
      if (event.key === "ArrowUp") {
        event.preventDefault();
        setSelectedIndex((prev) => {
          if (matchedSubjects.length === 0) return 0;
          const next =
            (prev - 1 + matchedSubjects.length) % matchedSubjects.length;
          const subject = matchedSubjects[next];
          if (subject) {
            rowRefs.current[subject.slug]?.scrollIntoView({ block: "nearest" });
          }
          return next;
        });
        return;
      }
      if (event.key === "Enter" && matchedSubjects[safeIndex]) {
        event.preventDefault();
        const target = matchedSubjects[safeIndex];
        onClose();
        router.push(`/${target.slug}`);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [matchedSubjects, safeIndex, onClose, router]);

  return (
    <div
      ref={dialogRef}
      className="opencred-search-backdrop fixed inset-0 z-50 flex items-start justify-center bg-black/[0.12] px-4 pt-[14vh] backdrop-blur-[3px]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Search opencred"
    >
      <div
        className="opencred-search-panel w-full max-w-[500px] overflow-hidden rounded-[16px] bg-white"
        style={{
          boxShadow:
            "0 24px 60px -12px rgba(0, 0, 0, 0.14), 0 4px 16px -4px rgba(0, 0, 0, 0.05), 0 0 0 1px rgba(0, 0, 0, 0.065)",
        }}
      >
        {/* Pure search input */}
        <div className="flex h-[52px] items-center gap-3 border-b border-[#F2F2F2] px-4">
          <SearchIcon size={15} className="opacity-70" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setSelectedIndex(0);
            }}
            placeholder="Search people..."
            className="h-full min-w-0 flex-1 bg-transparent text-[15px] font-normal tracking-[-0.01em] text-[#1C1C1C] placeholder:text-[#9A9A9A] focus:outline-none"
          />
          {query.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setSelectedIndex(0);
                inputRef.current?.focus();
              }}
              aria-label="Clear search"
              className="inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#9A9A9A] transition-colors hover:bg-[#F4F4F5] hover:text-[#1C1C1C]"
            >
              <svg width="11" height="11" viewBox="0 0 12 12" fill="none">
                <path
                  d="M3 3L9 9M9 3L3 9"
                  stroke="currentColor"
                  strokeWidth="1.4"
                  strokeLinecap="round"
                />
              </svg>
            </button>
          )}
        </div>

        {/* Clean results list */}
        <div className="max-h-[380px] overflow-y-auto p-1.5 [scrollbar-width:thin]">
          {matchedSubjects.map((subject, idx) => {
            const isSelected = idx === safeIndex;
            const conf = normalizeConfidence(subject.confidence);
            const rounded = Math.round(subject.score);
            return (
              <button
                key={subject.slug}
                ref={(el) => {
                  rowRefs.current[subject.slug] = el;
                }}
                type="button"
                onMouseEnter={() => setSelectedIndex(idx)}
                onClick={() => {
                  onClose();
                  router.push(`/${subject.slug}`);
                }}
                className={`flex h-[44px] w-full cursor-pointer items-center gap-3 rounded-[10px] px-2.5 text-left transition-colors duration-100 ${
                  isSelected ? "bg-[#F5F5F6]" : "hover:bg-[#FAFAFB]"
                }`}
              >
                <span className="h-[24px] w-[24px] shrink-0 overflow-hidden rounded-full border border-black/[0.08] bg-[#F3F4F6]">
                  {subject.avatar ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={subject.avatar}
                      alt={subject.name}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <span className="flex h-full w-full items-center justify-center text-[10px] font-medium text-[#6B6B6B]">
                      {subject.name.slice(0, 2).toUpperCase()}
                    </span>
                  )}
                </span>

                <span className="flex min-w-0 flex-1 items-baseline gap-2">
                  <span className="shrink-0 text-[14px] font-medium leading-[20px] text-[#1C1C1C]">
                    {subject.name}
                  </span>
                  <span className="min-w-0 truncate text-[13px] font-normal leading-[18px] text-[#8E8E93]">
                    {subject.role}
                  </span>
                </span>

                <span className="inline-flex shrink-0 items-center gap-1.5 pl-2">
                  <LightScoreRing score={rounded} confidence={conf} size={14} />
                  <span className="min-w-[20px] text-right text-[13.5px] font-medium text-[#1C1C1C] tabular-nums">
                    {conf === "low" ? "–" : rounded}
                  </span>
                </span>
              </button>
            );
          })}

          {matchedSubjects.length === 0 && (
            <div className="px-4 py-10 text-center text-[13.5px] text-[#8E8E93]">
              No matches for “{query.trim()}”
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
