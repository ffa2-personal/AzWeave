# Studio integration · Phases 8–13

[Install from main](../INSTALL.md) · [Current Studio guide](../STUDIO_UI.md) · [Classic recovery](#recovering-classic)

## Connection removal

Studio **Delete** on a selected arrow and the MCP `connection` edit share [one planner](../../src/core/component-edits.mjs) for D2 and AzWeave. It keeps both components, renumbers later parallel connections with their indexed style and ports, then recompiles and rejects the edit if anything else changed. The two differences below also apply here.

Service cards are a Studio drawing style. MCP `render_diagram` returns the engine's own drawing, because its image shows the source as other D2 tools draw it. Filtered Views keep the plain drawing too, because their SVG and PNG downloads must match the [archived exports](../../scripts/parity/exports.mjs).

Undo in Review is Studio-only because it uses the editor's history. MCP writes are checked against a revision, and an assistant reverts by applying the opposite edit.

## Component removal

Studio **Delete** and the MCP `component` edit share [one planner](../../src/core/component-edits.mjs) for D2 and AzWeave. It removes the exact components and their connections, then recompiles and rejects the edit if anything else changed. MCP previews it read-only and writes against the inspected revision. Studio applies the same result as one undo step.

Two differences are deliberate. Studio also fixes the remaining components in place, like its other canvas edits, because a person is looking at that layout. MCP leaves automatic layouts automatic. Flowchart steps keep the flowchart panel's own delete in Studio, which checks outcomes and lanes. MCP has no flowchart step editor, so it refuses and the assistant edits the source.

## Phase 13

[PR #20](https://github.com/ffa2-personal/AzWeave/pull/20) updated [verification](../../.github/workflows/ci.yml) and synchronized the designer browser test with rendering. PR updates supersede earlier verification runs for the same PR. Pushes to the former integration branch no longer run a duplicate suite. Every push to `main` runs verification independently. The full PR matrix still covers both operating systems, browser interactions, Studio and MCP parity, exports and rollback. CodeQL runs separately.

## Phase 12

[PR #19](https://github.com/ffa2-personal/AzWeave/pull/19) brought the Phase 11C Studio to `main`. Microsoft Azure Solution Engineers can design directly, revise an assistant draft and share a proposal without approving a baseline. Existing D2 and AzWeave files open in place. Save edited requirements companions separately. Classic is available from history for recovery only.

**Reading this record.** The sections below describe earlier builds and their acceptance tests. References to a pending launch, the integration branch, switching interfaces or Classic as the default describe those stages only.

## Phase 11C

**Audience** — Microsoft Azure Solution Engineers in vendor presales. These corrections keep approval optional and preserve both native formats, the existing companion workflow and the MCP tool set.

| Acceptance issue | Behavior to verify |
| --- | --- |
| Provisional workload targets | Check 99.9%, EU and 3s in customer previews and downloads. The executive summary marks each draft value provisional. Shared summary tables label the target column. The engineering brief and Spec Kit context distinguish provisional goals from verified baseline targets. Scope recorded in a public question follows that record. Never infer agreement from a value or copy slides into contract data. |
| Editable handoff | Exercise the optional Engineering source and Architect default in ZIPs. Clear all presenter notes in the delivery copy, retain scene data, comments and drawing content, and hash exactly the previewed bytes. Reject malformed story metadata when preparing source. The direct original export stays exact. |
| Separate saves | Keep unsaved companion edits visible after a diagram save. Warn before abandoning them on reload, switch or replacement. A browser download request is not proof of a completed file write. Reopen the latest JSON and verify links and owner. |
| Imported workshop | A general question omits `on` even when a finding is active. Explicit **Ask about this** and manual selection still link to the requested target. Reopen the copy, inspect through MCP and compare original D2 and Mermaid. |

Studio and MCP share summary, question, contract and Spec Kit logic. ZIP selection, presenter-note removal from a package copy, the download indicator and browser navigation guards are Studio-only because MCP reads and edits original source and accepts companion JSON inline. Keep the original, review source comments and never describe downloaded files as automatically saved. No library migration or new service dependency is required.

### Phase 11C verification record

The Windows integration build passed 607 unit and integration tests, the full Studio browser suite and all 12 workflow scenarios on disposable libraries. The export comparison allows exactly the target notice and column heading change in the AzWeave Markdown fixture. It also checks the complete document against MCP. All other comparisons retain their original checks. All four pinned builds reopened and recovered their supported fixtures.

In a replay of the fictional Fabric pilot, the default Customer package and an Engineering package with editable source excluded the presenter and documentation test markers. The packaged design kept all five scenes. The companion matched the edited JSON, the editable source matched its preview and the original diagram stayed byte-for-byte intact. This verifies local behavior only.

## Phase 11B

**The primary user is a Microsoft Azure Solution Engineer in vendor presales.** The goal is to shape, explain and share an Azure recommendation that a customer or partner can take forward. Keep manual design and editing an assistant draft equally accessible. A proposal may have open questions. Baseline approval, contracts and implementation verification remain optional.

Phase 11B consolidated the integration build on `codex/studio-integration`. Phase 12 promoted it to `main`. Studio has one navigation system. Old launch fragments and stored interface preferences have no effect. No file conversion, new MCP tool or extra presales workflow is introduced.

| Previous access | Current access |
| --- | --- |
| Sidebar and file picker | Studio menu, diagram name and Ctrl+K |
| Manual or assisted editing | Design, Insert, inspector, Code and Split |
| Explore and saved views | Views and Back to Design |
| Findings, questions, requirements and decisions | Review, including More tools for advanced checks |
| Story editor and playback | Menu beside Present and the Present button |
| Workshops, including imported D2 | Workshop, with an explicit separate copy for compatible D2 |
| Handoff and file exports | Deliver for packages and engineering tools, Export for individual files |

### Recovering Classic

For recovery from a full GitHub clone, use the commit below. Source ZIPs have no Git history. The original maintainer also pinned the final build containing Classic with the local annotated tag `studio-classic-final-9a4728e` at `9a4728ecbac081a273500e7053984ada56b3ecaa`. The independent full-history file `Classic-Studio.bundle` carries the same tag. Its SHA-256 is `D5747A4D920763128267CF4AC3570A468F988121486FA259124DBC009541B79C`. These checkpoints cover source history. They contain no unsaved session drafts.

Save edits and download working companions before leaving Studio. Use a separate directory, port and disposable library for recovery. Leave the current checkout and original designs intact.

```powershell
git worktree add --detach ..\azweave-classic 9a4728ecbac081a273500e7053984ada56b3ecaa
Set-Location ..\azweave-classic
$env:AZWEAVE_DIR = Join-Path ([IO.Path]::GetTempPath()) ([guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $env:AZWEAVE_DIR
$env:AZWEAVE_PORT = '43961'
npm.cmd ci
npm.cmd run build
node server.mjs
```

Open the restored build at `http://127.0.0.1:43961/#classic`. Check copies of saved designs before using a previous build with a library.

Existing files open in place. A normal save retains its native suffix. No library scan, bulk conversion or new language version is needed. Preserve original Mermaid files. A Workshop copy from D2 is an explicit, independent new file.

## Compatibility contract

| Outcome | Studio | MCP |
| --- | --- | --- |
| Inspect native text, Markdown, code and notes | Base canvas and existing label inspector | `inspect_visual` returns blocks and explanations |
| Preview a new block or explanation | Local `studioPreview` returns a checked draft for the editor | `preview_visual_edit` uses the same schema and planner |
| Apply an edit | Existing editor history and revision-checked save | `apply_visual_edit` recomputes the edit with a matching revision |
| Review selected clarification lines | The proposal endpoint accepts an explicit subset. | `propose_design` takes the same subset and returns question IDs |
| Prepare a Workshop copy | `workshopCopy` checks the saved D2 revision and optionally creates a separate file | `migrate_azweave` previews a saved D2. `create_diagram` checks the candidate and source revision. |
| Discuss a saved design, review it and hand it off | Existing Workshop, Review, presentation and export controls | Same source records, design summary, evaluation, baseline, contract and Spec Kit tools |

The browser owns its current selection, undo history, local file pickers, playback and downloads because these require an interactive session. MCP works with the same saved records and revision checks. No tool was added to read-only sessions for saving. A proposal or compatibility preview alone never writes.

## Source and data safeguards

- Existing arrows keep their IDs, endpoints, labels and direction. An explanation is a display-only association. It never contributes a service dependency, an operation or an additional runtime arrow.
- In Studio and MCP, dotted links follow the original visible endpoints in saved views, inherited scenarios and steps. Filtering or folding away an endpoint hides the link. Independent layers have their own IDs. Mermaid warns that it omits explanations. Never substitute the full design for a missing projection. Preserve malformed metadata, report it and refuse conflicting link edits.
- Retained clarifications are public open questions. They have no inferred owner, decision, status of agreement or new companion link. Existing proposals without selection retain their previous behavior.
- D2 adoption compares the compiled body, graph, views, references, scenes and diagnostics. Add a header and preserve the routing choice. Block reserved record IDs and changed semantics. Only unknown fields and unsupported scopes with an otherwise unchanged drawing can remain as new advisories. Inline comments and speaker notes are part of the source. Private documentation stays with the original.
- A Workshop write repeats the compatibility check. The store checks the original revision again inside the write lock and creates the destination exclusively, respecting any existing documentation. On a conflict, re-read and preview again.

## Verification and rollback

Run `npm run build`, `npm test` and `npm run test:browser` using a fresh temporary `AZWEAVE_DIR`. [Core checks](../../test/content-blocks.test.mjs), [Workshop checks](../../test/workshop-copy.test.mjs), [local server checks](../../test/studio-integration.test.mjs), [MCP tests](../../test/mcp.test.mjs) and the [Studio browser round trip](../../scripts/browser-mcp-visual.mjs) cover both formats and the editor boundary.

The [continuity checks](../../scripts/browser-continuity.mjs) exercise pending edits, failed saves, undo, draft protection and old launch links. Run `npm run test:parity` with full history for Studio workflows, exports and rollback. The export suite compares the embedded graph and rendered SVG of offline HTML against archived Classic and exercises the viewer offline. Its surrounding CSS changes with Studio. Presentation checks inspect each slide, including the embedded diagram, links and caption.

### Phase 11B verification record

The local Windows build passed all 606 unit and integration tests, the unified browser suite and all 12 workflow scenarios. Browser and MCP tests exercised the seven visual editors in both formats. The 10 D2 and 12 AzWeave export comparisons used the last build with Classic. Recovery passed against all four pinned builds for the files each supports.

The [control inventory](../../scripts/parity/controls.json) now covers 179 static controls. The separate [browser checks](../../scripts/parity/studio.mjs) exercise the diagram picker, Studio menu, Settings and the live Add question action. Only the retired shell had sidebar collapse and interface switching.

**Scope for presales.** Check the actual customer package before sharing. Its executive summary lists design targets and agreed decisions. It still omits proposed decision rationale and does not identify each provisional target as an assumption. Working requirements still need a separate companion download. This consolidation leaves those behaviors unchanged.

## Historical checkpoints through Phase 11A

The remaining sections describe earlier builds. Switching and dual-interface test instructions applied only before Phase 11B.

### Phase 9 switching contract

Phase 9 introduced the opt-in interface alongside Classic. The archived build retains the preference, same-tab switching and legacy launch links. Phase 11B retires all three.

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
| Reach existing Studio capabilities | [Captured buttons and selectors](../../scripts/parity/controls.json) and [the inventory check](../../scripts/parity/studio.mjs) match by container, ID, caption and action, including duplicates and contextual controls. The check also requires visible entry points in the new interface. This is an inventory count. Functional scenarios exercise the workflows below. |
| Switch and reopen | [Session continuity](../../scripts/browser-continuity.mjs) and [Design](../../scripts/parity/design.mjs) cover both directions, simultaneous edits, save failures, undo, drafts, Markdown, code, separate explanatory links and original arrow IDs. |
| Work with an assistant | [MCP round trips](../../scripts/browser-mcp-visual.mjs) cover seven visual editors in both source formats. [The access inventory](../../scripts/parity/tools.json) checks all 43 reader tools and 64 writer tools, including their access annotations. |
| Review and present | [Navigation](../../scripts/parity/navigation.mjs), [Review](../../scripts/parity/review.mjs) and [Workshop and presentation](../../scripts/parity/session.mjs) cover answers, decisions, ownership, checks, discussion, scenes, playback, live questions and offline slides. |
| Start from an existing diagram | [Import](../../scripts/parity/se-import.mjs) and [Workshop guards](../../scripts/parity/workshop-guards.mjs) check immutable Mermaid input, explicit D2 adoption, selected clarifications, naming collisions and stale revisions. |
| Prepare and deliver a meeting | [Solution Engineer walkthrough](../../scripts/parity/se-workflow.mjs) checks both recap paths and a complete meeting with Studio and MCP. [Delivery](../../scripts/parity/delivery.mjs) checks baseline approval, audience packages, contracts and Spec Kit. |
| Share only the intended material | [Export comparison](../../scripts/parity/exports.mjs) compares 10 D2 and 12 AzWeave downloads per interface. It checks exact native source, hashes of matching downloads, PNG pictures by visible difference and each slide’s content separately from camera framing. It inspects embedded drawings and the offline graph and checks for private markers. Source contains comments and speaker notes. Customer presentations and visible-view images exclude them. |
| Recover on a previous build | [Rollback](../../scripts/parity/rollback.mjs) builds real historical commits in temporary directories using identical locked packages. It edits files in the new interface, opens and edits them in historical Classic, then reopens in the current interface. It compares exact source after each edit, graph IDs and endpoints, link recovery and attached documentation. |

**Interface boundaries.** The archived Classic build includes its sidebar. Studio uses the shared navigation. File picking, focus, live selection, playback, browser preferences and unsaved draft recovery remain local to the browser. MCP operates on the same saved source and attachments. The installed assistant setup is tested without registering a client.

**Version boundaries.** The remote snapshot at `3a9cc57` supports AzWeave through 0.2. Its rollback fixtures use D2 and 0.2. Preserved Classic `02bad1f` and Phase 8 `2100343` also exercise 0.7 design intent. An older reader can preserve metadata it cannot display. Never downgrade a newer document to force it through an older reader.

### Running the checks

Run the build, unit tests and browser suite, followed by `npm run test:parity`. Each workflow creates a disposable library, loopback server and browser profile. To repeat a subset, use `npm run test:parity -- review session delivery` or `npm run test:parity -- exports rollback`. The runner reports each failed workflow, continues with independent checks and exits unsuccessfully on any failure.

[CI](../../.github/workflows/ci.yml) keeps Linux and Windows unit tests and runs Studio and workflow parity independently on Windows. The rollback job requires full Git history. Keep the four pinned commits reachable when publishing the branch. A shallow clone or changed dependency lock requires restoring that history or provisioning the historical dependencies separately. Never skip rollback or replace a missing snapshot with the current renderer.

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
