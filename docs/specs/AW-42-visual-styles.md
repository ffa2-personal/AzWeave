# AW-42 — Reusable styles and visual design rules

Planned · Wave 2A · P1 · M · Depends on AW-38

## Why

Repeated edits to individual shapes make it difficult to keep diagrams consistent and readable.

## Scope

Create named styles, assign them to selected items and preview matching items before a bulk change.

## Design

Use D2 classes and supported selectors. Show which rule supplies each property, preserve explicit overrides and warn about low contrast.

## Files

`src/editor/studio-inspector.js`, `src/core/d2-engine.mjs`. Follow the [shared implementation and test rules](README.md#rules-for-every-spec).

## Acceptance

Run in both `.azweave` and `.d2` with an isolated library. Include keyboard-only operation and verify focus returns after closing each dialog.

- Apply a shared fill to a group of nodes with one local override. Change the style and verify the override survives reopening.
- Preview a connector rule, cancel it and verify identical source. Apply it and undo the full change in one step.

## Out of scope

External theme downloads and automatic rewrites of arbitrary wildcard expressions.
