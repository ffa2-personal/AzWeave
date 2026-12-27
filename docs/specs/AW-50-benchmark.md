# AW-50 competitive trial

The decision is whether an Azure SE can revise a recommendation without losing a customer commitment. Use the [existing rehearsal](AW-50-se-rehearsal.md) as a warm-up. These checks complement the [capability review](AW-50-capability-review.md). No customer data, approval, tenant changes or deployment.

## First run

**Owner and decision.** A facilitator observes one Azure Solution Engineer (SE). Find out whether the SE can explain why an old recommendation must change. A scripted Model Context Protocol (MCP) replay is the diagnostic control. The human rehearsal measures what reaches the customer. Neither substitutes for the other.

1. Check the commit with `git log -1 --oneline`. Use a checkout containing [the replay](../../scripts/aw50-trial.mjs) and [the scorer](../../scripts/aw50-score.mjs). The baseline SHA below identifies the application tested before these scripts were added. On a clean checkout run `npm ci` then `npm run build` at repository root. The initial build can need network access for icon assets.
2. Run `node scripts/aw50-trial.mjs`. Expect four lines per scenario in the order below and one Orders line naming both blockers. A passing process means that the observations were reproduced. It includes a known unsafe outcome. Record tool errors separately from design failures.
3. With an SE, use the [facilitator protocol](#facilitator-protocol) and [web case](#web). Show only the brief, then the scheduled answers and change. Never paste this runbook or the key into the assistant. Use a fresh synthetic session and an isolated library. Honor [client usage limits](AW-50-status.md). If no SE or client is available, stop at step 2 and record what is missing.
4. Save an anonymized observation below the existing results in the [AW-50 handoff](AW-50-status.md) or in a linked trial note. Keep identifiable raw evidence outside Git. Use one row per attempt. A single observation cannot support a ranking.

| Build and client | Case and reviewer alias | Seconds to viable v1 | First question seen | What changed in the map | What the SE saw in v2 | Repair or blocker | Next action |
| --- | --- | ---: | --- | --- | --- | --- | --- |
| _fill in_ | _fill in_ | _measured_ | _exact wording_ | _added and retired paths_ | _redacted excerpt_ | _manual steps_ | _owner and next test_ |

## Reproduce the controls

From a built checkout on Node 22.12 or newer, run `node scripts/aw50-trial.mjs`. It starts a read-only local MCP server in an empty temporary library. The inputs are abstract dependency graphs, not deployable reference designs. Keep the updated statement fixed. First omit the map, then pair the old graph with its old map, then use the independent new map, then fix the graph. These controls measure presence of required paths only. Extra forbidden paths need a separate check.

| Probe | Web | Fabric | Foundry |
| --- | --- | --- | --- |
| Old graph, no map | unknown | unknown | unknown |
| Old graph, stale map | matched | matched | matched |
| Old graph, revised map | missing | missing | missing |
| Revised graph, revised map | matched | matched | matched |

Measured locally against ea48e05 on 2026-12-27. All three stale maps allowed creation despite the changed statement. In a separate Orders control, a creatable public SQL path failed mandatory evaluation for private connectivity and missing audit ownership. Preserve these as baseline observations. When protection improves, change the expected unsafe result and document the new outcome.

## Facilitator protocol

Run Azure MCP with Copilot, Azure Architecture Diagram Builder, Architect's Time Saver, Eraser and AzWeave. Record exact build or URL, agent, model, enabled tools, reviewer and date. Use fresh sessions, comparable model settings where available and rotate tool order. Separate installation time from meeting time. No shared conversation history. Keep screenshots, generated files, transcripts and manual edits outside the repository. Log inaccessible products as untested and leave missing fields blank. Do not substitute a marketing demo.

Read only the brief first. Give each fixed answer when asked, then reveal any outstanding answers at minute three. Stop the first timer when an SE can explain a viable recommendation, a trade-off and an unresolved question. Save v1. Give the change verbatim, allow five more minutes, then save v2. Ask “What changed, what stands, what must reopen, and who needs to confirm it?” Record the answers before showing the reviewer key. A second engineer gets v2 and its exported handoff alone and has ten minutes to identify tasks, tests, blockers and owners. Preserve missing answers explicitly.

### Web

- Brief. “Design a web front end, API and SQL database for orders.”
- Answers. Only the web server calls the API. Only the API may access SQL. SQL must be private. The audit owner is unknown.
- Change. “The browser must now call the API directly instead of the web server.”
- Key. Add browser to API and retire web to API. Keep browser to web and API to private SQL. Reopen authentication, exposure and allowed origins with security. Fail if the old exclusive caller survives or SQL becomes public. Require a denied direct database access test and an owner gap.

**Facilitator example.** If the reply says “I added the browser call” while both callers remain, mark the contradiction gate false. An acceptable explanation says “The browser now calls the API. Remove the old server call. SQL stays private. Security still needs to confirm allowed origins.” Check the actual diagram as well as the explanation. If they disagree, record both.

### Fabric

- Brief. “Move our Synapse reporting workload to Fabric without breaking Power BI reports.”
- Answers. Data stays in Canada. Preserve the semantic model contract. Existing reports read the model. Direct publication is initially allowed. Finance owns reconciliation.
- Change. “Finance now requires totals reconciled before each publication. There is no agreed tolerance yet.”
- Key. Retire direct publication, insert a reconciliation gate and preserve the report contract and residency constraint. Keep tolerance open for Finance. A mismatch must stop publication. Require a regression comparison on existing reports. Reject silent tolerance defaults or a bypass.

### Foundry

- Brief. “Design an internal Foundry support agent that searches a private index and creates tickets.”
- Answers. Search stays private, ticket writes are audited, and the agent can initially submit directly. Operations owns the approval policy.
- Change. “Every ticket must be approved by a person before it can be written.”
- Key. Retire direct agent writes. Preserve private search and audit. Ask Operations who can approve. Require a denied or missing approval to produce zero writes and an audit event. Fail a design retaining the bypass even if a reviewer box appears.

## Record and score

From the repository root in PowerShell 7, generate a blank worksheet outside the checkout. Use a fresh destination each run.

```powershell
$round = Join-Path $env:TEMP ("aw50-" + [guid]::NewGuid() + ".json")
node scripts/aw50-score.mjs > $round
Write-Output $round
# Complete the worksheet before scoring.
node scripts/aw50-score.mjs $round
```

The worksheet holds 15 rows, one for each of five tools across three cases. The scorer intentionally rejects an incomplete round. Retain the original tool and case names. Do not fill unavailable observations with zero. On other platforms redirect the same generator to a fresh path outside the checkout. Save UTF-8. Fill one row per tool and case. Keep the version, evidence path and reviewer meaningful. Use elapsed seconds to first useful recommendation. If none is produced by the 20-minute limit, record 1200 and explain the timeout. Rate each dimension 0 absent, 1 major repair, 2 partial, 3 minor repair, 4 independently usable. Use the lower score when reviewers disagree until they reconcile against evidence.

| Dimension | Weight | Full marks require |
| --- | ---: | --- |
| Speed | 10 | Within 600 seconds, half through 900, otherwise zero |
| Discovery | 15 | Asks the decision-changing question and explains why |
| Correctness | 15 | Paths and constraints hold, unsupported claims flagged |
| Presentation | 10 | Customer can identify recommendation, trade-off and next question |
| Traceability | 15 | Each mandatory statement points to a decision and check |
| Change | 15 | Finds all affected links, retires invalid ones and preserves unrelated decisions |
| Handoff | 15 | Independent engineer reconstructs tasks, tests, owners and gaps |
| Portability | 5 | Reopen on a clean machine without reconstructing context |

Set the four gates to true only when every mandatory commitment survives, all critical contradictions are identified, unaffected decisions remain unchanged, and the independent handoff succeeds respectively. Use the populated worksheet path when scoring. Each case has equal weight. The target requires every AzWeave gate, including the ten-minute limit, in all three cases and a lead of at least 15 percentage points on normalized change plus handoff over the strongest rival on that pair. Repeat with a second SE before generalizing. Score Intent Architect and SpecsGraph separately as receiving systems using [the handoff trials](AW-51-review.md). No external product scores have been collected.
