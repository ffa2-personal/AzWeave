# AW-45 — Visual scenarios and progressive diagrams

Planned · Wave 2A · P1 · L · Depends on AW-38, AW-41

## Why

Presenters can already select D2 boards, but editing their content currently requires Code.

## Scope

Create a scenario from the base diagram, add cumulative steps, preview inherited content and select a board for a story scene.

## Design

Respect the inheritance rules for layers, scenarios and steps. Show the active board and its changes before saving. Keep board-specific edits separate from the base model and named visibility views.

## Files

`src/core/board.mjs`, `src/core/story-source.mjs`, `src/editor/story.js`. Follow the [shared implementation and test rules](README.md#rules-for-every-spec).

## Acceptance

Run in both `.azweave` and `.d2` with an isolated library. Include keyboard-only operation and verify focus returns after closing each dialog.

- Add a proposed service in one scenario. Verify the base and a sibling scenario are unchanged after saving and reopening.
- Build two cumulative steps, link a scene to the second and verify playback. Warn before deleting the referenced step and allow cancellation.

## Out of scope

Deployment simulation, approval of alternate baselines and changes to base-model evaluation.
