import { readdirSync, readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

interface JsonSchema {
  $schema?: string;
  $id?: string;
  $ref?: string;
  $defs?: Record<string, JsonSchema>;
  title?: string;
  description?: string;
  type?: string | string[];
  const?: unknown;
  enum?: unknown[];
  oneOf?: JsonSchema[];
  anyOf?: JsonSchema[];
  allOf?: JsonSchema[];
  properties?: Record<string, JsonSchema>;
  required?: string[];
  additionalProperties?: boolean | JsonSchema;
  unevaluatedProperties?: boolean | JsonSchema;
  items?: boolean | JsonSchema;
  prefixItems?: JsonSchema[];
  if?: JsonSchema;
  then?: JsonSchema;
  else?: JsonSchema;
  pattern?: string;
  format?: string;
  minLength?: number;
  maxLength?: number;
  minimum?: number;
  maximum?: number;
  minItems?: number;
  maxItems?: number;
}

export const SCHEMA_FILES = [
  "common.schema.json",
  "person.schema.json",
  "document.schema.json",
  "claim.schema.json",
  "criteria.schema.json",
  "evidence-item.schema.json",
  "verdict.schema.json",
  "contribution.schema.json",
  "verdict-change.schema.json",
] as const;

const IDENTIFIER_RE = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

function formatKey(key: string): string {
  return IDENTIFIER_RE.test(key) ? key : JSON.stringify(key);
}

function formatLiteral(value: unknown): string {
  if (value === null) return "null";
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return JSON.stringify(value);
  }
  throw new Error(`Unsupported literal value in schema: ${JSON.stringify(value)}`);
}

