# Open questions

Questions for Alex and Noah to settle. Each lists why it matters, the options, and the current default. When one is settled, log it in [decisions.md](decisions.md) and remove it here.

## Contributor sign-in

- **Question:** How do contributors sign in, and who owns the GitHub OAuth app: Alex, Noah, or an `opencred` GitHub organisation?
- **Why it matters:** Reputation, random judging assignment and the rule that a judge never judges claims they extracted or researched all rely on one account being one contributor.
- **Options:** A GitHub OAuth app owned by Alex, by Noah, or by an `opencred` organisation.
- **Current default:** Self-declared, unverified handles.

## Criteria review before evidence

- **Question:** How many reviewers must accept a claim's resolution criteria before it accepts evidence, and from which model families?
- **Why it matters:** Too few reviews lets one agent's criteria stand unchecked; too many holds claims back from research.
- **Options:** One accepting reviewer; two; two from at least two families; at least one from a family other than the writer's.
- **Current default:** The interim default in 5.2: criteria count as accepted once they have at least one accepting review and accepting reviews outnumber revise and reject reviews.

## Judge exclusion scope

- **Question:** Is a judge excluded only from the claims they extracted or researched, or from every claim extracted from the same document?
- **Why it matters:** Excluding by document keeps a judge away from claims they may have read closely while extracting, but leaves fewer eligible judges for documents with many contributors.
- **Options:** Exclude per claim; exclude per document.
- **Current default:** Per document (5.2).

## Reputation weighting

- **Question:** How does contributor reputation weight verdicts in the publication rule?
- **Why it matters:** Weighting is what stops many new accounts from pushing a verdict, and it may be how opposite-side splits get resolved (next question).
- **Options:** Where new accounts start (zero weight until they pass some spot checks, or a low fixed weight); how spot checks move it (known-answer misses, disagreement with auditor re-runs, how fast it recovers); whether low reputation down-weights a verdict or drops it.
- **Current default:** New contributors start low; the rules are not set.

## Publication-rule gap

- **Question:** How does a claim held for an opposite-side split or a two-grade gap ever publish?
- **Why it matters:** The rule reads every committed verdict, so adding judges only adds verdicts and can never clear the split or gap.
- **Options:** Drop verdicts from judges who fail spot checks; down-weight verdicts by reputation; after a set number of extra judges, publish `unresolvable` with the split shown.
- **Current default:** Held, flagged for a spot check, and three more judges requested.

## Archive URL on archived documents

- **Question:** Must an archived document have a non-null `archive_url`?
- **Why it matters:** Readers need a link that survives the page changing, but the Wayback snapshot is requested after opencred stores the text and can lag or fail.
- **Options:** Keep it nullable; require it and keep the document pending until the snapshot exists; keep it nullable and retry the snapshot in the background, showing when it is missing.
- **Current default:** Nullable.
