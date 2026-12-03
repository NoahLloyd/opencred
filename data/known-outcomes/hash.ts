// Prints the canonical SHA-256 of a JSON file, as recorded in README.md.
// Canonical JSON: object keys sorted, no whitespace, UTF-8, numbers as JSON.stringify writes them.
// Usage: bun data/known-outcomes/hash.ts <file.json>
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const entries = Object.keys(value as Record<string, unknown>)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonical((value as Record<string, unknown>)[k])}`);
    return `{${entries.join(",")}}`;
  }
  return JSON.stringify(value);
}

const file = process.argv[2];
if (!file) {
  console.error("usage: bun data/known-outcomes/hash.ts <file.json>");
  process.exit(1);
}
const data = JSON.parse(readFileSync(file, "utf8"));
console.log(createHash("sha256").update(canonical(data), "utf8").digest("hex"));
