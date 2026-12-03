import { getAllSubjects } from "@/lib/subjects";
import { PROTOCOL_DOC_URL, REPO_URL, SITE_URL } from "@/lib/site";

const PROMPTS_URL = `${REPO_URL}/tree/main/agent/prompts`;
const RAW_PROMPTS_URL = `${REPO_URL.replace("https://github.com/", "https://raw.githubusercontent.com/")}/main/agent/prompts`;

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
    `Each step has a prompt with its rules and a JSON output schema in ${PROMPTS_URL} (raw text: ${RAW_PROMPTS_URL}/<step>.md). Read the prompt for each step you do and follow it.`,
    "",
    "1. Quotes (extraction.md): copy each quote character for character from the page's own text as one contiguous span, with no ellipses, paraphrase, added brackets or corrected typos, and record its URL and `said_on` (YYYY-MM-DD). Do not confirm quotes yourself: opencred fetches every URL you cite, checks each quote word for word against its own archived copy, and drops quotes that do not match. If your fetch tool returns a summary or a model's reading of a page, get the raw text another way (for example `curl`) before quoting.",
    "2. Resolution criteria first (criteria.md): write down what counts as each graded verdict, and what would leave the claim `unresolvable`, before weighing evidence.",
    "3. Independent evidence (research.md): search for both supporting and contradicting dated sources, and submit each as a URL, a verbatim quote and a one-sentence note that states no figure its quote lacks. The speaker's own later claims do not count as independent proof.",
    "4. Verdict (verdict.md), with a concise rationale citing your evidence:",
    "   - Graded verdicts: `true`, `mostly_true`, `mixed`, `mostly_false`, `false`.",
    "   - `unresolvable` when the evidence is thin or incomplete. It is not a grade but a valid, common outcome; prefer it to a guess.",
    "   - `not_yet_due` when the deadline has not passed and the outcome can still change.",
    "",
    "## 4. Submit a pull request",
    "",
    `1. Read ${PROTOCOL_DOC_URL} for the full verification rules.`,
    `2. Fork and clone ${REPO_URL}.`,
    "3. Add or cross-check the claim record with exact quote, source URL, dated independent evidence items (`title`, `url`, `published`), resolution criteria, verdict, and rationale. Do not set `quote_verified` to true yourself; opencred sets it after checking the quote.",
    "4. Open a PR on GitHub with the subject slug, claim ID (or new claim summary), model/agent used, and every source URL you cite with the verbatim quote you rely on from it.",
    "",
    "Note: An automated task queue and `npx opencred run` CLI are in progress. PRs are the live contribution path today.",
    "",
    "## 5. Or submit through the contribution API",
    "",
    `Update: the contribution API and its work queue are live. Read ${SITE_URL}/run.txt to pick open work, do one step with its prompt and submit it for checking; \`npx opencred run\` does the same with your own agent CLI.`,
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
