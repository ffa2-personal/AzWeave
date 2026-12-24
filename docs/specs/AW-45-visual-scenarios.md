# AW-45 — Visual scenarios and progressive diagrams

Implemented locally · Wave 2A · P1 · L · Depends on AW-38, AW-41

## Why

A presenter needs to compare proposals and reveal a sequence of changes while preserving the current architecture.

## Scope

Create a scenario from the base diagram, add cumulative steps, preview inherited content and select a board for a story scene.

## Design

Use **Design → More design tools → Scenarios & steps**. Top-level layers start empty, scenarios inherit the base and steps also inherit previous steps. Add a component or edit a component label and icon, optionally adding a connection. The editor previews the compiled board and verifies that base shape and connection identities are preserved. Service icons on boards remain visual proposals.

In **Present → Edit story**, choose a board for a scene. Removing a linked board requires confirmation to return those scenes to the full diagram. Cancel keeps the source intact. Remove steps in reverse order to protect inherited content. Edit nested and split board declarations in Code.

## Files

[Board edits](../../src/core/visual-boards.mjs), [editor](../../src/editor/visual-boards.js), [presentation](../../src/editor/story.js), [browser walkthrough](../../scripts/browser-views.mjs). Follow the [shared implementation and test rules](README.md#rules-for-every-spec).

## Studio and MCP parity

Use `board` edits for scenarios, steps and layers. Render with the inspected board key. Check step inheritance, linked scene protection and additions from Studio.

The [visual editing contract](../MCP.md#visual-editing) covers inspection, preview and revision checks. `test/mcp.test.mjs` and `scripts/browser-mcp-visual.mjs` exercise both source formats.

## Acceptance

Run in both `.azweave` and `.d2` with an isolated library. Include keyboard-only operation and verify focus returns after closing each dialog.

- Add a proposed service in one scenario. Verify the base and a sibling scenario are unchanged after saving and reopening.
- Build two cumulative steps, link a scene to the second and verify playback. Warn before deleting the referenced step and allow cancellation.

## Out of scope

Deployment simulation, approval of alternate baselines and changes to base-model evaluation.
