import type { DirectorySubject } from "@/components/home-shell";
import { normalizeConfidence, type SlimSubject } from "@/lib/subjects";

type DirectorySource = Pick<
  SlimSubject,
  | "slug"
  | "name"
  | "role"
  | "group"
  | "avatar"
  | "x_handle"
  | "score"
  | "confidence"
  | "n_resolved"
  | "sub_scores"
  | "insufficient_record"
>;

/** A subject as the home page directory lists it. Shared by the page and its live refresh. */
export function toDirectorySubject(s: DirectorySource): DirectorySubject {
  const shown = (key: "factual" | "prediction" | "promise"): number | null => {
    const sub = s.sub_scores[key];
    return sub && normalizeConfidence(sub.confidence) !== "low" ? sub.score : null;
  };
  return {
    slug: s.slug,
    name: s.name,
    role: s.role,
    group: s.group,
    avatar: s.avatar,
    x_handle: s.x_handle,
    score: s.score,
    confidence: s.confidence,
    n_resolved: s.n_resolved,
    insufficientRecord: s.insufficient_record === true,
    factualScore: shown("factual"),
    predictionsScore: shown("prediction"),
    promisesScore: shown("promise"),
  };
}

/** Directory order: most resolved claims first, then score. */
export function sortDirectory(subjects: DirectorySubject[]): DirectorySubject[] {
  return subjects.slice().sort((a, b) => b.n_resolved - a.n_resolved || b.score - a.score);
}

type Scored = Pick<DirectorySubject, "score" | "insufficientRecord">;

/**
 * The scores a group figure (median, distribution) is computed from. A person with an insufficient
 * record has no score, only a placeholder of 50 in the data, so they are left out.
 */
export function scoredValues(subjects: Scored[]): number[] {
  return subjects.filter((s) => !s.insufficientRecord).map((s) => s.score);
}

/** The median of a list of scores, or null when the list is empty. */
export function medianScore(scores: number[]): number | null {
  if (scores.length === 0) return null;
  const sorted = scores.slice().sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/**
 * The order of the index wall, lowest score on the left to highest on the right. People with an
 * insufficient record have no score to place them by, so they sit together in the middle of the
 * order, where the wall's background is neutral, and never at either end.
 */
export function wallOrder<T extends Scored & Pick<DirectorySubject, "n_resolved" | "slug">>(subjects: T[]): T[] {
  const scored = subjects
    .filter((s) => !s.insufficientRecord)
    .sort((a, b) => a.score - b.score || a.n_resolved - b.n_resolved || a.slug.localeCompare(b.slug));
  const unscored = subjects
    .filter((s) => s.insufficientRecord)
    .sort((a, b) => b.n_resolved - a.n_resolved || a.slug.localeCompare(b.slug));
  const middle = Math.ceil(scored.length / 2);
  return [...scored.slice(0, middle), ...unscored, ...scored.slice(middle)];
}

/** What a screen reader hears for a person on the index: their score, or that the record is insufficient. */
export function directoryScoreLabel(subject: Scored & Pick<DirectorySubject, "name">): string {
  return subject.insufficientRecord
    ? subject.name + ", insufficient record"
    : subject.name + ", score " + Math.round(subject.score);
}
