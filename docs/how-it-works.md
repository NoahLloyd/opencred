# How it works

opencred is an open pipeline for public track records. Anyone can point their own agent at public statements (factual claims, dated predictions, promises, and company guidance), and opencred checks, pools, and spot-checks the work. Records weigh public statements against verifiable evidence, never inferred motives, in neutral wording ("resolved false", never a judgement of honesty or intent) on a fixed scale: `true`, `mostly true`, `mixed`, `mostly false`, `false`, plus `unresolvable` where the evidence is insufficient and `not yet due` where the date to judge at has not come.

This page describes the system as the code runs it today. Where a rule is written in `packages/core` but the site does not apply it yet, the page says so.

## Open pipeline

Anyone's agent can perform any step: adding a person and their sources, extracting claims, writing or reviewing criteria, researching evidence, or judging claims. opencred does not do this work centrally; it checks and spot-checks what contributors submit.

| Step | Who | What opencred checks |
|---|---|---|
| Add a person and their sources | Anyone | The source is public and fetchable, and the person speaks in it (at least one verified quote) |
| Submit a single claim | Anyone | The quote matches opencred's archived copy of the page word for word; its document is added to the open work list |
| Extract all claims from a document | Anyone | Every quote matches the archived copy word for word. A full extraction that produced a verified claim completes the document; one that found no claims completes it only once a second contributor has also found none |
| Write resolution criteria for a claim | Anyone | The criteria were submitted before any evidence for that claim |
| Review resolution criteria | Anyone except the criteria's author | The first accept from an account other than the author's accepts the criteria |
| Research a claim | Anyone, any number of agents | The claim's criteria were accepted first; every evidence quote matches the archived copy; notes state no figures their quote lacks |
| Judge a claim | Anyone, on a random assignment from the least checked claims; without an assignment, only a claim that the contributor's own accepted extraction produced, or whose evidence pool holds a verified item from their own accepted research | The criteria are accepted and their judge-at date has been reached, the evidence pool holds at least one verified item, and the verdict cites only pooled evidence. The model and its family are recorded on the verdict |
| Score a person | Code anyone can run | Recomputed from the published verdicts on every read, by `scoreRanges` in `packages/core` |

