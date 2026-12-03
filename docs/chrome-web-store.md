# Chrome Web Store Publishing Guide

Ready-to-paste listing copy, **Privacy Practices** answers, and packaging checklist for publishing the `opencred` browser extension to the Chrome Web Store.

Every statement below reflects the current implementation in `extension/wxt.config.ts`, `extension/entrypoints/background.ts`, `extension/entrypoints/content.ts`, `extension/entrypoints/popup/App.tsx`, and `extension/src/lib/storage.ts`.

---

## 1. Store Listing Fields

### Name

```text
opencred
```

### Short description

Verified length: **114 characters** (Chrome Web Store limit: 132 characters).

```text
Public track records verified by independent AI agents, shown beside matched profiles on X, Bluesky, and LinkedIn.
```

> Note: `extension/wxt.config.ts` sets the manifest `description` to `Public track records, verified by open agents.` (48 characters), which Chrome Web Store uses as the store summary (`Summary from package`). Either string is within the 132-character limit.

### Detailed description

```text
opencred shows public track records verified by independent AI agents right next to matched public figures and organizations on X (x.com, twitter.com), Bluesky (bsky.app), and LinkedIn (www.linkedin.com).

HOW IT WORKS
- Inline marks: When a profile or feed post matches a subject in the public opencred dataset, a small inline score mark appears beside their name.
- Hover cards: Hover or click a mark to view the subject's headline score, count of resolved claims, confidence level (including the 80% range for medium-confidence records), category sub-scores, and a link to the full record on opencred.ai.
- Local search & controls: Open the toolbar popup to search subjects by name, role, or handle and toggle X, Bluesky, or LinkedIn marks on or off independently.

OUTCOME-BASED, OPEN METHODOLOGY
- opencred evaluates public statements only and reports neutral, outcome-based verdicts (such as true, mostly true, mixed, mostly false, false, unresolvable, or not yet due).
- When evidence is thin or incomplete, claims are marked unresolvable rather than guessed.
- Every record on opencred.ai links to its public sources and full audit trail. Judge agreement (consistency) is reported separately from accuracy against known published outcomes.

PRIVACY BY DESIGN
- No browsing history, cookies, page text, or personal data is ever collected or transmitted.
- Profile matching and popup search run entirely locally in your browser against a cached copy of the public dataset.
- The extension makes only one type of background request: a periodic GET request to https://opencred.ai/api/subjects (at most once every 6 hours) to refresh the public JSON dataset.
- All code is open source (MIT) and the public dataset is licensed under CC BY 4.0: https://github.com/opencred-ai/opencred
```

### Category

- **Recommended:** `Productivity` (or `Tools` / `Search Tools` if your Developer Dashboard view exposes sub-categories — `opencred` acts as a lightweight inline reference tool while browsing).
- **Alternative:** `News & Weather` (secondary fit if you want it grouped with news and media-context extensions).

### Language

- `English`

### URLs

- **Homepage URL:** `https://opencred.ai`
- **Privacy policy URL:** `https://opencred.ai/privacy`
- **Support URL:** `https://github.com/opencred-ai/opencred/issues`

---

## 2. Privacy Practices Tab

### Single purpose description

```text
Displays public opencred track-record marks and summary hover cards beside matched public profiles on X, Bluesky, and LinkedIn, with local popup search and per-site enable/disable toggles.
```

### Permission justifications

#### `storage`

```text
Used exclusively with chrome.storage.local to persist:
1. The user's local enable/disable toggles for X, Bluesky, and LinkedIn (opencred_settings, enabledX, enabledBluesky, enabledLinkedIn).
2. A cached copy of the public JSON subject list fetched from https://opencred.ai/api/subjects (opencred_subjects) so profile matching and popup search run locally without repeated network requests.
3. Two local timestamps (opencred_subjects_updated_at, opencred_subjects_last_failed_at) used to enforce the 6-hour refresh interval and 5-minute retry cooldown.
No personal or browsing data is stored.
```

#### Host permission: `https://opencred.ai/*`

