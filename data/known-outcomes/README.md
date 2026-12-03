# Known-outcome sets

This directory holds opencred's accuracy check: claims whose outcome someone else has already published, so that opencred's verdicts can be compared with an answer it did not produce. Agreement between opencred's judges measures consistency. Agreement with these published outcomes is the accuracy measure (see `docs/decisions.md`, "Separate consistency from accuracy").

Built on 3 December 2026. There are 608 records from six sets. 182 of them (30% of each stratum) are a sealed holdout that is not in this repository. The other 426 are the development set here.

| File | What it is |
|---|---|
| `development.json` | The development set: `meta`, `persons`, `documents` and `records`. |
| `leak-domains.json` | Domains and URL prefixes that host or copy an answer key, per set. |
| `hash.ts` | Prints the canonical SHA-256 of a JSON file: `bun data/known-outcomes/hash.ts <file.json>`. |

## Record shape

Each entry in `records` has four parts:

- `claim`: a `Claim` (`packages/core/schemas/claim.schema.json`) with `origin.source = "known_outcome_set"`. `persons` and `documents` hold the matching `Person` and `Document` records. Every record validates against the core schemas.
- `known_outcome`: the published outcome. It is not a `Verdict`, because a `Verdict` needs a `criteria_id` and evidence written by opencred. It has these fields:
  - `grade`: a `VerdictGrade`.
  - `grader` and `grader_kind`: `self` when the speaker graded their own claims, `independent` otherwise.
  - `grading_url` and `graded_on`.
  - `raw_label`: the grader's own marking, verbatim or described exactly.
  - `raw_note`: the grader's comment, where there is one.
  - `mapping_rule`: how the marking became the grade.
  - `judgement_call` and `judgement_note`.
- `provenance`: where the quote sits in its source, the source the grader cited, the Etak record for reused claims, and the fetch result. It also has `quote_source_on_leak_list`, explained below.
- `set`: the set key.

Every quote is verbatim from the page at `documents[].url` and passes opencred's own quote checker (`packages/core/src/quote-check.ts`, `qc-1.0.0`): 608 of 608 verified. `context` is cut from the page by `extractClaimContext`, with 100 words on each side. The exception is a claim whose quote source is itself on the leak list; its context is the quote alone (see below). Each claim's `proposition` is a restatement written for this set, and `quote` is never paraphrased.

## Sets

| Set | Claims | Type | Graded by | Grader kind | Records | Dev | Holdout |
|---|---|---|---|---|---|---|---|
| `musk` | Elon Musk's self-driving timelines, 2014 to 2026 | prediction | Wikipedia, *List of predictions for autonomous Tesla vehicles by Elon Musk*, "Met" column (retrieved 3 Dec 2026) | independent | 32 | 23 | 9 |
| `seoul` | Frontier AI Safety Commitments (Seoul, May 2024): publish a safety framework by the Paris summit | promise | METR, list of published frontier safety policies (metr.org/fsp) | independent | 19 | 13 | 6 |
| `whitehouse` | White House voluntary AI commitments (July 2023), per company and commitment | promise | Wang et al. 2025, *Do AI Companies Make Good on Voluntary Commitments to the White House?* (arXiv:2508.08345v2) | independent | 56 | 39 | 17 |
| `kurzweil` | Ray Kurzweil, *The Age of Spiritual Machines* (1999): predictions for 2009 and 2019 | prediction | Stuart Armstrong's volunteer assessments on LessWrong (published 2013 and 2020) | independent | 277 | 194 | 83 |
| `brooks` | Rodney Brooks, dated predictions of 1 January 2018 | prediction | Brooks's annual scorecard (January 2026) and "House Cleaning" post (July 2026) | self | 53 | 37 | 16 |
| `scott_alexander` | Scott Alexander's predictions for 2019, 2020, 2021 and 2018 to 2023 | prediction | His own grading posts (2020 to 2023) | self | 171 | 120 | 51 |
| **Total** | | | | | **608** | **426** | **182** |

- **Etak's sets.** `musk`, `seoul` and `whitehouse` start from Etak Labs' corrected sets. Their records keep Etak's claim id in `provenance.etak`. Records added to the Wikipedia list since Etak's build are included. Etak dropped two Musk rows for reasons unrelated to the outcome; they are included here.
- **Kurzweil.** Quotes and ratings come from Armstrong's spreadsheets, linked from his posts. There are no 2029 records, because no verbatim transcription could be fetched without using an unauthorised copy of the book.
- **Scott Alexander.** Only predictions about public events are included. Items about his own life, friends, house, health, work, blog or surveys are left out, and so are items that only his own opinion can settle. 2022 onwards has no self-graded list (it became the ACX contest). The 2018 and earlier yearly lists are left out because their pages would not load during the build.

