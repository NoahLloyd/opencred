import type { AgentTools } from "./agents.js";
import type { OpencredApi } from "./api.js";
import type { ClaimContext, ClaimEvidence, ClaimPerson, CriteriaHistoryEntry, CriteriaView, WorkDocument, WorkPerson } from "./types.js";

/** A unit of open work the contributor has picked: what the step is about, and its ids. */
export type Target =
  | { step: "source"; person: WorkPerson }
  | { step: "extraction"; document: WorkDocument }
  /** `supersedes`: the criteria a reviewer turned back, which the new version must supersede. */
  | { step: "criteria"; claim_id: string; supersedes?: string }
  | { step: "criteria_review"; claim_id: string; criteria_id: string }
  | { step: "research"; claim_id: string; criteria_id: string }
  | { step: "verdict"; claim_id: string; criteria_id: string };

export interface BuiltTask {
  /** One line naming what the agent is working on, for the CLI's own output. */
  title: string;
  /** The JSON object appended to the step's prompt file. */
  task: Record<string, unknown>;
  /**
   * The tools the agent needs for this task: the web for finding sources, researching, and reading
   * a document opencred holds no text for; none where the prompt forbids looking anything up or
   * the task already carries the text to quote from.
   */
  tools: AgentTools;
}

export interface TaskDeps {
  api: Pick<OpencredApi, "claim" | "claimEvidence" | "criteriaBy" | "document" | "documentText" | "personDocuments">;
  /**
   * The account the work will be submitted under. Criteria are reviewed by an account other than
   * their author's and once per account, so a review task is not built for criteria this account
   * wrote or already reviewed: the agent would run for a contribution the site does not count.
   */
  contributor?: string;
  /** The API's base URL, for links to public records. */
  baseUrl: string;
  /** Today's date, YYYY-MM-DD, as the prompts expect it. */
  today: string;
}

/** A task cannot be built from what the API returned. Nothing is guessed to fill the gap. */
export class TaskError extends Error {}

/**
 * The person a step is about, as the prompts expect them: a name and whether they are a person or
 * an organisation (the prompts have different speaker rules for each). A record id is never used as
 * a name: when the API does not return the person, the task cannot be built.
 */
function requirePerson(person: ClaimPerson | null | undefined, personId: string, what: string): ClaimPerson {
  if (!person || !person.name) throw new TaskError("the API returned no record for " + personId + ", the person " + what + "; a task cannot name them, so none was built");
  return person;
}

/** The claim fields every claim step's prompt expects, assembled from the claim's public context. */
function claimForPrompt(context: ClaimContext) {
  const { claim, document } = context;
  const person = requirePerson(context.person, claim.person_id, "claim " + claim.id + " is by");
  return {
    id: claim.id,
    person: { name: person.name, kind: person.kind },
    quote: claim.quote,
    proposition: claim.proposition,
    claim_type: claim.claim_type,
    said_on: claim.said_on,
    due_date: claim.due_date,
    stated_probability: claim.stated_probability,
    hedging: claim.hedging,
    source_url: document?.url ?? null,
    topic: claim.topic,
    intake_kind: claim.intake_kind,
  };
}

function criteriaForPrompt(criteria: CriteriaView) {
  return {
    id: criteria.id,
    grade_standards: criteria.grade_standards,
    judge_at: criteria.judge_at,
    evidence_needed: criteria.evidence_needed,
    supersedes_criteria_id: criteria.supersedes_criteria_id,
    summary: criteria.summary,
  };
}

/** Sites that belong to the person or the organisation they speak for, which research must avoid. */
function personDomains(context: ClaimContext): string[] {
  const links = context.person?.public_links;
  if (!links) return [];
  const urls = [links.website, links.wikipedia_url, ...(links.urls ?? [])].filter((url): url is string => typeof url === "string");
  const domains = new Set<string>();
  for (const url of urls) {
    try {
      domains.add(new URL(url).hostname.replace(/^www\./, ""));
    } catch {
      continue;
    }
  }
  return [...domains];
}

/**
 * Builds the task JSON each step's prompt expects. Prompt field lists live in `agent/prompts/*.md`
 * under "The task" (tests/tasks.test.ts checks every listed field is here); everything is either
 * what the API published or something opencred knows about the record, never a guess.
 */
