# Studio integration · Phases 8 and 9

## Release boundary

Phase 8 (`2100343`) established the shared engine from the preserved Classic (`02bad1f`) and isolated preview (`a58a0e1`) checkpoints. Phase 9 adds both interfaces to one integration build. Classic is the default. The archived preview launcher, test-only assistant setup and disposable libraries stay outside the branch. Any release or change to the default needs a separate decision.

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

The browser owns its current selection, undo history, local file pickers, playback and downloads because these require an interactive session. MCP works with the same saved records and revision checks. Phase 9 adds the guided controls. Interface selection belongs to each browser because a shared MCP connection cannot choose a layout for another open tab. No tool was added to read-only sessions for saving. A proposal or compatibility preview alone never writes.

## Phase 9 switching contract

- Both interfaces share the existing CodeMirror instance, source, save timer, revision and conflict state. A switch changes the controls and inspector. It never calls load, saves a copy, converts a file, clears undo or resolves a conflict.
- A normal launch defaults to Classic. Only **Remember my preference** opts in to storing `studio.experience` in local storage. After opt-in, explicit switches update it. Unchecking removes it. An explicit `#classic` or `#studio` launch overrides the preference for that opening. `#preview` remains a compatibility alias for archived walkthroughs. No draft text is stored with the preference.
- Review uses the existing per-question draft and selection. The two Workshop layouts share an in-memory reply for the same open document and matching question. Loading a document resets Workshop drafts. Unapplied story, block width or inline form edits stop the switch with guidance. Finish or close modal activities first.
- Keep the original assistant setup and permissions. Switching requires no change to the MCP contract, server write policy or source syntax.

## Source and data safeguards

- Existing arrows keep their IDs, endpoints, labels and direction. An explanation is a display-only association. It never contributes a service dependency, an operation or an additional runtime arrow.
- On the base diagram and full SVG, dotted links follow their shapes. A named projection, alternate board or interchange export may omit them. Never substitute the full design for a missing projection. Preserve malformed metadata, report it and refuse conflicting link edits.
- Retained clarifications are public open questions. They have no inferred owner, decision, status of agreement or new companion link. Existing proposals without selection retain their previous behavior.
- D2 adoption compares the compiled body, graph, views, references, scenes and diagnostics. Add a header and preserve the routing choice. Block reserved record IDs and changed semantics. Only unknown fields and unsupported scopes with an otherwise unchanged drawing can remain as new advisories. Inline comments and speaker notes are part of the source. Private documentation stays with the original.
- A Workshop write repeats the compatibility check. The store checks the original revision again inside the write lock and creates the destination exclusively, respecting any existing documentation. On a conflict, re-read and preview again.

## Verification and rollback

Run `npm run build`, `npm test` and `npm run test:browser` using a fresh temporary `AZWEAVE_DIR`. [Core checks](../../test/content-blocks.test.mjs), [Workshop checks](../../test/workshop-copy.test.mjs), [local server checks](../../test/studio-integration.test.mjs), [MCP tests](../../test/mcp.test.mjs) and the [Classic browser round trip](../../scripts/browser-mcp-visual.mjs) cover both formats and the editor boundary.

The [switching regression](../../scripts/browser-studio-switch.mjs) runs with the default browser suite. Run `npm run test:browser -- --new-studio` for the shared journeys in the new interface. The [Studio guide](../STUDIO_UI.md#switching-safely) gives the hands-on checks. In a fresh library, exercise a proposal, import, Workshop copy, customer presentation and handoff package. Check the saved source via MCP, including the original edge IDs and private documentation boundary.

For immediate recovery, choose **Return to Classic Studio**. For the next launch, clear the preference or open with `#classic`. For a build rollback, first save pending edits. Rebuild Phase 8 (`2100343`) in a separate checkout and restart from it. Retain newer saves. The older Phase 7 Classic build can retain explanation comments but does not display the overlay. Verify edited files on disposable copies before using a different version with a library.

## Phase 9 verification record

The integration build passed 594 core and integration tests, the full Classic browser suite and the shared browser suite in the new interface. Both interfaces completed the seven visual editor round trips with MCP on D2 and AzWeave. Both passed local read-only assistant setup tests with 43 tools. No client registration was needed.

The switch walkthrough covered opt-in and reset, a pending save, a failed save with invalid source, an external write conflict, undo and redo, Review and Workshop replies and unsaved scenes. A Markdown block created in the new interface was edited in Classic. Undo in the new interface restored the prior source exactly, including the explanation and original arrows.

The archived Solution Engineer walkthroughs ran against this build on disposable libraries. They covered selective clarification retention, imported diagrams, Workshop copy guards, five presentation scenes, customer ZIP privacy checks, baseline approval, contract verification and Spec Kit handoff. This is local functional verification. The default and production rollout remain separate product decisions.

## Phase 8 verification record

The integration build passed all 594 unit and integration tests and the Classic browser suite. The 31 built-in examples, converted Mermaid inputs and version fixtures matched the Classic renderer on all previously returned fields, including SVG, with the ELK preview layout. The added content inventory was excluded from that comparison. Tool names and access annotations matched all 43 read-only and 64 writer registrations. Four existing tools gained optional inputs or edit variants.

The separate archived client rehearsal used the same 99 engine, backend and supporting files as the integration branch. Review, Workshop, Presentation, Deliver, the Solution Engineer meeting and both import paths passed on temporary data. The test did not change the installed interface or access any live library.
