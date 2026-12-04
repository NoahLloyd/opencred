import { describe, expect, it } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { TaskError, buildTask, type Target, type TaskDeps } from "../src/tasks.js";
import type { ClaimContext, ClaimEvidence, ClaimPerson, DocumentContext, DocumentText, PersonDocuments } from "../src/types.js";

/**
 * Every step prompt has a section "The task" that lists what the task JSON carries. These tests
 * read that section from each prompt file and check the CLI's task has every field it lists, so a
 * prompt that promises a field the CLI does not send fails here.
 */
const promptsDir = resolve(dirname(fileURLToPath(import.meta.url)), "../../../agent/prompts");

const organisation: ClaimPerson = {
  id: "s_acme",
  slug: "acme-labs",
  name: "Acme Labs",
  kind: "organisation",
  role: "Research company",
  description: "Builds reactors.",
  aliases: ["Acme", "Acme Laboratories"],
  public_links: { website: "https://www.acme.example/", x_handle: "acmelabs", urls: ["https://blog.acme.example/"] },
};

const criteria = {
  id: "cr_1",
  claim_id: "c_1",
  grade_standards: { true: "t", mostly_true: "mt", mixed: "m", mostly_false: "mf", false: "f" },
  judge_at: "2026-01-01",
  evidence_needed: ["an independent report"],
  supersedes_criteria_id: null,
  submitted_at: "2026-11-01T00:00:00.000Z",
  summary: null,
};

const claimContext: ClaimContext = {
  generated_at: "2026-12-03T00:00:00.000Z",
  claim: {
    id: "c_1",
    person_id: "s_acme",
    document_id: "d_1",
    quote: "We will ship the reactor in 2025.",
    context: "",
    proposition: "Acme Labs ships its reactor by 2025-12-31.",
    claim_type: "promise",
    said_on: { date: "2023-03-01", precision: "day" },
    due_date: { date: "2025-12-31", precision: "day" },
    stated_probability: null,
    hedging: null,
    topic: "energy",
    intake_kind: "document_extraction",
  },
  person: organisation,
  document: { id: "d_1", url: "https://acme.example/roadmap", title: "Roadmap", publisher: "Acme Labs", published_at: { date: "2023-03-01", precision: "day" }, archive_status: "archived" },
  criteria: { ...criteria, accepted: true },
  criteria_history: [{ ...criteria, accepted: true, reviews: [] }],
  evidence_pool: { count: 1, urls: ["https://news.example/a"] },
  published: false,
};

const evidence: ClaimEvidence = {
  claim: claimContext.claim,
  criteria: { ...criteria, accepted: true },
  publication: { status: "unpublished" },
  evidence: [{ id: "e_1", claim_id: "c_1", url: "https://news.example/a", publisher: "News", published_at: { date: "2025-11-02", precision: "day" }, quote: "The reactor shipped.", note: "Shipped in November.", independence: "independent" }],
  counts: { pooled: 1, dropped_unverified: 0, notes_hidden: 0 },
};

const documentContext: DocumentContext = {
  document: { id: "d_1", url: "https://acme.example/roadmap", title: "Roadmap", publisher: "Acme Labs", published_at: { date: "2023-03-01", precision: "day" }, source_kind: "blog_post", forward_looking: true, archive_status: "archived", person_ids: ["s_acme"] },
  persons: [organisation],
  text_url: "/api/documents/d_1/text",
};

const personDocuments: PersonDocuments = { person: organisation, total: 1, documents: [documentContext.document] };

function deps(overrides: Partial<TaskDeps["api"]> = {}): TaskDeps {
  return {
    baseUrl: "https://opencred.ai",
    today: "2026-12-04",
    api: {
      claim: async () => claimContext,
      claimEvidence: async () => evidence,
      criteriaBy: async () => [],
      document: async () => documentContext,
      documentText: async (): Promise<DocumentText | null> => ({ text: "We will ship the reactor in 2025.", chars: 33, truncated: false, sha256: "0".repeat(64) }),
      personDocuments: async () => personDocuments,
      ...overrides,
    },
  };
}

