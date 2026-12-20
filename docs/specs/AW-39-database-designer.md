# AW-39 — Visual database and ERD designer

Planned · Wave 2A · P0 · L · Depends on AW-38

## Why

Studio renders SQL tables, but a link between columns can trigger an unmatched connection warning when the renderer reports only the parent tables.

## Scope

Start with two tables and a foreign key. Then support renaming a referenced column and previewing the affected relationships before removal.

## Design

Use D2 SQL table syntax. Resolve each endpoint against its table and column, keeping distinct links between the same tables separate. Report ambiguous mappings before changing source.

## Files

`src/core/d2-engine.mjs`, `src/core/traceability.mjs`, `src/editor/studio-inspector.js`. Follow the [shared implementation and test rules](README.md#rules-for-every-spec).

## Acceptance

Run in both `.azweave` and `.d2` with an isolated library. Include keyboard-only operation and verify focus returns after closing each dialog.

- Connect two order columns to distinct user keys. Reopen the diagram and verify both column targets without false connection warnings.
- Rename a referenced key, undo it and cancel a deletion. Verify unrelated links and comments remain intact.

## Out of scope

Database connections, DDL execution and schema migration.
