# AW-37 — Blank AzWeave architecture

Wave 2A · P0

## Why

An architect should be able to start with a requirement, a boundary or a service without deleting an example first.

## Scope

Default **Home → New diagram** to **AzWeave · Blank architecture** each time it opens. Keep populated templates optional. Offer Azure application, Fabric analytics, Fabric sales intelligence and Commerce landing zone as native architecture examples.

## Design

Studio and MCP share a header-only starter using the latest supported language version. The empty canvas offers **Add a service**, **Add a boundary** and **Define requirements**. The controls disappear after the first shape and return on undo. A requirement alone keeps the canvas empty.

Check boundary IDs, labels and types before applying a single undoable edit. **More design tools → Groups** can move a service into an empty boundary. Keep D2 templates available through the existing MCP keys. Use the read-only `get_template` key `blankAzWeave` for a blank architecture.

## Files

- [Language version and starter](../../src/core/azweave.mjs), [Studio creation](../../src/editor/app.js), [empty canvas](../../src/editor/architecture.js), [groups](../../src/editor/groups.js) and [MCP](../../mcp.mjs).
- [Studio walkthrough](../../scripts/browser-blank.mjs), [example comparisons](../../test/architecture-starters.test.mjs) and [MCP integration](../../test/mcp.test.mjs).

## Acceptance

- Cancel a sequence, reopen New diagram and create without changing the template. Check that the saved file has only the AzWeave version header.
- At 320 pixels wide, activate the first service action with Enter. Add Key Vault, undo and compare the file with its initial source.
- Save a workload target before adding any shapes. Create a boundary, move a service inside and reload.
- Compare the four converted examples with their original shape and edge IDs, labels and icons. Check service counts and compiler warnings.
- Retrieve the same blank source in a read-only MCP session without writing a diagram.

## Out of scope

No migration of private libraries, change to startup restoration or modification of Mermaid originals. [AW-38](AW-38-native-diagrams.md) tracks native creation for additional diagram types. The live workshop rehearsal remains a release requirement.
