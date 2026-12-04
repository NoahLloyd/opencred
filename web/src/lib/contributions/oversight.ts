import {
  intakeSpotCheckRerun,
  isSpotCheckAuditor,
  selectSpotChecks,
  type Contribution,
  type PublicationDecision,
  type SpotCheckResult,
  type SpotCheckSelectionOptions,
  type SpotCheckTask,
} from "@opencred/core";
import { loadArchiveAttempts } from "./archive-attempts";
import { bearerToken, parseNamedKeys, sameSecret } from "./auth";
import { isPlainObject, readJsonRecords, unreadableRecords, type RecordShape } from "./records";
import { accountOf, contributionsByAccountName, publicationFor, type ApiState, type StoredContribution } from "./state";
import type { RecordStore } from "./store";

/**
 * Oversight that sits beside the open pipeline: spot checks re-run by an external auditor, the
 * internal "disputed" flag a disagreement puts on a claim, and mechanical abuse detection per
 * account. None of it is public: nothing here is returned by the public API, the website or the
 * extension, and none of it weights or penalises a contributor. Maintainers read it through
 * GET /api/maintainer/flags with a maintainer key.
 */

/** Most contributions one account may submit in a rolling hour; auditor accounts and trusted contributors are exempt. */
export const DEFAULT_RATE_LIMIT_PER_HOUR = 120;

/**
 * GitHub logins from OPENCRED_TRUSTED_CONTRIBUTORS (comma-separated, compared case-insensitively)
 * whose accounts have no hourly limit: the maintainers and contributors they have chosen to trust.
 * Nothing else changes for them: their work is checked, spot-checked and flagged like anyone's.
 */
export function trustedContributorsFromEnvironment(env: Record<string, string | undefined> = process.env): ReadonlySet<string> {
  return new Set(
    (env.OPENCRED_TRUSTED_CONTRIBUTORS ?? "")
      .split(",")
      .map((login) => login.trim().replace(/^@/, "").toLowerCase())
      .filter((login) => login.length > 0),
  );
}

/**
 * The most contributions an account may submit in a rolling hour, or null when it has no limit: an
 * auditor account, or a GitHub account whose login is in the trusted list.
 */
export function hourlyLimitFor(
  account: { role: "auditor" | "contributor" | string; login: string },
  context: { rateLimitPerHour?: number; trustedContributors?: ReadonlySet<string> },
): number | null {
  if (account.role === "auditor") return null;
  if (context.trustedContributors?.has(account.login.toLowerCase())) return null;
  return context.rateLimitPerHour ?? DEFAULT_RATE_LIMIT_PER_HOUR;
}

/** Thresholds for the internal account flags. Mechanical: counts and shares only. */
export const ACCOUNT_FLAG_THRESHOLDS = {
  /** failed_quotes: at least this many quotes checked, and at least this share failing the word-for-word check. */
  failed_quotes_min_checked: 20,
  failed_quotes_share: 0.5,
  /** flood: at least this many submissions inside any one rolling hour. */
  flood_per_hour: 60,
  /** high_disagreement: at least this many re-run verdicts, a disagreement rate at least this multiple of the baseline, and at least this rate. */
  disagreement_min_compared: 5,
  disagreement_baseline_multiple: 3,
  disagreement_min_rate: 0.3,
} as const;

const HOUR_MS = 3_600_000;

/** A drawn spot-check task as stored: the task, when it was drawn and with which seed, and the re-runs already compared with it. */
export interface StoredSpotCheckTask {
  task: SpotCheckTask;
  drawn_at: string;
  /** Seeds of the runs that drew the task's contributions, published with the task. */
  seeds: string[];
  /** Auditor contributions already compared with this task's originals. */
  compared_rerun_ids: string[];
}

/** One cron run's draw: its seed and the contributions it considered, so a contribution is drawn once. */
interface SpotCheckRun {
  id: string;
  at: string;
  seed: string;
  considered_contribution_ids: string[];
}

/** An auditor re-run compared with the originals of one task. */
export interface StoredSpotCheckComparison {
  task_id: string;
  auditor_contribution_id: string;
  compared_at: string;
  results: SpotCheckResult[];
}

/** One reason a claim is disputed: an auditor's verdict that disagrees with an original verdict. */
export interface DisputeReason {
  task_id: string;
  original_contribution_id: string;
  auditor_contribution_id: string;
  original_grade: string;
  auditor_grade: string;
  agreement: string;
  at: string;
}

/** The internal disputed flag on a claim. Information about the claim, never about a contributor. */
export interface ClaimDispute {
  claim_id: string;
  disputed: true;
  flagged_at: string;
  reasons: DisputeReason[];
}

