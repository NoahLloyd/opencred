import type { OpencredApi } from "./api.js";
import type { ClaimContext, ClaimEvidence, CriteriaView, WorkDocument, WorkPerson } from "./types.js";

/** A unit of open work the contributor has picked: what the step is about, and its ids. */
export type Target =
  | { step: "source"; person: WorkPerson }
  | { step: "extraction"; document: WorkDocument }
  | { step: "criteria"; claim_id: string }
  | { step: "criteria_review"; claim_id: string; criteria_id: string }
  | { step: "research"; claim_id: string; criteria_id: string }
  | { step: "verdict"; claim_id: string; criteria_id: string };

export interface BuiltTask {
  /** One line naming what the agent is working on, for the CLI's own output. */
  title: string;
  /** The JSON object appended to the step's prompt file. */
  task: Record<string, unknown>;
}

export interface TaskDeps {
  api: OpencredApi;
  /** The API's base URL, for links to public records. */
  baseUrl: string;
  /** Today's date, YYYY-MM-DD, as the prompts expect it. */
  today: string;
  /** People the site's public index knows, for steps whose API records name them only by id. */
  people: Map<string, { name: string; slug: string; role?: string | null }>;
}

function personName(deps: TaskDeps, personId: string): string {
  return deps.people.get(personId)?.name ?? personId;
}

/** The claim fields every claim step's prompt expects, assembled from the claim's public context. */
function claimForPrompt(context: ClaimContext) {
  const { claim, person, document } = context;
  return {
    id: claim.id,
    person: { name: person?.name ?? claim.person_id, kind: person?.kind ?? "person" },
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
 * under "The task"; everything here is either what the API published or something opencred knows
 * about the record, never a guess about the content.
 */
export async function buildTask(target: Target, deps: TaskDeps): Promise<BuiltTask> {
  switch (target.step) {
    case "source": {
      const person = target.person;
      return {
        title: person.name + " (" + person.documents + " documents)",
        task: {
          person_id: person.person_id,
          person: {
            id: person.person_id,
            name: person.name,
            slug: person.slug,
            record_url: deps.baseUrl.replace(/\/+$/, "") + "/api/subjects/" + person.slug,
          },
          new_person: false,
          existing_sources: [],
          existing_sources_note:
            "The API does not list this person's existing source URLs here. Resubmitting a page opencred already holds is not wasted: it links the page to the person instead of adding a second copy.",
          suggested_gaps: person.suggested_sources.map((suggestion) =>
            suggestion.year === null
              ? "a forward-looking document (a promise, prediction, plan or target)"
              : "a document from " + suggestion.year
          ),
          today: deps.today,
        },
      };
    }
    case "extraction": {
      const document = target.document;
      const personId = document.person_ids[0] ?? "";
      return {
        title: document.title + " (" + document.url + ")",
        task: {
          person_id: personId,
          person: { id: personId, name: personName(deps, personId), kind: "person", aliases: [] },
          document_id: document.document_id,
          document: {
            id: document.document_id,
            url: document.url,
            title: document.title,
            publisher: null,
            published_at: null,
            archive_status: document.archive_status,
          },
          intake_kind: "document_extraction",
          today: deps.today,
        },
      };
    }
    case "criteria": {
      const context = await deps.api.claim(target.claim_id);
      const history = context.criteria_history;
      const latest = history[history.length - 1];
      return {
        title: context.claim.proposition || context.claim.quote,
        task: {
          claim: claimForPrompt(context),
          superseded_criteria: latest && !latest.accepted ? criteriaForPrompt(latest) : null,
          reviews: latest && !latest.accepted ? latest.reviews : [],
          today: deps.today,
        },
      };
    }
    case "criteria_review": {
      const context = await deps.api.claim(target.claim_id);
      const proposed = context.criteria_history.find((entry) => entry.id === target.criteria_id) ?? context.criteria;
      if (!proposed) throw new Error("criteria " + target.criteria_id + " is neither current nor in the history of claim " + target.claim_id);
      return {
        title: context.claim.proposition || context.claim.quote,
        task: {
          claim: claimForPrompt(context),
          criteria: criteriaForPrompt(proposed),
          reviews: "reviews" in proposed ? proposed.reviews : [],
          today: deps.today,
        },
      };
    }
    case "research": {
      const context = await deps.api.claim(target.claim_id);
      const criteria = context.criteria_history.find((entry) => entry.id === target.criteria_id) ?? context.criteria;
      if (!criteria) throw new Error("claim " + target.claim_id + " has no criteria " + target.criteria_id + " to research against");
      return {
        title: context.claim.proposition || context.claim.quote,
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
      if (!criteria) throw new Error("claim " + target.claim_id + " has no criteria " + target.criteria_id + " to judge against");
      return {
        title: context.claim.proposition || context.claim.quote,
        task: {
          claim: {
            id: context.claim.id,
            person: { name: context.person?.name ?? context.claim.person_id, kind: context.person?.kind ?? "person" },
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
