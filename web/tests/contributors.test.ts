import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Claim, Contribution, EvidenceItem, Person } from "@opencred/core";
import { PageArchiver } from "@opencred/verifier";
import { RecordStoreArchiveStore } from "../src/lib/contributions/archive-store";
import { resolveContributor, type ContributorIdentity } from "../src/lib/contributions/auth";
import { getClaimContext } from "../src/lib/contributions/claim-context";
import { handleSignInCallback, handleSignInStart, type GitHubSignIn } from "../src/lib/contributions/github-sign-in";
import { loadEtakSeed, type SeedRecords } from "../src/lib/contributions/seed";
import { activitySummary, seedOnlyState } from "../src/lib/activity";
import type { ApiContext } from "../src/lib/contributions/service";
import { assembleState, loadState, type StoredContribution } from "../src/lib/contributions/state";
import { FileSystemRecordStore } from "../src/lib/contributions/store";
import {
  handleSessionLogout,
  handleSessionRead,
  handleSessionRotateKey,
} from "../src/lib/contributions/web-session";
import {
  getClaimPageData,
  getContributorProfile,
  listContributorsLeaderboard,
} from "../src/lib/contributors";
import { CANONICAL_URL } from "../src/lib/site";

const ORIGIN = "https://opencred.ai";
const AT = new Date("2026-12-04T12:00:00.000Z");
const DAY = 24 * 60 * 60 * 1000;

const ADA: Person = {
  id: "s_ada",
  slug: "ada-example",
  name: "Ada Example",
  kind: "person",
  role: "Computer scientist",
  public_links: {},
};

const STANDARDS = {
  true: "Shipped in 2025.",
  mostly_true: "Mostly shipped.",
  mixed: "Partly shipped.",
  mostly_false: "Mostly missed.",
  false: "Did not ship.",
};

function makeClaim(id: string): Claim {
  return {
    id,
    person_id: "s_ada",
    document_id: "d_blog",
    quote: "We will launch two cities in 2025.",
    context: "",
    quote_check: { verified: true, checker_version: "1", fuzzy_similarity: null },
    said_on: { date: "2024-03-01", precision: "day" },
    claim_type: "factual",
    proposition: "Two cities launched in 2025.",
    due_date: { date: "2025", precision: "year" },
    stated_probability: null,
    hedging: null,
    topic: "launches",
    intake_kind: "document_extraction",
  };
}

const SEED: SeedRecords = {
  persons: [ADA],
  documents: [
    {
      id: "d_blog",
      url: "https://example.com/scorecard",
      title: "Predictions Scorecard",
      publisher: "Example Blog",
      published_at: { date: "2024-03-01", precision: "day" },
      text_sha256: "a".repeat(64),
      archive_url: null,
      archive_status: "archived",
      added_by: "etak-labs",
      person_ids: ["s_ada"],
      archived_at: "2026-11-01T00:00:00.000Z",
      extraction_complete: true,
    },
  ],
  claims: [makeClaim("c_demo")],
  criteria: [
    {
      id: "cr_demo",
      claim_id: "c_demo",
      grade_standards: STANDARDS,
      judge_at: "2026-11-05",
      evidence_needed: ["Launch announcement"],
      submitted_at: "2026-11-05T10:00:00.000Z",
      reviews: [],
      origin: {
        source: "etak",
        source_id: "x",
        source_url: "https://etaklabs.com/v1/reports/rep_x/html",
        imported_at: null,
      },
    },
  ],
  verdicts: [],
};