function json(value: unknown): string {
  return JSON.stringify(value, null, 2) + "\n";
}

function compareStrings(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/*
 * What each kind of oversight record must at least hold to be used. A stored file that is not JSON,
 * or lacks these parts, is skipped and reported (readJsonRecords) rather than failing the cron run
 * or the maintainer view.
 */
const DISPUTE: RecordShape<ClaimDispute> = {
  what: "claim dispute",
  accepts: (value): value is ClaimDispute => isPlainObject(value) && typeof value.claim_id === "string" && Array.isArray(value.reasons),
};
const SPOT_CHECK_TASK: RecordShape<StoredSpotCheckTask> = {
  what: "spot-check task",
  accepts: (value): value is StoredSpotCheckTask =>
    isPlainObject(value) &&
    isPlainObject(value.task) &&
    typeof value.task.id === "string" &&
    Array.isArray(value.task.contribution_ids) &&
    Array.isArray(value.compared_rerun_ids) &&
    Array.isArray(value.seeds),
};
const SPOT_CHECK_COMPARISON: RecordShape<StoredSpotCheckComparison> = {
  what: "spot-check comparison",
  accepts: (value): value is StoredSpotCheckComparison =>
    isPlainObject(value) && typeof value.compared_at === "string" && typeof value.auditor_contribution_id === "string" && Array.isArray(value.results),
};
const SPOT_CHECK_RUN: RecordShape<SpotCheckRun> = {
  what: "spot-check run",
  accepts: (value): value is SpotCheckRun => isPlainObject(value) && Array.isArray(value.considered_contribution_ids),
};

function taskKey(taskId: string): string {
  return "spot-checks/tasks/" + taskId.replace(/[^A-Za-z0-9_-]/g, "__") + ".json";
}

function disputeKey(claimId: string): string {
  return "disputes/" + claimId + ".json";
}

/** Maintainer keys from OPENCRED_MAINTAINER_KEYS: comma-separated "name=key" pairs, like auditor keys. */
export function maintainerKeysFromEnvironment(env: Record<string, string | undefined> = process.env): ReadonlyMap<string, string> {
  return parseNamedKeys(env.OPENCRED_MAINTAINER_KEYS);
}

/** The maintainer a request's bearer key belongs to, or null. */
export function maintainerOf(request: Request, keys: ReadonlyMap<string, string> | undefined): string | null {
  const token = bearerToken(request);
  if (token === null || !keys) return null;
  let name: string | null = null;
  for (const [maintainer, key] of keys) {
    if (sameSecret(token, key)) name = maintainer;
  }
  return name;
}

/**
 * True when an auditor's verdict disagrees with an original in the way the publication rule treats
 * as a split: opposite sides, or the same side two or more grades apart. A difference of one grade,
 * or one side abstaining, is ordinary variation and disputes nothing.
 */
export function isVerdictDisagreement(result: SpotCheckResult): boolean {
  if (result.kind !== "verdict") return false;
  return result.verdict.agreement === "opposite_side" || (result.verdict.grade_distance ?? 0) >= 2;
}

export async function loadDisputes(store: RecordStore): Promise<Map<string, ClaimDispute>> {
  return new Map((await readJsonRecords(store, "disputes/", DISPUTE)).map((dispute) => [dispute.claim_id, dispute]));
}

export async function loadSpotCheckTasks(store: RecordStore): Promise<StoredSpotCheckTask[]> {
  return (await readJsonRecords(store, "spot-checks/tasks/", SPOT_CHECK_TASK)).sort((a, b) => compareStrings(a.task.id, b.task.id));
}

export async function loadSpotCheckComparisons(store: RecordStore): Promise<StoredSpotCheckComparison[]> {
  return (await readJsonRecords(store, "spot-checks/results/", SPOT_CHECK_COMPARISON)).sort(
    (a, b) => compareStrings(a.compared_at, b.compared_at) || compareStrings(a.auditor_contribution_id, b.auditor_contribution_id),
  );
}

function rerunsFor(task: SpotCheckTask, contributions: readonly StoredContribution[]): Contribution[] {
  return contributions
    .map((stored) => stored.contribution)
    .filter((c) => {
      if (!isSpotCheckAuditor(c) || c.check_results.status === "failed" || c.kind !== task.kind) return false;
      if (task.kind === "extraction") return c.kind === "extraction" && c.payload.document_id === task.document_id && c.payload.person_id === task.person_id;
      return (c.kind === "research" || c.kind === "verdict") && c.payload.claim_id === task.claim_id && c.payload.criteria_id === task.criteria_id;
    });
}

export interface SpotCheckRunSummary {
  seed: string;
  contributions_considered: number;
  tasks_drawn: string[];
  reruns_compared: string[];
  claims_disputed: string[];
}

/**
 * One cron run of the spot checks. First, every auditor re-run not yet compared is compared with
 * the originals of its task and the result stored; a verdict disagreement marks the claim disputed.
 * Then the sample is drawn from contributions no earlier run considered, with a fresh seed that is
 * stored with the run, so nobody knows in advance what is checked. Work by a contributor who did
 * several steps on a claim is drawn at the raised rate, and every verdict and research contribution
 * on a claim published on an opposite-side split is always drawn (see selectSpotChecks in @opencred/core).
 */
export async function runSpotChecks(
  context: { store: RecordStore; clock: { now(): Date }; randomHex(bytes: number): string },
  state: ApiState,
  options: Pick<SpotCheckSelectionOptions, "rates" | "multi_step_rates"> = {},
): Promise<SpotCheckRunSummary> {
  const at = context.clock.now().toISOString();
  const byId = new Map(state.contributions.map((stored) => [stored.contribution.id, stored.contribution]));
  const tasks = new Map((await loadSpotCheckTasks(context.store)).map((stored) => [stored.task.id, stored]));
  const disputes = await loadDisputes(context.store);

  const compared: string[] = [];
  const disputed = new Set<string>();
  for (const stored of tasks.values()) {
    const done = new Set(stored.compared_rerun_ids);
    const reruns = rerunsFor(stored.task, state.contributions).filter((rerun) => !done.has(rerun.id));
    if (reruns.length === 0) continue;
    const originals = stored.task.contribution_ids.map((id) => byId.get(id)).filter((c): c is Contribution => c !== undefined);
    for (const rerun of reruns) {
      const results = intakeSpotCheckRerun({ ...stored.task, contribution_ids: originals.map((c) => c.id) }, originals, rerun);
      const comparison: StoredSpotCheckComparison = { task_id: stored.task.id, auditor_contribution_id: rerun.id, compared_at: at, results };
      await context.store.write("spot-checks/results/" + rerun.id + ".json", json(comparison));
      stored.compared_rerun_ids.push(rerun.id);
      compared.push(rerun.id);
      if (stored.task.kind !== "verdict") continue;
      for (const result of results.filter(isVerdictDisagreement)) {
        if (result.kind !== "verdict") continue;
        const claimId = stored.task.claim_id;
        const dispute = disputes.get(claimId) ?? { claim_id: claimId, disputed: true as const, flagged_at: at, reasons: [] };
        dispute.reasons.push({
          task_id: stored.task.id,
          original_contribution_id: result.original_contribution_id,
          auditor_contribution_id: result.auditor_contribution_id,
          original_grade: result.verdict.original_grade,
          auditor_grade: result.verdict.reference_grade,
          agreement: result.verdict.agreement,
          at,
        });
        disputes.set(claimId, dispute);
        disputed.add(claimId);
      }
    }
    await context.store.write(taskKey(stored.task.id), json(stored));
  }
  for (const claimId of disputed) await context.store.write(disputeKey(claimId), json(disputes.get(claimId)));

  const runs = await readJsonRecords(context.store, "spot-checks/runs/", SPOT_CHECK_RUN);
  const considered = new Set(runs.flatMap((run) => run.considered_contribution_ids));
  const alreadyTasked = new Set([...tasks.values()].flatMap((stored) => stored.task.contribution_ids));
  const contributions = state.contributions.map((stored) => stored.contribution);
  const fresh = contributions.filter((c) => !considered.has(c.id));
  const seed = context.randomHex(16);
  const decisions: { claim_id: string; decision: PublicationDecision }[] = [];
  for (const claimId of state.workByClaim.keys()) {
    const decision = publicationFor(state, claimId, at);
    if (decision) decisions.push({ claim_id: claimId, decision });
  }
  // The whole record is passed so the selection can tell who did several steps on a claim; only
  // contributions new to this run, and those on a claim published on an opposite-side split, are kept.
  // An account that changed its login is one contributor here too (contributionsByAccountName), so its
  // work on a claim under two names is still drawn at the raised rate. The draw itself reads only ids.
  const selection = selectSpotChecks(contributionsByAccountName(state), { ...options, seed, claims: [...state.claims.values()], publication_decisions: decisions });
  const freshIds = new Set(fresh.map((c) => c.id));
  const split = new Set(selection.opposite_split_claim_ids);
  const drawn: string[] = [];
  for (const task of selection.tasks) {
    const onSplit = task.kind !== "extraction" && split.has(task.claim_id);
    const ids = task.contribution_ids.filter((id) => !alreadyTasked.has(id) && (freshIds.has(id) || onSplit));
    if (ids.length === 0) continue;
    const existing = tasks.get(task.id);
    const stored: StoredSpotCheckTask = existing
      ? {
          ...existing,
          task: {
            ...existing.task,
            contribution_ids: [...existing.task.contribution_ids, ...ids].sort(compareStrings),
            reasons: selection.tasks.find((t) => t.id === task.id)!.reasons.reduce((all, reason) => (all.includes(reason) ? all : [...all, reason]), existing.task.reasons),
          },
          seeds: [...existing.seeds, seed],
        }
      : { task: { ...task, contribution_ids: ids }, drawn_at: at, seeds: [seed], compared_rerun_ids: [] };
    await context.store.write(taskKey(task.id), json(stored));
    drawn.push(task.id);
  }
  if (fresh.length > 0) {
    const run: SpotCheckRun = { id: "sr_" + at.replace(/[-:.]/g, "") + "_" + seed.slice(0, 8), at, seed, considered_contribution_ids: fresh.map((c) => c.id).sort(compareStrings) };
    await context.store.write("spot-checks/runs/" + run.id + ".json", json(run));
  }
  return {
    seed,
    contributions_considered: fresh.length,
    tasks_drawn: drawn.sort(compareStrings),
    reruns_compared: compared.sort(compareStrings),
    claims_disputed: [...disputed].sort(compareStrings),
  };
}

/**
 * The sampled work an auditor redoes: every drawn task with no compared re-run yet. A task names
 * the step and its target only, never the originals or who made them, so the re-run is independent.
 */
export async function openSpotCheckTasks(store: RecordStore) {
  return (await loadSpotCheckTasks(store))
    .filter((stored) => stored.compared_rerun_ids.length === 0)
    .map(({ task, drawn_at }) => {
      const target = task.kind === "extraction" ? { person_id: task.person_id, document_id: task.document_id } : { claim_id: task.claim_id, criteria_id: task.criteria_id };
      return { id: task.id, step: task.kind, ...target, reasons: task.reasons, drawn_at };
    });
}

/** How many contributions an account, named by its stable key (accountOf), submitted in the hour before `at`, under any login. */
export function submissionsInLastHour(state: ApiState, account: string, at: Date): number {
  const from = at.getTime() - HOUR_MS;
  return state.contributions.filter((stored) => accountOf(stored) === account && Date.parse(stored.contribution.submitted_at) > from).length;
}

export type AccountFlagKind = "failed_quotes" | "flood" | "high_disagreement";

export interface AccountFlag {
  /** The account's stable key (accountOf): one account is flagged once, whatever logins it has used. */
  account: string;
  /** The latest name the account contributed under. */
  contributor: string;
  flag: AccountFlagKind;
  /** The counts behind the flag, in words. */
  detail: string;
}

/**
 * Mechanical account flags for maintainers: many quotes failing the word-for-word check, a sudden
 * flood of submissions, or a spot-check disagreement rate far above the baseline across all
 * accounts. A flag is a prompt to look, nothing more: no penalty and no weighting follows from it.
 */
export function accountFlags(contributions: readonly StoredContribution[], comparisons: readonly StoredSpotCheckComparison[]): AccountFlag[] {
  const t = ACCOUNT_FLAG_THRESHOLDS;
  const flags: AccountFlag[] = [];
  // Grouped by account key, so work under an earlier login counts with the rest of the account's.
  const byAccount = new Map<string, { names: Set<string>; latest: string; own: Contribution[] }>();
  for (const stored of contributions) {
    const { contribution } = stored;
    if (isSpotCheckAuditor(contribution)) continue;
    const key = accountOf(stored);
    const group = byAccount.get(key) ?? { names: new Set<string>(), latest: contribution.contributor, own: [] };
    group.names.add(contribution.contributor);
    group.latest = contribution.contributor;
    group.own.push(contribution);
    byAccount.set(key, group);
  }

  const verdictResults = comparisons.flatMap((comparison) => comparison.results).filter((result) => result.kind === "verdict");
  const baseline = verdictResults.length > 0 ? verdictResults.filter(isVerdictDisagreement).length / verdictResults.length : 0;

  const accounts = [...byAccount.entries()].sort((a, b) => compareStrings(a[1].latest, b[1].latest) || compareStrings(a[0], b[0]));
  for (const [account, { names, latest: contributor, own }] of accounts) {
    const quoteChecks = own.flatMap((c) => c.check_results.quote_checks ?? []);
    const failedQuotes = quoteChecks.filter((check) => !check.verified).length;
    if (quoteChecks.length >= t.failed_quotes_min_checked && failedQuotes / quoteChecks.length >= t.failed_quotes_share) {
      flags.push({ account, contributor, flag: "failed_quotes", detail: failedQuotes + " of " + quoteChecks.length + " quotes failed the word-for-word check" });
    }

    const times = own.map((c) => Date.parse(c.submitted_at)).sort((a, b) => a - b);
    let most = 0;
    for (let start = 0, end = 0; end < times.length; end++) {
      while (times[end]! - times[start]! >= HOUR_MS) start++;
      most = Math.max(most, end - start + 1);
    }
    if (most >= t.flood_per_hour) flags.push({ account, contributor, flag: "flood", detail: most + " submissions inside one hour" });

    // A spot-check result names the original's contributor as it was submitted, so every name of the account is matched.
    const ownResults = verdictResults.filter((result) => names.has(result.original_contributor));
    const disagreements = ownResults.filter(isVerdictDisagreement).length;
    const rate = ownResults.length > 0 ? disagreements / ownResults.length : 0;
    if (ownResults.length >= t.disagreement_min_compared && rate >= t.disagreement_min_rate && rate >= baseline * t.disagreement_baseline_multiple) {
      flags.push({
        account,
        contributor,
        flag: "high_disagreement",
        detail: disagreements + " of " + ownResults.length + " re-run verdicts disagreed (baseline " + Math.round(baseline * 100) + "% across all accounts)",
      });
    }
  }
  return flags;
}

/** Most archive failures of one kind the maintainer view lists; the counts beside them are always complete. */
const MAX_ARCHIVE_FAILURES_LISTED = 200;

/**
 * Pending documents the cron job has failed to archive (archive-attempts.ts): those given up on, with
 * the reason, and those waiting for another attempt. Records for documents since archived, or for a
 * URL the document no longer has, are left out.
 */
async function archiveFailures(store: RecordStore, state: ApiState) {
  const open = [...(await loadArchiveAttempts(store)).values()]
    .filter((record) => {
      const document = state.documents.get(record.document_id);
      return document?.archive_status === "pending" && document.url === record.url;
    })
    .sort((a, b) => compareStrings(a.document_id, b.document_id));
  const notArchivable = open.filter((record) => record.status === "not_archivable");
  const retrying = open.filter((record) => record.status === "retrying");
  return {
    not_archivable_count: notArchivable.length,
    retrying_count: retrying.length,
    not_archivable: notArchivable.slice(0, MAX_ARCHIVE_FAILURES_LISTED),
    retrying: retrying.slice(0, MAX_ARCHIVE_FAILURES_LISTED),
  };
}

/**
 * Everything a maintainer sees: disputed claims, spot-check tasks and comparisons, account flags,
 * stored records that were skipped because they do not parse, and documents that will not archive.
 */
export async function maintainerView(store: RecordStore, state: ApiState, at: string) {
  const [disputes, tasks, comparisons, archive] = await Promise.all([loadDisputes(store), loadSpotCheckTasks(store), loadSpotCheckComparisons(store), archiveFailures(store, state)]);
  // Read after the loads above, so a record they have just skipped is already counted.
  const unreadable = unreadableRecords(store);
  return {
    generated_at: at,
    note: "Internal. A disputed flag is information about a claim, and an account flag is a prompt to look; neither changes what is published or how anyone's work counts.",
    disputed_claims: [...disputes.values()]
      .sort((a, b) => compareStrings(a.claim_id, b.claim_id))
      .map((dispute) => ({ ...dispute, proposition: state.claims.get(dispute.claim_id)?.proposition ?? null, person_id: state.claims.get(dispute.claim_id)?.person_id ?? null })),
    spot_checks: {
      open_tasks: tasks.filter((stored) => stored.compared_rerun_ids.length === 0).length,
      tasks,
      comparisons,
    },
    account_flags: accountFlags(state.contributions, comparisons),
    // Records skipped since this server instance started: each is left where it is, out of every answer, until someone repairs or removes the file.
    unreadable_records: { count: unreadable.length, records: unreadable },
    archive_failures: archive,
    thresholds: { rate_limit_per_hour: DEFAULT_RATE_LIMIT_PER_HOUR, ...ACCOUNT_FLAG_THRESHOLDS },
  };
}
