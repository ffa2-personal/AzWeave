# Studio integration · Phase 8

## Release boundary

Start from the Classic checkpoint `02bad1f`. Use the isolated prototype `a58a0e1` as the source for reviewed capabilities. Classic remains the only installed interface. The new navigation, preview launcher, disposable library, test client setup and automatic UI selection stay outside the branch. The next product decision is whether to offer both interfaces.

Existing files open in place. A normal save retains its native suffix. No library scan, bulk conversion or new language version is needed. Preserve original Mermaid files. A Workshop copy from D2 is an explicit, independent new file.

## Compatibility contract

| Outcome | Studio | MCP |
| --- | --- | --- |
| Inspect native text, Markdown, code and notes | Base canvas and existing label inspector | `inspect_visual` returns blocks and explanations |
| Preview a new block or explanation | Local `studioPreview` returns a checked draft for the editor | `preview_visual_edit` uses the same schema and planner |
| Apply an edit | Existing editor history and revision-checked save | `apply_visual_edit` recomputes the edit with a matching revision |
| Review selected clarification lines | The proposal endpoint accepts an explicit subset. Classic keeps its previous default. | `propose_design` takes the same subset and returns question IDs |
| Prepare a Workshop copy | `workshopCopy` checks the saved D2 revision and optionally creates a separate file | `migrate_azweave` previews a saved D2. `create_diagram` checks the candidate and source revision. |
| Discuss a saved design, review it and hand it off | Existing Workshop, Review, presentation and export controls | Same source records, design summary, evaluation, baseline, contract and Spec Kit tools |

The browser owns its current selection, undo history, local file pickers, playback and downloads because these require an interactive session. MCP works with the same saved records and revision checks. New guided controls are deferred to Phase 9. No tool was added to read-only sessions for saving. A proposal or compatibility preview alone never writes.

## Source and data safeguards

- Existing arrows keep their IDs, endpoints, labels and direction. An explanation is a display-only association. It never contributes a service dependency, an operation or an additional runtime arrow.
- On the base diagram and full SVG, dotted links follow their shapes. A named projection, alternate board or interchange export may omit them. Never substitute the full design for a missing projection. Preserve malformed metadata, report it and refuse conflicting link edits.
- Retained clarifications are public open questions. They have no inferred owner, decision, status of agreement or new companion link. Existing proposals without selection retain their previous behavior.
- D2 adoption compares the compiled body, graph, views, references, scenes and diagnostics. Add a header and preserve the routing choice. Block reserved record IDs and changed semantics. Only unknown fields and unsupported scopes with an otherwise unchanged drawing can remain as new advisories. Inline comments and speaker notes are part of the source. Private documentation stays with the original.
- A Workshop write repeats the compatibility check. The store checks the original revision again inside the write lock and creates the destination exclusively, respecting any existing documentation. On a conflict, re-read and preview again.

## Verification and rollback

Run `npm run build`, `npm test` and `npm run test:browser` using a fresh temporary `AZWEAVE_DIR`. [Core checks](../../test/content-blocks.test.mjs), [Workshop checks](../../test/workshop-copy.test.mjs), [local server checks](../../test/studio-integration.test.mjs), [MCP tests](../../test/mcp.test.mjs) and the [Classic browser round trip](../../scripts/browser-mcp-visual.mjs) cover both formats and the editor boundary.

For a separate compatibility rehearsal, extract the Phase 7 preview archive to a new folder. Use the integration branch's core, server, intelligence, schemas, knowledge, package and lock files, both entry points and `src/editor/d2-view.js`. Rebuild there and run the archived `scripts/se-import.mjs`, `scripts/workshop-guards.mjs` and `scripts/se-workflow.mjs` with temporary libraries. Keep the original preview untouched.

To revert the application, rebuild the Classic checkpoint in a separate checkout and restart the server and clients from that checkout. Retain newer saves. Earlier versions can retain explanation comments but do not display the overlay. Verify edited files on disposable copies before using a different version with a library.

## Phase 8 verification record

The integration build passed all 594 unit and integration tests and the Classic browser suite. The 31 built-in examples, converted Mermaid inputs and version fixtures matched the Classic renderer on all previously returned fields, including SVG, with the ELK preview layout. The added content inventory was excluded from that comparison. Tool names and access annotations matched all 43 read-only and 64 writer registrations. Four existing tools gained optional inputs or edit variants.

The separate archived client rehearsal used the same 99 engine, backend and supporting files as the integration branch. Review, Workshop, Presentation, Deliver, the Solution Engineer meeting and both import paths passed on temporary data. The test did not change the installed interface or access any live library.