const listedPerson = { person_id: "s_acme", slug: "acme-labs", name: "Acme Labs", documents: 1, suggested_sources: [{ rank: 1, year: 2021, forward_looking: false }, { rank: 2, year: null, forward_looking: true }] };
const listedDocument = { document_id: "d_1", url: "https://acme.example/roadmap", title: "Roadmap", person_ids: ["s_acme"], archive_status: "archived", full_extractors: 0, extractions_needed: 2, single_claim_submitted: false };

/** The target whose task each prompt file is given. */
const TARGETS: Record<string, Target> = {
  source: { step: "source", person: listedPerson },
  extraction: { step: "extraction", document: listedDocument },
  criteria: { step: "criteria", claim_id: "c_1" },
  criteria_review: { step: "criteria_review", claim_id: "c_1", criteria_id: "cr_1" },
  criteria_rubric_review: { step: "criteria_review", claim_id: "c_1", criteria_id: "cr_1" },
  research: { step: "research", claim_id: "c_1", criteria_id: "cr_1" },
  verdict: { step: "verdict", claim_id: "c_1", criteria_id: "cr_1" },
};

/**
 * What a prompt names in words rather than in backticks ("the person's name and kind", "the
 * document's URL, title, publisher and publication date"), as paths into the task.
 */
const NAMED_IN_WORDS: Record<string, string[]> = {
  source: ["person.name", "person.kind", "person.aliases", "person.public_links"],
  extraction: ["person.name", "person.kind", "person.aliases", "document.url", "document.title", "document.publisher", "document.published_at"],
  criteria: ["claim.id", "claim.person.name", "claim.person.kind", "claim.source_url"],
  criteria_review: ["claim.id", "claim.person.name", "claim.person.kind", "claim.source_url"],
  criteria_rubric_review: ["claim.id", "claim.person.name", "claim.person.kind", "claim.source_url"],
  research: ["claim.id", "claim.person.name", "claim.person.kind"],
  verdict: ["claim.id", "claim.person.name", "claim.person.kind"],
};

/** Fields a prompt lists for a kind of task the CLI never builds. */
const NOT_BUILT_BY_THE_CLI: Record<string, string[]> = {
  // The work list offers whole documents to extract; a single submitted statement comes through the site's own intake.
  extraction: ["statement"],
};

interface ListedField {
  /** Top-level task fields the bullet introduces (the backticked names before its colon). */
  names: string[];
  /** Backticked names in the bullet's description: fields of the value, when the value is an object or a list of objects. */
  nested: string[];
}