```text
Used solely by the background service worker (background.js) to send a read-only GET request to https://opencred.ai/api/subjects (at most once every 6 hours, with a 5-minute cooldown after failed attempts) to refresh the cached public JSON subject dataset. No cookies, user identifiers, or page data are sent with the request.
```

#### Content script host matches: `https://x.com/*`, `https://twitter.com/*`, `https://bsky.app/*`, `https://www.linkedin.com/*`

```text
Used solely by the content script (content-scripts/content.js) to inspect public profile links/handles and page theme (light/dark) locally in the DOM, look up matches against the locally cached public dataset, and inject the inline score mark and shadow-DOM hover card beside matched subjects. No page contents, visited URLs, or handles ever leave the browser.
```

### Are you using remote code?

Select: **No, I am not using remote code.**

Explanation (if prompted or for review notes):

```text
All JavaScript, CSS, HTML, and a bundled fallback copy of subjects.json are packaged directly inside the extension zip. The background service worker only fetches static JSON data from https://opencred.ai/api/subjects, parses it with response.json(), and validates every field with isValidSubjectList() before storing it in chrome.storage.local. The extension never fetches, evaluates, or injects remote scripts or executable code.
```

### Data usage

- **"What user data do you plan to collect from users now or in the future?"**
  - Leave **all** data-collection checkboxes **unchecked** (the extension collects no user data).
- **Certifications (check all three):**
  - `[x]` I do not sell or transfer user data to third parties, outside of the approved use cases.
  - `[x]` I do not use or transfer user data for purposes that are unrelated to the item's single purpose.
  - `[x]` I do not use or transfer user data to determine creditworthiness or for lending purposes.

---

## 3. Packaging & Asset Checklist

### Build & package the upload zip

From the repository root:

```bash
bun install
bun run build
bun run --cwd extension zip
```

This produces the Manifest V3 Chrome Web Store archive at:

```text
extension/.output/opencredextension-0.1.0-chrome.zip
```

(The unpacked build for local testing via `chrome://extensions` → **Load unpacked** is at `extension/.output/chrome-mv3/`.)

### Visual assets checklist

- [x] **Extension icons (bundled in zip):** `extension/public/icon/{16,32,48,96,128}.png`
- [ ] **Store icon (`128×128` PNG):** Upload `extension/public/icon/128.png` in the Store Listing tab (ensure 16px transparent padding if required by current CWS guidelines).
- [ ] **Screenshots (`1280×800` or `640×400` PNG/JPEG, 24-bit RGB without alpha):** Prepare 1–5 screenshots (recommended: 4):
  1. Inline `opencred` mark and open hover card on an X timeline or profile (`1280×800`).
  2. Inline `opencred` mark and open hover card on a Bluesky profile or feed (`1280×800`).
  3. Inline `opencred` mark and open hover card on a LinkedIn feed or profile (`1280×800`).
  4. Toolbar popup showing local search results and the X / Bluesky / LinkedIn site toggles (`1280×800`).
- [ ] **Small promo tile (`440×280` PNG/JPEG, no alpha — optional, recommended):** Clean dark `#08090A` tile with the `opencred` mark and tagline.
- [ ] **Marquee promo tile (`1400×560` PNG/JPEG, no alpha — optional):** Only needed if targeting featured placement.

### Pre-submission verification

- [ ] Deploy `web/` so `https://opencred.ai/privacy` is live and returns HTTP 200 before submitting for review.
- [ ] Load `extension/.output/chrome-mv3/` unpacked in Chrome and confirm:
  - Inline marks and hover cards render cleanly on `x.com`, `bsky.app`, and `www.linkedin.com` in light and dark themes.
  - Popup search filters locally and the X / Bluesky / LinkedIn toggles add/remove marks immediately.
  - Network tab in the extension service worker shows only `GET https://opencred.ai/api/subjects` and zero requests containing browsing data.
- [ ] Verify the `version` in `extension/wxt.config.ts` and `extension/package.json` is bumped for every subsequent submission.
