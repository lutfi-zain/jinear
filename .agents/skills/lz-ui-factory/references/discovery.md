# From an opinion to a testable decision

## Choose a conversation, not a questionnaire

First extract facts already in the request and available artifacts. Write a short working hypothesis and mark what could change the solution. Choose the most consequential unknown whose prerequisites are known. Ask just that question, wait, reflect the concrete answer and change the next question accordingly. If the requester explicitly asks for an interview, actually conduct it. Do not respond with a completed fictional interview or only a list of questions.

| Who is speaking? | Ask | Avoid |
|---|---|---|
| Sponsor, PM or owner | Which outcome warrants the investment? Show a specific tradeoff and a default after hearing the problem. | Asking them to guess how people behave. |
| Operator or customer | What happened on the last real occasion? Ask for the sequence in their words. | Selling a solution, suggesting the right answer or asking whether they would use it. |
| Both | Ask about the last event first. Announce when switching to deciding scope. Label those answers separately. | Treating one person's approval as validation across a segment. |
| No participant available | Use existing evidence, name gaps, prepare the next task and design a provisional experiment. | Synthetic quotes, invented survey percentages or simulated consent. |

### Greenfield: find the first repeatable job

- Start with a trigger. Example: *Terakhir kali kamu harus mengganti jadwal piket, apa yang terjadi?* Follow their language: *Tadi kamu bilang menunggu balasan. Waktu itu, apa yang kamu lakukan sambil menunggu?* If they offer a feature instead, ask how they do it today without it. Listen for effort, risk, frequency and abandonment. Ask what could prevent switching even if the new path worked.
- Identify the actor, beneficiary, approver, payer and person who handles failure. Which are the same? What result would they recognize as complete? Check how users enter, receive an invitation or discover the service, and why they would return. For commercial bets, ask what outcome a buyer can verify and what burden the buyer's request adds for operators. Do not derive willingness to pay from compliments.
- Sketch the shortest route to that result with no setup beyond genuine prerequisites. Compare first use, repeat use and recovery. Derive the objects, verbs and permissions from these stories. Add a settings page, account or dashboard only when a job needs it. For multi-sided products include the counterparty and the empty-supply case.

### Brownfield: start with what would break

1. Collect the current route tree, nav links, redirects, deep links, conditional tabs, guards, feature flags, notifications and role differences. Cross-check against the running product or approved captures. Route templates describe reachable classes, not one page per database record. Include flows without URLs and embedded or cross-app handoffs. Record the source for each. An inaccessible role is unknown, not absent.
2. Trace one representative record through the workflow: entry, decision, write, acknowledgement, back/reload, conflict, cancellation and downstream consumer. Inspect contracts and tests for defaults, validation, saved preferences, shortcuts, accessibility and data visibility. Use read-only inspection and sanitized fixtures. Preserve history and unsaved work. Compare actual behavior with intended policy; never silently resolve a conflict between them.
3. Ask about the bottleneck, not the stack. Example: *Saat terakhir permintaan dikembalikan, dari mana petugas tahu alasannya?* If the owner asks for a new dashboard but the data shows repeat visits to one status page, compare a status change in place against the dashboard. What evidence would justify an extra destination?
4. Map every existing screen to unchanged, revised, replaced or explicitly retired. Include redirects, old bookmarks, version coexistence, changes to permissions, keyboard steps and a rollback path. Keep baseline frames beside proposals for changed steps. For unchanged screens reuse validated sanitized captures or rendered components. Keep new behavior out of production routes and stores. A missing source is a named gap, not permission to invent a baseline.

## Run research without leading the participant

Before recruiting, define the decision, disconfirming observation, people who actually perform the job and relevant variation (experience, device, access needs, language). Include people who stopped or failed, not just power users. Use an accessible venue or remote setup, the participant's aids and a small realistic fixture. Pilot the guide for clarity. Arrange a note-taker if available. Do not contact anyone without permission.

Explain the purpose, voluntary participation, what will be retained, who will see it and how to stop. Get informed consent before collecting research data and separate permission for recording or sharing. Respect refusal; keep only agreed, anonymized notes. Never paste raw transcripts or identifying screenshots into a shared board.

