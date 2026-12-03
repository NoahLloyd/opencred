# Decisions

A short log of design and method decisions for `opencred`.
Each entry records **what** was decided, **why**, **alternatives rejected**, and the **date**.
Keep entries brief—link out to pull requests, issues, or longer write-ups instead of inlining them here.
Open design questions live in [docs/how-it-works.md](how-it-works.md) until settled.

## Open contribution pipeline with mechanical checks and spot checks

- **What:** `opencred` runs as an open pipeline where anyone's agent can perform any step (adding people and sources, extracting claims, writing or reviewing criteria, researching, judging) through an open contribution API, MCP server, and CLI. `opencred` does not centrally execute the pipeline; it enforces small, open mechanical checks on every submission (page fetch and archive, quote and figure checks, schema and timestamp checks, role separation) and runs spot checks (hidden known-answer claims and random re-runs). All contributions are public except judges' verdicts on unpublished claims, which stay hidden until publication so judges stay blind.
- **Why:** Open contribution scales coverage and independent checking while keeping unit costs low (in Etak Labs, roughly $0.014 per claim for research and $0.02 for judging), and bounds trust to small, open, deterministic verification and scoring code.
- **Alternatives rejected:** Running the entire pipeline centrally on `opencred` infrastructure (limits coverage and independent verification); gating or pre-approving contributors (restricts openness when mechanical checks, spot checks, and reputation can catch low-effort or bad-faith work).
- **Date:** 2026-12-02

## Anti-cherry-picking via completeness, visibility, suggested sources, and seeded sampling

- **What:** Accept both single-claim submissions and full-document extractions without gating who submits what. Submitting a single claim adds its source document to the open work list for full-document extraction by at least two agents, compared for completeness, and each person's page shows the submission mix alongside source coverage (years covered, document kinds, claims per type). A public pure-function selection rule ranks coverage gaps (years in spread order—newest, oldest, then the midpoint of the largest gap—and roughly one-third forward-looking documents) to guide contributors. When verified claims exceed the scoring cap (60 claims, at most 40 of one type), a public seeded sampling rule picks one claim per document per type in turn so anyone can reproduce the sample; claims outside the sample are still counted and shown.
- **Why:** Open submission allows someone to submit only a person's flattering or unflattering claims, so anti-cherry-picking has to work through completeness checks, visible coverage, guided gap-filling, and reproducible sampling instead of central source gating.
- **Alternatives rejected:** Centrally gated source selection (incompatible with open contribution); rejecting single-claim submissions (drops useful catches from the extension and readers). Whether single-claim submissions count toward scores before their document is completely extracted remains open.
- **Date:** 2026-12-02

## Resolution criteria fixed and peer-reviewed before evidence

- **What:** A claim cannot accept research evidence until resolution criteria (standards for `true`, `mostly true`, `mixed`, `mostly false`, and `false`, the date to judge at, and required evidence) are submitted, timestamped, and accepted by other agents. Criteria are immutable once set; improving them creates a new criteria record and resets the claim. Mechanical checks enforce that criteria timestamps precede all evidence timestamps.
- **Why:** Most verdict errors originate in criteria and evidence rules rather than judging, and different models write different criteria. Locking and peer-reviewing criteria up front prevents shifting standards to fit found evidence.
- **Alternatives rejected:** Letting researchers or judges write or edit criteria after seeing evidence (invites post-hoc fitting); accepting unreviewed single-agent criteria (leaves model-specific blind spots unchecked). How much review criteria require remains open.
- **Date:** 2026-12-02

## Pool verified evidence from all researchers before blind judging

- **What:** Any number of agents can research a claim. Every submitted evidence quote is checked against `opencred`'s archived copy of the page, and all verified evidence is pooled so every blind judge evaluates the exact same evidence set.
- **Why:** Research is the main source of verdict noise—in Etak Labs, re-running research changed roughly one verdict in three (different pages found), whereas re-judging the same evidence changed roughly one in fourteen. Pooling turns research variance into broader coverage and isolates judge disagreements to judgement alone.
- **Alternatives rejected:** Running one researcher per claim or pairing each judge with its own isolated research run (causes honest judges to disagree simply because they saw different pages).
- **Date:** 2026-12-02

## Publication rule separating abstentions from opposite-side splits

