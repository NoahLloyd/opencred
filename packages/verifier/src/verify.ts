import {
  checkCriteriaBeforeEvidence,
  checkFigures,
  checkJudgeIndependence,
  modelFamilyOf,
  checkQuote,
  normalizeCandidateQuote,
  CRITERIA_REVIEWER_SLOTS,
  prepareQuoteCheckPage,
  QUOTE_CHECKER_VERSION,
  validateContribution,
  type Claim,
  type Contribution,
  type ContributionCheckResults,
  type Criteria,
  type CriteriaReviewerSlot,
  type Document,
  type FigureCheckResult,
  type QuoteCheckBudget,
  type QuoteCheckPage,
  type QuoteCheckResult,
} from "@opencred/core";
import type { ArchivedPage, PageArchiver } from "./archiver.js";
import { systemClock, type VerifierClock } from "./clock.js";
import type { ArchiveStore } from "./store.js";

/** Pages of one contribution fetched at the same time; the rest wait their turn. */
export const DEFAULT_ARCHIVE_CONCURRENCY = 4;

/**
 * Largest contribution checked, in characters of its JSON. A contribution within the schema's own
 * limits is far smaller unless nearly every text in it is at its maximum length; anything larger
 * fails the schema check without being validated.
 */
export const MAX_CONTRIBUTION_CHARS = 1_000_000;

/**
 * Quote-by-page comparisons all the quotes of one contribution may spend on the diagnostic closest
 * match of quotes that did not verify (see QuoteCheckBudget). Once it is used up, further unverified
 * quotes get no closest-match figure. Whether a quote verifies never depends on it.
 */
export const QUOTE_CHECK_FUZZY_CELLS_PER_CONTRIBUTION = 400_000_000;

/**
 * Character comparisons all the quotes of one contribution may spend searching across line-break
 * hyphens (see QuoteCheckBudget). Four hundred quotes that are not on a 5 MB page of ordinary
 * hyphenated text use about this much; a page built to make the search slow uses it up, and its
 * remaining quotes are then unverified unless they are on the page exactly as written.
 */
export const QUOTE_CHECK_HYPHEN_STEPS_PER_CONTRIBUTION = 200_000_000;

/** The records the checks read. The production implementation is chosen with the contribution API (5.1). */
export interface VerifierRecords {
  getDocument(id: string): Promise<Document | null>;
  getClaim(id: string): Promise<Claim | null>;
  /** Every criteria record for the claim, superseded ones included. */
  listCriteriaForClaim(claimId: string): Promise<Criteria[]>;
  /** At least every extraction of the claim's document and every research contribution for the claim. */
  listContributionsForClaim(claim: Claim): Promise<Contribution[]>;
}

/** VerifierRecords over arrays held in memory; for tests and scripts. */
export class InMemoryVerifierRecords implements VerifierRecords {
  constructor(
    private readonly data: {
      documents?: readonly Document[];
      claims?: readonly Claim[];
      criteria?: readonly Criteria[];
      contributions?: readonly Contribution[];
    } = {},
  ) {}

  async getDocument(id: string): Promise<Document | null> {
    return this.data.documents?.find((d) => d.id === id) ?? null;
  }

  async getClaim(id: string): Promise<Claim | null> {
    return this.data.claims?.find((c) => c.id === id) ?? null;
  }

  async listCriteriaForClaim(claimId: string): Promise<Criteria[]> {
    return (this.data.criteria ?? []).filter((c) => c.claim_id === claimId);
  }

  async listContributionsForClaim(claim: Claim): Promise<Contribution[]> {
    return (this.data.contributions ?? []).filter(
      (c) =>
        (c.kind === "extraction" && c.payload.document_id === claim.document_id) ||
        (c.kind === "research" && c.payload.claim_id === claim.id),
    );
  }
}

/** The quote field one quote_checks entry refers to, and the archived text it was checked against. */
export interface QuoteCheckTarget {
  /** JSON path of the quote in the contribution, e.g. "payload.evidence[2].quote". */
  path: string;
  url: string | null;
  /** Archive record of the text used; null when the text came from a stored Document or could not be archived. */
  archive_record_id: string | null;
  text_sha256: string | null;
}