/** Small cookie jar simulating a browser across redirects and API calls. */
function makeBrowser() {
  const cookies = new Map<string, { value: string; path: string }>();
  return {
    ingest(response: Response) {
      for (const line of response.headers.getSetCookie()) {
        const [pair, ...attrs] = line.split(";").map((s) => s.trim());
        const eq = pair!.indexOf("=");
        const name = pair!.slice(0, eq);
        const value = pair!.slice(eq + 1);
        const pathAttr = attrs.find((a) => a.toLowerCase().startsWith("path="));
        const path = pathAttr ? pathAttr.slice(5) : "/";
        const maxAgeAttr = attrs.find((a) => a.toLowerCase().startsWith("max-age="));
        const maxAge = maxAgeAttr ? Number(maxAgeAttr.slice(8)) : null;
        if (maxAge !== null && maxAge <= 0) cookies.delete(name);
        else cookies.set(name, { value, path });
      }
    },
    cookieHeader(urlPath: string): string {
      return [...cookies.entries()]
        .filter(([, entry]) => urlPath.startsWith(entry.path))
        .map(([name, entry]) => `${name}=${entry.value}`)
        .join("; ");
    },
    has(name: string): boolean {
      return cookies.has(name);
    },
  };
}

function fakeGitHub(user: { id: number; login: string }): GitHubSignIn {
  return {
    clientId: "client-id",
    clientSecret: "test-github-client-secret",
    async fetch(url) {
      if (url.includes("access_token")) {
        return new Response(JSON.stringify({ access_token: "gho_fake" }), { status: 200 });
      }
      return new Response(JSON.stringify(user), { status: 200 });
    },
  };
}

let tempDir: string;
let store: FileSystemRecordStore;

beforeEach(() => {
  tempDir = mkdtempSync(join(tmpdir(), "opencred-contributors-"));
  store = new FileSystemRecordStore(tempDir);
});

afterEach(() => {
  rmSync(tempDir, { recursive: true, force: true });
});

function makeContext(github: GitHubSignIn, now = AT): ApiContext {
  let seq = 1;
  const archiveStore = new RecordStoreArchiveStore(store);
  const archiver = new PageArchiver({
    fetcher: { fetch: async () => { throw new Error("network disabled"); } } as unknown as ConstructorParameters<typeof PageArchiver>[0]["fetcher"],
    store: archiveStore,
    snapshots: null,
  });
  return {
    store,
    archiveStore,
    archiver,
    seed: async () => SEED,
    methodVersion: "mv_0123456789abcdef",
    auditorKeys: new Map(),
    github,
    clock: { now: () => now, sleep: async () => {} },
    randomHex: (bytes) => (seq++).toString(16).padStart(bytes * 2, "a"),
    randomIndex: () => 0,
    waitUntil: () => {},
  };
}

