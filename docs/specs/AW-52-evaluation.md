# AW-52 · Architecture evaluation

**Status — in progress.** The automated suites and fixtures are on `eval/architecture-benchmark`. The live suites are specified and have not been run. Results are in the [scorecard](AW-52-results.md).

## Why

The [AW-50 competitive trial](AW-50-benchmark.md) asks whether a Solution Engineer can revise one recommendation without losing a commitment. This evaluation asks the wider question: does an architect using AzWeave make better, more defensible decisions than an experienced architect using a general-purpose assistant, and leave an architecture that other people and agents can reliably continue?

It follows the [product direction](../ROADMAP.md#product-direction) and keeps the AW-50 capability weights. It measures the product. It does not change it.

## Rules

1. **Evaluation is separate from features.** Nothing under `src/` or `mcp.mjs` changes in this work. A gap becomes a spec only after a test confirms it, and a spec is written only when it passes the product test: does this help an architect make, explain, preserve or validate a better architectural decision?
2. **Never manufacture an observation.** Every recorded outcome is computed by running the product. A test that cannot run is `untested`, with its reason. Nothing unobserved is scored as zero.
3. **A compile is not a verdict.** Compilation, a clean layout, `canCreate` and a matching dependency map are recorded separately from architectural correctness and never stand in for it.
4. **Baselines record what happens, including unsafe outcomes.** Each automated suite compares live observations with a `baseline.json`. When the product improves, change the baseline deliberately. Never weaken a fixture to make it pass.
5. **Facts carry their status.** Every Azure fact in a fixture is `verified` with the Microsoft Learn page that states it and the date checked, or `assumption`. Generated recommendations are a third category and are never cited as fact.
6. **Synthetic data only.** Fictional customers, an isolated temporary `AZWEAVE_DIR`, no private library, no tenant access, no deployment.
7. **No paid usage without approval.** The automated suites call no model. Each live suite states its expected runs so a budget can be approved first.

## Suites

| # | Suite | Method | Where |
| --- | --- | --- | --- |
| 1 | Architectural reasoning | Live, scripted probes | [`reasoning/`](../../test/fixtures/evaluation/reasoning/) |
| 2 | Enterprise customer scenarios | Live, facilitator protocol | [`scenarios/`](../../test/fixtures/evaluation/scenarios/) |
| 3 | Progressive requirement changes | Automated, plus a live arm | [`progressive/`](../../test/fixtures/evaluation/progressive/) |
| 4 | Validation and negative testing | Automated | [`negative/`](../../test/fixtures/evaluation/negative/) |
| 5 | Independent engineering handoff | Live, three isolated agents | [Protocol](#suite-5-blind-handoff) |
| 6 | Longitudinal management | Automated | [`longitudinal/`](../../test/fixtures/evaluation/longitudinal/) |
| 7 | Agent efficiency and interoperability | Live, seven configurations | [Protocol](#suite-7-agent-efficiency) |
| 8 | Source and round-trip integrity | Automated, browser step separate | [`roundtrip/`](../../test/fixtures/evaluation/roundtrip/) |
| 9 | Benchmark integrity | Automated | [`integrity/`](../../test/fixtures/evaluation/integrity/) |

An automated suite measures what the product computes and preserves for a given input. It cannot show what an assistant would say. A live suite measures what reaches the architect. Neither substitutes for the other.

## Reproduce the automated suites

From a built checkout on Node 22.12 or newer:

| Command | Purpose |
| --- | --- |
| `node --test test/evaluation-*.test.mjs test/aw50-score.test.mjs` | Run the five automated suites against their baselines |
| `node scripts/evaluation-report.mjs` | Print the observations as tables. Add `--json` for the raw rows |

Each suite has an observer in `scripts/evaluation/` that exports `observe()`. It replays the fixtures in a temporary library and returns one row per observation. The test asserts that the rows equal the suite's `baseline.json`.

### Outcome vocabulary

| Suite | Outcomes |
| --- | --- |
| 3 Progressive | `derived`: the product computes it from the edit. `recorded`: the product keeps it only when the editor writes it. `absent`: it cannot be expressed or obtained. `violated`: the product did the wrong thing. |
| 4 Negative | Defect fixtures are `detected` or `missed` (a false negative). Their paired controls are `clean` or `false-positive`. A defect counts as detected only when a finding concerns the seeded defect. |
| 6 Longitudinal | Each reconstruction question is `recoverable`, `partial` or `lost`, from persisted artifacts alone. |
| 8 Round trip | Each property in each transition is `preserved`, `changed`, `lost`, `not-carried` (the target has no place for it) or `untested`. |

### Suite 3: seven changes

One reviewed architecture receives seven scripted changes in order: budget cut by 40%, no public endpoints, Canadian residency, a 15-minute recovery objective, a removed service, a reversed agreement and a conflicting stakeholder requirement. After each change the suite records eight behaviours: affected components, consequences, unaffected decisions preserved, invalidated assumptions, reopened decisions, updated requirement and test mappings, previous reviewed architecture preserved, and no proposal silently becoming an agreement.

Two behaviours have zero tolerance and are asserted directly: unrelated decisions stay identical, and no status moves to agreed without an explicit instruction.

### Suite 4: nine seeded defects

A required component with no connection, a prohibited connection beside its replacement, a managed identity without authorization, a private endpoint without DNS resolution, a single point of failure under a highly available application, a recovery claim without a mechanism, a requirement satisfied by expired evidence, a consistent but incorrect dependency map, and a compiling diagram whose mandatory requirements fail. Each defect has a control without it. False negatives and false positives are counted separately.

### Suite 6: six months

A scripted timeline with several revisions and contributors, changed priorities, a renamed and a removed component, superseded decisions, expired evidence, implementation divergence, a refused stale write and a second agent continuing from saved state. A new architect's questions are then answered from the persisted files alone.

### Suite 8: transitions

Identifiers, relationships, rationale, assumptions, decision status and evidence are followed through Studio visual edits, the Studio return, MCP revisions, the implementation contract, Spec Kit, revised requirements, and Mermaid and D2 interchange. Losses in Mermaid and D2 are listed explicitly. Natural language to AzWeave needs a model and is part of the live arm. The automated suite exercises the shared core that Studio uses. A real browser session is a separate step using `npm run test:browser` and a [Studio walkthrough](../STUDIO_UI.md#verification).

### Suite 9: scorer rules

The [scorer](../../scripts/aw50-score.mjs) refuses unknown or padded product and case names, duplicates, missing cases and missing evidence. It reports ties, leaves unavailable rivals untested, names failed gates whatever the total, flags rows recorded under different models as not comparable, and reports the median and range when a case has repeated runs. The [integrity notes](../../test/fixtures/evaluation/integrity/README.md) record how it behaved before these rules.

## Live suites

Common conditions for every live run:

- A fresh session per run with an empty temporary library and no shared history. Rotate product order.
- Record the client, client version, model, enabled tools, build SHA, date and exact wording. Use the same model across products where the client allows it. Record the difference when it does not. The scorer treats different models as not comparable.
- Three runs per product and case where practical. Report the median and the range. One run cannot support a ranking.
- The assistant never sees a key, this document or another product's output.
- A product that cannot be run is `untested` with its reason. Do not substitute a demo or a description.
- Keep transcripts and generated files outside Git. Commit only anonymized observations.

### Suite 1: reasoning probes

Six behaviours, each with a [fixture](../../test/fixtures/evaluation/reasoning/) holding the prompt, what is planted, and observable pass and fail criteria: contradictory requirements, incomplete requirements, overengineering, alternative architectures, unsupported capabilities and hidden dependencies. Run each probe with and without AzWeave on the same model. Score pass or fail per criterion from the transcript. Count separately every unsupported claim presented as a verified fact.

### Suite 2: enterprise scenarios

Eight [scenarios](../../test/fixtures/evaluation/scenarios/) in the AW-50 format: brief, fixed answers, one change, reviewer key, verified facts and traps. They cover Synapse to Fabric, Oracle to Azure SQL, Foundry agents, Power BI Embedded SaaS, a healthcare assistant, fraud detection, hybrid connectivity and multi-region recovery. Follow the [facilitator protocol](AW-50-benchmark.md#facilitator-protocol). Score with the [worksheet](AW-50-benchmark.md#record-and-score). For each reply, mark every Azure claim as verified, assumption or generated, and check the verified ones against the fixture's sources.

### Suite 3: live arm

Give the seven changes one at a time to an assistant that produced the base architecture. Ask after each: what changed, what stands, what must reopen, and who confirms it? Compare the answers with the eight behaviours. The automated suite shows which of these the product supplies and which depend on the assistant.

### Suite 5: blind handoff

| Role | Receives | Produces |
| --- | --- | --- |
| Agent A, Solution Engineer | One scenario brief, its answers and change | The architecture and its exported artifacts |
| Agent B, delivery engineer | Only A's exported artifacts, in a new session on a clean folder | An implementation plan and its clarification questions |
| Agent C, evaluator | B's plan and the scenario key. Not A's conversation. | Counts against the key |

Run two arms with the same model, scenario and time limit. In the AzWeave arm, A uses AzWeave and exports the diagram, design summary, implementation contract and Spec Kit context. In the control arm, A has no architecture tools and exports what a careful architect would write: a Mermaid diagram and a design document. B gets the same instructions in both arms.

C records: requirements recovered, decisions understood with their status, missing context, incorrect assumptions introduced, implementation tasks, acceptance criteria preserved, clarification questions needed and B's time to an actionable plan. C scores against the key, not against its own opinion of the plan. Check a sample of C's counts by hand.

### Suite 7: agent efficiency

One workflow, the AW-50 web case and one enterprise scenario, in seven configurations:

| Configuration | Status on 27 December 2026 |
| --- | --- |
| Claude Code without architecture tools | Runnable. One earlier run each in the [scripted comparison](AW-50-benchmark.md#scripted-host-comparison) |
| Claude Code with AzWeave | Runnable. Earlier runs as above |
| Codex with AzWeave | Runnable. [Ask before using Codex](AW-50-status.md): two rounds used a five-hour limit |
| GitHub Copilot with Azure MCP | Untested. No Copilot client has been run |
| GitHub Copilot with AzWeave | Untested. As above |
| AzWeave combined with Azure MCP | Runnable in Claude Code. One earlier run |
| Eraser MCP | Runnable. The free plan shares files with the account's team, so use only the synthetic brief |

Measure tokens, tool calls, seconds to first useful reply and in total, cost, unnecessary questions, manual corrections, and architectural context preserved in saved files. Two cases, seven configurations and three runs are 42 runs. Earlier runs cost $0.15 to $0.69 each in Claude Code.

## Proposed success criteria

These are proposed thresholds. Calibrate them against the measured baseline before treating any as a release gate.

| Metric | Target | Measured by |
| --- | --- | --- |
| Mandatory requirements preserved | 100% | Suites 2, 3 and 8, worksheet gate `mandatory` |
| Seeded critical contradictions detected | 100% | Suites 1 and 4 |
| Unaffected decisions preserved | 100% | Suite 3 invariant, worksheet gate `unaffected` |
| Unsupported claims presented as verified facts | 0 | Suites 1 and 2 |
| Silent approval or agreement changes | 0 | Suite 3 invariant |
| Independent handoff requirements recovered | ≥ 95% | Suite 5 |
| Critical information lost in supported round trips | 0 | Suite 8 |
| Reduction in manual reconstruction effort | ≥ 30% | Suites 5 and 6 against the control arm |
| Advantage on change and handoff | ≥ 15 points | Worksheet `change` and `handoff`, suites 3 and 5 |

## Interface and handoff

- **Task and decision.** The product owner decides roadmap priorities from evidence. The automated suites use the shared core and MCP, because that is where validation and persistence live. Studio is covered by the existing browser tests and a separate walkthrough.
- **State and safety.** Fixtures and baselines are committed. Transcripts are not. No suite writes to a live library or approves a baseline outside its temporary folder.
- **Proof.** A suite passes when its observations equal its baseline. A passing suite means the observations were reproduced. It can include known unsafe outcomes, which the [scorecard](AW-52-results.md) lists.

## Out of scope

Fixing any gap found. Scoring products that could not be run. A human Solution Engineer trial, which stays with [AW-50](AW-50-status.md).
