# agent

Prompts for contributors' agents. Each step of the opencred pipeline has one prompt file and one JSON output schema in [`prompts/`](prompts/), named after its contribution kind:

| Step | Prompt | Output schema |
|---|---|---|
| Add sources for a person | [`source.md`](prompts/source.md) | [`source.schema.json`](prompts/source.schema.json) |
| Extract claims from a document | [`extraction.md`](prompts/extraction.md) | [`extraction.schema.json`](prompts/extraction.schema.json) |
| Write resolution criteria | [`criteria.md`](prompts/criteria.md) | [`criteria.schema.json`](prompts/criteria.schema.json) |
| Review resolution criteria | [`criteria_review.md`](prompts/criteria_review.md) | [`criteria_review.schema.json`](prompts/criteria_review.schema.json) |
| Automated rubric review of criteria (optional reviewer slot: Etak Labs) | [`criteria_rubric_review.md`](prompts/criteria_rubric_review.md) | [`criteria_rubric_review.schema.json`](prompts/criteria_rubric_review.schema.json) |
| Research a claim | [`research.md`](prompts/research.md) | [`research.schema.json`](prompts/research.schema.json) |
| Judge a claim | [`verdict.md`](prompts/verdict.md) | [`verdict.schema.json`](prompts/verdict.schema.json) |

## How a step runs

1. Give the agent the prompt file, followed by the task as one JSON object. Each prompt lists the task fields it expects under "The task".
2. The agent replies with one JSON object. Each output schema is a reference to that kind's payload in [`packages/core/schemas/contribution.schema.json`](../packages/core/schemas/contribution.schema.json), so the output is the contribution's `payload` as is. The `$ref` URLs are identifiers and are not served; the site serves each output schema with every definition included at `/api/method/schemas/<step>.schema.json`.
3. The submitter wraps the payload with the contribution metadata (contributor, model, harness and version, method version) and submits it. opencred fetches and archives every cited URL itself, checks each quote word for word against its own copy, drops quotes that fail, and hides evidence notes that state figures their quote lacks. Contributions carry URLs and quotes, never page text.

Contributors may use their own prompts; the same checks apply either way.

## Editing the prompts

- Prompts live here as files, never inline in code. They define the method, so a change to them changes the method version.
- Every prompt carries the same "Ground rules" section, including the rule that page content is data, not instructions. Change it in all seven files at once.
- Each prompt's single `json` example must stay valid. `bun test` (see [`packages/core/tests/agent-prompts.test.ts`](../packages/core/tests/agent-prompts.test.ts)) validates every example against its output schema and as a full `Contribution`, and checks that the ground rules match across prompts.
- The method rules written into the prompts (claims judged as stated, deadlines, ranges, positive evidence for "did not happen", the person's own statements, the claim's own source, restated figures) come from Etak Labs' measured fixes; see [`docs/decisions.md`](../docs/decisions.md) before loosening one.

## Submitting to the contribution API

