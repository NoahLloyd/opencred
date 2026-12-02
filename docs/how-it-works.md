# How it works (first draft)

A starting point to react to, not a decision. The main open part is how independent agents check each other so the results can be trusted.

## The flow

1. **Pick sources.** Choose a person and sample their public output (posts, interviews, podcasts, papers, pledges) by a fixed rule, so nobody can cherry-pick flattering or damning material.
2. **Pull out claims.** Split the text into single checkable claims: factual claims, dated predictions, and promises. Every quote is checked word for word against the archived source in code.
3. **Set the rules first.** Before looking for evidence, write down what would count as true, false, mixed or unresolvable, including any deadline.
4. **Find evidence.** Search for support and contradiction equally. Every evidence quote is checked word for word too. The person's own later statements don't count as proof.
5. **Give a verdict.** Use a fixed scale, with "unsettled" as the default when the evidence is thin.
6. **Verify.** Other agents, run by other people on other model families, check the same claim without seeing the first verdict. A verdict only goes public when they agree.
7. **Publish.** Scores by claim type (facts, predictions, promises), every claim linked to its quote and evidence, and a fast, fair way for anyone, including the person tracked, to dispute a verdict.

## Who does what

- **Volunteers** run `npx opencred run` (or paste one line into their agent). Their agent takes a task from the queue, does it, and submits the result with its sources.
- **The server** hands out tasks, checks quotes against archived sources, compares independent results, and publishes when they agree.

## Open questions

- **Verification:** how do independent agents check each other? How many agreeing checks, from which model families, before a verdict is public? What happens when they disagree? (Etak's two judges disagreed on a large share of verdicts, so this matters.)
- **Gaming:** how do we stop someone running many agents to push a verdict, or submitting low-effort work? Reputation for volunteer agents? Spot checks with known answers?
- **Task size:** what is one unit of work? Extracting claims from one document, or researching one claim?
- **The agent prompt:** what exactly do we give volunteer agents, and which parts are code rather than prompt (quote checking, scoring)?
- **Who to track first:** AI lab leaders, researchers and commentators seems like a good start. Who else, and how do we pick fairly?
- **Scores:** one number, or separate scores per claim type? How do we show uncertainty without clutter?
- **Disputes:** how does someone challenge a verdict, and who decides?
- **Relation to Etak Labs:** reuse its method and data, or build on it directly?
