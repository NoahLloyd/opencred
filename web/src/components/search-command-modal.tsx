"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { normalizeConfidence, type ClaimOutcome } from "@/lib/subjects";
import { LightScoreRing, SearchIcon } from "@/components/opencred-icons";

export interface SearchableSubject {
  slug: string;
  name: string;
  role: string;
  avatar: string | null;
  x_handle: string | null;
  score: number;
  confidence: string;
  n_resolved: number;
}

export interface SearchableClaim {
  id: string;
  subjectSlug: string;
  subjectName: string;
  quote: string;
  saidOnLabel: string;
  outcome: ClaimOutcome;
}

interface SearchCommandModalProps {
  open: boolean;
  onClose: () => void;
  subjects: SearchableSubject[];
  claims: SearchableClaim[];
}

function outcomeBadge(outcome: ClaimOutcome): {
  label: string;
  dotColor: string;
  textColor: string;
} {
  if (outcome === "true" || outcome === "mostly_true") {
    return {
      label: "Resolved true",
      dotColor: "#18794E",
      textColor: "#18794E",
    };
  }
  if (outcome === "mixed") {
    return {
      label: "Mixed",
      dotColor: "#737373",
      textColor: "#6B6B6B",
    };
  }
  return {
    label: "Resolved false",
    dotColor: "#B45309",
    textColor: "#B45309",
  };
}

export function SearchCommandModal(props: SearchCommandModalProps) {
  if (!props.open) return null;
  return <SearchCommandModalInner {...props} />;
}

