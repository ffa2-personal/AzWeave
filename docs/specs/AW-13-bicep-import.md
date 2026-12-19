# AW-13 Bicep and ARM import

**Priority** P1 · **Size** L · **Depends on** AW-15, SDA-10 (snapshot adapter)

## Why

An engineer can start a design review from a supplied template and compare declared infrastructure with approved intent. Keep the imported design and implementation evidence separate.

## Scope

Import **ARM JSON**: a compiled Bicep file or an exported template. Produce a `.azweave` draft. Bicep source can be supported only when the `bicep` CLI is available locally (`bicep build --stdout`). No Azure sign-in, no network.

## Design

### `src/core/arm-import.mjs`

```js
export function importArm(json,{name}) // returns {text, warnings, idMap}
```

- Walk `resources`, including nested `resources` arrays. Resolve each `type` case-insensitively with `indexedType` and `servicesForType` in `src/intelligence/azure-resources.mjs` backed by `knowledge/catalog.json` and `knowledge/azure-types.json`. For shared types only select a profile when explicit discriminators resolve it uniquely. Otherwise show the candidates, retain a neutral representation and ask for confirmation.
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

### Declared infrastructure snapshot

Deliver the editable draft first. Then add a separate adapter for [SDA-10](SDA-10-architecture-drift.md) against an existing approved contract. Normalize literal region and system-assigned identity directly from the supplied template. Preserve unresolved expressions as unknown. Record the input digest, explicit environment, capture time, scope and user-confirmed model-to-resource mappings. The importer’s `idMap` identifies draft nodes only. Never infer approved IDs from names or treat a template as observed inventory.

Validate against the [snapshot schema](../../schemas/implementation-snapshot-v1.schema.json) and preview the digest and mappings in Handoff before comparison. Return the same preview from a read-only MCP adapter with inline inputs. Never invoke deployment, fetch remote modules or read paths embedded in templates. For optional Bicep compilation use an isolated directory without restore or external file access. Fall back to requiring compiled JSON when isolation is unavailable.

### Surfaces

- Editor: **Import** accepts `.json`. When the CLI is detected server-side, it also accepts `.bicep`. Show a preview with warnings, then choose a filename. This follows the existing Mermaid import flow in `src/core/interchange.mjs` and the editor.
- MCP: `convert_arm {text}` is read-only and returns a preview, like `convert_mermaid`. Saving uses `create_diagram`.
- Originals are never modified.

## Files

- Share conversion in `src/core/interchange.mjs` with a new `src/core/arm-import.mjs`, `src/core/arm-snapshot.mjs` and `test/arm-import.test.mjs` with synthetic ARM fixtures under `test/fixtures/`.
- `src/server/store.mjs` (an optional `bicep build` helper if the CLI is present, with a timeout and no shell), `src/editor/app.js`, `mcp.mjs`, `test/mcp.test.mjs`.
- `docs/MCP.md`, `docs/AGENT_GUIDE.md`, `README.md`.

## Acceptance

1. A fixture with a VNet, an App Service with system identity, and a SQL server and database compiles to a `.azweave` file with one boundary, three services, and edges only where `dependsOn` or `resourceId` references exist.
2. `kind: functionapp` maps to Functions. A shared site type without a discriminator stays unresolved until confirmed.
3. Expression names produce stable fallback IDs and an `idMap` entry.
4. An unmapped type produces a warning and a plain node.
5. `compile_azweave` on the result has no syntax errors.
6. `.bicep` import is hidden or disabled when the CLI isn't found.
7. A confirmed mapping with a different literal region produces a difference in SDA-10. A matching display name without a confirmed mapping cannot produce a match.
8. An unresolved location, incomplete scope or deployment reference never proves a region, missing resource or runtime flow. Raw inputs and the approved contract remain unchanged.

## Out of scope

Live Azure Resource Graph import (needs sign-in, which breaks the local-first approach). Terraform state.