export async function buildTask(target: Target, deps: TaskDeps): Promise<BuiltTask> {
  switch (target.step) {
    case "source": {
      const listed = target.person;
      const { person: record, documents, total } = await deps.api.personDocuments(listed.person_id);
      const person = requirePerson(record, listed.person_id, "this source task is for");
      const existing = [...new Set(documents.map((document) => document.url))];
      return {
        title: person.name + " (" + total + " documents)",
        tools: "web",
        task: {
          person_id: person.id,
          person: {
            id: person.id,
            name: person.name,
            kind: person.kind,
            aliases: person.aliases,
            role: person.role,
            description: person.description,
            public_links: person.public_links,
            record_url: deps.baseUrl.replace(/\/+$/, "") + "/api/subjects/" + person.slug,
          },
          new_person: false,
          existing_sources: existing,
          ...(total > documents.length
            ? { existing_sources_note: "The list holds the " + documents.length + " most recent of " + total + " documents. Resubmitting a page opencred already holds links it to the person instead of adding a second copy." }
            : {}),
          suggested_gaps: listed.suggested_sources.map((suggestion) =>
            suggestion.year === null
              ? "a forward-looking document (a promise, prediction, plan or target)"
              : (suggestion.forward_looking ? "a forward-looking document from " : "a document from ") + suggestion.year
          ),
          today: deps.today,
        },
      };
    }
    case "extraction": {
      const listed = target.document;
      const personId = listed.person_ids[0];
      if (!personId) throw new TaskError("document " + listed.document_id + " names no tracked person to extract claims for");
      const [context, text] = await Promise.all([deps.api.document(listed.document_id), deps.api.documentText(listed.document_id)]);
      const person = requirePerson(context.persons.find((candidate) => candidate.id === personId), personId, "document " + listed.document_id + " is listed under");
      const { document } = context;
      const whole = text !== null && !text.truncated;
      return {
        title: document.title + " (" + document.url + ")",
        tools: whole ? "none" : "web",
        task: {
          person_id: person.id,
          person: { id: person.id, name: person.name, kind: person.kind, aliases: person.aliases, role: person.role },
          document_id: document.id,
          document: {
            id: document.id,
            url: document.url,
            title: document.title,
            publisher: document.publisher,
            published_at: document.published_at,
            archive_status: document.archive_status,
          },
          ...(text === null
            ? {}
            : {
                document_text: text.text,
                ...(text.truncated
                  ? { document_text_note: "This is the first " + text.text.length + " of " + text.chars + " characters of opencred's archived text. Quote from it where you can; fetch the page's raw text for the rest." }
                  : {}),
              }),
          intake_kind: "document_extraction",
          today: deps.today,
        },
      };
    }
    case "criteria": {
      const context = await deps.api.claim(target.claim_id);
      const history = context.criteria_history;
      // The criteria the new version replaces: the ones the work list says were turned back, else
      // the claim's latest criteria if they were never accepted.
      const latest = history[history.length - 1];
      const superseded = target.supersedes ? history.find((entry) => entry.id === target.supersedes) : latest && !latest.accepted ? latest : undefined;
      if (target.supersedes && !superseded) throw new TaskError("criteria " + target.supersedes + ", which a reviewer turned back, are not in the history of claim " + target.claim_id);
      return {
        title: context.claim.proposition || context.claim.quote,
        tools: "none",
        task: {
          claim: claimForPrompt(context),
          superseded_criteria: superseded ? criteriaForPrompt(superseded) : null,
          reviews: superseded ? superseded.reviews : [],
          today: deps.today,
        },
      };
    }
    case "criteria_review": {
      const context = await deps.api.claim(target.claim_id);
      const proposed = context.criteria_history.find((entry) => entry.id === target.criteria_id) ?? context.criteria;
      if (!proposed) throw new TaskError("criteria " + target.criteria_id + " is neither current nor in the history of claim " + target.claim_id);
      const earlier: CriteriaHistoryEntry["reviews"] = "reviews" in proposed ? (proposed as CriteriaHistoryEntry).reviews : [];
      if (deps.contributor) {
        if (earlier.some((review) => review.reviewer === deps.contributor)) {
          throw new TaskError(deps.contributor + " already reviewed criteria " + proposed.id + " for claim " + target.claim_id + "; pick another item");
        }
        // The claim's public context does not say who wrote criteria; the contributions list does.
        // A criteria record carries its contribution's submission time, which identifies it.
        const own = await deps.api.criteriaBy(deps.contributor, target.claim_id);
        if (own.some((stored) => stored.contribution.submitted_at === proposed.submitted_at)) {
          throw new TaskError("criteria " + proposed.id + " for claim " + target.claim_id + " were written by " + deps.contributor + "; criteria are reviewed by another account, so pick another item");
        }
      }
      return {
        title: context.claim.proposition || context.claim.quote,
        tools: "none",
        task: {
          claim: claimForPrompt(context),
          criteria: criteriaForPrompt(proposed),
          reviews: earlier,
          today: deps.today,
        },
      };
    }
    case "research": {
      const context = await deps.api.claim(target.claim_id);
      const criteria = context.criteria_history.find((entry) => entry.id === target.criteria_id) ?? context.criteria;
      if (!criteria) throw new TaskError("claim " + target.claim_id + " has no criteria " + target.criteria_id + " to research against");
      return {
        title: context.claim.proposition || context.claim.quote,
        tools: "web",
        task: {
          claim: claimForPrompt(context),
          criteria: criteriaForPrompt(criteria),
          person_domains: personDomains(context),
          pooled_urls: context.evidence_pool.urls,
          today: deps.today,
        },
      };
    }
    case "verdict": {
      const [context, evidence] = await Promise.all([deps.api.claim(target.claim_id), deps.api.claimEvidence(target.claim_id)]);
      const criteria = context.criteria_history.find((entry) => entry.id === target.criteria_id) ?? context.criteria;
      if (!criteria) throw new TaskError("claim " + target.claim_id + " has no criteria " + target.criteria_id + " to judge against");
      const person = requirePerson(context.person, context.claim.person_id, "claim " + context.claim.id + " is by");
      return {
        title: context.claim.proposition || context.claim.quote,
        tools: "none",
        task: {
          claim: {
            id: context.claim.id,
            person: { name: person.name, kind: person.kind },
            quote: context.claim.quote,
            proposition: context.claim.proposition,
            claim_type: context.claim.claim_type,
            said_on: context.claim.said_on,
            due_date: context.claim.due_date,
            stated_probability: context.claim.stated_probability,
            hedging: context.claim.hedging,
          },
          criteria: criteriaForPrompt(criteria),
          evidence: evidenceItems(evidence),
          today: deps.today,
        },
      };
    }
  }
}

