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
- **Superseded by:** "Criteria are accepted on one review from another account" (2026-12-04), in part: how much review criteria need is settled at one accept from an account other than the author's.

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
- **Superseded by:** "Publish the median verdict" (2026-12-04)

## Verdicts change only on new verified evidence

- **What:** A published verdict changes only when new verified evidence enters the pool (a page not previously in the pool, or one dated after the verdict) and judges citing it reach a different verdict. Re-judging the same evidence pool never changes a published verdict. Every verdict change is logged with its reason (`new evidence`, `method change`, or `record fix`).
- **Why:** Re-judging the same evidence flips roughly one verdict in fourteen due to model noise alone; requiring new verified evidence keeps published track records stable and auditable.
- **Alternatives rejected:** Allowing repeated re-judging on the unchanged evidence pool to overwrite verdicts (introduces noise-driven flips); mutating verdicts in place without a change log.
- **Date:** 2026-12-02
- **Superseded by:** "Publish the median verdict" (2026-12-04), in part: a published claim stays open to verdicts, and a further verdict on the same evidence can move the published grade under the median rule.

## URL-and-quote-only contributions with server-side archiving, word-for-word quote check, and figure check

- **What:** Contributions carry URLs, verbatim quotes (at most 60 words for evidence items), and short notes—never page text or self-certified quote checks. `opencred` fetches and archives every cited page itself (per-host rate limits, redirect and SSRF checks, size cap, PDF text extraction, stored text with SHA-256, and a Wayback Machine snapshot request), extracts claim context in code, and verifies every quote by exact normalized substring match (Unicode NFKC; curly quotes, primes, and backticks to straight; all dashes to `-`; non-breaking spaces to spaces; zero-width characters and soft hyphens dropped; whitespace collapsed; wrapping quote marks stripped; fuzzy similarity recorded for diagnostics only and never used to verify). Unverified quotes are dropped, and any evidence note stating a figure absent from its quote is hidden from judges.
- **Why:** Agent fetch tools often return model readings rather than literal page text—in Etak Labs, a third of quotes gathered via Claude Code's WebFetch failed a word-for-word check, and half of all evidence notes stated figures their quotes did not contain, which judges relied on. Creating Wayback snapshots (rather than only looking up existing ones) keeps public evidence links verifiable when pages change.
- **Alternatives rejected:** Trusting contributor-supplied page text or self-reported quote checks; verifying quotes with fuzzy matching; showing judges evidence notes containing unquoted figures; relying only on pre-existing Wayback snapshots (left archival gaps in Etak).
- **Date:** 2026-12-02
- **Superseded by:** "Quotes match on word boundaries and need three words" (2026-12-04), in part: a quote must also start and end at whole words and hold at least three words.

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

## Scoring maths in `@opencred/core`: pure TypeScript Beta interval, unrounded outputs, and confidence fallback

- **What:** `packages/core/src/scoring.ts` scores each claim type on its own (`scoreClaimType`, `scoreTrackRecord`), returning `insufficient record` with full verdict counts below 5 resolved claims and counting `not_checkable` claims separately. The 80% interval is the 10th and 90th percentiles of Beta(2 + sum, 2 + n − sum), computed in pure TypeScript: Lanczos log-gamma, the regularised incomplete beta by Lentz's continued fraction (with the symmetry swap above the mean), and an inverse that takes Newton steps inside a shrinking bisection bracket so it always converges. Scores and interval ends are returned unrounded, and the confidence tier compares the unrounded width. When the claim count qualifies for a tier but the interval is not strictly under that tier's width bound, the score falls back to the highest tier whose count and width conditions both hold: high needs 40+ and width under 15, else medium needs 15+ and width under 30, else low (5+, no width bound).
- **Why:** The Beta maths is about 60 lines and is checked against closed forms (I_x(7, 2) = x^7(8 − 7x), the arcsine law, I_x(a, 1) = x^a) and reference quantiles to 1e-9 points, so a dependency buys nothing. Rounding belongs to display (`formatScore` and `formatRange` in `web/` already round), and rounding before the tier check would move tier boundaries. Falling back rather than withholding keeps every published score labelled; in practice the width bound only bites for high, since a 15+ record never has an 80% width of 30 or more, while a 40-claim record near 50 has a width of about 19 and so shows medium until about 70 claims.
- **Alternatives rejected:** A statistics dependency such as `jstat` (new dependency and lockfile churn for a few functions); a normal approximation to the interval (wrong near 0 and 100 on thin records); dropping exactly one tier on a failed width check (high falling to a medium whose own width check also fails would need a second rule anyway); showing no tier when the width check fails (leaves a published number without a confidence label).
- **Date:** 2026-12-03

## Brier score: exact probabilities only, graded verdicts mapped to binary outcomes

- **What:** `brierScore` scores only predictions whose `stated_probability.kind` is `exact`; `at_least`, `at_most`, and missing probabilities are excluded and counted. `true` and `mostly true` count as the event happening (outcome 1), `false` and `mostly false` as not happening (0); `mixed`, `unresolvable`, and `not yet due` are excluded and counted. The score is the mean of (p − outcome)², attached to the `prediction` result only, and copied into the prediction `SubScore.brier_score` only from 5 eligible predictions (null below, matching the minimum record for scores).
- **Why:** A stated probability forecasts whether an event happens, and the Brier score is defined on binary outcomes; keeping it binary keeps it comparable with published forecasting records such as the graded prediction sets planned as known-outcome sets. The `mostly` grades still sit clearly on one side, as the publication rule already treats them, while `mixed` has no side. A bound such as "at least 80%" is not a probability to score. The 5-eligible floor follows the rule to prefer `insufficient record` over a number from thin evidence.
- **Alternatives rejected:** Using the verdict value as a fractional outcome (`mostly true` = 0.75), which makes the score non-standard and mixes calibration with grading leniency; counting only `true` and `false` (drops many resolved forecasts); scoring `at_least`/`at_most` at their bound (rewards or penalises a probability the speaker never stated); computing Brier for `guidance` (the plan scopes it to predictions).
- **Date:** 2026-12-03

## Etak record conversion: script, output location, ids, and drift check

