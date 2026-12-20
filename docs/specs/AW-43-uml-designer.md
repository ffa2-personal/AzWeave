# AW-43 — Visual UML class designer

Planned · Wave 2A · P1 · M · Depends on AW-38

## Why

A class diagram needs field and method editing that a single node label cannot provide.

## Scope

Start with typed fields and method signatures. Add visibility controls and supported class relationships with an accessible member picker.

## Design

Use D2 class declarations. Keep member identity separate from visible text. Check affected references when changing a signature or deleting a member.

## Files

`src/core/d2-engine.mjs`, `src/editor/studio-inspector.js`. Follow the [shared implementation and test rules](README.md#rules-for-every-spec).

## Acceptance

Run in both `.azweave` and `.d2` with an isolated library. Include keyboard-only operation and verify focus returns after closing each dialog.

- Create two classes with typed fields and a method. Connect them and verify the saved member order and relationship after reopening.
- Reject a duplicate member without losing its draft. Undo a visibility change and verify the original class source.

## Out of scope

Code generation, reverse engineering and full UML coverage.
