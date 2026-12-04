import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { computeRepoMethodVersion } from "@opencred/core/method-version-node";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

async function routeText(path: string): Promise<string> {
  const route = (await import(resolve(repoRoot, path))) as { GET: () => Promise<Response> };
  return (await route.GET()).text();
}

describe("web run.txt, the paste-one-line path", () => {
  it("states the method version of the prompts in this checkout", async () => {
    const stored = JSON.parse(readFileSync(resolve(repoRoot, "web/src/app/run.txt/method-version.json"), "utf8")) as { method_version: string };
    const { version } = await computeRepoMethodVersion(repoRoot);
    if (stored.method_version !== version) {
      throw new Error("web/src/app/run.txt/method-version.json is out of date; run bun packages/cli/scripts/write-method-version.ts");
    }
    expect(await routeText("web/src/app/run.txt/route.ts")).toContain('"method_version": "' + version + '"');
  });

  it("covers picking work, random judging, the step prompts and submitting", async () => {
    const text = await routeText("web/src/app/run.txt/route.ts");
    for (const needle of ["/api/work?limit=", "/api/auth/github", "Authorization: Bearer $OPENCRED_KEY", "judging.assignment", "/api/method/prompts/<step>.md", "/api/method/schemas/<step>.schema.json", "/api/documents/<document_id>/text", "/api/claims/<claim_id>", "/api/claims/<claim_id>/evidence", "/api/contributions", "quote_checks", "note_hidden", "never guess", "`ordering`", "`turned_back.criteria_id`", "`supersedes_criteria_id`", "`open_reviewer_slots`", "`verdicts`"]) {
      expect(text).toContain(needle);
    }
    expect(text).toMatch(/judging.own_claims/);
  });

  it("is all join.txt points at", async () => {
    expect(await routeText("web/src/app/join.txt/route.ts")).toContain("/run.txt");
  });
});
