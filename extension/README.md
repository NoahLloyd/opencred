# opencred extension

Shows a person's opencred public track record beside their name on X, Bluesky and LinkedIn: a score mark, a hover panel, and Deep View with the claims behind the score. Built with WXT, React and TypeScript (Manifest V3).

## Install

Install from the [Chrome Web Store](https://chromewebstore.google.com/detail/opencred/aedhmhkegpigiecllmdnknamlkglpiic).

### Load an unpacked build

1. Get the build: download the `-chrome.zip` from the latest [extension release](https://github.com/opencred-ai/opencred/releases) and unzip it, or build it yourself with `bun install && bun run --cwd extension build` (the folder is then `extension/.output/chrome-mv3/`).
2. Open `chrome://extensions` and turn on **Developer mode** (top right).
3. Choose **Load unpacked** and pick the unzipped folder.

Open a profile such as `https://bsky.app/profile/garymarcus.bsky.social`: a score mark appears beside the name. Loaded this way the extension does not update itself; repeat the steps for a newer build.

## Commands

Run from `extension/`, or from the repository root with `bun --cwd extension …`.

| Command | What it does |
|---|---|
| `bun run dev` | Development build with reload |
| `bun run build` | Production build in `.output/chrome-mv3/` (load it at `chrome://extensions` → Load unpacked) |
| `bun run zip` | The archive for the Chrome Web Store, in `.output/` (also built by the "Release extension" workflow) |
| `bun test` | Unit tests: matching rules against the fixture pages, record wording, disclosures |
| `bun run compile` | Type check |
| `bun run verify` | Runs the built extension in headless Chromium against the fixture pages |

`bun run verify` needs a build and Playwright. Playwright is not a dependency of this repository: install it anywhere and set `NODE_PATH` to its `node_modules` folder.

```bash
bun run build
NODE_PATH=/path/to/node_modules bun run verify
NODE_PATH=/path/to/node_modules node scripts/verify.mjs --live          # also the live API, bsky.app and x.com
NODE_PATH=/path/to/node_modules node scripts/verify.mjs --screenshots   # rewrites store-assets/*.png (see docs/chrome-web-store.md)
```

## Layout

- `entrypoints/content.ts`: content script for `x.com`, `twitter.com`, `www.linkedin.com` and `bsky.app`.
- `entrypoints/background.ts`: service worker. The only code that makes network requests.
- `entrypoints/popup/`: toolbar popup (records on the page, search, per-site switches).
- `src/content/identity.ts`: the rules that decide which account a name on the page belongs to.
- `src/content/matchers.ts`, `mark.ts`, `popover.ts`, `deep-view.ts`: scanning, the mark, the hover panel, Deep View.
- `src/lib/`: subject list parsing, storage, score and wording helpers.
- `tests/fixtures/`: reduced and reconstructed pages. The first line of each gives the address it is served at and the marks it must produce.
- `store-assets/`: Chrome Web Store screenshots and promotional tiles, and the demonstration pages they are made from. Not part of the build.

## Matching rules

A mark is shown only on evidence that names the account:

- A profile header is matched by the handle in the page address. A different handle displayed in the header cancels the match.
- A post is matched by its author link: a name link paired with an `@handle` link to the same profile. Mentions, reposts, affiliation badges and text that happens to contain a handle are not evidence.
- A record with insufficient claims, or with low or unstated confidence, gets no mark beside names. The popup and Deep View say why in words.

The signed-out X pages and the Bluesky pages in `tests/fixtures/` use the markup the live sites served on 3 December 2026, reduced; the false-positive cases are written in that markup. The signed-in X pages are reconstructions, not recordings, and LinkedIn has no fixtures.

## Network and storage

The extension asks for the `storage` permission and no host permission. Every request it makes and every key it stores is listed in `docs/chrome-web-store.md` and in the privacy policy (`web/src/app/privacy/page.tsx`). `tests/disclosure.test.ts` fails when the code and those two files disagree, so change them together.