describe("decoupled web sign-in and session key management", () => {
  it("issues a first key once on initial web sign-in, keeps it across re-sign-in, and rotates only on explicit POST", async () => {
    const browser = makeBrowser();
    const user = { id: 777, login: "mira_k" };
    const ctx = makeContext(fakeGitHub(user));

    // 1. First sign-in via ?mode=web
    const startRes = handleSignInStart(new Request(`${ORIGIN}/api/auth/github?mode=web`), ctx);
    expect(startRes.status).toBe(302);
    browser.ingest(startRes);
    const state = new URL(startRes.headers.get("location")!).searchParams.get("state")!;

    const cbRes = await handleSignInCallback(
      new Request(`${ORIGIN}/api/auth/github/callback?code=abc&state=${state}`, {
        headers: { cookie: browser.cookieHeader("/api/auth/github/callback") },
      }),
      ctx,
    );
    expect(cbRes.status).toBe(302);
    expect(cbRes.headers.get("location")).toBe(`${ORIGIN}/u/mira_k`);
    browser.ingest(cbRes);
    expect(browser.has("opencred_session")).toBe(true);
    expect(browser.has("opencred_new_key")).toBe(true);

    // 2. First GET /api/auth/session returns one_time_key and burns the flash cookie
    const sess1 = await handleSessionRead(
      new Request(`${ORIGIN}/api/auth/session`, {
        headers: { cookie: browser.cookieHeader("/api/auth/session") },
      }),
      ctx,
    );
    expect(sess1.status).toBe(200);
    browser.ingest(sess1);
    const body1 = (await sess1.json()) as {
      signed_in: boolean;
      login: string;
      one_time_key?: string;
      key_hash_preview: string;
    };
    expect(body1.signed_in).toBe(true);
    expect(body1.login).toBe("mira_k");
    expect(body1.one_time_key).toMatch(/^oc_[0-9a-f]{48}$/);
    const firstKey = body1.one_time_key!;
    expect(browser.has("opencred_new_key")).toBe(false);

    // Second read does not return the key again
    const sess2 = await handleSessionRead(
      new Request(`${ORIGIN}/api/auth/session`, {
        headers: { cookie: browser.cookieHeader("/api/auth/session") },
      }),
      ctx,
    );
    const body2 = (await sess2.json()) as { one_time_key?: string };
    expect(body2.one_time_key).toBeUndefined();

    // 3. Returning web sign-in (even after GitHub rename!) keeps firstKey valid!
    user.login = "mira_renamed";
    const start2 = handleSignInStart(new Request(`${ORIGIN}/api/auth/github?mode=web`), ctx);
    browser.ingest(start2);
    const state2 = new URL(start2.headers.get("location")!).searchParams.get("state")!;
    const cb2 = await handleSignInCallback(
      new Request(`${ORIGIN}/api/auth/github/callback?code=def&state=${state2}`, {
        headers: { cookie: browser.cookieHeader("/api/auth/github/callback") },
      }),
      ctx,
    );
    expect(cb2.status).toBe(302);
    expect(cb2.headers.get("location")).toBe(`${ORIGIN}/u/mira_renamed`);
    browser.ingest(cb2);
    expect(browser.has("opencred_new_key")).toBe(false);

    // Old key still authenticates under the updated login!
    const authBefore = await resolveContributor(
      new Request(`${ORIGIN}/api/contributions`, { headers: { authorization: `Bearer ${firstKey}` } }),
      undefined,
      { store, auditorKeys: new Map() },
    );
    expect(authBefore.ok).toBe(true);
    if (authBefore.ok) expect(authBefore.contributor).toBe("mira_renamed");

    // 4. Cross-origin rotate-key is rejected (CSRF protection)
    const csrfRes = await handleSessionRotateKey(
      new Request(`${ORIGIN}/api/auth/session/rotate-key`, {
        method: "POST",
        headers: {
          cookie: browser.cookieHeader("/api/auth/session/rotate-key"),
          origin: "https://evil.example",
        },
      }),
      ctx,
    );
    expect(csrfRes.status).toBe(403);

    // 5. Same-origin rotate-key revokes old key and mints new key
    const rotRes = await handleSessionRotateKey(
      new Request(`${ORIGIN}/api/auth/session/rotate-key`, {
        method: "POST",
        headers: {
          cookie: browser.cookieHeader("/api/auth/session/rotate-key"),
          origin: ORIGIN,
        },
      }),
      ctx,
    );
    expect(rotRes.status).toBe(200);
    const rotBody = (await rotRes.json()) as { ok: boolean; key: string };
    expect(rotBody.ok).toBe(true);
    expect(rotBody.key).toMatch(/^oc_[0-9a-f]{48}$/);
    expect(rotBody.key).not.toBe(firstKey);

    const authOld = await resolveContributor(
      new Request(`${ORIGIN}/api/contributions`, { headers: { authorization: `Bearer ${firstKey}` } }),
      undefined,
      { store, auditorKeys: new Map() },
    );
    expect(authOld.ok).toBe(false);

    const authNew = await resolveContributor(
      new Request(`${ORIGIN}/api/contributions`, { headers: { authorization: `Bearer ${rotBody.key}` } }),
      undefined,
      { store, auditorKeys: new Map() },
    );
    expect(authNew.ok).toBe(true);

    // 6. Logout clears session cookie
    const outRes = handleSessionLogout(
      new Request(`${ORIGIN}/api/auth/session/logout`, {
        method: "POST",
        headers: {
          cookie: browser.cookieHeader("/api/auth/session/logout"),
          origin: ORIGIN,
        },
      }),
    );
    expect(outRes.status).toBe(200);
    browser.ingest(outRes);
    expect(browser.has("opencred_session")).toBe(false);
  });
});