/** The pooled evidence as a judge sees it: hidden notes stay null and say why. */
function evidenceItems(evidence: ClaimEvidence) {
  return evidence.evidence.map((item) => ({
    id: item.id,
    url: item.url,
    title: item.title ?? null,
    publisher: item.publisher,
    published_at: item.published_at,
    independence: item.independence,
    quote: item.quote,
    note: item.note,
    note_hidden: item.note_hidden === true,
    note_hidden_note: item.note_hidden ? "Withheld: the note stated figures its quote does not contain." : null,
  }));
}

/**
 * Forces the ids opencred already knows onto the agent's payload: the claim and criteria a step was
 * opened for, and the person or document an extraction belongs to. An agent that restated one of
 * them differently is corrected, and the correction is reported rather than silently applied.
 */
export function pinIds(target: Target, payload: Record<string, unknown>): string[] {
  const notes: string[] = [];
  const set = (field: string, value: string) => {
    const existing = payload[field];
    if (existing === undefined || existing === null || existing === "") {
      payload[field] = value;
      return;
    }
    if (existing !== value) {
      notes.push("replaced " + field + " " + JSON.stringify(existing) + " with " + JSON.stringify(value) + " from the task");
      payload[field] = value;
    }
  };
  switch (target.step) {
    case "source":
      set("person_id", target.person.person_id);
      break;
    case "extraction":
      set("person_id", target.document.person_ids[0] ?? "");
      set("document_id", target.document.document_id);
      if (payload.document_url === undefined) payload.document_url = target.document.url;
      set("intake_kind", "document_extraction");
      break;
    case "criteria":
      set("claim_id", target.claim_id);
      // New criteria for a claim whose criteria were turned back must name the version they replace.
      if (target.supersedes) set("supersedes_criteria_id", target.supersedes);
      break;
    case "criteria_review":
      set("claim_id", target.claim_id);
      set("criteria_id", target.criteria_id);
      break;
    case "research":
      set("claim_id", target.claim_id);
      set("criteria_id", target.criteria_id);
      break;
    case "verdict":
      set("claim_id", target.claim_id);
      set("criteria_id", target.criteria_id);
      break;
  }
  return notes;
}
