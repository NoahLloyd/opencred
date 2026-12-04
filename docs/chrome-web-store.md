# Chrome Web Store submission

Listing copy, Privacy practices answers, notes for the reviewer and the packaging steps for the `opencred` browser extension, version 0.1.0.

Every statement here describes what the code does as of 4 December 2026. `extension/tests/disclosure.test.ts` fails if the code starts making a request, asking for a permission or writing a storage key that this file and the privacy policy (`web/src/app/privacy/page.tsx`) do not list. If the code changes, change this file with it.

Section 5 lists what is still missing before the extension can be submitted.

---

## 1. Store listing

### Name

```text
opencred
```

### Summary

91 characters (limit 132). It is the manifest `description` in `extension/wxt.config.ts`, so the dashboard fills it in from the package.

```text
Shows a person's opencred public track record beside their name on X, Bluesky and LinkedIn.
```

### Detailed description

```text
opencred shows a person's public track record beside their name on X (x.com, twitter.com), Bluesky (bsky.app) and LinkedIn (www.linkedin.com).

A track record is a list of public statements a person or organisation has made (factual claims, promises and predictions), how each one resolved, and a score that summarises them. Records are public at opencred.ai and the data is open (CC BY 4.0).

WHAT YOU SEE
- A small mark with the score beside the name of anyone who has an opencred record, on their profile page and on their posts. A mark appears only where the page links that name to the person's own account. An account with a similar name, a mention or a repost gets none.
- Hover over a mark, or move to it with the keyboard, to see the person's name, score, number of resolved claims and, where the record has them, separate scores for facts, promises and predictions.
- Click a mark to open Deep View: each claim, how it resolved, the evidence, the source and how it was checked.
- The toolbar popup lists the records found on the current page, searches all records, and turns marks on or off for each site.

WHAT THE SCORE SAYS
- opencred judges public statements only. It records outcomes (true, mostly true, mixed, mostly false, false, unresolvable, not yet due) and says nothing about motives or character.
- A record with too few resolved claims shows "Insufficient record" instead of a score. A record with low or unstated confidence says so in words and gets no mark beside names.
- Each claim shows how it was checked and how many verdicts it has. Agreement between verdicts is shown as agreement. It measures consistency, not accuracy.

PRIVACY
- Names are matched in your browser against a copy of the public list. The pages you visit and the text on them are not sent anywhere.
- The extension makes three kinds of request, all to opencred.ai and all without cookies or a referrer: the public list of people (at most once every 6 hours), one person's public record when you hover over or open their mark, and that person's picture when Deep View opens.
- No account, no ads, no analytics. One permission: storage.
- Open source (MIT): https://github.com/opencred-ai/opencred
- Privacy policy: https://opencred.ai/privacy
```

The earlier copy said records are "verified by independent AI agents". Do not restore it without checking the data: on 4 December 2026 every claim in the public dataset was imported from Etak and carries one verdict (`checked.source: "etak_import"`). The copy above only says that each claim shows how it was checked, which is true of every record.

### Category, language, URLs

- **Category:** `Tools` (under Productivity). Alternative: `News & Weather`.
- **Language:** English.
- **Homepage:** `https://opencred.ai`
- **Privacy policy:** `https://opencred.ai/privacy`
- **Support:** `https://github.com/opencred-ai/opencred/issues`

---

## 2. Privacy practices

### Single purpose

```text
Shows the public opencred track record of a person or organisation beside their name on X, Bluesky and LinkedIn: a score mark, a hover panel with the summary, and a view of the claims behind it.
```

The popup (search, list of records on the current page, per-site switches) serves the same purpose and adds no other function.

### Permission justifications

The manifest asks for one permission, `storage`, and no host permission.

#### `storage`

```text
chrome.storage.local holds two things. (1) The user's three switches for showing marks on X, LinkedIn and Bluesky: opencred_settings, plus copies in enabledX, enabledLinkedIn and enabledBluesky that earlier versions read. (2) A copy of the public list of people with an opencred record, fetched from https://opencred.ai/api/subjects (opencred_subjects), with the time it was last received (opencred_subjects_updated_at) and the time a request last failed (opencred_subjects_last_failed_at), so the list is requested at most once every 6 hours and a failed request is retried no sooner than 5 minutes later. Nothing about the user or their browsing is stored.
```

#### Host permissions

