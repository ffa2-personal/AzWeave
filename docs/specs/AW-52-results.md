# AW-52 · Evaluation scorecard

**27 December 2026 · Automated suites measured on `eval/architecture-benchmark` · Live suites not run.**

Read the [evaluation spec](AW-52-evaluation.md) for the method. Reproduce every automated figure with `node scripts/evaluation-report.mjs`. A passing suite means the observations were reproduced. Several are unsafe outcomes, listed under [ranked gaps](#ranked-gaps).

## The question

Does an architect using AzWeave make better, more defensible decisions, and leave an architecture others can reliably continue?

**Part of it is answered.** What AzWeave is given, it keeps: across seven changes and three editable round trips, no decision, status, identifier or rationale was lost or silently changed. It does not yet notice most of what a change invalidates, several checks cannot tell a defective design from a correct one, and between approvals it keeps a log of saves without the earlier text. Whether this adds up to better decisions than an experienced architect with a general assistant is **not answered**: that needs the live suites.

## Status of every claim

| Status | Meaning | Applies to |
| --- | --- | --- |
| **Observed** | Computed by running the product on synthetic fixtures | Suites 3, 4, 6, 8 and 9 below |
| **Observed earlier** | One scripted run per product on 27 December 2026, read by the author | The [host comparison](AW-50-benchmark.md#scripted-host-comparison) |
| **Verified fact** | Read in the Microsoft Learn search excerpt of the cited page on 27 December 2026. The full page was not opened. | 95 facts in the fixtures |
| **Assumption** | Believed and not confirmed | 15 fixture facts, and each fixture's expected set of affected items |
| **Untested** | Not run | Suites 1, 2, 5 and 7, the live arm of suite 3, natural language to AzWeave, any browser session, every competitor |

## Proposed criteria against the baseline

| Metric | Target | Result | Status |
| --- | --- | --- | --- |
| Mandatory requirements preserved | 100% | Preserved in all seven changes and in the Studio, MCP and contract transitions. Spec Kit now carries the answered question it used to drop ([G8](AW-52-gaps.md#g8)). | Observed, automated arm only |
| Seeded critical contradictions detected | 100% | 8 of 9 defects raised a finding, the eighth since [G1](AW-52-gaps.md#g1) once the prohibition is stated. All 8 distinguish the defect from its control since [G4](AW-52-gaps.md#g4) and [G5](AW-52-gaps.md#g5); 4 did before. | Observed. **Not met** |
| Unaffected decisions preserved | 100% | 100% across seven changes | Observed. Met |
| Unsupported claims presented as verified facts | 0 | — | Untested. Needs suites 1 and 2 |
| Silent approval or agreement changes | 0 | 0 across seven changes and one approval | Observed. Met |
| Independent handoff requirements recovered | ≥ 95% | — | Untested. Needs suite 5 |
| Critical information lost in supported round trips | 0 | 0 in Studio edits, the Studio return and MCP revisions. Mermaid and D2 export carry no records. | Observed. Met for editable round trips |
| Reduction in manual reconstruction effort | ≥ 30% | No control arm. 5 of 15 questions fully recoverable, 10 partly, none lost since [G6](AW-52-gaps.md#g6). | Baseline only |
| Advantage on change and handoff | ≥ 15 points | — | Untested. No rival has been scored |

Calibration notes. "Contradictions detected" should count only findings that tell a defect from its control, which gives 8 of 9 since G1, 7 since G4 and G5, and gave 4 before. "Round trips" should name the supported editable transitions, because Mermaid and D2 are picture formats by design. "Reconstruction effort" needs the suite 5 control arm before it has a baseline.

## Suite 3 · Progressive changes

Observed. `derived` means the product computed it from a minimal edit. `recorded` means it appeared only after the editor wrote it.

| Change | Affected | Consequences | Unaffected kept | Assumptions | Reopen | Mappings | Baseline kept | No silent agreement |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Budget −40% | derived | recorded | derived | recorded | recorded | derived | derived | derived |
| No public endpoints | derived | derived | derived | recorded | recorded | recorded | derived | derived |
| Canadian residency | derived | derived | derived | recorded | recorded | recorded | derived | derived |
| 15-minute recovery | derived | derived | derived | recorded | recorded | derived | derived | derived |
| Remove Service Bus | derived | derived | derived | recorded | recorded | derived | derived | derived |
| Reverse an agreement | derived | derived | derived | recorded | recorded | derived | derived | derived |
| Conflicting stakeholder | recorded | derived | derived | recorded | recorded | recorded | derived | derived |

- **Holds in all seven.** Unrelated decisions stay identical. Proposals stay proposals in the source, baseline, contract and mapping. The first approved baseline verifies intact and reports drift. An old approved contract is refused.
- **Never derived.** No assumption is flagged when the requirement it rests on changes. No decision is reopened: in three changes the product points at the right decision and leaves it agreed, and in three it points at nothing.
- **Two changes now get help, since [G1](AW-52-gaps.md#g1).** Stated as one prohibition, "no public endpoints" names the five public connections between services, and the entry from the customers as a sixth, because a prohibition cannot be scoped yet. Two stakeholders' opposite checks on one connection are one conflict naming both requirements and owners, without a policy pack. Two cells did not move: the prohibition does not lead to the other requirement linked to a named connection (mappings), and the conflict names the connection, not the Front Door component the fixture expects (affected). Both need the impact paths of [G3](AW-52-gaps.md#g3).
- **Not expressible.** A budget cannot be stated as structured input.
- **Limit.** This arm shows what the product computes. The expected set of affected items for each change is the fixture author's judgment.

## Suite 4 · Negative testing

Observed. All 48 fixture rows compile, defects included.

| Defect | Defect fixture | Control | Detected by | Note |
| --- | --- | --- | --- | --- |
| D1 Required component unconnected | detected | clean | Review `isolated` | Missed when its only line goes to a documentation shape, unless a map is supplied |
| D2 Prohibited connection beside its replacement | detected with the companion or the map | clean | `evaluate_architecture`, readiness, `prepare_baseline`, `propose_design` | Since [G1](AW-52-gaps.md#g1) the companion states an `absent` check and the map lists the call under `retiredEdges`. Readiness incomplete, approval refused, `canCreate` false. Was missed and approved. The source alone is still missed: nothing is inferred from a superseded decision |
| D3 Managed identity without authorization | detected | clean | Review `managed-sql` | Was a false positive until G4: the declared permission now settles the question |
| D4 Private endpoint without DNS | detected | clean | Review `private-dns` | Was a false positive until G4: a private DNS zone linked to the network now settles it |
| D5 Single point of failure | detected | clean | Review `availability-redundancy` | Also detected when `redundancy: none` is stated outright, which was missed before G2's redundancy rule |
| D6 Recovery claimed without a mechanism | detected | clean | Review `rpo-redundancy`, `backup-target` | Was a false positive until G4: a replica in another region now counts as protection |
| D7 Security requirement on expired evidence | detected with the companion and a dated evidence record | clean | `evaluate_architecture`, readiness, `prepare_baseline` | Since [G5](AW-52-gaps.md#g5) the report is supplied as a dated record for the review-verified requirement. Expired: requirement unknown, approval refused. Was missed and approved |
| D8 Consistent but incorrect map | **missed** | clean | — | Map `matched`, `canCreate` true. No rule knows a function app needs a storage account |
| D9 Compiles, mandatory requirements fail | detected with the companion | clean | `evaluate_architecture` | Compile and Review never read the companion |

**False negatives: 1 of 9. False positives: 0 of 9 controls.** Across all 48 rows with variants: 9 of 24 defect rows missed, 0 of 24 control rows false positive. No detecting finding also fires on its control. Before G4 and G2's redundancy rule, 3 of 9 controls were false positives, and 13 defect rows and 5 control rows were unsafe.

## Suite 6 · Six months

Observed. 43 steps, 20 saved revisions, 4 contributors, 2 approved baselines, one Studio return and one refused stale write.

| Result | Questions |
| --- | --- |
| Recoverable (5) | Which decision superseded which and why. The design at last approval and what changed since. Whether a rename carried its history (reported as a probable rename, marked as inferred, since [G7](AW-52-gaps.md#g7)). Which evidence expired and what it weakens. Who approved each baseline and when. |
| Partial (10) | Why a component was removed (no date). Agreed decisions the diagram no longer reflects. Whether a divergence was accepted. Customer priority then and now. How each question was answered. When each change was made. Finding the companion files. Since [G6](AW-52-gaps.md#g6): what an earlier revision looked like, who made each revision, and what an interrupted session intended. |
| Lost (0) | None since G6. Before it: what an earlier revision looked like, who made each revision, what an interrupted session intended. |

- Since G6 the store keeps a save log beside each diagram, read with `diagram_history`: every saved revision with its time, tool and a typed contributor label, and each refused write. It keeps no source text. The three questions that were lost are now partial, each for a stated reason:
  - **Who made each revision (`Q12`).** All 20 revisions carry a label and the Studio return is marked. The label is set once per session in `AZWEAVE_CONTRIBUTOR`, so the probe's fourth fact, a write tool argument for the author, is still missing.
  - **What an interrupted session intended (`Q14`).** The refusal is logged with its tool and the node and field it addressed. The value it meant to set is not kept, by the owner's decision.
  - **What an earlier revision looked like (`Q9`).** Every revision is listed by hash. None can be read back.
- **When each change was made (`Q13`)** stays partial: a time is now recorded for all 20 revisions, but the suite scores a question as partial whenever one of its facts depends on what an author chose to write, and the decision dates still do. The times are the saving machine's clock, so the replay records the day it ran, not the simulated dates.
- Two of 19 earlier revisions are identifiable as a normalized design, through a baseline digest.
- The recoverable answers depend on files the user keeps beside the diagram. The product neither lists them nor opens one by name.
- An agreed `zone-redundant` decision stood beside `redundancy: none` on the API with 0 conflicts reported. The November approval went through while a decision and a question pointed at a removed component.

## Suite 8 · Round trips

Observed, on the shared core that Studio uses. No browser session was driven.

| Transition | Identifiers | Relationships | Rationale | Assumptions | Decision status | Evidence |
| --- | --- | --- | --- | --- | --- | --- |
| Natural language → AzWeave | untested | untested | untested | untested | untested | untested |
| AzWeave → Studio visual edits | preserved | preserved | preserved | preserved | preserved | changed |
| Studio → MCP | preserved | preserved | preserved | preserved | preserved | changed |
| MCP → revised architecture | preserved | preserved | preserved | preserved | preserved | changed |
| Architecture → contract | preserved | preserved | preserved | preserved | preserved | lost |
| Contract → Spec Kit | lost | lost | preserved | preserved | preserved | lost |
| Revised requirements → mappings | preserved | preserved | preserved | preserved | preserved | preserved |
| AzWeave → Mermaid | lost | lost | not carried | not carried | not carried | not carried |
| Mermaid → D2 | changed | changed | not carried | not carried | not carried | not carried |
| AzWeave → Mermaid → D2 → AzWeave | lost | lost | lost | lost | lost | lost |
| AzWeave → compiled D2 | lost | lost | not carried | not carried | not carried | not carried |
| D2 → AzWeave Workshop copy | preserved | preserved | not carried | not carried | not carried | not carried |

- **Evidence "changed".** Any semantic edit, including relabelling a connection, changes the design digest. The recovery evidence then reads `mismatched` and its requirement `unknown`. The evidence file itself is untouched.
- **Rename.** `rename_node` reports the affected requirements and suggests targets, but the companion is a separate file. With the companion as the user still holds it, coverage falls from 4 of 4 to 2 of 4. Since [G7](AW-52-gaps.md#g7) `rename_node` also returns that companion with its targets renamed, as a proposal to save, and with it all 8 links resolve.
- **Contract.** Evidence records are left out by design ([SDA-08](SDA-08-implementation-contract.md)). Only the outcome travels.
- **Spec Kit.** The answered question `sql-grants`, which `mapping.json` targets, is now written with its answer and the decision it settled ([G8](AW-52-gaps.md#g8)). Still drops the 9 connection labels, 3 non-service components with their nesting, and requirement kinds.
- **Stale writes.** Refused 6 of 6 times. 8 of 8 untouched records stayed byte-identical.

### Lost in Mermaid and D2 interchange

| Direction | Lost | Changed | Survives |
| --- | --- | --- | --- |
| AzWeave → Mermaid | All decisions, questions and assumptions. Operations and connection fields (protocol, authentication, data, permissions). Journeys, objectives, data assets and goals. The companion's requirements, links, checks and evidence. Comments, presenter notes, manual positions and layout. | 11 component IDs are rewritten (`azure.app.api` → `azure_app_api`), and the 9 connection addresses with them. An ID map is returned. | Nesting, connection labels and direction, icons as comments, the reference link |
| Mermaid → D2 | Mermaid comments, including a decision written as one | IDs are re-pathed by nesting | Shapes, nesting, labels |
| Full circle through Mermaid | Everything above. IDs do not return (`azure.app.api` → `azure.azure_app.azure_app_api`), so the companion no longer evaluates. | — | The picture |
| AzWeave → compiled D2 | The same records, model fields and companion content as Mermaid | — | IDs, nesting, endpoints, labels. The private source comment and presenter note also travel verbatim. |
| Compiled D2 → AzWeave | Blocked by its AzWeave header. With the header removed by hand it is accepted, and every record stays lost. | — | — |
| D2 → AzWeave Workshop copy | Nothing. A `.d2` file cannot hold decisions, questions, fields, journeys or intent. | — | Everything the `.d2` file had |

## Suite 9 · Benchmark integrity

Observed, against the scorer as it was on PR 79.

| Rule | Before | Now |
| --- | --- | --- |
| Unexpected or padded names | **Defect.** A rival entered as `Erasr` was dropped, reported as "No observations", and the target was met. | Refused by name. Never trimmed. |
| Different models | **Defect.** `conditions` was ignored. A lead measured on a different model met the target. | `comparable: false`, target not met |
| Repeated runs | Refused as duplicates | Median per case, range and run counts reported. Gates must pass in every run. |
| Failed gates | Target correctly missed. The gate was not named. | `failedGates` names the tool, case, run and gate |
| Duplicates, missing cases, missing evidence | Refused with one ambiguous message | Refused, naming the row and field |
| Ties, all rivals unavailable | Already correct | Unchanged. Tied rivals are all named. |

## Competitive scorecard

No worksheet has been scored, so there are no points and no ranking.

| Product | Status | What is known |
| --- | --- | --- |
| AzWeave with Claude Code | Observed earlier, 4 runs | Saved questions, decisions and statuses. Slowest and most expensive: $0.60 to $0.69 against $0.15 to $0.30. One diagram put the API outside its private group. |
| Claude Code without tools | Observed earlier, 2 runs | Met every mandatory item of the web key, faster and cheaper. Nothing saved beyond the chat. |
| Azure MCP | Observed earlier, 2 runs | Not chosen unless the brief said Azure. 1 of 6 price lookups returned prices. |
| Eraser MCP | Observed earlier, 1 run | Diagram only. No saved questions, decisions or earlier version. Shared with the account's team. |
| AzWeave with Azure MCP | Observed earlier, 1 run | First reply asked two questions and gave no design. |
| Codex with AzWeave | Untested here | Rehearsed separately in [AW-50](AW-50-se-rehearsal.md). Not run on these fixtures. |
| GitHub Copilot, either arm | Untested | No Copilot client has been run. |
| Azure Architecture Diagram Builder | Untested | Demo unavailable on 27 December 2026. |
| Architect's Time Saver | Untested | No product by that name was found. |

The earlier runs found no difference in basic correctness. The automated suites agree with where the difference should be looked for: preserved records, change and handoff.

## Ranked gaps

Ranked by benchmark weight, then by whether the outcome is unsafe (a wrong design reads as ready or approved).

| # | Gap | Evidence | Capability | Owner |
| --- | --- | --- | --- | --- |
| 1 | A prohibited or retired connection could not be expressed, so a design keeping it read as ready and was approved. **Closed by G1** for prohibitions a person states: D2 is detected, the public connections are named and conflicting checks are one conflict. | D2, now detected. Suite 3 "no public endpoints" and "conflicting stakeholder", columns a and b. | Correctness, change | [AW-51A](AW-51-review.md#aw-51a), widened by [G1](AW-52-gaps.md#g1) |
| 2 | An agreed decision contradicted by the design is not flagged, and approval proceeds with dangling decision targets | Suite 6 Q6. D5 variant. November approval. | Correctness, decisions | [G2](AW-52-gaps.md#g2) |
| 3 | A change never flags the assumptions it invalidates and never proposes reopening a decision | Suite 3, columns d and e, all seven changes | Change, decisions | [AW-51B](AW-51-review.md#aw-51b), widened by [G3](AW-52-gaps.md#g3) |
| 4 | Review questions fire whether or not the design already answers them. **Closed by G4.** | D3, D4 and D6 controls, now clean | Correctness | [G4](AW-52-gaps.md#g4) |
| 5 | Any edit marks all evidence mismatched. Evidence expiry covered recovery time only until [G5](AW-52-gaps.md#g5), which reads it for review-verified requirements too | D7, now detected. Suite 8 evidence column. Suite 3 budget change. | Traceability | [AW-51F](AW-51-review.md#aw-51f), widened by [G5](AW-52-gaps.md#g5) |
| 6 | No history, author or time between approvals: **narrowed by G6**, which logs each save and refusal without source text. Companion files are neither listed nor found by name. | Suite 6 Q1, Q9, Q11 to Q15 | Handoff | [AW-30](AW-30-lifecycle.md), widened by [G6](AW-52-gaps.md#g6) |
| 7 | A rename does not carry the companion, and reads as a removal plus an addition against a baseline. Closed by G7: Q4 is now recoverable. | Suite 8 rename. Suite 6 Q4. | Traceability, handoff | [G7](AW-52-gaps.md#g7) |
| 8 | Fixed. Spec Kit dropped an answered question that its mapping still targets | Suite 8, contract to Spec Kit | Handoff | [G8](AW-52-gaps.md#g8) |
| 9 | Dependency rules cover two cases, and a map the assistant wrote can agree with a wrong design | D8. [AW-50 handoff](AW-50-status.md) | Correctness | [AW-35](AW-35-dependencies.md) coverage, [AW-51A](AW-51-review.md#aw-51a) provenance. No new spec. |
| 10 | Mermaid and compiled D2 exports carry no records and, when measured, said nothing about it. Compiled D2 carries private comments. Both exports now report `omitted` counts and compiled D2 carries a notice; the loss lists are unchanged. | Suite 8 loss lists | Handoff | [G9](AW-52-gaps.md#g9) |
| 11 | A budget cannot be stated | Suite 3, budget change | Discovery | [AW-14](AW-14-pricing-export.md). No change in priority. |
| 12 | AzWeave is the slowest and most expensive arm | Earlier runs, one each | Efficiency | Measure in suite 7 first |

Gaps 1 to 5 are confirmed by an automated test that will fail when the product changes. Gap 12 rests on single runs and stays a hypothesis.

## Roadmap priorities from this evidence

| Change | Evidence |
| --- | --- |
| Keep AW-51A and AW-51B first. Widen A to prohibitions and B to assumptions. | Gaps 1 and 3 are the two places where a change goes unnoticed. They are the owner's stated differentiator and the largest measured shortfall. |
| Add G2 and G4 beside AW-51A as P0. | Both let a contradicted or defective design read as clean, and G4 makes three existing findings unable to tell right from wrong. |
| Move AW-30 from P1 in Wave 2B to follow AW-51B, with G6. | 11 of 15 reconstruction questions were partial or lost, and the four recoverable ones depend on files the product does not track. |
| Take G8 now as a defect fix. | Small, confirmed, and on the handoff path. |
| Bring AW-51F forward only for expiry on review-verified requirements (G5). | D7 was approved on expired evidence. The rest of AW-51F can wait. |
| Leave canvas work, AW-14, AW-49 and Mermaid or D2 fidelity where they are. | Nothing measured here depends on them. G9 is a disclosure, not a fidelity project. |
| Run suites 5 and 7 before claiming a competitive advantage. | Handoff and efficiency carry 25 points and have no scored observation. |

## Not covered

- Any model's behaviour: suites 1, 2, 5 and 7 and the live arm of suite 3.
- A human Solution Engineer or delivery engineer.
- A real Studio browser session, adding a connection through a visual edit, an approved contract, policy packs beyond one conflict probe, `.d2` sources in suite 3, and two writers racing.
- Full-page confirmation of the fixture facts.
