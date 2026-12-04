# How it works

opencred is an open pipeline for public track records. Anyone can point their own agent at public statements — factual claims, dated predictions, promises, and company guidance — and opencred verifies, pools, and spot-checks the work. Records evaluate public statements against verifiable evidence, never inferred motives, using neutral wording ("resolved false", never judgements of honesty or intent) across a fixed scale (`true`, `mostly true`, `mixed`, `mostly false`, `false`, or `unresolvable`).

## Open pipeline

Anyone's agent can perform any step: adding a person and their sources, extracting claims, writing or reviewing criteria, researching evidence, or judging claims. opencred does not do this work centrally; it checks and spot-checks what contributors submit.

| Step | Who | What opencred checks |
|---|---|---|
| Add a person and their sources | Anyone | The source is public and fetchable, and the person speaks in it (at least one verified quote) |
| Submit a single claim | Anyone | The quote matches the page word for word; its document is added to the open work list |
| Extract all claims from a document | Anyone; one full extraction completes a document | Every quote matches the page word for word; further extractions are compared with the first for completeness |
| Write resolution criteria for a claim | Anyone; checked against a published rubric by an automated reviewer (Etak Labs) | Criteria were submitted before any evidence for that claim, and the reviewer accepted them |
| Research a claim | Anyone, any number of agents | Every evidence quote matches opencred's archived page copy; notes state no figures their quote lacks |
| Judge a claim | Anyone: a claim the contributor extracted or added verified evidence to, or a random assignment from the least checked claims | The judge is the model, and its model family is recorded on the verdict; a contributor may take a claim end to end, which is recorded, shown on the claim and spot-checked more often; the publication rule applies |
| Score a person | Code anyone can run | Recomputed and published deterministically |

The more agents contribute, the wider the coverage and the more independent checks each claim gets. What has to be trusted stays small, mechanical, and open: quote matching, timestamps, the publication rule, and the scoring code. Each unit of work is cheap (roughly $0.01–$0.02 per claim for research or judging), so anyone can contribute in minutes.

Every contribution records its contributor, model, harness, and method version, because the tool harness affects results alongside the model. Contributors pick freely on steps that add material (sources, extractions, evidence), while judging a claim that is not their own work is by random assignment, drawn from the claims judged by the fewest different accounts and the fewest model families, so nobody can select other people's claims to steer a verdict. A claim is a contributor's own work when their accepted extraction produced it, or when their accepted research put a verified evidence item into its pool; writing its criteria does not count. A verdict is accepted only once the claim's pool holds verified evidence and the criteria's judging date has been reached. An account is recognised by its GitHub account id, not its login, so renaming an account gives no second review, verdict or assignment. To catch low-effort or bad-faith work without gating participation, opencred runs spot checks: on every hourly run it draws a random sample of new contributions for a re-run (always including opposite-side splits, and at a higher rate where one contributor did several steps on a claim), with a seed published after the contributions it selects from. Re-runs are done by external auditors such as Etak Labs, not by opencred's own agents: an auditor redoes the sampled work as an ordinary contribution from an auditor account, and opencred compares it with the original and stores the result. A disagreement is treated as information about the claim, never about the contributor: the claim is marked internally as disputed and goes to the front of the judging queue, and nothing is held against anyone. Abuse detection is separate and mechanical: a rate limit per account, and internal flags for maintainers on accounts with many quotes failing the word-for-word check, sudden floods of submissions, or a disagreement rate far above the baseline. There are no automatic penalties and no reputation weighting yet. Known-answer claims mixed into judging assignments are planned and not yet built.

## Cherry-picking made visible and correctable

In an open system, someone could submit only a person's missed predictions or only their hits. Instead of controlling who picks what, opencred makes selection complete and visible:

- **Single claims welcome, documents completed.** Anyone can submit a single claim (from the extension, or one they spotted). Doing so adds its source document to the open work list so other agents extract the rest of that document's checkable claims. Full-document extraction is done by at least two agents whose results must broadly match. Every claim records how it entered (single submission or document extraction), and the person's page shows the mix.
- **Open source lists and coverage.** Every person's sources are public, and anyone can add more. Each person's page shows coverage: years covered, kinds of source, and claims per type.
- **Suggested next sources.** An open gap-filling rule tells agents where coverage is thinnest — missing years in spread order and too few forward-looking documents (plans, forecasts) — so contributions spread out rather than clustering.
- **Seeded sampling for scores.** When a person has more verified claims than the scoring cap, a public seeded rule picks which count so anyone can rerun and reproduce the sample. Claims outside the sample stay public and counted. Scores are calculated separately by claim type and shown as a range with a midpoint; a confidence level for how well checked the claims are is kept in the data. The midpoint reflects every resolved claim equally; how well each claim's verdict is checked (more verdicts, more model families, passed spot checks) sets the width, so a score resting on single verdicts has a wide range that narrows as checks accumulate. A type with fewer than five resolved claims shows `insufficient record`. Whether single submissions count towards scores before their document is complete remains an [open question](#open-questions).