function formatJsDoc(description: string | undefined, indent: string): string {
  if (!description) return "";
  const cleaned = description.replace(/\*\//g, "*\\/");
  return `${indent}/** ${cleaned} */\n`;
}

function needsParensForArray(tsType: string): boolean {
  return tsType.includes(" | ") || tsType.includes(" & ");
}

function resolveRef(ref: string, rootTitles: Map<string, string>): string {
  const hashIndex = ref.indexOf("#");
  if (hashIndex !== -1) {
    const pointer = ref.slice(hashIndex + 1);
    const match = /^\/\$defs\/([A-Za-z0-9_]+)$/.exec(pointer);
    if (!match?.[1]) {
      throw new Error(`Unsupported $ref pointer: ${ref}`);
    }
    return match[1];
  }
  const fileName = ref.replace(/^\.\//, "");
  const title = rootTitles.get(fileName);
  if (!title) {
    throw new Error(`Unable to resolve root $ref: ${ref}`);
  }
  return title;
}

function compileObjectProperties(
  schema: JsonSchema,
  rootTitles: Map<string, string>,
  indent: string
): string {
  const props = schema.properties ?? {};
  const required = new Set(schema.required ?? []);
  const lines: string[] = ["{"];
  const propIndent = `${indent}  `;

  for (const [key, propSchema] of Object.entries(props)) {
    const doc = formatJsDoc(propSchema.description, propIndent);
    const opt = required.has(key) ? "" : "?";
    const compiled = compileType(propSchema, rootTitles, propIndent);
    lines.push(`${doc}${propIndent}${formatKey(key)}${opt}: ${compiled};`);
  }

  if (schema.additionalProperties === true) {
    lines.push(`${propIndent}[key: string]: unknown;`);
  } else if (schema.additionalProperties && typeof schema.additionalProperties === "object") {
    const addType = compileType(schema.additionalProperties, rootTitles, propIndent);
    lines.push(`${propIndent}[key: string]: ${addType};`);
  }

  lines.push(`${indent}}`);
  return lines.join("\n");
}

function compileSinglePrimitive(
  typeName: string,
  schema: JsonSchema,
  rootTitles: Map<string, string>,
  indent: string
): string {
  switch (typeName) {
    case "string":
      return "string";
    case "number":
    case "integer":
      return "number";
    case "boolean":
      return "boolean";
    case "null":
      return "null";
    case "array": {
      if (schema.prefixItems && schema.prefixItems.length > 0) {
        const tupleMembers = schema.prefixItems.map((item) => compileType(item, rootTitles, indent));
        return `[${tupleMembers.join(", ")}]`;
      }
      if (schema.items && typeof schema.items === "object") {
        const itemType = compileType(schema.items, rootTitles, indent);
        return needsParensForArray(itemType) ? `(${itemType})[]` : `${itemType}[]`;
      }
      return "unknown[]";
    }
    case "object":
      return compileObjectProperties(schema, rootTitles, indent);
    default:
      throw new Error(`Unsupported JSON Schema type: ${typeName}`);
  }
}

function compileType(schema: JsonSchema, rootTitles: Map<string, string>, indent: string): string {
  if (schema.$ref) {
    return resolveRef(schema.$ref, rootTitles);
  }
  if ("const" in schema) {
    return formatLiteral(schema.const);
  }
  if (schema.enum) {
    return schema.enum.map(formatLiteral).join(" | ");
  }
  if (schema.oneOf && schema.oneOf.length > 0) {
    return schema.oneOf.map((branch) => compileType(branch, rootTitles, indent)).join(" | ");
  }
  if (schema.anyOf && schema.anyOf.length > 0) {
    return schema.anyOf.map((branch) => compileType(branch, rootTitles, indent)).join(" | ");
  }
  if (schema.allOf && schema.allOf.length > 0) {
    return schema.allOf.map((branch) => compileType(branch, rootTitles, indent)).join(" & ");
  }
  if (Array.isArray(schema.type)) {
    return schema.type
      .map((t) => compileSinglePrimitive(t, schema, rootTitles, indent))
      .join(" | ");
  }
  if (typeof schema.type === "string") {
    return compileSinglePrimitive(schema.type, schema, rootTitles, indent);
  }
  throw new Error(`Cannot compile schema node without type/$ref/const/enum/combinator: ${JSON.stringify(schema)}`);
}

function emitNamedDeclaration(
  name: string,
  schema: JsonSchema,
  rootTitles: Map<string, string>
): string {
  const doc = formatJsDoc(schema.description, "");
  const isPlainObject =
    schema.type === "object" &&
    !schema.$ref &&
    !schema.oneOf &&
    !schema.anyOf &&
    !schema.allOf &&
    !schema.enum &&
    !("const" in schema);

  if (isPlainObject) {
    const body = compileObjectProperties(schema, rootTitles, "");
    return `${doc}export interface ${name} ${body}`;
  }

  const compiled = compileType(schema, rootTitles, "");
  return `${doc}export type ${name} = ${compiled};`;
}

export function generateTypesSource(schemasDir?: string): string {
  const scriptDir = dirname(fileURLToPath(import.meta.url));
  const resolvedSchemasDir = schemasDir ? resolve(schemasDir) : resolve(scriptDir, "../schemas");

  const actualFiles = readdirSync(resolvedSchemasDir)
    .filter((f) => f.endsWith(".schema.json"))
    .sort();
  const expectedFiles = [...SCHEMA_FILES].sort();
  if (JSON.stringify(actualFiles) !== JSON.stringify(expectedFiles)) {
    throw new Error(
      `Schema file list mismatch. Expected [${expectedFiles.join(", ")}], found [${actualFiles.join(", ")}]`
    );
  }

  const loaded = new Map<string, JsonSchema>();
  const rootTitles = new Map<string, string>();

  for (const file of SCHEMA_FILES) {
    const raw = readFileSync(join(resolvedSchemasDir, file), "utf8");
    const parsed = JSON.parse(raw) as JsonSchema;
    loaded.set(file, parsed);
    if (parsed.title) {
      rootTitles.set(file, parsed.title);
    }
  }

  const declarations: string[] = [
    "// AUTO-GENERATED FILE — DO NOT EDIT DIRECTLY.",
    "// Generated from packages/core/schemas/*.schema.json via `bun run generate:types`.",
    "",
  ];

  const emittedNames = new Set<string>();
  const pushDecl = (name: string, schema: JsonSchema) => {
    if (emittedNames.has(name)) {
      throw new Error(`Duplicate generated type name: ${name}`);
    }
    emittedNames.add(name);
    declarations.push(emitNamedDeclaration(name, schema, rootTitles));
    declarations.push("");
  };

  for (const file of SCHEMA_FILES) {
    const schema = loaded.get(file);
    if (!schema) continue;

    if (schema.$defs) {
      for (const [defName, defSchema] of Object.entries(schema.$defs)) {
        pushDecl(defName, defSchema);
      }
    }

    if (file !== "common.schema.json") {
      if (!schema.title) {
        throw new Error(`Record schema ${file} is missing a top-level 'title'`);
      }
      pushDecl(schema.title, schema);
    }
  }

  return declarations.join("\n");
}

if (import.meta.main) {
  const scriptDir = dirname(fileURLToPath(import.meta.url));
  const outPath = resolve(scriptDir, "../src/generated/types.ts");
  const source = generateTypesSource();
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, source, "utf8");
  console.log(`Generated ${outPath}`);
}
