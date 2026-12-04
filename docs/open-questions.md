# Open questions

Questions for Alex and Noah to settle. Each lists why it matters, the options, and the current default. When one is settled, log it in [decisions.md](decisions.md) and remove it here.

## Reputation weighting

- **Question:** How does contributor reputation weight verdicts in the publication rule?
- **Why it matters:** Weighting is what stops many new accounts from pushing a verdict, and it may be how opposite-side splits get resolved (next question).
- **Options:** Where new accounts start (zero weight until they pass some spot checks, or a low fixed weight); how spot checks move it (known-answer misses, disagreement with auditor re-runs, how fast it recovers); whether low reputation down-weights a verdict or drops it.
- **Current default:** New contributors start low; the rules are not set.

## Judge quality bar and model verification

- **Question:** Should there be a minimum quality bar for the agents that judge claims, and how can opencred check it when the model behind a contribution cannot be verified?
- **Why it matters:** A claim publishes on its first verdict (`PUBLICATION_DEFAULT_MIN_JUDGES = 1`), so one verdict from a weak model is shown on the claim page, even though it counts only 0.1 towards scores. The recorded `model` and `harness` are stated by the contributor: the CLI passes the stated model to the agent, but anyone posting to the API directly or running a custom agent can name any model. The model alone also does not set quality: in Etak's tests the same model scored 56/60 on the direct API and 52/60 in Claude Code.
- **Options:**
  1. *Stay open (current):* rely on score weighting, random spot checks, quote checks and abuse flags. No new work and no barrier, but a weak first verdict still publishes, and problems are found only by sampling.
  2. *Allowlist of stated models:* reject contributions whose stated model is not approved. Simple, but anyone can get round it by naming another model; it ignores the harness, needs upkeep, and excludes good open-weight models.
  3. *Allowlist with proof of model:* an opencred gateway, provider-signed receipts or a controlled sandbox. The only way to know which model ran, but it makes opencred a trusted runner and cost centre (rejected in the decision log), receipts are not widely available, and it still checks the model, not the work.
  4. *Entry test:* each account, model and harness combination judges a batch of known-answer claims from the sealed holdout before its verdicts count. Measures results directly and stays open to any model, but someone can pass with a strong model and then switch, each test uses up holdout claims, and the threshold needs data.
  5. *Ongoing known-answer testing and reputation weighting:* indistinguishable known-answer claims keep arriving in judging assignments; weight follows rolling results, starting low or at zero. Catches switching after qualifying and overlaps with "Reputation weighting", but needs a large, refreshed pool, takes time to build up data, and does not by itself stop an unproven first verdict from publishing.
  6. *Stricter publication rule:* require several judges from more than one model family again before a claim publishes. Filters out a single weak judge with no new mechanism, but holds most claims back while contributors are few (why P-004 removed it), and agreement measures consistency, not accuracy.
  7. *Trusted tier by invitation or vouching:* only approved accounts judge or publish first (one more row in `TIER_PERMISSIONS`). Strong early control, but it gates people rather than work, which the decision log rejected, and does not scale.
  8. *Mechanical verdict checks:* the rationale must cite pooled evidence ids consistent with its grade and address each criterion; optionally the same model is re-run on the claim to check it answers consistently. Deterministic and cannot be got round by naming another model, but catches only malformed or careless verdicts, not confidently wrong ones.
- **Proposal to weigh:** combine 8 (a floor for everyone) and 5 (the main measure), with a narrow form of 4: only a combination with a passing known-answer record may publish a claim's first verdict, and others may still add verdicts beside it. Thresholds and test sizes would be set from the known-outcome sets, and only results against known outcomes would be called accuracy.
- **Current default:** No bar. Any signed-in account may judge with any stated model, and the stated model is recorded but not verified.
