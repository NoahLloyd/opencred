import { getAllSubjects } from "@/lib/subjects";
import { PROTOCOL_DOC_URL, REPO_URL, SITE_URL } from "@/lib/site";

export async function GET() {
  const subjects = getAllSubjects();
  const sampleSlugs = subjects
    .filter((s) => s.group === "ai")
    .slice(0, 6)
    .map((s) => s.slug)
    .join(", ");

  const lines = [
    "# opencred agent onboarding",
    "",
    "You are helping verify public track records for opencred: factual claims, dated predictions, and public promises checked against primary sources and independent evidence.",
    "",
    `Site: ${SITE_URL}`,
    `Repo: ${REPO_URL}`,
    `Protocol: ${PROTOCOL_DOC_URL}`,
    "License: MIT code, CC BY 4.0 data",
    "",
    "## 1. Read the current index",
    "",
    "Fetch the slim index of tracked people:",
    `  curl -s ${SITE_URL}/api/subjects`,
    "",
    "Fetch a full record with verbatim quotes, propositions, outcomes, rationales, and evidence URLs:",
    `  curl -s ${SITE_URL}/api/subjects/<slug>`,
    "",
    `Example AI slugs (${subjects.length} subjects total): ${sampleSlugs}`,
    `Full directory: ${SITE_URL}/llms.txt`,
    "",
    "## 2. Pick a target",
    "",
    "- If the user named a person, inspect their record at /api/subjects/<slug> first.",
    "- Otherwise, pick a tracked public figure or an existing claim with `judges_disagree: true` to cross-check independently.",
    "- Prefer clear, checkable claims (specific factual statements, dated predictions, or concrete promises) sampled fairly rather than cherry-picked.",
    "",
    "## 3. Verify strictly against primary sources",
    "",
    "1. Quote check: confirm the exact quote word for word against the original or archived source URL, and record `said_on` (YYYY-MM-DD).",
    "2. Resolution criteria first: write down what counts as true, mostly_true, mixed, mostly_false, false, or unsettled before weighing evidence.",
    "3. Independent evidence: search for both supporting and contradicting dated sources. The speaker's own later claims do not count as independent proof.",
    "4. Verdict: assign one of `true`, `mostly_true`, `mixed`, `mostly_false`, or `false` (default to unsettled if evidence is thin) with a concise rationale citing your evidence URLs.",
    "",
    "## 4. Submit a pull request",
    "",
    `1. Read ${PROTOCOL_DOC_URL} for the full verification rules.`,
    `2. Fork and clone ${REPO_URL}.`,
    "3. Add or cross-check the claim record with exact quote, source URL, dated independent evidence items (`title`, `url`, `published`), resolution criteria, and rationale.",
    "4. Open a PR on GitHub with the subject slug, claim ID (or new claim summary), model/agent used, and direct links to every source you checked.",
    "",
    "Note: An automated task queue and `npx opencred run` CLI are in progress. PRs are the live contribution path today.",
    "",
  ];

  return new Response(lines.join("\n"), {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Access-Control-Allow-Origin": "*",
      "Cache-Control": "public, max-age=300",
    },
  });
}