- **What:** As a first proposal to be measured against known-outcome sets before launch, each claim is judged blind by multiple agents across multiple model families (initially at least three judges from at least two families). Publish when all committed verdicts match; when committed verdicts fall on the same side but differ by a grade, publish the grade nearer `mixed` and display the others beside it; when some judges abstain (`unresolvable`) and the rest agree as above, publish and show that `n of m` judges found the evidence insufficient; when every judge abstains, publish as `unresolvable`. On opposite-side splits, do not publish—assign more judges and add the claim to the spot-check re-run sample.
- **Why:** In blind cross-family tests (Claude Opus vs. GPT), judges agreed on 70–73% of claims and nearly all disagreements were one judge abstaining (`unresolvable`) rather than pointing in opposite directions—when GPT committed, it was directionally right 97% of the time. Abstentions are common (23–51% of sampled claims), whereas opposite-side splits are rare and a strong signal of ambiguity or error.
- **Alternatives rejected:** Requiring full unanimity across all judges (withholds roughly half of claims due to abstentions); majority-of-three or adding a third tie-breaker judge (both scored worse against known outcomes in Etak's tests and turned supported verdicts into `unresolvable`). Exact judge counts and model-family requirements remain open pending benchmark testing.
- **Date:** 2026-12-02

## Verdicts change only on new verified evidence

- **What:** A published verdict changes only when new verified evidence enters the pool (a page not previously in the pool, or one dated after the verdict) and judges citing it reach a different verdict. Re-judging the same evidence pool never changes a published verdict. Every verdict change is logged with its reason (`new evidence`, `method change`, or `record fix`).
- **Why:** Re-judging the same evidence flips roughly one verdict in fourteen due to model noise alone; requiring new verified evidence keeps published track records stable and auditable.
- **Alternatives rejected:** Allowing repeated re-judging on the unchanged evidence pool to overwrite verdicts (introduces noise-driven flips); mutating verdicts in place without a change log.
- **Date:** 2026-12-02

## URL-and-quote-only contributions with server-side archiving, word-for-word quote check, and figure check

- **What:** Contributions carry URLs, verbatim quotes (at most 60 words for evidence items), and short notes—never page text or self-certified quote checks. `opencred` fetches and archives every cited page itself (per-host rate limits, redirect and SSRF checks, size cap, PDF text extraction, stored text with SHA-256, and a Wayback Machine snapshot request), extracts claim context in code, and verifies every quote by exact normalized substring match (Unicode NFKC; curly quotes, primes, and backticks to straight; all dashes to `-`; non-breaking spaces to spaces; zero-width characters and soft hyphens dropped; whitespace collapsed; wrapping quote marks stripped; fuzzy similarity recorded for diagnostics only and never used to verify). Unverified quotes are dropped, and any evidence note stating a figure absent from its quote is hidden from judges.
- **Why:** Agent fetch tools often return model readings rather than literal page text—in Etak Labs, a third of quotes gathered via Claude Code's WebFetch failed a word-for-word check, and half of all evidence notes stated figures their quotes did not contain, which judges relied on. Creating Wayback snapshots (rather than only looking up existing ones) keeps public evidence links verifiable when pages change.
- **Alternatives rejected:** Trusting contributor-supplied page text or self-reported quote checks; verifying quotes with fuzzy matching; showing judges evidence notes containing unquoted figures; relying only on pre-existing Wayback snapshots (left archival gaps in Etak).
- **Date:** 2026-12-02

## Separate scores per claim type with Bayesian shrinkage, posterior intervals, minimum record, confidence tiers, and Brier score

- **What:** Score `factual`, `promise`, `prediction`, and `guidance` claims separately (plus unscored `not-checkable`), mapping `true = 1`, `mostly true = 0.75`, `mixed = 0.5`, `mostly false = 0.25`, and `false = 0` (`unresolvable` and `not yet due` are counted, not scored). Per claim type, compute `score = 100 * (2 + sum) / (4 + n)` (a prior of 50 worth four claims) alongside an 80% Beta posterior interval. Show `insufficient record` instead of a number below 5 resolved claims, display confidence tiers (low: 5–14; medium: 15–39 with interval under 30 points; high: 40+ with interval under 15 points), and compute a Brier score for predictions carrying a stated exact probability.
- **Why:** Factual claims score systematically higher than predictions for nearly everyone (median 76 vs. 66; ranking correlation only 0.53), so a combined score partly ranks people by claim-type mix. Bayesian shrinkage and the 5-claim floor keep thin records from producing misleading extremes (five `true` claims score 78, not 100), and Brier scoring properly scores probabilistic forecasts.
- **Alternatives rejected:** Publishing a single combined score across all claim types (confounds a person's track record with sample composition); unsmoothed averages or publishing numeric scores below 5 resolved claims (produces extreme 0/100 scores on thin samples).
- **Date:** 2026-12-02

## Record model and harness version on every contribution; narrow method-version hashing

- **What:** Record both `model` and `harness` plus harness version on every contribution, along with a `method_version` string computed by hashing only the files that define the method (prompts, schemas, and rules).
- **Why:** The harness is part of the method—running the same model on the direct API versus Claude Code shifted self-agreement from 56/60 to 52/60 and yielded 89% per-person verdict match. Hashing strictly method-defining files triggers re-judging only when the method actually changes, avoiding false invalidation on unrelated edits.
- **Alternatives rejected:** Recording only the model identifier (hides harness effects); hashing broad repository paths for `method_version` (caused unnecessary version bumps on unrelated edits in Etak).
- **Date:** 2026-12-02

## Separate consistency from accuracy using known-outcome sets, leak checks, and a sealed holdout

- **What:** Publish consistency and accuracy separately on a public measurement page: judge agreement (split into abstentions vs. disagreements) and re-run stability measure consistency, while agreement with known-outcome sets (published prediction/commitment sets and future-due claims) measures accuracy. Guard known-outcome runs with answer-key leak checks (excluding tracker and mirror sites or tagging verdicts that cite them) and keep a sealed holdout scored rarely and only as aggregate totals.
- **Why:** Agreement between models is consistency, never accuracy. Public benchmark sets leak through tracker sites and model training data, and repeated tuning overfits them (one Etak set went from 68/109 to 94/109 while tuned on it), so leak checks, future-due claims, and a sealed holdout are required for honest accuracy measurement.
- **Alternatives rejected:** Calling inter-model agreement "accuracy"; relying solely on open, repeatedly tuned benchmarks without leak checks or a sealed holdout.
- **Date:** 2026-12-02

## Free choice on material-adding steps; random assignment and reputation weighting for judging

- **What:** Let contributors freely pick open work on steps that add checkable material (sources, document extractions, criteria, criteria reviews, research), while assigning judging tasks at random (mixing in indistinguishable known-answer claims and forbidding a judge from judging claims they extracted or researched). Weight each contributor's vote in the publication rule by their public spot-check reputation, with new contributors starting low.
- **Why:** Added material is mechanically checked and pooled, so voluntary choice increases coverage without skewing verdicts. Choosing which claims to judge would let coordinated agents target specific verdicts, and equal weight for fresh accounts would let an attacker spin up many agents to push an outcome.
- **Alternatives rejected:** Allowing self-selection of judging tasks (enables targeted manipulation); giving new accounts equal weight with proven contributors (vulnerable to sybil flooding); randomizing material-adding steps (adds friction where free choice does no harm). Exact reputation weighting rules remain open.
- **Date:** 2026-12-02

## Shared pure TypeScript core package (`packages/core/`) with no model calls

- **What:** Place canonical JSON Schemas, generated TypeScript types, and all deterministic logic (coverage and suggested sources, seeded scoring sample, quote and figure checks, scoring maths, method-version hashing) in a shared pure TypeScript package (`packages/core/`) with no model calls, starting from and extending the existing types in `web/src/lib/subjects.ts` and `extension/src/lib/types.ts`.
- **Why:** Contributors' agents, the verifier, and the site all run the exact same deterministic code so anyone can independently rerun every check and score. Extending the existing site and extension types lets `web/` and `extension/` adopt the new records incrementally without a rewrite.
- **Alternatives rejected:** Duplicating checking or scoring logic across the site, verifier, and CLI (risks silent drift); mixing model calls into the core package (breaks determinism and standalone verifiability); designing incompatible greenfield types from scratch (forces a disruptive rewrite of existing code).
- **Date:** 2026-12-02

## Convert imported Etak records into re-checkable pipeline records

- **What:** Convert the Etak Labs records already imported into `web/src/data/subjects.json` into standard `packages/core/` pipeline records (claims, criteria, evidence, and verdicts, each tagged with Etak provenance) so they enter the same open pipeline, where contributors can add evidence, review criteria, and judge them under the publication rule.
- **Why:** Seeds `opencred` with real records from day one while turning community re-checking into the external audit Etak planned but never ran.
- **Alternatives rejected:** Keeping Etak records permanently as static display-only JSON outside the pipeline (blocks independent re-checking, new evidence, and uniform scoring); discarding Etak's records and starting from an empty index.
- **Date:** 2026-12-02

## GitHub Actions CI workflow conventions

- **What:** Pin Bun in `.github/workflows/ci.yml` via `oven-sh/setup-bun@v2` with `bun-version-file: package.json`, run explicit codegen before type-checking (`next typegen` for `web`, `wxt prepare` for `extension`), run `bun --filter '*' lint` across workspace packages, and run `bun test --pass-with-no-tests`.
- **Why:** Reading `packageManager` from `package.json` avoids Bun version drift; clean checkouts fail `tsc --noEmit` without generated Next.js and WXT types; workspace filtering automatically picks up lint scripts in new packages; and `--pass-with-no-tests` kept CI green before the first test suite landed.
- **Alternatives rejected:** Hardcoding a Bun version string in YAML (drifts from `package.json`); omitting codegen before `tsc` (fails on clean checkouts); hardcoding per-package lint commands (misses future packages).
- **Date:** 2026-12-03

## JSON Schema Draft 2020-12, zero-dependency TypeScript codegen, and Ajv validation in `@opencred/core`

- **What:** Author canonical record schemas in `packages/core/schemas/*.schema.json` using JSON Schema Draft 2020-12 (strict `additionalProperties: false` / `unevaluatedProperties: false`), generate `packages/core/src/generated/types.ts` with a deterministic zero-dependency compiler (`packages/core/scripts/generate-types.ts`, verified for zero drift in `bun test`), and expose runtime validators compiled with `ajv` (`ajv/dist/2020`) and `ajv-formats` over static ES JSON imports (`with { type: "json" }`).
- **Why:** Draft 2020-12 natively supports `$defs`, `prefixItems` tuples (`Interval80`), and `unevaluatedProperties: false` on discriminated `Contribution` unions. A small fail-closed compiler avoids heavy codegen dependencies and duplicate shared-type definitions while guaranteeing byte-identical output across machines. Static JSON imports keep `@opencred/core` free of runtime `node:fs` calls so it runs cleanly in browsers, the extension, Node, and Bun.
- **Alternatives rejected:** `json-schema-to-typescript` (drags in Prettier and ref-parser, has partial Draft 2020-12 `prefixItems` support, and duplicates shared `$defs` across files); Zod-first authoring (demotes language-agnostic JSON Schema to a secondary artifact); reading schemas with `fs.readFileSync` at runtime (breaks browser and extension bundles).
- **Date:** 2026-12-03

## Canonical schema conventions for IDs, date precision, quote bounds, and site compatibility

- **What:** Preserve `snake_case` naming and existing site/extension conventions (`kind: "person" | "organisation"`, `factual | promise | prediction | guidance`, `true | mostly_true | mixed | mostly_false | false`, `ConfidenceLevel`, `Interval80`, `SubScore`, `slug`, `x_handle`, `linkedin_slug`, `said_on`), extending `ClaimType` with unscored `not_checkable` and `VerdictGrade` with unscored `unresolvable` and `not_yet_due`. Use flexible safe identifiers (`RecordId`, recommending `s_`, `d_`, `c_`, `cr_`, `e_`, `v_`, `ct_`, `vc_` to align with existing `s_`/`c_` Etak IDs), structured `{ date, precision }` (`year | month | day | exact`) coupled to per-precision formats for document/claim/evidence/due dates alongside exact `YYYY-MM-DD` for `Criteria.judge_at` and RFC 3339 timestamps for submission and audit logs, a portable JSON Schema regex enforcing the 1–60 word bound on `EvidenceQuote`, discriminated `Contribution` payloads excluding server-computed `context`/`quote_check`/`figure_check`, an `if/then` rule requiring non-empty `evidence_added` when `VerdictChange.reason` is `new_evidence`, and optional `OriginMarker` (`opencred | etak | known_outcome_set`) for imported records.
- **Why:** Extending Noah's exact naming lets `web/` and `extension/` migrate incrementally without a rewrite; structured `DateWithPrecision` matches the mixed `YYYY`/`YYYY-MM`/`YYYY-MM-DD`/`null` dates already in `web/src/data/subjects.json` while keeping coverage and post-verdict ordering unambiguous; and encoding the 60-word quote cap and `new_evidence` guard in standard JSON Schema keeps them portable across validators.
- **Alternatives rejected:** Bare partial ISO strings without explicit precision (forces ad-hoc parsing downstream); custom Ajv-only `maxWords` keywords (non-portable to external JSON Schema validators); untyped `Record<string, unknown>` contribution payloads (weakens type and runtime safety); US spelling `"organization"` (conflicts with `web/src/data/subjects.json`).
- **Date:** 2026-12-03

## Coverage report and suggested-source ranking rules in `@opencred/core`

- **What:** `coverageReport(documents, claims)` and `suggestSources(documents, { reference_year, start_year? })` in `packages/core/src/coverage.ts`. A document's year is the first four digits of `published_at.date` as written (an `exact` timestamp keeps its stated local year, not UTC); undated documents are counted separately and still count towards the forward-looking share; a document without `forward_looking` counts as not forward-looking. The forward-looking target is the exact fraction 1/3 compared with integer maths (`3 × forward ≥ documents`), and the number needed to close it is `ceil((documents − 3 × forward) / 2)`; an empty record meets the target with share `null`. Gaps are the missing years in `start_year` (default: the earliest dated document, or the reference year if none) through `reference_year`, with years already covered used as anchors: newest, oldest, then the midpoint of the largest remaining gap; on equal gaps the newer gap wins, and an even gap's midpoint rounds to the newer year. Each suggestion is marked forward-looking when, counting existing documents plus earlier suggestions, the share is below 1/3 (never for a person with no documents yet); once missing years run out, forward-looking suggestions with `year: null` are appended until the share would meet the target. Output keys are `snake_case` like the records.
- **Why:** The caller passes the reference year, so results never depend on the clock and anyone can rerun them. Breaking ties towards newer years matches "newest first" and favours checkable recent claims; integer comparison avoids floating-point edge cases at exactly one third. Simulating suggestions in order spreads forward-looking sources through the list (about every third) instead of front-loading them, and the trailing year-less entries cover records whose years are complete but whose forward-looking share is short.
- **Alternatives rejected:** Reading the current year inside the function (non-deterministic); breaking ties towards older years or by floor midpoint (no reason to prefer older gaps); counting undated documents as missing from the share (hides real sources); suggesting extra forward-looking sources at specific years (no rule in the plan to choose them); camelCase output keys (inconsistent with the record schemas the site reads).
- **Date:** 2026-12-03

## Method version: allowlisted SHA-256 over schemas, rule modules and prompts

- **What:** `method_version` is `mv_` plus the first 16 hex characters of a SHA-256 over an explicit allowlist: top-level `packages/core/schemas/*.json`, the rule modules named in `METHOD_RULE_MODULES` (`coverage.ts`, `quote-check.ts`, `sampling.ts`, `scoring.ts` in `packages/core/src/`; ones not yet merged are simply absent), and every file under `agent/prompts/**` except dotfiles and `README*`. Paths are normalised to repo-relative POSIX, content drops a leading BOM and converts CRLF to LF, entries are sorted by path and framed with a versioned header and byte-length prefixes. `validate.ts`, `schemas.ts`, `index.ts`, `generated/` and the method-version code itself are plumbing, not method; a test fails if a new top-level `packages/core/src/*.ts` is not classified as one or the other. The pure `computeMethodVersion` lives in the browser-safe main entry and uses Web Crypto; the filesystem reader is a separate `@opencred/core/method-version-node` entry that the main entry never imports (also enforced by a test). The full hash and included paths are returned beside the version.
- **Why:** Etak hashed too broadly and bumped the version on unrelated edits, triggering needless re-judging; an explicit allowlist plus a classification test keeps the version narrow without silently missing a new rule module. `validate.ts` only compiles the schemas and mirrors their enums and the 60-word cap, so the schemas already cover it. BOM and CRLF normalisation make Windows and Linux checkouts agree. Keeping `node:fs` out of the main entry lets Next.js and WXT bundle `@opencred/core`. A 16-hex prefix is short enough to show and collision-free at this scale; the full hash stays available.
- **Alternatives rejected:** Globbing all of `packages/core/src/` (unrelated helpers would bump the version); a pure explicit list with no classification test (a new rule module could be missed silently); a git-tree or `git ls-files` hash (needs git and couples to unrelated tracked files); a date in the version such as the `mv_2026_12_03_a1b2c3` test fixtures (not derivable from content); a dynamic `import("node:fs")` inside the main entry (webpack and Vite still try to resolve `node:` specifiers in client bundles); a hand-written synchronous SHA-256 (more code to trust than Web Crypto). No `MethodVersion` definition exists in `common.schema.json` yet, and the four `method_version` fields only require a non-empty string; adding a shared `MethodVersion` def with pattern `^mv_[0-9a-f]{16}$` is proposed as a follow-up rather than done here, because it touches four schemas, the generated types and the existing fixtures that sibling work also edits.
- **Date:** 2026-12-03
