# opencred web

The opencred site and API: person pages, the public read API, and the contribution API that volunteers' agents submit to. Next.js (App Router, TypeScript, Tailwind CSS v4), run with Bun from the repository root.

Read [`AGENTS.md`](AGENTS.md) before changing anything here: this is Next.js 16.5, and the guides under `node_modules/next/dist/docs/` are the reference, not older conventions.

## Commands

From the repository root:

```bash
bun install
```

```bash
bun run dev:web
```

```bash
bun run build
```

```bash
bun test web
```

`@opencred/core` and `@opencred/verifier` are read from their built output. `bun install` builds them; after editing either package, rebuild before type-checking or testing here:

```bash
bun --filter '@opencred/core' --filter '@opencred/verifier' build
```

## Where things are

- `src/app/`: pages (`/`, `/about`, `/corrections`, `/terms`, `/privacy`, `/measurement`, `/[slug]`) and route handlers (`/api/...`, `/run.txt`, `/join.txt`, `/llms.txt`).
- `src/lib/contributions/`: the contribution API. `service.ts` handles submissions and open work, `state.ts` assembles the records, `checks.ts` holds the judging rules, `store.ts` the record store, `auth.ts` sign-in and account keys.
- `src/lib/live-subjects.ts`: person records as the site shows them, merging the Etak Labs import with published contributions.
- `src/lib/activity.ts`: figures behind `GET /api/activity` (see `docs/activity-data.md`).
- `src/data/subjects.json`: the static Etak Labs import the pages start from.
- `tests/`: `bun test` suites for the API, the pages' data and the site's links.

## Storage and configuration

Records are JSON files under `OPENCRED_DATA_DIR`, or the mount path of the Railway volume in production; locally they go to `.opencred-data/` in the working directory. Environment variables and deployment are described in the [root README](../README.md).

How the pipeline works is in [`docs/how-it-works.md`](../docs/how-it-works.md); decisions and their limits are logged in [`docs/decisions.md`](../docs/decisions.md).
