# AW-42 — Reusable styles and visual design rules

Implemented locally · Wave 2A · P1 · M · Depends on AW-38

## Why

Repeated edits to individual shapes make it difficult to keep diagrams consistent and readable.

## Scope

Create named styles, assign them to selected items and preview matching items before a bulk change.

## Design

In **Design → More design tools → Shared styles**, choose a class or give a new one a simple identifier. Choose fill, line and text colors with the pickers or enter six-digit hex colors. Start with the current selection, all shapes or all connectors and use the checkboxes to refine the match. The list distinguishes shared properties from local overrides. A warning appears for text and fill combinations below 4.5:1.

**Preview** renders the proposed source and checks IDs, captions and connector endpoints. **Apply** writes the class and assignments together in one undoable edit. Items already assigned to a class stay with it. Edit complex selectors, class arrays, non-hex colors and quoted keys in Code. The preview uses the base diagram. D2 class inheritance also applies to derived boards.

## Files

[Designer](../../src/editor/layout-designer.js) · [Source edits](../../src/core/layout-designer.mjs) · [Unit tests](../../test/layout-designer.test.mjs) · [Browser walkthrough](../../scripts/browser-canvas-tools.mjs)

## Studio and MCP parity

Use `style` edits with exact IDs or bulk targets. Check local overrides and contrast warnings, then edit the same shared fill in Studio.

The [visual editing contract](../MCP.md#visual-editing) covers inspection, preview and revision checks. `test/mcp.test.mjs` and `scripts/browser-mcp-visual.mjs` exercise both source formats.

## Acceptance

Run in both `.azweave` and `.d2` with an isolated library. Include keyboard-only operation and verify focus returns after closing each dialog.

- Apply a shared fill to a group of nodes with one local override. Change the style and verify the override survives reopening.
- Preview a connector rule, cancel it and verify identical source. Apply it and undo the full change in one step.

## Out of scope

External theme downloads and automatic rewrites of arbitrary wildcard expressions.
