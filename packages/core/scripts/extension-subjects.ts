// Keeps the Chrome extension's bundled subjects (extension/src/data/subjects.json) in step with the
// site's (web/src/data/subjects.json). The extension's copy is a smaller projection: fewer fields per
// subject and a few chosen claims each. Refreshing keeps that choice (which subjects, which claims,
// which fields, in which order) and copies every kept value from the site's copy, so both come from
// the same dataset revision. Claims or subjects no longer on the site are dropped and reported.
import { readFileSync } from "node:fs";

type JsonObject = Record<string, unknown>;

export interface ExtensionRefresh {
  subjects: JsonObject[];
  dropped: { slug: string; claim_id?: string; reason: string }[];
}

function isPlainObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * The site's value laid out like the extension's: object keys in the extension's order first, then
 * keys new on the site in the site's order (shaped like a sibling), arrays element by element.
 */
function shapeLike(template: unknown, value: unknown): unknown {
  if (Array.isArray(value)) {
    const model = Array.isArray(template) ? template[0] : undefined;
    return value.map((item) => shapeLike(model, item));
  }
  if (!isPlainObject(value) || !isPlainObject(template)) return value;
  const sibling = Object.values(template)[0];
  const out: JsonObject = {};
  for (const key of Object.keys(template)) if (key in value) out[key] = shapeLike(template[key], value[key]);
  for (const key of Object.keys(value)) if (!(key in out)) out[key] = shapeLike(sibling, value[key]);
  return out;
}

function pick(template: JsonObject, source: JsonObject, what: string): JsonObject {
  const out: JsonObject = {};
  for (const key of Object.keys(template)) {
    if (key === "claims") continue;
    if (!(key in source)) throw new Error(what + " has no field " + JSON.stringify(key) + " on the site to copy");
    out[key] = shapeLike(template[key], source[key]);
  }
  return out;
}

export function refreshExtensionSubjects(extension: readonly JsonObject[], site: readonly JsonObject[]): ExtensionRefresh {
  const siteBySlug = new Map(site.map((subject) => [subject.slug as string, subject]));
  const dropped: ExtensionRefresh["dropped"] = [];
  const subjects: JsonObject[] = [];
  for (const kept of extension) {
    const slug = kept.slug as string;
    const fresh = siteBySlug.get(slug);
    if (!fresh) {
      dropped.push({ slug, reason: "subject no longer on the site" });
      continue;
    }
    const subject = pick(kept, fresh, "subject " + slug);
    if (Array.isArray(kept.claims)) {
      const siteClaims = new Map(((fresh.claims as JsonObject[] | undefined) ?? []).map((claim) => [claim.id as string, claim]));
      const claims: JsonObject[] = [];
      for (const claim of kept.claims as JsonObject[]) {
        const freshClaim = siteClaims.get(claim.id as string);
        if (!freshClaim) {
          dropped.push({ slug, claim_id: claim.id as string, reason: "claim no longer shown on the site" });
          continue;
        }
        claims.push(pick(claim, freshClaim, "claim " + String(claim.id)));
      }
      // Keep "claims" where it sat among the subject's keys.
      const ordered: JsonObject = {};
      for (const key of Object.keys(kept)) ordered[key] = key === "claims" ? claims : subject[key];
      subjects.push(ordered);
    } else {
      subjects.push(subject);
    }
  }
  return { subjects, dropped };
}

/** The extension file as written: two-space JSON with a trailing newline, as committed by the extension's author. */
export function formatExtensionSubjects(subjects: readonly JsonObject[]): string {
  return JSON.stringify(subjects, null, 2) + "\n";
}

export function readJsonArray(path: string): JsonObject[] {
  return JSON.parse(readFileSync(path, "utf8")) as JsonObject[];
}
