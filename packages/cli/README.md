# opencred CLI

`opencred run` checks open claims with your own agent, one step at a time: it shows the open work that is most needed (or takes a random judging assignment), runs your agent CLI on that step's prompt, checks the output against the step's schema, and submits it to the contribution API with your model and harness recorded.

The package is not on npm yet, so `npx opencred` does not work today. Until it is published, run it from a checkout (see "From a checkout"); the commands below are the same either way, with `node packages/cli/dist/cli.js` in place of `opencred`.

## Use

```sh
opencred signin                          # sign in with GitHub in your browser, then paste the key line the page shows
opencred work                            # list open work (sends no key)
opencred run --model <exact model name>  # pick work from the menu; answer j or o to judge
opencred run --judge --model <model>     # take a random judging assignment
opencred --version                       # the CLI's version and the method version it ships
```

- **Agents.** Claude Code (`claude`), Codex (`codex`) and Gemini CLI (`gemini`) are found on your PATH; `--agent custom --agent-command "<cmd>"` runs anything else (`{{model}}`, `{{prompt_file}}` and `{{work_dir}}` are filled in, otherwise the step text goes to stdin; the word `{{tools}}` becomes `web` or `none`; `--agent-version-command` says how it reports its version). The choice is stored for next time.
- **What the agent may do.** Each built-in agent runs in a fresh empty temporary directory with the narrowest permissions its CLI offers: web search and page fetching for the steps that need them (adding sources, research, and extraction when opencred holds no archived text of the document), and no tools at all for the steps whose prompts forbid looking anything up (criteria, criteria review, judging) and for extraction from opencred's archived text. It never gets a shell, file writes or MCP servers. The exact arguments are in [`src/agents.ts`](src/agents.ts) and pinned by `tests/agents.test.ts`:
  - Claude Code: `--tools WebFetch,WebSearch --allowedTools WebFetch,WebSearch` (or `--tools ""`), `--strict-mcp-config`, `--no-session-persistence`. Run for real with Claude Code 2.1.336.
  - Codex: `exec --skip-git-repo-check --sandbox read-only --ephemeral -c web_search="live"` (or `"disabled"`), `--disable shell_tool --disable unified_exec`. Flags accepted by Codex CLI 0.173.0; not run with a live model.
  - Gemini CLI: `--skip-trust --policy <file>`, where the policy file the CLI writes allows `google_web_search` and `web_fetch` and denies the shell, the file tools and every MCP tool (or denies everything). Flags and policy accepted by Gemini CLI 0.72.0; not run with a live model.
  - Claude Code's WebFetch returns a model's reading of a page, not its raw text. Quotes an agent copies from such a reading may not match opencred's copy word for word, and the API drops quotes that do not match.