function SearchCommandModalInner({
  onClose,
  subjects,
  claims,
}: SearchCommandModalProps) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);

  const normalizedQuery = query.trim().toLowerCase();

  const matchedSubjects = useMemo(() => {
    if (!normalizedQuery) {
      return subjects.slice(0, 6);
    }
    return subjects
      .filter(
        (s) =>
          s.name.toLowerCase().includes(normalizedQuery) ||
          s.role.toLowerCase().includes(normalizedQuery) ||
          (s.x_handle && s.x_handle.toLowerCase().includes(normalizedQuery))
      )
      .slice(0, 6);
  }, [subjects, normalizedQuery]);

  const matchedClaims = useMemo(() => {
    if (normalizedQuery.length < 2) return [];
    return claims
      .filter(
        (c) =>
          c.quote.toLowerCase().includes(normalizedQuery) ||
          c.subjectName.toLowerCase().includes(normalizedQuery)
      )
      .slice(0, 3);
  }, [claims, normalizedQuery]);

  const navigableItems = useMemo(() => {
    const items: { href: string; key: string }[] = [];
    for (const s of matchedSubjects) {
      items.push({ href: `/${s.slug}`, key: `subject:${s.slug}` });
    }
    for (const c of matchedClaims) {
      items.push({ href: `/${c.subjectSlug}`, key: `claim:${c.id}` });
    }
    return items;
  }, [matchedSubjects, matchedClaims]);

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key === "ArrowDown") {
        event.preventDefault();
        setSelectedIndex((prev) =>
          navigableItems.length === 0 ? 0 : (prev + 1) % navigableItems.length
        );
        return;
      }
      if (event.key === "ArrowUp") {
        event.preventDefault();
        setSelectedIndex((prev) =>
          navigableItems.length === 0
            ? 0
            : (prev - 1 + navigableItems.length) % navigableItems.length
        );
        return;
      }
      if (event.key === "Enter" && navigableItems[selectedIndex]) {
        event.preventDefault();
        const target = navigableItems[selectedIndex];
        onClose();
        router.push(target.href);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [navigableItems, selectedIndex, onClose, router]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/[0.16] px-4 pt-[13vh] backdrop-blur-[2px]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Search opencred records"
    >
      <div
        className="w-full max-w-[560px] overflow-hidden rounded-[16px] border border-[#EDEDED] bg-white"
        style={{
          boxShadow:
            "0 24px 64px rgba(0, 0, 0, 0.14), 0 4px 16px rgba(0, 0, 0, 0.06)",
        }}
      >
        {/* Input bar */}
        <div className="flex h-[52px] items-center gap-2.5 border-b border-[#EFEFEF] px-4">
          <SearchIcon size={15} />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setSelectedIndex(0);
            }}
            placeholder={`Search ${subjects.length} people and claims...`}
            className="h-full flex-1 bg-transparent text-[14.5px] text-[#1C1C1C] placeholder:text-[#8A8A8A] focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-[22px] items-center rounded-[6px] border border-[#EDEDED] bg-[#FAFAFA] px-1.5 text-[11px] font-medium text-[#6B6B6B] transition-colors hover:text-[#1C1C1C]"
          >
            ESC
          </button>
        </div>

        {/* Results */}
        <div className="max-h-[380px] overflow-y-auto p-2">
          {matchedSubjects.length > 0 && (
            <div>
              <div className="px-2.5 pt-1.5 pb-1 text-[11.5px] font-medium text-[#8A8A8A]">
                People and orgs
              </div>
              {matchedSubjects.map((subject, idx) => {
                const isSelected = idx === selectedIndex;
                const conf = normalizeConfidence(subject.confidence);
                const rounded = Math.round(subject.score);
                return (
                  <button
                    key={subject.slug}
                    type="button"
                    onMouseEnter={() => setSelectedIndex(idx)}
                    onClick={() => {
                      onClose();
                      router.push(`/${subject.slug}`);
                    }}
                    className={`flex w-full items-center gap-3 rounded-[10px] px-2.5 py-2 text-left transition-colors ${
                      isSelected ? "bg-[#F5F5F5]" : "hover:bg-[#FAFAFA]"
                    }`}
                  >
                    <span className="h-7 w-7 shrink-0 overflow-hidden rounded-full border border-black/[0.08] bg-[#F3F4F6]">
                      {subject.avatar ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={subject.avatar}
                          alt={subject.name}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <span className="flex h-full w-full items-center justify-center text-[11px] font-medium text-[#6B6B6B]">
                          {subject.name.slice(0, 2).toUpperCase()}
                        </span>
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13.5px] font-medium leading-[18px] text-[#1C1C1C]">
                        {subject.name}
                      </span>
                      <span className="block truncate text-[12px] leading-[16px] text-[#6B6B6B]">
                        {subject.role}
                      </span>
                    </span>
                    <span className="hidden shrink-0 text-[12px] text-[#8A8A8A] tabular-nums sm:inline">
                      {subject.n_resolved} claims
                    </span>
                    <span className="inline-flex shrink-0 items-center gap-1.5">
                      <LightScoreRing score={rounded} confidence={conf} size={14} />
                      <span className="min-w-[20px] text-right text-[13.5px] font-medium text-[#1C1C1C] tabular-nums">
                        {conf === "low" ? "–" : rounded}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {matchedClaims.length > 0 && (
            <div className="mt-2 border-t border-[#F0F0F0] pt-2">
              <div className="px-2.5 pt-1 pb-1 text-[11.5px] font-medium text-[#8A8A8A]">
                Matching claims
              </div>
              {matchedClaims.map((claim, idx) => {
                const flatIdx = matchedSubjects.length + idx;
                const isSelected = flatIdx === selectedIndex;
                const badge = outcomeBadge(claim.outcome);
                return (
                  <button
                    key={claim.id}
                    type="button"
                    onMouseEnter={() => setSelectedIndex(flatIdx)}
                    onClick={() => {
                      onClose();
                      router.push(`/${claim.subjectSlug}`);
                    }}
                    className={`flex w-full items-start justify-between gap-3 rounded-[10px] px-2.5 py-2 text-left transition-colors ${
                      isSelected ? "bg-[#F5F5F5]" : "hover:bg-[#FAFAFA]"
                    }`}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-2 text-[13px] leading-[18px] text-[#1C1C1C]">
                        “{claim.quote}”
                      </span>
                      <span className="mt-0.5 block text-[11.5px] text-[#8A8A8A]">
                        {claim.subjectName}
                        {claim.saidOnLabel ? ` · ${claim.saidOnLabel}` : ""}
                      </span>
                    </span>
                    <span className="mt-0.5 inline-flex shrink-0 items-center gap-1.5 text-[12px]">
                      <span
                        className="h-1.5 w-1.5 rounded-full"
                        style={{ backgroundColor: badge.dotColor }}
                      />
                      <span style={{ color: badge.textColor }}>{badge.label}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {matchedSubjects.length === 0 && matchedClaims.length === 0 && (
            <div className="px-4 py-10 text-center text-[13px] text-[#8A8A8A]">
              No tracked people or claims match “{query}”.
            </div>
          )}
        </div>

        {/* Footer hints */}
        <div className="flex items-center justify-between border-t border-[#F0F0F0] bg-[#FAFAFA] px-4 py-2 text-[11.5px] text-[#8A8A8A]">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <kbd className="rounded border border-[#E5E5E5] bg-white px-1 py-0.5 text-[10px] font-medium text-[#6B6B6B]">
                ↑
              </kbd>
              <kbd className="rounded border border-[#E5E5E5] bg-white px-1 py-0.5 text-[10px] font-medium text-[#6B6B6B]">
                ↓
              </kbd>
              <span>Navigate</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="rounded border border-[#E5E5E5] bg-white px-1.5 py-0.5 text-[10px] font-medium text-[#6B6B6B]">
                ↵
              </kbd>
              <span>Open record</span>
            </span>
          </div>
          <span>{subjects.length} tracked records</span>
        </div>
      </div>
    </div>
  );
}
