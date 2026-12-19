# AW-27 Reusable architecture patterns

**Priority** P1 · **Size** L · **Wave** 3 · **Depends on** AW-20, AW-35

[Roadmap](../ROADMAP.md) · [Delivery status and shared rules](README.md)

## Why

A full starter is too large when an architect needs to add one reviewed building block to an existing design.

## Scope

Ship two small patterns distilled from AW-20 starters. Each has versioned source, documented assumptions, external connection points and a preview of the merged result.

## Design

Research each pattern following the [agent guide](../AGENT_GUIDE.md#research-dependencies-before-design). Record checked sources, catalog revision, compatible header, required inputs and expected internal and external paths. Keep fragments local and immutable. Show assumptions before binding.

Bind each external point to an explicit existing ID. Allocate collision-free scoped IDs deterministically and rewrite internal references structurally. Reject unsupported metadata, ambiguous targets and unresolved bindings. Compile the merged copy, compare expected IDs, run AW-35 and layout checks and show the complete diff. Apply as one undo step after confirmation. Return proposed companion link changes separately.

## Files

Extend `src/core/reference-architectures.mjs` and `src/editor/reference-starters.js`. Add `knowledge/patterns/`, `src/core/patterns.mjs`, read-only MCP preview and `test/patterns.test.mjs`.

## Acceptance

1. Insert a pattern twice into a nested design. The second insertion has distinct IDs and preserves existing internal links.
2. A missing binding, incompatible header or unsupported indexed target prevents application and identifies the input.
3. Both published fixtures match their expected graph and cite checked sources. No optional component is inserted without selection.
4. Confirm and undo in Studio. The initial source returns byte for byte. Read-only preview leaves disk untouched.

## Out of scope

Remote pattern registries, cross-file D2 imports and automatic updates to inserted copies.
