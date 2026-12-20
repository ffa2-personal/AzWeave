# AW-41 — Multiple visual views of one model

Planned · Wave 2A · P0 · L · Depends on AW-38

## Why

Teams need different levels of detail without maintaining several copies of the same system.

## Scope

Save named selections, collapsed groups and visibility rules. Reopen a view in Explore and choose it for a presentation or export.

## Design

Reference stable model IDs. Keep view state separate from model declarations. Preview missing references after a rename or removal and make the export scope explicit.

## Files

`src/core/visibility.mjs`, `src/editor/explorer.js`, `src/editor/story.js`. Follow the [shared implementation and test rules](README.md#rules-for-every-spec).

## Acceptance

Run in both `.azweave` and `.d2` with an isolated library. Include keyboard-only operation and verify focus returns after closing each dialog.

- Create two overlapping views. Rename a shared service once and verify the new label in both after reopening.
- Switch views without changing topology. Export the executive view and verify hidden nodes and their labels are absent from the image.

## Out of scope

Independent model forks, access control and saved-design comparison under AW-11.
