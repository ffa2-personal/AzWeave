# Changelog

## Unreleased

- A first visit to the hosted Studio opens a new Orders platform example, written in language 0.7. It follows Microsoft's baseline for a zone-redundant App Service web application: one public entry through a gateway with a web application firewall, private endpoints for the API, the database and the vault, private DNS zones linked to the network, a managed identity with one stated permission, and zone redundancy. It shows a named journey, a latency objective, a data asset, agreed and proposed decisions, open and answered questions, dated assumptions and a six-scene story. The earlier Orders platform example is unchanged and still opens in the local Studio. Browsers that already hold a library keep their own copy.

- Studio has a [Windows installer](docs/INSTALL.md#windows-installer). It installs for one user without administrator rights and brings its own Node.js, so no terminal is needed. The first start downloads the Microsoft icons. Designs are saved in `Documents\AzWeave`, the folder the standalone MCP server uses.

- Saving a changed design under a new name now asks the assistant to repeat its checks, as `update_diagram` does. Pass the earlier design to `create_diagram` as `revises`. After a change, both return the customer question that the change raised in `recheck.ask`, such as who confirms a new caller, ahead of questions about parts that did not change. The caller is whoever is behind a gateway or private endpoint, and the question stays first until a question about that route is answered.

- The local library keeps a save log for each diagram ([AW-52 G6](docs/specs/AW-52-gaps.md#g6)). Every saved revision appends one line to `<file>.history.jsonl` beside the diagram: the time, the tool or `studio`, the previous and new revision and a one-line summary that names IDs only. A write refused for a stale revision is logged too, without its content. Set `AZWEAVE_CONTRIBUTOR` when starting the MCP server or the local Studio to label that session's saves; the label is a typed name and is shown as unverified. The new read-only tool `diagram_history` returns the most recent entries. The log holds no source text, is not listed, shared or exported, moves with a rename and is removed with the diagram. Existing diagrams open and save as before and gain a log with their next save; if the log cannot be written the save still stands and an MCP result carries `historyWarning`. The hosted Studio does not keep a log. The MCP server now has 69 tools. See [save history](docs/AZWEAVE.md#save-history).

- A requirements companion can state that a connection must not exist ([AW-52 G1](docs/specs/AW-52-gaps.md#g1)). A design that kept a retired call beside its replacement used to read as ready and was approved. Two new check forms are optional additions to the version 1 companion: `"op": "absent"` on `{"edge": {"src", "dst"}}` is violated while that connection is in the design, and `"op": "none"` on `{"connections": "all"}` is violated while any connection declares the stated `connectivity`, `authentication` or `protocol`. Each result lists every connection it found in `matches`. Neither takes a link to its target, an end that is not in the diagram or a connection that declares no value gives unknown and never a pass, and both block readiness and baseline approval as other checks do. `propose_design` accepts optional `proposal.map.retiredEdges`: while the draft still has one, `coverage` is `retired-present` and `canCreate` is false. Nothing is inferred from an edge a map omits. See [prohibitions](docs/AZWEAVE.md#prohibitions).

- Checks that cannot all hold are reported as one conflict without a policy pack. Two agreed requirements that ask for different values of one field on one connection, or a prohibition against a check that needs what it prohibits, appear in `report.conflicts` with both requirements and their owners, in Studio's Requirements and in `evaluate_architecture`, and block approval as `policy-conflict`. A companion that already holds two contradictory checks of agreed requirements now shows this conflict and blocker; every other companion, map, policy pack and evidence file evaluates as before, and `evaluatorVersion` stays 1.

- The GitHub Spec Kit context now includes answered questions. `architecture-context.md` lists each one in its own section with its answer and the decision it settled, marked as settled context and never as an implementation instruction. A dropped question that a requirement still links to is listed the same way. Before, `mapping.json` could name an answered question as a requirement's target while the context left it out. Open questions are unchanged, and a design without such questions produces the same files as before.

- Review stops asking three questions that an `.azweave` design already answers ([AW-52 G4](docs/specs/AW-52-gaps.md#g4)). `managed-sql` is settled when every authenticated call from the app to the database uses managed identity and declares the app's permission on that database. `private-dns` leaves out a private endpoint whose network has a linked `Microsoft.Network/privateDnsZones` service. `backup-target` accepts a connected replica of the same service in another region. `review_design` lists each such fact in a new `settled` list, apart from `findings` and `warnings`, so a reviewer can check it. Review now also asks `availability-redundancy` when a service states `redundancy: none` under an availability target of 99.9% or more ([G2](docs/specs/AW-52-gaps.md#g2)); it used to ask only when the field was absent. Plain `.d2` files and other `redundancy` values behave as before.

- Mermaid and compiled D2 exports of an `.azweave` design now say what they leave out. `export_mermaid` and `compile_azweave` return `omitted` with the number of decisions, questions and assumptions, and `requirementLinks: "unknown"` because no companion is read. `compile_azweave` also returns a `notice` that compiled D2 keeps source comments and presenter notes verbatim. Studio shows the same counts and notice in the **Export** dialog. The exported text, `warnings` and `idMap` are unchanged, and a `.d2` source returns no `omitted` ([G9](docs/specs/AW-52-gaps.md#g9)).

- A rename now carries into the records that depend on it. `rename_node` with an inline `spec` also returns `companion.spec`, that companion with its link, check and policy binding targets on the new ID, and `companion.rewritten`, the targets that changed. It is a proposal to review and save: AzWeave still writes no companion file, and without `spec` the result is unchanged. When a design is compared with an earlier baseline, in **Deliver → Baseline & approval** and MCP `verify_baseline` and `prepare_baseline`, a component that was renamed since is listed as `Probably renamed service db → orders_db (inferred from the same service and label, not recorded)` and its later changes appear under the new ID, where it used to read as one service removed and another added. `verify_baseline` also lists the pair in `diff.renamed`. The match needs the same service or boundary kind and the same label, unique on both sides; anything else stays removed plus added. Baseline records and their schema are unchanged.

- Evidence with an expiry is read for a requirement verified by review ([G5](docs/specs/AW-52-gaps.md#g5)). A security requirement that a reviewer accepted on an expired report used to read as satisfied, and its baseline was approved. Add a record without `measuredMs` to the evidence bundle, with optional `capturedAt` and `expiresAt`: past its expiry the requirement is `unknown` in Studio, `evaluate_architecture` and review readiness, and `prepare_baseline` and `approve_baseline` refuse with `evidence-unknown`. Current evidence never replaces the reviewer's acceptance. Evidence without dates, a review requirement without evidence and every existing evidence file behave as before. Evidence still binds to the whole design digest; a `mismatched` reason now says that the design changed since the evidence was recorded, not that the evidence is wrong. See [dated evidence for a review](docs/AZWEAVE.md#dated-evidence-for-a-review).

- An architecture evaluation ([AW-52](docs/specs/AW-52-evaluation.md)) measures AzWeave on synthetic fixtures: seven progressive requirement changes, nine deliberately defective designs with controls, a six-month history, round trips through Studio edits, MCP, the implementation contract, Spec Kit, Mermaid and D2, and the benchmark scorer. Run `node scripts/evaluation-report.mjs` to print the observations. The [scorecard](docs/specs/AW-52-results.md) ranks the gaps and the [gap specs](docs/specs/AW-52-gaps.md) describe fixes. No product behaviour changed. Fixtures for eight enterprise scenarios and six reasoning probes are ready for live runs, which have not been made.

- The benchmark scorer `scripts/aw50-score.mjs` now refuses a misspelt or padded product or case name. It used to drop the rows and could still report the target as met. It also takes repeated runs and counts the median per case, names every failed gate, and reports a lead measured on different models as not comparable.

- The AW-50 competitive benchmark now scores architectural intelligence first: correctness 20%, requirements discovery and traceability 20%, decisions and rationale 15%, change impact 15%, handoff 15%, agent efficiency 10% and visual quality 5%. A diagram must also pass a presentable gate: readable and technically accurate. `scripts/aw50-score.mjs` splits each product's points into Design, Decide, Deliver and Agent, and refuses a worksheet made with the earlier weights.

- Updated the AzWeave mark in Studio, Story, standalone HTML exports and hosted previews. Exported diagram artwork stays unbranded.

- A diagram that uses a name D2 removes in 1.0, such as `shape: sequence-diagram` or `sql_table`, now says so with the replacement to use. The warning appears in Studio and in the `warnings` of the MCP tools that compile, inspect or save a diagram, as `d2-deprecated`. The file still works and is not rewritten.

- New sequence diagrams are declared with `layout: sequence`, the form D2 keeps in 1.0. This covers Studio, the templates and snippets, Mermaid import and the D2 guide. Files written with `shape: sequence-diagram` or `shape: sequence_diagram` still open and are not rewritten. A diagram that already uses `layout: sequence` is now recognised as a sequence, also as a board or inside a larger diagram. AzWeave versions before this one cannot open a `layout: sequence` file.

- A TALA diagram that includes a person is arranged once, not twice, so it appears in about half the time. The drawing is unchanged.

- Diagrams are drawn with D2 0.12.1 (`@d2lang/d2` 0.5.1). TALA layouts are faster: 1.5 to 2.6 times on small examples and about 4 times on a 44-shape example, which went from 47 to 12 seconds. Run `npm ci` after updating. Stored TALA layouts are made again once. Sequence diagrams have D2's new look, with numbered messages and rounded participants, and a tooltip can be opened from the keyboard. D2 now reserves the word `layout`: a diagram with a shape keyed `layout` no longer compiles until the key is quoted (`"layout"`) or renamed.

- A TALA layout that finishes while Studio draws the temporary ELK preview is now shown at once. Studio used to show ELK with "TALA is still arranging" first, then redraw. If a newer change stopped the layout, Studio now says it was interrupted and no longer restarts it.

- **Connect assistant** sets up GitHub Copilot in VS Code and the terminal together. It uses `copilot mcp add` when Copilot CLI is installed, and **Manual setup** gives the entry for `~/.copilot/mcp-config.json`. An existing `azweave` entry is kept. If Studio added AzWeave to VS Code before, [remove the old entry](docs/MCP.md#connect).

- A person in a diagram keeps one size and its proportions instead of stretching to fit its name, and in Studio it matches the service cards beside it. A size you set is kept. If a layout has no room for a long name, the figure stays as wide as before.

- `get_agent_guide` now returns a short workflow by default. Ask for one section with `topic`, search with `query`, or use `topic: "all"` for the full guide. It no longer lists D2 topics; use `d2_reference` for those.

- `review_design` accepts `detail: "summary"` for a short result that keeps every open item, conflict and warning, and `finding` for the evidence behind one of them. The summary includes a closing line with the first customer question, also for a quick sketch. The default result still has every field.

- Review shows what to ask the customer first, why it matters and how many items remain. Studio's Findings and MCP's `review_design` use the same order, and keep agreed and proposed decisions apart. All findings remain available.

- `create_diagram` and `update_diagram` accept `expectedNodes` and `expectedEdges`. They refuse to save a design that lacks a required component or connection and report `coverage`.

- `compile_azweave` and `validate_d2` report `coverage` as `matched`, `missing` or `unknown`. Without a dependency map `expectationsMet` is now `null`; it used to be `true`. `inspect_diagram` always returns `null` because it takes no map.
- When a new customer answer changes a saved design, assistants are asked to show the change with `compare_designs` before saving.

- `update_diagram` tells the assistant to repeat its checks when components, connections or services change. The startup instructions now cover quick sketches, open review findings and what counts as agreed.

- Studio returns now refuse to replace a different filename even if both originals had identical content. Comparison remains available.

- Review a candidate against an independent dependency map through the optional `proposal` argument of `propose_design`. Existing Orders calls remain supported.

- The MCP `design_architecture` prompt asks assistants to clarify consequential choices, explain assumptions and surface unresolved review findings. Use `mode: "quick"` for a sketch without an interview.

- A link to [azweave.com](https://azweave.com) now has a title, description and preview image, and the first visit says what AzWeave is for. Search engines get a `robots.txt`, a sitemap, a canonical address and structured data.

- Assistants can open a design in the hosted Studio with `open_in_studio`. Studio asks before it keeps a copy, and the design is not sent to a server. A [standalone MCP server](docs/MCP.md#connect-without-a-clone) needs no clone or build and is available as a preview.

- A web build of Studio runs the whole editor in the browser and saves diagrams there, with no login or server. Build it with `npm run build:web` and test it with `npm run test:hosted`. The pilot runs at [azweave.com](https://azweave.com) on [Azure Static Web Apps](docs/HOSTING.md). It has no assistant connection or local folder.

- [Resize a component or group](docs/STUDIO_UI.md#resizing-a-component-or-group) by dragging a corner or entering its width and height. **Reset size** returns to automatic sizing. MCP offers the same `size` edit.
- Press **Ctrl+F** in the code editor to [search the whole file](docs/STUDIO_UI.md#searching-the-code).
- Give your assistant a file you edited and downloaded from the hosted Studio, and it can [show what changed and save it](docs/MCP.md#open-a-design-in-studio). If the original also changed, nothing is overwritten.
- `open_in_studio` can include attached notes and snippets when you ask for them. Studio shows how many before you add the design.
- Shapes can be selected and moved in Firefox.
- The implementation contract and Spec Kit files keep API routes such as `GET /orders/{id}` and `/health`. Text with a route was replaced by `[withheld]` before, including accepted criteria. Local paths and links are still withheld.
- Mermaid import reads entity codes such as `#quot;` and `#35;` as the characters they stand for, so labels with quotation marks and other special characters survive an export and re-import.
- Mermaid sequence diagrams also read named codes such as `#lt;` and `#amp;`, and importing an empty Gantt schedule says that it is empty.
- Mermaid export keeps shapes and groups whose quoted ID contains a dot, such as `"api.contoso.com"`. They were left out before.
- **Reopen question** no longer leaves the decision it led to marked as agreed. The decision returns to `proposed` and stays linked, the old answer leaves the file and stays in the form to revise, and **Undo** restores both. `record_question` with `status: open` does the same and reports it.
- Mermaid import accepts nodes named `fill`, `stroke`, `font` and other D2 style words, and Gantt schedules that contain `|`. Both failed to convert before.
- A link to a shape that is not in the diagram is left out of a Mermaid import or export, with a warning. It used to become a link for the whole diagram.
- A question you cancelled or undid in **Add question** is no longer added when you press **Enter** in another dialog, such as Quick find.
- `check_layout` no longer reports a connection as running through the label of the shape it ends at when the label fits its box. It now measures a label by the width of its letters, so it also finds lines over wide labels that it missed before.
- `check_layout` checks one layer, scenario or step when given its `board` key. It reports board text that would be too small to read in Present, and so does **Views → Check layout** in Studio.
- `render_diagram` returns a PNG with `output: "png"`, so assistants that can't view SVG can check a drawing. It works offline and leaves out the SVG unless `includeSvg` is true. Warnings name blank icons and characters the fonts lack.
- MCP results are shorter. `azweave_reference` lists topics and returns one at a time or searches them, and `inspect_visual` cuts long labels unless `fullLabels` is true. The full guide is still available as a resource.
- `create_diagram` returns the full path of the new file and `list_diagrams` returns the library folder with the filenames in `items`. Reconnect MCP clients to pick up these changes.
- [Boards open as pages in **Views**](docs/STUDIO_UI.md#opening-boards), with zoom and pan. Links such as `link: layers.details` open the board from the drawing and no longer cause a warning.
- [Zoom and pan a scene in Present](docs/STUDIO_UI.md#zooming-while-presenting) with the mouse, trackpad or keyboard.
- A shape with a link that Studio can't open, such as a link to a missing board or a file, can be selected and moved. Studio and MCP warn about these links.
- In a flowchart, **Delete** on a step now lists the connections that go with it and waits for **Delete step**, with **Cancel** in focus, as the panel button does.
- **Ctrl+C** copies text you selected on the page, such as an ID in the inspector. It used to copy the selected shape to the canvas clipboard.
- Flowchart visual edits work on files with Windows line endings and keep them. Renaming a node, changing routing and resizing or locking shapes keep them on the metadata lines too, and **Load version on disk** no longer rewrites such a file.
- A damaged `# @azweave`, `# @story` or `# @flowchart` comment reports its line and which comment to check in Code, not a raw JSON error.
- A first-line comment such as `# AzWeave export of the Contoso design` is no longer mistaken for a version header.
- Comparing designs reports a connection written `b <- a` once, as `a → b`. It was listed twice, once in the wrong direction.
- A person shape takes connectors on its left and right outline as well as its top and bottom, so its lines are routed even when the label under it blocks the bottom edge.
- `check_layout` measures labels in the fixed-width font (`style.font: mono`) at their real width, so a line across the end of such a label is reported.
- MCP tools refuse an argument they do not define and name the accepted ones. They used to ignore it and report success. Reconnect MCP clients to pick up the stricter schemas.
- MCP over HTTP checks the token before reading a request, accepts requests up to 32 MiB so a full-size diagram can be saved, and answers bad or oversized requests with a short JSON error, not an error page.
- On Windows, a save retries when another program briefly has the file open. If the file stays busy, Studio and MCP say to try again and no longer show a raw `EPERM` error.
- Studio fixes: **Focus on subgraph** zooms to the group you chose; Quick find no longer lists every item when you type part of “undefined”; notes in the file dialog are no longer in error red; workload targets show names such as “Recovery time”; Tab follows the on-screen order of Canvas, Split, Code and of the canvas tools; on a narrow window the Review count stays on its tab and the save status is kept as a tooltip and for screen readers; exporting Mermaid without warnings shows no empty message.

- Select a service and press **Delete** to [remove it with its connections](docs/STUDIO_UI.md#removing-a-service) in one undoable step. MCP offers the same `component` edit. Services that a question, decision, journey, scenario or step depends on stay until you change that link.
- **Delete** also [removes a selected connection](docs/STUDIO_UI.md#removing-a-connection) and keeps both services. MCP offers the same `connection` edit. Pressing it on a group now explains what to do.
- **Ctrl+Z** and **Ctrl+Shift+Z** work in Review, and dropping a question offers **Undo**.
- A decision recorded from an answer starts with a title that gives the question and the answer, so a summary shows both. **Enter** submits the short forms in Review.
- **Suggestions** lists changes to the design before links to documentation.
- A new connection is selected as soon as you draw it. Press **F2** to name it.
- **Ctrl+Enter** saves an answer in Review. **Cmd+S** and **Cmd+Enter** work on a Mac.
- In Review, keyboard focus stays on the tab you moved to and **More tools** stays open while the checks load.
- While the code is invalid, Studio keeps the last question count instead of showing zero.
- Opening the inspector keeps the selected box in view and clear of the toolbar, without changing the zoom.
- Decision and question icons in the inspector show their status, so a superseded decision no longer looks agreed.
- Review no longer reports an identity as unused when the arrow follows the data into the service that signs in.
- Scrolling pans the Studio canvas. Pinch or **Ctrl**+scroll zooms, and [Settings](docs/STUDIO_UI.md#moving-around-the-canvas) can restore wheel zoom.
- Changes saved by an assistant load without resetting zoom, selection or undo.
- Services with long or very short names, or names that a layout moved outside the box, use the same Studio card. So do the drawings in **Review → Compare**. Names placed with `label.near` stay put.
- Review keeps showing service names after an answer is saved.
- Exporting a large diagram as PNG no longer freezes Studio, Explore or the offline viewer. Closing a table or class designer no longer takes focus back from a control you have already moved to.

- Compare two designs for the same workload in **Review → Compare** or with the read-only MCP tool `compare_alternatives`. See both drawings, the architecture differences and the review questions that only one design raises. Different targets, requirements or missing companions are flagged first. Two Orders API examples compare App Service with Container Apps.

- [Install Studio locally](docs/INSTALL.md) from a ZIP or Git checkout. The guide covers first-save verification, separate requirements files, custom libraries and updates.
- [Phase 13](docs/specs/Studio-integration.md#phase-13) cancels obsolete PR verification runs and keeps the full test matrix. The designer walkthrough waits for rendering before interacting with the diagram.

- Edit an individual arrow label in Studio or MCP while keeping its protocol and other connections intact.
- Preserve formatted Markdown, code and sticky notes in scoped views and presentations. Offline views reuse the public Markdown drawing.

- Studio and MCP now show explanatory links in saved views and inherited boards when both endpoints are visible. Presentations hide or dim them with their endpoints. Mermaid exports warn when these links are omitted.

- One [Studio](docs/STUDIO_UI.md) for Microsoft Azure Solution Engineers in vendor presales. Legacy bookmarks open the same editor. [Phase 12](docs/specs/Studio-integration.md#phase-12) brought the unified editor to `main`. [Recover Classic separately](docs/specs/Studio-integration.md#recovering-classic) only when needed.

- [Studio integration](docs/specs/Studio-integration.md) adds shared support for standalone content, explanatory links, selected proposal questions and revision-checked D2 Workshop copies. Restart local MCP clients after upgrading to pick up the optional inputs.

- MCP now inspects, previews and applies edits for all seven visual editors (AW-39 through AW-45). `render_diagram` can render one saved view or board. Reconnect existing MCP clients to discover the new tools.

- [Visual editing in Studio](README.md#design-tables-classes-and-layouts) now includes table and UML designers, advanced sequence controls, reusable styles and grid layouts. Save named views, author scenarios and cumulative steps, and present them in either diagram format. MCP `inspect_diagram` reports saved views and `set_story` accepts their IDs.

- New flowcharts, sequences, simple diagrams and workshops default to `.azweave`. Select D2 in **File format** for a portable drawing. Both formats support visual sequence edits and swimlanes.

- AzWeave 0.7 adds [design intent](docs/AZWEAVE.md#design-intent) to Studio and MCP. Trace declared asset use and permissions, test a single journey failure and review assumptions against an explicit date. Handoffs and comparisons include these declarations.

- **New diagram** starts with a blank AzWeave architecture. Add a service, a boundary or requirements from the empty canvas. Azure application, Fabric analytics, Fabric sales intelligence and Commerce landing zone now use catalog services in `.azweave` examples. MCP clients can request `blankAzWeave` through `get_template`.

- AzWeave 0.6 adds [interaction and delivery](docs/AZWEAVE.md#interaction-and-delivery) to directed calls. Edit them in Studio or with MCP `set_interaction`. Review flags declared `at-least-once` delivery for a discussion of duplicate handling.

- AzWeave 0.5 adds [scoped latency objectives](docs/AZWEAVE.md#scoped-latency-objectives) for journeys and services. Edit them in Studio and MCP, link requirements by ID and review changes in summaries, comparisons and handoff files.

- Attach [Markdown notes and code snippets](docs/AZWEAVE.md#attached-documentation) to nodes and directed connections in Studio and MCP. Both formats support selected JSON sharing. Ordinary diagram exports omit attachments.

- AzWeave 0.4 adds [ordered journeys](docs/AZWEAVE.md#named-journeys) in Studio Review, MCP, summaries and semantic diffs. Preview the upgrade before opting in.

- AzWeave 0.3 preview adds stable names for parallel calls, operation-specific decisions and questions, and targeted Studio and MCP edits. A read-only upgrade preview and pinned compatibility fixtures cover older language versions. See [named operations](docs/AZWEAVE.md#named-operations).

- AW-36 adds visible Markdown and code labels in Studio and MCP for `.d2` and `.azweave`, with a live preview, language selection and revision-checked MCP edits.

- AW-23A adds blank and mortgage intake flowcharts in Studio, with a shape palette, labelled branches, connector editing, retry loops and advisory process checks. AW-23B adds swimlane ownership, confirmed moves and matching SVG and PNG exports for flat flowcharts.

- AW-22 adds ordered sequence editing, request and reply styles, and guarded alternatives. Single-level Mermaid login branches survive conversion.

- Studio uses shared control styles, higher contrast, visible keyboard focus and responsive layouts. Dialogs, icon selection, split resizing and diagram editing have [keyboard workflows](README.md#keyboard-and-display-options).

- Wave 1 (AW-34, AW-35 and AW-10) adds the [Orders proposal and guided Studio workshop](docs/WORKSHOP.md#guided-orders-workshop), read-only MCP `propose_design` and [two source-backed dependency checks](docs/MCP.md#dependency-coverage) for SQL and Key Vault identity declarations. Drafts, questions and review findings remain separate from approval.

- Updated the [roadmap](docs/ROADMAP.md) and [engineering backlog](docs/specs/README.md#planned-work) with five delivery waves, pilot criteria and visual editing milestones. Wave 2A covers flowcharts, swimlanes and sequence editing. Architecture decisions move to Wave 2B.

- Studio is the only editor and opens with Home, Design, Explore, Review, Requirements, Handoff and Present. Older layout preferences and URL fragments now open Studio.
- Try **Orders platform** for a workshop with linked questions, decisions, requirements and five presentation scenes. An `.azweave` scene with `openQuestions: true` includes the current open questions in the presentation and its HTML export. The editor and MCP `set_story` support this option.
- Explore **Commerce landing zone** with 34 components and 55 connections. Quick find zooms to a selected component or connection. Scoped IDs distinguish repeated component labels in connection lists.
- Studio now exports interactive Explore as a single offline HTML file for `.d2` and `.azweave` base architectures. The read-only `export_offline_viewer` MCP tool returns the same standalone viewer. Recipients can reveal all folded and filtered content.
- Intelligence reuses the compiled preview and shares a review across tabs and reopens. Architecture checks run separately from drawing. For unpinned TALA diagrams, Review, Changes, summaries and handoffs can use ELK to read the graph while TALA arranges the preview.
- AzWeave 0.2 adds owner, environment, tier, data classification, encryption, latency and throughput. Review highlights sensitive data on public connections and asks how performance targets were tested. Check existing 0.2 diagrams for children using the new field names.
- MCP adds `prepare_customer_meeting`, `notes_to_azweave` and `whats_undecided`. Editor and MCP review questions default to the declared service or caller owner.
- **Connect assistant** can install the local Claude Code plugin with two skills and four commands. The build also generates VS Code prompts and Codex instructions. Plugin access defaults to read-only.
- `set_field` preserves line endings, quote style and trailing comment spacing. Supply a zero-based `edge.index` to change or remove a field on one of several parallel connections.
- `rename_node` and editor group moves update inline decision and question targets. Pass an optional inline `spec` to `rename_node` to review affected requirements and suggested link changes. Companion files stay untouched.
- The compiler reports misplaced semantic fields. The editor and MCP also flag mismatches between declarations and the rendered base diagram.
- Baseline comparisons and approved export errors explain when a catalog change requires a fresh review.
- When an assistant or another tab saves a file you are editing, the editor stops autosaving and asks whether to load the version on disk (Undo restores your edits) or keep yours. A brief write lock held by another process is retried instead of failing the save, and a lock left by a process that exited is cleared on the next write. MCP reports a busy lock as a retry rather than a revision conflict, and a missing build file no longer appears as "Diagram not found."
- The pre-AzWeave names are gone: use `AZWEAVE_DIR` and `AZWEAVE_MCP_TOKEN` (the `KNOTFIN_*` fallbacks were removed). The library write lock is now `.azweave-write.lock`, so restart any editor or MCP server started from an older checkout.
- `npm test` runs the MCP and CLI integration tests concurrently, cutting a full run from about two minutes to about 30 seconds.

## 1.1.0-preview.1 — AzWeave language v0.1

- Prepare [GitHub Spec Kit planning files](docs/SPEC_KIT.md) from a verified contract in Baseline or with the read-only `prepare_spec_kit_context` tool. Preview the architecture context, checklist and task and test mapping. Changed or removed IDs keep their existing references for human review.

- Compare an approved contract with one [offline implementation snapshot](docs/AZWEAVE.md#compare-implementation) at a time in Baseline or via `compare_implementation`. Review changes to region and system-assigned identity alongside linked requirements and decisions. Declared infrastructure and observed inventories produce separate reports.

- Apply local [policy packs](docs/AZWEAVE.md#policy-packs) in Requirements, MCP and the CLI. Pin each pack by version and SHA-256. Every rule needs a binding or a documented exclusion. Conflicting constraints block approval and fail CI. Baseline comparisons and implementation contracts include pinned revisions and exclusions.

- Preview and download an [implementation contract](docs/AZWEAVE.md#implementation-contract) from **Intelligence → Baseline** or request it with the read-only MCP tool `build_contract`. Approved exports replay the review and check evidence freshness at export. Drafts carry a warning. The package includes a Markdown brief and hashes for each file.
- Run [architecture checks in CI](docs/ARCHITECTURE_CI.md) with `node bin/azweave.mjs check`. The editor and `evaluate_architecture` show the same readiness, blockers and default and strict exit codes. A default exit of 0 can still mean an incomplete review.

- Compare a user-supplied recovery drill with a `recovery-time` goal. Set `verification` to `observation`, select an [evidence bundle](docs/AZWEAVE.md#evidence) in **Intelligence → Requirements**, and enter the evaluation time in UTC. Results appear separately from model checks in Intelligence, design summaries and MCP reports. An agreed mandatory observation blocks approval until a current measurement for the reviewed design meets the goal. Verification can flag expired evidence without changing the approved record. AzWeave never opens evidence references or attests measurements.

- Review an `.azweave` design against its requirements companion, approve it under a reviewer's name and keep the result as a baseline record. **Intelligence → Baseline** lists everything that blocks approval by ID: a problem in the companion, a broken link, an agreed mandatory requirement that nothing addresses, a check on one that is violated or unknown, or an unanswered question listed in the new companion section `blockingQuestions`. A recorded decision never clears a failing check. The reviewer accepts each criterion, gives a name and a UTC time, and exports `<stem>.baseline-<digest>.json`. Select a previous baseline file to see what changed since, which requirements to review again and which links no longer resolve; approving the new candidate supersedes the earlier record without changing it. Assistants get the same records from the MCP tools `prepare_baseline` and `verify_baseline` (read-only) and `approve_baseline` (write sessions only, and only on the user's explicit instruction), with every input inline and nothing written to the library. The same inputs and times give the same record, byte for byte. A baseline covers the declared design only: no identity is verified, nothing is signed, and it says nothing about what is deployed. See [baselines](docs/AZWEAVE.md#baselines).
- State what a requirement expects of the design and get the same answer every time. A `checks` section in the `<stem>.spec.json` companion compares one declared field with an expected value: a service's `region` or `identity`, or a connection's `connectivity`, `authentication` or `protocol`, using `eq` or `in`. **Intelligence → Requirements** shows a summary such as `1 satisfied · 0 violated · 0 unknown`, and lists each check under its requirement with the expected and observed values and the reason. A value that is missing, not in the recognized list, or on a connection that cannot be matched to the source is `unknown`, never a pass, and a recorded decision or question does not turn a violated check. A requirement can set `"verification": "model"`, and is reported until it has a check. Assistants get the same results from the read-only MCP tool `evaluate_architecture`, with a per-requirement status and a `scope` sentence. A check describes what the `.azweave` file declares on the base diagram, not a deployment or a compliance result. A checked example ships as `Orders API private.azweave` with `Orders API private.spec.json`. See [checks](docs/AZWEAVE.md#checks).
- See which requirements to review again after a change. With a companion selected in Intelligence → Requirements, the **Changes** tab lists them and why: a linked connection that changed `connectivity`, `authentication` or `protocol`, a linked service, boundary, decision or question that changed, a goal a requirement references, a link whose target is gone, or a requirement whose wording, priority, links or checks changed. Moving a shape or changing a label names nothing. **Export → Design summary (.md)** then also lists each active requirement with its status, priority, acceptance and links, how many agreed mandatory requirements are traced, which are not, and which links are broken; it shows where a requirement is addressed, never that it is met. Assistants get the same results by passing the companion inline as `spec` to `compare_designs` and `design_summary`, and from `evaluate_architecture` with `previous`. Without a companion all three behave as before.
- Link each requirement in a `<stem>.spec.json` companion to the part of the design that addresses it: a service, one connection, a decision or a question. **Intelligence → Requirements** now shows how many agreed mandatory requirements are traced, such as `1/2 (50%)`, lists each requirement's links, reports a link whose target is missing, and lists decisions no requirement points to. A question or a decision that is not agreed is shown as context and adds no coverage. Links use exact IDs and a connection's direction, are never matched by label and are never rewritten; after a rename the link is reported until you edit it. Assistants get the same result from the read-only MCP tool `evaluate_architecture`, which takes the companion as inline content and can compare two revisions to name the requirements to review again. The companion schema is published as `azweave://schemas/architecture-spec-v1`. A link shows where a requirement is addressed, not that the design meets it. See [links](docs/AZWEAVE.md#links).
- Review findings no longer disappear when you close Intelligence. In an `.azweave` file, **Track question** turns a finding into an open question and **Record decision** records what was decided; in **Questions** you can **Answer**, **Drop** or **Promote to decision**. Each action edits only that record in Code, can be undone with Undo and is saved as usual; the first record upgrades the file to `# azweave: 0.2`. Findings already covered by a decision or question are shown dimmed with the record that covers them. Assistants get the same loop over MCP: `record_question` and `record_decision` add or update one record under a revision check (write sessions only), and `review_design` marks covered findings with `tracked`.
- Keep customer requirements beside an `.azweave` file in a `<stem>.spec.json` companion. Each has a stable ID, kind, priority, status and acceptance text, and can name a goal in the source. **Intelligence → Requirements** reads a companion you select, shows each goal's current value, lists goals no requirement references and reports problems by record and field. The file is never changed or stored, and existing sources compile as before. See the [format](docs/AZWEAVE.md#requirements-companion).
- **Existing `.azweave` drawings change.** Clear lines routes connections around shapes, group titles and captions, leaving the source and box positions alone. Choose **Engine lines** beside the layout menu or add `# @routing engine` to opt out. `.d2` files opt in with `# @routing clear`. Dragging a box reroutes its connections until you release it. The router respects fixed sides and leaves connections to table rows and class members to D2.
- The base drawing, layers, scenarios and steps share a limit of 3,000,000 routing search steps. Explore lists connections that kept their original routes. The read-only MCP tools `render_diagram` and `check_layout` use the same base drawing and report how many child boards they skipped.
- Fixed a Dagre rendering error for manual positions and fixed `# @ports` sides, including plain `.d2` files. D2 now receives a polyline for these paths, avoiding the `route must contain 1+3n points` error.
- Two connections crossing on straight runs are no longer a conflict. `check_layout` returns them in `crossings` with a `crossingTotal` and no fix, and **Check layout** in Explore counts them separately. A crossing on a bend is the new `crossing-on-bend` issue. `check_layout` also returns `routing` and `unrouted` for routed files. **Improve connectors** is offered only for drawings that use the engine's lines.
- See what changed in the architecture, not in the text. **Intelligence → Changes** lists the differences since you opened the file, such as `Recovery point: 15m → 5m`, `Decision sql-auth: proposed → agreed` or `api → db: connectivity added (private)`. Assistants get the same summary from the read-only MCP tool `compare_designs`, for any two saved files or drafts. A renamed shape is reported as a rename. Moved shapes, ports and other layout edits are ignored.
- Slow TALA layouts now finish. The editor shows ELK while TALA works in the background, switches to TALA when it is ready and stores the result in `.azweave-cache` beside your diagrams, so an unchanged diagram reopens immediately.
- Assistants can now see and check a drawing over MCP. `render_diagram` returns the diagram as a standalone SVG resource with its size and inventory, and `check_layout` reports crossed labels, connectors through shapes, overlaps, oversized containers and tiny icons with the IDs involved and a suggested fix. The `polish_diagram` prompt fixes one issue at a time. Both tools are read-only and run offline. PNG export still needs the editor.
- Start a file with `# azweave: 0.2` to opt into language version 0.2. Files without a header, or with `# azweave: 0.1`, keep their meaning. Unsupported versions are rejected, and misspelled fields and requirements such as `identiy` or `recovery-pont` get an `unknown-field` or `unknown-requirement` suggestion.
- Added 24 Azure service profiles, including Container Apps, Front Door and Azure Managed Redis. Review asks how origins prevent direct access when Front Door or Application Gateway routes to compute.
- Added 19 data, analytics and AI service profiles, including Fabric Warehouse and Eventhouse, Azure Databricks, Foundry Models, Azure AI Content Safety and Power Apps. Review asks where prompts and responses are filtered when an app calls a generative model directly.
- Added 9 security, governance and resilience service profiles, including Microsoft Sentinel, Defender for Cloud, Azure Policy, Recovery Services and Backup vaults and Azure Managed Grafana. When an `.azweave` file declares a recovery time or recovery point and shows no vault, review asks which service protects each data store.
- A bare resource type that other products share, such as `Microsoft.Cdn/profiles` or `Microsoft.Network/virtualNetworkGateways`, now reports `shared-resource-type` instead of choosing Front Door or VPN Gateway. `service_catalog` returns VPN Gateway's `properties.gatewayType` rather than a `kind`.
- MCP clients can complete diagram names and prompt arguments, read diagrams as `azweave://diagrams/{name}` resources, read a `.azweave` model with its JSON schema, and, over stdio, subscribe to file changes.
- In `# azweave: 0.2` files, record why the design looks the way it does in `decisions: { ... }` and what is still undecided in `questions: { ... }`. Both stay out of the drawing, appear in the model and in Intelligence, and warn when their target no longer exists. The Intelligence button shows the number of open questions.
- For `.azweave` files, Review compares requirements with declared fields: a region outside the data residency geography, availability or recovery point targets without declared redundancy, and managed-identity calls without a declared identity. Each is a sourced question, and an unrecognised region or residency value produces none.
- **Export → Design summary (.md)** writes the handoff document for a workshop: requirements, decisions by status, open and answered questions, the Review questions no record tracks yet, services, connections and references. Assistants get the same Markdown from the read-only `design_summary` tool. The text depends only on the source, and `.d2` files are summarized from their topology.
- Start from a Microsoft baseline. **New diagram** offers five reference architectures as `.azweave` starters: App Service baseline, AKS baseline, chat with RAG on Microsoft Foundry, Fabric medallion lakehouse and hub-and-spoke network. Each names its Microsoft Learn source and the date it was checked, keeps requirements as placeholders and lists the baseline's usual open questions. Assistants read them with `list_reference_architectures` and `get_reference_architecture`, which are read-only.
- **Improve connectors** can detour straight spans between rounded corners without flattening the curves.
- **Improve connectors** also reroutes straight lines that a layout draws as curves, keeps a caption on or beside the span it moves, and runs faster on large diagrams. Layout checks now measure arcs and relative path commands.
- Explore views explain each inclusion with the node or connection ID and the matching field or catalog profile, and count omitted shapes and flows. A declared service is matched by its catalog ID alone, so an overriding icon no longer places it in Network or Security. Network also recognizes gateway services, boundaries with an `address-space` and boundary names such as `Virtual Network`. Executive and Logical leave out unconnected text notes. View exports show the view name below the drawing, in PNG as well as SVG.

- Explore nested groups, inspect bundled connections, check layout conflicts and export selected architecture views. Optional layout comparisons use a separate compiler queue.

- Create `.azweave` files alongside `.d2`. Describe services, boundaries, connections and workload objectives in the [language preview](docs/AZWEAVE.md).
- Inspect the architecture model in Intelligence, review declared authentication and recovery decisions, and export JSON or compiled D2.
- Use `azweave_reference`, `get_template` and `compile_azweave` with MCP. Restart the server and assistant after rebuilding.
- Service IDs now come from a reviewed [catalog](knowledge/catalog.json) named after products, such as `azure.service-bus` and `azure.functions`. Earlier IDs still compile, with an `alias-service` hint. The model records each service's `catalogId` and the catalog revision. `service_catalog` and `azure_resource_types` return the new IDs.
- Declare any Azure resource type from the local index as a service, such as `service: Microsoft.Cache/redis`. The model records `resourceType`; types with a single profile resolve to it, and misspelled types get a suggestion.
- New MCP write tools: `set_field` changes one `.azweave` value or requirement without resending the file, and `rename_node` renames a node with its connections, children, references, positions, locks, ports and story scenes. Moving or renaming a group now also carries its children's metadata, and repeated layout edits no longer leave blank lines.

## 1.0.0 — Initial public source

- Edit plain D2 locally with live preview, an interactive canvas, groups, routing and undo.
- Build workshop diagrams using Microsoft service icons, Markdown, SQL, code blocks and Learn references.
- Review service dependencies with source-backed questions and optional architecture patterns.
- Present progressive scenes and D2 boards. Export offline HTML, PNG, SVG or D2 with embedded icons.
- Connect external assistants over MCP with read-only access, dependency research, compiler diagnostics and revision-aware editing.
- Import Mermaid into a new D2 file or export simplified Mermaid. Original files remain read-only. Complex styles, layout, sequence branches and presentations do not round-trip.

**Upgrading from a development checkout:** see [installation](docs/INSTALL.md). The entry points remain `server.mjs` and `mcp.mjs`. The first build now prepares Microsoft icons locally.
