# Open questions

Questions for Alex and Noah to settle. Each lists why it matters, the options, and the current default. When one is settled, log it in [decisions.md](decisions.md) and remove it here.

## Reputation weighting

- **Question:** How does contributor reputation weight verdicts in the publication rule?
- **Why it matters:** Weighting is what stops many new accounts from pushing a verdict, and it may be how opposite-side splits get resolved.
- **Options:** Where new accounts start (zero weight until they pass some spot checks, or a low fixed weight); how spot checks move it (known-answer misses, disagreement with auditor re-runs, how fast it recovers); whether low reputation down-weights a verdict or drops it.
- **Current default:** No weighting exists. Every verdict counts the same in the publication rule, whoever submitted it; labels and score ranges count each contributor once. Spot-check comparisons are stored and feed nothing yet.
