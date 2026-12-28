# AW-52 · Specifications for confirmed gaps

**Status — G1 and G4 to G9 are implemented on `eval/architecture-benchmark`, with G2's redundancy rule ([PR 82](https://github.com/ffa2-personal/AzWeave/pull/82)). The rest of G2, and G3, are planned as [wave B](#batch-2) and not started. [Follow-ups](#follow-ups-from-the-merged-gaps) record the owner's decisions of 27 December 2026.** Each gap below was confirmed by an automated test in the [evaluation](AW-52-evaluation.md) and ranked in the [scorecard](AW-52-results.md#ranked-gaps). Each passes the product test: it helps an architect make, explain, preserve or validate a better architectural decision. Follow the [shared rules](README.md#rules-for-every-spec). Claim one at a time on the [board](README.md#planned-work).

**How to prove a fix.** Every gap names a row in an evaluation baseline. A fix changes that row's observed outcome. Update the `baseline.json` deliberately in the same change and say so in the pull request. Never edit a fixture to make it pass. The control rows must stay `clean`.

| Gap | Priority | Size | Extends | Baseline rows that must change |
| --- | --- | --- | --- | --- |
| [G1](#g1) Prohibited connections | P0 | M | AW-51A | Negative `D2-*`. Progressive `C2a`, `C2f`, `C7a`, `C7b` |
| [G2](#g2) Decisions the design contradicts | P0 | M | New | Negative `D5b-defect`. Longitudinal `Q6` |
| [G3](#g3) Assumptions and reopening | P0 | M | AW-51B | Progressive columns `d` and `e` |
| [G4](#g4) Questions the design already answers | P0 | S | New | Negative `D3-control`, `D4-control`, `D6-control` |
| [G5](#g5) Expiry on reviewed evidence | P1 | M | AW-51F | Negative `D7-defect+spec` |
| [G6](#g6) History between approvals | P1 | L | AW-30 | Longitudinal `Q1`, `Q9`, `Q11` to `Q15` |
| [G7](#g7) Renames that carry their records | P1 | S | New | Longitudinal `Q4`. Round trip `T2.evidence` detail |
| [G8](#g8) Answered questions in Spec Kit | P1 | S | Defect | Round trip `T6.decisionStatus` |
| [G9](#g9) Say what an export leaves out | P2 | S | New | Round trip `T8a`, `T9a` details |

## Implementation plan

**These are deterministic rules.** Each gap is a check over structured data in the shared core, with no model call. The same source, companion and evidence always give the same findings, so MCP and Studio agree and each fix is proven by a baseline row changing.

**What that leaves to the assistant or the SE.** A rule sees only what someone wrote down in a structured form. Turning a customer's sentence into a requirement, a prohibition or a link is judgment, and so is deciding whether a flagged decision should reopen. Where nothing was captured, a rule reports unknown, never clean. Whether an assistant reliably does the capture step is measured by the [live suites](AW-52-evaluation.md#live-suites), which have not run. The [AW-50 handoff](AW-50-status.md) already records that assistants write their own dependency maps, so expect errors to enter there.

### Where each change goes

Studio imports the same evaluation modules that MCP calls, so a new finding reaches both. The Studio column is what each gap implies and has not been traced screen by screen. Confirm it against the editor before starting, and apply the [interface decision](README.md#choosing-studio-mcp-or-both) per gap.

| Gap | Logic | MCP | Studio |
| --- | --- | --- | --- |
| G1 | Shared core: companion checks, map, readiness | Accept retired edges in the map | Show the finding. Let an SE mark a connection as prohibited by hand. |
| G2 | Shared core: review rules, baseline | The finding only | Show the finding. Show dangling targets before approval. |
| G3 | Shared core: traceability, impact | Return proposed reopenings while revising | Show the same list in Review. Each is applied by an explicit action. |
| G4 | Shared core: three review rules | None | None |
| G5 | Shared core: evidence, readiness | None | Dates wherever evidence is entered |
| G6 | Store, and a read tool | A read tool for the history | A history view, later |
| G7 | Shared core: semantic diff | `rename_node` returns the rewritten companion | Rename offers the same companion update |
| G8 | Shared core: Spec Kit context | None | None |
| G9 | Shared core: interchange | Omitted counts in the export result | A notice when exporting |

**Studio needs no reasoning of its own. It needs two things.**

- **Authoring by hand.** An SE must be able to design without an assistant. A prohibition (G1) and a decision's settled value (G2) each need a manual control, or they exist only through MCP or a file edit.
- **Consequences at the moment of change.** G3 matters most when an SE edits the canvas with no assistant watching. Review shows which decisions and assumptions the change puts in doubt. Reopening stays an explicit action.

### Batch 1, done

G4 with G2's redundancy rule, G5, G7, G8 and G9 were built as five parallel units and merged on 27 December 2026 (pull requests 83 to 87). After them: 2 of 9 seeded defects are missed, no control raises a finding, `Q4` is recoverable and Spec Kit keeps answered questions.

### Batch 2

Decisions taken by the product owner on 27 December 2026:

| Decision | Choice |
| --- | --- |
| G1 inputs | Optional fields in the existing v1 companion and map schemas. Old inputs keep their exact meaning. |
| G2 language | A new optional decision key in language 0.8. Files on 0.7 and older keep their meaning and get a diagnostic if they use it. |
| G3 scoring | The progressive suite counts a proposed reopening as `derived`. Status still changes only on an explicit write. |
| G6 scope | A log only, as a sidecar beside each diagram, plus one read-only MCP tool. AW-30's manifest stays separate. |
| Order | Two waves, each started from merged and verified code. |

**Wave A, done: G1 and G6.** Merged on 27 December 2026 (pull requests 90 and 91). They share no source files.

| Unit | Files | Change | Baseline rows |
| --- | --- | --- | --- |
| G1 Prohibited connections | `src/core/architecture-spec.mjs` (ops at 24–36, checks at 206–236), its schema, `src/intelligence/fitness.mjs`, `policy-packs.mjs` `conflictsOf`, `evidence.mjs` `reportEnvelope`, `readiness.mjs`, `src/core/design-proposal.mjs` map, `src/editor/intelligence.js` conflict wording | A check that fails while a named connection exists, and one that fails while any connection has a stated field value, listing each match. These must not reuse edge links, because an absent edge reads as a broken link today. Optional retired edges in the map. A conflict between two plain checks on the same subject and field, naming both requirements and owners, reported without a policy pack. Blocks readiness and approval. Add the prohibition to the D2 companion and map fixtures, for defect and control alike. | Negative `D2-defect+spec`, `D2-defect+map`. Progressive `C2a`, `C2f`, `C7a`, `C7b` |
| G6 Save log | `src/server/store.mjs` (`library()` save at 152–163, stale refusal at 143–144), `mcp.mjs` `write()` and one new read tool, `scripts/parity/tools.json`, `scripts/check-mcp-package.mjs`, `test/store.test.mjs`, `test/mcp.test.mjs` | Append one line per save and per refused stale write to `<file>.history.jsonl`, following the existing `.docs.json` sidecar: previous and new revision, time, tool or Studio action, an optional caller-supplied contributor label shown as unverified, and a one-line summary. No source text. The sidecar is hidden from listings, moves with a rename and is removed with the diagram. One read-only tool returns it. Hosted Studio's browser store is out of scope. | Longitudinal `Q12`, `Q13`, `Q14`. `Q9` and `Q15` stay as they are. |

G6 notes: the tool count goes from 68 to 69, so update the inventories and the [AW-50 handoff](AW-50-status.md). The longitudinal observer reads every library entry as a file and requires a contributor argument the replay never passes: the replay must pass a label, and the observer must read the new tool. A library that already exists opens unchanged.

**Wave B, in parallel after wave A merges: G2 and G3.** They touch different functions of `src/core/baseline.mjs`.

| Unit | Files | Change | Baseline rows |
| --- | --- | --- | --- |
| G2 Contradicted decisions | `src/core/azweave.mjs` (decision fields at 49–54, version gating), `azweave-records.mjs` `upsertRecord`, `src/intelligence/intelligence.mjs`, `priorities.mjs`, `src/core/baseline.mjs` `assess` and `approve`, the model and baseline schemas, `src/editor/preview-review-forms.js` decision form, `src/editor/baseline.js` | A decision may state the field value it settles on its target, under a 0.8 header. A different value on the target is a conflict naming the decision. A decision or question whose target no longer exists is listed in the baseline candidate, and approval needs an explicit acknowledgement of each. Studio's decision form gets the field and the approval view shows the acknowledgements. Add the settled value to the timeline's `zone-redundant` decision. | Longitudinal `Q6`. The replay's November approval must supply the acknowledgement. |
| G3 Assumptions and reopening | `src/core/traceability.mjs` `impact()` (191–290; line 288 drops unlinked targets), `intent-impact.mjs`, `semantic-diff.mjs`, `baseline.mjs` `verifyBaseline`, `mcp.mjs` `evaluate_architecture`, `compare_designs`, `verify_baseline`, `src/editor/intelligence.js` (630–660) | Follow a changed requirement, goal or target to the decisions that depend on it and on to their assumptions. Return them as proposed reopenings with the path, reason and owner. Where no link exists, say impact is unknown. No status changes. Studio Review shows the same list. | Progressive columns `d` and `e` for `C1`, `C4`, `C5`, `C6`. `C2`, `C3`, `C7` report unknown impact. |

G3 notes: change the progressive observer's rule for column `e` to count a returned proposal, and record that change of definition in the [evaluation spec](AW-52-evaluation.md#suite-3-seven-changes). The two zero-tolerance invariants stay as they are.

**Not in batch 2:** AW-30's manifest (`Q15`), keeping earlier source text (`Q9`), connection labels in Spec Kit, and `rpo-redundancy` accepting `redundancy: none`.

**How each unit is verified.** As in batch 1: a failing test first, the named baseline rows change and the controls stay clean, `npm run build` and `npm test`, a call to the changed tool through a real MCP server on an empty temporary library, and `npm run test:browser` with the matching parity scenario when `src/editor/` changes. Each unit opens a pull request against `eval/architecture-benchmark`. The coordinator reads the diff, test-merges onto the current branch and runs the full and browser suites before merging.

### Follow-ups from the merged gaps

Decided by the product owner on 27 December 2026. None is built.

| # | Follow-up | Decision | Notes for the builder |
| --- | --- | --- | --- |
| F1 | A "no public connections" prohibition is violated by the public entry point as well as by internal calls | **Do not exclude the entry point silently. Ask, and suggest private ways in.** When a matched connection is an entry from outside the design, the finding asks how those callers will reach it and names the options, such as a site-to-site or point-to-site VPN, ExpressRoute and a private endpoint. | Phrase it as a question, not a verdict. Each option cites a Microsoft source in `src/intelligence/guidance-sources.mjs`. Internal matches keep the plain violation. Decide how an entry connection is recognised (a caller with no service, a person or an external boundary) and test both kinds. The check stays violated until the design changes or the requirement is revised. |
| F2 | Studio saves on every change, so its save log grows quickly | **Coalesce.** | Merge consecutive Studio saves of one diagram by the same contributor within a short window into one line that keeps the first previous revision, the last new revision and a count. Never coalesce across a refused write, a different action or a different contributor. MCP saves stay one line each. Decide the window and record it. |
| F3 | No Studio control to state a prohibition by hand | **Undecided.** | The owner is not sure it is needed. Until decided, a prohibition is written in the companion file or supplied through MCP. Revisit after a Solution Engineer has tried G1. |

Also open from G1 and G6, with no decision yet: whether `evaluatorVersion` should change now that an existing companion with two contradictory agreed checks gets a conflict, and whether the contributor label should also be accepted per call so "who made each revision" becomes fully recoverable.

## G1

**P0 · State that a connection must not exist.** Widens [AW-51A](AW-51-review.md#aw-51a).

**Why.** A design that kept the retired web-to-API call beside its replacement compiled, matched its map, read `ready`, traced 1 of 1 and was approved (`D2`). A "no public endpoints" requirement named none of five public connections (`C2`). Two stakeholders' opposite checks on one connection were returned separately with no conflict (`C7`). A check can require a connection or a field value. It cannot require absence.

**Scope.** Explicit prohibitions supplied by a person. Never infer a prohibition from an omitted edge.

**Design.** Start at [design proposal](../../src/core/design-proposal.mjs), [architecture spec](../../src/core/architecture-spec.mjs) and [fitness](../../src/intelligence/fitness.mjs).

- Add a companion check that fails while a named connection exists, and one that fails while any connection matches a stated field value such as public connectivity. Report every matching connection by ID.
- Accept retired edges in the dependency map beside the required ones. A retired edge that is present is a finding, separate from a missing required edge.
- When two checks on the same subject and field cannot both hold, report one conflict naming both requirements and their owners. Reuse the conflict the policy-pack path already reports.
- Carry the finding into readiness and `review_design` priorities, so it blocks approval the way a violated check does.

**Interface and handoff.** Shared core, surfaced in MCP evaluation and Studio Review with the same finding IDs. New input fields need the versioned-input decision AW-51A already asks for. Existing companions and maps keep their meaning.

**Acceptance.**
- `D2-defect+spec` and `D2-defect+map` become `detected`. `D2-control*` stay `clean`.
- With the requirement alone, `C2a` names the five public connections.
- `C7` reports one conflict for plain checks.
- A map without retired edges behaves as today. An absent prohibition is never reported as satisfied.

**Status.** Built on `gap/prohibited-connections`, as optional additions to the version 1 companion and map. See [prohibitions](../AZWEAVE.md#prohibitions) and [conflicting checks](../AZWEAVE.md#conflicting-checks).

- **Inputs.** A check with `"op": "absent"` on `{"edge": {"src", "dst"}}`, and one with `"op": "none"` on `{"connections": "all"}` with a connection field and one value. `proposal.map.retiredEdges` beside the required edges. A prohibition takes no link to its target, so a satisfied one is never a broken link.
- **Unknown, not clean.** `absent` is unknown while an end it names is not in the diagram. `none` is unknown while no connection declares the value but one declares no recognized value.
- **Conflicts.** One conflict per set of checks that cannot all hold, with both requirements and owners, in `report.conflicts` and blocking as `policy-conflict` without a pack. This is the one result that changes for an existing input: a companion that already held two contradictory plain checks of agreed requirements now shows the conflict and the blocker. A check of a proposed requirement never causes one, so it stays information. `evaluatorVersion` stays 1, as the [board](README.md#status) says until a release has produced baselines.
- **Rows.** Negative `D2-defect+spec` and `D2-defect+map` are `detected` and the controls stay `clean`. Progressive `C2a` and `C7b` are `derived`, and `C2b` moved to `derived` with them, because the violated prohibition is a product message about the connections. `C2f` and `C7a` did not move: naming the other requirement linked to a matched connection, or the component behind a connection in conflict, is an impact path, which is G3. The Canadian residency change also shows two conflicts between the old and the new region checks, which the earlier run returned as separate results.
- **Not built.** `review_design` takes no companion, so these findings reach it only through `evaluate_architecture`, readiness and `prepare_baseline`. Studio shows the findings in Requirements and has no control to add a prohibition by hand: the companion is still edited as a file. A `none` check cannot be scoped to connections between services, so a public entry point keeps it violated.

**Out of scope.** Inferring intent from free text. Network reachability analysis.

## G2

**P0 · Flag an agreed decision the design contradicts.**

**Why.** An agreed `zone-redundant` decision stood beside `redundancy: none` on the same service, and `review_design` reported 0 conflicts (`Q6`). Stating `redundancy: none` under a 99.99% availability goal silenced the redundancy question that an absent field raises (`D5b`). A baseline was approved while a decision and a question pointed at a removed component.

**Scope.** Decisions and goals whose subject and value the source already states. No interpretation of rationale text.

**Design.** Start at [intelligence](../../src/intelligence/intelligence.mjs) (`availability-redundancy` asks only when the field is absent), [records](../../src/core/records.mjs) and [baseline](../../src/core/baseline.mjs).

- Treat an explicit value that cannot meet a declared goal as a finding, not as an answer. `redundancy: none` under an availability goal of 99.9% or more is the first case.
- Let a decision optionally state the field value it settles on its target. When the target's value differs, report the decision as contradicted. A decision without that statement is never guessed at.
- Raise a record whose target no longer exists from a warning to an item approval must acknowledge. List each in the baseline candidate.

**Interface and handoff.** Shared core. The same findings in MCP and Studio Review. Approval still needs an explicit reviewer and now shows what they are accepting. The optional decision field is a language change: go through `src/core/azweave.mjs` and prove older files keep their meaning.

**Acceptance.**
- `D5b-defect` becomes `detected`. `D5b-control` stays `clean`.
- `Q6` becomes `recoverable`: all three contradicted decisions are named.
- A baseline candidate with a dangling target lists it, and approval records that it was acknowledged.

**Out of scope.** Changing a decision's status automatically. That is G3's proposal step and stays the reviewer's choice.

## G3

**P0 · Show which assumptions and decisions a change puts in doubt.** Widens [AW-51B](AW-51-review.md#aw-51b).

**Why.** Across seven changes, no assumption was flagged when the requirement it rested on changed, and no decision was proposed for reopening. In three changes the product pointed at the right decision and left it agreed. In three it pointed at nothing. The only automatic movement found was reopening a question, which returned its decision to proposed.

**Scope.** Impact paths the links already support. A proposal to reopen, never an automatic status change.

**Design.** Start at [traceability](../../src/core/traceability.mjs), [intent impact](../../src/core/intent-impact.mjs) and [semantic diff](../../src/core/semantic-diff.mjs).

- Extend AW-51B's impact paths to assumptions. When a requirement, goal or target that an assumption or decision links to changes, return it as `review again` with the path.
- Return these as a list of proposed reopenings with the reason and the owner. The editor applies each with the existing `record_decision` or `set_intent`.
- Where no link exists, say impact is unknown. Never report "nothing affected".

**Interface and handoff.** MCP first, because the assistant needs the consequence while revising. Studio Review shows the same list. No status changes without an explicit write.

**Acceptance.**
- Columns `d` and `e` become `derived` for the changes with links: `C1`, `C4`, `C5` and `C6`.
- `C2`, `C3` and `C7` return "unknown impact" until links exist.
- The two zero-tolerance invariants still hold: no unrelated record changes and no status moves by itself.

**Out of scope.** Rewriting assumptions. What-if editing ([AW-26](AW-26-what-if.md)).

## G4

**P0 · Stop asking a question the design already answers.**

**Why.** Three review questions fired on the correct control as well as the defect, so they cannot tell the two apart: `managed-sql` with the permission declared, `private-dns` with a private DNS zone linked, and `backup-target` with a geo-replicated secondary in the paired region.

**Scope.** These three rules. Each keeps its cited source.

**Design.** Start at [guidance](../../src/intelligence/guidance.mjs) and [intelligence](../../src/intelligence/intelligence.mjs).

- `managed-sql`: ask only when the connection declares no permission (principal, action and scope) for the identity.
- `private-dns`: ask only when no private DNS zone is linked to the endpoint's network. Check how the catalog identifies a private DNS zone before choosing the match.
- `backup-target`: accept a declared replica in another region as protection, as a backup vault is accepted today.
- When a rule is settled by a declared fact, say which fact, so the reviewer can check it.

**Interface and handoff.** Shared core. Finding IDs unchanged. Rules stay phrased as questions.

**Acceptance.** `D3-control`, `D4-control` and `D6-control` become `clean`. `D3-defect`, `D4-defect` and `D6-defect` stay `detected`.

**Out of scope.** Verifying that the declared role or zone exists in Azure.

## G5

**P1 · Read expiry on evidence for any requirement.** Narrows [AW-51F](AW-51-review.md#aw-51f) to its first step.

**Why.** A security requirement verified by review with an expired report was satisfied and its baseline approved (`D7`). Expiry is read only for recovery-time observations, where it works (`D7c`). Separately, any semantic edit marks every evidence record `mismatched`, so an unrelated budget change put the restore drill in doubt.

**Design.** Start at [evidence](../../src/intelligence/evidence.mjs) and [readiness](../../src/intelligence/readiness.mjs).

- Let review-verified evidence carry a captured date and an expiry. Past expiry, the requirement is `unknown`, never satisfied.
- Decide the digest question explicitly and document it: either evidence binds to the whole design, as today, or to the subjects its requirement links to. Until decided, keep today's behaviour and say in the finding that the design changed, not that the evidence is wrong.

**Acceptance.** `D7-defect+spec` becomes `detected` and approval is refused. `D7-control+spec` stays `clean`. Evidence without dates behaves as today.

**Status.** Built on `gap/reviewed-evidence-expiry`: a record without `measuredMs` is [dated evidence for a review](../AZWEAVE.md#dated-evidence-for-a-review), read by Studio, `evaluate_architecture`, readiness and baselines. The digest question is still open and today's behaviour is kept: evidence binds to the whole design digest, and a `mismatched` reason says that the design changed since the evidence was recorded. `evaluatorVersion` stays 1: no outcome changes for an existing input.

**Out of scope.** New observation kinds. Querying live systems.

## G6

**P1 · Keep what happened between approvals.** Widens [AW-30](AW-30-lifecycle.md).

**Why.** After 20 saved revisions by 4 contributors, the library held one file with no author, time or earlier text. Of 15 reconstruction questions, 3 were lost and 8 partial. The 4 recoverable answers came from files the user kept beside the diagram, which the product neither lists nor opens by name.

**Scope.** Local only. No accounts and no hosted storage.

**Design.** Start at [the store](../../src/server/store.mjs) and AW-30's manifest.

- On each saved revision, append a local record: previous and new revision, time, a caller-supplied contributor label, the tool or Studio action, and a one-line summary. Refused stale writes are recorded as refused.
- Let AW-30's manifest list the companion, baselines, evidence, contract and snapshots for a workload, so a read tool can find them without a path embedded in content.
- Decide retention before building: the record alone, or earlier source text as well. Earlier text makes a revision retrievable and enlarges the private library. This is the owner's decision.
- A contributor label is a typed name, like the baseline reviewer. Show it as unverified.

**Interface and handoff.** Store and MCP read tool first. Studio shows the history later. The record is private content: it does not travel in a Studio link or an export unless selected.

**Acceptance.** `Q12`, `Q13` and `Q14` become `recoverable`. `Q9` becomes `recoverable` only if source retention is chosen. `Q15` becomes `recoverable` through the manifest. An existing library opens unchanged.

**Out of scope.** Real-time collaboration. Identity verification.

**Built in batch 2: the log and one read tool.** See [save history](../AZWEAVE.md#save-history). The owner chose a log only, so no source text is kept and the manifest stays with AW-30.

| Row | Was | Now | Why not `recoverable` |
| --- | --- | --- | --- |
| `Q12` | lost | partial | The contributor label is set once per session in `AZWEAVE_CONTRIBUTOR`. The probe also asks for a write tool argument for the author, and no tool takes one. |
| `Q13` | partial | partial | A time is recorded for every revision. The suite scores a question as partial when one fact depends on what an author wrote, and the decision dates do. |
| `Q14` | lost | partial | The refusal is logged with the tool and the IDs it addressed. Its content is not kept. |
| `Q9` | lost | partial | A side effect: the log lists every revision by hash. No revision can be read back without source retention. |

`Q15` is unchanged and still needs the manifest. Not built: a Studio view of the history, a log in the hosted Studio's browser store, and coalescing of Studio's frequent saves.

## G7

**P1 · Carry a rename into the records that depend on it.**

**Why.** `rename_node` reported three affected requirements and two suggested targets, but the companion is a separate file. Until the suggestions were applied by hand, coverage fell from 4 of 4 to 2 of 4. Against an earlier baseline the rename read as one service removed and another added (`Q4`).

**Design.** Start at [semantic diff](../../src/core/semantic-diff.mjs) and the `rename_node` tool.

- When the caller supplies the companion, return it with the references rewritten, as a proposal to save. Never rewrite a file that was not supplied.
- In a comparison, report a removed and an added component with the same service and label as a probable rename, and say it is inferred. The match must be unique on both sides, as in the source comparison. Fields and connections are not part of it: in the six-month timeline the renamed database later gained `redundancy` and its SQL connection changed, and those read as changes to the renamed component.

**Acceptance.** `Q4` becomes `recoverable`. After a rename with the returned companion, all links resolve. A genuine remove-and-add with another service or label is not called a rename, and neither is an ambiguous match.

**Out of scope.** Renaming across separate diagrams.

## G8

**P1 · Keep answered questions in the Spec Kit context.**

**Why.** The answered question `sql-grants` is in the contract's decisions and absent from the Spec Kit output, while `mapping.json` still lists it as a target of a requirement. A delivery engineer follows a reference to nothing.

**Design.** In [Spec Kit context](../../src/core/spec-kit-context.mjs), only open questions are written. Add answered questions with their answer and the decision they settled, marked as answered and never as instructions. Check every mapping target resolves to something written.

**Acceptance.** Round trip `T6.decisionStatus` no longer lists `sql-grants` as lost. A test asserts that every target in `mapping.json` appears in the context. Open questions stay under "never implementation instructions".

**Out of scope.** Adding connection labels or non-service components to the context. Those losses are recorded in the scorecard and need a use before a spec.

## G9

**P2 · Say what an export leaves out.**

**Why.** Mermaid and compiled D2 carry the picture and none of the decisions, questions, assumptions, requirements or evidence. Neither export says so. Compiled D2 carries the private source comment and presenter note, and cannot be adopted back as AzWeave.

**Design.** In [interchange](../../src/core/interchange.mjs) and the export tools, return counts of what was omitted beside the existing ID map: decisions, questions, assumptions and requirement links. Warn before a compiled D2 export that source comments and presenter notes travel with it.

**Acceptance.** `export_mermaid` on the round-trip fixture reports 5 decisions, 3 questions and 2 assumptions omitted. The loss lists in the baseline are unchanged, because nothing more is carried.

**Out of scope.** Carrying records in Mermaid or D2. A partner who needs them receives the `.azweave` file, the design summary or the contract.
