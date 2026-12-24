# AzWeave

## Product purpose

The primary user is a **Microsoft Azure Solution Engineer in vendor presales**. Optimize for preparing, explaining and revising a reviewable Azure recommendation with a customer. Keep assumptions, proposed decisions, agreements and open questions distinct. Support manual design and editing an assistant’s work. Make it easy for a customer or partner to continue. Keep consulting workflows, implementation specifications, deployment and baseline approval optional.

## Repository guidance

For architecture work, read [the agent guide](docs/AGENT_GUIDE.md) and [D2 field guide](docs/D2.md), or call `get_agent_guide` and `d2_reference` on the AzWeave MCP server. Preserve `.d2` and [`.azweave`](docs/AZWEAVE.md) source formats. Use `validate_d2` or `compile_azweave` respectively and check actual shape and edge IDs before saving. Keep original Mermaid files read-only.

Before designing or changing service dependencies, follow [dependency research](docs/AGENT_GUIDE.md#research-dependencies-before-design). Check current Microsoft documentation when available, distinguish required dependencies from options, and validate the diagram against the resulting map.

For repository work:

- Keep `Diagrams/` and `Exports/` private. Test using an isolated `AZWEAVE_DIR`; never use a live library as a fixture.
- Keep rendering and conversion local. Share `src/core/interchange.mjs` between MCP and the editor. Enforce filename and revision checks in `src/server/store.mjs`.
- Keep read-only MCP sessions free of mutation tools. Update the agent guide and integration tests when changing a tool contract.
- Studio and MCP parity is part of the definition of done. Specify equivalent outcomes, share core validation and preserve both source formats. For edits, provide read-only inspection and preview plus revision-checked writes. Verify both directions with MCP integration tests and a Studio browser walkthrough, and update both guides. Document any platform-specific exception and its rationale in the spec.
- Run `npm run build`, `npm test` and, for editor changes, `npm run test:browser`. Browser tests use installed Chrome/Edge or `AZWEAVE_BROWSER`. Edit source modules, not generated bundles.