describe("contributor leaderboard, profiles, and claim pages", () => {
  function storedResearch(
    id: string,
    contributor: string,
    githubId: number,
    submittedAt: string,
    model = "claude-sonnet-4-6",
  ): StoredContribution {
    const identity: ContributorIdentity = {
      verified: true,
      method: "github",
      github_id: githubId,
      tier: "github_verified",
    };
    const contribution: Contribution = {
      id,
      kind: "research",
      contributor,
      contributor_role: "contributor",
      model,
      harness: { name: "claude-code", version: "2.1.0" },
      method_version: "mv_0123456789abcdef",
      submitted_at: submittedAt,
      check_results: {
        status: "passed",
        quote_checks: [{ verified: true, checker_version: "1", fuzzy_similarity: null }],
      },
      payload: {
        claim_id: "c_demo",
        criteria_id: "cr_demo",
        evidence: [
          {
            url: "https://techcrunch.com/waymo-austin",
            title: "Waymo launches in Austin",
            publisher: "TechCrunch",
            published_at: { date: "2025-03-04", precision: "day" },
            quote: "The companies launched robotaxi service in Austin.",
            note: "Official launch coverage.",
            independence: "independent",
          },
        ],
      },
    };
    return { contribution, identity, quote_targets: [] };
  }

  function storedEvidence(contributionId: string, submittedAt: string, noteHidden = false): EvidenceItem {
    return {
      id: `e_${contributionId.replace(/^ct_/, "")}_0`,
      claim_id: "c_demo",
      url: "https://techcrunch.com/waymo-austin",
      title: "Waymo launches in Austin",
      publisher: "TechCrunch",
      published_at: { date: "2025-03-04", precision: "day" },
      quote: "The companies launched robotaxi service in Austin.",
      note: "Hidden note check",
      ...(noteHidden
        ? {
            figure_check: {
              passed: false,
              checker_version: "1",
              unquoted_figures: ["42"],
              note_hidden: true,
            },
          }
        : {}),
      independence: "independent",
      quote_check: { verified: true, checker_version: "1", fuzzy_similarity: null },
      archive_url: null,
      text_sha256: "b".repeat(64),
      submitted_at: submittedAt,
    };
  }

  it("shows Etak Labs' imported dataset beside the all-time leaderboard, unranked, with the activity summary's counts", async () => {
    const seed = await loadEtakSeed();
    const state = seedOnlyState(seed);
    const allTime = listContributorsLeaderboard(state, AT, { window: "all", seed });
    const summaryRow = activitySummary(state, seed, AT).leaderboard.rows.find((row) => row.imported)!;
    expect(allTime.imported).toMatchObject({ handle: "etak-labs", name: "Etak Labs", verified: summaryRow.total, verdicts: summaryRow.steps.verdict });
    expect(allTime.imported!.verified).toBeGreaterThan(0);
    expect(allTime.imported!.people_count).toBeGreaterThan(0);
    // Not ranked or counted among accounts, and only on the all-time window.
    expect(allTime.rows.some((row) => row.handle.toLowerCase() === "etak-labs")).toBe(false);
    expect(allTime.total_verified).toBe(0);
    expect(listContributorsLeaderboard(state, AT, { window: "day", seed }).imported).toBeNull();
    expect(listContributorsLeaderboard(state, AT, { window: "all" }).imported).toBeNull();
  });

  it("ranks volunteer contributors, computes rank proximity, and renders pre-verdict claim pages cleanly", async () => {
    const t1 = new Date(AT.getTime() - 20 * DAY).toISOString();
    const t2 = new Date(AT.getTime() - 2 * DAY).toISOString();
    const t3 = new Date(AT.getTime() - 1 * DAY).toISOString();

    const c1 = storedResearch("ct_01", "arjun_s", 101, t1, "claude-sonnet-4-6");
    const c2 = storedResearch("ct_02", "arjun_s", 101, t2, "gpt-5");
    const c3 = storedResearch("ct_03", "NoahLloyd", 202, t3, "claude-sonnet-4-6");

    const state = assembleState(SEED, {
      persons: [],
      documents: [],
      claims: [],
      evidence: [
        storedEvidence("ct_01", t1, false),
        storedEvidence("ct_02", t2, true),
        storedEvidence("ct_03", t3, false),
      ],
      contributions: [c1, c2, c3],
    });

    // Leaderboard all-time
    const allTime = listContributorsLeaderboard(state, AT, { window: "all" });
    expect(allTime.total_accounts).toBe(2);
    expect(allTime.total_verified).toBe(3);
    expect(allTime.rows.map((r) => [r.rank, r.handle, r.verified])).toEqual([
      [1, "arjun_s", 2],
      [2, "NoahLloyd", 1],
    ]);

    // Leaderboard week window excludes t1 (20 days ago)
    const week = listContributorsLeaderboard(state, AT, { window: "week" });
    expect(week.total_verified).toBe(2);
    expect(week.rows.map((r) => [r.handle, r.verified])).toEqual([
      ["arjun_s", 1],
      ["NoahLloyd", 1],
    ]);

    // Daily leaderboard (default) ranks today's active contributors first and keeps past contributors at 0 today
    const daily = listContributorsLeaderboard(state, AT);
    expect(daily.window).toBe("day");
    expect(daily.total_verified).toBe(1);
    expect(daily.active_accounts).toBe(1);
    expect(daily.total_accounts).toBe(2);
    expect(daily.rows.map((r) => [r.rank, r.handle, r.verified])).toEqual([
      [1, "NoahLloyd", 1],
      [2, "arjun_s", 0],
    ]);

    // Profile for #2 shows #1 directly ahead and exact checks to pass
    const noahProfile = await getContributorProfile(state, null, "noahlloyd", AT);
    expect(noahProfile).not.toBeNull();
    expect(noahProfile!.handle).toBe("NoahLloyd");
    expect(noahProfile!.rank).toBe(2);
    expect(noahProfile!.total_ranked).toBe(2);
    expect(noahProfile!.ahead).toEqual({ rank: 1, handle: "arjun_s", total: 2, needed: 2 });
    expect(noahProfile!.quote_match).toEqual({ verified: 1, total: 1, rate: 100 });
    expect(noahProfile!.heatmap.days.length).toBe(112);
    expect(noahProfile!.heatmap.active_days).toBe(1);
    expect(noahProfile!.contributions[0]!.claim_url).toBe("/c/c_demo");
    expect(noahProfile!.contributions[0]!.status_label).toBe("Awaiting verdict");

    // Reserved handles never resolve as contributor profiles
    expect(await getContributorProfile(state, null, "etak-labs", AT)).toBeNull();

    // Pre-verdict claim page respects note_hidden and attributes volunteer evidence
    const claimPage = getClaimPageData(state, "c_demo", AT);
    expect(claimPage).not.toBeNull();
    expect(claimPage!.published).toBe(false);
    expect(claimPage!.evidence.length).toBe(3);
    expect(claimPage!.evidence[1]!.note).toBeNull();
    expect(claimPage!.evidence[2]!.contributor_handle).toBe("NoahLloyd");
    expect(claimPage!.pipeline.evidence.done).toBe(true);
    expect(claimPage!.pipeline.verdict.done).toBe(false);

    // GET /api/claims/[id] includes clickable claim_url and person_url
    const ctx = makeContext(fakeGitHub({ id: 1, login: "test" }));
    await loadState(ctx.store, SEED);
    const claimCtxRes = await getClaimContext(ctx, "c_demo");
    expect(claimCtxRes.status).toBe(200);
    const claimCtxBody = claimCtxRes.body as { claim_url: string; person_url: string };
    expect(claimCtxBody.claim_url).toBe(`${CANONICAL_URL}/c/c_demo`);
    expect(claimCtxBody.person_url).toBe(`${CANONICAL_URL}/ada-example`);
  });
});
