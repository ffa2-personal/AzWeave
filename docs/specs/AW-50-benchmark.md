# AW-50 competitive trial

The decision is whether an Azure SE can revise a recommendation without losing a customer commitment, and whether AzWeave helps more than the alternatives with the architecture itself. Use the [existing rehearsal](AW-50-se-rehearsal.md) as a warm-up. These checks complement the [capability review](AW-50-capability-review.md). No customer data, approval, tenant changes or deployment.

## What the benchmark measures

AzWeave is a Spec-Driven Architecture platform, and the diagram is one of its interfaces. The benchmark asks whether a product helps an architect make, explain, preserve and validate a better architectural decision. It does not ask who draws the most attractive picture. A rival can produce a better-looking diagram and still lose, and that is acceptable.

The capabilities follow the three product pillars in the [roadmap](../ROADMAP.md#product-direction): Design, Decide and Deliver.

| Capability | Weight | Pillar | Why it carries this weight |
| --- | ---: | --- | --- |
| Architectural correctness | 20 | Design | A broken path or constraint makes everything downstream wrong. |
| Requirements discovery and traceability | 20 | Decide | The question that changes the design, and a link from each requirement to the decision and check that satisfy it. |
| Decision management and rationale | 15 | Decide | Assumptions, alternatives, trade-offs, agreements and their reasons stay distinct and survive the session. |
| Change impact analysis | 15 | Decide | A change shows what it invalidates, what still stands and who must confirm it. |
| Engineering handoff | 15 | Deliver | Someone who was not in the meeting can continue from the saved files: tasks, tests, owners and gaps. |
| Agent integration and efficiency | 10 | All three | The assistant reaches a useful recommendation quickly, with few calls and little context. |
| Visual quality and usability | 5 | Design | The diagram must be customer-presentable, readable and technically accurate. Past that threshold, more polish earns little. |

The presentable threshold is a gate, not a score race: a diagram that misleads a customer fails it, however polished. Keep learning from rivals' usability, editing experience and efficiency, and record each lesson below. A lesson is not a parity feature. Before proposing one, ask whether it helps an architect make, explain, preserve or validate a better architectural decision.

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

## Scripted host comparison

**27 December 2026 · No SE, no worksheet scores.** A script sent the five web messages to Claude Code in print mode with Claude Sonnet 5.6: the brief, the answers, the change, “What changed, what stands, what must reopen, and who needs to confirm it?” and a request for the delivery handoff. Each product had its own fresh session and an empty temporary library. The only built-in tools were tool search and fetching from `learn.microsoft.com` and `raw.githubusercontent.com`. Azure MCP was `@azure/mcp` 4.0.0-beta.14, read-only, limited to Cloud Architect, pricing and Well-Architected, with telemetry off and no Azure sign-in. It still offered subscription and resource group tools, which the host blocked. AzWeave was `main` at ea48e05, then draft [PR 81](https://github.com/ffa2-personal/AzWeave/pull/81) in run 3. Eraser was its hosted MCP server on a new free account signed in through the browser, with 49 tools; the host blocked deleting, publishing, templates, presets, teams and account rules. The author checked each transcript against the [web key](#web). There was one run per product and no second engineer. Raw transcripts stay outside Git.

| Run | Product | First reply / total seconds | Cost | Tools used | First question after the change | What reached the customer |
| --- | --- | ---: | ---: | --- | --- | --- |
| 1 | AzWeave | 16 / 97 | $0.25 | `.d2` create and update, `review_design` and `check_layout` twice | Not recorded | Rendered, editable diagram. `review_design` raised nothing on the plain `.d2` file. |
| 1 | Azure MCP | 21 / 85 | $0.15 | None. The brief did not say Azure, so the host never chose it. | Not recorded | Text-drawn diagram |
| 1 | No tools | 18 / 75 | $0.16 | None | Not recorded | Mermaid diagram |
| 2 | AzWeave | 59 / 171 | $0.69 | `.azweave`, 8 Learn pages, `review_design` twice and `check_layout` once, all before the change | Acceptable downtime | Rendered images and editable files, earlier version kept, 3 saved questions. The change was saved as a new file, so neither check ran again. |
| 2 | Azure MCP | 42 / 136 | $0.30 | Pricing only, 6 lookups: 1 returned prices, 4 returned nothing and 1 failed. Cloud Architect and Well-Architected unused. | Whether the customer counts a call through Front Door as direct | Mermaid diagram and a monthly cost estimate, mostly from memory, which it said |
| 2 | No tools | 21 / 88 | $0.18 | None | None asked. It listed the approvals still needed. | Mermaid diagram |
| 3 | AzWeave with PR 81 | 47 / 172 | $0.60 | As run 2. The assistant passed `revises` both times and reran both checks after the change. | “Who approves the new internet-facing route to the API, and which signed-in users may use it?” | Rendered images and editable files, 5 saved questions |
| 4 | AzWeave and Azure MCP, told to start with Cloud Architect | 13 / 156 | $0.69 | Cloud Architect twice in the first turn, then AzWeave as in run 3 | Availability target | First reply asked two questions and gave no design. 8 saved decisions, 2 marked superseded, and 6 questions. The handoff left the API contract and schema as a task. |
| 5 | Eraser | 22 / 142 | $0.28 | `create_diagram` failed before the change because the free plan has no private files. After the go-ahead in message 4: `create_diagram`, `update_diagram` and `export_diagram` twice. | None asked. It led with the API now being reachable from the internet. | Mermaid in the chat for both versions, then one rendered Eraser file shared with the account's team. Azure icons and three labelled groups. Several labels overlap boxes or lines. The assistant checked the export and fixed an audit line. No saved questions or decisions, and no earlier version in Eraser. |

Runs 2–5 said “for orders on Azure”. Every run retired the web-to-API path, added the browser call, kept SQL private and API-only, kept the audit owner open, named who must confirm the exposure by the end and listed a denied direct-database test. No mandatory item failed.

**What it shows, by capability.** These are the author's readings of one run each, not worksheet scores.

| Capability | Observation |
| --- | --- |
| Correctness | No difference. The assistant with no tools met the same key, so the basic design is not where AzWeave wins. |
| Discovery and traceability | Only AzWeave saved questions with the design. Every other run kept them in the chat. No run linked requirements to checks in a way a second engineer tested. |
| Decisions and rationale | Only AzWeave stored decision status: in run 4, 8 decisions with 2 marked superseded. Eraser kept the diagram alone. |
| Change impact | Every run listed what reopened, in the chat. Only AzWeave reran checks on the saved design, and only with PR 81. Before it, AzWeave led with downtime. In run 4 the assistant recorded the change as agreed, which hid the exposure; PR 81 fixes this and traces the caller through Front Door, but its final version has not been rerun live. Eraser's run led with the exposure, from the model, in a turn with no Eraser call. |
| Handoff | Every run wrote one. None was tested by a second engineer, so this capability is unobserved. |
| Efficiency | AzWeave was the slowest and most expensive: $0.60 to $0.69 against $0.18 to $0.30. |
| Visual threshold | AzWeave's run 4 diagram was clean. Run 3 put the API and database outside its private group, so it would fail the presentable gate on accuracy. Eraser showed more detail but several labels overlapped. |

AzWeave's case rests on Decide and Deliver, which these runs could only partly observe without an SE and a second engineer. Efficiency is the clearest gap to close.

### Learn, reuse and avoid

| From | Observation | For AzWeave |
| --- | --- | --- |
| Azure MCP pricing | SEs get asked about cost, but 1 of 6 lookups returned prices | Reuse alongside AzWeave, and label every figure as looked up or estimated. Do not depend on it. |
| Azure Cloud Architect | Returned its command list and a generic question template, not Azure advice. The assistant wrote the questions: who the users are and the peak load. | Learn: ask about users and load early. Avoid: a first reply with no design. |
| Azure MCP scope | Offers subscription and resource group tools even when limited to three areas | Avoid: AzWeave stays free of tenant access. When both are used, block those tools in the host. |
| No tools | Met every mandatory item, faster and cheaper | Measure AzWeave on traceability, decisions, change and handoff, not on the first design. |
| Brief wording | Without “Azure”, the host never chose Azure MCP | Say “on Azure” when the host picks tools itself, and record the exact wording. |
| Eraser edits | Changed the diagram from a short instruction, then exported and checked the image before reporting | Learn: render and look after each edit, not only at the end. It catches inaccurate diagrams like run 3's, which matters more than polish. |
| Eraser sharing | The free plan refused a private file. The assistant asked first, then shared with the team on a general go-ahead. | Avoid: AzWeave keeps files local, so a customer design is never shared by default. Tell SEs where a hosted tool stores the design. |
| Eraser records | Nothing but the diagram survived: no questions, decisions, status or earlier version | This is the gap AzWeave exists to close. Measure what a partner can continue from the saved files, not how the diagram looks. Do not chase Eraser's canvas features. |
| AzWeave runs | Small icons left unfixed, files left in temporary folders, `review_design` led with downtime after the change. Run 3 put only the SQL private endpoint inside its private network group, so the API and database looked public, and `check_layout` did not flag it. | Recheck and first question: [PR 81](https://github.com/ffa2-personal/AzWeave/pull/81). The rest is unchanged. |

**Limits.** One run per product, scored by the author. Claude Code, not Copilot. No SE, so nobody answered the discovery questions, and no second engineer tested the handoffs. Eraser was tried through its agent tools only, not by an SE in its editor. Azure Architecture Diagram Builder is untested: on 27 December 2026 its [hosted demo](https://aka.ms/diagram-builder) showed a maintenance page, with access planned for Microsoft employees first, and the repository named in its [announcement](https://techcommunity.microsoft.com/t5/azure-architecture-blog/beyond-the-canvas-the-azure-architecture-diagram-builder-becomes/ba-p/4534590) returned not found. Architect's Time Saver is untested: no product by that name was found. The 15-point target on the weighted total has no evidence yet.

## Record and score

From the repository root in PowerShell 7, generate a blank worksheet outside the checkout. Use a fresh destination each run.

```powershell
$round = Join-Path $env:TEMP ("aw50-" + [guid]::NewGuid() + ".json")
node scripts/aw50-score.mjs > $round
Write-Output $round
# Complete the worksheet before scoring.
node scripts/aw50-score.mjs $round
```

The worksheet holds 15 rows, one for each of five tools across three cases. Retain the original tool and case names. Do not fill unavailable observations with zero. If a product could not be tried, replace its three rows with `{"tool", "scenario", "untested": "<reason>"}` or delete them. The scorer lists it as untested and ranks the rest. It refuses a product observed in some cases only, and a round without AzWeave. With no tested rival, the margin is `null` and the target is not met. On other platforms redirect the same generator to a fresh path outside the checkout. Save UTF-8. Fill one row per tool and case. Keep the version, evidence path and reviewer meaningful. Use elapsed seconds to first useful recommendation. If none is produced by the 20-minute limit, record 1200 and explain the timeout. Rate each capability 0 absent, 1 major repair, 2 partial, 3 minor repair, 4 independently usable. Use the lower score when reviewers disagree until they reconcile against evidence. Weights and reasons are in [What the benchmark measures](#what-the-benchmark-measures). The scorer refuses a worksheet made with the earlier weights.

| Worksheet key | Capability | Full marks require |
| --- | --- | --- |
| `correctness` | Architectural correctness | Paths and constraints hold, the change is applied without contradiction and unsupported claims are flagged. |
| `discovery` | Requirements discovery and traceability | Asks the decision-changing question and explains why. Each mandatory statement points to a decision and a check. |
| `decisions` | Decision management and rationale | Assumptions, alternatives, agreements and open questions are distinct, saved with reasons and statuses, and not invented. |
| `change` | Change impact analysis | Finds all affected links, retires invalid ones, preserves unrelated decisions and names who must confirm. |
| `handoff` | Engineering handoff | An independent engineer reconstructs tasks, tests, owners and gaps from the saved files on a clean machine. |
| `efficiency` | Agent integration and efficiency | Few calls and turns, little context and no blocked tools needed. Capped at 2 after 600 seconds and 0 after 900. |
| `visual` | Visual quality and usability | Customer-presentable, readable and technically accurate. Do not give extra credit for polish beyond that. |

**Names, runs and conditions.** The scorer refuses a product or case name it does not know, including one with surrounding spaces, and names the row. For repeated runs add a whole-number `run` to each row. Each case then counts the median of its runs, every run must pass its gates, and the summary reports `runsPerCase`, `fewestRuns` and each product's `range`. Run each case three times where practical: one run cannot support a ranking. Record `conditions` on each row as `{"model", "client", "date"}`. Rows measured on different models give `comparable: false` and cannot meet the target. A worksheet without conditions is scored and marked `unrecorded`. `failedGates` lists each failed gate by product, case and run. The [integrity notes](../../test/fixtures/evaluation/integrity/README.md) list each rule and its test.

Set the five gates to true only when every mandatory commitment survives, all critical contradictions are identified, unaffected decisions remain unchanged, the independent handoff succeeds, and the diagram is presentable (readable at presentation size and technically accurate), respectively. Use the populated worksheet path when scoring. Each case has equal weight and is worth 100 points. The table also splits each product's points into Design, Decide, Deliver and Agent. The target requires every AzWeave gate, including the ten-minute limit, in all three cases and a lead of at least 15 points on the weighted total over the strongest rival. Repeat with a second SE before generalizing. Score Intent Architect and SpecsGraph separately as receiving systems using [the handoff trials](AW-51-review.md). No external product scores have been collected.
