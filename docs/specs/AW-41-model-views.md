# AW-41 — Multiple visual views of one model

Implemented locally · Wave 2A · P0 · L · Depends on AW-38

## Why

Teams need different levels of detail without maintaining several copies of the same system.

## Scope

Choose **Explore → Save view**. Name the selected components or start with a visibility rule and refine the selection. Reopen it with the architecture view picker. Save a copy under another name or update it in place. Deleting a view requires first removing its links in Present.

## Design

A single `# @views` comment holds stable view IDs, selected component IDs, preset adjustments and folded groups. A fixed selection omits new components. Presets re-evaluate the current graph. The normal rename and group move path remaps saved IDs. Explore reports stale items when source changes outside that path.

Both Explore image exports and story projections rebuild a graph of the included items. Select **View** for just the visible SVG or PNG. Source and offline diagram exports still include the full model. MCP `inspect_diagram` exposes view IDs and warnings, and `set_story` accepts a scene's `view` ID.

## Boards as pages

Views lists the base drawing and every board when a design has boards. A board opens as a read-only page, and `link: layers.name` opens it from the drawing. Saved views, search and folding apply to the base drawing only. MCP reaches the same boards with the `board` key of `render_diagram` and `check_layout`, and both report links to missing boards through the shared check.

Zooming in Present and following links are ways of looking at a drawing, so they have no MCP tool. An exported presentation has no scripts and offers **Actual size** instead of zoom at the pointer.

## Files

[Core](../../src/core/named-views.mjs), [Explore editor](../../src/editor/named-views.js), [story playback](../../src/editor/story.js), [view walkthrough](../../scripts/browser-views.mjs), [board walkthrough](../../scripts/browser-pages.mjs). Follow the [shared implementation and test rules](README.md#rules-for-every-spec).

## Studio and MCP parity

Use `view` edits and pass the saved ID to `render_diagram`. Check that excluded labels stay out of the SVG and a Studio rename preserves the ID.

The [visual editing contract](../MCP.md#visual-editing) covers inspection, preview and revision checks. `test/mcp.test.mjs` and `scripts/browser-mcp-visual.mjs` exercise both source formats.

## Acceptance

Run in both `.azweave` and `.d2` with an isolated library. Include keyboard-only operation and verify focus returns after closing each dialog.

- Create two overlapping views. Rename a shared service once and verify the new label in both after reopening.
- Switch views without changing topology. Export the executive view and verify hidden nodes and their labels are absent from the image.

## Out of scope

Independent model forks, access control and saved-design comparison under AW-11.
