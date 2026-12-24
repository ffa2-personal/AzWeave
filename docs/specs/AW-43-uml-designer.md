# AW-43 — Visual UML class designer

Implemented locally · Wave 2A · P1 · M · Depends on AW-38

## Why

A class diagram needs field and method editing that a single node label cannot provide.

## Scope

Open **Design → More design tools → UML classes**. Enter a class ID, add typed fields and method signatures such as `submit(order: int)`, and set visibility. **Find member** jumps to a field or method. Under **Edit → Relationships**, choose two classes and select association, inheritance, dependency, composition or aggregation. The marker points to the second class.

The designer edits top-level classes with simple IDs and direct class links. Use Code to review custom declarations or references to individual members before changing their signatures.

## Design

Use D2 class declarations. Keep member identity separate from visible text. Check affected references when changing a signature or deleting a member.

## Files

`src/core/d2-engine.mjs`, `src/core/designers.mjs`, `src/editor/designers.js`. See the [unit checks](../../test/designers.test.mjs) and [browser walkthrough](../../scripts/browser-designers.mjs).

## Studio and MCP parity

Use `class` and `relationship` edits with exact signatures and class IDs. Check visibility and inheritance and verify a Studio label change through MCP.

The [visual editing contract](../MCP.md#visual-editing) covers inspection, preview and revision checks. `test/mcp.test.mjs` and `scripts/browser-mcp-visual.mjs` exercise both source formats.

## Acceptance

Run in both `.azweave` and `.d2` with an isolated library. Include keyboard-only operation and verify focus returns after closing each dialog.

- Create two classes with typed fields and a method. Connect them and verify the saved member order and relationship after reopening.
- Reject a duplicate member without losing its draft. Undo a visibility change and verify the original class source.

## Out of scope

Code generation, reverse engineering and full UML coverage.