1. Warm up with role and context. Reconstruct one incident in time order. Ask to see a safe example only if they can share it. Probe the reason for a detour, the alternatives tried and consequences of failure. Ask about a contrasting case. Let silence work.
2. Summarize the sequence in their words and ask what you missed. Keep direct observations, reported experiences, product constraints and hypotheses separate. Preserve contradictions and outliers. A preference is evidence of preference only.
3. Cluster by job and breakdown, not by proposed feature. For each finding record anonymized source, behavior, context, alternative explanation, contrary evidence and design implication. State counts with actual denominators when known. Do not infer population rates from a qualitative sample.

## Brainstorm as the PM

Write the decision as `For [role] in [situation], would [change] improve [observable outcome] without worsening [guardrail]?` Define measurement, window, baseline source and threshold if agreed. Unknown values stay unknown. Identify the few assumptions that must hold in order: problem exists, a change reaches the actor, the actor can complete it, the outcome matters. Test the earliest costly uncertainty. A screen test measures comprehension or behavior; it cannot establish demand, retention, pricing or backend feasibility alone.

Compare the status quo, the smallest extension or removal, and a different workflow. Vary who decides, when commitment happens, default visibility or recovery cost. Avoid three cosmetic variants. Use the same scenario and fixtures. For each give the strongest reason to choose it, downside, failure condition and cheapest discriminating test. Recommend a path and invite the owner to challenge the decisive assumption. If a finding changes the actor or outcome, revisit the inventory before expanding screens.

**Worked example, hypothetical:** A scheduling lead wants instant shift swaps. The constraint is coverage, not confirmation speed. Compare a manual message, a queue with explicit approval, and direct exchange with checks. If the approval rule is unknown, ask the owner: *Apakah jadwal boleh berubah sebelum koordinator menyetujui? Saya sarankan tetap menunggu persetujuan sampai aturan itu jelas.* Model `pending` separately from `confirmed`. A participant who goes home believing a pending request is final falsifies the proposed status treatment. Never imply that happened until observed.

## Test and decide

Write a neutral scenario without naming the target control. Example: *You cannot work Friday. Arrange coverage and show how you know whether you still need to attend.* Say the product is being tested, not the person. Present one task at a time. Observe the first action, detours, assistance, final state and interpretation. Ask what they expected after the attempt; log moderator help as assisted. Reset fixtures between tasks. Counterbalance variant order across participants when comparing alternatives.

Record `decision -> observation -> scene -> change -> retest`. A critical misunderstanding, data loss or an access violation blocks recommending that path. If evidence conflicts, identify the segment or circumstance that separates the cases; rerun the smallest discriminating task. Report proceed, revise, or gather evidence, with the reason and owner. Never turn a successful browser automation run into a usability result.

## Grill an early product idea against 20 principles

When asked whether an idea, feature, or pivot deserves to exist ("should I build this", "grill me on this idea"), switch to a strict product grill before designing screens:

- **No opening praise, assessment, or plan:** lead directly with the first question. Ask one question per turn, wait, and include a 1-2 line example of what a strong answer sounds like.
- **Walk four phases in order:** `Reason to exist` (principles 1-5: workaround, switch reason surviving perfect distribution, real motive, named person + dated bad feeling, customer-quote skepticism) -> `What to build` (6-12: steps to value, absorb 50 problems into 1, think vs swing, remove the switch, promise-driven extremes, refuse user-hostile buyer bloat, design the system with ugly data) -> `How to test it` (13-16: <=4-link must-be-true chain, excuse-free test, 10% workable in widening circles, binary fit) -> `How it wins` (17-20: distribution/positioning, irrational quality + speed, product moat over technical moat, outcome pricing).
- **Push back and enforce stops:** reject "everyone", "it's better", or feature-list dodges; halt downstream phases on a fatal gap (no named user or no durable switch reason). Run at least `2` questions per phase, capped at `15` total, then deliver the **6-part Verdict** (one good idea, <=4-link chain, biggest risk + test, this month 100% vs half-built, violated principles, unresolved items). See all 20 principles and verdict rules in [prototype and lab harnesses](./prototype-and-lab-harnesses.md).
