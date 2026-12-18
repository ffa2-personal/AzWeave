# Changelog

## 1.1.0-preview.1 — AzWeave language v0.1

- Explore nested groups, inspect bundled connections, check layout conflicts and export selected architecture views. Optional layout comparisons use a separate compiler queue.

- Create `.azweave` files alongside `.d2`. Describe services, boundaries, connections and workload objectives in the [language preview](docs/AZWEAVE.md).
- Inspect the architecture model in Intelligence, review declared authentication and recovery decisions, and export JSON or compiled D2.
- Use `azweave_reference`, `get_template` and `compile_azweave` with MCP. Restart the server and assistant after rebuilding.

## 1.0.0 — Initial public source

- Edit plain D2 locally with live preview, an interactive canvas, groups, routing and undo.
- Build workshop diagrams using Microsoft service icons, Markdown, SQL, code blocks and Learn references.
- Review service dependencies with source-backed questions and optional architecture patterns.
- Present progressive scenes and D2 boards. Export offline HTML, PNG, SVG or D2 with embedded icons.
- Connect external assistants over MCP with read-only access, dependency research, compiler diagnostics and revision-aware editing.
- Import Mermaid into a new D2 file or export simplified Mermaid. Original files remain read-only. Complex styles, layout, sequence branches and presentations do not round-trip.

**Upgrading from a development checkout:** see [installation](docs/INSTALL.md). The entry points remain `server.mjs` and `mcp.mjs`. The first build now prepares Microsoft icons locally.