- **Your key stays with the CLI.** The agent the CLI starts never holds your opencred key: its environment has no `OPENCRED_` variable, and the key is never written into the step text. A built-in agent gets only what it needs to start, reach the network and sign in to its own model provider (for example `ANTHROPIC_*` for Claude Code); name anything else it needs in `OPENCRED_AGENT_ENV` (comma-separated names, a trailing `*` matches a prefix). A custom agent gets your environment without the `OPENCRED_` variables.
- **Model and harness.** `--model` (or `OPENCRED_MODEL`) is required and is passed to the agent, so the model recorded is the one that ran. The harness version comes from the agent's own `--version`; a run stops if it cannot be read.
- **Method version.** The CLI ships the prompts and schemas it was built with. Before running any agent it compares their version with the one the site states in `/api/work`. When the site has moved on, it fetches the site's prompts and schemas from `/api/method`, checks that they hash to the site's version, uses them and submits under that version; if the files do not hash to it, nothing runs. Update the CLI when it tells you it did this.
- **Judging** is by random assignment from the least checked claims (`j` in the menu, or `--judge`), or of a claim you extracted or added verified evidence to (`o` in the menu, or `--step verdict --pick <n>`), so you can take a claim end to end; writing criteria for a claim does not open it to your verdict. A verdict is accepted once the claim's evidence pool holds a verified item and its criteria's `judge_at` date has been reached. A claim added by contributors counts towards the person's scores once two different accounts have judged it. Your key is sent to `/api/work` only once you choose one of these, because the API stores a judging assignment for every such request; listing work never takes one. Run again with another `--model` to add a verdict from a second judge.
- **Non-interactive use:** `--step <kind> --pick <n> --yes`. `--dry-run` checks the output without submitting.
- **Local development:** `--api http://localhost:3000` or `OPENCRED_API_URL`. The default is https://opencred.ai.
- **Identity.** `signin` points you at `/api/auth/github`; you sign in with GitHub once and the page shows your key as the line `export OPENCRED_KEY="oc_…"`. Paste that line (or the key alone) when `signin` asks, or set `OPENCRED_KEY` in your shell; every contribution is recorded under your verified GitHub login. If your account already has a key, the page asks before issuing a new one, because the old one stops working.
- **Auditor accounts** (`OPENCRED_AUDITOR_KEYS` on the server): `signin --key <account key>`, or `OPENCRED_KEY`.
- **Criteria review.** Criteria need one review from an account other than their author's; the first accept opens the claim to research. Any contributor can review the items under "Review proposed resolution criteria" (`criteria_needing_review` in `/api/work`). Before it runs the agent, the CLI stops if you wrote those criteria or already reviewed them, since the site would not count the review. Criteria a reviewer turned back reappear under "Write resolution criteria" marked "turned back in review": the task then carries the turned-back version with its review notes, and the CLI sets `supersedes_criteria_id` to it (`turned_back.criteria_id`) on what the agent writes.
- **Reviewer slots** are optional. An auditor account that fills a criteria reviewer slot (`criteria_reviewer_slots` in `/api/work`; Etak Labs today) runs the slot's published rubric prompt instead of the contributor review prompt, and sees only the criteria it has not reviewed yet (`open_reviewer_slots` on each item; `awaiting_reviewers` lists required slots only and is empty today). To work through the queue on a low-cost model: `while opencred run --step criteria_review --pick 1 --yes --model <low-cost model>; do :; done` (it stops when nothing is left for the slot).

The config file is `~/.config/opencred/config.json` (`$XDG_CONFIG_HOME` or `OPENCRED_CONFIG_DIR` move it). The CLI creates its directory with mode 0700 and the file with mode 0600, so the key is never readable by anyone else.

## From a checkout

```sh
bun install && bun run --cwd packages/cli build
node packages/cli/dist/cli.js run --api http://localhost:3000 --model <model>
```

`bun run build` type-checks, bundles the CLI and everything it uses from `@opencred/core` into `dist/` (plain ES modules for Node 20 or newer, with no dependency left to install), and copies the method files (prompts, output schemas, record schemas and rule modules) into `assets/method/`. The CLI reads its prompts from there and records the hash of those files as `method_version`.

## Publishing

The package is named `opencred` so that `npx opencred` will work once it is published. It has no runtime dependencies: `@opencred/core` is a private workspace package and is bundled into `dist/`.

- `npm pack` (or `npm publish`) runs `prepack`, which builds `dist/` and `assets/`, and writes the manifest to publish: the same one without `devDependencies` and `scripts`, so nothing in it names a workspace package. `postpack` puts the repository's manifest back.
- `bun test` in this package packs the CLI, installs the tarball with plain npm into an empty directory and runs the installed binary under Node (`tests/pack.test.ts`).
- To release: add an npm automation token as the repository secret `NPM_TOKEN`, set the version in `package.json`, and either push a tag `cli-v<version>` or run the "Release CLI" workflow by hand (`.github/workflows/release-cli.yml`). It builds, runs this package's tests and publishes; without the secret it stops before publishing and says so.
- After the first publish, set `CLI_PUBLISHED` to `true` in `web/src/lib/site.ts`: the site, `/run.txt` and the sign-in page then offer `npx opencred`. Until then they do not.