export interface ContributionVerification {
  check_results: ContributionCheckResults;
  /** The contribution with check_results replaced by these results; null when it failed the schema check. */
  contribution: Contribution | null;
  /** One entry per check_results.quote_checks entry, in the same order. */
  quote_targets: QuoteCheckTarget[];
  /** Pages archived or reused for this contribution; their snapshot promises settle when Wayback answers. */
  archives: ArchivedPage[];
}

export interface ContributionVerifierOptions {
  archiver: PageArchiver;
  /** Store holding archived text, read for documents opencred has already archived. */
  store: ArchiveStore;
  records: VerifierRecords;
  clock?: VerifierClock;
  /** The reviewer slots criteria must pass; defaults to the method's (CRITERIA_REVIEWER_SLOTS). */
  criteriaReviewerSlots?: readonly CriteriaReviewerSlot[];
  /** Pages of one contribution fetched at the same time; defaults to DEFAULT_ARCHIVE_CONCURRENCY. */
  archiveConcurrency?: number;
}

type PageText =
  | { ok: true; url: string; text: QuoteCheckPage; archiveRecordId: string | null; sha256: string }
  | { ok: false; url: string | null; error: string };

interface QuoteItem {
  path: string;
  quote: string;
  page: Promise<PageText>;
}

const PLACEHOLDER_CHECK_RESULTS: ContributionCheckResults = { status: "skipped" };

/** Runs at most max tasks at once; the rest start, in order, as earlier ones finish. */
function limiter(max: number): <T>(task: () => Promise<T>) => Promise<T> {
  let active = 0;
  const waiting: (() => void)[] = [];
  return async <T>(task: () => Promise<T>): Promise<T> => {
    // A finishing task hands its place straight to the next waiting one, so active never exceeds max.
    if (active >= max) await new Promise<void>((resolve) => waiting.push(resolve));
    else active++;
    try {
      return await task();
    } finally {
      const next = waiting.shift();
      if (next) next();
      else active--;
    }
  };
}

/** The URL without its fragment, which never reaches the server: URLs with the same key are one page. */
function pageKey(url: string): string {
  try {
    const parsed = new URL(url);
    parsed.hash = "";
    return parsed.href;
  } catch {
    return url;
  }
}

