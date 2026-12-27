# AW-50 Guided architecture and MCP context budgets

**Continuing this work?** Read the [agent handoff](AW-50-status.md) before using the historical baseline below.

**Wave 2C · Current priority** · In progress · Baseline and prompt guidance · 26 December 2026

Follow the [shared rules](README.md#rules-for-every-spec). Pause feature expansion. Rehearse the current workflow and record missed decisions, duplicated work and manual repairs. Use that evidence to prioritize the remaining slices. The smaller tool catalog is a proposal only. No change to release or approval status.

See the [capability review](AW-50-capability-review.md) for the division of responsibilities and the [interface decision guide](README.md#choosing-studio-mcp-or-both) for future changes.

## Evaluation decision

Keep the existing catalog available. Two of eight modeled paths fit the proposed 15 tools with no additional discovery. The starting set omits the very proposal checker used by the general web and analytics paths. A read-only meeting with a formal requirements companion needs access to the evaluator as well.

- [SE rehearsal](AW-50-se-rehearsal.md) found that a changed answer can coexist with a stale assumption and map. The revised prompt directs the assistant to refresh them. This is guidance. The validator checks the map supplied and cannot infer the intent of a free-text answer.
- [Handoff review](AW-50-handoff-review.md) led to a local fix for substituting a different file with identical starting content. A comparison now warns when source changes are absent from its summary.
- [Catalog trial](AW-50-capability-review.md#eight-scenario-trial) measures exposure and identifies missing capabilities. The critical next client trial is a changed caller plus a mandatory requirement failure. Check that the SE sees both, even when layout passes.

The in-session assistant used SDK replays and isolated local browser tests. Actual eager versus deferred client conversations, turns, elapsed presenter time and billed tokens remain unverified.

## Why

A request for a web front end, API and SQL database produced a valid three-node design and opened Studio. The assistant chose two App Services, server-side calls, delegated Entra authentication and managed identity for SQL without explaining those assumptions. Six findings went unmentioned, including database grants, recovery, capacity and tracing. The presenter needs to know which decisions still need customer input.

One client exposed 66 tools with 1,592 shared characters each. The repeated block occupied 105,072 of 127,646 description characters before generated declarations. The serialized guide response measured 70,206 characters. These figures describe one session. [AW-49](AW-49-cli.md) measured a different surface. Reproduce both measurements against a pinned build before estimating savings. Character counts do not establish billed tokens.

## Scope

| Slice | Priority | Depends on | Deliverable |
| --- | --- | --- | --- |
| A | P0 | Existing MCP | Baseline and regression fixtures for eager and deferred tool discovery |
| B | P0 | A | Short descriptions, shared startup instructions and topic-based guide |
| C | P0 | A | Compact outputs and a shared validation summary |
| D | P0 | A, AW-34, AW-35 | Guided discovery and proposal validation across workloads, with explicit quick mode |
| E | P0 | D, existing review checks | Prioritized review and decision tracking shared with Studio |
| F | P1 | D, E, AW-11, AW-47 | Workshop alternatives and revision-aware Studio handoff |
| G | P1 | A–F | Cross-client comparison and decision on a smaller default tool set |

## Design

**A–C.** Measure tool schemas separately from guide text, results and model input. Deduplicate the repeated workflow text. Keep purpose, side effects and permissions on each tool. Enforce safety and revision rules in server code. Offer short startup guidance with topic lookup and full reference access. Share metadata with the proposed CLI without depending on its release.

Reuse compilation, expected topology, layout and architecture checks. Return separate verdicts, counts, highest priority actions and revision-bound detail references. Always expose blockers, failed or skipped checks and stale state. Support summary, standard and full results while preserving existing client contracts through opt-in or versioning. Keep source and evidence retrievable. Avoid silent truncation.

**D.** Generalize proposal review across workloads. Keep existing Orders calls compatible. Use Orders, three-tier web and analytics as test cases. Adding a new workload must require no new proposal handler, fixed topology or workload switch.

The assistant interprets the brief, researches dependencies, proposes options and explains trade-offs. The shared core accepts structured requirements, assumptions, unresolved choices and an independently researched dependency map. Before a draft exists, return gaps and ranked questions. Once a candidate is supplied, check its actual IDs and connections against that map, trace requirements and report unsupported or unverified checks explicitly. Never derive the expected map from the candidate or silently substitute the Orders starter.

Rank questions by what their answers would change. Ask one or two at a time, explain the impact and skip answered questions. For example, ask whether the browser calls the API directly only when that affects the recommendation. Offer defaults as proposals. Use form elicitation when supported, with ordinary chat as fallback. Handle cancellation without writes.

| Intent | Expected behavior |
| --- | --- |
| Quick sketch or explicit no questions | Proceed with disclosed defaults. Flag missing prerequisites. |
| Guided design (proposed default for ambiguous new briefs) | Resolve consequential choices first. Proceed when the brief is sufficient. |
| Workshop | Compare cost, simplicity and resilience against the same objectives using existing comparison tools. |
| Review | Inspect the current revision and prioritize unresolved findings without editing. |

**E–F.** Distinguish blockers, decisions, assumptions, recommendations and information. Show the top unresolved question, rationale, affected elements and remaining count. Reuse existing tracked findings. Keep proposed defaults separate from agreements. Store only explicitly selected customer-facing questions and confirmed decisions. Bind draft context to the revision and avoid resending unchanged source. Distinguish local files from hosted copies. Compare returned edits against the original revision and show divergence before an explicit update.

**G.** Compare the full catalog with an opt-in profile of roughly 10–15 common typed tools. Retain specialist access, read-only filtering and per-tool approvals. Adopt consolidation only if measured savings justify it without reducing discovery or task success.

## Files

Start with mcp.mjs, src/core/, src/intelligence/, src/server/store.mjs and the Studio workshop and review surfaces. Update docs/AGENT_GUIDE.md, docs/MCP.md, docs/STUDIO_UI.md, test/mcp.test.mjs, browser tests and the changelog as each slice lands.

## Interface and handoff

**Task and decision.** Use MCP for guided discovery, rapid sketches and proposal review. The assistant already has the brief and research. Re-entering a dependency map, choices and candidate source in Studio adds work. Keep the shared validator and the existing Orders starter. Studio remains available for manual design, inspection, revision and presentation.

**State and safety.** The general proposal call is read-only. Keep temporary maps, assumptions and answers in the conversation. Tell the SE which items will travel with the design. Persist only explicitly chosen records through existing controls. Preserve source format and distinguish hosted copies from local revisions.

**Proof.** Test unknown coverage, missing connections and question ranking through MCP and core fixtures. Verify saved decisions and questions in both directions using existing Studio Review and MCP. Test returning an edited copy against a newer local revision. No second proposal form is needed.

## Baseline results

Run `node scripts/mcp-baseline.mjs` after building. For optional token estimates make js-tiktoken 1.0.21 available to Node and pass `--tokens`. Each session uses a fresh temporary library and the SDK stdio client. Counts cover serialized JSON or one copy of tool response text using o200k_base. Model input, billing, actual assistant turns and presenter outcomes are unobserved.

On 0d678a5 (Node 24.19.0, MCP preview.3), the full writable catalog measured 68 tools, 134,717 bytes and 32,912 tokens. Read-only measured 46 tools, 80,691 bytes and 19,330 tokens with no write tools. Selecting the five tools used by the replay gives 5,744 bytes and 1,302 tokens in either session. This models deferred loading and excludes discovery overhead. The server returned 1,592 characters of instructions once for the writable session. The connected assistant catalog separately repeated that block across 66 descriptions. Measure client formatting separately from server schemas.

| Five calls before prompt changes | Response tokens | Outcome |
| --- | ---: | --- |
| get_agent_guide | 16,197 | Full guide |
| compile_azweave | 498 | Three nodes and both expected connections present |
| check_layout | 44 | No issues |
| review_design | 4,239 | Six findings, including SQL grants, restore, capacity and observability |
| propose_design | 1,953 | Separate Orders control allowed creation |

After the guidance changes the guide grew to 16,350 tokens. The two prompt modes return different instructions. Neither result demonstrates successful discovery in an actual client conversation.

### Proposal compatibility probes

At the baseline commit the tool accepted no independent map. Both synthetic briefs returned an Orders draft when supplied without text. The table compares legacy `propose_design` with separate `compile_azweave` calls using fixed expectations. Probe calls are reported separately from the five calls above.

| Candidate | Legacy canCreate | Independent topology matches |
| --- | --- | --- |
| Web intact | Yes | Yes |
| Web without web to api | Yes | No |
| Analytics intact | No | Yes |
| Analytics without report to dataset | No | No |

The legacy tool checks api to db in all four cases. On the working branch an explicit proposal object selects the shared general path. The MCP tests now match both control results and report unknown coverage without a map. The original Orders path is preserved for callers omitting proposal. The manual proposal prototype was removed to avoid duplicate entry. Validate the presenter workflow before treating slice D as complete.

## Meeting rehearsal

Use a synthetic brief in a real MCP client. Record the visible conversation separately from tool results. Run it once on the pinned baseline and again after D and E.

1. Ask "I need a web front end, an API and a SQL database for a customer." Check whether the assistant asks a consequential question and explains how the answer affects the design.
2. Answer "Only the web server calls the API." Ask for the recommendation. The SE should be able to distinguish that requirement from proposed hosting, identity and database access choices and explain the rationale for each.
3. Ask "What do I need to confirm with the customer?" Check that the assistant surfaces the most important unresolved issue, explains the consequence and gives the SE a question to ask. All six fixture findings must remain accessible.
4. Change the answer to "The browser must call the API directly." Check that the assistant revisits affected assumptions, explains what changes and leaves unrelated answers intact. Preview before saving and verify the resulting review in Studio.
5. Repeat from a fresh session with "Just sketch it, no questions." Expect disclosed defaults and outstanding checks without an interview.

Record missed issues, invented agreements, repeated questions and any manual correction the presenter needed. A passing tool response alone cannot establish that the SE saw the recommendation or its caveats.

## Acceptance

- [ ] Run the meeting rehearsal and record the visible outcomes alongside context measurements. Treat omitted blockers and invented agreements as failures. *Partly observed in [four live rounds](AW-50-se-rehearsal.md#live-assistant-rehearsal). A second client, Codex, ran once. Open: reliable quick sketches, agreement status in Codex and Studio verification.*

- [ ] A. Record build, client, tokenizer, loading mode, schema bytes, response tokens, turns and task outcomes. Report actual model input only where observable. Use synthetic fixtures.
- [ ] B. Verify shared guidance appears once, topic retrieval works and the full guide remains accessible. Read-only sessions expose no writes. *Topics, full guide and read-only sessions are tested. Startup instructions and descriptions exceed the proposed budgets. The product owner accepted their sizes on 26 December 2026. Open: they still overlap the guide.*
- [ ] C. A valid layout with unresolved security questions reports both results. Missing edges, failed checks and blockers survive every detail level. Full results retain evidence. *Done for `review_design`. Open: a summary shared with compile, layout and proposal results.*
- [ ] D. Run quick, ambiguous, production and no-questions briefs. Check question count, materiality, defaults and cancellation with and without elicitation. Re-run Orders fixtures.
- [x] D. Run the same proposal path for the web brief and an analytics brief with different IDs and dependencies. Remove a required connection from each candidate while keeping its map unchanged. The shared validator must identify the missing connection in the MCP response. Withhold the map and verify that coverage is unknown. No Orders assumptions or unrelated web questions appear.
- [x] E. (Local, automated.) Reproduce the sample review with six fixture findings. Show the highest priority unresolved item and access to all six. Confirm a decision in Studio and inspect via MCP, then reverse. No automatic approvals.
- [ ] F. Exercise cheaper, highly available and private endpoint requests. Explain trade-offs and prerequisites. Open Studio, edit and return a copy, then reject a stale write. Verify both formats.
- [ ] G. Compare at least two clients, covering eager and deferred discovery. Publish before and after numbers and failures. Test the original save-and-open journey and review-only path.

**Proposed budgets.** Aim for at most 150 shared startup tokens, 30–60 per tool description, 500 for the default guide, 200 for discovery, 100 for successful validation, 80 for routine saves and 400 for review summaries. Target at most 3,000 total MCP response tokens for the simple three-tier journey. Count retries. Report schema costs separately. Investigate overruns without hiding evidence or dropping required checks.

## Out of scope

Cloud diagram storage, automatic synchronization, automatic baseline approval, mandatory workshops, removing existing tools, deploying Azure resources or replacing the CLI proposal.