- **What:** `packages/core/scripts/convert-etak.ts` reads `web/src/data/subjects.json` (never modified) and writes `data/etak/`: `persons.json`, `claims.json`, `criteria.json`, `verdicts.json` (core records, each with `origin.source: "etak"`, `origin.source_id` set to the Etak subject or claim id, `origin.source_url` set to the Etak report URL), `etak-unmapped.json` (everything Etak had that no core field holds), and `manifest.json` (counts, losses, and the input's SHA-256). Person and claim ids are Etak's own `s_`/`c_` ids; criteria and verdicts reuse the claim's hex (`cr_<hex>`, `v_<hex>`); document ids are `d_` plus the first 12 hex characters of SHA-256 of the source URL. Output is sorted by id, has no timestamps, and every record is validated before writing. `packages/core/tests/etak-conversion.test.ts` re-runs the script twice and requires byte-identical output to what is committed, so a change to `subjects.json` fails CI until someone runs `bun packages/core/scripts/convert-etak.ts`. `origin.imported_at` is null because a timestamp would break byte-identical re-runs.
- **Why:** Keeping Etak's ids lets the site switch to these records without remapping links; a top-level `data/` keeps data out of Noah's `web/` and out of the `@opencred/core` build; the drift test follows the same pattern as the generated-types check.
- **Alternatives rejected:** Namespaced ids such as `etak:c_…` (break the site's existing ids for no gain); one file per record (thousands of files for 1,800 records); a test that only checks determinism between two fresh runs (lets committed data silently drift from its source).
- **Date:** 2026-12-03

## Etak conversion fills fields Etak lacked with null, "unknown", or fail-closed values

- **What:** Quotes, propositions, rationales, and criteria text are copied verbatim; Etak's `factual | prediction | promise` and five graded outcomes map one-to-one onto the core enums (the export has no `unresolvable`, `not_yet_due`, `guidance`, or `not_checkable`). Where a required field has no Etak value: `Claim.quote_check` is `{ verified: false, checker_version: "not_checked", fuzzy_similarity: null }`, `Claim.context` is `""` (code has not cut it from an archived page yet), `topic` is `"unknown"`, and `due_date`, `stated_probability`, `hedging` are null; `intake_kind` is `document_extraction` because Etak extracted claims from whole documents. `Criteria.grade_standards` are the verbatim sentences that start with each grade label (`True:`, `Mostly true if`, …), `"unknown"` where Etak stated none (224 claims lack a `mixed` standard, 29 lack `mostly_true`/`mostly_false`, 4 lack `true`/`false`, 1 has no labelled grades), with the full verbatim text in `summary`; `evidence_needed` is `["unknown"]`; `submitted_at` is the Etak report's `generated_at` and `judge_at` its date, both upper bounds because Etak's export has no criteria timestamp. `Verdict.evidence_used` is `[]` and `evidence_basis` is `none`, because no Etak evidence has passed opencred's quote check; the rationale still cites Etak's E1…En, which map in order to the links in `etak-unmapped.json`. Etak's own `quote_verified` (10 false), judge disagreement (101 claims) and notes, and published scores are kept there as Etak's results, never copied into core fields. Optional fields Etak lacked are omitted.
- **Why:** The schemas require these fields and offer no "unknown" value for some; fail-closed values keep every Etak record out of scoring and publication until opencred's own quote check, archiver, and judges have re-checked it, which is the point of importing them.
- **Alternatives rejected:** Copying `quote_verified` into `quote_check.verified` (treats Etak's check as opencred's); guessing `evidence_basis`, `topic`, or due dates (invention); rewriting criteria into the five grades (not verbatim); the report date as anything but an upper bound.
- **Date:** 2026-12-03
- **Superseded by:** "Etak Labs' imported work counts as a contributor's" (2026-12-04), in part: imported records are no longer kept out of publication and scores until re-checked.

## Etak documents and evidence stay unmapped until opencred archives them

- **What:** No `Document` or `EvidenceItem` records are produced. `Document.text_sha256` must hash opencred's archived page text, and `EvidenceItem` needs a verbatim quote, note, publisher, and independence; Etak's export has only titles, URLs, and dates. The 328 source documents (under the `d_` ids claims already reference) and 2,423 evidence links are listed in `etak-unmapped.json` as work for the archiver and researchers. The export covers only the 18 (14 for one person) claims per person that the site displays, not Etak's full extractions (`n_total_claims` 190–2,016), so these records are a selected subset, not a scoring sample.
- **Why:** A placeholder hash or an invented quote would pass schema validation while breaking the mechanical checks the pipeline relies on.
- **Alternatives rejected:** Fetching pages during conversion (not re-runnable byte for byte; belongs to the archiver); placeholder hashes or quotes; changing the 3.1 schemas in this item (a nullable `text_sha256` until archived and an `unknown` evidence basis remain open for a later decision).
- **Date:** 2026-12-03

## Agent prompts named by contribution kind, with output schemas that reference the core payloads

- **What:** Keep one Markdown prompt per contribution kind in `agent/prompts/` (`source`, `extraction`, `criteria`, `criteria_review`, `research`, `verdict`), each beside a `<kind>.schema.json` output schema that is only a `$ref` to that kind's payload in `packages/core/schemas/contribution.schema.json`. The agent outputs the payload; the submitter adds contribution metadata. The task is appended to the prompt as one JSON object whose fields each prompt describes in prose; formal input schemas wait for the CLI (4.3) and contribution API (5.1). Each prompt carries an identical "Ground rules" section and one JSON example, and `packages/core/tests/agent-prompts.test.ts` checks the ground rules match and validates every example against its output schema and as a full `Contribution`.
- **Why:** Naming files by contribution kind lets code map kinds to prompts without a manifest. Referencing the payload schemas keeps `packages/core` the single source of truth, so prompt outputs cannot drift from what the API accepts. Self-contained prompts can be pasted into any agent; the test stops the shared rules and examples from drifting.
- **Alternatives rejected:** Copying payload schemas into the prompt schemas (two sources of truth); a shared rules file included at run time (prompts stop being self-contained); `{{placeholder}}` templating (ties prompts to one runner before the CLI exists); placing the test in `agent/` (no package there to type-check it).
- **Date:** 2026-12-03

## Method choices written into the agent prompts

- **What:** Beyond the rules in the plan, the prompts set: hedges and stated probabilities do not change which outcome makes a claim true (probabilities are scored separately), and a conditional claim whose condition did not occur is `unresolvable`; a figure just outside a stated range or bound (within a tenth of the range's width, or 2% of the bound) is `mostly_false`, otherwise `false`; partial progress on a single-outcome claim is at most `mostly_false`, with `mixed` kept for multi-part or degree claims; `judge_at` is the last day of the deadline, horizon or guided period, the date made for factual claims, and `today` for promises and predictions with no deadline; criteria writers and reviewers do not look up the outcome; judges use only the pooled evidence, treat notes as pointers, and return `not_yet_due` before `judge_at` unless the outcome is already settled; `on_time` is set for promises only. Extraction lists promise- or prediction-shaped statements with no checkable outcome as `not_checkable` with a reason, skips opinions and anything about private life, folds "a named source says X" into `factual`, and quotes from opencred's archived text when the task supplies it. Evidence `independence` reads: `official_record` for official records of the person or the organisation they lead or speak for, `affiliated` for other material from an organisation tied to them, `self_statement` for their ordinary statements.
- **Why:** These are the Etak Labs rules (from its `classify_freeze`, `judge`, `research_extract` and `extract_classify` prompts) behind the lesson-3 improvements, adapted to the opencred schemas; leaving them open would let agents on different models diverge.
- **Alternatives rejected:** Grading hedged claims more leniently (mixes confidence into the outcome, which Brier scoring already measures); letting judges search (breaks the shared evidence pool); dropping `not_checkable` statements entirely (the two extractions of a document could not be compared for what each skipped); a separate `citation` claim type (not in the 3.1 schemas).
- **Date:** 2026-12-03

## Quote check: normalisation, wrapping, matching and checker version (3.4)

- **What:** `packages/core/src/quote-check.ts` normalises page text, quotes and notes the same way: map curly quotes, primes, backticks, guillemets and the modifier apostrophe to straight quotes, every Unicode dash (`Pd`) and the minus sign to `-`, and Unicode space separators to spaces; apply NFKC and map again (NFKC can produce new dashes and primes, and turns `…` into `...` and ligatures such as `ﬁ` into letters); drop every format character (`Cf`: zero-width characters, soft hyphens, BOM, bidi marks); collapse whitespace. The candidate quote then loses quote marks, whitespace and truncation ellipses (`...`, `[...]`) at either end, balanced or not, and must be an exact, case-sensitive substring of the page. A quote with no letter or digit left never verifies. One version string, `QUOTE_CHECKER_VERSION = "qc-1.0.0"`, is stored on both quote and figure results and is bumped on any change that could flip a stored result.
- **Why:** Stripping only removes characters at the ends of a quote, so it can never verify words the page lacks; an ellipsis inside a quote stays and must be on the page, so an elided middle fails. Dropping all format characters covers the invisible characters PDF and CMS text carries beyond the zero-width set. One version for both checks keeps the provenance of a verified evidence item to a single value.
- **Alternatives rejected:** Case-insensitive matching or stripping trailing sentence punctuation (loosens "word for word" beyond the plan); stripping only balanced quote pairs (fails quotes cut mid-sentence with a lone opening mark, with no gain in safety); separate quote and figure checker versions (two values to track for one module).
- **Date:** 2026-12-03
- **Superseded by:** "Quotes match on word boundaries and need three words" (2026-12-04), in part: the matching rule and the checker version; the normalisation stands.

## Quote check: PDF line-break hyphenation is optional, never joined or kept outright (3.4)

- **What:** A hyphen between two letters followed by a line break (`infla-\ntion`, `well-\nknown`) is kept as `-` with the break removed, and its offset is recorded; the quote match treats only those hyphens as optional, so `inflation`, `infla-tion` and `infla- tion` all match, and so do `well-known` and `wellknown`. A soft hyphen followed by whitespace joins the word. Hyphens not at a line break, and a dash after a space at a line end, are never optional. Offsets (`match_start`, `match_end`) and claim context refer to the normalised text with these hyphens kept.
- **Why:** Extracted PDF text cannot tell a hyphenated word from a real compound broken at a line end, so either fixed rule fails real quotes: joining breaks `well-known`, keeping breaks `inflation`. Making the hyphen optional only at line breaks accepts both without loosening anything else.
- **Alternatives rejected:** Always joining (`wellknown`), always keeping (`infla-tion`), a dictionary lookup (new dependency, English-only). Known limitation: extractors that drop the break hyphen entirely (`infla\ntion` → `infla tion`) still fail a quote written as one word.
- **Date:** 2026-12-03

## Quote check: fuzzy similarity definition (3.4)

- **What:** `fuzzy_similarity` is `1 - d / quote length`, where `d` is the smallest character edit distance between the normalised quote and any substring of the normalised page (Sellers' algorithm over code points), rounded to four decimals. It is `1` for a verified quote, `null` for an empty quote, and `null` when quote length × page length exceeds 400 million (about one second of work). It is diagnostic only and never verifies.
- **Why:** A local edit distance scores near misses where they are (one changed digit in a 60-character quote scores about 0.98) instead of against the whole page, and it is exact and dependency-free.
- **Alternatives rejected:** Word-level or token-set similarity (cannot see a changed digit inside a word); a fuzzy-matching dependency; scoring against the whole page (every short quote scores near 0).
- **Date:** 2026-12-03

## Claim context: 100 whole words each side of the matched quote, cut from normalised page text (3.4)

- **What:** `extractClaimContext(page, quote)` locates the claim quote with the quote check, widens the match to whole words, and returns it with up to `CLAIM_CONTEXT_WORDS = 100` words before and after, sliced verbatim from the normalised page text with no truncation markers; it returns `null` when the quote does not verify.
- **Why:** Context comes from code, never a model (3.1). A word window is deterministic; 100 words each side covers the question or antecedent before a claim and the qualification after it. Adding `...` markers would put text in the context that the page does not contain.
- **Alternatives rejected:** Sentence or paragraph boundaries (abbreviations and PDF layout make them unreliable); character windows (cut words); context for unverified quotes (unverified claims are dropped).
- **Date:** 2026-12-03

## Figure check: equivalence rules for numbers in evidence notes (3.4)

- **What:** Every number an evidence note states in digits must appear in its quote, or the note is hidden from judges. Equivalence: thousands commas and decimals are parsed (`5,200,000,000` = `5.2 billion` = `$5.2bn` = `5,200 million`); scales are thousand, million, billion, trillion, hundred, bn, mn, mln, tn, trn, and k/m/b attached to the number (a single letter without a currency symbol, such as `5m`, also reads as plain 5); currency symbols, `%`, per cent, percent, pct, signs and units do not change a number; in a range (`10-20 million`, `$5-6bn`) the first number also takes the second's scale; in year ranges and fiscal years (`2027-28`, `2019/20`) the two-digit part also reads as the full year; dates match by their parts; digits attached to a preceding letter are identifiers and skipped (`Q3`, `FY25`, `G7`, `v1.2`), but `mid-2024` counts. A quote figure also counts by its bare number and the quote's cardinal number words count (`three million`, `twenty-five`). A note figure with at least two significant digits may round a more precise quote figure (`1,808,581` covers `1.81 million`, `48.7%` covers `49%`); one-digit figures must match exactly.
- **Why:** In Etak, half of all evidence notes stated figures their quotes lacked and judges relied on them. The rules accept honest restatements and rounding while still catching figures brought in from elsewhere, including ones that rounding alone would excuse (`2 million target` against `1,808,581 delivered`). Judges compare units and directions themselves; this check only asks whether the number is in the quote.
- **Alternatives rejected:** Literal digit-string matching (fails `$5.2bn` against `5,200,000,000`); unlimited rounding (lets one-digit figures such as `2 million` or `5%` pass on nearby quote numbers); reading number words in notes (`one of`, `no one` would fail notes); unit-aware matching (large, brittle, and units are the judge's call); fractions in words (`half` covering `50%`).
- **Date:** 2026-12-03

## Seeded scoring sample rule (`sampleClaimsForScoring` in `@opencred/core`)

- **What:** The scoring sample sorts claims by id (plain code-unit order), drops `not_checkable` claims into a counted `excluded` list, and gives each scored type its own draw order: documents shuffled, claims within each document shuffled, then one claim per document per round. Types take turns one claim per round in a seeded type order until the cap (default 60) is reached; a type stops at `max_per_type` (default 40) and a type that runs out leaves its turns to the others. Randomness is mulberry32 seeded with the 32-bit FNV-1a hash of the UTF-8 bytes of `seed + "\u0000" + stream`, with one stream per scored type and one for the type order, and integers drawn by rejection sampling. The result returns `sampled` (draw order), `unsampled` and `excluded` (id order), per-type counts, and the parameters used. Duplicate claim ids and non-integer or negative caps throw. A unit test pins one draw so any change to the rule is deliberate.
- **Why:** Sorting by id makes the sample depend only on the seed and the set of claims. Per-type streams mean adding claims of one type never reshuffles another type's draw, which limits how far a contributor can move the sample by submitting unrelated claims. A seeded type order avoids always favouring `factual` when the cap is not a multiple of the number of types. FNV-1a and mulberry32 are a few lines each, run unchanged in browsers, the extension, Node and Bun, and are easy to reimplement in any language.
- **Alternatives rejected:** `node:crypto` or Web Crypto hashing (Node-only, or async in browsers); a PRNG library dependency (adds a package for a few lines of code); a single PRNG stream for everything (adding one claim would reshuffle every type); a fixed type order (systematically favours the first type at the margin); keyed-hash ranking of each claim instead of a PRNG shuffle (stabler under additions, but harder to explain than shuffle-then-take-turns and not the rule the plan describes).
- **Date:** 2026-12-03

## `MethodVersion` schema definition

- **What:** `common.schema.json` gains `$defs.MethodVersion` (string, pattern `^mv_[0-9a-f]{16}$`, exactly what `computeMethodVersion` produces), and the `method_version` fields of Contribution, Criteria, Verdict and VerdictChange reference it. The generated type is `MethodVersion = string`. Test fixtures use `mv_0123456789abcdef` instead of the date-style `mv_2026_12_03_a1b2c3` and `mv_prompt_example`, which the schema now rejects. This changes the method version, from `mv_442dec175d1a5314` to `mv_e39930c2eedb77f8` together with the Document change below.
- **Why:** A free-form non-empty string let any label pass as a method version, so a verdict could cite a version no one can recompute. One shared definition keeps the four fields in step with the hashing code.
- **Alternatives rejected:** Repeating the pattern inline in four schemas (drifts); a looser pattern such as `^mv_` plus any hex length (the version length is fixed by `METHOD_VERSION_HASH_CHARS`, and a longer prefix would be a different method-version format that should be a deliberate change); accepting uppercase hex (the hash code only emits lowercase).
- **Date:** 2026-12-03

## Documents may wait for archiving with an explicit `archive_status: "pending"`

- **What:** `Document` gains an optional `archive_status` (`$defs.DocumentArchiveStatus`: `pending | archived`). `text_sha256` becomes nullable, but a schema `if/then/else` allows null only when `archive_status` is `pending`, and a pending document must also have `archive_url: null` and no `archived_at` (absent or null). Without `archive_status`, or with `archived`, `text_sha256` must be a SHA-256 as before. Both fields stay in `required`, so a pending document states the nulls explicitly. `archive_url` keeps its existing rule for archived documents (nullable), because the Wayback snapshot is requested after opencred stores the text (5.2) and can lag or fail; the existing schema and coverage tests already rely on archived documents without a snapshot. Verdict `evidence_basis` keeps its four values; Etak verdicts stay `none`.
- **Why:** Imported records (Etak now, known-outcome sets later) cite real documents that opencred has not fetched yet. A pending status lets them enter the pipeline as work for the 5.2 archiver while still making a missing hash something a record must declare, not something it can silently omit. Claims on a pending document still fail closed: their quote check is unverified until the archiver supplies text. `none` stays correct for Etak verdicts because no Etak evidence has passed opencred's checks.
- **Alternatives rejected:** Making `archive_status` required on every document (forces every existing producer and fixture to change for no new information, since a document with a hash is archived); treating a null hash alone as pending (an accidental null would pass); also requiring a non-null `archive_url` once archived (would reject documents whose snapshot request failed and break existing tests); a separate pending-document record type or a top-level `oneOf` of two Document shapes (duplicates every property; the `if/then/else` follows the existing VerdictChange precedent); placeholder hashes; an `unknown` `evidence_basis`.
- **Date:** 2026-12-03

## Etak source documents imported as pending-archive Documents

- **What:** `convert-etak.ts` now writes the 328 Etak source documents to `data/etak/documents.json` under the `d_` ids their claims already reference, with `archive_status: "pending"`, `text_sha256` and `archive_url` null, Etak's source title and URL verbatim, `person_ids` from the claims that cite them, `published_at: null`, `added_by: "etak"`, `extraction_complete: false`, and an Etak origin with null `source_id` and `source_url`. They leave `etak-unmapped.json` (its `sources` list is removed) and the manifest counts them. The 2,423 evidence links stay unmapped as research leads. This replaces the document half of "Etak documents and evidence stay unmapped until opencred archives them".
- **Why:** The pending status (above) makes the documents representable without inventing a hash. Etak's export has no publication date for a source, only each claim's `said_on`, which can differ from when the page was published, so the date stays null for the archiver to fill. `extraction_complete` is false because the export holds only the 18 displayed claims per person. Etak has no document id, and one document can come from several Etak reports, so origin carries no upstream id or report URL.
- **Alternatives rejected:** Using a claim's `said_on` as `published_at` (a guess); `extraction_complete` omitted (hides that the documents still need full extraction); one Etak report URL in `origin.source_url` for shared documents (arbitrary); importing evidence links as EvidenceItems (still no verbatim quote, note, publisher or independence).
- **Date:** 2026-12-03

## Publication rule in code: gates, where mixed sits, wider splits and not yet due (5.5)

- **What:** `decidePublication(judgements, { min_judges, min_families, extra_judges_on_split })` in `packages/core/src/publication.ts`. Gates come first: at least `min_judges` (default 3) distinct judges, abstentions and not-yet-due included, from at least `min_families` (default 2) known model families; otherwise `not_ready` with what is missing ("needs 1 more judge (has 2 of 3)"). A judge is a contributor account, so the same contributor judging a claim twice throws. Any `not_yet_due` holds the claim as `not_yet_due` (publish nothing, re-judge after `judge_at`). For the same-side test `mixed` sits on both sides, so `mostly_true`+`mixed` publishes `mixed` with `mostly_true` shown; for the opposite-side test it sits on neither, so only `true`/`mostly_true` against `mostly_false`/`false` is an opposite split (held, `spot_check: true`, request `extra_judges_on_split`, default 3). Same-side verdicts two grades apart (`true` with `mixed`, `mixed` with `false`) are held for more judges without a spot check. Abstentions never block: one committed verdict beside two `unresolvable` publishes that verdict with "2 of 3 judges found the evidence insufficient", and there is no minimum of committed judges or of families among them.
- **Why:** The plan sets three judges from two families as the first proposal and leaves both counts open (2.7), so they are parameters with those defaults. `mixed` is the boundary grade, one step from each side, so treating it as adjacent keeps one-grade differences publishable while it can never create an opposite split. A two-grade gap is a real disagreement about degree, not abstention noise, so publishing `mixed` over a `true` would misstate the panel; the plan reserves spot checks for opposite splits (5.3). A not-yet-due vote means a judge reads the criteria as not settled; because 2.6 freezes a published verdict unless new evidence appears, publishing early would lock in a verdict the deadline could still change. Requiring several committed judges would bring back the majority-vote failure lesson 1 warns about.
- **Alternatives rejected:** `mixed` on neither side for both tests (`mostly_true`+`mixed` would match no case); publishing the grade nearest `mixed` for any same-side spread; treating two-grade gaps as opposite splits; treating `not_yet_due` as an abstention (shows "evidence insufficient", which is false) or dropping those judges and deciding on the rest; counting abstainers out of the judge gate. Known gap: the rule reads all committed verdicts, so extra judges alone can never clear an opposite split or a two-grade gap; that needs judges excluded or down-weighted by spot checks and reputation (5.3, 5.4).
- **Date:** 2026-12-03
- **Superseded by:** "Publish the median verdict" (2026-12-04)

## Model family is the lab that trained the model (5.5)

- **What:** `modelFamilyOf(model)` lowercases the recorded model id and matches name patterns at the start or after a `/`, `.` or `:` (`claude` → anthropic; `gpt`, `chatgpt`, `o1`–`o9`, `codex` → openai; `gemini`, `gemma` → google; `grok` → xai; `llama`, `muse` → meta; Mistral names → mistral; `deepseek`; `qwen`, `qwq` → alibaba; `kimi` → moonshot; `glm` → zhipu; `minimax`; `nemotron` → nvidia; `command`, `aya` → cohere; `phi` → microsoft), then falls back to a known provider prefix (`openai/new-model`). Unrecognised ids return null: the judge counts toward `min_judges` but adds no family, and `not_ready` names the model. The tables are exported constants in a rule module, so adding a lab is a method change.
- **Why:** Models from one lab share training data and post-training habits (Etak's Opus–GPT split was a lab-level difference in abstaining), so two Claude models are not independent checks. Matching after separators handles provider-prefixed ids such as `anthropic/claude-opus-5-5` and `bedrock/anthropic.claude-3`.
- **Alternatives rejected:** Product lines as families (Opus and Sonnet would satisfy cross-family judging); a family field declared by the contributor (self-reported and not in the 3.1 schemas); treating each unknown id as its own family (any made-up id would meet the family gate).
- **Date:** 2026-12-03

## Verdict changes: what counts as new evidence and who must cite it (5.5)

- **What:** `decideVerdictChange` takes the published verdict (grade, `published_at`, method version, and the evidence pool it was judged on) and one reason. `new_evidence`: an item is new when its quote is verified, its id was not in the pool, and either its URL was not in the pool or its date is after the verdict (the whole period of its date, read as UTC, starts after the publication instant, so a year-precision date in the verdict's year never counts). The re-judging panel then goes through `decidePublication`; the verdict changes only if the panel publishes a different grade and every judge behind the new grade cites at least one new item; `evidence_added` is the new items they cite. No new item means no change, whatever the panel says. `method_change`: the panel's method version must differ from the published one (a verdict with no recorded version counts as different) and publish a different grade; `evidence_added` is empty. `record_fix`: an explicit new grade with a required note. Every change returns a `VerdictChange` checked against the schema.
- **Why:** This makes "re-judging the same evidence never changes it" hold by construction, and ties a change to the evidence that caused it rather than to a fresh draw of judges. Requiring the judges behind the new grade (not just any judge) to cite the new item stops a change carried by judges who relied only on the old pool. A method change is the one case where the same pool may legitimately be re-judged (3.6).
- **Alternatives rejected:** Comparing pages by id only (a re-submitted copy of a pooled page would count as new); treating any same-year date as after the verdict; running the publication rule only over judges who cite new evidence (abstaining judges rarely cite and would fail the judge gate); allowing a `record_fix` without a note.
- **Date:** 2026-12-03

## Score recompute samples verified claims with a published verdict (5.5)

- **What:** `recomputePersonScores(claims, publishedVerdicts, { seed, cap, max_per_type })` drops claims whose quote is not verified, sets aside scored-type claims with no published verdict (listed as unpublished), runs `sampleClaimsForScoring` over the rest (`not_checkable` claims go to its excluded list and the score's `not_checkable` count) and scores the sample with `scoreTrackRecord`. Claims must belong to one person; two published verdicts for one claim, or a verdict for an unknown claim, throw. The result depends only on the seed and the sets of claims and verdicts, so it is rerun after every publication or verdict change.
- **Why:** A claim without a published verdict cannot score, so sampling over all verified claims would leave sample slots empty while published claims sit outside it. Unverified claims stay out, which keeps imported Etak records out of scores until opencred has re-checked them.
- **Alternatives rejected:** Sampling over all claims and scoring only the published ones in the sample (thin scores for people with many pending claims); scoring every published claim without the sample (ignores the cap that limits cherry-picking).
- **Date:** 2026-12-03
- **Superseded by:** "Etak Labs' imported work counts as a contributor's" (2026-12-04), in part: imported claims count towards scores with Etak Labs' verdict.

## Mechanical checks split: pure rules in `@opencred/core`, fetching and archiving in `@opencred/verifier` (5.2)

- **What:** The two timestamp and identity rules, `checkCriteriaBeforeEvidence` and `checkJudgeIndependence` (with `isCriteriaAcceptedAt`), live in `packages/core/src/contribution-checks.ts`, classified as a method rule module. Everything that does I/O lives in a new server-only workspace package, `packages/verifier/` (`@opencred/verifier`): the page fetcher, text extraction, archive store, Wayback client, and `ContributionVerifier`, which runs schema, quote, figure and rule checks on one submitted contribution and returns `ContributionCheckResults`. Storage and record lookups are interfaces (`ArchiveStore`, `VerifierRecords`) with in-memory implementations, plus a file-system archive store; the real backends are chosen with 5.1.
- **Why:** The rules are pure and decide which contributions count, so anyone should be able to rerun them in a browser or agent, and a change to them should change the method version. Network, DNS, file and PDF code must not reach the browser-safe core package.
- **Alternatives rejected:** Rules inside the verifier (not rerunnable outside a server, and outside the method-version hash); fetching inside `@opencred/core` (breaks its browser-safe, dependency-light contract); choosing a database now (belongs to 5.1).
- **Date:** 2026-12-03

## Page fetcher: SSRF policy, redirects, limits and rate limiting (5.2)

- **What:** Only `http` and `https` on ports 80 and 443, with no user name or password in the URL. Every host is resolved and refused if *any* address is not public unicast IPv4 or IPv6 (private, loopback, link-local and cloud metadata, carrier-grade NAT, multicast, reserved, documentation, benchmarking, unique-local, site-local, Teredo, 6to4, IETF protocol ranges; IPv4-mapped and NAT64 addresses are judged by the IPv4 address inside). The socket is pinned to the checked address through a fixed `lookup`, so DNS rebinding cannot move it while TLS still verifies the host name. Redirects (301, 302, 303, 307, 308) are followed by the fetcher, up to 5, re-running every check on each hop. Bodies are capped at 10 MiB after decompression (gzip, deflate, br; other encodings refused), each request times out at 15 s and the whole fetch at 30 s. Requests to one host name start at least 1 s apart. robots.txt is not consulted.
- **Why:** The verifier fetches URLs chosen by anyone, so it must not become a way to reach opencred's own network or metadata service. Checking every address rather than the first stops split answers that mix a public and a private address; pinning stops a second, different DNS answer at connect time; capping decoded bytes stops compression bombs. Citations almost never use other ports. Each fetch is one page a contributor cited, like a user's link check, so robots.txt (written for crawlers) is not applied; rate limiting keeps the load polite.
- **Alternatives rejected:** `fetch` with automatic redirects (hops cannot be checked); checking only the first resolved address; resolving once and fetching by name (rebinding); allowing any port; a registrable-domain rate limit (needs the public suffix list for little gain).
- **Date:** 2026-12-03

## Text extraction dependencies: `htmlparser2` and `unpdf` (5.2)

- **What:** HTML text comes from `htmlparser2` (^10.1.0, the version already in `bun.lock` through `web/`, so the lockfile only gains the new workspace and one package): entities decoded, `script`, `style`, `noscript`, `template`, `svg`, `math`, `iframe`, `object`, `embed` and `canvas` dropped, inline whitespace collapsed as a browser renders it (non-breaking spaces kept for the quote check to normalise), a line break at each block element and `<br>`, `<pre>` kept, `<title>` returned separately. PDF text comes from `unpdf` (^2.2.3, the serverless PDF.js build with no dependencies), one line per PDF text line so the quote check sees line-break hyphenation, pages joined by a line break. PDFs are recognised by media type or the `%PDF-` header; HTML by `text/html`, `application/xhtml+xml` or an HTML start on an untyped body; `text/plain` is read as is; other types are refused. Charset comes from the HTTP header, then a `<meta>` tag, then UTF-8.
- **Why:** Both are small and maintained, and give exact control over what counts as page text, which is what quotes are matched against. Reusing the locked `htmlparser2` avoids a second copy of it and its DOM packages.
- **Alternatives rejected:** `htmlparser2` 12 (pulls a second set of `domhandler`, `domutils` and `entities` versions into the lockfile); `html-to-text` (more dependencies, word-wraps and upper-cases headings by default); `cheerio`, `linkedom` or `jsdom` (a full DOM is not needed); `pdfjs-dist` directly (larger, worker setup); `pdf-parse` (pins an older PDF.js and a native canvas dependency); readability-style main-content extraction (drops text a real quote may come from).
- **Date:** 2026-12-03

## Archive storage: content-addressed text, archive records, 24-hour reuse (5.2)

- **What:** Archived text is stored under the SHA-256 of its UTF-8 bytes (the value used as `text_sha256`), and each fetch gets an archive record (cited URL, final URL, redirect chain, fetch time, status, content type, format, byte length, title, text hash, Wayback snapshot state) with a deterministic `ar_` id. A stored archive of the same cited URL younger than 24 hours is reused instead of fetching again. The file-system store writes `texts/<2 hex>/<sha256>.txt`, `records/<id>.json` and a per-URL index, renames files into place, and re-hashes text on read. Claims in an extraction are checked against the stored text of their `Document` when opencred holds it; a pending Document (`archive_status: "pending"`, no text yet) is archived from its own URL, and only a document opencred has no record of is archived from the contribution's `document_url`.
- **Why:** Content addressing deduplicates identical pages and makes the hash a lookup key; reuse within a day keeps several contributions citing the same page on the same copy and spares the site; checking claims against the stored document keeps every extraction of one document on one text.
- **Alternatives rejected:** Keying text by URL (a changed page would overwrite the copy quotes were checked against); always re-fetching (load and inconsistent copies within one research round); never re-fetching (a page updated after the first archive could never be quoted).
- **Date:** 2026-12-03

## Wayback Machine snapshots: Save Page Now in the background (5.2)

- **What:** After a page is archived, the cited URL is sent to the Wayback Machine without blocking the check. With Internet Archive S3 keys the client uses the Save Page Now 2 API (`POST /save`, then `/save/status/<job>` every 5 s, up to 24 times); without keys it uses the anonymous `GET /save/<url>` and reads the snapshot from the redirect or `Content-Location`. Capture requests are spaced 5 s apart. The archive record starts `pending` and is updated to `saved` with `https://web.archive.org/web/<timestamp>/<url>` or `failed` with the reason; errors never throw. URLs the fetcher refused or could not read are never sent.
- **Why:** Readers need a public link that survives the page changing, and Etak's lookups of existing snapshots left gaps. SPN2 is the documented, authenticated API; the anonymous path works today without configuration and is the fallback until keys are set up with 5.1.
- **Alternatives rejected:** Waiting for the snapshot before returning the check (captures can take minutes); only looking up existing snapshots (Etak's gap); archive.today (no API).
- **Date:** 2026-12-03

## Contribution check results: per-item quote results, item drops, and when a contribution fails (5.2)

- **What:** Any `check_results` a contributor sends is discarded before the schema check. `quote_checks` holds one result per quote in payload order (`sources[i].sample_quote`, `claims[i].quote` or `evidence[i].quote`), and `figure_checks` one per evidence note; the verifier also returns which archived text each quote was checked against. A quote whose page could not be archived gets an unverified result with a null similarity. An unverified quote drops its item, and a failed figure check hides its note; neither fails the contribution on its own. The contribution fails when the schema check, criteria before evidence, or judge independence fails, or when it has quotes and none verify. `errors` explains every failure, drop and hidden note.
- **Why:** The plan drops unverified quotes rather than rejecting whole contributions (4.2), so one dead link should not discard a researcher's other verified evidence; but a contribution with nothing verifiable adds nothing. Payload-order arrays let the API map results to items without new schema fields.
- **Alternatives rejected:** Failing a contribution on any unverified quote (wastes good evidence); adding a per-item path field to `QuoteCheckResult` (a 3.1 schema change, left for 5.1 if needed); using `skipped` for kinds without quotes (they pass the checks that apply).
- **Date:** 2026-12-03

## Criteria before evidence and judge independence rules (5.2)

- **What:** Research passes criteria before evidence only when the criteria it cites belong to its claim, were submitted strictly before the research, and had been accepted before it: at least `CRITERIA_MIN_ACCEPTED_REVIEWS` (1) accepting reviews, dated after the criteria and before the research, outnumbering revise and reject reviews. Criteria count as replaced once a record superseding them is itself accepted before the research; a pending proposal does not reset the claim. Instants are compared, not strings. A judge fails independence when the same `contributor` submitted any extraction of the claim's document or any research for the claim, whether or not those contributions passed their checks. Both rules trust `submitted_at`, so the contribution API (5.1) must set it to the time opencred received the contribution.
- **Why:** These are the plan's 2.3 and 2.1 rules made mechanical. How much review criteria need is still open (2.7), so the minimum is a parameter with the smallest workable default. Excluding everyone who extracted the document, not just whoever extracted this one claim, is simpler to check and stricter, since claims carry no extractor and anyone who read the document for extraction has formed a view of it.
- **Alternatives rejected:** Letting any unreviewed newer criteria reset a claim (a stray proposal would block research); string comparison of timestamps (wrong across offsets); matching extractors by claim quote (fragile when two extractions word the quote differently); ignoring contributions that failed their checks (a judge could research badly on purpose and still judge).
- **Date:** 2026-12-03
- **Superseded by:** "Criteria are accepted on one review from another account" (2026-12-04), in part: when criteria count as accepted.

## join.txt: agents submit quotes for opencred to check; `unresolvable` is separate from the graded verdicts (4.0)

- **What:** `web/src/app/join.txt/route.ts` now tells agents to copy each quote character for character with its URL and not to confirm quotes themselves: opencred fetches every cited URL, checks each quote against its own archived copy and drops quotes that fail. It links the step prompts in `agent/prompts/` (GitHub folder plus a raw-text URL pattern) and names the prompt for each step. The verdict step lists the five graded verdicts on one line and `unresolvable` and `not_yet_due` on their own lines, matching `VerdictGrade` in `@opencred/core`; "unsettled" is gone. The pull request path stays: PR contributors must not set `quote_verified` to true themselves and list every cited URL with the verbatim quote they rely on. `packages/core/tests/join-txt.test.ts` calls the route's `GET` and checks that the graded line equals the schema's `GradedVerdict` enum, every other `VerdictGrade` is named separately, "unsettled" and self-confirmation wording are absent, and every prompt file it names exists. `llms.txt` and the rest of `web/` had neither the "unsettled" wording nor self-confirmed quotes, so they are unchanged.
- **Why:** Lesson 4: a third of agent-gathered quotes failed a word-for-word check, so a quote the agent says it confirmed is worth nothing; only opencred's own check counts. `unresolvable` is an abstention with its own publication rule (2.5), not a sixth grade, and `not_yet_due` is in the same scale in core and the verdict prompt. The test sits in `packages/core/tests` because `web/` has no test runner or `bun:test` types (adding them would change Noah's `package.json` and the lockfile), and the agent-prompts test already reads files outside the package.
- **Alternatives rejected:** Inlining the prompt rules in `join.txt` (two copies that drift; prompts must live as files); leaving out `not_yet_due` (agents checking open predictions would have no correct verdict); importing the grade lists from `@opencred/core` into `web/` (new dependency for a text route); a colocated test in `web/` (needs test types in `web/`); dropping the PR path before the contribution API exists.
- **Date:** 2026-12-03

## Contribution API and MCP routes beside Noah's read API

- **What:** Contributions are submitted to `POST /api/contributions`, open work is listed at `GET /api/work`, a claim's pooled evidence is read from `GET /api/claims/[id]/evidence`, and the MCP server (list open work, submit a contribution, get a claim's evidence) is served at `/api/mcp`. All four live in `web/` beside Noah's read API (`/api/subjects`).
- **Why:** The plan puts the contribution API and MCP server beside the read API (5.1). One route per action keeps the CLI, the paste-in prompt and MCP clients on the same three actions, and the `Contribution` union already carries its kind, so one submit route covers every contribution kind.
- **Alternatives rejected:** A separate API service or subdomain (a second deployment, and the read and write APIs drift apart); one submit route per contribution kind (duplicates what the payload's `kind` already says); MCP only (the CLI and paste-in prompt need plain HTTP).
- **Date:** 2026-12-03

## Storage: JSON records behind an adapter, with Vercel Blob for the deployed site

- **What:** Records are stored as JSON for now, behind a small storage adapter. The site runs on Vercel, so the deployed adapter writes to Vercel Blob.
- **Why:** Records are already JSON validated against the core schemas, volumes are small at the start, and Blob needs no provider beyond the one hosting the site. The adapter keeps a later move to a database a change in one place.
- **Alternatives rejected:** Managed Postgres (a second provider and migrations before the record shapes have settled); SQLite or Turso (another service, and a SQLite file does not persist on Vercel functions); files in the repo via pull requests (every contribution would wait on a merge and a redeploy).
- **Date:** 2026-12-03

## Background work runs on Vercel cron

- **What:** Scheduled background work, such as archiving pending documents and re-syncing the Etak dataset, runs as Vercel cron jobs calling routes in `web/`.
- **Why:** It runs on the same platform as the site and its storage, with no always-on worker to host.
- **Alternatives rejected:** A separate worker or queue service (another host to run and pay for); scheduled GitHub Actions (best-effort timing, and CI would need write access to production storage).
- **Date:** 2026-12-03

## Spot-check re-runs come from external auditors, starting with Etak Labs

- **What:** The random re-runs in spot checks (5.3) are done by external auditors, starting with Etak Labs, rather than by opencred's own agents. The sample rule is unchanged: a random sample of contributions, always including opposite-side splits. Known-answer claims are unchanged.
- **Why:** opencred does not run the pipeline centrally, and re-running work with its own agents would make opencred both a model-spend centre and a trusted runner. A re-run by an independent party is a stronger check, and Etak already planned an external audit of its own records.
- **Alternatives rejected:** opencred's own agents (central model spend, and opencred's agents become a trusted party); re-runs as ordinary randomly assigned contributions (a spot check would carry no more trust than the work it checks).
- **Date:** 2026-12-03

## Judging defaults: at least three judges from at least two model families

- **What:** The defaults are settled at three judges from at least two model families (the `min_judges` and `min_families` defaults of `decidePublication`), measured against the known-outcome sets (6.2) and changed only on those results. This settles the counts that "Publication rule separating abstentions from opposite-side splits" and the 5.5 entry left open.
- **Why:** It is the smallest cross-family panel where one judge can abstain or disagree and the panel still shows it, and at roughly $0.02 per judgement a claim costs about $0.06 to judge.
- **Alternatives rejected:** Two judges (one abstention or split leaves no third view); three or more families (holds claims until a less common family turns up).
- **Date:** 2026-12-03

## Single-claim submissions count toward scores only once their document is fully extracted

- **What:** A single submitted claim does not count toward the person's scores until its document's full extraction is complete. Submitting it queues the document for full extraction, as before. This settles the question left open in "Anti-cherry-picking via completeness, visibility, suggested sources, and seeded sampling".
- **Why:** Counting a single claim straight away would let someone move a score with hand-picked claims before the rest of the document is on record. Waiting means every scored claim comes from a completely extracted document.
- **Alternatives rejected:** Counting single claims straight away (cherry-picked claims move scores); counting them at reduced weight (they still move scores, and the weight is another parameter); never counting them (loses claims the extractions missed).
- **Date:** 2026-12-03

## Etak records come from the Hugging Face dataset `alexcsaky/reliability-dataset`

- **What:** Etak's full records are imported from the Hugging Face dataset `alexcsaky/reliability-dataset` and re-synced when it updates, rather than from the site's `web/src/data/subjects.json` export.
- **Why:** The dataset holds every claim with its verdict, evidence links and verdict changes, in numbered releases, while the site export holds only the 18 displayed claims per person. Releases make a re-sync a comparison against a known version.
- **Alternatives rejected:** Keeping `subjects.json` as the source (incomplete); a one-time import (goes stale as Etak publishes); scraping Etak's report pages (fragile, and the dataset already has the full records).
- **Date:** 2026-12-03

## Known-outcome sets: published outcomes kept beside claims, not as verdicts

- **What:** The known-outcome sets in `data/known-outcomes/` store each published outcome as a `known_outcome` object next to a core `Claim`, not as a `Verdict`. Graders' markings map to `VerdictGrade` by a stated rule per set, and every uncertain mapping is flagged as a judgement call. Three self-grades that contradict the public record are left out of both splits. A claim whose quote source is itself on the leak list has the quote alone as its context and no `origin.source_url`. 30% of each stratum is a seeded holdout kept privately outside the repository; only its size, composition, seed hash and canonical file hash are published.
- **Why:** A `Verdict` needs criteria and evidence written by opencred, which a published outcome does not have. Scoring against a key believed to be wrong would penalise correct verdicts. A claim handed to agents must not carry its own answer. A public set that is tuned on repeatedly overfits.
- **Alternatives rejected:** Faking criteria to fit outcomes into `Verdict`; overriding a grader's self-grade with our own reading; keeping the 100-word context for claims quoted from grading pages; publishing the holdout encrypted in this repository.
- **Date:** 2026-12-03

## Spot-check re-runs come from external auditors, marked by `contributor_role` (5.3)

- **What:** Re-runs are done by external auditors such as Etak Labs, not by opencred's own agents (Alex's decision). An auditor's re-run is an ordinary contribution of the same kind; `ContributionBase` gains an optional `contributor_role` (`$defs.ContributorRole`: `contributor | auditor`, absent means `contributor`) that opencred sets from the account, never from what the agent submits. Auditor contributions are compared with the originals and stay out of the evidence pool, judging panels and scores. A re-run is matched to its task by kind and target (person and document for an extraction, claim and criteria for research and verdicts), so it needs no link field.
- **Why:** The role travels with the public record, so anyone can rerun the comparison from published data. Keeping audits out of the pipeline means a spot check measures the original work without changing the record it audits, and an auditor never becomes an unaudited researcher or judge.
- **Alternatives rejected:** opencred running its own re-run agents (Alex's decision); a boolean `auditor` flag (a role names what the account is and needs no second field if another role appears); an auditor list passed to the code (not visible on the record); an `audits_contribution_id` field (one re-run of a target answers every sampled original of that target); pooling auditor evidence (verdicts would change through the audit channel). Known gap: nothing in `packages/core` enforces this yet. The contribution API (5.1) must set the role from the account and overwrite any submitted value, and because `decidePublication` and the evidence pool take whatever callers pass, the API and publishing (5.5) must leave auditor contributions out.
- **Date:** 2026-12-03

## Spot-check sample: independent seeded draw per contribution, 5% per kind, every opposite-side split (5.3)

- **What:** `selectSpotChecks(contributions, { seed, rates, publication_decisions })` in `packages/core/src/spot-checks.ts`. Eligible: extraction, research and verdict contributions from contributor accounts whose checks did not fail, and extractions only when `intake_kind` is `document_extraction`. Each is drawn when `spotCheckDraw(seed, id)` (32-bit FNV-1a of `seed\0id` with the murmur3 finaliser, scaled to [0, 1)) is below its kind's rate (default 0.05 each). Every research and verdict contribution on a claim whose `decidePublication` result is held with `spot_check: true` is also selected. Selected contributions are grouped into one task per target with the reasons (`random`, `opposite_split`), which is the work list the auditor pulls. The seed should be published after the contributions it selects from.
- **Why:** An independent draw means input order and later contributions never change whether a contribution was selected, so a work list stays stable as the pipeline grows and anyone can verify one contribution's draw alone. Reading the publication rule's own `spot_check` flag keeps "opposite-side split" defined in one place. A single submission is not meant to be a complete extraction, and failed contributions never entered the record. An opposite split is a disagreement about evidence and judgement, so it re-runs research and judging, not the document's extraction. The plan gives no rate; 5% is a starting point to tune against the auditor's budget.
- **Alternatives rejected:** a fixed-size sample per kind (a new contribution can push an earlier one out); reusing `sampling.ts`'s private PRNG (editing a method module for a helper); one task per contribution (the auditor would redo the same document or claim several times); a seed known in advance (contributors would know which work is checked).
- **Date:** 2026-12-03

## Spot-check comparisons: what counts as missed, failed or disagreeing; records only (5.3)

- **What:** `intakeSpotCheckRerun(task, originals, rerun)` returns one result per selected original, and `groupSpotCheckResultsByContributor` groups them by original contributor. Check arrays are read by index as `ContributionVerifier` (5.2) writes them (`quote_checks[i]` belongs to `payload.claims[i]` or `payload.evidence[i]`, `figure_checks[i]` to `payload.evidence[i]`), and a missing check counts as unverified. Extractions: verified claims pair one to one by quote after the quote check's normalisation, identical quotes first, then quotes where one contains the other; unpaired quotes are `missed_by_original` or `missed_by_auditor`, and original quotes that failed the quote check are listed as `failed_checks` and left out of the pairing. Research: `failed_checks` lists original items whose quote is not verified or whose note the figure check hid; `missed_by_original` lists the auditor's verified items on URLs the original never cited. Verdicts: `same_grade`, `same_side`, `opposite_side` (the publication rule's test, `mixed` on neither side) or `abstention_differs`, with the grade distance when both are committed. Results are TypeScript records with no score or weight.
- **Why:** Two agents often quote different spans of one statement, so exact matching alone would count shared claims as missed, while containment still requires real overlap of verbatim text. A quote that failed the check was dropped from the record, so it neither counts as found nor as missed, and treating an unchecked quote as unverified fails closed. Reputation is open (Alex), so the records keep the raw comparisons that any later weighting can read.
- **Alternatives rejected:** fuzzy quote similarity (the quote check uses it for diagnostics only); matching by proposition (model-written text); comparing page URLs only for failed checks (hides which quote failed); a JSON Schema for results now (its stored shape belongs with reputation, 5.4); per-contributor rates or scores (that is the reputation decision).
- **Date:** 2026-12-03

## `spot-checks.ts` is not a method module; known-answer claims have a hook only (5.3, 6.2)

- **What:** `packages/core/src/spot-checks.ts` is listed in `NON_METHOD_CORE_MODULES`. For known-answer claims it exports `SpotCheckKnownAnswer` (`claim_id`, `expected_grade`) and `mixSpotCheckKnownAnswers(claimIds, knownAnswers, { seed, rate })`, which adds `ceil(rate * claims)` known-answer claims (capped by the supply) and returns real and known-answer claims in one seeded order; a judge's verdict on one is scored with `compareSpotCheckVerdicts(grade, expected_grade)`. No known-answer data ships here.
- **Why:** Spot checks read contributions and produce audit records; they change no contribution, verdict or score, so tuning a rate should not change `method_version` or open the method-change path for re-judging. When reputation (5.4) makes these records affect the publication rule, the module moves to `METHOD_RULE_MODULES`. The hook fixes the interface 6.2 has to supply and keeps judges unable to tell known-answer claims from real ones by position.
- **Alternatives rejected:** classifying it as a method module now (every rate change would re-version contributions); a separate known-answer result type (the verdict comparison already covers it); placeholder known-answer data.
- **Date:** 2026-12-03

## Etak records come from the Hugging Face reliability dataset at a pinned revision (7)

- **What:** `convert-etak.ts` now reads Etak Labs' published dataset ([alexcsaky/reliability-dataset](https://huggingface.co/datasets/alexcsaky/reliability-dataset), CC BY 4.0), not `web/src/data/subjects.json`. It uses one file, `claims.jsonl.gz` from the highest release folder (`v1`, `v1.1`, … compared numerically) at a given commit; that file holds every claim, score and subject row. `data/etak/manifest.json` pins the commit (`dataset.revision`), the release folder, and the file's SHA-256, which must match the LFS oid that Hugging Face reports for it. With no flag, the script downloads and reconverts the pinned revision. `--latest` resolves `main`; if the file's SHA-256 is unchanged, it keeps the pinned revision, so a commit that only edits the dataset card changes nothing. Downloads are cached under `node_modules/.cache/opencred-etak/<sha256>.jsonl.gz`. Every Etak record keeps `origin.source: "etak"`. Person and Document records, the only ones with a contributor field, have `added_by: "Etak Labs"`, and the manifest names Etak Labs as the contributor. This replaces the input half of "Etak record conversion: script, output location, ids, and drift check"; ids and record shapes are unchanged.
- **Why:** `subjects.json` holds only the 590 claims the site shows; the dataset holds all 28,548. Pinning a commit and a hash makes every conversion reproducible and every sync diff traceable to an upstream change. Using one file avoids reconciling the CSV, Parquet and JSONL copies of the same data.
- **Alternatives rejected:** The flat `claims.csv.gz` (it drops evidence quotes, publishers and independence); the release folder that the dataset card's `configs` names (it can lag behind a new folder); always recording the newest commit (card-only commits would open empty sync PRs); a `contributor` field on every record type (a schema change beyond this item).
- **Date:** 2026-12-03

## Etak records stored as gzipped JSON per record type, with hashes in the manifest (7)

- **What:** `data/etak/` holds `persons`, `documents`, `claims`, `criteria`, `evidence-items`, `verdicts`, `etak-persons` and `etak-claims`, each as `<name>.json.gz`, plus a plain `manifest.json`. Each file is a pretty-printed JSON array sorted by id, gzipped at level 9 with mtime 0 and the OS byte set to 255. The manifest lists every file's record count and the SHA-256 of its uncompressed content. A file is rewritten only when its uncompressed content changes, so a sync touches only the record types that changed. For v1.1.2 the folder is 9.3 MB (75 MB uncompressed). Captain's call, option A.
- **Why:** Plain JSON for the full dataset would be about 69 MB, over the repo's ~50 MB limit, while gzip keeps every record at about 9 MB per release. Releases are weeks apart, so the history growth is acceptable. The manifest keeps sync PR diffs readable. Hashing uncompressed content, and leaving files alone when their content is unchanged, means a different zlib build on another machine never produces a spurious diff.
- **Alternatives rejected:** Committing only checkable claims as plain JSON (drops 18,133 claims); committing only the manifest and converting during CI and builds (makes every build depend on Hugging Face); plain JSON for everything (over the limit); Git LFS (bandwidth quota on every CI checkout); comparing gzip bytes in tests (they can differ between zlib builds even when the content is identical).
- **Date:** 2026-12-03

## Mapping the full Etak dataset onto core records (7)

- **What:** All 33 subjects become Persons. Their site fields (slug, role, group, avatar, X and LinkedIn) come from `subjects.json`, the only place they exist; a subject the site does not show gets a slug from its name and nulls for the rest. `public_links.urls` is Etak's list of URLs. Claims map as before, with these changes:
  - Etak's 97 `citation` claims become `not_checkable`; Etak's type stays in `etak-claims`.
  - `topic` is Etak's `broad_topic`, or `"unknown"` where Etak has none.
  - 14 checkable claims with an empty proposition are left out entirely and listed in the manifest.

  Documents (2,642) stay pending-archive: the dataset has no page text or hash, and its `archive_url` (a Wayback copy that opencred did not make) is kept in `etak-claims`. They now carry Etak's document date as `published_at`, its outlet as `publisher`, and `source_kind: "post"` for X posts. Criteria are written for every claim with resolution criteria. Criteria whose grade labels repeat, as in conditional criteria, get `"unknown"` for all five standards, with the full text kept in `summary`. A Verdict exists only when Etak's outcome is an opencred grade (the five graded outcomes, `unresolvable` or `not_yet_due`) and the claim has criteria. `not_checkable`, `not_researched`, `self_record_only`, `research_failed`, and the 2,375 unresolvable or not-yet-due claims without criteria get no verdict; Etak's outcome and the reason stay in `etak-claims`, so these claims enter the pipeline as needing work. Evidence items (16,985) come from Etak's evidence:
  - Each id is `e_<claim hex>_<n>`, where `n` is the Etak `E<n>` reference.
  - Quote, URL, title, publisher and date are kept verbatim.
  - `independent_of_subject: true` maps to `independent`, and `false` to `affiliated`.
  - No `note` is written.
  - `quote_check` is `not_checked`.
  - A quote over 60 words (22) or a URL that fails the HttpUrl format (1) is left out, never truncated or rewritten, and listed in `etak-claims` and the manifest.

  `Verdict.evidence_used` lists the mapped items that the rationale cites as `E<n>`. `evidence_basis` stays `none`, with Etak's own basis kept in `etak-claims`. Etak's `on_time` is copied.
- **Why:** These are Captain's mapping calls. They keep every Etak result traceable without presenting it as opencred's: quote checks, archives and basis stay unverified until opencred's own checks run, and nothing a judge reads is a placeholder. `affiliated` is the most cautious non-independent value; `official_record` and `self_statement` would claim knowledge that the dataset does not give. Citing evidence ids that exist is safe, because consumers read each item's own unverified quote check.
- **Alternatives rejected:** Truncating long quotes or percent-encoding URLs (no longer verbatim); a `"unknown"` note or proposition (judges read them); guessing the grade split of conditional criteria; verdicts that point at criteria that were never written; a separate record type for citations.
- **Date:** 2026-12-03

## `EvidenceItem.note` optional; empty `Claim.proposition` only for not_checkable claims (7)

- **What:** `evidence-item.schema.json` drops `note` from `required`. `claim.schema.json` moves `proposition`'s `minLength: 1` into an `if claim_type is not_checkable / else` rule, so only not_checkable claims may have an empty proposition. Types are regenerated. Both are method files, so the method version changes.
- **Why:** Etak's evidence has no note, and 18,121 of its not_checkable claims have no restatement because there is nothing to check. The schema had no honest value for either, and a placeholder would be read by judges as if it were content. Checkable claims still need a proposition, which is why 14 Etak claims are left out rather than imported.
- **Alternatives rejected:** `"unknown"` or an empty string for notes (`minLength` forbids an empty string, and a placeholder misleads judges); making `proposition` optional for every claim (scored claims must have one); using the quote as the proposition (it is not a self-contained restatement).
- **Date:** 2026-12-03

## Site data refreshed from the dataset for the claims already shown (7)

- **What:** The same script run rewrites `web/src/data/subjects.json` from the pinned revision in its existing shape, which is Python's `json.dumps(indent=2)` byte for byte. It keeps Noah's subjects, their order, his picked claim ids and their order, and his slug, role, group, avatar, X and LinkedIn fields. It refreshes the name, kind, description, overall and per-type scores (only types that have a score), counts, report id, timestamps, the Etak URL, and each picked claim's text, outcome, criteria, evidence and `judges_disagree`. A pick that leaves the dataset, or becomes a type or outcome the site cannot show, is removed and named in the script output and the sync PR body. New subjects and new claims are never added; subjects the site does not show are listed in the manifest. At v1.1.2 the only change is that `judges_disagree` goes from `false` to `null` for the 7 claims where judge B could not judge (HTTP 401), as the dataset records them. The site treats `null` like `false`.
- **Why:** The 590 shown claims were Noah's selection from the same release, with every other field identical. Refreshing in place keeps the display in step with the records without making editorial picks for him.
- **Alternatives rejected:** Re-picking 18 claims per subject by a rule (no rule reproduces his picks); adding new subjects automatically (they need his avatars, roles and groups); writing `false` where the dataset says `null` (states a judgement that was never made).
- **Date:** 2026-12-03

## Etak conversion tests: dataset sample, committed-data checks, cached full re-run (7)

- **What:** `packages/core/tests/fixtures/etak-dataset-sample.jsonl` holds 93 rows taken verbatim from v1.1.2: two subjects shown on the site with their picks (one pick removed), plus one claim for each mapping case. `etak-site-sample.json` holds those two subjects as Noah wrote them. Tests check that the sample converts to identical bytes on every run, that a re-run over its own output changes nothing, and every mapping rule and site-refresh rule. For the committed data they check that the manifest's counts and hashes match the files, that every record validates and links up, and that the site shows only committed claims with matching text, verdicts and scores. When the pinned download is in the local cache, which it always is in the sync job, a test re-runs the full conversion and requires identical content. Plain CI has no network access, so that test is skipped there.
- **Why:** The full input is 6.3 MB per release, and committing it would double the history growth. The sample covers every branch of the mapping offline, and the cached re-run proves the committed data reproduces its source wherever the source is present.
- **Alternatives rejected:** Committing `claims.jsonl.gz` (history size); downloading in CI (network dependence in every test run); a synthetic fixture (would drift from Etak's real format).
- **Date:** 2026-12-03

## Scheduled Etak dataset sync opens a pull request rather than pushing to main (7)

- **What:** `.github/workflows/etak-sync.yml` runs every 6 hours (at minute 17) and on manual dispatch, with `contents: write`, `pull-requests: write` and `actions: write` on `GITHUB_TOKEN`. It runs `convert-etak.ts --latest`. If `data/etak/` or `subjects.json` changed, it runs the Etak tests, including the full re-run from the cached download. It then commits to a bot-owned `etak-sync` branch, force-pushes, and opens or updates one PR whose body shows the release, the revision and record counts before and after. Finally it starts `ci.yml` on that branch through a new `workflow_dispatch` trigger. It does not push when the branch already holds the same tree. The repository setting "Allow GitHub Actions to create and approve pull requests" must be on.
- **Why:** A PR gives the data change the same CI and a human merge (Captain under Alex's approval) as any other change, and a bad upstream release can be inspected or declined instead of landing on main and the live site. Pull requests opened with `GITHUB_TOKEN` do not trigger `pull_request` workflows, so CI is started explicitly by dispatch, which is the documented exception.
- **Conflict to resolve:** This departs from "Background work runs on Vercel cron" (logged the same day), which names the Etak re-sync as Vercel cron work and rejects scheduled GitHub Actions. The two fit together because this sync writes only the committed records in `data/etak/` and the site data through a reviewed PR, never production storage, and Hugging Face releases come weeks apart, so best-effort timing is enough. A Vercel cron route that imports into Blob storage can replace it once that storage exists.
- **Alternatives rejected:** Pushing straight to main (no review or CI gate before the site changes); a personal access token or GitHub App so the PR triggers CI itself (a long-lived secret to manage); a new branch and PR per run (duplicate PRs while one is open); a webhook from Hugging Face (needs a public endpoint, and polling every 6 hours is enough for releases weeks apart).
- **Date:** 2026-12-03

## Contribution API storage: record store adapter, private Vercel Blob, and what to configure (5.1)

- **What:** The API keeps JSON records behind a `RecordStore` interface (`read`, `create`, `write`, `list`) in `web/src/lib/contributions/store.ts`. `FileSystemRecordStore` serves local development and tests (directory `OPENCRED_DATA_DIR`, default `web/.opencred-data/`, git-ignored); `VercelBlobRecordStore` is used whenever `BLOB_READ_WRITE_TOKEN` is set and writes to a **private** Blob store. Keys: `contributions/<id>.json` (created once, never replaced: append-only), `claims/`, `evidence/`, `persons/`, `assignments/<handle>/` (created once), `documents/<id>.json` (replaced as opencred archives a document), and the verifier's archive under `archive/` (text by SHA-256, archive records, a per-URL index) through one `RecordStoreArchiveStore` for both backends. Every request reads the records it needs; Blob reads of create-once keys are cached in memory per instance. To go live on Vercel: create a private Blob store and connect it to the project (sets `BLOB_READ_WRITE_TOKEN`), set `CRON_SECRET`, and optionally `INTERNET_ARCHIVE_ACCESS_KEY` and `INTERNET_ARCHIVE_SECRET_KEY` for authenticated Wayback captures (anonymous otherwise) and `OPENCRED_AUDITOR_KEYS` for auditor accounts (see the identity entry). Without the token on Vercel the API serves the seed records and answers writes with 503.
- **Why:** Vercel's file system is read-only at run time, so the deployed site needs Blob, while tests and local runs need no service. Hidden verdicts are stored like every other contribution, so a public store would let anyone fetch them by URL; a private store keeps the API the only reader. One archive-store class over the record store means archived text and records live together and are tested once.
- **Alternatives rejected:** A public Blob store (hidden verdicts readable by URL); one JSON file per record kind (every write rewrites a growing file, and concurrent writes race); the verifier's file-system archive store locally plus a separate Blob archive store (two code paths for one job); writing records to the repository (every contribution would wait on a merge). Known limits: reading every record on each request and last-writer-wins on document updates are fine at today's volumes; a database replaces the adapter when they are not.
- **Date:** 2026-12-03

## Contribution API records: what is stored, what is derived, and status codes (5.1)

- **What:** `POST /api/contributions` takes `kind`, `payload`, `contributor`, `model`, `harness`, `method_version`; opencred sets `id` (`ct_<UTC time>_<random hex>`), `submitted_at` (the time it received the contribution) and `check_results`, discarding any values sent. Answers: 400 for malformed JSON, a bad handle or a schema failure (nothing stored); 422 when the payload points at a person, document, claim or criteria record that does not exist (nothing stored, nothing fetched); otherwise 201, and the contribution is stored publicly with its check results even when they failed. Each stored contribution is an envelope `{ contribution, identity, quote_targets }`, where `contribution` is the core record and `quote_targets` is the verifier's record of which archived text each quote was checked against. Only contributions whose checks did not fail add records: claims whose quote verified (with context cut from opencred's archived text, ids `c_<contribution suffix>_<index>`, and a quote already on record for the document, after the quote check's normalisation, adding no second claim), verified evidence items (`e_<suffix>_<index>`), new people, and new or newly archived documents (new ones `d_` plus 12 hex of the URL's SHA-256). Criteria (`cr_<suffix>`), their reviews, judges' verdicts and each claim's publication state are read from the contributions on every request. The converted Etak records in `data/etak/` are the seed the API starts from.
- **Why:** Claims and evidence need opencred's archived text (context, hashes), which exists only when the contribution is checked, so they are written then; everything else follows from the append-only contributions and cannot drift from them. Storing failed contributions keeps the public record complete for spot checks and reputation, while unknown references are rejected before any page is fetched so junk cannot make opencred fetch arbitrary URLs.
- **Alternatives rejected:** Rejecting contributions that fail checks (loses the record reputation needs); deriving claims on every read (re-reads and re-checks every archived page each time); letting contributors set ids or timestamps (both timestamp rules trust submitted_at); one claim per extraction even for the same quote (the second extractor would duplicate every claim).
- **Date:** 2026-12-03

## Contributor identity and roles until sign-in is decided (5.1)

- **What:** `resolveContributor(request, declaredHandle)` in `web/src/lib/contributions/auth.ts` is the only place the API decides who is contributing. It accepts a self-declared handle under GitHub's login rules (1–39 letters, digits or single hyphens), refuses reserved handles (`opencred`, `etak`, `known-outcome-set`, `admin`, `system`), and every contribution and judging assignment from such a handle carries `identity: { verified: false, method: "self_declared" }`. The identity lives in the stored envelope, not in the core `Contribution` record. The same function sets `contributor_role` (5.3), overwriting any submitted value: handles listed in `OPENCRED_AUDITOR_KEYS` (comma-separated `handle=key`, such as Etak Labs) must send their key as `Authorization: Bearer <key>`, get the `auditor` role and `identity: { verified: true, method: "auditor_key" }`, and every other handle gets `contributor`. Auditor contributions are stored and public like any other but add no records: no claims, evidence, documents, criteria or reviews, they never count towards a document's extractions, never enter a judging panel or the evidence pool, and receive no judging assignments; the open-pipeline judging rules (assignment, current criteria, frozen panel) do not apply to an auditor's re-run verdict.
- **Why:** Sign-in is an open question for Alex and Noah; GitHub login rules let a later GitHub sign-in keep existing handles, and only this function's body changes. Reserving import-source names stops anyone posing as the origin of imported records. With self-declared handles an allowlist of auditor names alone would let anyone claim the auditor role, so auditor accounts need a key until sign-in exists. Keeping identity out of the core schema avoids a method-version change for something that is not method.
- **Alternatives rejected:** An auditor allowlist by handle only (spoofable); an `identity_verified` field in the Contribution schema (a schema and method-version change, and it would be wrong on every record once sign-in lands); API keys per contributor now (a sign-in system by another name, before the decision).
- **Date:** 2026-12-03

## Random judging assignments and frozen panels (5.1)

- **What:** `GET /api/work?contributor=<handle>` (and the MCP `list_open_work` tool with a handle) returns the contributor's open assignment if they have one, otherwise draws one claim uniformly at random from those they may judge and stores the assignment. A claim can be judged when its current criteria are accepted, its `judge_at` date has passed, its pool holds at least one verified evidence item and it has not published; a contributor may not judge a claim whose document they extracted, that they researched, or that they already judged under the same criteria. A verdict fails its checks unless the judge holds an assignment for the claim, cites the claim's accepted current criteria, cites only pooled evidence, is the judge's first verdict under those criteria, and the claim has not already published. Without a handle the work list shows only how many claims await judges, never which.
- **Why:** Choosing which claims to judge would let coordinated agents target verdicts. One open assignment at a time stops a judge re-rolling until a wanted claim comes up; refusing verdicts after publication keeps a published panel fixed, so a verdict changes only through the verdict-change rule (5.5). Listing judgeable claims would invite self-selection.
- **Alternatives rejected:** A deterministic assignment from a hash of the handle (anyone can compute which handle gets which claim); a fresh draw on every request (re-rolling); accepting verdicts without an assignment and checking later. Known gap: with self-declared handles a contributor can still create handles until one is assigned a target claim; sign-in and reputation (5.4) close it.
- **Date:** 2026-12-03

## Hidden verdicts and what the evidence endpoint shows (5.1)

- **What:** `GET /api/contributions` lists every contribution, newest first, filterable by `kind`, `contributor`, `claim_id`, `document_id`, `person_id`. A verdict contribution on a claim that has not published shows only its id, kind, contributor, model, harness, method version, time, check status and claim and criteria ids. `GET /api/claims/[id]/evidence` returns the claim, its current criteria (with `accepted`), the pooled verified evidence (notes hidden by the figure check replaced by `note: null, note_hidden: true`), counts of pooled, dropped and hidden items, and the publication result only once published; before that it says `unpublished` with no grade counts.
- **Why:** Judges must stay blind to each other, and grade counts or a held status would reveal the split as surely as the verdicts. Who judged and with which model is not a verdict and is needed to audit judge independence.
- **Alternatives rejected:** Hiding verdict contributions entirely (hides that work happened and who did it); showing the publication rule's `not_ready`/`held` details (leaks the grades).
- **Date:** 2026-12-03

## Document extraction completeness and the single-claim rule in code (5.1)

- **What:** `packages/core/src/claim-eligibility.ts` (a method rule module): `documentExtractionProgress(document, extractions)` counts distinct contributors with accepted full-document extractions (`FULL_EXTRACTIONS_REQUIRED = 2`; single submissions never count) and is complete when that count is reached or the record already says `extraction_complete`; `isClaimScoreEligible(claim, documentsById)` counts a single-submission claim only when its document is complete, failing closed for an unknown document. `recomputePersonScores` takes the documents as a fourth argument (default none, so every single submission is held), and returns `incomplete_extraction_claim_ids`. The API sets `extraction_complete` on the document record when the second distinct full extraction is accepted, and lists documents needing extraction with those that hold a single claim first.
- **Why:** The rule decides what counts in a score, so it belongs in the method code anyone can rerun, and the score recompute is where it must hold. Failing closed means a caller that forgets the documents under-counts rather than letting single claims through.
- **Alternatives rejected:** Applying the rule only in the API (scores computed elsewhere would ignore it); a required documents argument (breaks every existing caller for one rule). Open: the two extractions are not yet compared for completeness ("results must broadly match"); the 5.3 spot-check comparison is the starting point.
- **Date:** 2026-12-03
- **Superseded by:** "An empty full extraction does not complete a document alone" (2026-12-04), in part: when a document is complete.

## MCP server: stateless Streamable HTTP without the SDK (5.1)

- **What:** `/api/mcp` answers JSON-RPC over HTTP POST (single messages or batches; notifications get 202), negotiates protocol versions 2025-11-25, 2025-06-18, 2025-03-26 and 2024-11-05, and exposes `list_open_work`, `submit_contribution` and `get_claim_evidence`, each calling the same service function as the HTTP route and returning the JSON body as text and `structuredContent`, with `isError` on 4xx and 5xx answers. GET answers 405 because the server never streams to the client.
- **Why:** Three tools with no sessions, prompts or notifications are about a hundred lines; the SDK expects Node request objects or a long-lived transport, which fits Vercel functions poorly, and adds dependencies.
- **Alternatives rejected:** `@modelcontextprotocol/sdk` or `mcp-handler` (dependencies and session plumbing for three stateless tools); SSE responses (nothing to stream).
- **Date:** 2026-12-03

## Web uses the workspace packages through their built output (5.1)

- **What:** `web/` depends on `@opencred/core` and `@opencred/verifier` as workspace packages, and the root `postinstall` script runs `bun --filter '@opencred/core' --filter '@opencred/verifier' build`, so their `dist/` exists after `bun install` (CI type-checks web before the build step, and Vercel installs from the workspace root even with `web` as the root directory). `web/` also gains `@vercel/blob` and, as a dev dependency, `@types/bun` for its tests in `web/tests/`.
- **Why:** The packages publish `dist/`, and `bun --filter` builds core before the verifier that imports it.
- **Alternatives rejected:** A tsconfig path from web to the packages' source (web's ES2017 target rejects core's regular expressions and Turbopack does not map core's `.js` imports to `.ts`); a `prepare` script in each package (Bun runs them in parallel, so the verifier builds before core); committing `dist/`; putting the route tests in a package (they test web code).
- **Date:** 2026-12-03

## Method version on API contributions is the contributor's (5.1)

- **What:** The API records the `method_version` the contributor sends (schema-checked as `mv_` plus 16 hex) and does not compare it with the server's.
- **Why:** The version is the method the contributor's agent ran (its prompts and schemas), which the CLI computes from its checkout with `computeRepoMethodVersion`. The deployed function has no method files to hash at run time (they are not part of the function bundle), so a server-side value needs a build step, a follow-up once a consumer needs it (re-judging on a method change).
- **Alternatives rejected:** Overwriting it with a server value (would claim a method the agent did not run); reading the method files at run time (absent on Vercel); a generated constant committed to the repo (every schema or prompt change would need a regenerate step and cause merge conflicts across parallel work).
- **Date:** 2026-12-03

## Cron route and schedule (5.1)

- **What:** `GET /api/cron/process`, listed in `web/vercel.json` daily at 05:00 UTC, requires `Authorization: Bearer $CRON_SECRET` (503 when the secret is unset, 401 when it does not match). Each run archives up to 10 pending documents in id order with the verifier's archiver and copies saved Wayback snapshot URLs onto archived documents.
- **Why:** Vercel's Hobby plan allows only daily cron jobs, and a deployment with a more frequent schedule fails there; ten documents keep a run well inside the function time limit given the per-host rate limit and fetch timeouts. On a Pro plan the schedule can move to hourly (`0 * * * *`), which clears the 2,642 pending Etak documents in about 11 days instead of about nine months.
- **Alternatives rejected:** An hourly schedule now (fails deployment on Hobby); archiving every pending document in one run (exceeds the time limit); an unauthenticated route (anyone could trigger fetches).
- **Date:** 2026-12-03

## Contribution API reads the gzipped Etak seed once per server instance (5.1)

- **What:** The API's seed is `persons.json.gz`, `documents.json.gz`, `claims.json.gz` and `criteria.json.gz` from `data/etak/` (verdicts and evidence items are not read). `loadEtakSeed()` in `web/src/lib/contributions/seed.ts` gunzips and parses them with Node's `zlib` on first use and keeps the parsed records at module level, so every later request on a warm instance reuses them; a failed read is not cached. The files are referenced as `new URL("../../../../data/etak/<file>", import.meta.url)`, which makes Turbopack copy them into `.next/server/assets/` and list them in each route's trace, so Vercel deploys them with the functions. Records are indexed by claim (criteria, research and verdicts) when a request builds its state. Measured with `next start` under Node on the 28,534-claim seed: the first `GET /api/work` takes about 0.46 s, later ones about 0.07 s, the evidence and contributions routes about 0.02 s, and the server process holds about 400 MB resident.
- **Why:** About 35 MB of JSON once unzipped is too much to parse on every request but fits comfortably in a Vercel function's memory, and the seed only changes on deploy. Verdicts and evidence items stay out because the API pools only evidence opencred has checked and publishes only its own panels.
- **Alternatives rejected:** Static JSON imports (the files are gzipped now, and bundling 35 MB of JSON slows every build); reading the files with a path built from `process.cwd()` (not traced into the deployment); loading each record type lazily on its own (every route needs all four to build its state); moving the seed into Blob storage (another copy to keep in sync with the dataset sync).
- **Date:** 2026-12-03

## Measurement: abstaining, disagreeing and not-yet-due are separate outcomes (6.1)

- **What:** `packages/core/src/measurement.ts` relates two grades as `same_grade`, `abstained` (one `unresolvable`, the other graded), `not_yet_due_differs` (one `not_yet_due`, the other anything else), `same_side` or `opposite_side` (both graded and different; `mixed` counts as on both sides for same side and on neither for opposite side, as in `decidePublication`). A panel of judges is classified once: `agreed` if every grade is identical (all abstaining included), else disagreed (same or opposite side) if it holds two different graded verdicts whatever else it holds, else `not_yet_due_differs`, else `abstained`. Panels with one judge are counted and left out. Every figure is a `MeasurementFigure` with `count`, `n`, `share`, a plain label and `measures: "consistency" | "accuracy"`; judge and re-run figures are always consistency.
- **Why:** Lesson 1: abstaining and disagreeing are different events with different rules, and a not-yet-due call is neither (the 5.5 entry already refuses to treat it as abstention). Reusing the publication rule's side convention keeps "opposite side" meaning the same thing on the page and in the rule. Carrying n and the kind on every figure makes it impossible to show a share without its base or to present agreement as accuracy.
- **Alternatives rejected:** Counting a panel with both an abstention and a graded disagreement as abstained (hides the more serious split); folding `not_yet_due` into abstention; pairwise counts for panels of three (one claim would count three times).
- **Date:** 2026-12-03

## Measurement: re-run stability pairs every two runs, per step (6.1)

- **What:** `measureRerunStability` takes pairs of grades for the same step and target (`research`: evidence gathered again then judged; `judging`: the same evidence judged again) and reports, per step and never pooled, how often the verdict changed and how the changes split (to or from unresolvable, same side, opposite side, to or from not yet due). `pairRerunGrades` turns any runs of one step on one target into every unordered pair (k runs give k(k-1)/2 pairs). `rerunPairsFromSpotChecks` turns verdict spot checks (5.3: an auditor judging the same claim and criteria again) into judging pairs keyed by spot-check task; extraction and research spot checks compare quotes and evidence, not verdicts, so research stability needs verdicts reached after independent research and has no source yet. No re-runs exist yet, so the page shows "No re-runs recorded yet" and quotes Etak's own one-in-three and one-in-fourteen findings in prose only, attributed and not counted.
- **Why:** Lesson 2: research is the noisy step and judging is not, so pooling them would hide where noise comes from. All pairs is the order-free way to use more than two runs.
- **Alternatives rejected:** Comparing every run with the first only (depends on which run happened first); showing Etak's re-run rates as figures (no n and not reproducible from this repository).
- **Date:** 2026-12-03

## Measurement: agreement with known outcomes, per set (6.1)

- **What:** `measureKnownOutcomeAgreement(knownOutcomes, verdicts)` reports each set on its own, in two groups, `independent` and `self` (grader kind), with no pooled total. Known outcomes that are `not_yet_due` are left out and counted; settled outcomes with no opencred verdict are counted as `without_verdict`. Exact grade and abstention (opencred `unresolvable` where the outcome is graded) are out of all compared records; same side (exact matches included) and opposite side are out of records where both are graded. Opencred grading a claim the grader left `unresolvable`, and opencred holding a settled claim as not yet due, are counted separately. Every figure is reported twice, with all records and without `judgement_call` records. A set that mixes grader kinds, a claim listed twice, or two verdicts for one claim throw. `describeKnownOutcomeSets` gives each set's grades, claim types and judgement calls. Nothing reads or scores the sealed holdout: the page shows only the size, per-set totals and hash already published in `development.json`'s `meta.split`.
- **Why:** Lesson 7 and 6.2: sets differ in grader and difficulty, so a pooled figure would be driven by the largest set (Kurzweil is 194 of 426); self-graded outcomes are the speaker's reading; judgement calls are where the key itself is least certain. Lesson 1 measured direction among committed verdicts, which is why same and opposite side use that base.
- **Alternatives rejected:** A pooled headline figure; counting a grader's `unresolvable` as an opencred error; code that accepts holdout records (the holdout must be scored outside this repository and only totals published).
- **Date:** 2026-12-03

## Measurement page data: generated JSON, Etak judges read from notes over the full run (6.1)

- **What:** `packages/core/scripts/measurement-report.ts` computes the page figures from `data/etak` (gzipped, read with `node:zlib`) and `data/known-outcomes/development.json` and writes `web/src/data/measurement.json`; `packages/core/tests/measurement-report.test.ts` fails if the committed file differs from a fresh run. Judge agreement covers Etak's full run (dataset release v1.1.2, 28,534 claims) from `etak-claims.json.gz`: `judges_disagree: false` means both judges gave the same grade; `true` means they differed, and both grades are parsed from the disagreement note (judge A's grade is never taken from the published outcome, which later checks such as Etak's red-team check changed on 495 of 1,750 disagreements); `null` with a note saying judge B failed (30 claims) is a one-judge panel, left out; `null` with no note (24,749 claims: not checkable, not researched, closed without criteria and so on) has no judge record and is not counted. The note parser matches Etak's two note templates exactly and throws on anything else. The page is a new route, `web/src/app/measurement/page.tsx`, a static server component styled like the subject page (same classes, back link, hairline sections) without touching shared components; it is not linked from the header or footer, which have no section it fits. `measurement.ts` is classified in `NON_METHOD_CORE_MODULES`: it reports on verdicts and never decides one.
- **Why:** The web package has no dependency on `@opencred/core`; a generated JSON next to `subjects.json` keeps `web/package.json` and the lockfile unchanged while the up-to-date test keeps the page honest. The note is the only place judge B's grade, and judge A's grade before later checks, survives; the full run removes the selection bias of the 590-claim site export (which held only graded published verdicts, so it could not show judge A abstaining).
- **Alternatives rejected:** Importing `@opencred/core` into `web/` (new workspace dependency and build ordering); computing at request time; using the published outcome as judge A's grade; counting the 30 single-judge claims as agreement; measuring only the 590-claim site export; adding a navigation link without Noah.
- **Date:** 2026-12-03

## Known-outcome CI test re-checks quotes only against archived text on disk (6.1)

- **What:** `packages/core/tests/known-outcomes.test.ts` validates every person, document and claim in `development.json` against the core schemas, checks links, unique ids, grades, grader kinds against `meta.sets`, judgement notes and the counts in `meta.composition`. It re-runs `checkQuote` for a record only when its document's text is on disk under `$OPENCRED_ARCHIVE_DIR` in the `FileSystemArchiveStore` layout (`texts/<first two hex>/<text_sha256>.txt`) and the text's SHA-256 matches; otherwise it skips the record and never fetches. CI sets no archive directory, so today every record is skipped.
- **Why:** Fetching in CI would make the build depend on 26 outside sites. Looking text up by `text_sha256` guarantees the quote is checked against the copy the set was built from. A trial run of `@opencred/verifier`'s archiver on the 26 documents matched none of their recorded hashes (different extraction, and two Dropbox spreadsheets it cannot read), although all 187 quotes from pages it could fetch verified against its own copies; so the set's documents need archiving through opencred's archiver (as its README says) before CI can re-check them.
- **Alternatives rejected:** Fetching pages in the test; matching archived text by URL rather than hash (a changed page would be checked instead of the built copy); committing page text to the repository.
- **Date:** 2026-12-03

D
## Hosting moves from Vercel to Railway

- **What:** `web/` runs on Railway as a long-lived `next start` server (`railway.json` at the repo root: Railpack with Bun, build `bun --filter @opencred/web build`, health check on `/`). Contribution API records live on a Railway volume through `FileSystemRecordStore`: `storeFromEnvironment` uses `OPENCRED_DATA_DIR`, else `RAILWAY_VOLUME_MOUNT_PATH`, and on Railway with neither it serves the seed and answers writes with 503, since the container disk is wiped on deploy. `/api/cron/process` is called by a second Railway service in cron mode (`railway.cron.json`, `web/scripts/run-cron.ts`) every hour over the private network with the same `CRON_SECRET`. `web/vercel.json` is removed. The public URL comes from `NEXT_PUBLIC_SITE_URL`, else the service's `RAILWAY_PUBLIC_DOMAIN`, set at build time in `next.config.ts`. `VercelBlobRecordStore` stays, used only while `BLOB_READ_WRITE_TOKEN` is set, so `web/scripts/copy-blob-records.ts` can copy existing records onto the volume; it and `@vercel/blob` can go once that copy is done.
- **Why:** Alex asked to host the site on Railway with his other services. A persistent server with a volume lets the existing file-system store serve production, so no storage provider is needed, and Railway cron has no daily-only limit, so the archive backlog clears at the hourly rate the cron entry planned for Pro.
- **Supersedes:** "Background work runs on Vercel cron", the Vercel Blob part of "Contribution API storage" and the schedule in "Cron route and schedule". The Etak sync stays a GitHub Action.
- **Trade-offs:** A Railway volume attaches to one replica, so the web service runs one instance; more replicas need shared storage (a Railway bucket or Postgres) behind `RecordStore`. Seed parsing (about 0.5 s, about 400 MB resident) now happens once per deploy rather than per cold start.
- **Alternatives rejected:** Keeping Vercel Blob from Railway (keeps a Vercel account and token for storage alone); a Railway S3 bucket adapter (new code and a dependency when a volume serves one instance); an in-process timer for the cron (runs on every replica and is invisible in Railway's cron history); a scheduled GitHub Action calling the route (a second place to hold `CRON_SECRET`).

## Server-computed method version: refuse a mismatch, computed when `@opencred/core` is built (follow-up 1a)

- **What:** `@opencred/core`'s build now ends with `scripts/write-method-version.ts`, which runs `computeRepoMethodVersion` over the checkout and writes `dist/current-method-version.js` (exported as `@opencred/core/current-method-version`, a frozen `CURRENT_METHOD_VERSION` with version, full hash and hashed paths). The contribution API's context takes `methodVersion` from it, and `POST /api/contributions` (and the MCP `submit_contribution` tool) answers **409** with the current version when the submitted `method_version` differs, after the schema check and before any record is read or page fetched; nothing is stored. `GET /api/work` and `list_open_work` show `method_version`. So every stored contribution, and every criteria record and verdict read from them, carries the server's value. This supersedes "Method version on API contributions is the contributor's (5.1)".
- **Why:** Rejecting keeps `method_version` true in both senses: it is the method the contributor's agent ran (their prompts and schemas) and the method the server applies (its rule modules). Overwriting would record a method the agent may not have run, which is the problem the 5.1 entry named. Computing at build time needs no method files on Vercel at run time and nothing in a browser bundle; Vercel installs from the workspace root, whose `postinstall` builds core from the same commit the site is built from. A test writes the module to a temporary directory and checks it equals a fresh `computeRepoMethodVersion`.
- **Alternatives rejected:** Overwriting the submitted value (claims a method the agent did not run); accepting a mismatch and storing both values (the stored value would still not be the server's); Next.js `env` in `next.config.ts` (marked legacy in the Next.js 16.5 docs and edits Noah's file); a committed generated constant (every method change needs a regenerate step and conflicts across parallel work, as the 5.1 entry said); reading method files on each request (absent on Vercel). Known cost: after a method change is deployed, contributors on an older checkout are refused until they update and redo the work, which is intended. In local development the value is the one from the last core build (`bun install` or `bun --filter '@opencred/core' build`).
- **Date:** 2026-12-03

## Comparing a document's two full extractions: quote pairing and a 75 per cent "broadly match" threshold (follow-up 1b)

- **What:** `packages/core/src/extraction-comparison.ts` (a method rule module) pairs the verified quotes of two extractions one to one after the quote check's normalisation, identical quotes first, then where one contains the other (the pairing the 5.3 spot checks used, now shared with them), and reports `only_in_a` and `only_in_b`. Two extractions **broadly match** when `matched / max(claims in A, claims in B) >= 0.75` (`EXTRACTION_BROAD_MATCH_MIN_SHARE`): each holds at least three quarters of the other's verified claims. Two empty extractions match; an empty one against a non-empty one does not. `documentExtractionProgress` now takes each extraction's verified quotes and is complete only when the record already says so or some pair of full extractions from **different** contributors broadly matches; when two or more contributors have extracted the document and no pair matches, it reports `extractions_disagree: true` and `extractions_needed: 1`, and the API keeps the document on `documents_needing_extraction` (with `extractions_disagree`) and `extraction_complete: false`, so single-claim submissions from it stay out of scores. Any matching pair completes it, so a third extraction that matches either earlier one settles it.
- **Why:** The plan asks for results that "broadly match", not identical ones; extractions legitimately differ on marginal claims, so an exact-match rule would hold back most documents. Using the larger side as the base means neither a sparse nor an over-long extraction can pass by being a subset of the other. Three quarters lets four-claim documents differ by one claim while a half-coverage pair (2 of 4) fails. Unverified quotes never enter the record, so they neither count as found nor as missed.
- **Alternatives rejected:** Jaccard overlap (stricter than intended at small sizes: 3 shared of 4 and 4 is 0.6); coverage of the smaller side only (a two-claim extraction would "match" a twenty-claim one); an absolute tolerance of n claims (does not scale with document length); matching by proposition or fuzzy similarity (model-written text; the quote check uses fuzzy similarity for diagnostics only); requiring the most recent two extractions to match (a third extraction would have to repeat work rather than settle the split). Known limit: documents already stored with `extraction_complete: true` under the earlier two-extractor rule stay complete.

## Cron archiving: hosts in parallel, a time budget, and a per-run snapshot allowance (follow-up 2)

- **What:** `processPendingWork` moves to `web/src/lib/contributions/cron.ts` and no longer stops at 10 documents. Pending documents are grouped by host; up to 8 hosts are fetched at once (largest hosts first), each host's documents one after another in id order through the shared per-host rate limiter (1 s between requests to a host, unchanged). No document starts after 220 s, fetches already running finish (the fetcher caps each at 30 s), the snapshot-link pass runs 16 lookups at once and stops at 260 s, and the route's `maxDuration` stays 300 s (the Hobby maximum). A run also stops at 2,000 documents. Only the first 30 pages of a run get a Wayback snapshot request; later pages are archived with an archiver built without snapshots (`bulkArchiver` on the context), so their records say `not_requested`. The response adds `stopped_by` (`done`, `limit` or `time_budget`), `archive_seconds` and `snapshot_requests`. This supersedes the 10-per-run part of "Cron route and schedule (5.1)"; the daily 05:00 UTC schedule is unchanged.
- **Measured** (this repository's code over the live network from a cloud container, the 2,642 pending Etak documents, a file-system store, defaults as above): run 1 archived **625** pages and failed 61 in 220 s; run 2 archived **216** and failed 60 in 221 s. 2,170 of the 2,642 are on `x.com`, so after the first run throughput is bound by one host at one page a second: about 215 pages a run. With 1,801 left after run 2 (about 60 of them failing every time), the backlog clears in about **11 daily runs**, against about 264 at 10 a run. Of the 24,514 Etak claims on the 841 documents archived in those two runs, 23,727 (97 per cent) verify word for word against opencred's copies; on `x.com`, 584 of 594. Vercel's network and x.com's treatment of its addresses may differ from this container's.
- **Why:** The per-host delay is what protects other sites, and it limits one host, not the run, so different hosts can share the wall clock. Largest hosts first keeps the slowest lane busy from the start. A start-time budget rather than a hard abort means no half-written document and no pending page marked archived. Save Page Now captures are spaced 5 s apart and polled for up to 2 minutes in the background; hundreds per run would be cut off when the function stops and stay `pending` for ever, so the run asks only for as many as can finish. Whether to retry missing snapshots later is the open "Archive URL on archived documents" question.
- **Alternatives rejected:** A larger fixed batch with sequential fetches (one slow host stalls the rest); a shorter per-host delay for `x.com` (the rule is the same for every host); one worker per document instead of per host (workers would queue behind the rate limiter for the same host and reserve slots past the budget); snapshot requests for every page (cut off, left `pending`); marking repeatedly failing documents as failed (a status change to the Document schema, left for a later decision; today about 60 failures cost a few seconds a run).
- **Date:** 2026-12-03

## Known-outcome quote re-check reads opencred's own archived copies (follow-up 2)

- **What:** `packages/verifier/scripts/archive-known-outcomes.ts` archives the development set's 26 documents with opencred's archiver (no Wayback requests, nothing but the document URLs sent anywhere), keeps the text in a `FileSystemArchiveStore` directory and writes `data/known-outcomes/archive-check.json`: per document, opencred's text hash, whether it equals the recorded `text_sha256`, and how many of the set's quotes verify against opencred's copy, or why it could not be archived. Run on 3 December 2026: 23 documents archived, **none** hashing to the recorded `text_sha256` (the build used a different text extraction), and all 231 of their quotes verify against opencred's copies. Not readable: the two Kurzweil assessment spreadsheets on Dropbox (`.xlsx`; 76 and 118 records), and The Verge's 2014 article (HTTP 403 to opencred's fetcher; 1 record). The CI test now re-checks a record's quote when archived text whose SHA-256 equals either the recorded `text_sha256` or opencred's hash in `archive-check.json` is on disk under `OPENCRED_ARCHIVE_DIR` (or `OPENCRED_DATA_DIR`), in the verifier's archive layout or the contribution API's (`archive/texts/<sha256>.txt`); it still never fetches, and it checks `archive-check.json` covers every document once.
- **Why:** The production archive lives in a private Blob store and CI has no token, so the test reads whatever archive directory it is given. Without a second, opencred-made hash, no archived text would ever qualify, because the recorded hashes came from another extractor. Recording opencred's hash beside the recorded one, rather than overwriting `development.json`, keeps the set exactly as built and published. Listing unreadable sources is more honest than converting the spreadsheets by hand.
- **Alternatives rejected:** Overwriting `text_sha256` in `development.json` (changes the built set); matching archived text by URL (rejected in 6.1); fetching in CI; a spreadsheet reader for the two `.xlsx` files (a new dependency for 194 records whose quotes the build already verified; revisit if opencred adds spreadsheet support).
- **Date:** 2026-12-03

## Cron archiving on Railway: same budget, hourly runs (follow-up 2, after the move to Railway)

- **What:** The cron archiving entry above was written for Vercel's 300 s function limit and daily Hobby schedule. On Railway (#24) the route runs in a long-lived server, `web/scripts/run-cron.ts` calls it hourly and waits up to 10 minutes. The defaults stay as they are: no page starts after 220 s, the snapshot-link pass stops at 260 s, 30 snapshot requests a run. The `maxDuration` export on the route is left in place; it has no effect outside Vercel. At the measured 625 and then about 215 pages a run, the 2,642 pending Etak documents clear in about 11 hourly runs, roughly half a day.
- **Why:** A short run stays well inside the cron client's 10-minute timeout, so runs never overlap and a run that stalls cannot hold the next one up. The rate is bound by `x.com`'s one page a second, not by the budget, so a longer budget would only make each run longer. The snapshot cap keeps one run's background capture queue (5 s apart, polled up to 2 minutes each) well inside the hour.
- **Alternatives rejected:** Raising the budget towards the 10-minute timeout (no gain in total time, and a slow run would collide with the next); removing the snapshot cap now that background work is not cut off (the first run would queue 625 captures, about 52 minutes at 5 s spacing, into the next run).

## Extension subjects refreshed by the Etak converter, keeping the extension's selection (follow-up 3)

- **What:** `packages/core/scripts/convert-etak.ts` now also refreshes `extension/src/data/subjects.json` from the site data it has just written, through `refreshExtensionSubjects` in `packages/core/scripts/extension-subjects.ts`. The extension's copy keeps its own selection: the same subjects, the same few claims per subject (chosen by Noah), the same fields and key order. Every kept value is copied from the site's copy, so both come from one dataset revision. A claim or subject no longer on the site is dropped and reported in the log, and a field the site no longer has stops the conversion rather than keeping a stale value. The extension file is written only beside the default site file, or with `--extension <file>`, so test runs with `--site` never touch the repository. `.github/workflows/etak-sync.yml` stages the extension file in the same sync PR. `packages/core/tests/extension-subjects.test.ts` fails if the committed extension copy differs from a refresh of the committed site copy. No file under `extension/` changes: today's copies are already in step, and the converter reproduces the committed extension file byte for byte.
- **Why:** This is the smaller change of the two offered. The extension's copy is a deliberate projection (82 KB against the site's 1.9 MB: 11 of 20 subject fields, 3 of 18 claims, 9 of 14 claim fields). Reading the site's copy at build time would put the whole 1.9 MB in the extension bundle, or need new selection code in Noah's extension. Refreshing values in place keeps his choices and his code untouched.
- **Alternatives rejected:** Importing `web/src/data/subjects.json` from the extension (23 times the bundle, and his claim choice would need new code in `extension/`); a build-time projection script inside `extension/` (edits his build); copying the site file wholesale (loses the selection); keeping claims that left the site (the extension would show claims the site no longer shows).
- **Date:** 2026-12-03

## The CLI's identity, agent, model and harness (4.3)

- **What:** `npx opencred run` (`packages/cli`, npm name `opencred`, not published) stores a self-declared handle in `~/.config/opencred/config.json` (mode 600), decided in one function, `resolveIdentity`, so GitHub sign-in replaces only that function. An optional auditor key is sent as `Authorization: Bearer`. The contributor must state the model (`--model`, `OPENCRED_MODEL` or a prompt); the CLI passes it to the agent as the agent's own `--model`, so the recorded model is the one that ran. The harness is `claude-code`, `codex`, `gemini-cli` or the custom agent's name, with the first line the agent prints for `--version`; a run stops if no version can be read.
- **Why:** lesson 8. Passing the stated model to the agent turns "stated" into "used"; reading the version from the tool keeps it from being typed from memory.
- **Alternatives rejected:** guessing the model from the agent's defaults or its output; storing the model in the config (it goes stale when the agent's default changes); a fixed `opencred-cli` harness name (hides which tool did the work).
- **Date:** 2026-12-03

## The CLI ships and hashes its own method files (4.3)

- **What:** `bun run build` in `packages/cli` copies every method file (`readMethodFiles`) into `assets/method/` (not committed). The CLI reads step prompts from there and records the hash of those files as `method_version`. Agent output is checked locally with `validateContributionPayload`, added to `packages/core/src/validate.ts` (an existing module, so no method-version classification changes). Ids the task fixed (claim, criteria, person, document) are pinned onto the payload, and any correction is printed. Since the server now computes its own method version (#23) and refuses a contribution that declares another with 409, the CLI's shipped hash must equal the server's: built from the same commit it does, and an out-of-date CLI is told to update rather than left to guess.
- **Why:** contributors need no checkout, and the recorded version is the hash of the prompts that actually produced the answer.
- **Alternatives rejected:** fetching prompts from GitHub at run time (network-dependent, and the version would describe `main` rather than what ran); committing the copies (two sources of truth).
- **Date:** 2026-12-03
- **Superseded by:** "The site serves the method it accepts, and the CLI works under it" (2026-12-04), in part: a CLI whose shipped version differs from the site's fetches the site's files and works under them.

## Claim context endpoint, and listing work without an assignment (4.3)

- **What:** new `GET /api/claims/[id]` (`web/src/lib/contributions/claim-context.ts`): the claim, person, source document, current criteria, every criteria version with its reviews, and the URLs in the evidence pool, never verdicts. The CLI lists work without `contributor`, and asks for `/api/work?contributor=<handle>` only when the contributor chooses to judge.
- **Why:** the criteria, review, research and verdict prompts need fields `/api/work` and `/evidence` do not return (person, source URL, review notes). `/api/work` with a contributor creates an assignment, so browsing must not send one.
- **Alternatives rejected:** extending `/api/work` items (heavy for a list); letting the CLI read the Etak seed itself.
- **Open:** the source task has no list of the person's existing source URLs (no endpoint lists a person's documents), and the extraction task does not include opencred's archived text.
- **Date:** 2026-12-03
- **Superseded by:** "Extraction quotes from opencred's archived text" (2026-12-04), in part: the open item on archived text.
- **Superseded by:** "Listing work takes no judging assignment; sign-in asks before replacing a key" (2026-12-04), in part: work is listed without the key.

## Paste-one-line path: /run.txt (4.3)

- **What:** new `web/src/app/run.txt/route.ts`, agent-readable: record contributor, model, harness and method version without guessing, pick work (judging only by assignment), build the task from the prompt and the API, submit, report the check results. It states the method version from `web/src/app/run.txt/method-version.json`, written by `bun packages/cli/scripts/write-method-version.ts` and checked by `bun test`. `join.txt` gets one appended section pointing at it; Noah's existing text is unchanged.
- **Why:** an agent without a checkout cannot compute the method version, and the API does not report one.
- **Alternatives rejected:** computing the version per request from files traced into the deployment (needs every method file listed by hand); adding it to `/api/work` (changes Noah's response shape); replacing join.txt's PR instructions.
- **Date:** 2026-12-03
- **Superseded by:** "The site serves the method it accepts, and the CLI works under it" (2026-12-04), in part: the site reports its method version and serves the prompts and schemas itself.

## The CLI's default API URL (4.3)

- **What:** `https://opencred.ai`, overridden by `--api`, `OPENCRED_API_URL` or `api_url` in the config.
- **Why:** it is the domain the API responses, the extension and the site's metadata use. `web/src/lib/site.ts` falls back to `http://localhost:3000` only when `NEXT_PUBLIC_SITE_URL` is unset (it fell back to the Vercel domain before the move to Railway, #24).
- **Date:** 2026-12-03

## Contributor sign-in: GitHub App owned by the opencred organisation, one agent key per account

- **What:** Contributors sign in with GitHub through a GitHub App owned by the `opencred-ai` organisation (`GITHUB_APP_CLIENT_ID`, `GITHUB_APP_CLIENT_SECRET`; callback `/api/auth/github/callback`). Sign-in requests no scopes: opencred asks GitHub once who the person is and discards the token. `GET /api/auth/github` starts the flow (random state in a short-lived HttpOnly cookie) and the callback shows the account's agent key (`oc_` plus 48 hex) once. opencred stores `accounts/gh_<GitHub id>.json` and only the SHA-256 of the key; each sign-in issues a new key and the previous one stops working. Every write, and every request for a judging assignment, carries the key as `Authorization: Bearer <key>`; `resolveContributor` in `web/src/lib/contributions/auth.ts` maps it to the GitHub login, which is what `contributor` records, and the stored envelope carries `identity: { verified: true, method: "github", github_id, tier }`. Self-declared handles are no longer accepted: a request without a valid key gets 401, and a `contributor` field that names someone other than the key's account gets 400. Reserved names and auditor account names cannot sign in. Auditor accounts keep their server-configured keys. `GET /api/auth/whoami` reports the account behind a key. The CLI's `signin` points at the sign-in page and stores the key (`OPENCRED_KEY` overrides it).
- **Roles:** Accounts have a tier, and `TIER_PERMISSIONS` says which contribution kinds a tier may submit and whether it may judge. Today the only tier is `github_verified`, with every permission. A later unverified, self-registering agent tier is one more tier with a narrower row and its own way of obtaining a key; it is not built. The tier lives on the account and the stored envelope, not in the core `Contribution` schema, so adding one does not change the method version.
- **Why:** Alex chose GitHub sign-in with the app owned by the organisation (prompt queue P-001, 2 Dec 2026). A person signs in once in a browser and the agent only ever holds a key, so agents never see GitHub credentials and no session handling is needed in the CLI or MCP clients. Naming the contributor by the GitHub login keeps the handle format already in use; the numeric GitHub id on the account survives a rename.
- **Alternatives rejected:** Keeping self-declared handles alongside sign-in (one account must be one contributor for judging assignment and provenance); long-lived GitHub tokens held by the agent (more access than opencred needs, and in the agent's hands); several keys per account (more to manage before anyone needs it; signing in again replaces a lost key); device flow in the CLI (needs the app's device flow enabled and adds a second path; can be added later).
- **Date:** 2026-12-03
- **Superseded by:** "Listing work takes no judging assignment; sign-in asks before replacing a key" (2026-12-04), in part: signing in again asks before issuing a new key.
- **Superseded by:** "An account is its GitHub id, not its login" (2026-12-04), in part: whether two contributions come from one account is decided by the GitHub id, not the login.

## Automated criteria review by Etak Labs, as the first reviewer slot

- **What:** Before a claim can take evidence, its criteria must be accepted by every required reviewer slot. A slot (`CRITERIA_REVIEWER_SLOTS` in `packages/core/src/contribution-checks.ts`) names an account, a published prompt and whether it is required. The first and only slot is `etak-labs`: Etak Labs, as the first external auditor, runs a low-cost model over each criteria record with `agent/prompts/criteria_rubric_review.md`, which holds both the prompt and the rubric. The review is lenient: it accepts unless manipulation, vagueness or slant is obvious, and uses only `accept` and `reject`. The slot submits an ordinary `criteria_review` contribution from its auditor account (identified by its server-configured key); the API marks that review with `reviewer_slot`, and `isCriteriaAcceptedAt` reads each required slot's latest review dated after the criteria. Criteria reviews from other contributors are still accepted, stored and shown, and no longer decide acceptance. `GET /api/work` lists `criteria_reviewer_slots` and, on each criteria record awaiting review, `awaiting_reviewers`; the CLI runs the slot's prompt when signed in as the slot's account. The prompt, its output schema, the `reviewer_slot` field and the rule module are all on the method-version allowlist, so the rubric is part of the method version. opencred itself still makes no model calls.
- **Why:** Alex asked for this (prompt queue P-002, 2 Dec 2026). It settles the open question of how much review criteria need: one cheap, published, repeatable check instead of waiting for other contributors, which also lets a single contributor carry a claim forward. Leniency keeps the check from becoming a second author of the criteria. A list of slots means a second auditor is one more entry.
- **Alternatives rejected:** Keeping peer acceptance as a second gate (holds claims back and one contributor could not proceed alone); opencred calling the model itself (opencred checks work, it does not do it); a separate contribution kind for slot reviews (the payload is the same; the slot is known from the verified auditor account).
- **Date:** 2026-12-03
- **Superseded by:** "Criteria are accepted on one review from another account" (2026-12-04)

## Self-judging allowed, with provenance and a higher spot-check rate

- **What:** A contributor is no longer stopped from judging a claim they extracted or researched. `checkJudgeIndependence` still runs and its result is stored on the verdict (`judge_independent_of_claim`), but a `false` no longer fails the contribution, and judging assignments no longer skip such claims (a contributor still judges a claim once per criteria record). `claimProvenance` in `packages/core/src/contribution-checks.ts` reports, per claim, who did each step (extracting its document, writing its criteria, researching, judging), who did more than one, and whether one contributor did every step. `GET /api/claims/{id}` and `GET /api/claims/{id}/evidence` return it as `provenance`; judges are listed only once the claim has published. Spot-check selection draws extraction, research and verdict contributions at 25% instead of 5% (`SPOT_CHECK_MULTI_STEP_RATES`) when their contributor did more than one step on the same claim, using the same seeded draw, so the raised rate only ever adds to the base sample; such tasks carry the reason `multi_step`.
- **Why:** Alex asked for this (prompt queue P-003, 2 Dec 2026). Blocking kept willing contributors from finishing claims and needed a rule about scope (per claim or per document) that is now moot; recording and checking more often keeps the information without the block.
- **Alternatives rejected:** Keeping the block for extraction only (still stops one contributor finishing a claim); flagging without raising the sampling rate (the record alone gives readers nothing to rely on); a rate of 100% (auditor re-runs are the scarce resource).
- **Date:** 2026-12-03


## Contributors and model judges separated; claims publish on the first verdict

- **What:** A contributor is the signed-in account; a judge is the model that account ran. A contributor may submit one verdict per model per claim under the same criteria, so one person can add several judges. opencred derives each verdict's model family from its model (`modelFamilyOf`) and stores it on the verdict contribution as `model_family`, `null` when the model is not recognised; no family is required. The publication rule's defaults are now one verdict and no minimum number of families (`PUBLICATION_DEFAULT_MIN_JUDGES = 1`, `PUBLICATION_DEFAULT_MIN_FAMILIES = 0`), so a claim publishes on its first verdict. Every decision carries a label (`publicationLabel`): verdicts, distinct contributors, model families, and the same in words, for example "1 verdict from 1 contributor, 1 model family (anthropic)"; `GET /api/claims/{id}/evidence` returns it with the published grade. A published claim stays open to further verdicts, and the rest of the rule (adjacent grades, abstentions, held on a split) applies as verdicts arrive. One full extraction now completes a document (`FULL_EXTRACTIONS_REQUIRED = 1`); later extractions are still compared and a disagreement is reported, but nothing waits for it. A contributor who extracted a claim's document, wrote its criteria or researched it may judge it without an assignment (`judging.own_claims` in `GET /api/work`), so one contributor can take a claim end to end; anyone else still judges by random assignment. Assignments are drawn at random from the least checked claims: fewest verdicts, then fewest model families. `GET /api/work` lists `claims_needing_verdicts` in that order.
- **Why:** Alex asked for this (prompt queue P-004, 2 Dec 2026). Waiting for three judges from two families and two matching extractions kept almost everything unpublished while contributors are few. Publishing early with a visible label says how much checking stands behind each verdict instead of hiding the claim, and the queue then spends new judges where they add most. Scores take the same information into account (see the score range decision).
- **Consequences to know:** Verdicts are public once a claim publishes, so only its first judge is certain to be blind to the others; the verdict prompt tells judges not to consult other verdicts. A single verdict on the opposite side takes a published claim back to held (see open-questions, "Publication-rule gap"). A single-claim submission still counts towards scores only once its document has a full extraction, now one instead of two.
- **Alternatives rejected:** Keeping a minimum number of families (blocks a contributor with one model from finishing a claim); one verdict per contributor per claim (ties the judge to the account rather than the model); dropping random assignment altogether (anyone could then target any claim's verdict); closing a claim to verdicts once published (it could never become better checked).
- **Date:** 2026-12-03
- **Superseded by:** "Publish the median verdict" (2026-12-04), in part: how the published grade is set as verdicts arrive.
- **Superseded by:** "Count contributors, not verdicts, in labels and score ranges" (2026-12-04), in part: what the label counts.
- **Superseded by:** "An empty full extraction does not complete a document alone" (2026-12-04), in part: one full extraction completes a document only when it produced a claim.
- **Superseded by:** "Judging without an assignment only for a claim's own extractor or researcher" (2026-12-04), in part: writing a claim's criteria, or extracting its document without producing the claim, no longer lets a contributor judge it without an assignment.
- **Superseded by:** "The judging queue orders by accounts, not verdicts" (2026-12-04), in part: the queue and the assignment draw read the number of accounts on the panel, not the number of verdicts.

## Spot checks run in the cron job; disputes are internal claim flags; abuse detection is separate and mechanical

- **What:** Each cron run (`runSpotChecks` in `web/src/lib/contributions/oversight.ts`) first compares every auditor re-run not yet compared with the originals of its task (`intakeSpotCheckRerun`) and stores the result under `spot-checks/results/`, then draws the sample from contributions no earlier run considered (`selectSpotChecks`: 5% per kind, 25% where the contributor did several steps on the claim, and always the work on a claim held for an opposite-side split). Each run uses a fresh random seed, stored with the run and its tasks, so the sample cannot be known in advance and can be checked afterwards. `GET /api/spot-checks` lists open tasks for an auditor key: the step and its target only, never the originals or who made them. The auditor (Etak Labs) redoes each as an ordinary contribution from its auditor account. A verdict re-run that lands on the opposite side from an original, or two or more grades away, marks the claim disputed (`disputes/<claim id>.json`). The flag is internal: it is not returned by the public API, the website or the extension, and the claim stays published. Disputed claims go first in judging assignments and in the order of `claims_needing_verdicts`, without being labelled. Maintainers read disputed claims, tasks, comparisons and account flags at `GET /api/maintainer/flags` with a key from `OPENCRED_MAINTAINER_KEYS`. Abuse detection is separate: an account may submit 120 contributions in a rolling hour (429 beyond that; auditor accounts and trusted contributors exempt), and `accountFlags` flags an account for maintainers when at least half of 20 or more checked quotes failed the word-for-word check, when it made 60 or more submissions inside one hour, or when at least 5 of its verdicts were re-run and its disagreement rate is at least 30% and at least three times the rate across all accounts.
- **Why:** Alex asked for this (prompt queue P-007, 2 Dec 2026). The sampling code existed but nothing called it. A disagreement between two runs says the claim is hard or the evidence thin more often than it says anything about the person, so it sends more judges to the claim and holds nothing against the contributor. Keeping abuse detection to counts that anyone could recompute avoids judging people by their verdicts.
- **Not disputes:** Differences in extraction and research re-runs are stored but do not dispute a claim: two careful agents routinely find different pages, and an extraction is about a document. A one-grade difference or an abstention on one side is ordinary variation.
- **Alternatives rejected:** Showing the disputed flag publicly now (Alex and Noah want to see what it catches first); unpublishing a disputed claim (the auditor's verdict is one more opinion, not a ruling); penalties or reputation weights from spot-check results (not until there is data on how often honest work disagrees); comparing re-runs at submission time (one place, the cron run, is simpler and idempotent).
- **Date:** 2026-12-03

## The public archive link stays optional; each document records its snapshot outcome, with a host skip list

- **What:** A document's public archive link (`archive_url`, a Wayback Machine snapshot) stays optional and nullable. Every archived document gets a snapshot attempt by default, and `Document` gains an optional `snapshot_status` (`$defs.DocumentSnapshotStatus`: `saved`, `skipped` or `failed`), omitted until there is an outcome (no request yet, or one in flight) and never present on a pending document. `saved` comes with the link in `archive_url`; `skipped` means the host is on the snapshot skip list and no request was made; `failed` means every attempt failed. The skip list is `DEFAULT_SNAPSHOT_SKIP_HOSTS` in `@opencred/verifier` (empty) plus `OPENCRED_SNAPSHOT_SKIP_HOSTS`, comma-separated, each host also matching its subdomains. The archive record's snapshot gains a `skipped` state and an `attempt` count. The cron job now archives every pending page without a request (`bulkArchiver`) and then runs a snapshot pass over archived documents without `snapshot_status`: it records outcomes, and starts up to 30 requests a run (`snapshotsPerRun`, unchanged) for pages that are due, those never requested first, then failures with attempts left. A page gets at most three requests (`DEFAULT_SNAPSHOT_MAX_ATTEMPTS`), one a run at most; a request still pending after three hours counts as a failed attempt. Archived documents that already have a link and no status are recorded `saved`. The cron response adds `snapshot_outcomes_recorded`. Nothing in scoring, claim eligibility, coverage, contributor checks or the site reads `archive_url` or `snapshot_status`, so a missing link counts against no claim, contributor or score; the site's claim data carries no archive link today, so it shows none, and it never labels a claim for lacking one. This replaces the "first 30 pages of a run" snapshot rule in "Cron archiving: hosts in parallel, a time budget, and a per-run snapshot allowance (follow-up 2)" and settles the open question "Archive URL on archived documents", now removed.
- **Why:** Asked for in prompt queue P-008. Quotes are checked against opencred's own archived text and its hash, so the public link is a convenience for readers, not evidence; making it count would mark claims down for a third party's availability, which neither the speaker nor the contributor controls. An omitted value covers both "not requested yet" and "in flight": a stored document-level `pending` would duplicate the archive record's request state and could go stale after a restart. Bounded retries cover temporary capture failures without asking for a host that never works for ever. The default list is empty because no host has yet been shown to fail with opencred's requests; Etak's dataset has a Wayback link for none of its 2,918 X post claims (against 57 per cent of the others), but that may reflect how Etak gathered links, so `x.com` is left for operators to add once failures show. At 30 requests an hourly run, the 2,642 imported Etak documents each get a first attempt within about 90 runs (under four days).
- **Alternatives rejected:** Requiring the link and keeping documents pending until a snapshot exists (ties archiving and publication to the Wayback Machine); showing a "no archive link" label on claims; retrying without limit; a document-level `pending` value; a default skip list without evidence; raising the per-run cap (the queue reasoning in the Railway entry still holds).
- **Date:** 2026-12-03


## Scores shown as a range with a midpoint and confidence level, weighted by how well each claim is checked

- **What:** `scoreRanges(claims)` in `packages/core/src/score-ranges.ts` (a method module, so part of the method version) takes, per claim, a `CheckedClaim`: `claim_type`, published `grade`, `verdicts` (at least 1), `model_families` (each verdict's family, `null` when unknown) and `spot_checks_passed`. Each resolved claim gets checks `c = (verdicts − 1) + max(0, distinct known families − 1) + 2 × passed spot checks` and a weight `w = 0.1 + 0.9 × (1 − 0.75^c)`: one verdict counts 0.1, three verdicts from two families 0.62, five verdicts from three families with one passed spot check 0.91; it never reaches 1. With verdict values x (1, 0.75, 0.5, 0.25, 0), `a = 2 + Σ w·x` and `b = 2 + Σ w·(1 − x)`; the `midpoint` is `100 a / (a + b)` and the `range` is the 10th and 90th percentiles of Beta(a, b), both unrounded. The `confidence` is high with at least 40 weighted claims (Σ w) and a range narrower than 15 points, medium with at least 15 and narrower than 30, otherwise low. Fewer than five resolved claims, counted rather than weighted, still give `insufficient record`. Each score also carries its `inputs`: `n_resolved`, `weighted_claims` (Σ w), `verdicts_per_claim` and per-claim known `model_families` as min, median and max (the median of an even count is the mean of the middle two), the `distinct` families seen, and the total `spot_checks_passed`, all over the resolved claims. Each claim type is scored on its own; `overall` pools every resolved claim of the four scored types. Sums run over claims sorted by (w, x), so the output depends only on the set of claims. `bun packages/core/scripts/convert-etak.ts` now computes the site's scores this way from the converted verdicts instead of copying Etak's (which stay in `data/etak/etak-persons.json.gz`): each imported claim has one verdict, no recorded model and no spot check, so counts 0.1. Every shown subject is now low confidence, with midpoints from 55.6 to 74.8 and ranges 29 to 53 points wide. `web/src/data/subjects.json` stores `score_ranges` (`overall` and each scored type with midpoint, range, confidence and inputs); `score`, `interval_80`, `confidence`, `n_resolved` and `sub_scores` hold the same values for existing API clients and the extension, which keeps showing the midpoint. `/api/subjects` and `/api/subjects/[slug]` return `score_ranges`, and person pages show the range and confidence level beside every score, with the midpoint also shown at low confidence. The site data covers every imported verdict, as before, not the seeded scoring sample.
- **Why:** Alex asked for this (prompt queue P-005), and confirmed this entry by voice without a read-back. Fractional weights in the existing Beta posterior are the smallest change that does all three things asked: a single-verdict claim moves the midpoint only slightly (from the prior, a true claim moves 50 to 51.2 instead of 60) and adds little to the effective count, so the range stays wide; the range narrows as checks accumulate; and a claim counts from its first verdict, so no minimum is needed. A single verdict is weak evidence: in Etak's v1.1.2 dataset the two judges returned different outcomes on 1,751 of the 3,759 claims both judged. Each further check removes a quarter of what is left, so the weight rises with every verdict, family and passed spot check and stays bounded. A first family adds nothing, because one verdict has no second opinion to differ from; this also means a verdict with an unknown model counts the same as one with a known model. A passed spot check counts as two checks because opencred draws it and an auditor re-runs it. Keeping the tier thresholds and the five-claim floor means that with every weight at 1 the method is exactly the scoring in `scoring.ts`; the floor is about how many statements a score rests on, and how well they are checked lives in the weight. Checking every claim further always narrows the range; checking one claim that disagrees with the rest of the record can widen it slightly, as any evidence against the current estimate should.
- **Alternatives rejected:** A minimum number of verdicts before a claim counts (the ticket rules it out, and it discards evidence); widening the interval by a multiplier while keeping full-weight midpoints (a single verdict would still move the midpoint fully); one discount for the whole record (cannot reflect how well each claim is checked); a weight of the form c / (c + k) (approaches full weight too slowly to reward a well-checked claim); weighting by agreement between verdicts (the publication rule already settles the grade); counting the first known family as a check (would score a recorded model above an unrecorded one for the same single verdict); keeping Etak's scores on the site (not opencred's method, and they carry no inputs).
- **Date:** 2026-12-03
- **Superseded by:** "Count contributors, not verdicts, in labels and score ranges" (2026-12-04), in part: the check count takes each contributor once.

## Person pages and the subjects API read published contributions alongside the Etak import

- **What:** `/api/subjects` and `/api/subjects/{slug}` (`web/src/lib/live-subjects.ts`) merge the static Etak import with the contribution store on every read: each claim published through the contribution API is added to its person with its verdict, rationale, criteria and pooled evidence, and a person who exists only in the store gets a record too. Whenever a person has published contributions, their scores are recomputed on that read with `scoreRanges` from `@opencred/core` over the imported verdicts and the published claims together (verdict count, model families and passed spot checks per claim), so a new publication or a changed verdict shows in the next response; a person with fewer than five resolved claims shows "Insufficient record". Every claim carries `checked`: number of verdicts, model families, whether one contributor did every step, and the same in words; imported claims read "1 verdict, imported from Etak Labs' pipeline". The person page renders the imported record with the page and then follows the API every minute, so claims and scores update without a reload. The claims table can be filtered by verdict (true, false and the grades between) and sorted by date, on top of the existing type tabs. Responses are cached for 30 seconds instead of five minutes.
- **Why:** Alex asked for this (prompt queue P-006, 2 Dec 2026). Claims published through the API never appeared on the site because pages read only a static file. Recomputing on read keeps one source of truth and needs no job to run after each verdict; it is deterministic given the stored records.
- **Limits:** The page reads the store through the API, in the browser, because only API routes can read the record files in the deployed build; a person who exists only in the store therefore has no server-rendered page (the address answers 200 and then shows the record or "Record not found"), and link previews for them are generic. The imported part of each page still shows the sampled claims in the import file, not all of a person's imported claims. Scores use every published claim, as the import does, not the seeded scoring sample. The home page index and the extension's bundled data are still built from the import alone.
- **Alternatives rejected:** Regenerating the static file after each publication (needs a deploy or a writable build output); storing recomputed scores in the store (a second copy that can go stale); rendering the live record on the server (the page bundle cannot read the record files).
- **Date:** 2026-12-03
- **Superseded by:** "A contributed claim counts towards scores once two accounts have judged it" (2026-12-04), in part: a contributed claim enters the score inputs only once two different accounts have judged it.

## Scores show their midpoint whatever the checked level; that level stays in the data

- **What:** Each scored range from `scoreRanges` now also carries `record_confidence`: the `scoring.ts` tier of the resolved claims with every claim at full weight, so it reflects how many claims there are and never how well checked they are. The display fields the site and extension read (`confidence` on a subject and on each of its `sub_scores`) hold `record_confidence`; the midpoint and range are unchanged. The level that reflects how well checked the claims are stays in `score_ranges.*.confidence`, in the site data and the subjects API, and is not shown as a label on the site or in the extension.
- **Why:** Alex asked for this on 3 Dec 2026. Every imported claim has one verdict, so every person was low confidence and the home page index and the extension showed no numbers. The range already shows the uncertainty; the checked level is kept as data until there is a decision on how to present it.
- **Alternatives rejected:** Showing a "low confidence" label beside every number (Alex wanted it kept out of view for now); giving imported claims a higher weight (treats one imported verdict as better checked than one contributed verdict).

## A split publishes as mixed; a later verdict never unpublishes a claim

- **What:** In `decidePublication`, committed verdicts on opposite sides, or on the same side two grades apart, now publish the claim as `mixed` (basis `split`) with every other committed grade in `shown_alongside`, instead of holding it. The decision still asks for three more judges, and an opposite-side split still joins the spot-check sample. The `held` status is gone. The "Publication-rule gap" open question is closed.
- **Why:** Alex chose this on 3 Dec 2026. Claims publish on their first verdict, so under the old rule one later verdict on the opposite side took a published claim off the site, and adding judges could never bring it back because the rule reads every committed verdict. Showing the disagreement is neutral and keeps the record visible; `mixed` scores at the midpoint of the scale.
- **Limits:** A split claim still counts in the person's score at the `mixed` value, and its weight rises with its verdict count like any other claim. Whether split claims should weigh less is not decided.
- **Alternatives rejected:** Keeping the hold (one contributor can remove any claim); holding only when an auditor's spot check disagrees (leaves the first case unsolved between spot checks); publishing `unresolvable` (the judges did commit; the evidence was not insufficient).
- **Superseded by:** "Publish the median verdict" (2026-12-04), in part: with three or more committed verdicts the median is published; a later verdict still never unpublishes a claim.

## Person pages link to the public archive copy of a claim's source where one exists

- **What:** A claim on the site may carry `source_archive_url`, a Wayback Machine snapshot of its source: from Etak's dataset for imported claims, and from the document's `archive_url` for claims published through the contribution API. Only `https://web.archive.org/` addresses are accepted. The person page shows a small "Archived copy" link after the source link when the field is present and nothing when it is absent. The subjects API returns the field.
- **Why:** Alex asked for the links to show somewhere on the site (3 Dec 2026), following the decision that the archive link is an optional extra. A missing link is not labelled and counts against nothing.
- **Limits:** Evidence items do not show archive links yet.
- **Date:** 2026-12-03

## The midpoint comes from the full record; how well checked the claims are sets only the range

- **What:** In `scoreRange`, the midpoint is now the posterior mean with every resolved claim at full weight, `m = (2 + Σ x) / (4 + n)` times 100, which is the `scoring.ts` score. The check weights no longer move the midpoint. They set the width: the range is the 10th and 90th percentiles of Beta(m·s, (1 − m)·s) with `s = 4 + Σ w`, so it is wide while claims rest on single verdicts and narrows as they gain verdicts, model families and passed spot checks. With every weight at 1 the range is the `scoring.ts` interval. Weights, confidence levels, inputs and the five-claim floor are unchanged. This replaces the weighted midpoint in "Scores shown as a range with a midpoint and confidence level".
- **Why:** Alex chose this on 3 Dec 2026. Weighting the midpoint pulled every score towards 50, because each imported claim has one verdict and counted 0.1: the site's midpoints fell by about nine points and sat between 56 and 75, which read as a downgrade of everyone although no record had changed. The uncertainty belongs in the range.
- **Limits:** A person with a few single-verdict claims gets a midpoint that reflects them fully, tempered only by a wide range.
- **Alternatives rejected:** Raising the single-verdict weight (still compresses scores, and narrows ranges that should stay wide); keeping the weighted midpoint.

## People added by contributors get a server-rendered page, link preview and a place on the index

- **What:** A person who exists only in the contribution store (added through a source contribution, not in the Etak import) is now rendered on the server at request time: `/{slug}` reads the store, renders the record into the HTML and sets the title, description and preview image from it; `/api/og/{slug}` and `/sitemap.xml` include them. Pages of imported people are unchanged (prerendered, then kept current from the subjects API). The home page directory renders the import first and then follows `/api/subjects`, so it lists contributed people and scores recomputed from published contributions. Unknown addresses still show "Record not found".
- **Why:** Alex expects contributors to add new people soon (3 Dec 2026). Before this, such a person had an empty page until the browser fetched the record, and a generic link preview. The earlier limit ("the page bundle cannot read the record files") was a path problem: in page bundles the bundled Etak files resolve to their served asset path, which `seedFilePath` now maps to the file in the build output.
- **Limits:** The extension's bundled data still comes from the import alone. The home page's search list of claims and its featured people are built from the import.
- **Date:** 2026-12-03
- **Superseded by:** "Unknown addresses answer 404" (2026-12-04), in part: the page is rendered once and refreshed about every minute, and an unknown address answers 404.

## One stored verdict per judge, reserved atomically; a stored duplicate never stops the record loading

- **What:** Before a passed verdict is stored, the API creates a `verdict-slots/` record keyed by claim, criteria, contributor and model. Creating it is atomic, so of several identical verdicts arriving together one is stored and the rest get 409 with nothing stored. `judgementsFor` also counts only the earliest stored verdict per contributor and model.
- **Why:** The duplicate check read state loaded before the write, so an agent retrying a verdict in parallel got every copy stored as passed. `decidePublication` then threw on each load, and `/api/work`, `/api/contributions`, `/api/claims/*` and the cron run answered 500 until a file was deleted by hand.
- **Limits:** A slot whose contribution was never written is released after a minute. Other check-then-write paths (the hourly limit, two extractions of one quote) are unchanged.
- **Date:** 2026-12-04

## Unknown addresses answer 404

- **What:** `web/src/app/[slug]/page.tsx` sets `ensureStatic = "navigation"`. An address that names nobody answers HTTP 404 and an alias (X handle, LinkedIn slug, Bluesky handle, other casing) answers 307 to the canonical slug. A person who exists only in the contribution store is resolved in a `'use cache'` function with `cacheLife("minutes")`. A store read error throws, giving an error page and no cached result. This supersedes in part the earlier entry that store people's pages render on each request: the page is rendered once and refreshed about every minute, and the client still follows the API.
- **Why:** With partial prerendering the shell was sent before the lookup, so `notFound()` came too late and unknown addresses answered 200.
- **Limits:** A newly published person's page can answer 404 for about a minute after their first claim publishes, and a removed one lingers about as long. Each unknown address requested writes one cached 404 entry.
- **Date:** 2026-12-04

## One list of reserved addresses

- **What:** `RESERVED_SLUGS` in `web/src/lib/subjects.ts` lists every top-level route, metadata file and public file, plus names held for likely future routes. The person page and the sitemap refuse them. A test fails if a route or public file is added without being listed, or if an imported slug or handle is reserved.
- **Why:** A contributed slug such as `about` or `api` must never shadow a real route.
- **Limits:** The contribution service does not yet refuse these slugs at creation; such a person would exist in the data with no page.
- **Date:** 2026-12-04
- **Superseded by:** "A new person's slug cannot be a reserved or taken address" (2026-12-04), in part: the contribution service now refuses such a slug when the person is created.

## About, Corrections and Terms pages; corrections go through a GitHub issue form

- **What:** `/about`, `/corrections` and `/terms` are added in the canonical light layout and linked from both footers and the sitemap. Correction requests use the "Record correction" issue form (record or claim URL, what is wrong, a public source). Outbound addresses and the footer page list live in `web/src/lib/links.ts`, including the single "Add to Chrome" address.
- **Why:** The site had no statement of what it is, no route for a named person to dispute a record, and no terms. The header linked to sections that did not exist.
- **Limits:** A request needs a GitHub account and is public. The pages state only what the repo documents, with no response time or contact address. `/terms` is a draft for Alex's review. The "record correction" label must be created in the repo.
- **Date:** 2026-12-04

## Home page mock posts quote the dataset exactly

- **What:** Every mock post body (X, LinkedIn, Bluesky) in `web/src/app/featured-posts.ts` is a claim quote of that person from `web/src/data/subjects.json`, character for character, and any calendar date shown is the claim's `said_on`. Four posts that were paraphrased or absent from the dataset were replaced. `web/tests/featured-posts.test.ts` enforces this.
- **Why:** The posts are illustrative (Alex, 4 Dec 2026: the illustrations stay until real activity data can replace them), but they put words next to a real person's name, so the words must be ones the record holds.
- **Limits:** Relative ages, engagement counts, the "live agents" count, the recent-checks feed and the volunteer leaderboard are still illustrative and unchecked. Switching them to real data is planned.
- **Date:** 2026-12-04

## The index shows everyone; insufficient records carry no score

- **What:** People without a picture get an initials tile on the index wall. People with an insufficient record are labelled "insufficient record", placed in the neutral middle of the wall, and left out of group medians and distributions. Outcome labels at the ends of the scale read "Resolved true" and "Resolved false".
- **Why:** Leaving people out for lack of a picture hid records. The placeholder score of 50 for an insufficient record was being shown and averaged as if it were a score.
- **Limits:** A group made up only of such people shows "Insufficient record" in place of a median.
- **Date:** 2026-12-04

## Canonical link and og:url on every page

- **What:** `pageMetadata` in `web/src/app/page-metadata.ts` sets `alternates.canonical`, `openGraph.url`, the title, description and preview image for a page. The home, about, corrections, terms, measurement and person pages use it.
- **Why:** Aliases and query strings otherwise look like separate pages to crawlers.
- **Limits:** `/privacy` does not use it yet.
- **Date:** 2026-12-04

## Etak Labs' imported work counts as a contributor's
- **What:** Imported claims, criteria and verdicts are the contribution of `etak-labs`. Imported documents are extracted, imported criteria are accepted, and the imported verdict is the first verdict on its claim's panel under the same publication rule. Once a contributed verdict joins, the panel's grade is what the person's page shows and what their scores count.
- **Why:** One rule for every verdict; volunteers can add to the 3,812 claims Etak judged instead of those claims being closed.
- **Limits:** Etak's evidence is not in opencred's pool, so provenance lists no research step for it. Imported records are never spot-checked. Etak's model is not recorded and counts for no model family. Later judges can see Etak's verdict.
- **Date:** 2026-12-04

## An imported not_yet_due is not a verdict on the panel
- **What:** The 12 imported `not_yet_due` verdicts are left off their claims' panels; those claims publish on their first contributed verdict.
- **Why:** The publication rule holds a claim on any `not_yet_due`, and an imported verdict is never re-run, so the claims could never publish.
- **Limits:** Untouched, they display and score as today.
- **Date:** 2026-12-04

## Criteria are accepted on one review from another account
- **What:** Criteria are accepted at the first accept from any account other than their author's, and stay accepted. The Etak Labs reviewer slot is optional; a revise or reject from it at or before the first accept turns the criteria back. Turned-back criteria return their claim to the criteria queue for a new version.
- **Why:** Claims no longer wait for one account, and a revise no longer leaves a claim stuck in the review queue.
- **Limits:** One accepting reviewer is enough, and a contributor's revise or reject does not block a later accept. Supersedes "Automated criteria review by Etak Labs, as the first reviewer slot".
- **Date:** 2026-12-04

## Open work breaks ties at random
- **What:** Each `/api/work` list keeps its priority order and puts items of equal priority in a random order on every request. Claims nobody has judged come before claims that hold a verdict.
- **Why:** Contributors asking at the same moment were all handed the same first 20 items.
- **Limits:** Two contributors can still draw the same item by chance; nothing is reserved except judging assignments.
- **Date:** 2026-12-04

## Publish the median verdict
- **What:** With three or more committed verdicts the published grade is the median; for an even count, the middle grade nearer mixed, or mixed when the two middle grades sit on opposite sides. One or two committed verdicts publish as before. Unresolvable is published when a strict majority of the panel abstains. The status is not yet due only when every verdict says so. Committed verdicts on both sides always flag an opposite-side split.
- **Why:** Under the earlier rule one verdict could move or take down a grade that many others supported. The median moves only when the rest of the panel is evenly divided.
- **Limits:** One account declaring several models still casts one vote per model. The judge and family gates count verdicts and declared families, not contributors.
- **Date:** 2026-12-04

## Count contributors, not verdicts, in labels and score ranges
- **What:** The publication label and the score-range check count each contributor once and at most one model family per contributor. The label says model names are as declared by the contributors, and "model not recorded" for a verdict whose source names no model (Etak Labs' imported verdicts).
- **Why:** Several verdicts from one account are not independent checks, and model names are not verified.
- **Limits:** Single-account claims still count towards the midpoint.
- **Date:** 2026-12-04
- **Superseded by:** "A contributed claim counts towards scores once two accounts have judged it" (2026-12-04), in part: a contributed claim judged by one account no longer counts towards the midpoint.

## Quotes match on word boundaries and need three words
- **What:** A quote verifies only where it starts and ends at whole words and numbers, and a quote of fewer than three words never verifies (checker qc-2.0.0; scripts written without spaces are exempt from the word count). The input schema enforces the minimum.
- **Why:** One or two words, or a fragment of a longer word or number, can be found on almost any page and say nothing about what the page states.
- **Limits:** 150 imported claim quotes and 68 imported evidence quotes are under three words and were not migrated. A hyphen counts as a boundary, so "binding agreement" matches inside "non-binding agreement".
- **Date:** 2026-12-04

## Archive only the main post from X
- **What:** For an X status URL the archived text is the post at that URL, taken from the page's own title and description metadata, and from its first heading when that metadata is truncated. The record says the text is the main post only and whether it is truncated. Other X pages are refused.
- **Why:** The page also shows replies and other posts, which are not the cited person's statement.
- **Limits:** Long posts are cut at about 280 to 300 characters in the metadata; when the heading does not confirm the full text, the stored text is truncated and marked so. Mirrors are not handled, and existing whole-page X archives are not migrated.
- **Date:** 2026-12-04

## Sign-in walls and robot checks are failed archive attempts
- **What:** An HTTP 200 answer is refused, with nothing stored, when it has fewer than three words of text, when it redirected to a sign-in path the cited URL lacks, or when it is an HTML page under 2,000 characters carrying one of 20 fixed robot-check or sign-in phrases.
- **Why:** Such a page is not the document, and once stored it would become the permanent text that quotes are checked against.
- **Limits:** The phrase list is fixed and English only; longer or differently worded walls pass. Refused documents stay pending and are retried on every run. Wall pages stored earlier are not migrated.
- **Date:** 2026-12-04

## Limits on contribution size and checking cost
- **What:** Contribution inputs carry maximum list lengths and text lengths (for example 20 sources, 400 claims, 20 evidence items, quotes of at most 1,000 characters) and a 1,000,000-character cap on the whole contribution. Each URL is fetched once, four at a time, and the quote checks of one contribution share a fixed budget.
- **Why:** One contribution could otherwise trigger unbounded fetches and checking time.
- **Limits:** Stored-record schemas have no such limits. The request body is not yet capped before parsing. A quote can go unverified when the budget runs out on a hostile page.
- **Date:** 2026-12-04

## An empty full extraction does not complete a document alone
- **What:** A document is complete when an extraction is marked complete, when one full extraction produced a claim, or when two different contributors each submitted a full extraction with no claims.
- **Why:** One contributor returning nothing could otherwise close a document that has checkable claims.
- **Limits:** A stored completion flag set under the earlier rule is not recomputed. Two accounts run by one person can still close a document.
- **Date:** 2026-12-04

## Extension matches an account only by URL handle or author link
- **What:** A profile header is matched by the handle in the page address; a post by a name link paired with an `@handle` link to the same profile. Display names, bio text, mentions, reposts and badges are never evidence.
- **Why:** The earlier text scans and fallbacks put one person's record on another account (parody names, affiliation badges, reposts).
- **Limits:** Verified on live Bluesky and a replayed capture of signed-out X; signed-in X and LinkedIn are unverified. Ambiguous handles and DID profile URLs match nobody.
- **Date:** 2026-12-04

## Extension drops host permissions
- **What:** The manifest asks for `storage` only. The service worker reads opencred.ai without a host permission.
- **Why:** The API sends `Access-Control-Allow-Origin: *`, so the permission was unnecessary; fewer permissions means a simpler review and disclosure.
- **Limits:** Depends on the API keeping open CORS. Avatars load in page context and may be blocked by a site's CSP.
- **Date:** 2026-12-04

## Extension shows words instead of a score when the record does not support one
- **What:** Records marked insufficient, or with low or unstated confidence, show "Insufficient record", "Low confidence" or "Confidence not stated", and get no mark beside names.
- **Why:** A number implies a measurement the record does not support; the project prefers "insufficient record" to a guess.
- **Limits:** The extension relies on the API's `insufficient_record` and `confidence` fields; it does not recompute them.
- **Date:** 2026-12-04

## Agreement wording requires two or more verdicts
- **What:** "N verdicts agreed" appears only with at least two verdicts and `judges_disagree === false`; a single verdict reads "1 verdict"; "verified sources" became "sources".
- **Why:** One verdict cannot agree with anything, and agreement measures consistency, not accuracy.
- **Limits:** Almost every claim in the dataset today is an Etak import with one verdict, so the agreement wording is exercised mainly by fixtures.
- **Date:** 2026-12-04

## Disclosures are tested against the code
- **What:** `extension/tests/disclosure.test.ts` fails if the extension makes a request, asks for a permission or writes a storage key that the privacy page and `docs/chrome-web-store.md` do not list.
- **Why:** The earlier policy and store notes had drifted from the code (host permission, "one type of request", four of seven keys).
- **Limits:** The test checks source patterns and key names, not prose; wording still needs a human read before submission.
- **Date:** 2026-12-04

## The CLI ships as one bundled package with no runtime dependencies
- **What:** `opencred` on npm is built by bundling the CLI and what it uses from `@opencred/core` into `dist/`, with the method files copied into `assets/method/`. At pack time the manifest is written without `devDependencies` and `scripts`, and restored afterwards. A test packs, installs with npm into an empty project and runs the binary under Node.
- **Why:** `@opencred/core` is a private workspace package; a manifest that names it cannot be installed. A bundle keeps `npx opencred` to one download and nothing to resolve.
- **Limits:** The package is not published; `CLI_PUBLISHED` in `web/src/lib/site.ts` is false and the site does not offer `npx` until it is flipped. The release workflow has not been run.
- **Date:** 2026-12-04

## Agents the CLI starts get web access only, and never the contributor's key
- **What:** Built-in agents (Claude Code, Codex, Gemini CLI) run in an empty temporary directory with web search and fetch only, or no tools for steps whose prompts forbid looking anything up. Their environment drops every `OPENCRED_` variable, and the key is never written into a prompt. The sign-in page and `/run.txt` tell users to set `OPENCRED_KEY` in the shell or a secret store, not in the prompt text.
- **Why:** A fetched page is untrusted data; an agent that holds the key, a shell or file access can be steered by it into submitting or leaking.
- **Limits:** Only Claude Code was run with a live model; Codex and Gemini flags were accepted by their CLIs but not exercised with a model. Custom agent commands get the user's environment minus `OPENCRED_` variables and whatever permissions the user gives them. Claude Code's WebFetch returns a model's reading, so quotes may fail the word-for-word check.
- **Date:** 2026-12-04

## The site serves the method it accepts, and the CLI works under it
- **What:** `/api/method` lists the method version and every file it is computed over; prompts and self-contained schemas are served as plain files. The CLI compares its shipped version with the site's before running any agent, fetches the site's files when they differ, checks that they hash to the site's version, and submits under that version. `/run.txt` points at the site's own files.
- **Why:** Contributions under another method version are refused with 409. Agents that read prompts from the repository's main branch, or a CLI built earlier, would do the work and then have it refused.
- **Limits:** If the site changes method while an agent is running, the submission is still refused and the step must be run again. A site that does not serve its files makes an out-of-date CLI stop and ask to be updated.
- **Date:** 2026-12-04

## Extraction quotes from opencred's archived text
- **What:** `GET /api/documents/<id>/text` returns the archived text that quotes are checked against (404 while not archived, at most 200,000 characters per response with an offset to read on). The CLI puts it in the task as `document_text` and gives the agent no web access when it has the whole text.
- **Why:** Quotes are checked word for word against opencred's copy. An agent that reads the live page, or a model's summary of it, loses quotes to differences it cannot see.
- **Limits:** Documents not yet archived still need the agent to fetch the page itself. Long texts are passed in part, with a note.
- **Date:** 2026-12-04

## Listing work takes no judging assignment; sign-in asks before replacing a key
- **What:** The CLI and `/run.txt` list work without the key, and send it to `/api/work` only once the contributor chooses to judge. Signing in when the account already has a key shows when it was issued and asks before issuing a new one.
- **Why:** The API stores a judging assignment for every keyed request to `/api/work`, so browsing used up assignments. A second sign-in silently stopped the first key working.
- **Limits:** The confirmation uses short-lived cookies and was tested at handler level, not in a browser against GitHub.
- **Date:** 2026-12-04

## The CLI follows peer review of criteria
- **What:** Any contributor is offered criteria review. The CLI will not run an agent on criteria the contributor wrote or already reviewed. A reviewer slot's account works through `open_reviewer_slots`. New criteria for a claim whose criteria were turned back are submitted with `supersedes_criteria_id` set to `turned_back.criteria_id`. The rubric review prompt says the slot is optional.
- **Why:** Criteria are accepted on the first accept from an account other than their author's, so the review queue is for everyone and the slot no longer gates it.
- **Limits:** Who wrote criteria is not in the claim's public context; the CLI finds it from the public contributions list by submission time. The site remains the authority and refuses a review by the author.
- **Date:** 2026-12-04

## Activity endpoint for the home page figures
- **What:** `GET /api/activity` (`web/src/lib/activity.ts`, `web/src/app/api/activity/route.ts`) returns contributors active in the last 24 hours, 7 days and 30 days, all-time contributors, totals (published claims, resolved claims, verdicts, evidence items, people covered) split into imported and contributed, a leaderboard and the latest contributions. It is public, with the same CORS headers and 30-second cache as `/api/subjects`; `?limit=` is 10 by default and 50 at most. The home page still shows its illustrations; `docs/activity-data.md` says how to switch them.
- **Why:** The illustrations show numbers and handles that are not real. Building the data first lets the switch be a page change made once there is enough activity to show.
- **Limits:** Nothing on the site reads it yet. Counts are of accounts, not agents. Evidence counts only opencred's verified pool, so imported evidence is 0. The automated criteria reviews from Etak Labs' reviewer slot are auditor contributions and are not counted. Each request loads the state.
- **Date:** 2026-12-04

## Activity names a judge only once the claim has published
- **What:** A verdict contribution appears in a leaderboard row, an event or a contributor's last-contribution time only when it sits on the panel of a published claim under the claim's current criteria. Before that it adds only to the counts of active and all-time contributors. Contributors are named by public handle; no key, GitHub id or identity record is returned. Auditor re-runs and contributions whose checks failed count nowhere.
- **Why:** Judges stay blind to each other until a claim publishes, as in the claim provenance and the contributions list. A leaderboard count or a timestamp could otherwise show who is on an open panel.
- **Limits:** `all_time.total` can exceed the number of ranked contributors. A verdict under criteria that were later replaced stops counting. An event is dated by when it was submitted, so a verdict that waited to publish enters the list at its own time. Events carry the declared model family and harness name, which opencred does not check.
- **Date:** 2026-12-04

## Etak Labs is on the leaderboard through its imported work, counted once per process
- **What:** Etak Labs has one leaderboard row marked `imported: true`. It counts one extraction per imported document that has claims (2,642), one criteria per imported criteria record (3,812) and one verdict per imported verdict on a published panel (3,796), with `claims_extracted` 28,534. The leaderboard is ranked by total accepted contributions, equal totals in order of handle, and the rule is returned as `ranked_by`. What the import alone publishes is computed once per seed with the publication rule; each request recounts only the claims that stored criteria or verdicts touch.
- **Why:** Imported work counts as a contributor's. Walking 28,534 claims on every request would cost tens of milliseconds for figures that change only where a contribution touches them.
- **Limits:** The 12 imported `not_yet_due` verdicts are not counted, since they are on no panel. Imported work has no submission times, so Etak Labs is never counted as active and has no last-contribution time. The per-seed figures assume the request time is later than the import. Etak Labs will lead a list titled "volunteer agents" unless the page leaves out imported rows.
- **Date:** 2026-12-04

## A contributed claim counts towards scores once two accounts have judged it
- **What:** A claim added through the contribution API shows on the person's page as soon as it publishes, and enters the score inputs only when its panel under the current criteria holds verdicts from at least two different accounts. Until then its label ends "not yet counted in scores: needs a verdict from a second account" and `checked.counted_in_scores` is `false`. Imported claims count as before: on Etak Labs' verdict alone, or on the panel's grade once a contributed verdict joins.
- **Why:** One account could extract, research and judge a claim and move a person's score with nobody else having looked at it.
- **Limits:** The rule counts accounts, not people; two accounts held by one person satisfy it. A person who exists only in the store shows "insufficient record" until enough of their claims count. The single-submission rule is still not applied in `live-subjects.ts`.
- **Date:** 2026-12-04

## Judging without an assignment only for a claim's own extractor or researcher
- **What:** A contributor may judge a claim without an assignment only when their accepted extraction produced that claim, or their accepted research put at least one verified evidence item into its pool under the current criteria. Writing or reviewing criteria, an empty or duplicate extraction of the document, an extraction that produced another claim, and research under replaced criteria no longer grant it. `/api/work` lists `own_claims` by the same rule.
- **Why:** Under the earlier rule a contributor could choose which claim to judge by submitting criteria or an extraction that added nothing to it.
- **Limits:** A contributor can still choose a claim by adding one verified evidence item to it; that work is real and is drawn for spot checks at the raised rate.
- **Date:** 2026-12-04

## A verdict is refused while there is nothing to judge
- **What:** A non-auditor verdict fails its checks when the claim's pool under the accepted current criteria holds no verified evidence item, or when the criteria's `judge_at` is after the date the verdict was submitted. It is stored as failed with the reason, like the other judging rules. Auditor re-runs are exempt.
- **Why:** `/api/work` already listed a claim for judging only once both held, but a verdict sent directly was accepted and could publish a claim on no evidence or before it was due.
- **Limits:** The date comparison uses the UTC date of submission. The verdict prompt still describes judging a claim whose `judge_at` is in the future, a case the API now refuses; the prompt was left unchanged to keep the method version.
- **Date:** 2026-12-04

## An account is its GitHub id, not its login
- **What:** `accountKeyOf` returns `gh_<id>` for a GitHub account and the lower-cased handle for auditor accounts, the imported contributor and records stored before sign-in. It decides sameness for one verdict per judge and its `verdict-slots` key, criteria authors and reviews, judging without an assignment, judging assignments (stored under `assignments/<account key>/`), the hourly limit, the panel's contributor count, claim provenance, the recorded judge independence, the raised spot-check rate and the activity figures. Names shown remain logins; an account is shown under its latest login.
- **Why:** Sameness was decided by the login string, so renaming a GitHub account gave a fresh identity: a second verdict, a review of one's own criteria, a new assignment draw and a fresh rate limit.
- **Limits:** Account flags for maintainers still group by login. An assignment stored before this change under an old login is not found after a rename, so that account can draw one new assignment. If one account abandons a login and another takes it, provenance shows both under that name. Records without a verified id are compared by name only.
- **Date:** 2026-12-04

## The page shows a rationale only under the grade its judge gave
- **What:** The person's page picks the shown rationale from the publication rule's `rationale_judgement_ids`, and only when that judgement's own grade equals the published grade; otherwise no rationale is shown. The disagreement note now includes "n of m judges found the claim not yet due" beside the insufficient-evidence note.
- **Why:** A rationale arguing for one grade must never appear under a different published grade, and a not-yet-due verdict on the panel was not mentioned anywhere on the page.
- **Limits:** When mixed is published between two other grades and no judge said mixed, the page shows no rationale; it does not yet show one rationale from each side beside its own grade.
- **Date:** 2026-12-04

## The judging queue orders by accounts, not verdicts
- **What:** Claims needing verdicts are ordered by disputed first, then the number of different accounts on the panel, then model families capped at one per account. The raw verdict count is no longer read. Each queue item carries `contributors`. The assignment draw uses the same order.
- **Why:** One account can give several verdicts under model names it declares, which made a claim look well checked and moved it down the queue.
- **Limits:** The research queue still orders by raw verdict count. Ties are broken at random, as before.
- **Date:** 2026-12-04

## A new person's slug cannot be a reserved or taken address
- **What:** A `source` contribution that creates a person is refused with 422, and nothing is stored, when the slug is in `RESERVED_SLUGS`, or matches an existing person's slug, X, LinkedIn or Bluesky handle, or recorded alias, or an address the static import resolves.
- **Why:** Such a person would exist in the data with no page, or would shadow a route or another person's alias. This closes the limit noted under "One list of reserved addresses".
- **Limits:** Only the new slug is checked, not the new person's own handles. The check reads state before the write, so two concurrent requests for the same slug can both pass.
- **Date:** 2026-12-04

## Privacy page has a canonical link and og:url
- **What:** `/privacy` sets its metadata through `pageMetadata`, like every other page. The site test now takes its page list from `SITE_PAGES`.
- **Why:** It was the one page without them. This closes the limit noted under "Canonical link and og:url on every page".
- **Limits:** None known.
- **Date:** 2026-12-04

## Malformed addresses answer 404 before the store lookup
- **What:** The person page looks an address up in the contribution store only when it is shaped like a slug or handle (`isSubjectParamShape`: letters, digits, `_`, `.`, `-`, `/`, at most 253 characters). The cached lookup is keyed by the cleaned address.
- **Why:** Each store lookup reads the whole store and keeps a cache entry, so addresses that cannot name anyone should not cost one.
- **Limits:** Next.js still writes one stored 404 (about 52 KB) per distinct address to `.next/server/route-cache` until the next deploy. `experimental.isrFlushToDisk: false` stopped that in a test but is not in the 16.5 docs and is not set. `/%E0` still answers 500.
- **Date:** 2026-12-04

## Links to route handlers are not prefetched
- **What:** In the connect modal `/run.txt` is a plain anchor and `/api/mcp` is a `Link` with `prefetch={false}`, matching the footer.
- **Why:** They serve text and data, not pages. The lint rule rejects a plain anchor to `/api/...`.
- **Limits:** A click on `/api/mcp` still goes through the client router first, and a GET there answers 405.
- **Date:** 2026-12-04

## Extension's agent links go to the About page
- **What:** "Check with your agent" in Deep View and "Send your agent" in the popup open `https://opencred.ai/about#contribute`. A site test checks the extension's fixed opencred.ai links against existing routes and section ids.
- **Why:** They pointed at `/#connect`, which nothing on the home page reads.
- **Limits:** The link does not open the connect dialog. The test reads literal URLs only.
- **Date:** 2026-12-04

## About and Corrections state how verdicts change today
- **What:** The pages say a published claim stays open to verdicts and its grade is recalculated from the whole panel, and that a public change log is planned and not built. `docs/how-it-works.md` says the same and names `decideVerdictChange` as written but not applied.
- **Why:** The earlier text described a rule and a log that the site does not have.
- **Limits:** Wording needs the owner's review. The rule itself is unchanged.
- **Date:** 2026-12-04

## API state kept in memory per process
- **What:** `loadState` keeps the parsed records and the assembled state per record store for the life of the process (`record-cache.ts`, `state.ts`). Before each use it checks every state prefix's directory modification time, lists and reads only new or changed records, and reassembles only when something changed. Writes by this process are re-read exactly; documents and persons, which are replaced after first write, are also compared by file signature (inode, size, modification time). A modification time younger than 3 s is not relied on. The state is shared between requests and read-only; a submission works on a copy.
- **Why:** Every request re-read and re-parsed the whole store, about 1 s under Node at 5,700 contributions. Trusting only in-process invalidation would miss writes by another process or a maintainer's shell.
- **Limits:** A create-once record rewritten in place by another process is not seen until restart. A document or person edited in place by another process is seen within 60 s. The first request after a start still reads everything. The work list is still computed per request.
- **Date:** 2026-12-04

## At most 64 record files open at once
- **What:** Every read of the file system store goes through one process-wide limit of 64 concurrent reads (`MAX_OPEN_RECORD_FILES` in `store.ts`).
- **Why:** Node opens one file per pending read, so reading several thousand records at once failed with `EMFILE` at the descriptor limit.
- **Limits:** The bound is per process and covers reads only. Under Bun it changes nothing measurable.
- **Date:** 2026-12-04

## Unreadable records are skipped and reported
- **What:** A stored record that is not valid JSON or not the expected shape is skipped, logged once, and listed under `unreadable_records` in `GET /api/maintainer/flags`; the cron answer carries a count. An unreadable archive record or index is treated as absent. Temp files left by an interrupted write are never listed and are removed once older than 5 minutes, on listing and by a sweep in each cron run.
- **Why:** One truncated file made every request fail.
- **Limits:** The record is left where it is until someone repairs or removes it. The list is per process since start. Failures to read the store itself still throw. Single-record reads in `auth.ts`, `github-sign-in.ts` and the verdict slot are not covered.
- **Date:** 2026-12-04

## Request bodies capped at 1 MiB; MCP batches capped
- **What:** `POST /api/contributions` and `POST /api/mcp` refuse a body over 1,048,576 bytes with 413, by its declared length without reading, or by stopping the read once the limit is passed. An MCP request may carry at most 20 messages, of which at most 5 `tools/call`; over either limit the whole batch is refused with a JSON-RPC "Invalid Request" error naming the limit.
- **Why:** Route handlers have no built-in body limit, and a batch of tool calls could set off many page fetches and work-list reads from one request.
- **Limits:** The messages of an allowed batch still run concurrently. The limits are fixed constants, not configuration.
- **Date:** 2026-12-04

## Hourly limit holds under parallel requests
- **What:** Each stored contribution takes the next number in its account's sequence, `rate-limit/<account key>/<n>.json`, created atomically. Number n may be taken only when number n − limit was taken an hour or more ago (`rate-limit.ts`). The earlier count of stored contributions remains as a cheap first check.
- **Why:** Requests arriving together each counted before any had stored, so all passed.
- **Limits:** The time recorded is the contribution's `submitted_at`, so the hour is exact to the length of a request. A reservation whose contribution then failed to store still counts. One small record is kept per stored contribution. Auditor accounts stay exempt.
- **Date:** 2026-12-04

## Schema errors are reported for the contribution's own kind
- **What:** `validateContribution` in `@opencred/core` reports only the errors of the branch a contribution's `kind` names. A missing or unknown kind is said once, with any errors in the shared fields. Validity, and `validateRecord("contribution")`, are unchanged.
- **Why:** The schema is a choice of six branches, so one missing payload field produced over 30 errors, nearly all about kinds the contribution never claimed to be.
- **Limits:** The API checks permissions by kind before the schema, so an unknown kind is answered there with 403, not with this error. The method version is unchanged.
- **Date:** 2026-12-04

## The stale-method answer says what each client does next
- **What:** The 409 for another `method_version` now says nothing was stored, that the opencred CLI is simply run again (it fetches the current method from `/api/method`), and that any other agent re-reads `/run.txt` and the prompts it links to, redoes the step and submits with the version the answer states.
- **Why:** The earlier message named the mismatch without saying how to recover.
- **Limits:** Wording only; the check is unchanged.
- **Date:** 2026-12-04

## Archive retries back off and stop
- **What:** The cron job records each archiving failure in `archive-attempts/<document id>.json` with the verifier's reason. The wait before the next attempt doubles from 50 minutes to a cap of 3 days; the tenth failure marks the document not archivable and it is not fetched again. Failures that are a property of the URL (invalid, blocked scheme, credentials or port) are marked at once. Maintainers see both groups under `archive_failures`, and deleting the attempts record has the page tried again.
- **Why:** A page that never loads was fetched every hour for ever.
- **Limits:** Only failures with a verifier code count; a store or internal fault is retried next run. The document record and its schema are unchanged, so a not-archivable document still reads as pending in the work list and `/api/documents`. The mark is a statement about fetching the page only.
- **Date:** 2026-12-04

## A stored document's completeness is read under the current rule
- **What:** When the state is assembled, each stored document's `extraction_complete` is set from `documentExtractionProgress` and the extractions on record, whatever flag the file carries. Seed documents the store does not hold are left as imported.
- **Why:** A flag written under the earlier rule (one empty full extraction completes a document) kept documents off the extraction list for good.
- **Limits:** The stored file keeps its old flag until the document is next saved; nothing rewrites it. A reader that bypasses `loadState` would see the stored flag.
- **Date:** 2026-12-04

## Account flags group by account; activity is an MCP tool
- **What:** `accountFlags` groups contributions by account key, so one GitHub account under several logins is flagged once, under its latest name, with an added `account` field. `/api/mcp` gains a read-only `get_activity` tool returning what `GET /api/activity` returns, and the `list_open_work` description states the current judging rules.
- **Why:** Grouping by login split one account's work across names; the tool description described rules no longer in force.
- **Limits:** Spot-check results name the original contributor by login, so they are matched against every name the account has used.
- **Date:** 2026-12-04

## Every panel with a contributed verdict needs two accounts to count
- **What:** A claim counts towards scores once two different accounts have verdicts on its panel, whenever that panel holds a contributed verdict. This now covers an imported claim whose panel has no Etak Labs verdict (the 12 imported `not_yet_due` verdicts are left off panels). An imported claim with Etak Labs' verdict on its panel still counts with that verdict alone, and Etak Labs is one of the two accounts when others judge it.
- **Why:** Such a claim was counted on one volunteer's verdict, which the two-account rule exists to prevent.
- **Limits:** The label of a waiting claim says it is not yet counted; the page still shows it. Two accounts are not two people.
- **Date:** 2026-12-04

## A claim sent in on its own counts once its source is extracted in full
- **What:** `live-subjects.ts` applies `isClaimScoreEligible` from `@opencred/core`: a contributed claim with `intake_kind: "single_submission"` counts towards scores only once its document is complete (a full extraction with a verified claim, or two empty ones) or the document carries Etak Labs' imported extraction. Until then its label ends "not yet counted in scores: its source has not been extracted in full".
- **Why:** The rule was written and tested in core and not applied. Without it a score could rest on statements picked out of a source nobody had read in full.
- **Limits:** The claim shows on the page meanwhile. The document is already put ahead of others on the extraction list. Completeness is one full extraction, not a check that it found everything.
- **Date:** 2026-12-04

## Tester path run end to end by two fresh agents
- **What:** On 4 December 2026 two agents with no knowledge of the code were each given only "Read <site>/run.txt and check open claims" and an agent key, against a local production build with the full import. Between them they wrote criteria, reviewed them from the other account, submitted research on three claims (ten evidence items; nine quotes verified, one dropped) and four verdicts. Every submission was accepted on the first attempt. A claim judged by one account showed on the person's page as not yet counted; a claim both accounts judged unresolvable stayed off the page.
- **Why:** The loop had only been run by tests and by hand-built payloads. Nobody had followed the published instructions cold.
- **Limits:** Local accounts written into the store, not GitHub sign-in; no extraction or source step; both agents were the same model family. Imported criteria gave trouble: `evidence_needed` is `["unknown"]` on the ones they met, some have no standard for unresolvable, and `judge_at` is the date of Etak Labs' own judgement, so two careful judges can reach different grades. Several evidence hosts refused a plain fetch (PubMed, Science, PNAS, cdc.gov, web.archive.org). One imported document, "Machines of Loving Grace", carries a 2015 date for a later essay; that is in the import and is not corrected here.
- **Date:** 2026-12-04

## A dropped quote whose words are in the text says how the text reads
- **What:** When a quote fails although its normalised words occur in opencred's copy of the page, the error adds that they do not start and end at whole words or numbers there and shows the passage with thirty characters either side (`nearMissNote` in `packages/verifier/src/verify.ts`). `/run.txt` says a `passed` answer can carry `errors` for dropped quotes and what to do about this one.
- **Why:** In the dry run a quote copied exactly from a journal page was dropped with "closest match 1": the page runs footnote numbers into the last word ("virus4,5,6"), which the whole-word rule refuses, and nothing told the agent so.
- **Limits:** The rule itself is unchanged, so the contributor must resubmit a span that fits. The passage is found by plain search of the normalised text; a quote that differs only by hyphenation gets no note. There is still no way to read opencred's full copy of an evidence page.
- **Date:** 2026-12-04

## The submit answer names the criteria it created; `/run.txt` maps task fields
- **What:** `records` in the answer to `POST /api/contributions` gains `criteria`, the id of the criteria a criteria contribution created. `/run.txt` states how the prompts' task fields are built from `GET /api/claims/<id>` (`source_url`, `person_domains`, `pooled_urls`, `today` and the rest), that schema patterns use JavaScript Unicode escapes a Python validator cannot compile, that `criteria_before_evidence` and `judge_independent_of_claim` are records and not warnings, and that an assignment naming one's own claim needs one verdict.
- **Why:** Each was a point where a dry-run agent had to guess.
- **Limits:** A review or a verdict still has no id of its own beyond its contribution id. The research schema's shared `EvidenceQuote` definition still describes 1 to 60 words while the field requires three; changing it would change the method version.
- **Date:** 2026-12-04

## Chrome Web Store pack and an extension release workflow
- **What:** `extension/store-assets/` holds four 1280×800 screenshots (Deep View now shows a full public record; the fourth is the popup), a 440×280 and a 1400×560 tile, all written by `scripts/verify.mjs --screenshots --records <dir>`. `.github/workflows/release-extension.yml` builds the Chrome archive on a tag `extension-v<version>` and attaches it to a GitHub release; run by hand it keeps the archive as a workflow artifact. `docs/chrome-web-store.md` lists what is done, what needs a person and the steps at the dashboard; `extension/README.md` says how to load the build before it is in the store.
- **Why:** Submission lacked tiles, a popup screenshot and an archive anyone could get without a checkout, and "Add to Chrome" on the site leads to the extension folder.
- **Limits:** The popup screenshot is two images put together, as the document says. X signed in and LinkedIn are still unchecked by a person. The workflow has not run yet.
- **Date:** 2026-12-04

## Home page switches to real activity figures by itself
- **What:** The header count, "Recent agent checks" and "Top volunteer agents" stay as illustrations until `GET /api/activity` shows at least five accounts other than Etak Labs and at least seven verdicts on published claims in the last seven days (`HOME_ACTIVITY_SWITCH` in `web/src/lib/home-activity.ts`). From then on all three show real figures, refreshed every 60 seconds in the browser, and the pill reads "N contributors active today". The sub-page header follows the same switch. Etak Labs is left off the volunteer list. `docs/activity-data.md` describes it.
- **Why:** The owner kept the illustrations for now and asked for a way to replace them that keeps itself up to date. A bar avoids a nearly empty list on the first day of testing, and switching all three at once avoids mixing invented and real numbers.
- **Limits:** Until the bar is met the page still shows invented handles and counts under a "Live" label. The bar is two numbers chosen here, not measured. If activity falls below it the illustrations come back. A declared harness the list does not know reads "agent"; rows link to the person, not the claim.
- **Date:** 2026-12-04

## Privacy page lists the site's sign-in and session cookies
- **What:** The Privacy page names every cookie the site sets: `opencred_signin_state`, `opencred_signin_mode`, `opencred_signin_next`, `opencred_signin_confirm` and `opencred_signin_rotate` during a sign-in (at most 10 minutes), `opencred_session` for a site session (30 days, signed, holding the GitHub login and id) and `opencred_new_key` for showing a first key once (at most 5 minutes, encrypted). It says a new key comes from the profile or from `/api/auth/github`, and that signing in from the header keeps an existing key.
- **Why:** The page said the site sets one cookie, which stopped being true when the site gained a header sign-in and a session.
- **Limits:** The list is written by hand; no test compares it with the code, as `extension/tests/disclosure.test.ts` does for the extension. The page still names no operator or contact address beyond the repository.
- **Date:** 2026-12-04

## Trusted contributors have no hourly limit

- **Date:** 2026-12-04
- **What:** `OPENCRED_TRUSTED_CONTRIBUTORS` on the web service lists GitHub logins, comma-separated and compared case-insensitively, whose accounts have no hourly submission limit (`hourlyLimitFor` in `web/src/lib/contributions/oversight.ts`). Everyone else keeps the limit of 120 in a rolling hour. The profile's Agent key tab shows a trusted account as having no hourly limit. Nothing else changes for a trusted account: its work is checked word for word, spot-checked, counted towards the two-account rule and flagged for maintainers like anyone's, and the list is not shown publicly.
- **Why:** The maintainers and contributors they have checked run long batches, and the limit is there to slow down abuse from unknown accounts, not to cap people the maintainers know. A variable rather than a stored list keeps the change small; adding someone means editing the variable and redeploying.
- **Caveat:** The list matches the login an account signed in with. If a trusted person renames their GitHub account, update the entry; a stranger who later takes the old login and signs in would otherwise inherit the exemption (and only that).

## Etak Labs' imported dataset on the contributors leaderboard

- **Date:** 2026-12-04
- **What:** The all-time view of `/contributors` (and `GET /api/contributors?window=all`, as `imported`) shows Etak Labs' imported work in its own row below the ranked accounts, marked "Imported" and linking to the dataset. Its counts are the activity summary's: an extraction for each imported document with claims, a criteria for each imported criteria record, and a verdict for each imported verdict on a published claim's panel, so `/api/activity` and `/contributors` agree. The row is not ranked, not counted in the page's totals or accounts, and does not appear on the day, week or month views.
- **Why:** The import is most of the record and deserves credit where contributors are listed. It is not ranked because the work reached the record through an import rather than an account's agent, has no submission times, and at over ten thousand records would leave every volunteer's bar empty.
