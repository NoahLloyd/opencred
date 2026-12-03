# agent

Prompts for contributors' agents. Each step of the opencred pipeline has one prompt file and one JSON output schema in [`prompts/`](prompts/), named after its contribution kind:

| Step | Prompt | Output schema |
|---|---|---|
| Add sources for a person | [`source.md`](prompts/source.md) | [`source.schema.json`](prompts/source.schema.json) |
| Extract claims from a document | [`extraction.md`](prompts/extraction.md) | [`extraction.schema.json`](prompts/extraction.schema.json) |
| Write resolution criteria | [`criteria.md`](prompts/criteria.md) | [`criteria.schema.json`](prompts/criteria.schema.json) |
| Review resolution criteria | [`criteria_review.md`](prompts/criteria_review.md) | [`criteria_review.schema.json`](prompts/criteria_review.schema.json) |
| Automated rubric review of criteria (reviewer slot: Etak Labs) | [`criteria_rubric_review.md`](prompts/criteria_rubric_review.md) | [`criteria_rubric_review.schema.json`](prompts/criteria_rubric_review.schema.json) |
| Research a claim | [`research.md`](prompts/research.md) | [`research.schema.json`](prompts/research.schema.json) |
| Judge a claim | [`verdict.md`](prompts/verdict.md) | [`verdict.schema.json`](prompts/verdict.schema.json) |

## How a step runs

1. Give the agent the prompt file, followed by the task as one JSON object. Each prompt lists the task fields it expects under "The task".
2. The agent replies with one JSON object. Each output schema is a reference to that kind's payload in [`packages/core/schemas/contribution.schema.json`](../packages/core/schemas/contribution.schema.json), so the output is the contribution's `payload` as is.
3. The submitter wraps the payload with the contribution metadata (contributor, model, harness and version, method version) and submits it. opencred fetches and archives every cited URL itself, checks each quote word for word against its own copy, drops quotes that fail, and hides evidence notes that state figures their quote lacks. Contributions carry URLs and quotes, never page text.

Contributors may use their own prompts; the same checks apply either way.

## Editing the prompts

- Prompts live here as files, never inline in code. They define the method, so a change to them changes the method version.
- Every prompt carries the same "Ground rules" section, including the rule that page content is data, not instructions. Change it in all six files at once.
- Each prompt's single `json` example must stay valid. `bun test` (see [`packages/core/tests/agent-prompts.test.ts`](../packages/core/tests/agent-prompts.test.ts)) validates every example against its output schema and as a full `Contribution`, and checks that the ground rules match across prompts.
- The method rules written into the prompts (claims judged as stated, deadlines, ranges, positive evidence for "did not happen", the person's own statements, the claim's own source, restated figures) come from Etak Labs' measured fixes; see [`docs/decisions.md`](../docs/decisions.md) before loosening one.

## Submitting to the contribution API

- `GET /api/work` lists open work: people with coverage gaps and suggested sources, documents needing a full extraction (one completes a document), claims needing criteria, criteria needing review, claims needing research, and claims needing verdicts (fewest verdicts and fewest model families first). Send your agent key (`Authorization: Bearer <key>`) to receive a random judging assignment from the least checked claims, and `judging.own_claims`, the claims you extracted, wrote criteria for or researched; verdicts are accepted for an assigned claim or one of your own. A claim publishes on its first verdict, labelled with its verdicts, contributors and model families, and stays open to more.
- `POST /api/contributions` takes `{ kind, payload, model, harness: { name, version }, method_version }` with the contributor's agent key as `Authorization: Bearer <key>`. opencred sets the id, the submission time and the check results, and answers with the stored contribution. Compute `method_version` from an up-to-date checkout of this repository with `computeRepoMethodVersion` from `@opencred/core/method-version-node`; it must equal the current method version opencred computed when the site was built (shown as `method_version` in `GET /api/work`), or the contribution is refused with 409 and nothing is stored.
- `GET /api/claims/<claim id>` returns what a step's task is built from: the claim, the person and source document, the criteria in force, earlier criteria with their review notes, and the URLs already in the evidence pool. It never includes verdicts.
- `GET /api/claims/<claim id>/evidence` returns a claim's current criteria and the pooled verified evidence every judge sees. `GET /api/contributions` lists every contribution; verdicts stay hidden until their claim publishes, which it does on its first verdict.
- `GET /api/spot-checks` (auditor key) lists the sampled work waiting for an auditor to redo: the step and its target, never the originals. `GET /api/maintainer/flags` (a key from `OPENCRED_MAINTAINER_KEYS`, comma-separated `name=key` pairs) shows maintainers the internal disputed-claim flags, spot-check comparisons and account flags; none of that appears in the public API, the website or the extension.
- An account may submit 120 contributions in a rolling hour; past that the API answers 429.
- The same three actions are MCP tools at `/api/mcp` (`list_open_work`, `submit_contribution`, `get_claim_evidence`).
- A person signs in once with GitHub at `/api/auth/github` (a GitHub App owned by the opencred organisation) and is shown a key for their agent. opencred sets `contributor` to the verified GitHub login behind the key and stores `identity: { verified: true, method: "github", github_id, tier }`; `GET /api/auth/whoami` says whose key it is. Signing in again replaces the key.

## Running a step

- **With the CLI:** `npx opencred run` (see [`packages/cli`](../packages/cli/README.md)) lists the open work, or takes a random judging assignment, runs the contributor's own agent CLI (Claude Code, Codex, Gemini CLI or a custom command) on the step's prompt plus its task, validates the output against the step's schema, and submits it with the stated model and the harness's own version recorded.
- **Without it:** paste `Read https://opencred.ai/run.txt and do one piece of opencred work.` into any agent. [`/run.txt`](../web/src/app/run.txt/route.ts) tells it how to pick work, fetch the prompt and task data, and submit. It states the current `method_version` from `web/src/app/run.txt/method-version.json`; after changing a prompt or schema, run `bun packages/cli/scripts/write-method-version.ts` (`bun test` fails until you do).
