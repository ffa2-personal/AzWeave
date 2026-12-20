# AW-40 — Advanced visual sequences

Planned · Wave 2A · P0 · L · Depends on AW-22, AW-38

## Why

A login retry or a downstream timeout needs more detail than one level of alternatives can express.

## Scope

Add notes and activation spans first. Follow with waits and nested guards after verifying their syntax in the bundled renderer.

## Design

Track ordered message occurrences within each group. Validate actor references and span boundaries before applying an edit. Keep unsupported constructs editable in Code.

## Files

`src/core/sequence.mjs`, `src/editor/sequence.js`, `scripts/browser-sequence.mjs`. Follow the [shared implementation and test rules](README.md#rules-for-every-spec).

## Acceptance

Run in both `.azweave` and `.d2` with an isolated library. Include keyboard-only operation and verify focus returns after closing each dialog.

- Attach a note to the second of two identical requests. Move the enclosing span and verify that the note stays attached.
- Nest a retry under a failed login, insert a wait and reopen. Verify guard, message and actor order. Reject an invalid span without changing the source.

## Out of scope

Timing simulation and forced conversion of unsupported syntax.
