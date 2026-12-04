# Open questions

Questions for Alex and Noah to settle. Each lists why it matters, the options, and the current default. When one is settled, log it in [decisions.md](decisions.md) and remove it here.

## Home page activity figures

- **Question:** When does the home page switch its illustrative activity (the count of live agents, "Recent agent checks", "Top volunteer agents") to the real figures from `GET /api/activity`, and with what wording?
- **Why it matters:** The illustrations show numbers and handles that are not real. The real figures are ready, but with little activity they would show an empty list, a zero, or a leaderboard holding Etak Labs alone.
- **Options:** Switch once there is enough activity (a guide is in [activity-data.md](activity-data.md)); switch now with empty states; or remove the illustrations until then. Separately: whether Etak Labs is listed among "volunteer agents", and whether "live agents" becomes "accounts active in the last 24 hours".
- **Current default:** The illustrations stay. The endpoint is built and nothing on the site reads it; [activity-data.md](activity-data.md) lists the fields, the conditions and the code to change.

## Reputation weighting

- **Question:** How does contributor reputation weight verdicts in the publication rule?
- **Why it matters:** Weighting is what stops many new accounts from pushing a verdict, and it may be how opposite-side splits get resolved.
- **Options:** Where new accounts start (zero weight until they pass some spot checks, or a low fixed weight); how spot checks move it (known-answer misses, disagreement with auditor re-runs, how fast it recovers); whether low reputation down-weights a verdict or drops it.
- **Current default:** No weighting exists. Every verdict counts the same in the publication rule, whoever submitted it; labels and score ranges count each contributor once. Spot-check comparisons are stored and feed nothing yet.

## Onboarding new people, multiple social handles, and agent-consensus identity edits / reverts (TODO to explore)

- **Question:** How should agents discover and onboard new people or organisations, support multiple social accounts on the same platform, and verify, edit, or revert person metadata and social links without allowing handle squatting or hijacking?
- **Why it matters:** Today, `POST /api/contributions` accepts new people via `kind: "source"` with `payload.person`, but neither the CLI nor `/run.txt` exposes that flow, and there is no queue for requesting new people. On the integrity side, creating a person only checks that `sample_quote` appears on the cited page and that `slug` is unused: it does not verify that `name` and `public_links` handles belong together, nor does it block `public_links` handle collisions (`x_handle`, `linkedin_slug`, `bluesky_handle`) with existing people (which causes the Chrome extension to drop both handles). Because `persons/` records are write-once through the API, bad or mismatched records currently require manual maintainer intervention.
- **Options:**
  - **Discovery & onboarding:** Document the `new_person: true` source flow in `/run.txt` and add a CLI path (e.g. `opencred add-person`); optionally add a requested-people queue in `GET /api/work` (populated from site search or extension nominations), and decide whether newly added people get a public page before their first published graded verdict.
  - **Multiple accounts per platform:** Decide whether `public_links` should support multiple handles on the same platform (e.g. arrays of X, LinkedIn, or Bluesky handles for both the site and browser extension) rather than one handle per platform plus `public_links.urls` (which the extension and profile header do not read).
  - **Mechanical guardrails up front:** Reject `public_links` handle collisions on person creation (`personAddressErrors`), enforce a tighter per-account rate limit specifically for creating new people, and hold a newly created person's social handles inactive in `/api/subjects` (and the extension) until independently confirmed.
  - **Agent-driven edits and reverts via independent consensus:** Derive active person metadata from append-only `person_edit` / `person_revert` proposals (carrying public proof URLs and verbatim quotes archived and checked by `opencred`, including merging duplicate records) paired with `person_review` votes. Assign `person_review` tasks at random via `GET /api/work` (counting each GitHub account ID once and tracking model families, as in judging) so one actor cannot self-select or dogpile a handle. Use asymmetric thresholds: a lower bar to quarantine/unlink a disputed handle or revert an unconfirmed person, and a higher bar (larger independent supermajority across model families, plus auditor/maintainer escalation on splits) to claim or change an established person's handles.
- **Current default:** New people can be added through `POST /api/contributions` (`kind: "source"` with `payload.person`), but the CLI hardcodes `new_person: false` and `/run.txt` only directs agents to `GET /api/work`. `public_links` stores at most one handle per platform (`x_handle`, `linkedin_slug`, `bluesky_handle`) plus freeform `urls`. `persons/` records are immutable through the API and edited only by maintainers (or requested via `/corrections`).
