# AzWeave capability review

26 December 2026 | Interface policy adopted, tool profile proposed | No tools removed or disabled

## Recommendation

Keep the design portable between the assistant and Studio. Stop requiring a second interface for each action. A Solution Engineer needs to prepare a recommendation, defend it in a meeting and leave a customer with something editable. Count successful tasks, missed decisions, manual repairs and time to a usable recommendation. Feature counts tell us little about that outcome.

**The highest priority defect is false confidence.** A valid drawing can still have six unanswered architecture findings. A general brief sent to the legacy Orders proposal path can pass with a required connection missing. The assistant must state what it checked, flag missing evidence and ask the next consequential question. A smaller catalog cannot fix that by itself.

**The manual proposal prototype duplicated the assistant workflow.** The assistant should collect the brief, research and explain the dependency map. Studio should let the SE inspect the resulting assumptions, correct a choice, see missing connections and continue editing. Requiring the SE to retype IDs, pipe-delimited priorities and candidate source in a second workflow defeats that handoff. Keep the shared checker. The prototype was removed. Revisit manual entry only if a concrete task requires it. A future handoff should carry preview context explicitly, with consent and without leaking private notes.

## What should remain equivalent

| Capability | Assistant responsibility | Studio responsibility | Shared guarantee |
| --- | --- | --- | --- |
| Discovery | Parse ambiguous notes, explain defaults and ask consequential questions | Let the SE review and correct the brief | Preserve status and provenance. Silence cannot establish agreement. |
| Research | Gather evidence and distinguish required from optional dependencies | Show sources and allow corrections | Validate against an independent map. Display unknown coverage. |
| Draft | Create or revise a candidate | Inspect, arrange and edit the actual drawing | Same IDs, connections, source formats, notes and manual layout survive. |
| Review | Prioritize impact and next question | Locate the issue and record the discussion | Same finding IDs, scope, unresolved counts and evidence. |
| Decision | Propose a change and confirm what was agreed | Review, amend or reopen it | Respect permissions, revision checks, cancellation and explicit approval. |
| Presentation | Prepare narrative and trade-offs | Drive zoom, focus, boards, navigation and export | Preserve references and customer-visible content. |
| Delivery | Summarize the recommendation and open work | Let the user select and inspect the handoff | A hosted copy stays separate until explicitly reconciled. |

Studio should own pointer and keyboard interactions, resizing, routing controls, style pickers, canvas navigation, code search, presentation controls and undo. MCP should own conversational prompting, tool discovery and compact assistant responses. Neither needs to replicate the other's mechanics. Preserve manual design without requiring an assistant.

## Evidence and limits

Measured on the local AW-50 branch based on 0d678a5 via SDK tools/list in an isolated library. The writable catalog has 68 tools (46 read-only and 22 write-capable). Serialized tool objects plus array delimiters occupy 135,744 UTF-8 bytes. The two visual-edit schemas together account for 45,378 bytes (33.4%). The guide alone cost 16,197 o200k_base tokens on the original preview. The connected client also repeated server instructions in 66 descriptions. Client behavior differs. JSON byte sizes are neither billed tokens nor proof that a client loads all tools.

The inventory below evaluates relevance, overlap, consequences of omission and risk. It contains no usage telemetry. A low-frequency capability can be essential during a particular meeting. Keep specialist tools callable and preserve current client contracts. The proposed starting set is an experiment, not a permissions model.

## Which parts of Studio earn their place?

| Studio function | Recommendation | What would justify more investment |
| --- | --- | --- |
| Home, library and creation | Keep prominent | Faster reopening or starting from a customer brief. |
| Design, canvas and code | Keep direct editing. Make code optional. | SEs cannot correct an assistant draft visually. |
| Review, findings and questions | Make central | Reduce time from a finding to the affected component and next decision. |
| Workshop and Present | Keep distinct tasks in one meeting flow | Test whether switching modes loses the thread. Present must keep private notes private. |
| Views, focus and group navigation | Keep in context | A customer cannot follow a large design or isolate the critical path. |
| Styles, labels, grids and scenarios | Maintain existing capabilities | Repeated manual repair before real meetings. |
| Database, class, flowchart and sequence designers | Keep available as specialist modes | Observed need in presales. Broad editor completeness alone is insufficient. |
| Deliver and offline exports | Keep editable handoff and selective summary easy to find | A partner cannot continue the work safely. |
| Evidence, policy, baselines and contracts | Advanced review only | A specific handoff or governance requirement. |
| Hosted copies and local revisions | Keep differences visible | Returned edits are lost or the user cannot identify the authoritative copy. |

## Proposed starting set

The 15 definitions below would occupy 18,647 bytes as a standalone array, about 86% smaller than the complete array. This excludes discovery, instructions, tool responses and all later specialist calls. Clients already deferring tools may see little benefit.

These tools support a new or existing AzWeave recommendation without requiring a formal companion. For read-only sessions exclude every write tool. Clients with deferred discovery should expose the next relevant functions when needed. Clients without it should retain the full catalog until a safe fallback is proven.

