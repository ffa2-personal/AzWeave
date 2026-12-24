# Studio integration · Phases 8–11A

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
- In both interfaces and MCP, dotted links follow the original visible endpoints in saved views, inherited scenarios and steps. Filtering or folding away an endpoint hides the link. Independent layers have their own IDs. Mermaid warns that it omits explanations. Never substitute the full design for a missing projection. Preserve malformed metadata, report it and refuse conflicting link edits.
- Retained clarifications are public open questions. They have no inferred owner, decision, status of agreement or new companion link. Existing proposals without selection retain their previous behavior.
- D2 adoption compares the compiled body, graph, views, references, scenes and diagnostics. Add a header and preserve the routing choice. Block reserved record IDs and changed semantics. Only unknown fields and unsupported scopes with an otherwise unchanged drawing can remain as new advisories. Inline comments and speaker notes are part of the source. Private documentation stays with the original.
- A Workshop write repeats the compatibility check. The store checks the original revision again inside the write lock and creates the destination exclusively, respecting any existing documentation. On a conflict, re-read and preview again.

## Verification and rollback

Run `npm run build`, `npm test` and `npm run test:browser` using a fresh temporary `AZWEAVE_DIR`. [Core checks](../../test/content-blocks.test.mjs), [Workshop checks](../../test/workshop-copy.test.mjs), [local server checks](../../test/studio-integration.test.mjs), [MCP tests](../../test/mcp.test.mjs) and the [Classic browser round trip](../../scripts/browser-mcp-visual.mjs) cover both formats and the editor boundary.

