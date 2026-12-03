import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { formatExtensionSubjects, readJsonArray, refreshExtensionSubjects } from "../scripts/extension-subjects.js";

const repoRoot = resolve(import.meta.dir, "../../..");
const extensionPath = resolve(repoRoot, "extension/src/data/subjects.json");
const sitePath = resolve(repoRoot, "web/src/data/subjects.json");

describe("extension subjects", () => {
  it("the committed extension copy is in step with the committed site copy", () => {
    const refreshed = refreshExtensionSubjects(readJsonArray(extensionPath), readJsonArray(sitePath));
    expect(refreshed.dropped).toEqual([]);
    expect(formatExtensionSubjects(refreshed.subjects)).toBe(readFileSync(extensionPath, "utf8"));
  });

  it("copies kept fields and claims from the site, keeping the extension's selection, fields and order", () => {
    const extension = [
      {
        slug: "ada",
        name: "Ada",
        score: 70,
        sub_scores: { factual: { score: 70, n_resolved: 5 } },
        claims: [
          { id: "c_1", outcome: "true", quote: "Old quote." },
          { id: "c_2", outcome: "false", quote: "Gone." },
        ],
      },
      { slug: "bob", name: "Bob", score: 50, claims: [] },
    ];
    const site = [
      {
        id: "s_ada",
        slug: "ada",
        name: "Ada L.",
        score: 72.5,
        avatar: "a.png",
        sub_scores: { prediction: { n_resolved: 6, score: 80 }, factual: { n_resolved: 7, score: 71 } },
        claims: [
          { id: "c_3", outcome: "true", quote: "Not chosen.", rationale: "x" },
          { id: "c_1", outcome: "mostly_true", quote: "New quote.", rationale: "y" },
        ],
      },
    ];
    const result = refreshExtensionSubjects(extension, site);
    expect(result.subjects).toEqual([
      {
        slug: "ada",
        name: "Ada L.",
        score: 72.5,
        sub_scores: { factual: { score: 71, n_resolved: 7 }, prediction: { score: 80, n_resolved: 6 } },
        claims: [{ id: "c_1", outcome: "mostly_true", quote: "New quote." }],
      },
    ]);
    expect(JSON.stringify(result.subjects[0]!.sub_scores)).toBe('{"factual":{"score":71,"n_resolved":7},"prediction":{"score":80,"n_resolved":6}}');
    expect(result.dropped).toEqual([
      { slug: "ada", claim_id: "c_2", reason: "claim no longer shown on the site" },
      { slug: "bob", reason: "subject no longer on the site" },
    ]);
  });

  it("refuses to invent a field the site no longer has", () => {
    expect(() => refreshExtensionSubjects([{ slug: "ada", role: "CEO" }], [{ slug: "ada" }])).toThrow('no field "role"');
  });
});
