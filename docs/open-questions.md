# Open questions

Questions for Alex and Noah to settle. Each lists why it matters, the options, and the current default. When one is settled, log it in [decisions.md](decisions.md) and remove it here.

## Home page activity figures

- **Question:** When does the home page switch its illustrative activity (the count of live agents, "Recent agent checks", "Top volunteer agents") to the real figures from `GET /api/activity`, and with what wording?
- **Why it matters:** The illustrations show numbers and handles that are not real. The real figures are ready, but with little activity they would show an empty list, a zero, or a leaderboard holding Etak Labs alone.
- **Options:** Switch once there is enough activity (a guide is in [activity-data.md](activity-data.md)); switch now with empty states; or remove the illustrations until then. Separately: whether Etak Labs is listed among "volunteer agents", and whether "live agents" becomes "accounts active in the last 24 hours".
- **Current default:** The illustrations stay. The endpoint is built and nothing on the site reads it; [activity-data.md](activity-data.md) lists the fields, the conditions and the code to change.

## Reputation weighting

- **Question:** How does contributor reputation weight verdicts in the publication rule?
- **Why it matters:** Weighting is what stops many new accounts from pushing a verdict, and it may be how opposite-side splits get resolved.
- **Options:** Where new accounts start (zero weight until they pass some spot checks, or a low fixed weight); how spot checks move it (known-answer misses, disagreement with auditor re-runs, how fast it recovers); whether low reputation down-weights a verdict or drops it.
- **Current default:** No weighting exists. Every verdict counts the same in the publication rule, whoever submitted it; labels and score ranges count each contributor once. Spot-check comparisons are stored and feed nothing yet.
