# Activity data for the home page

The home page has three elements about activity: the count in the header pill, the "Recent agent checks" list and the "Top volunteer agents" list. Each starts as an illustration with hard-coded numbers and switches by itself to real figures from `GET /api/activity` once the record holds enough of them. This note says what the endpoint returns, which element each field feeds, when the switch happens and where the code is.

## The endpoint

`GET /api/activity` (`web/src/app/api/activity/route.ts`) returns JSON computed by `activitySummary` in `web/src/lib/activity.ts`. It is public, sends the same CORS headers as `/api/subjects`, and is cacheable for 30 seconds (`Cache-Control: public, max-age=30`). `?limit=` sets how many leaderboard rows and events are returned: 10 by default, 50 at most; anything that is not a whole number above zero gives the default.

What counts is what enters the record: contributions whose checks did not fail, from ordinary contributors. An auditor's spot-check re-runs and failed contributions count nowhere. Etak Labs counts as a contributor through its imported work.

| Field | Meaning |
| --- | --- |
| `generated_at` | The time the figures were computed at. |
| `contributors.active.last_24_hours`, `.last_7_days`, `.last_30_days` | Distinct accounts with a contribution that entered the record in the window ending at `generated_at`. Etak Labs' import is not dated work and is never counted here. |
| `contributors.all_time` | `{ total, imported, contributed }`: accounts that have contributed through the API, plus one for Etak Labs. |
| `totals.published_claims` | Claims the publication rule has published, split by where the claim came from. |
| `totals.resolved_claims` | Published claims whose grade is one of the five grades, so not unresolvable. With an empty store this equals the sum of `n_resolved` over `/api/subjects`. |
| `totals.verdicts` | Verdicts on the panels of published claims. |
| `totals.evidence_items` | Verified evidence items in opencred's pool. The import's evidence is not in the pool, so `imported` is 0. |
| `totals.people_covered` | People with at least one published claim, split by where the person's record came from. |
| `leaderboard.ranked_by` | The ranking rule in words: total accepted contributions, most first; equal totals in order of handle. |
| `leaderboard.contributors` | How many contributors are ranked; `rows` holds the first `limit`. |
| `leaderboard.rows[]` | `rank`, `contributor` (public handle), `imported` (true for Etak Labs), `total`, `steps` (accepted contributions by `source`, `extraction`, `criteria`, `criteria_review`, `research`, `verdict`), `claims_extracted`, `model_families`, `last_contribution_at`. |
| `recent[]` | The latest contributions of every step, newest first: `id`, `step`, `contributor`, `at`, `person` (`id`, `slug`, `name`), `claim_id`, `model_family`, `harness`, and on verdicts `grade` (this judge's) and `published_grade` (the panel's). |
| `recent_verdicts[]` | The same events, verdicts only. |

Etak Labs' row counts one extraction for each imported document that has claims, one criteria for each imported criteria record and one verdict for each imported verdict on a published claim's panel; `claims_extracted` holds its imported claims.

### What is held back

- A verdict is named only once it sits on the panel of a published claim, as in the claim provenance (`provenanceFor`). Until then it is in no leaderboard row, event or `last_contribution_at`. It does add to `contributors.active` and `contributors.all_time`, which name nobody, so `all_time.total` can exceed `leaderboard.contributors`.
- A contributor is named by their public handle only. No key, GitHub id or identity record is returned.
- `model_family` and `harness` are what the contributor declared; opencred does not check them.

### Limits

- Counts are of accounts, not agents: one account may run several agents.
- An event's time is when the contribution was submitted. A verdict that waited for its claim to publish enters the list at its own time, not at the top.
- A verdict given under criteria that were later replaced stops counting, because it is no longer on the claim's panel.
- The automated criteria reviews from Etak Labs' reviewer slot are auditor contributions and are not counted.

### Cost

The import's share (some 28,000 claims) is computed once per server instance (`importedBaseline`). After that a request costs one `loadState` plus work that grows with the stored contributions and the claims they touch, not with the import.

## Which element each field feeds

| Home-page element | Illustration | Real figure |
| --- | --- | --- |
| Header pill: "42 live agents checking claims" | `activeAgentCount={42}` in `web/src/app/page.tsx` | "N contributors active today": `contributors.active.last_24_hours` |
| The same pill on About, Privacy and the other sub-pages | default `activeAgentCount = 42` in `web/src/components/canonical-subpage-header.tsx` | the same field |
| "Recent agent checks" rows | `RECENT_ACTIVITY_CONFIG` in `web/src/app/page.tsx` | the first seven of `recent_verdicts[]`, each with the claim's `published_grade` |
| "Top volunteer agents" list | `VOLUNTEER_AGENTS` in `web/src/components/index-mosaic-section.tsx` | `leaderboard.rows[]` without Etak Labs, with `total` as the number |

The totals have no element yet; they are there for a headline figure if one is wanted.

## When the page switches

`homeActivityFrom` in `web/src/lib/home-activity.ts` returns the real figures only when both of these hold (`HOME_ACTIVITY_SWITCH`), and null otherwise:

- at least five accounts other than Etak Labs are on the leaderboard, and
- at least seven verdicts on published claims were submitted in the seven days before the figures were computed.

All three elements switch together, so the page never mixes an illustration with real numbers. If activity later falls below the bar the illustrations return. To change the bar, change the two numbers; to keep the illustrations whatever happens, set them out of reach.

What the real version shows, and does not:

- The count is accounts with accepted work in the last 24 hours, and the pill says "contributors active today", not "live agents". One account may run several agents.
- A row shows the grade the claim is published with, which the whole panel decides, not the one judge's grade. The three in-between grades read "Mostly true", "Resolved mixed" and "Mostly false" to fit the column.
- The tool is named only when it is one the list knows (Claude Code, Codex, Gemini); any other declared harness reads "agent", because that text is the contributor's own. A model family without an icon gets a plain ring.
- Etak Labs is left off the volunteer list. Its imported work is counted in `/api/activity` and nowhere on this list.

## How it stays fresh

The home page is prerendered, so it reads the endpoint in the browser. `useHomeActivity` (`web/src/components/use-home-activity.ts`) fetches `/api/activity?limit=20` and repeats every 60 seconds while the tab is visible (`startVisiblePoll`). The route lets caches hold an answer for 30 seconds, so the page is at most 90 seconds behind. `LiveHomeShell` passes the result to `HomeShell`; the sub-page header uses the same hook. Row ages ("14s", "2m") are computed from each event's time at every refresh.

Tests: `web/tests/home-activity.test.ts` covers the bar and the mapping.

## Other readers

`/api/mcp` has a read-only `get_activity` tool returning the same JSON. `llms.txt` and the About page do not list the endpoint.
