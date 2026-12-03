import type { DirectorySubject } from "@/components/home-shell";
import { normalizeConfidence, type SlimSubject } from "@/lib/subjects";

type DirectorySource = Pick<
  SlimSubject,
  "slug" | "name" | "role" | "group" | "avatar" | "x_handle" | "score" | "confidence" | "n_resolved" | "sub_scores"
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
    factualScore: shown("factual"),
    predictionsScore: shown("prediction"),
    promisesScore: shown("promise"),
  };
}

/** Directory order: most resolved claims first, then score. */
export function sortDirectory(subjects: DirectorySubject[]): DirectorySubject[] {
  return subjects.slice().sort((a, b) => b.n_resolved - a.n_resolved || b.score - a.score);
}