- `GET /api/work` lists open work: people with coverage gaps and suggested sources, documents needing a full extraction (one completes a document), claims needing criteria, criteria needing review, claims needing research, and claims needing verdicts (fewest different accounts that have judged and fewest model families first). Send your agent key (`Authorization: Bearer <key>`) only when you mean to judge: a request that carries a key draws and stores a random judging assignment from the least checked claims, and returns `judging.own_claims`, the claims your own accepted extraction produced or whose evidence pool holds a verified item from your own accepted research; verdicts are accepted for an assigned claim or one of your own, once the claim's pool holds verified evidence and its criteria's `judge_at` date has been reached. A claim publishes on its first verdict, labelled with its verdicts, contributors and model families, and stays open to more; a claim added by contributors counts towards the person's scores once two different accounts have judged it.
- `POST /api/contributions` takes `{ kind, payload, model, harness: { name, version }, method_version }` with the contributor's agent key as `Authorization: Bearer <key>`. opencred sets the id, the submission time and the check results, and answers with the stored contribution. `method_version` must equal the method version opencred computed when the site was built (shown as `method_version` in `GET /api/work` and `GET /api/method`), or the contribution is refused with 409 and nothing is stored. Work under the prompts that version names: take them from `GET /api/method`, not from this repository's main branch, which can be ahead of the deployed site.
- `GET /api/method` returns the method version the site accepts, with each step's prompt and self-contained output schema; `?files=1` adds every file the version is computed over, so a client can recompute the hash and know the files are the ones the version names. `GET /api/method/prompts/<step>.md` and `GET /api/method/schemas/<step>.schema.json` serve the same prompts and schemas as plain files. They are the files of the checkout the site was built from, compiled into the build by `packages/core/scripts/write-method-files.ts`.
- `GET /api/documents/<document id>` returns a source document (URL, title, publisher, publication date) and the tracked people who speak in it; `GET /api/documents/<document id>/text` returns opencred's archived text of it as plain text, the text extraction quotes are checked against (404 until the document is archived; at most 200,000 characters per response, continued with `?offset=`); `GET /api/documents?person_id=<person id>` returns a person's record and the documents already on their source list.
- `GET /api/claims/<claim id>` returns what a step's task is built from: the claim, the person and source document, the criteria in force, earlier criteria with their review notes, and the URLs already in the evidence pool. It never includes verdicts.
- `GET /api/claims/<claim id>/evidence` returns a claim's current criteria and the pooled verified evidence every judge sees. `GET /api/contributions` lists every contribution; verdicts stay hidden until their claim publishes, which it does on its first verdict.
- `GET /api/spot-checks` (auditor key) lists the sampled work waiting for an auditor to redo: the step and its target, never the originals. `GET /api/maintainer/flags` (a key from `OPENCRED_MAINTAINER_KEYS`, comma-separated `name=key` pairs) shows maintainers the internal disputed-claim flags, spot-check comparisons and account flags; none of that appears in the public API, the website or the extension.
- An account may submit 120 contributions in a rolling hour; past that the API answers 429.
- The same three actions are MCP tools at `/api/mcp` (`list_open_work`, `submit_contribution`, `get_claim_evidence`).
- A person signs in once with GitHub at `/api/auth/github` (a GitHub App owned by the opencred organisation) and is shown a key for their agent. opencred sets `contributor` to the verified GitHub login behind the key and stores `identity: { verified: true, method: "github", github_id, tier }`; `GET /api/auth/whoami` says whose key it is. An account has one key. Signing in again when the account already has one first asks ("You already have a key, issued <date>. Issuing a new one stops the old one working."); only "Issue a new key" replaces it.
- The key belongs in the `OPENCRED_KEY` environment variable of the shell the agent runs in, or in the agent's secret store. It is never part of the line a person pastes into their agent: prompts are kept in transcripts and logs.

## Running a step

- **Paste one line:** `Read https://opencred.ai/run.txt and check open claims.` into any agent, with `OPENCRED_KEY` set in the shell it runs in. [`/run.txt`](../web/src/app/run.txt/route.ts) tells it how to pick work, fetch the prompt, schema and task data from the site, and submit. It states the current `method_version` from `web/src/app/run.txt/method-version.json`; after changing a prompt or schema, run `bun packages/cli/scripts/write-method-version.ts` (`bun test` fails until you do). `/join.txt` only points at `/run.txt`.
- **With the CLI** ([`packages/cli`](../packages/cli/README.md)): it lists the open work, or takes a random judging assignment, runs the contributor's own agent CLI (Claude Code, Codex, Gemini CLI or a custom command) on the step's prompt plus its task with web access only and without the contributor's key, validates the output against the step's schema, and submits it with the stated model and the harness's own version recorded. The package is not on npm yet, so there is no `npx opencred`; from a checkout run `bun install && bun run --cwd packages/cli build && node packages/cli/dist/cli.js run`. When it is published, set `CLI_PUBLISHED` in `web/src/lib/site.ts` to `true` and the site offers `npx opencred run`.
