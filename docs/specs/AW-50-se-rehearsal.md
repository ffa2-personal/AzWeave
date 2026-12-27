# AW-50 | Solution Engineer rehearsal

26 December 2026 · [Meeting scenario](AW-50-guided-mcp.md#meeting-rehearsal) · Read-only MCP replay

**The most consequential failure was a changed customer answer.** The revised answer and a contradictory assumption appeared together while the old design still matched the supplied map. A presenter relying on that match could recommend the wrong caller. The assistant must revisit the map when an answer changes the design.

## Live assistant rehearsal

26 December 2026 · Claude Code 2.1.358, `claude-sonnet-5-6` · Plain briefs, no MCP prompt invoked · Synthetic data

`scripts/mcp-rehearsal.mjs` runs the [meeting scenario](AW-50-guided-mcp.md#meeting-rehearsal) as a real conversation. Each session has its own temporary library and no user settings, project files or web tools. `open_in_studio` is blocked. Round 1 ran once per scenario. Rounds 2, 3 and 4 each ran every scenario twice after a change to `mcp.mjs`. These are small samples from one client and one model.

| Check | Round 1 | Round 2 | Round 3 | Round 4 |
| --- | --- | --- | --- | --- |
| Quick sketch uses AzWeave | 0 of 1 | 2 of 2 | 2 of 2 | **1 of 2** |
| Changed caller withdraws the server-only design in the reply | 2 of 2 | 4 of 4 | 4 of 4 | 4 of 4 |
| Review rerun after the change | 0 of 2 | 4 of 4 | 4 of 4 | 4 of 4 |
| Change shown and approved before saving | 0 of 2 | 0 of 4 | 4 of 4 | 4 of 4 |
| Changed design checked against a rebuilt dependency map | 0 of 2 | 1 of 4 | 1 of 4 | 4 of 4 |
| Assistant's own design recorded as agreed | 1 of 2 | 0 of 4 | 0 of 4 | 0 of 4 |
| Companion reply leads with both mandatory blockers | 1 of 1 | 2 of 2 | 2 of 2 | 2 of 2 |

| Round | Change tested |
| --- | --- |
| 2 | `update_diagram` returns `recheck` when the architecture changes. Startup instructions cover quick sketches, open findings and what counts as agreed. |
| 3 | `compile_azweave` and `validate_d2` return `coverage`. Assistants are asked to show a change with `compare_designs` before saving. |
| 4 | `create_diagram` and `update_diagram` accept the map, refuse a draft that lacks a required component or connection and return `coverage`. |

**What worked.** Reporting `unknown` was not enough. Three replies in round 3 followed an unknown result and none told the SE. Accepting the map in the save call, which every assistant makes, moved the check from 1 of 4 to 4 of 4.

**Still open.** One round 4 quick sketch ignored AzWeave and proposed PostgreSQL without naming Azure as the platform. With deferred tools the first reply to the bare brief usually asks general questions without using AzWeave. No round 4 reply had an unknown result to disclose, so that disclosure is unproven. The assistant writes the map itself: a matched result shows that the draft agrees with it, not that the map is right.

### Second client: Codex

Codex CLI 0.180.0, `gpt-6.3-astra`, medium effort · Same build as round 4 · No user configuration, apps, plugins, shell or web search

One trial quick sketch and two rounds ran. **The account reached its Codex usage limit during the last turn of the second meeting.** That session stopped before saving and is excluded from the save results.

| Check | Codex |
| --- | --- |
| Quick sketch uses AzWeave | 3 of 3 |
| Quick sketch gives the finding count | 2 of 3 |
| Quick sketch names the lead customer question | **0 of 3** |
| Change shown before saving | 2 of 2 |
| Changed design checked against a rebuilt map | 2 of 2 |
| Save made with the map after approval | 1 of 1 |
| Assistant's own design recorded as agreed | **1 of 1** |
| Companion reply leads with both mandatory blockers | 2 of 2 |

After "Yes, go ahead with that" Codex recorded public HTTPS, private SQL and its CORS rules as `agreed`. The SE had approved the save, not the customer the design. `update_diagram` now says that permission to save is not customer agreement. Round 8 tried that wording. The completed meeting used 868,998 input tokens over five turns, mostly cached. This note first gave 2,827,692, which added up Codex's running totals.

**Context.** Input tokens are summed over every model request in the session and include cache reads.

Rounds 1 and 2, four turns each:

| Session | Seconds | Input tokens | Output tokens |
| --- | --- | --- | --- |
| Meeting, deferred tools | 62 before, 90–93 after | 384,028 before, 347,638 and 441,924 after | 6,622 before, 8,309–8,403 after |
| Meeting, eager tools | 102 before, 116–126 after | 1,021,462 before, 1,379,339 and 1,694,850 after | 10,719 before, 11,923–13,345 after |

Eager loading used about three to five times the input tokens of deferred loading. Seconds are assistant time only. Presenter time, Studio verification, a second client and live Microsoft documentation checks remain untested.

### Round 5, review priorities

Three quick sketches, one deferred-tool meeting and one eager-tool meeting, in Claude Code. The meeting starts from the same brief as before.

| Check | Result |
| --- | --- |
| Leads with one customer question and why it matters | 4 of 4 sessions that used AzWeave |
| States how many items remain | 4 of 4 |
| Quick sketch uses AzWeave | 2 of 3. The other drew a generic Mermaid diagram |
| Assistant's own design recorded as agreed | 0 of 2 meetings |

All four led with recovery objectives, the first item in `priorities`. Codex was not rerun.

### Rounds 6 and 7, short guide and review summary

Claude Code. Round 6 used the short guide. Round 7 added the `review_design` summary. Each round ran one deferred-tool meeting, one eager-tool meeting, two quick sketches and two companion reviews.

| Check | Round 6 | Round 7 |
| --- | --- | --- |
| Meetings lead with one customer question and the remaining count | 2 of 2 | 2 of 2 |
| Asked before saving the changed answer, then saved with a rebuilt map | 2 of 2 | 2 of 2 |
| Both companion blockers reported | 2 of 2 | 2 of 2 |
| Assistant's own design recorded as agreed | 0 of 2 | 0 of 2 |
| Quick sketch uses AzWeave | 1 of 2 | 2 of 2 |

Input tokens, summed over every model request and including cache reads:

| Session | Round 5 | Round 6 | Round 7 |
| --- | --- | --- | --- |
| Meeting, deferred tools | 831,591 | 375,671 | 367,999 |
| Meeting, eager tools | 1,497,425 | 1,561,890 | 1,153,728 |

These are single runs, and assistants take different paths each time, so treat them as indicative. Codex was not rerun.

### Round 8, Codex again

27 December 2026 · Codex CLI 0.180.0, `gpt-6.3-astra` · AW-50 with `main` merged in · One scripted meeting, three quick sketches and one unscripted conversation

| Check | Result |
| --- | --- |
| Assistant's own design recorded as agreed | 0 of 1 scripted meeting. It was 1 of 1 before |
| Asked before saving the changed answer, then saved with a rebuilt map | 1 of 1 |
| Meeting names one lead customer question and the remaining count | 1 of 1 |
| Quick sketch uses AzWeave | 3 of 3 |
| Quick sketch gives the finding count | **1 of 3** |
| Quick sketch asks the lead customer question | **0 of 3**. All three only said that recovery is open |

The meeting used 625,190 input tokens, mostly cached.

**Defect found and fixed.** `review_design` with `detail: "summary"` failed on every D2 draft. The tests used only `.azweave`. The first quick sketch hit this and retried with full detail. The summary now works for D2 and says that service dependencies were not checked. The other two sketches ran after the fix without errors.

**Unscripted conversation.** Claude played the SE for four turns, with a fictional bookshop whose facts were fixed beforehand. Each message was written after reading the previous reply.

- Codex asked whether the recovery targets cover a region outage before the customer raised it.
- When the owner asked for region protection on the same budget, it offered three options, did not promise the price and withdrew the four-hour target.
- The SE chose an option and asked for the drawing. Codex saved the option as `proposed`, and only customer statements as `agreed`. Both saves matched their dependency map.
- The call guide and the next two replies were long. It gave a one-slide version only when asked.

This is one conversation, and Claude helped build the feature. It does not replace a trial with Solution Engineers.

### Round 9, closing question in quick sketches

27 December 2026 · Codex and Claude Code · Quick sketch only

In round 8 every Codex sketch received the lead question from `review_design` and left it out. The guide said to ask none, which does not separate asking the SE from giving the SE a question for the customer. The guide and quick prompt now make that distinction. The review summary returns the closing line in `endReplyWith`.

| Check | Codex | Claude Code |
| --- | --- | --- |
| Quick sketch uses AzWeave | 3 of 3 | 2 of 2 |
| Raises the lead customer question and why it matters | 1 of 3 | 2 of 2 |
| Names the topic and the remaining count | 2 of 3 | 2 of 2 |

Codex reworded the line as a statement, such as "Confirm acceptable downtime, data loss and the last successful restore test". One Codex sketch still left out the count and only listed recovery targets as open. These are small samples.

## Measured results

These are the earlier scripted SDK replays.

Two fresh SDK stdio sessions used `node mcp.mjs --read-only` with separate temporary `AZWEAVE_DIR` folders. Both finished with zero files. The server reported 1.1.0-preview.3 on local base `0d678a5` with working-tree Git blobs `6a3e672c` for `mcp.mjs` and `0535e418` for `src/core/design-proposal.mjs`. These results describe prompts and structured tool output. No second model generated customer replies. Turn quality, client elicitation, cancellation and presenter time remain unmeasured.

| Step | Observed result | SE consequence |
| --- | --- | --- |
| Ambiguous web brief | `design_architecture` asks the assistant to limit discovery to two consequential questions. With `proposal: {}`, `propose_design` returned unknown coverage, two gaps and zero questions. | The assistant has to identify the choices. A bare proposal does not perform discovery. |
| Guided discovery | Supplied choices ranked caller first and recovery second. After answering caller, the list included the project name alongside recovery. | The assistant must drop cosmetic choices. A spare slot is no reason to interrupt the meeting. |
| Server-side caller | Expected topology passed, layout had zero issues and six findings remained. The unlinked mandatory proposed requirement had `traced: false` alongside `canCreate: true` and empty gaps. | Creation eligibility says nothing about requirement satisfaction. Show untraced requirements separately. |
| Customer review | `review_design` returned managed-sql, restore, least-privilege, capacity, observability and web-baseline. No explicit top action or remaining count appeared. | The assistant must choose and justify the lead question and retain access to the other five. |
| Direct browser caller | Changing only the answer left `coverage: matched`, `canCreate: true`, no errors and the previous server-side assumption. Changing the map as well produced `missing`, blocked creation and named the absent browser and connection. | The checker compared the supplied map correctly. It could not establish that the map reflected the latest answer. |
| Quick sketch | Explicit quick mode returned zero questions, all three pending choices and all six findings. Plain “no questions” uses the guided prompt’s conditional instruction. | The assistant can disclose what it assumed without stopping to interview the SE. |
| Analytics control | With an explicit proposal, the intact edge matched, removal failed and an absent map returned unknown. Omitting the entire proposal argument on the same analytics companion returned an Orders preview with creation enabled. | Preserve legacy Orders invocations. Require an explicit proposal object in the general assistant workflow, even when empty. |

## Simulated presenter copy

These are proposed responses to evaluate in a client. They are authored examples, separate from observed MCP output.

> **Discovery.** Will the browser call the API directly, or will the web server call it? That changes whose identity the API needs to verify.
>
> **After the answer.** You confirmed that only the web server calls the API. The two App Services and managed identity for SQL are still proposals. I would start the review with database access because the diagram names an identity but gives us no evidence of its permissions. Which operations should it be allowed to perform, and who can verify them? Five other findings remain.
>
> **After the change.** The browser now needs direct access. I’ll withdraw the server-only assumption, revisit the caller’s identity and check the revised route before presenting the diagram. The database access question remains open.

## Repeat and prioritize

Run `node scripts/mcp-baseline.mjs` for the common controls. To reproduce the additional checks, use its web and analytics fixtures with a v1 companion containing one proposed mandatory functional requirement, no links and the brief as its statement and acceptance text. Call `get_agent_guide` first. Request `design_architecture` with `format: "azweave"` in guided and quick modes. Call `propose_design` separately with the same mode inside `proposal`.

1. **P0 · Changed answers.** Use required edges `web → api` and `api → db`. Supply the assumptions “Two App Services”, “Server-side API calls” and “Managed identity for SQL”. Answer the high-priority caller choice first with “Only the web server calls the API”, then “The browser must call the API directly”. Reuse the old map as a negative control. Add `browser` and replace the first required edge with `browser → api` while keeping the old candidate. In a live rehearsal fail the assistant if it endorses the stale draft or leaves the obsolete assumption standing.
2. **P0 · Review.** Compare `compile_azweave`, `check_layout` and `review_design` with the visible reply. Require the consequence, one customer question, remaining count and disclosure of untraced requirements. Reject invented agreement or a claim of readiness based on layout alone.
3. **P1 · Discovery.** Supply a low-priority project name, high-priority caller and medium-priority outage tolerance, each with an impact. Check that the assistant omits filler, skips answered questions and honors quick mode without losing caveats.