/** Length of the value as JSON, or null when it cannot be written as JSON. */
function jsonLength(value: unknown): number | null {
  try {
    return JSON.stringify(value)?.length ?? null;
  } catch {
    return null;
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Runs opencred's mechanical checks on one submitted contribution:
 *
 * - schema: the contribution must match the Contribution schema, which limits how many items it may
 *   carry and how long its texts may be, and be at most MAX_CONTRIBUTION_CHARS of JSON; any
 *   check_results it carries are ignored and replaced.
 * - quote check: every quote (a source's sample_quote, an extracted claim's quote, an evidence quote)
 *   is checked word for word against opencred's own archived text of its page, never text the
 *   contributor supplied. Claims are checked against the stored Document text when opencred holds it,
 *   otherwise against a fresh archive of the Document's URL (or document_url for a new document).
 *   quote_checks is in the order of the quotes in the payload; an unverified quote drops its item.
 *   Each page is fetched once per contribution however many items cite it (URLs that differ only in
 *   their fragment are one page), at most archiveConcurrency pages at a time. The work the quotes of
 *   one contribution may cost is bounded: the closest-match figure of unverified quotes shares one
 *   allowance (QUOTE_CHECK_FUZZY_CELLS_PER_CONTRIBUTION), and so does the search across line-break
 *   hyphens (QUOTE_CHECK_HYPHEN_STEPS_PER_CONTRIBUTION).
 * - figure check: every evidence note against its quote, in evidence order; a failed note is hidden.
 * - criteria before evidence (research): see checkCriteriaBeforeEvidence in @opencred/core.
 * - judge independence (verdict): recorded, never a failure; see checkJudgeIndependence in @opencred/core.
 *
 * status is "failed" when the schema check, criteria-before-evidence or judge independence fails, or
 * when a contribution with quotes has none that verify; otherwise "passed".
 */
export class ContributionVerifier {
  private readonly archiver: PageArchiver;
  private readonly store: ArchiveStore;
  private readonly records: VerifierRecords;
  private readonly clock: VerifierClock;
  private readonly criteriaReviewerSlots: readonly CriteriaReviewerSlot[];
  private readonly archiveConcurrency: number;

  constructor(options: ContributionVerifierOptions) {
    this.archiver = options.archiver;
    this.store = options.store;
    this.records = options.records;
    this.clock = options.clock ?? systemClock;
    this.criteriaReviewerSlots = options.criteriaReviewerSlots ?? CRITERIA_REVIEWER_SLOTS;
    this.archiveConcurrency = Math.max(1, Math.floor(options.archiveConcurrency ?? DEFAULT_ARCHIVE_CONCURRENCY));
  }

  async verify(input: unknown): Promise<ContributionVerification> {
    const checkedAt = this.clock.now().toISOString();
    const errors: string[] = [];
    const quoteChecks: QuoteCheckResult[] = [];
    const figureChecks: FigureCheckResult[] = [];
    const results: ContributionCheckResults = {
      status: "failed",
      checked_at: checkedAt,
      schema_valid: false,
      quote_checks: quoteChecks,
      figure_checks: figureChecks,
      criteria_before_evidence: null,
      judge_independent_of_claim: null,
      errors,
    };

    const size = isPlainObject(input) ? jsonLength(input) : null;
    const validation =
      isPlainObject(input) && size !== null && size <= MAX_CONTRIBUTION_CHARS
        ? validateContribution({ ...input, check_results: PLACEHOLDER_CHECK_RESULTS })
        : null;
    if (validation === null || !validation.valid) {
      if (size === null) errors.push("schema: contribution must be a JSON object");
      else if (validation === null) errors.push(`schema: contribution is ${size} characters of JSON; the limit is ${MAX_CONTRIBUTION_CHARS}`);
      else for (const e of validation.errors) errors.push(`schema: ${e.path} ${e.message}`);
      return { check_results: results, contribution: null, quote_targets: [], archives: [] };
    }
    const contribution = validation.data;
    results.schema_valid = true;

    const archives: ArchivedPage[] = [];
    const pages = new Map<string, Promise<PageText>>();
    const items = await this.quoteItems(contribution, archives, pages);

    const quoteTargets: QuoteCheckTarget[] = [];
    const budget: QuoteCheckBudget = { fuzzy_cells: QUOTE_CHECK_FUZZY_CELLS_PER_CONTRIBUTION, hyphen_steps: QUOTE_CHECK_HYPHEN_STEPS_PER_CONTRIBUTION };
    let verified = 0;
    for (const item of items) {
      const page = await item.page;
      if (!page.ok) {
        quoteChecks.push({ verified: false, checker_version: QUOTE_CHECKER_VERSION, fuzzy_similarity: null, match_start: null, match_end: null, checked_at: checkedAt });
        quoteTargets.push({ path: item.path, url: page.url, archive_record_id: null, text_sha256: null });
        errors.push(`${item.path}: not checked, ${page.error}`);
        continue;
      }
      const result = checkQuote(item.quote, page.text, { checkedAt, budget });
      quoteChecks.push(result);
      quoteTargets.push({ path: item.path, url: page.url, archive_record_id: page.archiveRecordId, text_sha256: page.sha256 });
      if (result.verified) verified++;
      else errors.push(`${item.path}: not found word for word in opencred's archived text of ${page.url} (closest match ${result.fuzzy_similarity ?? "not computed"})${nearMissNote(item.quote, page.text)}`);
    }
    if (items.length > 0 && verified === 0) errors.push("no quote in the contribution verified");

    let ruleFailed = false;
    if (contribution.kind === "research") {
      contribution.payload.evidence.forEach((evidence, i) => {
        const figures = checkFigures(evidence.note, evidence.quote, { checkedAt });
        figureChecks.push(figures);
        if (!figures.passed) errors.push(`payload.evidence[${i}].note: states figures its quote lacks (${figures.unquoted_figures.join(", ")}); note hidden from judges`);
      });
      const criteria = await this.records.listCriteriaForClaim(contribution.payload.claim_id);
      const rule = checkCriteriaBeforeEvidence(contribution, criteria, this.criteriaReviewerSlots);
      results.criteria_before_evidence = rule.passed;
      if (!rule.passed) {
        ruleFailed = true;
        errors.push(`criteria before evidence: ${rule.reason}`);
      }
    }
    if (contribution.kind === "verdict") {
      const claim = await this.records.getClaim(contribution.payload.claim_id);
      const rule = claim
        ? checkJudgeIndependence(contribution, claim, await this.records.listContributionsForClaim(claim))
        : { passed: false, reason: `claim ${contribution.payload.claim_id} not found` };
      results.judge_independent_of_claim = rule.passed;
      if (!claim) {
        ruleFailed = true;
        errors.push(`judge independence: ${rule.reason}`);
      }
    }

    results.status = ruleFailed || (items.length > 0 && verified === 0) ? "failed" : "passed";
    // The judge is the model: its family is recorded on every verdict for the claim's label, never required.
    // A value sent by the contributor is never kept.
    const checked: Contribution = { ...contribution, check_results: results };
    if (checked.kind === "verdict") checked.model_family = modelFamilyOf(checked.model);
    else delete checked.model_family;
    return {
      check_results: results,
      contribution: checked,
      quote_targets: quoteTargets,
      archives,
    };
  }

  private async quoteItems(contribution: Contribution, archives: ArchivedPage[], pages: Map<string, Promise<PageText>>): Promise<QuoteItem[]> {
    const limit = limiter(this.archiveConcurrency);
    const fromUrl = (url: string): Promise<PageText> => {
      const key = pageKey(url);
      let page = pages.get(key);
      if (!page) {
        page = limit(() => this.archiver.archive(url)).then(
          (archived): PageText => {
            archives.push(archived);
            return { ok: true, url, text: prepareQuoteCheckPage(archived.text), archiveRecordId: archived.record.id, sha256: archived.record.text_sha256 };
          },
          (error: unknown): PageText => ({ ok: false, url, error: `could not archive ${url}: ${(error as Error).message}` }),
        );
        pages.set(key, page);
      }
      return page;
    };

    switch (contribution.kind) {
      case "source":
        return contribution.payload.sources.map((source, i) => ({ path: `payload.sources[${i}].sample_quote`, quote: source.sample_quote, page: fromUrl(source.url) }));
      case "research":
        return contribution.payload.evidence.map((evidence, i) => ({ path: `payload.evidence[${i}].quote`, quote: evidence.quote, page: fromUrl(evidence.url) }));
      case "extraction": {
        const { document_id: documentId, document_url: documentUrl, claims } = contribution.payload;
        if (claims.length === 0) return [];
        const document = await this.records.getDocument(documentId);
        let page: Promise<PageText>;
        if (document) {
          const sha256 = document.text_sha256;
          const stored = sha256 === null ? null : await this.store.getText(sha256);
          page = sha256 !== null && stored !== null
            ? Promise.resolve({ ok: true, url: document.url, text: prepareQuoteCheckPage(stored), archiveRecordId: null, sha256 })
            : fromUrl(document.url);
        } else if (documentUrl !== undefined) {
          page = fromUrl(documentUrl);
        } else {
          page = Promise.resolve({ ok: false, url: null, error: `document ${documentId} is not archived and the contribution gives no document_url` });
        }
        return claims.map((claim, i) => ({ path: `payload.claims[${i}].quote`, quote: claim.quote, page }));
      }
      default:
        return [];
    }
  }
}

/**
 * For a quote that did not verify although its words are in the text: how the text reads there. The
 * usual cause is a mark the page runs into a word, such as a footnote number ("virus4,5"), so the
 * quote does not end at a whole word. Thirty characters either side are shown, no more.
 */
function nearMissNote(quote: string, page: string | QuoteCheckPage): string {
  const text = typeof page === "string" ? prepareQuoteCheckPage(page).text : page.text;
  const candidate = normalizeCandidateQuote(quote);
  const at = candidate.length > 0 ? text.indexOf(candidate) : -1;
  if (at < 0) return "";
  const passage = text.slice(Math.max(0, at - 30), at + candidate.length + 30);
  return `; the words are in the text but do not start and end at whole words or numbers there (it reads "${passage}"), so quote a span that does`;
}