None. Version 0.1.0 drops the earlier `https://opencred.ai/*` host permission. The service worker reads the opencred.ai API without it because the API answers with `Access-Control-Allow-Origin: *`. This was checked against the live API with the built extension: the list and one record were both fetched with no host permission in the manifest. If the dashboard asks for a host permission justification, the answer is that none is requested.

#### Content script matches: `https://x.com/*`, `https://twitter.com/*`, `https://www.linkedin.com/*`, `https://bsky.app/*`

```text
The content script runs on these four sites to find the names of people who have a public opencred record and to show the mark, hover panel and claim view beside them. It reads the page address, profile links and displayed handles, and whether the page is light or dark. It compares them with the public list held in the browser. Nothing read from the page is sent anywhere or stored.
```

### Remote code

Select **No, I am not using remote code.**

```text
All JavaScript, CSS and HTML is in the package, with a bundled copy of the public list. The service worker fetches JSON from https://opencred.ai/api/subjects and https://opencred.ai/api/subjects/<slug>, parses it with response.json() and checks each entry field by field (validSubjectsFrom and parseSubject in src/lib/subjects.ts); an entry with an unexpected value is skipped. Text from a record is put on the page with textContent, never as HTML. Links from a record are used only if they are http or https addresses. No script is fetched, evaluated or injected.
```

### Data use

Everything the extension sends, in full:

| # | Request | When | What it carries |
|---|---------|------|-----------------|
| 1 | `GET https://opencred.ai/api/subjects` from the service worker | On install, on browser start, and when a page on one of the four sites loads or the popup opens, but only if the stored list is more than 6 hours old. After a failure, not again for 5 minutes. | Nothing: no cookies (`credentials: 'omit'`), no referrer. |
| 2 | `GET https://opencred.ai/api/subjects/<slug>` from the service worker | When the user hovers over a mark or moves keyboard focus to it, or opens Deep View from a mark, the hover panel or the popup. Kept in memory for 5 minutes. | The slug of the public record. No cookies, no referrer, no page address. |
| 3 | Image `https://opencred.ai/avatars/<slug>.jpg` loaded by the page | When Deep View opens. Only opencred.ai addresses are accepted. | The slug in the address. No referrer (`referrerPolicy="no-referrer"`). |
| 4 | Links the user clicks, opened in a new tab with `rel="noopener noreferrer"` | Only on a click. | Deep View: the record on opencred.ai, `https://opencred.ai/about#contribute` (how to contribute with an agent), each claim's source, each piece of evidence, the Etak report the record was imported from. Popup: opencred.ai and `https://opencred.ai/about#contribute`. Sources, evidence and Etak are third-party sites. |

Like any request, 1 to 3 reach the server from the user's IP address with the browser's user agent. opencred's code does not record either. The hosting provider keeps standard request logs.

Everything the extension stores is in `chrome.storage.local`, seven keys: `opencred_settings`, `enabledX`, `enabledLinkedIn`, `enabledBluesky`, `opencred_subjects`, `opencred_subjects_updated_at`, `opencred_subjects_last_failed_at`. It uses no cookies and no other browser storage.

The popup asks the content script of the active tab which records are on the page and can ask it to open Deep View (`tabs.query` and `tabs.sendMessage`, which need no `tabs` permission for this). That stays inside the browser.

**"What user data do you plan to collect?"** Recommended answer: leave every box unchecked. The reasoning, for whoever submits to confirm: request 2 tells the server which public record was asked for, but it carries no identifier, cookie or page address, and opencred does not store it or link it to a person. If the publisher reads the form more strictly, the nearest category is "User activity", and the privacy policy already describes the request in those terms.

**Certifications:** tick all three (no sale or transfer of user data outside approved uses; no use unrelated to the single purpose; no use for creditworthiness or lending).

---

## 3. Notes for the reviewer

Paste into "Notes for reviewers", after checking the two outstanding items in section 5 that concern these addresses.

```text
No account or sign-in is needed to see the extension work.

1. Install, then open https://bsky.app/profile/garymarcus.bsky.social without signing in. A score mark appears after the name at the top of the profile and after the author's name on each of that account's own posts. Lines that say "Reposted by" get no mark.
2. Hover over a mark: a panel shows the person's name, score and number of resolved claims, with category scores where the record has them. With the keyboard: Tab to a mark, Down Arrow moves into the panel, Escape closes it.
3. Click a mark, or press Enter on it: Deep View opens with the claims, their outcomes, evidence and sources. Escape closes it.
4. Open the toolbar popup: it lists the records found on the page, searches all records and has a switch for each site.
5. Open https://bsky.app/profile/bsky.app: no marks, because that account has no opencred record.

The same works on https://x.com/sama without signing in: a mark after the name in the profile heading and on that account's posts. LinkedIn shows profiles only to signed-in users.

The extension requests one permission (storage) and no host permission. Its network requests are listed in the privacy policy at https://opencred.ai/privacy.
```

