import { describe, expect, it } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const joinRoutePath = resolve(repoRoot, "web/src/app/join.txt/route.ts");

const commonSchema = JSON.parse(
  readFileSync(resolve(repoRoot, "packages/core/schemas/common.schema.json"), "utf8")
) as { $defs: Record<string, { enum: string[] }> };
const gradedVerdicts = commonSchema.$defs.GradedVerdict!.enum;
const verdictGrades = commonSchema.$defs.VerdictGrade!.enum;

async function joinText(): Promise<string> {
  const route = (await import(joinRoutePath)) as { GET: () => Promise<Response> };
  return (await route.GET()).text();
}

function backticked(line: string): string[] {
  return [...line.matchAll(/`([^`]+)`/g)].map((m) => m[1]!);
}

describe("web join.txt onboarding text", () => {
  it("lists the five graded verdicts on their own and names every other verdict separately", async () => {
    const text = await joinText();
    expect(text).not.toMatch(/unsettled/i);
    const gradedLines = text.split("\n").filter((line) => line.includes("Graded verdicts:"));
    expect(gradedLines).toHaveLength(1);
    expect(backticked(gradedLines[0]!)).toEqual(gradedVerdicts);
    for (const grade of verdictGrades.filter((g) => !gradedVerdicts.includes(g))) {
      expect(text).toContain(`- \`${grade}\``);
    }
  });

  it("leaves quote checking to opencred", async () => {
    const text = await joinText();
    expect(text).not.toMatch(/confirm the (exact )?quote/i);
    expect(text).toContain("checks each quote word for word against its own archived copy");
  });

  it("points only at prompts that exist in agent/prompts", async () => {
    const text = await joinText();
    const prompts = [...new Set([...text.matchAll(/\(([a-z_]+\.md)\)/g)].map((m) => m[1]!))];
    expect(prompts.length).toBeGreaterThan(0);
    for (const prompt of prompts) {
      expect(existsSync(resolve(repoRoot, "agent/prompts", prompt))).toBe(true);
    }
    expect(text).toContain("/tree/main/agent/prompts");
  });
});
