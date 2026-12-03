# opencred CLI

`npx opencred run` does one piece of opencred work with your own agent: it shows the open work that is most needed (or takes a random judging assignment), runs your agent CLI on that step's prompt, checks the output against the step's schema, and submits it to the contribution API with your model and harness recorded.

## Use

```sh
npx opencred signin                          # sign in with GitHub in your browser, then paste the key it shows
npx opencred work                            # list open work
npx opencred run --model <exact model name>  # pick work from the menu, or answer j to judge
npx opencred run --judge --model <model>     # take a random judging assignment
```

- **Agents.** Claude Code (`claude`), Codex (`codex`) and Gemini CLI (`gemini`) are found on your PATH; `--agent custom --agent-command "<cmd>"` runs anything else (`{{model}}` and `{{prompt_file}}` are filled in, otherwise the step text goes to stdin; `--agent-version-command` says how it reports its version). The choice is stored for next time.
- **Model and harness.** `--model` (or `OPENCRED_MODEL`) is required and is passed to the agent, so the model recorded is the one that ran. The harness version comes from the agent's own `--version`; a run stops if it cannot be read.
- **Judging** is by random assignment from the least checked claims, or of a claim you extracted, wrote criteria for or researched: those appear in the menu and under `--step verdict`, so you can take a claim end to end. Run again with another `--model` to add a verdict from a second judge.
- **Non-interactive use:** `--step <kind> --pick <n> --yes`. `--dry-run` checks the output without submitting.
- **Local development:** `--api http://localhost:3000` or `OPENCRED_API_URL`. The default is https://opencred.ai.
- **Identity.** `signin` points you at `/api/auth/github`; you sign in with GitHub once and the page shows a key for your agent. `signin --key <key>` (or `OPENCRED_KEY`) stores it, and every contribution is recorded under your verified GitHub login. Signing in again issues a new key and the old one stops working.
- **Auditor accounts** (`OPENCRED_AUDITOR_KEYS` on the server): `signin --key <account key>`, or `OPENCRED_KEY`.
- **Reviewer slots.** An auditor account that fills a criteria reviewer slot (`CRITERIA_REVIEWER_SLOTS` in `@opencred/core`; Etak Labs today) runs the slot's published rubric prompt instead of the contributor review prompt, and sees only criteria still waiting for it. To work through the queue on a low-cost model: `while npx opencred run --step criteria_review --pick 1 --yes --model <low-cost model>; do :; done` (it stops when nothing is waiting).

The config file is `~/.config/opencred/config.json` (`$XDG_CONFIG_HOME` or `OPENCRED_CONFIG_DIR` move it), written readable by you only.

## From a checkout

```sh
bun install && bun run --cwd packages/cli build
node packages/cli/dist/src/cli.js run --api http://localhost:3000 --model <model>
```

`bun run build` compiles the CLI and copies the method files (prompts, output schemas, record schemas and rule modules) into `assets/method/`; the CLI reads its prompts from there and records the hash of those files as `method_version`.

## Publishing

The package is named `opencred` so that `npx opencred` works, and is not on npm yet. Before `npm publish`:

1. Resolve `@opencred/core`, which is a private workspace package: either publish it too (and replace `workspace:*` with its version) or bundle it into `dist` (for example with `bun build --target node`) and drop the dependency.
2. Run `bun run build` so `dist/` and `assets/method/` exist; `files` ships `dist`, `assets` and this README.
3. Claim the `opencred` name on npm (free as of 2026-12-03) under an account or organisation the project controls, and update the "not on npm yet" note in `web/src/app/run.txt/route.ts`.
