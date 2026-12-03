import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { generateTypesSource, SCHEMA_FILES } from "../scripts/generate-types.js";
import { ALL_SCHEMAS, RECORD_SCHEMAS, validateRecord, type RecordSchemaName } from "../src/index.js";

const thisDir = dirname(fileURLToPath(import.meta.url));
const generatedTypesPath = resolve(thisDir, "../src/generated/types.ts");
const schemasDir = resolve(thisDir, "../schemas");

describe("schema codegen and registry", () => {
  it("keeps src/generated/types.ts in exact sync with packages/core/schemas/*.schema.json", () => {
    const onDisk = readFileSync(generatedTypesPath, "utf8");
    const freshlyGenerated = generateTypesSource(schemasDir);
    expect(onDisk).toBe(freshlyGenerated);
  });

  it("declares Draft 2020-12 and unique $id on every schema file", () => {
    const ids = new Set<string>();
    for (const file of SCHEMA_FILES) {
      const raw = JSON.parse(readFileSync(resolve(schemasDir, file), "utf8")) as {
        $schema?: string;
        $id?: string;
      };
      expect(raw.$schema).toBe("https://json-schema.org/draft/2020-12/schema");
      expect(typeof raw.$id).toBe("string");
      expect(raw.$id?.startsWith("https://opencred.org/schemas/")).toBe(true);
      if (raw.$id) {
        expect(ids.has(raw.$id)).toBe(false);
        ids.add(raw.$id);
      }
    }
    expect(Object.keys(ALL_SCHEMAS).length).toBe(SCHEMA_FILES.length);
  });

  it("compiles every record schema validator in Ajv without error", () => {
    const names = Object.keys(RECORD_SCHEMAS) as RecordSchemaName[];
    expect(names.length).toBe(8);
    for (const name of names) {
      const result = validateRecord(name, {});
      expect(result.valid).toBe(false);
    }
  });
});