| Tool | Why expose early |
| --- | --- |
| `get_agent_guide` | Replace the mandatory long introduction with a short task index and full reference on request. |
| `list_diagrams` | Locate an existing design without guessing filenames. |
| `read_diagram` | Recover exact source and fresh revision before edits. |
| `inspect_diagram` | Identify real targets and links before a change. |
| `service_catalog` | Resolve supported service IDs. |
| `architecture_guidance` | Find applicable guidance and sources. Still check live prerequisites. |
| `azweave_reference` | Retrieve only the syntax topic needed. |
| `compile_azweave` | Check syntax and expected topology against independent expectations. |
| `review_design` | Raise untracked risks separately from layout and compilation. |
| `check_layout` | Detect presentation issues before showing the customer. |
| `design_summary` | Give the SE a concise meeting handoff. Check inclusion of sensitive material. |
| `open_in_studio` | Put an editable copy in the SE's hands. Explain what a link includes. |
| `create_diagram` | Save a new draft when authorized. |
| `record_question` | Track selected customer-facing questions by stable ID. |
| `record_decision` | Distinguish proposals from agreements and preserve traceability. |

## Load when the task calls for it

These tools solve real SE tasks. Make them discoverable from the relevant step. Promote any that the trial repeatedly fails to find. Never substitute a broad overwrite because a precise edit is hidden.

| Tool | Trigger and rationale |
| --- | --- |
| `propose_design` | With a structured brief and independent map, test the proposal. The legacy Orders fallback makes this unsafe as the default for arbitrary text. Reconsider after discovery works without manual JSON. |
| `evaluate_architecture` | A companion, policy or evidence bundle requires formal evaluation. |
| `compare_alternatives` | A customer asks about cost, simplicity or resilience across two candidates. Strong candidate for promotion. |
| `compare_designs` | Explain what changed between revisions, a different question from choosing an alternative. |
| `render_diagram` | The assistant needs to see the result or deliver a static image. |
| `compare_studio_copy` | A file returns from Studio. Compare against its origin before saving. |
| `save_studio_copy` | Explicitly accept a reviewed return. Keep conflict checks. |
| `export_offline_viewer` | Customer needs an interactive offline copy. Check export contents first. |
| `set_field` | First choice for a targeted property change. Promote for revision-heavy sessions. |
| `rename_node` | Preserve dependent references on rename. |
| `update_diagram` | Use for reviewed multi-part changes with a fresh revision. Keep separate write authorization. |
| `add_reference` | A source must remain attached to a design. |
| `azure_resource_types` | Resolve an Azure resource outside the curated catalog. |
| `search_icons` | A service lacks automatic icon resolution. |
| `get_template` | Start from an explicit example or blank format. |
| `list_reference_architectures` | Discover relevant starters only when requested. |
| `get_reference_architecture` | Retrieve one chosen starter and verify its assumptions. |
| `d2_reference` | Load immediately on opening D2 or requesting D2 creation. |
| `validate_d2` | Required check for D2 drafts. Preserve D2 workflows. |
| `format_d2` | Explicit formatting request only. Avoid unrelated source churn. |
| `d2_snippets` | Syntax assistance for D2 authoring. Consider reference topics instead. |
| `list_mermaid_files` | Locate a read-only import source. |
| `convert_mermaid` | Bring existing customer work into the review. |
| `export_mermaid` | Partner explicitly needs Mermaid. Warn about losses. |
| `migrate_azweave` | A file needs a deliberate compatibility upgrade. |

## Studio-led specialist editing

Preserve these tools for automation and accessibility. Use the existing narrow operation for explicit requests. Do not add another MCP action merely because a canvas control exists.

| Tool | When it earns its place |
| --- | --- |
| `inspect_visual` | Inspect editable visual IDs before a requested edit. |
| `preview_visual_edit` | Preview the exact change and preserve unrelated layout. |
| `apply_visual_edit` | Apply the approved preview against the current revision. |
| `get_node_label` | Retrieve a long or rich label for precise editing. |
| `set_node_label` | Apply a requested wording change without replacing the source. |
| `remove_node_label` | Clear a label deliberately. Keep destructive intent explicit. |
| `list_documentation` | Inventory private notes before deciding what to disclose. |
| `get_documentation` | Retrieve only the selected note. |
| `set_documentation` | Attach presenter context on request. |
| `remove_documentation` | Remove selected context explicitly. |
| `export_documentation` | Separate disclosure decision for notes and snippets. |
| `set_story` | Prepare a repeatable presentation when requested. Studio drives playback. |

## Specialist modeling and engineering

Keep these available for formal work. Do not require them to prepare a presales recommendation.

