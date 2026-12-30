# AW-55 One answer settles what it covers

**Priority** To be confirmed · **Size** M · **Depends on** AW-53, AW-54. **Status** Approved by the owner on 29 December 2026 and built. [Live rerun](AW-53-live-runs.md#second-round-after-aw-55) done: 23 of 23 answers applied, 1 question closed too early, and the customer list shrank in 4 of 5 runs

[Roadmap](../ROADMAP.md) · [Delivery status and shared rules](README.md)

## Why

A customer rarely answers one question at a time. "Back within an hour, lose at most five minutes" covers downtime, data loss and part of the backup discussion. AzWeave records it against one question and keeps asking the rest.

In five [live runs](AW-53-live-runs.md#questions-and-findings-between-the-two-meetings), open items grew from 123 to 146 between two meetings. Four questions were answered, and no answer closed more than one.

| Cause | Today |
| --- | --- |
| One record, one rule | A decision clears only findings with the same single `rule` |
| Goals do not settle their own question | With both recovery goals stated, Review still asks what loss is tolerable, and adds checks for each data store |
| Homework reads as a customer question | "Which service protects this database, and how often are restores tested?" is listed for the customer |
| Findings repeat per component | The same backup question appears once per store |
| Recorded questions are never grouped | 63 of the 111 open customer entries were questions recorded by the assistants, up to 18 in one design |

**Product test.** The architect sees what a customer's answer decides, what it leaves open and what to ask next.

## The split

**The assistant judges. AzWeave checks and records.**

| The assistant, through MCP | AzWeave |
| --- | --- |
| Reads the answer and matches it to every open item it covers | Gives a short list of open items, each with a stable reference |
| Says which are fully answered, partly answered or contradicted | Refuses unknown references, closed items and declared contradictions |
| Groups recorded questions that ask for the same decision | Groups findings by topic, the same way in MCP and Studio |
| Chooses the next question for this customer | Offers a default when the assistant has nothing better |
| Shows the SE what would close, and waits | Saves the answer and everything it settles in one step, and reports what is left |

No model runs in AzWeave.

## Approaches

| Approach | Trade-off |
| --- | --- |
| **1. The assistant matches, one save applies it (chosen)** | Handles any wording or language. Relies on the assistant, so the SE confirms and the server checks. |
| 2. Fixed rules map each kind of answer to findings | Same result every time. Covers goals only and cannot read a recorded question. Used here for stated goals. |
| 3. The assistant writes one answered question per finding | Works today. Leaves many copies of one answer in the design, and the live runs show that assistants do not do it. |

## Design

### What the SE sees

```text
The customer said: "Back within an hour, lose at most five minutes."

Settles
- How long can ordering be down? One hour.
- How much data can be lost? Five minutes.
Partly answers
- Do we need a second region? Likely, but nobody agreed to the cost.
For us to design, not to ask
- How the database and files meet it.

Since the last meeting: 2 closed, 1 changed, 6 still open, 0 new.
Ask next: Who may start the switch to the standby?
Save this?
```

### Slice A: a shorter, honest list

1. **Topics.** Each rule belongs to one topic: recovery, availability, load, data location, exposure, access, messages, operations, ownership, cost, AI safety or drawing. Review returns one entry per topic, with the affected components inside it.
2. **Customer or team.** A customer question asks for a need, a limit, an owner or an approval. How the design meets it is team work. `backup-target`, `rpo-redundancy`, `availability-redundancy`, `residency-unplaced` and `observability` move to the team. The `restore` question drops "When was a restore last tested?"
3. **Goals settle their question.** Both recovery goals settle the customer part of `restore`. An availability goal settles the target question. Throughput with latency settles `capacity`. The team part stays open.
4. **What to ask first.** Questions recorded from the customer come before general checks. The assistant may choose a better one from the list. `endReplyWith` stays as the default, because [earlier sessions](AW-50-se-rehearsal.md#second-client-codex) skipped the question without it.
5. **Counts a customer can follow.** "6 questions for the customer, 4 topics for us", not "35 more open items".

Review on the squad's five final designs would show 80 customer entries, not 111, and 21 team topics in place of the rest. That is a calculation from a draft of the topic table. The larger reduction has to come from the assistant grouping recorded questions.

### Slice B: one answer, one save

1. **References.** Every open item has a reference: `question:budget`, or a rule with its target, such as `least-privilege@db`.
2. **One optional argument.** `record_decision` and `record_question` accept `settles`, a list of references. In one save the server:
   - writes the decision, or the answer,
   - marks each listed question answered, with the answer and a link to the decision,
   - adds an answered question for each review finding it covers, linked to the decision.
3. **The result** has `closed`, `stillOpen` and the default next question.
4. **What is refused.** An unknown or already closed reference, and declared values that contradict each other: change the design instead. A proposed decision closes nothing.
5. **Partly answered.** The question stays open with a narrower text. The old wording stays in the save log's summary by ID.
6. **No language change.** The first draft of this spec listed several rules on one decision in language 0.8. The hosted Studio refuses a version it does not know, so a new design could not have opened there until it was redeployed. Each covered finding gets an answered question instead, with its `rule` and a link to the decision. Every version since 0.2 holds that.
7. **Agreement.** An answer settles what the customer said. It never turns the assistant's own proposal into an agreement.

The assistant can still send one `update_diagram` with everything. It then writes the same links itself, and the result reports `closed` and `stillOpen` too.

### Slice C: progress between meetings

`update_diagram`, `record_decision`, `record_question` and `compare_designs` return `progress`: closed, changed, still open and new. The meeting guide puts it at the top of an update.

### Guide

Add to [From a meeting to a design](../AGENT_GUIDE.md#from-a-meeting-to-a-design):

- Before recording a question, look for an open one that needs the same decision and extend it. Keep about seven customer questions open, and tell the SE when there are more.
- For each answer, go through the whole open list, not only the question that was asked.
- One save for everything is fine. Show the picture before asking for approval.

## Files

[priorities.mjs](../../src/intelligence/priorities.mjs), [guidance.mjs](../../src/intelligence/guidance.mjs), [records.mjs](../../src/core/records.mjs), [azweave.mjs](../../src/core/azweave.mjs), [azweave-records.mjs](../../src/core/azweave-records.mjs), [draft-check.mjs](../../src/core/draft-check.mjs), [mcp.mjs](../../mcp.mjs), the model schema, Studio's `preview-review.js`, the agent guide, [MCP.md](../MCP.md), [AZWEAVE.md](../AZWEAVE.md) and their tests.

## Interface and handoff

- **Task and decision.** After a meeting, the SE's assistant applies the answers through MCP. Studio's Review shows the same topics and split, because both read the shared core. An SE without an assistant closes items one at a time, as today.
- **State and safety.** Only confirmed links are saved. Read-only sessions return the proposal. No tool is added, so the core stays at 25.
- **Proof.** One answer closes every item it covers, and nothing else. The failure to catch is a question closed that the customer did not answer.

## Acceptance

1. With both recovery goals stated, Review asks the customer nothing about tolerable loss, and lists the design work once for all stores.
2. No customer entry asks how a restore is tested or which service makes backups.
3. A question recorded from the customer is offered before a general check.
4. One `record_decision` call with four references closes exactly those four. Everything else is byte for byte the same.
5. An unknown reference, a closed one, a contradiction and a proposed decision close nothing, and the error says why.
6. The language version of the file does not change.
7. MCP and Studio return the same topics, order and counts for the same file.
8. **Live rerun.** The customer personas see only the saved questions and answer in their own words: some answers cover several questions, some only part, one contradicts an earlier answer. Pass when:
   - at least 90% of the items the persona meant to answer are closed,
   - no item is closed that the persona did not answer,
   - open customer entries go down between the meetings in every run.

## Out of scope

Closing anything without the SE's confirmation, merging existing records automatically, and a multi-select control in Studio.