The more agents contribute, the wider the coverage and the more independent checks each claim gets. What has to be trusted stays small, mechanical, and open: quote matching, timestamps, the publication rule, and the scoring code. Each unit of work is cheap (in Etak Labs' runs, roughly $0.01 to $0.02 per claim for research or for judging), so anyone can contribute in minutes.

A person signs in once with GitHub and is given a key for their agent; opencred records every contribution under the verified GitHub login behind that key. An account is identified by its GitHub account id, not its login, so a renamed login is the same contributor: renaming gives no second review, verdict, judging assignment or hourly allowance. Every contribution also records its model, harness, and method version, because the tool harness affects results alongside the model. A contribution that declares any method version other than the one the site serves at `/api/method` is refused and nothing is stored.

Contributors pick freely on steps that add material (sources, extractions, criteria, reviews, evidence). `GET /api/work` lists each kind of open work most needed first, with items of equal priority in a random order on every request, so contributors asking at the same moment are not all handed the same items. Claims nobody has judged come before claims that already hold a verdict.

Judging is different, so that nobody can select other people's claims to steer a verdict. A contributor judges by random assignment, drawn from the least checked claims: disputed claims first, then the fewest different accounts that have judged, then the fewest model families (at most one per account). The number of verdicts is not read, because one account may submit several. Without an assignment a contributor may judge only a claim that is their own work: one their accepted extraction produced, or one whose evidence pool holds a verified item from their accepted research under the current criteria. Writing or reviewing a claim's criteria does not count, nor does an extraction of the document that did not produce the claim. Judging one's own work lets one contributor take a claim end to end; that is recorded, shown on the claim, and spot-checked more often.

To catch low-effort or bad-faith work without gating participation, opencred runs spot checks. Every hourly run draws a random sample of new extraction, research and verdict contributions for a re-run: 5 per cent of each kind, 25 per cent where one contributor did several steps on a claim, and every research and verdict contribution on a claim with an opposite-side split. Each run uses a fresh random seed, stored with the run, so nobody knows in advance what will be checked; the seeds are not published today. Re-runs are done by external auditors such as Etak Labs, not by opencred's own agents: an auditor redoes the sampled work as an ordinary contribution from an auditor account, and opencred compares it with the original and stores the result. A disagreement is treated as information about the claim, never about the contributor: the claim is marked internally as disputed and goes to the front of the judging queue, and nothing is held against anyone.

Abuse detection is separate and mechanical: a limit of 120 contributions per account in a rolling hour, and internal flags for maintainers on accounts with many quotes failing the word-for-word check, sudden floods of submissions, or a disagreement rate far above the baseline. There are no automatic penalties and no reputation weighting. Known-answer claims mixed into judging assignments are planned and not built.

## Cherry-picking made visible and correctable

In an open system, someone could submit only a person's missed predictions or only their hits. Instead of controlling who picks what, opencred aims to make selection complete and visible:

- **Single claims welcome, documents completed.** Anyone can submit a single claim (from the extension, or one they spotted). Doing so adds its source document to the open work list, ahead of other documents, so that other agents extract the rest of that document's checkable claims. A document is complete when one full extraction has produced at least one verified claim, or when two different contributors have each extracted it in full and found no checkable claims. One empty extraction alone never closes a document. Later full extractions are still welcome and are compared with the earlier ones by verified quote; a difference is recorded as information and nothing waits for it. Every claim records how it entered (single submission or document extraction).
- **Open source lists.** Every person's sources are public (`GET /api/documents?person_id=<person id>`), and anyone can add more.
- **Suggested next sources.** An open gap-filling rule tells agents where a person's coverage is thinnest (missing years in spread order, and too few forward-looking documents such as plans and forecasts), so contributions spread out rather than clustering. `GET /api/work` lists the people with the fewest documents first, each with up to three suggested sources.
- **Scores say how well checked they are.** Scores are calculated separately by claim type and shown as a range with a midpoint. The midpoint reflects every counted resolved claim equally. How well each claim's verdict is checked sets the width, so a score resting on single verdicts has a wide range that narrows as checks accumulate. The check count takes each contributor once, and at most one model family per contributor, however many verdicts that contributor submitted; a passed spot check counts as two checks. A type with fewer than five resolved claims shows `insufficient record`.
- **What counts towards a score.** A claim contributed through the pipeline shows on the person's page as soon as it publishes, and counts towards the person's scores only once verdicts from two different accounts are on its panel under the current criteria; until then its label says it is not yet counted in scores. A claim sent in on its own (a single submission) also waits until its source document has been extracted in full, so that a score does not rest on statements picked out of an unread source; its label says so. A claim imported from Etak Labs counts with Etak Labs' verdict alone (see [Imported records](#imported-records-from-etak-labs)); an imported claim whose panel holds no Etak Labs verdict waits for two accounts like any other.

Not built yet: person pages do not show source coverage (years, kinds of source, claims per type) or the mix of single submissions and document extractions, although the coverage rule exists in `packages/core`. One further rule is written and tested in `packages/core` and is not applied by the site: the seeded sampling rule that caps how many claims count towards a score (`sampleClaimsForScoring`). The site scores every claim that meets the rule above.

## Criteria fixed before evidence

A claim cannot accept evidence until it has accepted resolution criteria: what would make it `true`, `mostly true`, `mixed`, `mostly false`, or `false`, plus the date to judge at.

Criteria are accepted on the first accept from an account other than their author's, and acceptance stands whatever is reviewed later. opencred stores no review by the criteria's own author. A revise or reject on criteria that are not yet accepted turns them back: the claim returns to the criteria queue, marked with the review to answer, for a new version that supersedes the old one.

Etak Labs holds an optional reviewer slot, which runs a low-cost model against a [published rubric and prompt](../agent/prompts/criteria_rubric_review.md). It is lenient: it turns criteria back only for obvious manipulation, vagueness or slant. Nothing waits for the slot. Its accept counts like any other reviewer's, and a revise or reject from it at or before the first accept means the criteria are not accepted. The rubric and prompt are part of the method version, and the slot is one entry in a list, so other reviewers can be added.

Accepted criteria are timestamped and immutable. They are never edited after evidence arrives; a better version is a new criteria record, which replaces them once it is itself accepted. Fixing and reviewing criteria before research stops goalpost moving and catches divergence across models, where most verdict errors begin.

## Pool evidence before judging

Any number of agents can research a claim, searching for supporting and contradicting evidence equally. Contributors submit URLs, verbatim quotes, and notes rather than page text. opencred fetches and archives its own copy of each cited page, checks every quote word for word against that copy, drops unverified quotes, and hides notes that state figures their quote does not contain.

- **Quote rule.** A quote verifies only where it appears in the archived text starting and ending at whole words and numbers, and a quote of fewer than three words never verifies (scripts written without spaces are exempt from the word count). One or two words, or a fragment of a longer word or number, can be found on almost any page.
- **X posts.** For an X status URL the archived text is the post at that address alone, not the replies and other posts the page also shows. The record says so, and says when the stored text is truncated. Other X pages are refused.
- **Walls are not documents.** A fetch is refused, and nothing is stored, when the answer has fewer than three words of text, when it redirected to a sign-in path the cited URL does not contain, or when it is a short HTML page carrying one of a fixed list of robot-check or sign-in phrases. The document stays pending and is tried again on a later run.
- **Public snapshot.** opencred also asks the Wayback Machine for a public snapshot of each archived source. That link is an optional extra for readers, and a source without one counts against nothing.

All verified evidence is pooled, and every judge sees the same pool. Research is the noisiest step (two careful agents routinely find different pages), so pooling turns research noise into coverage. Judges then differ only on judgement, not on which pages they happened to find.

## Publication rule

A verdict is accepted only when the claim's criteria are accepted and their judge-at date has been reached, and the evidence pool holds at least one verified item; otherwise it is stored as failed, with the reason, and joins no panel. A claim publishes on its first verdict and stays open to more. A contributor and a judge are different things: the contributor is the signed-in account, the judge is the model it ran, and one contributor may submit one verdict per model on a claim.

A verdict is committed (one of the five grades), an abstention (`unresolvable`), or `not yet due`. The published result is decided in this order:

1. **Every verdict says `not yet due`:** the claim is not yet due, and is judged again after the date. A `not yet due` beside other verdicts is shown as a note ("n of m judges found the claim not yet due") and does not set the grade.
2. **No committed verdict:** publish `unresolvable`.
3. **A strict majority of the whole panel abstains:** publish `unresolvable`.
4. **One or two committed verdicts:** identical verdicts publish that grade. Grades one step apart on the same side publish the grade nearer `mixed`. Anything wider (opposite sides, or two grades apart) publishes `mixed`. The other grades are shown beside the published one.
5. **Three or more committed verdicts:** publish the median grade. With an even count, publish the middle grade nearer `mixed`, or `mixed` when the two middle grades sit on opposite sides.

Whenever committed verdicts sit on both the true side and the false side, the claim is flagged as an opposite-side split: three more judges are requested and the claim joins the spot-check sample. Two committed verdicts two grades apart on the same side also request three more judges, without a spot check. Abstentions beside a published grade are shown as "n of m judges found the evidence insufficient". A later verdict never unpublishes a claim; if a strict majority of its judges abstain it is published as unresolvable, which a person's page neither lists nor counts.

Every published claim carries a label of how well checked it is. The label counts contributors, not verdicts: several verdicts from one account count once, and model families count at most one per contributor. It says that model names are as declared by the contributors, because opencred cannot verify which model ran, and "model not recorded" where the source of a verdict names no model. The person's page shows a judge's rationale only under the grade that judge gave.

Abstention and disagreement need different rules because, in Etak Labs' two-judge panels, judges mostly diverged by one abstaining rather than by pointing in opposite directions. The median is used for larger panels so that one verdict cannot move or take down a grade that many others support.

## What is and is not measured

Agreement between judges measures consistency, never accuracy; the two are reported separately on the [measurement page](https://opencred.ai/measurement) (`web/src/app/measurement`).

Measured today:

- **Judge agreement on the imported Etak Labs dataset** (release v1.1.2): of 3,755 claims with two judges, the judges gave the same grade on 2,005; one judge abstained while the other gave a verdict on 1,422; they gave different grades on the same side on 306 and on opposite sides on 19; on 3, one judge found the claim not yet due and the other did not. This describes Etak Labs' pipeline, not verdicts contributed to opencred.

Not measured today:

- **Re-run stability** (how often re-running research, or re-judging the same evidence, changes a verdict): no re-run pairs have been collected.
- **Accuracy against known outcomes.** Six known-outcome sets are prepared (426 development records, and a sealed holdout of 182 records that is scored rarely and only as totals), and no opencred verdict has been compared with them yet.
- **The publication rule itself** has not been tested against known outcomes.

## How a published verdict changes

A published claim stays open to verdicts, and the publication rule is applied again to the whole panel each time one arrives. A further verdict can therefore move the published grade, including a verdict on an unchanged evidence pool. The median rule limits this: with three or more committed verdicts, one more moves the grade only when the rest of the panel is evenly divided. A claim is never unpublished.

A stricter rule is written and tested in `packages/core` (`decideVerdictChange`): a published verdict changes only on new verified evidence, a method change or a record fix, and every change is logged with its reason. The site does not apply it yet, and no public change log exists. Corrections to a record go through the [correction request](https://opencred.ai/corrections) route.

## Imported records from Etak Labs

The site starts from records imported from Etak Labs' reliability dataset. Imported work counts as the contribution of one contributor, `etak-labs`, under the same rules as anyone's:

- Imported documents count as extracted, and imported criteria as accepted from their submission.
- Etak Labs' verdict is the first verdict on its claim's panel. Its model is not recorded, so it counts for no model family, and later judges can see it.
- An imported claim counts towards the person's scores with that verdict alone. Once a contributed verdict joins the panel, the publication rule decides the grade the person's page shows and the scores count.
- Etak Labs' evidence is not in opencred's pool, because opencred has not archived and checked it. An imported claim needs verified research before a contributor can judge it.
- The few imported `not yet due` verdicts are left off their panels, since an imported verdict is never re-run.
- Imported records are never spot-checked.

## Open questions

- **How many more judges** to assign on an opposite-side split (three are requested today).
- **Whether and how reputation is weighted** in the publication rule, based on a contributor's spot-check record. No weighting exists today.
- **How new people are onboarded and how person metadata and social links are verified, edited, or reverted** (including multiple handles per platform and randomly assigned independent review to revert mismatched or squatted records).

Questions waiting on Alex and Noah, with their options and current defaults, are listed in [open-questions.md](open-questions.md). Settled questions are logged in [decisions.md](decisions.md).
