# AW-39 — Visual database and ERD designer

Implemented locally · Wave 2A · P0 · L · Depends on AW-38

## Why

Studio renders SQL tables, but a link between columns can trigger an unmatched connection warning when the renderer reports only the parent tables.

## Scope

Open **Design → More design tools → Database tables**. Create two tables and enter names, types and constraints. Under **Edit → Relationships**, connect a column to its referenced key. Select an existing table to change its display name or columns. Save to preview the links affected by a rename or removal, then confirm or cancel.

The designer edits top-level tables with simple IDs, single constraints and direct links. Use Code for custom declarations, chained links and annotated relationships that require manual review.

## Design

Use D2 SQL table syntax. Resolve each endpoint against its table and column, keeping distinct links between the same tables separate. Report ambiguous mappings before changing source.

## Files

`src/core/d2-engine.mjs`, `src/core/traceability.mjs`, `src/core/designers.mjs`, `src/editor/designers.js`. See the [unit checks](../../test/designers.test.mjs) and [browser walkthrough](../../scripts/browser-designers.mjs).

## Studio and MCP parity

Use `table` and `relationship` edits for columns, constraints and references. Check that renaming a column updates its references and Studio can change the display name.

The [visual editing contract](../MCP.md#visual-editing) covers inspection, preview and revision checks. `test/mcp.test.mjs` and `scripts/browser-mcp-visual.mjs` exercise both source formats.

## Acceptance

Run in both `.azweave` and `.d2` with an isolated library. Include keyboard-only operation and verify focus returns after closing each dialog.

- Connect two order columns to distinct user keys. Reopen the diagram and verify both column targets without false connection warnings.
- Rename a referenced key, undo it and cancel a deletion. Verify unrelated links and comments remain intact.

## Out of scope

Database connections, DDL execution and schema migration.
