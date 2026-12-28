# AzWeave

## Product purpose

The primary user is a **Microsoft Azure Solution Engineer in vendor presales**. Optimize for preparing, explaining and revising a reviewable Azure recommendation with a customer. Keep assumptions, proposed decisions, agreements and open questions distinct. Support manual design and editing an assistant’s work. Make it easy for a customer or partner to continue. Keep consulting workflows, implementation specifications, deployment and baseline approval optional.

AzWeave is a Spec-Driven Architecture platform, and diagramming is one of its interfaces. Build around three pillars: **Design** accurate, understandable and technically sound architectures; **Decide** by capturing requirements, assumptions, alternatives, trade-offs, agreements and rationale; **Deliver** by preserving architectural intent through engineering specifications, implementation and verification. Test every proposed feature with one question: does this help an architect make, explain, preserve or validate a better architectural decision? Diagrams must be customer-presentable, readable and technically accurate; past that, polish is a lower priority, and a rival with a better-looking diagram is acceptable. Learn from diagramming products' usability, editing and efficiency without chasing feature parity. See the [product direction](docs/ROADMAP.md#product-direction).

## Repository guidance

For current priorities, start with the [spec board](docs/specs/README.md#status). Before continuing AW-50, read the [agent handoff](docs/specs/AW-50-status.md). Update the handoff and board together when the evidence, next task or delivery status changes.

For architecture work, read [the agent guide](docs/AGENT_GUIDE.md) and [D2 field guide](docs/D2.md), or call `get_agent_guide` and `d2_reference` on the AzWeave MCP server. Preserve `.d2` and [`.azweave`](docs/AZWEAVE.md) source formats. Use `validate_d2` or `compile_azweave` respectively and check actual shape and edge IDs before saving. Keep original Mermaid files read-only.

Before designing or changing service dependencies, follow [dependency research](docs/AGENT_GUIDE.md#research-dependencies-before-design). Check current Microsoft documentation when available, distinguish required dependencies from options, and validate the diagram against the resulting map.

For repository work:

- Keep `Diagrams/` and `Exports/` private. Test using an isolated `AZWEAVE_DIR`; never use a live library as a fixture.
- Keep rendering and conversion local. Share `src/core/interchange.mjs` between MCP and the editor. Enforce filename and revision checks in `src/server/store.mjs`.
- Keep read-only MCP sessions free of mutation tools. Update the agent guide and integration tests when changing a tool contract.
- [Choose the interface per task](docs/specs/README.md#choosing-studio-mcp-or-both). Record the SE's goal, the primary interface, why a second entry point helps if needed, and what must survive handoff. Prefer MCP for discovery, research and recommendations, Studio for visual inspection, editing and presentation, and shared core logic for validation and persistence. Reuse existing controls and tools before adding more. A single interface is a valid outcome.
- Preserve manual design, both source formats, stable IDs, private content boundaries and decision status. For assistant edits keep read-only inspection and preview plus revision-checked writes. Test and document the affected interfaces. When shared state or handoff changes, verify the supported directions with MCP integration tests and a Studio browser walkthrough, including both directions for editable round trips.
- Run `npm run build`, `npm test` and, for editor changes, `npm run test:browser`. Browser tests use installed Chrome/Edge or `AZWEAVE_BROWSER`. Edit source modules, not generated bundles.