The [switching regression](../../scripts/browser-studio-switch.mjs) runs with the default browser suite. Run `npm run test:browser -- --new-studio` for the shared journeys in the new interface. The [Studio guide](../STUDIO_UI.md#switching-safely) gives the hands-on checks. In a fresh library, exercise a proposal, import, Workshop copy, customer presentation and handoff package. Check the saved source via MCP, including the original edge IDs and private documentation boundary.

For immediate recovery, choose **Return to Classic Studio**. For the next launch, clear the preference or open with `#classic`. For a build rollback, first save pending edits. Rebuild Phase 8 (`2100343`) in a separate checkout and restart from it. Retain newer saves. The older Phase 7 Classic build can retain explanation comments but does not display the overlay. Verify edited files on disposable copies before using a different version with a library.

## Phase 11A acceptance fixes

The two P1 findings affect both interfaces. Exercise them with `npm run test:parity -- labels exports` in disposable libraries and run the full parity suite before handing the build back for acceptance.

- **Connection labels.** In Design, change the Orders API to database caption from TDS to Write order in the inspector, by double-click or with F2. Check the independent TDS protocol, all eight arrows, parallel connections, cancel, clear, undo, redo, reopen and both directions of Studio and MCP edits. Both source formats use the same validated, indexed `connectionLabel` preview. Studio commits a single undo step. MCP requires the saved revision. Sequences retain the dedicated message editor. Rich or shared labels that cannot be edited independently stay in Code to protect the original declarations.
- **Scoped content.** Order intake must display its heading and dotted link without Markdown delimiters or the excluded database. Check lists, tables, code indentation and language, sticky notes and hidden endpoints in D2 and AzWeave. Studio, presentation and MCP use the shared projection. The offline viewer reuses the sanitized drawing of each visible Markdown block because raw source can contain private comments and link destinations. Compare the exported SVG and presentation, then hide and restore the brief in the offline viewer.

The Windows build passed 606 unit and integration tests, the Classic and new Studio browser suites and all 12 workflow scenarios. The [source checks](../../test/studio-acceptance.test.mjs), [label walkthrough](../../scripts/parity/labels.mjs) and [export checks](../../scripts/parity/exports.mjs) cover both formats. A separate replay of the second acceptance assignment preserved the original eight arrow IDs, the explanatory link, the TDS protocol and the saved edits through Classic, undo, redo and reload.

Classic remains the default. An independent acceptance rerun and a production decision are separate steps.

## Phase 10 functional parity

Classic remains the default. Keep the same saved document, revision protection, source formats and permission model in both interfaces. No conversion, new tool or client registration is required. The next decision is hands-on acceptance.

### Regression coverage

| Outcome | Permanent check |
| --- | --- |
| Reach existing Studio capabilities | [194 captured buttons and selectors](../../scripts/parity/controls.json) and [the inventory check](../../scripts/parity/studio.mjs) match by container, ID, caption and action, including duplicates and contextual controls. The check also requires visible entry points in the new interface. This is an inventory count. Functional scenarios exercise the workflows below. |
| Switch and reopen | [Switching](../../scripts/browser-studio-switch.mjs) and [Design](../../scripts/parity/design.mjs) cover both directions, simultaneous edits, save failures, undo, drafts, Markdown, code, separate explanatory links and original arrow IDs. |
| Work with an assistant | [MCP round trips](../../scripts/browser-mcp-visual.mjs) cover seven visual editors in both source formats. [The access inventory](../../scripts/parity/tools.json) checks all 43 reader tools and 64 writer tools, including their access annotations. |
| Review and present | [Navigation](../../scripts/parity/navigation.mjs), [Review](../../scripts/parity/review.mjs) and [Workshop and presentation](../../scripts/parity/session.mjs) cover answers, decisions, ownership, checks, discussion, scenes, playback, live questions and offline slides. |
| Start from an existing diagram | [Import](../../scripts/parity/se-import.mjs) and [Workshop guards](../../scripts/parity/workshop-guards.mjs) check immutable Mermaid input, explicit D2 adoption, selected clarifications, naming collisions and stale revisions. |
| Prepare and deliver a meeting | [Solution Engineer walkthrough](../../scripts/parity/se-workflow.mjs) checks both recap paths and a complete meeting with Studio and MCP. [Delivery](../../scripts/parity/delivery.mjs) checks baseline approval, audience packages, contracts and Spec Kit. |
| Share only the intended material | [Export comparison](../../scripts/parity/exports.mjs) compares 10 D2 and 12 AzWeave downloads per interface. It checks exact native source, hashes of matching downloads and each slide’s content separately from camera framing. It inspects embedded drawings and the offline graph and checks for private markers. Source contains comments and speaker notes. Customer presentations and visible-view images exclude them. |
| Recover on a previous build | [Rollback](../../scripts/parity/rollback.mjs) builds real historical commits in temporary directories using identical locked packages. It edits files in the new interface, opens and edits them in historical Classic, then reopens in the current interface. It compares exact source after each edit, graph IDs and endpoints, link recovery and attached documentation. |

**Interface boundaries.** The large Classic sidebar belongs to Classic. Return to Classic to expand or collapse that sidebar. The new layout uses its own navigation. File picking, focus, live selection, playback, browser preferences and unsaved draft recovery remain local to the browser. MCP operates on the same saved source and attachments. The installed assistant setup is tested without registering a client.

**Version boundaries.** The remote snapshot at `3a9cc57` supports AzWeave through 0.2. Its rollback fixtures use D2 and 0.2. Preserved Classic `02bad1f` and Phase 8 `2100343` also exercise 0.7 design intent. An older reader can preserve metadata it cannot display. Never downgrade a newer document to force it through an older reader.

### Running the checks

Run the build, unit tests and both browser commands above, followed by `npm run test:parity`. Each workflow creates a disposable library, loopback server and browser profile. To repeat a subset, use `npm run test:parity -- review session delivery` or `npm run test:parity -- exports rollback`. The runner reports each failed workflow, continues with independent checks and exits unsuccessfully on any failure.

[CI](../../.github/workflows/ci.yml) keeps Linux and Windows unit tests and runs Classic, new Studio and workflow parity independently on Windows. The rollback job requires full Git history. Keep the three pinned commits reachable when publishing the branch. A shallow clone or changed dependency lock requires restoring that history or provisioning the historical dependencies separately. Never skip rollback or replace a missing snapshot with the current renderer.

## Phase 10 verification record

The Windows integration build passed 599 unit and integration tests, the full Classic browser suite, the shared new Studio suite and all 11 workflow scenarios. Both interfaces passed Studio and MCP round trips for all seven visual editor families in D2 and AzWeave. The export checks matched all 22 outputs per interface and the offline viewer hid and restored an explanatory link as its endpoint left and rejoined the view. All three historical builds passed rollback and recovery for the supported fixtures.

This record covers local functional checks on fictional files. Hosted CI, hands-on acceptance, release and any change to the default are separate.

## Phase 9 verification record

The integration build passed 594 core and integration tests, the full Classic browser suite and the shared browser suite in the new interface. Both interfaces completed the seven visual editor round trips with MCP on D2 and AzWeave. Both passed local read-only assistant setup tests with 43 tools. No client registration was needed.

The switch walkthrough covered opt-in and reset, a pending save, a failed save with invalid source, an external write conflict, undo and redo, Review and Workshop replies and unsaved scenes. A Markdown block created in the new interface was edited in Classic. Undo in the new interface restored the prior source exactly, including the explanation and original arrows.

The archived Solution Engineer walkthroughs ran against this build on disposable libraries. They covered selective clarification retention, imported diagrams, Workshop copy guards, five presentation scenes, customer ZIP privacy checks, baseline approval, contract verification and Spec Kit handoff. This is local functional verification. The default and production rollout remain separate product decisions.

## Phase 8 verification record

The integration build passed all 594 unit and integration tests and the Classic browser suite. The 31 built-in examples, converted Mermaid inputs and version fixtures matched the Classic renderer on all previously returned fields, including SVG, with the ELK preview layout. The added content inventory was excluded from that comparison. Tool names and access annotations matched all 43 read-only and 64 writer registrations. Four existing tools gained optional inputs or edit variants.

The separate archived client rehearsal used the same 99 engine, backend and supporting files as the integration branch. Review, Workshop, Presentation, Deliver, the Solution Engineer meeting and both import paths passed on temporary data. The test did not change the installed interface or access any live library.
