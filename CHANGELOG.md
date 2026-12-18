# Changelog

## 1.1.0-preview.1 — AzWeave language v0.1

- **Existing `.azweave` drawings change.** A new clear connector router now draws every connection in an `.azweave` file: at right angles, around shapes, group titles and other captions, with each caption on its own line. Shapes do not move and the source is not edited. To keep the layout engine's lines in an `.azweave` file, add a `# @routing engine` line or choose **Engine lines** beside the layout menu. `.d2` files are drawn exactly as before unless they say `# @routing clear`. `# @ports` sides are kept, layers, scenarios and steps are routed too, and dragging a box reroutes only its own connections until you release it. A connection with no clear path keeps the route it had and is reported. Titles are kept clear wherever the layout engine draws them, including TALA's corner, bottom and outside titles, and a line that runs beside a group border keeps a visible gap when there is room.
- Two connections crossing on straight runs are no longer a conflict. `check_layout` returns them in `crossings` with a `crossingTotal` and no fix, and **Check layout** in Explore counts them separately. A crossing on a bend is the new `crossing-on-bend` issue. `check_layout` also returns `routing` and `unrouted` for routed files. **Improve connectors** is offered only for drawings that use the engine's lines.
- Slow TALA layouts now finish. The editor shows ELK while TALA works in the background, switches to TALA when it is ready and stores the result in `.azweave-cache` beside your diagrams, so an unchanged diagram reopens immediately.
- Assistants can now see and check a drawing over MCP. `render_diagram` returns the diagram as a standalone SVG resource with its size and inventory, and `check_layout` reports crossed labels, connectors through shapes, overlaps, oversized containers and tiny icons with the IDs involved and a suggested fix. The `polish_diagram` prompt fixes one issue at a time. Both tools are read-only and run offline. PNG export still needs the editor.
- Start a file with `# azweave: 0.2` to opt into language version 0.2. Files without a header, or with `# azweave: 0.1`, keep their meaning. Unsupported versions are rejected, and misspelled fields and requirements such as `identiy` or `recovery-pont` get an `unknown-field` or `unknown-requirement` suggestion.
- Added 24 Azure service profiles, including Container Apps, Front Door and Azure Managed Redis. Review asks how origins prevent direct access when Front Door or Application Gateway routes to compute.
- Added 19 data, analytics and AI service profiles, including Fabric Warehouse and Eventhouse, Azure Databricks, Foundry Models, Azure AI Content Safety and Power Apps. Review asks where prompts and responses are filtered when an app calls a generative model directly.
- A bare resource type that other products share, such as `Microsoft.Cdn/profiles` or `Microsoft.Network/virtualNetworkGateways`, now reports `shared-resource-type` instead of choosing Front Door or VPN Gateway. `service_catalog` returns VPN Gateway's `properties.gatewayType` rather than a `kind`.
- MCP clients can complete diagram names and prompt arguments, read diagrams as `azweave://diagrams/{name}` resources, read a `.azweave` model with its JSON schema, and, over stdio, subscribe to file changes.
- In `# azweave: 0.2` files, record why the design looks the way it does in `decisions: { ... }` and what is still undecided in `questions: { ... }`. Both stay out of the drawing, appear in the model and in Intelligence, and warn when their target no longer exists. The Intelligence button shows the number of open questions.
- For `.azweave` files, Review compares requirements with declared fields: a region outside the data residency geography, availability or recovery point targets without declared redundancy, and managed-identity calls without a declared identity. Each is a sourced question, and an unrecognised region or residency value produces none.
- **Improve connectors** can detour straight spans between rounded corners without flattening the curves.
- **Improve connectors** also reroutes straight lines that a layout draws as curves, keeps a caption on or beside the span it moves, and runs faster on large diagrams. Layout checks now measure arcs and relative path commands.
- Explore views explain each inclusion with the node or connection ID and the matching field or catalog profile, and count omitted shapes and flows. A declared service is matched by its catalog ID alone, so an overriding icon no longer places it in Network or Security. Network also recognizes gateway services, boundaries with an `address-space` and boundary names such as `Virtual Network`. Executive and Logical leave out unconnected text notes. View exports show the view name below the drawing, in PNG as well as SVG.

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
