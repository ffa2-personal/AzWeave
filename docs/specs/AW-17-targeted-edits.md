# AW-17 Targeted MCP edits: set_field and rename_node

**Priority** P0 · **Size** M · **Status** Implemented

## Why

Every MCP change used to be `read_diagram` then `update_diagram` with the complete text. That wastes tokens on large files, and assistants regularly drop metadata or rename IDs by find-and-replace, which misses `_` scopes, references, pins, ports and story scenes.

## Delivered

| Tool | Behavior |
| --- | --- |
| `set_field {name, revision, field, value, node?, edge?}` | `.azweave` only. Supply `node` for a service or boundary, `edge: {src, dst, index?}` for a connection, or neither for a requirement. A string sets one field; `null` removes it. Reject invalid values, missing prerequisite declarations, removals that leave the field in force on the target, unknown nodes and changes to topology. |
| `rename_node {name, revision, id, to, spec?}` | `.d2` and `.azweave`. Renames the last key segment in place. Shares the editor's group-move rewrite (`moveD2`) for descendant IDs, references, pins, canvas sizes and locks, ports, story scenes and inline record targets. Recompile to verify the mapped shapes, connections and record targets. With an inline `.azweave` companion, return `impact` using the explicit rename mapping. |

Both are write tools (absent in `--read-only`), revision-checked through `write()` and `api()` in `src/server/store.mjs`.

### Selecting one connection

- `edge.index` counts from 0 within the ordered `(src, dst)` pair in compiled order. `a -> b` and `b <- a` share a count; `b -> a` has its own. Indexed `--` and `<->` use written order. Without an index a unique `--` or `<->` can also be addressed in reverse.
- Both writes and removals require an index for parallel connections. Reject ambiguous, invalid or out-of-range selections. Chain segments count, but selecting one requires splitting the chain first. Reject a mismatch between the rendered and declared connections for the selected pair.

### Shared implementation

- `compileAzWeave()` returns `declarations` with source locations for maps, requirements, edges and inline `on` targets. Each edge declaration points to its first compiled connection.
- MCP passes the current inventory to `setField(text, {node, edge, field, value}, inventory)` in `src/core/azweave-edit.mjs`. The helper checks the selected connection against that inventory using `connectionPairs` and verifies the field on that connection after recompilation. [AW-10](AW-10-workshop-mode.md) should call the same helper.
- `valueEdit` replaces the scalar span, preserving surrounding whitespace, comments and LF or CRLF. Field replacements and target rewrites preserve existing single or double quotes.
- `targetEdits` in `src/core/azweave-records.mjs` maps parsed 0.2 decision and question `on` values through the same ID mapping as the drawing. Merge the edits before source offsets shift, then verify the recompiled targets. Review external companion links separately.
- Use `upsertRecord` for decisions and questions, as the editor and MCP `record_decision` and `record_question` already do.
- `setPorts` and `setCanvasState` now remove their old metadata line entirely, so repeated edits no longer accumulate blank lines.

## Acceptance (`test/azweave-edit.test.mjs`, `test/mcp.test.mjs`, `scripts/browser-drag.mjs`)

1. Changing `recovery-point` in the Orders API changes exactly one line.
2. Adding a field to a single-line map, an edge with no map, a nested `_` scoped edge and a CRLF file produces valid source with the value in the model.
3. Invalid values, chains, missing `service` and dependent-field removals throw without writing.
4. Renaming a group updates children, `_` references, `# @ref`, `# @azweave`, `# @canvas`, `# @ports` and `# @story`, and the file compiles to the expected shapes.
5. Over MCP, a rename to an existing ID fails, `set_field` on `.d2` fails, and neither tool exists in a read-only session.
6. Setting or removing a field at index 1 changes only the second connection in that direction. Missing or invalid indices on parallel connections leave the source unchanged.
7. Replacing a field in LF and CRLF source preserves existing quotes, tabs, spaces before comments or braces, and line endings.
8. A group rename and an editor group move remap node and connection `on` targets, including descendants. Preserve record IDs, links between records, prose and comments. Undoing the move restores the original source.
9. With `spec`, report affected requirements, dangling link pointers and suggested replacements. Never write the companion. Reject invalid companion input before saving the diagram.

## Follow-ups

- Editor UI for **Rename node** using the same `move.rename` request.
- A read-only `preview` mode returning the edited text without saving.