## How outcomes map to grades

The scale is `true`, `mostly_true`, `mixed`, `mostly_false`, `false`, `unresolvable` and `not_yet_due`. Where an outcome is unclear, the record is `unresolvable`, not a guess.

| Set | Rule |
|---|---|
| `musk` | Met → `true`. Not met or "No" → `false`. "Maybe" → `unresolvable`, because the grader itself is undecided. "TBD", or a due date still in the future → `not_yet_due`, whatever provisional label the list shows. |
| `seoul` | Framework published by the deadline → `true`. Not published → `false`. Published late → `mostly_false` (opencred's rule: late delivery is at most `mostly_false`). Timing unclear → `unresolvable`. |
| `whitehouse` | Every indicator met → `true`. None met → `false`. Otherwise by the share of the paper's binary indicators met: at most 1/3 → `mostly_false`; between 1/3 and 2/3 → `mixed`; at least 2/3 → `mostly_true`. |
| `kurzweil` | Mean volunteer rating on the 1 (True) to 5 (False) scale: below 1.5 → `true`; 1.5 to below 2.5 → `mostly_true`; 2.5 to 3.5 → `unresolvable` (3 means "cannot decide"); above 3.5 to 4.5 → `mostly_false`; above 4.5 → `false`. |
| `brooks` | Timing shaded "accurate" with its window closed → `true`. Shaded "too optimistic" and never happened, or a "NET" timing broken early → `false`. Shaded "too optimistic" but happened late → `mostly_false`. Uncoloured, NIML ("not in my lifetime", read as not before 2050) or window still open → `not_yet_due`. A row with several timings gives one record per timing. |
| `scott_alexander` | Marked as happened → `true`. Marked as not happened → `false`. Thrown out, ambiguous or not mentioned in the grading → `unresolvable`. Each year has its own marking: bold/italic in 2021; link/plain/italic in 2020; strikethrough/plain/italic in 2019; prose for 2018 to 2023. A three-way item gives one record per option, and the option he resolved to is `true`. |

For a prediction with a stated probability, the grade says whether the event happened, not whether the forecast was good. opencred scores the probability separately (Brier). `stated_probability` is kept on the claim.

### Judgement calls

223 records are flagged `judgement_call: true`, each with a `judgement_note`:

| Set | Flagged | Why |
|---|---|---|
| `kurzweil` | 149 | Mean within 0.15 of a boundary, ratings including both a 1 and a 5, spread above 1.2, or a single rating. |
| `brooks` | 25 | Early calls on open windows, NIML read as 2050, a "BY 2027" item that happened in 2023, the late Starliner item, the "hemming and hawing" shade, and others. |
| `whitehouse` | 19 | Partial indicator scores mapped by share. |
| `scott_alexander` | 16 | Subjective items, and items where he was unsure himself. |
| `seoul` | 9 | Seven `false` grades rest on the signatory's absence from METR's list, not on positive evidence. One late delivery; one with unclear timing. |
| `musk` | 5 | "Maybe" and partial cases. |

Two systematic choices:

- **Kurzweil 2009.** The 2009 raters were told to judge "up to 2011", but `due_date` is 2009. The separate Youtopia ratings of the 2009 predictions are recorded in `raw_note` only. Pooling them would change 56 of the 172 grades, mostly downwards.
- **Early resolution.** A claim due after 3 December 2026 that the grader has already settled (for example a "BY" claim that has happened) keeps the grader's grade and is flagged.

### Excluded records

Three of Scott Alexander's self-grades disagree with the public record, so they are left out of both the development set and the holdout. Scoring against a key believed to be wrong would penalise correct verdicts, and overriding the grader would make this set the grader. They are listed in `meta.excluded`:

- 2019: "Current government shutdown ends before Feb 1". Graded as not happened, but the shutdown ended on 25 January 2019.
- 2020: "UK, EU extend 'transition' trade deal". Graded as happened, but the transition period was not extended.
- 2018 to 2023: "SLS sends an Orion around the moon". Graded as not happened, but Artemis I did this in November and December 2022.

## Future-dated claims

32 records are `not_yet_due`: 28 from `brooks` (due 2026 to 2050) and 4 from `musk` (due 2026). 23 are in the development set and 9 are in the holdout. Their outcomes cannot be in any model's training data. Score them only after their due dates pass and the grader has published. The last line of Scott Alexander's 2023 grading post lists about 12 probability items due on 1 January 2028; they could be added as further future-dated claims.

## Answer-key leaks

`leak-domains.json` lists 43 targets. Each entry has a `target`, a `scope` (`domain` including subdomains, or `url_prefix`), a `kind` (`grading_page`, `tracker`, `mirror` or `aggregator`), the `sets` it applies to and a `reason`. When opencred judges a set's claims, evidence from a listed target must be excluded, or the verdict tagged as citing the answer key. Archived copies of a listed target (web.archive.org, archive.today and the like) count as the target.

For 511 of the 608 records, the quote source is itself on the leak list. These are flagged `provenance.quote_source_on_leak_list: true`:

- all of `kurzweil`: the assessment spreadsheets hold the predictions and the ratings side by side;
- all of `brooks`: his own site;
- 171 of `scott_alexander`: the grading posts or his blog;
- 10 of `musk`: the Wikipedia list itself, used where the cited source could not be fetched.

For these records:

- `context` is the quote alone, so the claim carries no grading text.
- When running opencred over the set, give agents the claim's quote, proposition, speaker, `said_on` and `due_date`. Do not give them the document URL, `known_outcome` or `provenance`.
- `claim.origin.source_url` is null throughout for the same reason.

Model training data is a leak no list can block, which is why the future-dated claims and the holdout exist.

## Holdout

- **Where.** The holdout is held privately, outside this repository. It is scored rarely, against a fixed method version, and only totals are reported. Never tune prompts or rules on it.
- **Split.** Each set is stratified by claim type × (resolved | `not_yet_due`). Within each stratum, records are ordered by the SHA-256 of `"<seed>:<claim id>"`, and the first `floor(0.30 × n + 0.5)` go to the holdout. The seed is a random 256-bit hex string, kept with the holdout.
- **Seed SHA-256 (of the seed string):** `d0cf13bcf40f8e65191e2acdaab46a711def7369ab9d4c17a6fca07aa9804974`
- **Holdout canonical SHA-256:** `2c49ea9892abfc9f3fbf6bbeca96d3290a0672897940b8ea209e1f0064ce9e2d` (the file is `{"name": "opencred known-outcome holdout", "records": [...]}`)
- **Size.** 182 records.
- **Composition.** Set / type / grade:

| Set | Type | Holdout grades |
|---|---|---|
| `brooks` | prediction | true 7, false 1, not_yet_due 8 |
| `kurzweil` | prediction | true 14, mostly_true 9, unresolvable 18, mostly_false 22, false 20 |
| `musk` | prediction | true 1, false 7, not_yet_due 1 |
| `scott_alexander` | prediction | true 24, false 27 |
| `seoul` | promise | true 1, false 4, unresolvable 1 |
| `whitehouse` | promise | true 8, mostly_true 1, mostly_false 2, false 6 |

The full composition is also in `development.json` at `meta.split.holdout_composition`.

## Hashes

- **Canonical JSON:** object keys sorted, no whitespace, UTF-8, numbers as `JSON.stringify` writes them (integral numbers have no decimal point).
- **`development.json`:** canonical SHA-256 `63ccc8ad5aeb80363452adc0995e35681fcd3b759379961a1729c295376eedaf`.
- **`leak-domains.json`:** canonical SHA-256 `5959addb9f9b0d613937bdd7ae5b91a5f7fcde397dd377dcf459a244f4f6b62a`.

To check a hash:

```bash
bun data/known-outcomes/hash.ts data/known-outcomes/development.json
```

## Caveats

- **Self-graded sets.** `brooks` and `scott_alexander` are graded by the speaker. A grade there is the speaker's reading. Brooks, for example, does not count driverless services that use remote human assistance. Report self-graded and independently graded sets separately.
- **Membership can be inferred.** All six sources are public, so anyone can work out which records are in the holdout by comparing the sources with the development set. The holdout's protection is procedural: tune only on the development set, score the holdout rarely, and report totals only.
- **Archiving.** The documents carry `text_sha256` from the build's own fetch, but `archive_url` is null. Archive them through opencred's archiver before relying on them.
- **The Wikipedia list changes.** The `musk` outcomes are the list as retrieved on 3 December 2026.
- **opencred's archive.** `archive-check.json` records, per document, the hash of opencred's own archived text (`packages/verifier/scripts/archive-known-outcomes.ts`) and the sources opencred cannot read yet: the two Kurzweil `.xlsx` spreadsheets and one article that refuses opencred's fetcher. The quote re-check in CI uses archived text matching either hash when `OPENCRED_ARCHIVE_DIR` is set.
