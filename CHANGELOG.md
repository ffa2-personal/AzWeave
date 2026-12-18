# Changelog

## 1.1.0-preview.1 — AzWeave language v0.1

- Added 24 Azure service profiles, including Container Apps, Front Door and Azure Managed Redis. Review asks how origins prevent direct access when Front Door or Application Gateway routes to compute.

- Explore nested groups, inspect bundled connections, check layout conflicts and export selected architecture views. Optional layout comparisons use a separate compiler queue.

- Create `.azweave` files alongside `.d2`. Describe services, boundaries, connections and workload objectives in the [language preview](docs/AZWEAVE.md).
- Inspect the architecture model in Intelligence, review declared authentication and recovery decisions, and export JSON or compiled D2.
- Use `azweave_reference`, `get_template` and `compile_azweave` with MCP. Restart the server and assistant after rebuilding.
- Service IDs now come from a reviewed [catalog](knowledge/catalog.json) named after products, such as `azure.service-bus` and `azure.functions`. Earlier IDs still compile, with an `alias-service` hint. The model records each service's `catalogId` and the catalog revision. `service_catalog` and `azure_resource_types` return the new IDs.
- Declare any Azure resource type from the local index as a service, such as `service: Microsoft.Cache/redis`. The model records `resourceType`; types with a single profile resolve to it, and misspelled types get a suggestion.
- New MCP write tools: `set_field` changes one `.azweave` value or requirement without resending the file, and `rename_node` renames a node with its connections, children, references, positions, locks, ports and story scenes. Moving or renaming a group now also carries its children's metadata, and repeated layout edits no longer leave blank lines.

## 1.0.0 — Initial public source

- Edit plain D2 locally with live preview, an interactive canvas, groups, routing and undo.
- Build workshop diagrams using Microsoft service icons, Markdown, SQL, code blocks and Learn references.
- Review service dependencies with source-backed questions and optional architecture patterns.
- Present progressive scenes and D2 boards. Export offline HTML, PNG, SVG or D2 with embedded icons.
- Connect external assistants over MCP with read-only access, dependency research, compiler diagnostics and revision-aware editing.
- Import Mermaid into a new D2 file or export simplified Mermaid. Original files remain read-only. Complex styles, layout, sequence branches and presentations do not round-trip.

**Upgrading from a development checkout:** see [installation](docs/INSTALL.md). The entry points remain `server.mjs` and `mcp.mjs`. The first build now prepares Microsoft icons locally.
