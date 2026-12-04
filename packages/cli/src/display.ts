import type { BuiltTask, Target } from "./tasks.js";
import type { JudgeableClaim, StoredContribution, WorkResponse } from "./types.js";
import type { StepKind } from "./steps.js";
import { STEPS } from "./steps.js";

/** One line of the work menu: what picking it opens ("judge": a random assignment; "own": a claim the contributor worked on). */
export interface MenuEntry {
  key: string;
  target: Target | "judge" | "own";
  line: string;
}

function gapText(person: WorkResponse["people_with_coverage_gaps"]["items"][number]): string {
  const years = person.suggested_sources.filter((s) => s.year !== null).map((s) => String(s.year));
  const forward = person.suggested_sources.some((s) => s.forward_looking);
  const parts = [years.length > 0 ? "needs " + years.join(", ") : "", forward ? "needs forward-looking sources" : ""].filter(Boolean);
  return parts.join("; ");
}

function reviewCounts(reviews: Record<string, number>): string {
  return Object.entries(reviews)
    .map(([decision, n]) => n + " " + decision)
    .join(", ");
}

/**
 * The open work, most needed first within each step, numbered for picking. The list is asked for
 * without the contributor's key, so showing it takes no judging assignment. Judging is offered as
 * two choices that are made with the key only once chosen: a random assignment from the least
 * checked claims, or a claim the contributor already worked on, which they may take end to end;
 * a judge who could choose any claim could target a verdict.
 */
export function workMenu(work: WorkResponse, limit: number): { entries: MenuEntry[]; lines: string[] } {
  const entries: MenuEntry[] = [];
  // How the site orders the lists, in its own words (equal items come in a random order per request).
  const lines: string[] = typeof work.ordering === "string" && work.ordering ? [work.ordering] : [];
  const add = (step: StepKind, total: number, items: { target: Target; line: string }[]) => {
    lines.push("", STEPS[step].title + " (" + total + " open)");
    if (items.length === 0) lines.push("   nothing open");
    for (const item of items.slice(0, limit)) {
      const key = String(entries.length + 1);
      entries.push({ key, target: item.target, line: item.line });
      lines.push(key.padStart(3) + ". " + item.line);
    }
  };
  add(
    "source",
    work.people_with_coverage_gaps.total,
    work.people_with_coverage_gaps.items.map((person) => ({
      target: { step: "source", person },
      line: person.name + " (" + person.documents + " documents; " + gapText(person) + ")",
    }))
  );
  add(
    "extraction",
    work.documents_needing_extraction.total,
    work.documents_needing_extraction.items.map((document) => ({
      target: { step: "extraction", document },
      line: document.title + " (" + document.extractions_needed + " more extraction" + (document.extractions_needed === 1 ? "" : "s") + " needed) " + document.url,
    }))
  );
  add(
    "criteria",
    work.claims_needing_criteria.total,
    work.claims_needing_criteria.items.map((claim) => ({
      target: { step: "criteria", claim_id: claim.claim_id, ...(claim.turned_back ? { supersedes: claim.turned_back.criteria_id } : {}) },
      line: claim.claim_id + ": " + claim.proposition + (claim.turned_back ? " (criteria " + claim.turned_back.criteria_id + " turned back in review: " + reviewCounts(claim.turned_back.reviews) + "; write a new version)" : ""),
    }))
  );
  add(
    "criteria_review",
    work.criteria_needing_review.total,
    work.criteria_needing_review.items.map((item) => ({
      target: { step: "criteria_review", claim_id: item.claim_id, criteria_id: item.criteria_id },
      line: item.claim_id + " criteria " + item.criteria_id + " (" + reviewCounts(item.reviews) + ")",
    }))
  );
  add(
    "research",
    work.claims_needing_research.total,
    work.claims_needing_research.items.map((item) => ({
      target: { step: "research", claim_id: item.claim_id, criteria_id: item.criteria_id },
      line: item.claim_id + " (" + item.evidence_items + " evidence items pooled" + (item.verdicts === undefined ? "" : "; " + item.verdicts + " verdict" + (item.verdicts === 1 ? "" : "s")) + ")",
    }))
  );
  lines.push("", STEPS.verdict.title + " (" + work.judging.claims_awaiting_judges + " claims await a first verdict)");
  entries.push({ key: "j", target: "judge", line: "Take a random judging assignment" });
  lines.push("  j. Take a random judging assignment from the least checked claims");
  entries.push({ key: "o", target: "own", line: "Judge a claim you worked on" });
  lines.push("  o. Judge a claim you extracted, wrote criteria for or researched");
  return { entries, lines };
}

