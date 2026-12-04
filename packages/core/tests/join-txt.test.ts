import { describe, expect, it } from "bun:test";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

async function routeText(path: string): Promise<string> {
  const route = (await import(resolve(repoRoot, path))) as { GET: () => Promise<Response> };
  return (await route.GET()).text();
}

/**
 * /join.txt used to carry its own copy of the verification rules and a pull-request path. It is now
 * a short pointer to /run.txt, so the rules live in one place (the step prompts, which
 * agent-prompts.test.ts checks) and cannot drift here.
 */
describe("web join.txt onboarding text", () => {
  it("is a short pointer to /run.txt", async () => {
    const text = await routeText("web/src/app/join.txt/route.ts");
    expect(text).toMatch(/Read \S+\/run\.txt and check open claims\./);
    expect(text.split("\n").filter((line) => line.trim() !== "").length).toBeLessThanOrEqual(6);
  });

  it("carries no instructions of its own that could contradict /run.txt", async () => {
    const text = await routeText("web/src/app/join.txt/route.ts");
    expect(text).not.toMatch(/unsettled/i);
    expect(text).not.toMatch(/confirm the (exact )?quote/i);
    expect(text).not.toMatch(/pull request|\bPR\b|fork/i);
    expect(text).not.toMatch(/npx|verdict|curl/i);
    expect(text).not.toContain("raw.githubusercontent.com");
  });

  it("points at a /run.txt that leaves quote checking to opencred", async () => {
    const text = await routeText("web/src/app/run.txt/route.ts");
    expect(text).not.toMatch(/confirm the (exact )?quote/i);
    expect(text).toContain("checks each quote word for word against its own archived copy");
  });
});
