# AzWeave

For architecture work, read [the agent guide](docs/AGENT_GUIDE.md) and [D2 field guide](docs/D2.md), or call `get_agent_guide` and `d2_reference` on the AzWeave MCP server. Use the compiler and check actual shape and edge IDs before saving. D2 is the only native format. Keep original Mermaid files read-only.

Before designing or changing service dependencies, follow [dependency research](docs/AGENT_GUIDE.md#research-dependencies-before-design). Check current Microsoft documentation when available, distinguish required dependencies from options, and validate the diagram against the resulting map.

For repository work:

- Keep `Diagrams/` and `Exports/` private. Test using an isolated `AZWEAVE_DIR`; never use a live library as a fixture.
- Keep rendering and conversion local. Share `src/core/interchange.mjs` between MCP and the editor. Enforce filename and revision checks in `src/server/store.mjs`.
- Keep read-only MCP sessions free of mutation tools. Update the agent guide and integration tests when changing a tool contract.
- Run `npm run build`, `npm test` and, for editor changes, `npm run test:browser`. Browser tests use installed Chrome/Edge or `AZWEAVE_BROWSER`. Edit source modules, not generated bundles.
