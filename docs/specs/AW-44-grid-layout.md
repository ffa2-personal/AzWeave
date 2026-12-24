# AW-44 — Grid and structured layout designer

Implemented locally · Wave 2A · P1 · M · Depends on AW-38

## Why

Comparison diagrams and tiered architectures need predictable alignment that survives ordinary edits.

## Scope

Preview row or column counts, gaps and ordering for a selected group. Provide keyboard alternatives to drag and drop.

## Design

In **Design → More design tools → Grid layout**, choose a group, row or column count and gap in pixels. Select an item with the arrow keys and activate **Move up** or **Move down**. Columns fill from top to bottom and rows fill from left to right. **Preview** renders a temporary drawing, checks node IDs, labels and connections, and verifies declaration order. **Apply** commits one undoable change.

Use explicitly declared children with simple identifiers in one scope, before any connections that refer to them. Manual positions inside the group block grid application. **Cancel** keeps the entire original source. **Remove grid** clears the group grid controls and keeps order and manual positions. Edit custom per-axis gaps and implicit declarations in Code.

## Files

[Designer](../../src/editor/layout-designer.js) · [Source edits](../../src/core/layout-designer.mjs) · [Unit tests](../../test/layout-designer.test.mjs) · [Browser walkthrough](../../scripts/browser-canvas-tools.mjs)

## Studio and MCP parity

Use `grid` edits on a group with an explicit child order. Validate membership, pin conflicts and base connections and verify the gap after a Studio edit.

The [visual editing contract](../MCP.md#visual-editing) covers inspection, preview and revision checks. `test/mcp.test.mjs` and `scripts/browser-mcp-visual.mjs` exercise both source formats.

## Acceptance

Run in both `.azweave` and `.d2` with an isolated library. Include keyboard-only operation and verify focus returns after closing each dialog.

- Arrange five items in two columns and move one with the keyboard. Reopen and verify ordering, labels and connector endpoints.
- Cancel a grid preview on a pinned group and verify unchanged source. Export the applied grid and check for clipped labels.

## Out of scope

New layout engines and changes to sequence or swimlane placement.