function listedFields(prompt: string): ListedField[] {
  const section = /\n## The task\n([\s\S]*?)(?=\n## |$)/.exec(prompt);
  if (!section) throw new Error("the prompt has no section \"The task\"");
  const fields: ListedField[] = [];
  for (const line of section[1]!.split("\n")) {
    const bullet = /^- (.+?): (.*)$/.exec(line);
    if (!bullet) continue;
    const backticked = (text: string) => [...text.matchAll(/`([^`]+)`/g)].map((match) => match[1]!);
    fields.push({ names: backticked(bullet[1]!), nested: backticked(bullet[2]!) });
  }
  return fields;
}

function at(value: unknown, path: string): unknown {
  return path.split(".").reduce<unknown>((current, key) => (typeof current === "object" && current !== null ? (current as Record<string, unknown>)[key] : undefined), value);
}

describe("the task JSON covers what each prompt's \"The task\" section lists", () => {
  const promptFiles = readdirSync(promptsDir).filter((name) => name.endsWith(".md"));

  it("has a target for every step prompt", () => {
    expect(promptFiles.map((name) => name.replace(/\.md$/, "")).sort()).toEqual(Object.keys(TARGETS).sort());
  });

  for (const [step, target] of Object.entries(TARGETS)) {
    it(step + ".md", async () => {
      const fields = listedFields(readFileSync(join(promptsDir, step + ".md"), "utf8"));
      expect(fields.length).toBeGreaterThan(1);
      const { task } = await buildTask(target, deps());
      const missing: string[] = [];
      for (const field of fields) {
        for (const name of field.names) {
          if (NOT_BUILT_BY_THE_CLI[step]?.includes(name)) continue;
          if (!(name in task)) missing.push(name);
        }
        const [only] = field.names;
        const value = field.names.length === 1 && only ? task[only] : undefined;
        const holder = Array.isArray(value) ? value[0] : value;
        if (typeof holder !== "object" || holder === null) continue;
        for (const name of field.nested) {
          if (!(name in (holder as Record<string, unknown>))) missing.push(only + "." + name);
        }
      }
      for (const path of NAMED_IN_WORDS[step] ?? []) {
        if (at(task, path) === undefined) missing.push(path);
      }
      expect(missing).toEqual([]);
      expect(task.today).toBe("2026-12-04");
    });
  }
});

describe("what the task says about the person and the document", () => {
  it("carries the subject's real kind, name and aliases into every step", async () => {
    for (const [step, target] of Object.entries(TARGETS)) {
      const { task } = await buildTask(target, deps());
      const person = (task.person ?? (task.claim as Record<string, unknown>).person) as Record<string, unknown>;
      expect([step, person.name, person.kind]).toEqual([step, "Acme Labs", "organisation"]);
    }
    const extraction = (await buildTask(TARGETS.extraction!, deps())).task as Record<string, any>;
    expect(extraction.person).toEqual({ id: "s_acme", name: "Acme Labs", kind: "organisation", aliases: ["Acme", "Acme Laboratories"], role: "Research company" });
    expect(extraction.document).toMatchObject({ publisher: "Acme Labs", published_at: { date: "2023-03-01", precision: "day" } });
  });

  it("gives the source step the person's existing sources and the gaps to fill", async () => {
    const { task, tools } = await buildTask(TARGETS.source!, deps());
    expect(tools).toBe("web");
    expect(task.existing_sources).toEqual(["https://acme.example/roadmap"]);
    expect(task.suggested_gaps).toEqual(["a document from 2021", "a forward-looking document (a promise, prediction, plan or target)"]);
    expect(task.new_person).toBe(false);
    expect((task.person as Record<string, unknown>).record_url).toBe("https://opencred.ai/api/subjects/acme-labs");
  });

  it("never names a person by a record id: without the person's record no task is built", async () => {
    const noPerson = deps({
      claim: async () => ({ ...claimContext, person: null }),
      document: async () => ({ ...documentContext, persons: [] }),
      personDocuments: async () => ({ ...personDocuments, person: null as unknown as ClaimPerson }),
    });
    for (const [step, target] of Object.entries(TARGETS)) {
      const attempt = buildTask(target, noPerson);
      await expect(attempt).rejects.toBeInstanceOf(TaskError);
      await expect(attempt).rejects.toThrow("s_acme");
      expect(step).toBeTruthy();
    }
    for (const target of Object.values(TARGETS)) {
      const text = JSON.stringify((await buildTask(target, deps())).task);
      expect(text).not.toMatch(/"name":\s*"s_/);
    }
  });

  it("hands extraction opencred's archived text and takes the web away, or leaves the web on when there is no whole text", async () => {
    const whole = await buildTask(TARGETS.extraction!, deps());
    expect(whole.tools).toBe("none");
    expect(whole.task.document_text).toBe("We will ship the reactor in 2025.");
    expect(whole.task.document_text_note).toBeUndefined();

    const pending = await buildTask(TARGETS.extraction!, deps({ documentText: async () => null }));
    expect(pending.tools).toBe("web");
    expect("document_text" in pending.task).toBe(false);

    const long = await buildTask(TARGETS.extraction!, deps({ documentText: async () => ({ text: "We will ship", chars: 33, truncated: true, sha256: null }) }));
    expect(long.tools).toBe("web");
    expect(long.task.document_text).toBe("We will ship");
    expect(long.task.document_text_note).toContain("first 12 of 33 characters");
  });

  it("gives the steps that must not look anything up no tools", async () => {
    const tools = Object.fromEntries(await Promise.all(Object.entries(TARGETS).map(async ([step, target]) => [step, (await buildTask(target, deps())).tools])));
    expect(tools).toEqual({ source: "web", extraction: "none", criteria: "none", criteria_review: "none", criteria_rubric_review: "none", research: "web", verdict: "none" });
  });
});