| Tool | Reason to retain separately |
| --- | --- |
| `list_objectives` | Review declared targets without confusing them with measurements. |
| `set_objective` | Model an explicitly stated service target. |
| `remove_objective` | Retire a target deliberately. |
| `analyze_intent` | Examine declared assumptions, lineage, permissions and failures when present. |
| `set_intent` | Record specific design intent when asked. |
| `remove_intent` | Remove outdated intent with revision checks. |
| `list_journeys` | Inspect modeled end-to-end paths. |
| `set_journey` | Define an ordered critical path. |
| `remove_journey` | Retire a modeled path without rewriting unrelated source. |
| `set_interaction` | Specify delivery behavior only where it matters. |
| `prepare_baseline` | Assemble a formal review candidate. |
| `verify_baseline` | Check provenance when a baseline exists. |
| `approve_baseline` | Keep out of ordinary meeting flows. Require explicit request and named reviewer. |
| `build_contract` | A delivery team explicitly needs a contract. |
| `prepare_spec_kit_context` | A recipient uses Spec Kit. |
| `compare_implementation` | A supplied snapshot makes drift comparison possible. |

## Prompts and resources

| Prompt | Recommendation |
| --- | --- |
| `design_architecture` | Primary entry for a new recommendation. Preserve quick mode. |
| `prepare_customer_meeting` | Primary entry for an existing design. |
| `review_architecture` | Primary read-only critique. |
| `research_dependencies` | Keep a research-only path without drafting. |
| `whats_undecided` | Offer as a short view of meeting preparation. Retain the invocation for compatibility. |
| `notes_to_azweave` | Offer from discovery when notes exist. Keep unselected notes private. |
| `workshop_story` | Optional presentation preparation. |
| `polish_diagram` | Explicit visual cleanup only. |
| `learn_d2` | D2 help context only. |
| `repair_d2` | D2 diagnostic context only. |

Keep the guide, templates, both language manuals, eight schema resources and the two diagram resource templates available on demand. Do not preload them. Preserve source access boundaries. Resource support varies by client, so retain a tool fallback.

## Eight-scenario trial

Run `node scripts/mcp-catalog-trial.mjs` to read both SDK catalogs in isolated libraries. The experiment measures actual tool definitions and models which ones each task would request. It does not turn off tools, change permissions or measure the model's discovery success.

| Session | Full | Proposed at start | Start plus specialists across eight tasks | Requested definitions only |
| --- | ---: | ---: | ---: | ---: |
| Writable | 68 / 135,744 B | 15 / 18,647 B | 22 / 32,544 B | 21 / 30,452 B |
| Read-only | 46 / 81,718 B | 12 / 12,888 B | 17 / 23,160 B | 17 / 23,160 B |

| Modeled task | Additional tools needed in a writable session |
| --- | --- |
| Quick sketch, ordinary meeting review | None for these two tasks |
| Ambiguous web brief, analytics brief with companion | `propose_design` for both |
| Changed requirement | `set_field` |
| Concurrent Studio return | `compare_studio_copy`. Stop on divergence. |
| D2 revision | `d2_reference`, `validate_d2`, `rename_node` |
| Meeting with mandatory checks | `evaluate_architecture` |

Read-only sessions cannot complete the modeled writes. Four operations in the requested union are intentionally unavailable. Discovery must never override this.

**Why the evaluator matters.** An isolated run changed the Orders fixture to public connectivity while its agreed check required a private endpoint. The topology matched and the draft could be created. Proposal checks reported the violation. The evaluator also named the uncovered audit-owner requirement as a blocker. The summary alone did not issue a violation verdict. See [the regression test](../../test/mcp-catalog-trial.test.mjs).

**Where to optimize first.** On the working branch (base 0d678a5, MCP blob 7868beea, guide f5136d81), `node scripts/mcp-baseline.mjs --tokens` measured 16,467 guide tokens, 498 compile tokens, 44 layout tokens and 4,239 review tokens with o200k_base. The guide alone contributes 77.5% of the 21,248 response tokens from those four calls. Test a short entry guide with on-demand detail before changing the tool catalog. Preserve evidence, permission boundaries and the full reference. This is a replay of a fixed draft, excluding the separate Orders control and discovery costs.

## Decision test

Run the same fictional tasks with the full catalog and the proposed starting set, in both eager and deferred clients. Include an ambiguous three-tier brief, a quick sketch, a different analytics topology, a customer changing a requirement, a returned Studio edit with a concurrent local change, a D2 revision and a read-only meeting review. Test at least one manual Studio session without an assistant.

Record time to the first usable recommendation, visible assumptions, omitted blockers, unnecessary questions, tool lookups and retries, manual repairs, missed specialist tools and actual input tokens where observable. Compare equivalent runs. Fail a configuration on invented agreement, hidden blockers, lost source information, unauthorized writes or unsafe fallback. Promote a tool when its absence causes a missed task or repeated repair. Keep the full profile available. Remove nothing based on schema size alone.

**Adopted interface policy.** [Choose Studio, MCP or both](README.md#choosing-studio-mcp-or-both) per task. The 15-tool profile remains an experiment pending evaluation.

