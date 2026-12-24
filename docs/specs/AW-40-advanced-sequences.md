# AW-40 — Advanced visual sequences

Implemented locally · Wave 2A · P0 · L · Depends on AW-22, AW-38

## Why

A login retry or a downstream timeout needs more detail than one level of alternatives can express.

## Scope

The inspector adds a note and a descriptive wait per exchange, plus activation spans and nested guarded alternatives. See the [sequence guide](../D2.md#sequence--participants-ordered-messages-and-edge-groups).

## Design

D2 actor children represent annotations and activations. The timeline stores annotations with a specific message occurrence, including when the same request repeats. Ancestor groups follow nested guards. Both ends of an activation must involve the same participant and fit within one branch. Studio verifies actor IDs, messages, annotations and spans against a compiled preview before applying a single undoable edit. Mermaid export retains guards and notes and warns about omitted activation spans.

## Files

`src/core/sequence.mjs`, `src/editor/sequence.js`, `scripts/browser-sequence.mjs`. Follow the [shared implementation and test rules](README.md#rules-for-every-spec).

## Studio and MCP parity

Use `sequence` edits with message indexes, actor IDs, branch IDs and span keys. Add an activation through MCP, attach a note in Studio and verify both on the same timeline.

The [visual editing contract](../MCP.md#visual-editing) covers inspection, preview and revision checks. `test/mcp.test.mjs` and `scripts/browser-mcp-visual.mjs` exercise both source formats.

## Acceptance

Run in both `.azweave` and `.d2` with an isolated library. Include keyboard-only operation and verify focus returns after closing each dialog.

- Attach a note to the second of two identical requests. Move the enclosing span and verify that the note stays attached.
- Nest a retry under a failed login, insert a wait and reopen. Verify guard, message and actor order. Reject an invalid span without changing the source.

## Out of scope

Timing simulation and forced conversion of unsupported syntax.