What was actually checked, and how:

- `https://bsky.app/profile/garymarcus.bsky.social`, signed out, live, 4 December 2026, built extension in headless Chromium (`scripts/verify.mjs --live`): 8 marks, on the profile header and 7 of the account's own posts among 28 loaded; none on "Reposted by" lines.
- `https://bsky.app/profile/bsky.app`, signed out, live, same run: no marks.
- `https://x.com/sama`, signed out: **not checked live.** x.com refuses the automated browser. The extension was run against a copy of the page x.com served to a signed-out browser on 3 December 2026, with the site's scripts removed: 8 marks, on the profile heading and 7 posts by that account, and none on an embedded post by an account with no record.
- X when signed in, and LinkedIn: **not checked.** The X signed-in pages in `extension/tests/fixtures/x/logged-in-*.html` are reconstructions, not recordings.

---

## 4. Build, check and package

From the repository root:

```bash
bun install
bun run build
bun --cwd extension test
bun --cwd extension run zip
```

The archive to upload is `extension/.output/opencredextension-0.1.0-chrome.zip` (11 files: `manifest.json`, `background.js`, `content-scripts/content.js`, `popup.html`, its script and stylesheet, and five icons). Tests, fixtures, `scripts/` and `store-assets/` are not in it. The unpacked build for `chrome://extensions` → Load unpacked is `extension/.output/chrome-mv3/`.

To run the built extension in a real browser against the fixture pages (needs Playwright installed somewhere; it is not a dependency of this repository):

```bash
NODE_PATH=/path/to/node_modules bun --cwd extension run verify            # fixtures only, no request leaves the machine
NODE_PATH=/path/to/node_modules node extension/scripts/verify.mjs --live  # also the live API, bsky.app and x.com
```

### Screenshots

Three 1280×800 PNGs (24-bit, no alpha) are in `extension/store-assets/`:

1. `1-marks-beside-names-1280x800.png`: marks beside names on a profile page and its posts.
2. `2-hover-inspector-1280x800.png`: the hover panel for one person.
3. `3-deep-view-1280x800.png`: Deep View for one person.

They are generated by `node extension/scripts/verify.mjs --screenshots` from `extension/store-assets/demo/profile.html`, a plain demonstration page served to the built extension at `https://x.com/sama`. The page is labelled as a demonstration, shows grey bars in place of post text so that no words are attributed to anyone, and does not copy any site's design. The marks, the panel and Deep View are the extension's real output for the records bundled with it.

---

## 5. Outstanding before submission

- [ ] **Check `https://x.com/sama` by hand, signed out,** in ordinary Chrome with the unpacked build. Until that is done, remove the x.com sentence from the reviewer notes or keep it knowing it rests on a recorded copy of the page.
- [ ] **Check X signed in and LinkedIn signed in by hand.** Neither has been run against the real site. LinkedIn matching was not changed in this version.
- [ ] **Check the profile picture in Deep View on live x.com.** The page's content security policy may block the image, in which case initials are shown. Either result is acceptable; the listing does not promise the picture.
- [ ] **Re-read the listing copy against the live data** on the day of submission, in particular the sentences about how claims were checked.
- [ ] **Deploy the privacy policy.** `https://opencred.ai/privacy` must show the version in `web/src/app/privacy/page.tsx` (effective 4 December 2026) before the listing links to it.
- [ ] **Deploy the API change that adds `linkedin_slug` to `/api/subjects`.** Until then LinkedIn matching uses the slugs bundled with the extension, and people added to the dataset later are not matched on LinkedIn.
- [ ] **Screenshots of the real sites, if wanted.** The three in `store-assets/` use a demonstration page. The store accepts 1 to 5. There is none of the popup yet.
- [ ] **Store icon.** Upload `extension/public/icon/128.png` and check it against the current size and padding guidance.
- [ ] **Promo tiles.** None exist. Small tile 440×280 and, optionally, marquee 1400×560. PNG or JPEG, no alpha.
- [ ] **Developer account details.** Publisher name, contact email shown on the listing, verified email, and the trader or non-trader declaration the dashboard asks for. None of these are in the repository and none have been chosen here.
- [ ] **Decide the data-collection answer** in section 2 (recommended: nothing collected).