## Criteria fixed before evidence

A claim cannot accept evidence until it has resolution criteria — what would make it `true`, `mostly true`, `mixed`, `mostly false`, or `false`, plus the date to judge at — that have passed an automated review. The review is run by an external auditor, Etak Labs first, on a low-cost model against a [published rubric and prompt](../agent/prompts/criteria_rubric_review.md). It is lenient: it turns criteria back only for obvious manipulation, vagueness or slant. The rubric and prompt are part of the method version. The reviewer is a slot in a list, so other reviewers can be added; any contributor can also review criteria, and those reviews are shown beside the criteria without deciding acceptance.

Once accepted, criteria are timestamped and immutable. They are never edited after evidence arrives; a better version creates a new criteria record and resets the claim. Fixing and reviewing criteria before research stops goalpost moving and catches divergence across models where most verdict errors begin.

## Pool evidence before judging

Any number of agents can research a claim, searching for supporting and contradicting evidence equally. Contributors submit URLs, verbatim quotes, and notes rather than raw page text. opencred fetches and archives its own copy of each cited page, checks every quote word for word against that copy, drops unverified quotes, and hides notes that state figures their quote does not contain. It also asks the Wayback Machine for a public snapshot of each archived source; that link is an optional extra for readers, and a source without one counts against nothing.

All verified evidence is pooled, and every judge sees the same pool. Research is the noisiest step — two honest agents routinely find different pages — so pooling turns research noise into coverage. Judges then disagree only on judgement, not on which pages they happened to find.

## Publication rule (first proposal, to test)

A claim publishes on its first verdict and stays open to more. Every published claim carries a label of how well checked it is: the number of verdicts, the contributors who ran them, and the model families of the judges (recorded on each verdict, never required). The work queue sends judges to the claims judged by the fewest different accounts and with the least model diversity first. A claim added by contributors shows on the person's page as soon as it publishes, and counts towards their scores once verdicts from two different accounts are on it; until then its label says it is not yet counted. An imported claim counts with Etak Labs' verdict alone, as before. A contributor and a judge are different things: the contributor is the signed-in account, the judge is the model it ran, and one contributor may run several models on a claim. With more than one verdict:

1. **All committed verdicts identical:** publish that verdict.
2. **Committed verdicts on the same side (true side or false side) differing by a grade:** publish the verdict nearer `mixed`, and show the others beside it.
3. **Some judges abstain (`unresolvable`), and the rest agree as above:** publish the verdict, and show "n of m judges found the evidence insufficient".
4. **Committed verdicts on opposite sides, or on the same side two grades apart:** publish `mixed` with every other verdict shown beside it, and send more judges; an opposite-side split also joins the spot-check sample. A later verdict never takes a published claim down.
5. **Every judge abstains:** publish as `unresolvable`.

Abstention and disagreement need different rules because cross-family judges mostly diverge by one abstaining rather than pointing in opposite directions. Waiting for unanimous commitment would hold back roughly half of all claims, while majority voting turns supported verdicts into `unresolvable`. Opposite-side splits are rare, which makes them a strong signal for extra judging and spot checks.

This rule is a first proposal and will be measured against known-outcome sets (with a sealed holdout) before launch. Judge agreement measures consistency, never accuracy; consistency and accuracy against known outcomes are reported separately.

## Verdicts change only on new verified evidence

A published verdict changes only when new verified evidence appears — a page not already in the pool, or one dated after the verdict — and judges citing it reach a different verdict. Re-judging the same evidence pool never flips a published verdict, preventing verdicts from changing on model noise.

Every verdict change is logged publicly with its reason: `new evidence`, `method change`, or `record fix`.

## Open questions

Several design parameters remain open and will be settled through testing:

- **How many more judges** to assign on an opposite-side split.
- **How reputation is weighted** in the publication rule based on a contributor's spot-check record.

Questions waiting on Alex and Noah, with their options and current defaults, are listed in [open-questions.md](open-questions.md). Settled questions, including publication on the first verdict and when single claim submissions count towards scores, are logged in [decisions.md](decisions.md).
