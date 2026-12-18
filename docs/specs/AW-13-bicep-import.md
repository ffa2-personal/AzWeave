# AW-13 Bicep and ARM import

**Priority** P3 · **Size** L · **Depends on** – (uses the existing Bicep index and service mappings)

## Why

"A guy at Microsoft already built a visualizer." Visualizers show what's deployed. Importing that into `.azweave` turns existing infrastructure into an editable starting point for the decision conversation. AzWeave then complements those tools instead of competing with them.

## Scope

Import **ARM JSON**: a compiled Bicep file or an exported template. Produce a `.azweave` draft. Bicep source can be supported only when the `bicep` CLI is available locally (`bicep build --stdout`). No Azure sign-in, no network.

## Design

### `src/core/arm-import.mjs`

```js
export function importArm(json,{name}) // returns {text, warnings, idMap}
```

- Walk `resources`, including nested `resources` arrays. Map each `type`, case-insensitively, to a catalog service using the reverse of `knowledge/azure-services.json`. When several services share a type (for example `Microsoft.Web/sites` for App Service and Functions), use `kind`: `functionapp` means Functions, otherwise App Service. Note the choice in a comment.
- Unmapped types become plain D2 nodes with `icon` from `searchIcons` when there's an exact title match. Otherwise there's no icon and a warning.
- Node IDs come from the resource `name` when it's a literal, sanitized and made unique. Expressions such as `[parameters('x')]` fall back to the symbolic name or `res1`, `res2`, ….
- Fields:
  - `identity.type` `SystemAssigned` → `identity: system-assigned`
  - `sku.name` → `sku`
  - a literal `location` → `region`
- Connections come only from **explicit** evidence:
  - `dependsOn` → `a -> b: "depends on"` with a comment that this is deployment order, not runtime flow.
  - Properties that reference another resource ID via `resourceId(...)` (for example `serverFarmId`, `subnet.id`) → a labeled edge with the property name.
  - Never infer runtime data flows.
- Virtual networks and subnets → `boundary: vnet` containers with `address-space` from `addressSpace.addressPrefixes[0]`. Place resources whose subnet reference resolves to that subnet inside the container.
- Header: `# azweave: 0.2`, followed by `# Imported from {name}. Connections show deployment references, not runtime flows. Review before use.`

### Surfaces

- Editor: **Import** accepts `.json`. When the CLI is detected server-side, it also accepts `.bicep`. Show a preview with warnings, then choose a filename. This follows the existing Mermaid import flow in `src/core/interchange.mjs` and the editor.
- MCP: `convert_arm {text}` is read-only and returns a preview, like `convert_mermaid`. Saving uses `create_diagram`.
- Originals are never modified.

## Files

- New `src/core/arm-import.mjs` and `test/arm-import.test.mjs` with synthetic ARM fixtures under `test/fixtures/`.
- `src/server/store.mjs` (an optional `bicep build` helper if the CLI is present, with a timeout and no shell), `src/editor/app.js`, `mcp.mjs`, `test/mcp.test.mjs`.
- `docs/MCP.md`, `docs/AGENT_GUIDE.md`, `README.md`.

## Acceptance

1. A fixture with a VNet, an App Service with system identity, and a SQL server and database compiles to a `.azweave` file with one boundary, three services, and edges only where `dependsOn` or `resourceId` references exist.
2. `kind: functionapp` maps to Functions. A site without `kind` maps to App Service.
3. Expression names produce stable fallback IDs and an `idMap` entry.
4. An unmapped type produces a warning and a plain node.
5. `compile_azweave` on the result has no syntax errors.
6. `.bicep` import is hidden or disabled when the CLI isn't found.

## Out of scope

Live Azure Resource Graph import (needs sign-in, which breaks the local-first approach). Terraform state.
