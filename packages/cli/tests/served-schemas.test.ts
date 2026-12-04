import { describe, expect, it } from "bun:test";
import _Ajv2020 from "ajv/dist/2020.js";
import _addFormats from "ajv-formats";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { validateContributionPayload } from "@opencred/core";
import { STEPS, type StepKind } from "../src/steps.js";

/**
 * The output schemas the site serves at /api/method/schemas/<step>.schema.json must work on their
 * own: an agent validates against one file, with no other schema to hand. Each is compiled here by
 * a validator that knows no other schema, and must accept and reject what the repository's own
 * validator accepts and rejects.
 */
const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const Ajv2020 = ("default" in _Ajv2020 ? _Ajv2020.default : _Ajv2020) as typeof _Ajv2020.default;
const addFormats = ("default" in _addFormats ? _addFormats.default : _addFormats) as typeof _addFormats.default;

interface MethodModule {
  servedOutputSchema(baseUrl: string, step: string): Record<string, unknown> | null;
  methodStepNames(): string[];
}

function promptExample(step: string): Record<string, unknown> {
  const prompt = readFileSync(resolve(repoRoot, "agent/prompts", step + ".md"), "utf8");
  return JSON.parse(/```json\n([\s\S]*?)\n```/.exec(prompt)![1]!) as Record<string, unknown>;
}

describe("the output schemas the site serves", () => {
  it("validate on their own, and agree with the repository's validator", async () => {
    const method = (await import(resolve(repoRoot, "web/src/lib/contributions/method.ts"))) as MethodModule;
    const kinds = Object.keys(STEPS) as StepKind[];
    expect(method.methodStepNames()).toEqual(expect.arrayContaining(kinds));
    for (const step of method.methodStepNames()) {
      const schema = method.servedOutputSchema("https://opencred.ai", step)!;
      // A fresh validator per schema: nothing else is registered, so an unresolved reference would throw.
      const ajv = new Ajv2020({ allErrors: true, strict: true });
      addFormats(ajv);
      const validate = ajv.compile(schema);
      const example = promptExample(step);
      expect([step, validate(example), validate.errors]).toEqual([step, true, null]);

      // The reviewer-slot prompt's output is a criteria review.
      const kind = (kinds as string[]).includes(step) ? (step as StepKind) : "criteria_review";
      const broken: Record<string, unknown>[] = [{}, { ...example, unexpected_field: 1 }, ...Object.keys(example).map((key) => ({ ...example, [key]: 12345 }))];
      for (const payload of [example, ...broken]) {
        expect([step, JSON.stringify(payload).slice(0, 80), validate(payload)]).toEqual([step, JSON.stringify(payload).slice(0, 80), validateContributionPayload(kind, payload).valid]);
      }
    }
  });
});
