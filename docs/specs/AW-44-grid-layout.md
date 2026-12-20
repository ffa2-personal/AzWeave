# AW-44 — Grid and structured layout designer

Planned · Wave 2A · P1 · M · Depends on AW-38

## Why

Comparison diagrams and tiered architectures need predictable alignment that survives ordinary edits.

## Scope

Preview row or column counts, gaps and ordering for a selected group. Provide keyboard alternatives to drag and drop.

## Design

Use grid properties supported by the local engine. Highlight conflicts with manual pins and preserve existing positions when cancelling or removing a grid.

## Files

`src/core/layout-options.mjs`, `src/core/d2-engine.mjs`, `src/editor/visual.js`. Follow the [shared implementation and test rules](README.md#rules-for-every-spec).

## Acceptance

Run in both `.azweave` and `.d2` with an isolated library. Include keyboard-only operation and verify focus returns after closing each dialog.

- Arrange five items in two columns and move one with the keyboard. Reopen and verify ordering, labels and connector endpoints.
- Cancel a grid preview on a pinned group and verify unchanged source. Export the applied grid and check for clipped labels.

## Out of scope

New layout engines and changes to sequence or swimlane placement.
