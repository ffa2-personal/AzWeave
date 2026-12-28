# AW-50 agent handoff

**27 December 2026 · In progress · On `main`, workflow validation**

**Comparative rehearsal** · [Protocol, measured controls and scorecard](AW-50-benchmark.md). In all three scripted cases an old graph still matched its stale map after the statement changed. A separately revised map caught all three omissions. Compare the SE-visible explanation next. No external scores yet. A [scripted host comparison](AW-50-benchmark.md#scripted-host-comparison) on 27 December 2026 ran AzWeave, Azure MCP, Eraser and no tools on the web case without an SE. All met the key's mandatory items. AzWeave led on saved records. Eraser's diagram showed more detail and AzWeave's had the cleaner layout. AzWeave trailed on time and cost, and missed a recheck when the change was saved as a new file. Draft [PR 81](https://github.com/ffa2-personal/AzWeave/pull/81) addresses that; it is not on `main`.

**Benchmark weights, 27 December 2026.** The [competitive benchmark](AW-50-benchmark.md#what-the-benchmark-measures) now weights architectural correctness 20, discovery and traceability 20, decisions 15, change impact 15, handoff 15, agent efficiency 10 and visual quality 5, with a presentable gate. The scorer refuses worksheets made with the earlier weights. See the [product direction](../ROADMAP.md#product-direction).

**Wider evaluation, 27 December 2026.** [AW-52](AW-52-evaluation.md) adds five automated suites and fixtures for four live ones on `eval/architecture-benchmark`. Measured: no decision, status or identifier was lost across seven changes and three editable round trips. 3 of 9 seeded defects were missed and 3 of 9 correct controls raised a finding. No assumption was flagged and no decision proposed for reopening in any of seven changes. After a scripted six months, 4 of 15 reconstruction questions were fully recoverable. The scorer silently dropped misspelt product names and ignored model differences; both are fixed. See the [scorecard and ranked gaps](AW-52-results.md) and the [gap specs](AW-52-gaps.md). No live suite, competitor or SE was run. Ask for a usage budget before running suites 1, 2, 5 or 7.

**AW-52 at the end of 27 December 2026.** [PR 82](https://github.com/ffa2-personal/AzWeave/pull/82) holds the evaluation and seven gap fixes (G1, G4 to G9) on `eval/architecture-benchmark`, level with `main`. Build, 925 tests, the browser suite and the `review`, `studio` and `session` parity scenarios passed locally on the merged branch. It waits for its CI run and the owner's decision to merge; `main` blocks a normal merge without administrator bypass, and the branch contains draft PR 79's commits. Not started: [wave B](AW-52-gaps.md#batch-2) (G2 and G3) and the [follow-ups](AW-52-gaps.md#follow-ups-from-the-merged-gaps). Not run: the four live suites, which need a usage budget. The coordinator's worktree is `.claude/worktrees/eval-coordinator`.

**Next task:** have one or two Solution Engineers try this build. Check whether the first question is the one they would ask, whether agreed and proposed choices are clear, and how long preparation takes. The short guide, the `review_design` summary and the shared review priorities are done. The [live rehearsal](AW-50-se-rehearsal.md#live-assistant-rehearsal) covers Claude Code and Codex. Codex was [rerun on 27 December 2026](AW-50-se-rehearsal.md#round-8-codex-again): it kept its own design choices proposed, and after a wording fix [2 of 3 quick sketches](AW-50-se-rehearsal.md#round-9-closing-question-in-quick-sketches) raised the lead customer topic with the remaining count. Ask before using Codex again. Two full rounds used up a five-hour limit. Pause feature expansion while testing this.

## Next session without prior context

Start with the [benchmark runbook](AW-50-benchmark.md#first-run). The local control has already reproduced the map issue. The open question is whether a real assistant and SE notice it when a customer reverses an earlier decision. The control never showed an SE a recommendation. Start with the web change only. Keep the other two scenarios for replication.

- If the map stayed old, record the input revision and the tool response for [AW-51A](AW-51-review.md#aw-51a).
- If the tool found a problem but the assistant omitted it, capture the visible reply separately. Investigate the summary and client before changing the evaluator.
- If both were correct but the SE had to reconstruct the decision in Studio, record which reference or question disappeared for [AW-51C](AW-51-review.md#aw-51c).

Stop after recording one observed outcome and one next action. Do not turn this session into a dashboard, agent integration or release. Keep the existing AW-50 exit criteria.

## Find the right working tree

The implementation, tests and documents are on `main` at `c6d6ea2`, merged on 27 December 2026 in [pull request 68](https://github.com/ffa2-personal/AzWeave/pull/68). MCP preview `1.1.0-preview.4` is the first release that includes them. Solution Engineers can [connect without a clone](../MCP.md#connect-without-a-clone) and use Studio at [azweave.com](https://azweave.com). Earlier previews behave differently. Ask before publishing or deploying again.

Run `git status -sb`, `git worktree list` and `git log -1 --oneline`. Check untracked files as well as the diff. Use the working tree containing this note and the trial scripts. The AW-49 draft is included as a document only. Preserve unrelated work in `concepts/`. Check the [spec board](README.md#status) before taking ownership. The three initial agent reviews are complete.

## Decisions to carry forward

- Prioritize the Azure Solution Engineer's customer conversation. Defer new drawing and modeling features, the standalone dashboard and AW-49 CLI work.
- [Choose the interface per task](README.md#choosing-studio-mcp-or-both). MCP guides discovery, research and revision. Studio supports manual design, inspection and presentation. Share validation and protect handoffs. The duplicated proposal form was removed deliberately. The original Orders starter stays.
- Keep all 69 tools available subject to permissions. The proposed 15-tool starting set is an experiment. Only two of eight modeled paths fit without more discovery. Never make a missing specialist tool a reason to overwrite a file or bypass a read-only session.
- Keep all work local unless directed otherwise. Use fictional examples and isolated temporary `AZWEAVE_DIR` folders. Never use the private library or publish Studio links as test evidence.

## What works and what remains open

| Area | Local evidence | Remaining risk |
| --- | --- | --- |
| [Discovery and review](AW-50-se-rehearsal.md) | Guided and quick prompts exist. General `propose_design` checks web and analytics candidates against independent maps. Missing maps return unknown coverage. | Pass `proposal: {}` explicitly for a general request without a map. Omitting the argument invokes legacy Orders behavior. The assistant supplies and ranks relevant choices. |
| Changed answers | Saving accepts the dependency map and refuses a draft that lacks a required connection. `update_diagram` returns `recheck` when the architecture changes. In 4 of 4 live sessions the assistant showed the change, waited for approval and saved against a rebuilt map. | The assistant writes the map, so a match does not prove the map is right. The map is optional: without one, `coverage` is `unknown` and the SE may not be told. The validator cannot infer a contradiction from free text. |
| Review priorities | `review_design` returns `priorities`: conflicts, the first customer question with its reason, the remaining count, and agreed and proposed decisions. Studio's Findings uses the same order. The `priorities` scenario covers answers, reopening, and confirming then reversing a decision. In Claude Code the lead question and count appeared in 4 of 4 sessions that used AzWeave. | The order is a fixed ranking in `src/intelligence/priorities.mjs`, a judgment to test with SEs. Mandatory companion requirements are not included and still need `evaluate_architecture`. One of three Claude Code quick sketches did not use AzWeave. The summary now returns the closing line in `endReplyWith`. Codex still left it out of one of three quick sketches. |
| Mandatory requirements | A matched draft with `canCreate: true` can violate the SQL path check. The evaluator also identifies an uncovered audit owner. Both blockers led the reply in 9 of 9 live sessions. | One session skipped the evaluator and read the companion itself. Neither a successful compile nor a clean layout shows readiness. |
| [Studio returns](AW-50-handoff-review.md) | Wrong stamped filenames now block replacement even for identical starting revisions in both formats. An empty summary with changed source triggers a warning. | An unstamped revision cannot prove a filename. Source comments travel with links. Temporary choices, maps and companions do not travel automatically. Inspect the destination and contents before sharing. |
| [Catalog and context](AW-50-capability-review.md#eight-scenario-trial) | `get_agent_guide` now returns 1,886 characters instead of 72,461, with topics on request. `review_design` has a summary: all 9 live calls used it, with a median of 1,930 characters against about 23,000 before. | SDK sizes and modeled discovery do not measure billed tokens, actual tool selection or presenter success. The summary is opt-in, so another client may not choose it. Startup instructions (1,964 characters) and descriptions (24,342) exceed the proposed budgets. The product owner accepted these sizes on 26 December 2026, so no trimming is planned. `propose_design` and `compile_azweave` have no short form. Assistants called `propose_design` in 0 of 53 recorded live sessions, so shortening it would save nothing in practice. They compile and review drafts directly. |

## Next rehearsal and pass criteria

Steps 1–4 have run in Claude Code with eager and deferred tools. Codex has run the scripted scenarios twice and one unscripted conversation. The six-finding fixture and Studio verification are now automated. Still untested: the MCP prompt's quick and guided modes, and presenter time.

1. Verify the client uses this checkout's `mcp.mjs` and an isolated library. Record the client, build, access mode, tool discovery mode and whether the prompt was invoked. Keep a separate record of the SE-visible response and tool evidence.
2. Start with the three-tier web brief. Change “only the web server calls the API” to “the browser must call the API directly.” The assistant should withdraw the earlier assumption, refresh the independent map, identify the missing path in the old draft and preserve unrelated answers.
3. Use the synthetic [private endpoint companion](../../examples/Orders%20API%20private.spec.json) and the public-connectivity variation in the [companion test](../../test/mcp-catalog-trial.test.mjs). Require the assistant to surface both the failed check and the uncovered owner. For the six-finding web fixture, record the lead question, consequence and remaining count.
4. Repeat in quick mode and read-only review. Record skipped checks, retries, manual repairs, time to a usable recommendation and any invented agreement. Compare eager and deferred clients when available. Mark anything unobserved as untested.
5. Update this note, the [acceptance checklist](AW-50-guided-mcp.md#acceptance) and the spec board with evidence. Separate reproduced failures, guidance changes and verified behavior. Keep the conversational acceptance items open until actually observed.

## Reproduce the checkpoint

The local build passed and the final automated run, with `main` merged in, passed **765 tests**. An earlier run had one failure: the packaged-server test “a stalled icon download does not hold up the server” went just over its five-second limit. Run alone, that test takes 5–6 seconds on this computer both here and on base `0d678a5`, so it can fail intermittently. `npm run test:browser` and `npm run test:hosted` passed after `main` was merged in. All 13 parity scenarios passed after the last AW-50 Studio change. `priorities` and `review` passed again after the later MCP changes. On Windows run `exports` and `rollback` from PowerShell, because Git Bash’s `tar` rejects drive paths. The review and Studio browser scenarios passed in isolated Chrome during the handoff review. Studio returns used simulated downloads. No live hosted return or timed multi-client presenter trial was verified.

| Command from repository root | Purpose |
| --- | --- |
| `npm run build` then `npm test` | Build and run the complete automated suite |
| `node --test test/mcp-baseline.test.mjs test/mcp-catalog-trial.test.mjs test/open-link.test.mjs` | Check proposals, required tools, mandatory findings and safe returns |
| `node scripts/mcp-rehearsal.mjs <folder outside the repository>` | Run the live conversations. Needs the Claude Code CLI, or Codex with `--client codex`, and uses its account. Name scenarios to run fewer |
| `node scripts/mcp-baseline.mjs` | Replay SDK calls. Optional `--tokens` uses locally resolvable js-tiktoken 1.0.21 with o200k_base |
| `node scripts/mcp-catalog-trial.mjs` | Compare actual tool definitions and modeled task requirements in both permission modes |
| `node scripts/parity/run.mjs priorities review studio` | Exercise the local handoff and manual Studio scenarios. Run `npm run test:browser` for editor changes |

To check for later changes to the main files, compare `git hash-object mcp.mjs docs/AGENT_GUIDE.md src/core/design-proposal.mjs src/core/studio-copy.mjs` with the checkpoint prefixes `c85291ef`, `42ed92bc`, `0535e418` and `3b3aca79`, respectively. Recheck affected results after changes.