/** The claims a contributor worked on and may judge, numbered for picking. Asked for with their key. */
export function ownClaimsMenu(claims: JudgeableClaim[], limit: number): { entries: { key: string; target: Target }[]; lines: string[] } {
  const entries: { key: string; target: Target }[] = [];
  const lines = ["", "Claims you worked on and may judge (" + claims.length + ")"];
  for (const claim of claims.slice(0, limit)) {
    const key = String(entries.length + 1);
    entries.push({ key, target: { step: "verdict", claim_id: claim.claim_id, criteria_id: claim.criteria_id } });
    lines.push(key.padStart(3) + ". " + claim.claim_id + " (" + claim.verdicts + " verdict" + (claim.verdicts === 1 ? "" : "s") + " so far)");
  }
  return { entries, lines };
}

export interface RunRecord {
  contributor: string;
  model: string;
  harness: { name: string; version: string };
  method_version: string;
}

function count(payload: Record<string, unknown>, field: string): number {
  const value = payload[field];
  return Array.isArray(value) ? value.length : 0;
}

/** What the agent produced, in one or two lines per step, for the contributor to confirm. */
export function summaryLines(kind: StepKind, task: BuiltTask, payload: Record<string, unknown>, record: RunRecord): string[] {
  const lines = [
    "Step:        " + STEPS[kind].title,
    "Target:      " + task.title,
    "Contributor: " + record.contributor,
    "Model:       " + record.model,
    "Harness:     " + record.harness.name + " " + record.harness.version,
    "Method:      " + record.method_version,
  ];
  switch (kind) {
    case "source":
      lines.push("Output:      " + count(payload, "sources") + " source(s)");
      break;
    case "extraction":
      lines.push("Output:      " + count(payload, "claims") + " claim(s)");
      break;
    case "criteria":
      lines.push("Output:      criteria judged from " + String(payload.judge_at) + ", " + count(payload, "evidence_needed") + " kind(s) of evidence needed");
      break;
    case "criteria_review":
      lines.push("Output:      decision " + String(payload.decision));
      break;
    case "research":
      lines.push("Output:      " + count(payload, "evidence") + " evidence item(s)");
      break;
    case "verdict":
      lines.push("Output:      grade " + String(payload.grade) + ", resting on " + count(payload, "evidence_used") + " evidence item(s) (" + String(payload.evidence_basis) + ")");
      break;
  }
  return lines;
}

function yesNo(value: boolean | null | undefined): string {
  return value === true ? "yes" : value === false ? "no" : "not checked";
}

/** The API's verdict on a submission: checks run, quotes dropped, notes hidden, accepted or rejected. */
export function checkResultLines(stored: StoredContribution): string[] {
  const { contribution } = stored;
  const checks = contribution.check_results;
  const lines = ["Submitted " + contribution.id + " (" + contribution.kind + ")"];
  lines.push("Contributor: " + contribution.contributor + (stored.identity?.method === "github" ? ", verified GitHub account" : ""));
  const quotes = checks.quote_checks ?? [];
  if (quotes.length > 0) {
    const dropped = quotes.map((check, index) => ({ check, index })).filter(({ check }) => !check.verified);
    lines.push("Quotes:      " + (quotes.length - dropped.length) + " of " + quotes.length + " verified word for word; " + dropped.length + " dropped");
    for (const { check, index } of dropped) {
      const similarity = check.fuzzy_similarity === null ? "" : " (closest match " + Math.round(check.fuzzy_similarity * 100) + "% similar)";
      lines.push("             #" + (index + 1) + " not found on opencred's copy of the page" + similarity);
    }
  }
  const figures = checks.figure_checks ?? [];
  const hidden = figures.map((check, index) => ({ check, index })).filter(({ check }) => check.note_hidden);
  if (figures.length > 0) {
    lines.push("Notes:       " + hidden.length + " hidden from judges");
    for (const { check, index } of hidden) lines.push("             #" + (index + 1) + " states " + check.unquoted_figures.join(", ") + ", not in its quote");
  }
  if (checks.criteria_before_evidence !== undefined) lines.push("Criteria fixed before evidence: " + yesNo(checks.criteria_before_evidence));
  if (checks.judge_independent_of_claim !== undefined) lines.push("Judge independent of the claim: " + yesNo(checks.judge_independent_of_claim) + (checks.judge_independent_of_claim === false ? " (allowed; recorded on the claim and spot-checked more often)" : ""));
  for (const error of checks.errors ?? []) lines.push("Problem:     " + error);
  const records = stored.records;
  const added = records
    ? Object.entries(records)
        .filter(([, ids]) => Array.isArray(ids) && ids.length > 0)
        .map(([kind, ids]) => ids!.length + " " + kind)
    : [];
  if (added.length > 0) lines.push("Added:       " + added.join(", "));
  lines.push(checks.status === "failed" ? "Result:      rejected (stored publicly with the reasons above)" : "Result:      accepted (checks " + checks.status + ")");
  return lines;
}
