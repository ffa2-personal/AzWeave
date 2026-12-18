# AW-17 Targeted MCP edits: set_field and rename_node

**Priority** P0 · **Size** M · **Status** Implemented on `feature/aw-15-catalog`

## Why

Every MCP change used to be `read_diagram` then `update_diagram` with the complete text. That wastes tokens on large files, and assistants regularly drop metadata or rename IDs by find-and-replace, which misses `_` scopes, references, pins, ports and story scenes.

## Delivered

| Tool | Behavior |
| --- | --- |
| `set_field {name, revision, field, value|null, node?|edge?}` | `.azweave` only. Sets or removes one service or boundary field, connection field or requirement, editing only the affected lines and keeping the value's quote style. Rejects invalid values (same diagnostics as the compiler), fields that would render as D2 children (no `service`/`boundary` in the map), chained edges, removals that leave another declaration in force, unknown nodes and any change to topology. |
| `rename_node {name, revision, id, to}` | `.d2` and `.azweave`. Renames the last key segment in place. Reuses the editor's group-move rewrite (`moveD2`), which now also carries children's references, pins, canvas sizes and locks, and story scenes. The rename is verified by recompiling: shape and connection sets must map one to one. |

Both are write tools (absent in `--read-only`), revision-checked through `write()` and `api()` in `src/server/store.mjs`.

Supporting changes:

- `compileAzWeave()` returns `declarations` (source locations of semantic maps, edges and `requirements`). `src/core/azweave-edit.mjs` uses them, so edits resolve paths exactly as compilation does.
- `setPorts` and `setCanvasState` now remove their old metadata line entirely, so repeated edits no longer accumulate blank lines.

## Acceptance (covered by `test/azweave-edit.test.mjs` and `test/mcp.test.mjs`)

1. Changing `recovery-point` in the Orders API changes exactly one line.
2. Adding a field to a single-line map, an edge with no map, a nested `_` scoped edge and a CRLF file produces valid source with the value in the model.
3. Invalid values, chains, missing `service` and dependent-field removals throw without writing.
4. Renaming a group updates children, `_` references, `# @ref`, `# @azweave`, `# @canvas`, `# @ports` and `# @story`, and the file compiles to the expected shapes.
5. Over MCP, a rename to an existing ID fails, `set_field` on `.d2` fails, and neither tool exists in a read-only session.

## Follow-ups

- Editor UI for **Rename node** using the same `move.rename` request.
- `set_field` for decisions and questions when AW-02 and AW-03 land (AW-04 can reuse `setInMap`).
- A read-only `preview` mode returning the edited text without saving.
