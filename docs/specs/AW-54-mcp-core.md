# AW-54 A core set of MCP tools

**Priority** To be confirmed · **Size** S for steps 1 and 2, M for step 3 · **Depends on** AW-50, AW-53 · **Status** Approved by the owner on 29 December 2026 and built. One pair of [live runs](AW-53-live-runs.md#core-against-all-tools) is done

[Roadmap](../ROADMAP.md) · [Delivery status and shared rules](README.md) · Builds on the [capability review](AW-50-capability-review.md)

## Why

The MCP server is growing faster than the evidence that it helps. It had 68 tools on 26 December 2026 and has 70 three days later. The owner asked what it really needs.

| Measured on 29 December 2026 | Result |
| --- | ---: |
| Tools in a write session | 70 |
| Tools in a read-only session | 48 |
| Tool list in a write session | 144,713 characters |
| Share of the two visual edit tools, `preview_visual_edit` and `apply_visual_edit` | about 31% |

**Size has a cost.**

- Anthropic says tool choice [gets worse beyond 30 to 50 tools](https://platform.claude.com/docs/en/agents-and-tools/tool-use/tool-search-tool).
- VS Code allows [128 tools in one request](https://code.visualstudio.com/docs/copilot/agents/agent-tools). AzWeave takes more than half of them.
- Loading every tool up front used [three to five times the input tokens](AW-50-se-rehearsal.md#second-client-codex) of loading on demand.

**More tools did not make the first design better.** In the [host comparison](AW-50-benchmark.md#scripted-host-comparison), an assistant with no tools met every mandatory item, for $0.16 to $0.18 against $0.60 to $0.69 for AzWeave in its later runs. AzWeave was the only product that kept questions and decisions with the design. That is what the core must protect.

**Limit.** There is no usage telemetry, and the live runs are few, mostly in one client. The groups below are judged by the SE's tasks, not by measured use.

## What an SE needs

| Job | Core tools |
| --- | --- |
| Start and find a design | `get_agent_guide`, `list_diagrams`, `read_diagram`, `inspect_diagram` |
| Choose services and write the source | `service_catalog`, `azure_resource_types`, `architecture_guidance`, `azweave_reference`, `d2_reference` |
| Check it | `check_draft`, `review_design`, `evaluate_architecture` |
| Save and change it | `create_diagram`, `update_diagram`, `set_field`, `rename_node`, `compare_designs` |
| Keep decisions, questions and assumptions | `record_decision`, `record_question`, `set_intent` |
| Show it and hand it over | `design_summary`, `render_diagram`, `open_in_studio`, `compare_studio_copy`, `save_studio_copy` |

That is 25 tools, 17 of them read-only, and 29% of the size before this change. `check_draft` makes it possible: one call covers compiling, review and layout for both formats.

## What can wait until it is needed

| Group | Tools | Size | Judgment |
| --- | ---: | ---: | --- |
| Visual editing and stories | 8 | 36% | Studio does this better. Keep for automation. |
| Baselines, contracts and drift | 7 | 13% | For formal delivery, not a customer meeting. Keep. |
| Journeys, objectives, interactions and intent | 9 | 6% | Specialist modeling. Keep. |
| Attached documentation and references | 6 | 4% | Occasional. Keep. |
| D2, Mermaid, templates and exports | 11 | 7% | Several overlap. Merge candidates below. |
| Proposal checker, alternatives and starters | 4 | 5% | `compare_alternatives` is the first candidate for the core if SEs ask for it. |

## Design

1. **Stop the growth now.** Add a rule to the [shared rules](README.md#rules-for-every-spec): a new capability first tries the guide, a prompt or an existing tool. A new core tool replaces one, and a test fails above 25. AW-53 follows this: it creates a design from a meeting without a new tool.
2. **Shrink the visual tools.** Both carry the same large schema. Give them a short input and check the details on the server, with the same errors. This helps every client, including those that keep the full set.
3. **Start new connections with the core.** Add `--tools=core`. **Connect assistant** and the setup commands use it for new connections, with a choice to include everything. Without the option the server offers all tools, so existing connections keep working as they do today.
   - A core session never works around a missing tool by overwriting a file. The guide names the tool and says how to turn on the full set.
   - `--read-only` works with either set.
   - The guide and prompts must not send a core session to a tool it does not have.

**Merge candidates, only after evidence.** `d2_snippets` into `d2_reference`. `list_mermaid_files` into `list_diagrams`. `propose_design` into `check_draft` and `evaluate_architecture`, once its remaining checks are covered. Each changes a public contract and needs its own compatibility review.

## Result

| Tool list on 29 December 2026 | Before | After |
| --- | ---: | ---: |
| Every tool, write session | 144,713 characters | 107,653 |
| Every tool, read-only | 89,046 characters | 73,524 |
| Core, write session | | 42,827 |
| Core, read-only | | 27,089 |

- **Icons.** `search_icons` is not in the core. `service_catalog` returns the icon when a product has no profile, so a core session can still find it.
- **Prompts.** The core offers six of the ten prompts. `learn_d2`, `repair_d2`, `workshop_story` and `polish_diagram` need specialist tools.
- **Claude Code plugin.** It keeps every tool, because its commands use specialist ones.
- **Tool descriptions.** Five core descriptions still mention a specialist tool. `toolNote` in `get_agent_guide` says what to use instead.

## Alternatives

| Alternative | Why not now |
| --- | --- |
| Delete the specialist tools | Breaks existing sessions and formal delivery work, with no usage evidence |
| One general tool that runs any specialist tool by name | Keeps everything reachable, but a client could no longer ask for approval per tool or tell a read from a write |
| Do nothing and rely on clients that load tools on demand | Works in some clients. Others load everything, and the list keeps growing |

## Files

[mcp.mjs](../../mcp.mjs), [visual-schema.mjs](../../src/core/visual-schema.mjs), [assistant-setup.mjs](../../src/server/assistant-setup.mjs), `src/editor/panels.js`, `scripts/mcp-package/`, [agent guide](../AGENT_GUIDE.md), [MCP reference](../MCP.md), `scripts/parity/tools.json` and [the catalog trial](../../scripts/mcp-catalog-trial.mjs).

## Interface and handoff

- **Task and decision.** The SE connects an assistant and prepares a design. MCP, plus one choice in Studio's existing connection panel.
- **State and safety.** No change to files, permissions or revision checks. A smaller set is a starting point, not a security boundary.
- **Proof.** The same SE tasks finish with the core and with the full set. The failure to catch is an assistant that overwrites a file because a precise tool is hidden.

## Acceptance

1. `--tools=core` lists exactly the 25 tools, and 17 with `--read-only`. No option lists the full set.
2. A test fails if the core exceeds 25 tools, or if the short guide, `notes_to_azweave` or `prepare_customer_meeting` names a tool that is missing from it.
3. Each visual edit accepted today is accepted with the shorter input, and each one refused today is still refused.
4. New connections from Studio use the core. An existing connection is not changed.
5. **Live.** Run the [capability review tasks](AW-50-capability-review.md#decision-test) and the AW-53 meetings with both sets. The core finds the same blockers and questions, with fewer input tokens. Promote a tool when its absence causes a missed task. Live runs need an approved budget.

## Out of scope

Removing tools, usage telemetry, a separate MCP server per group and the [CLI](AW-49-cli.md).
