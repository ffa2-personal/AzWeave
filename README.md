# <picture><source media="(prefers-color-scheme: dark)" srcset="public/wordmark-dark.svg"><img src="public/wordmark.svg" width="320" alt="AzWeave"></picture>

**Turn a customer conversation into a reviewable Azure recommendation.**

Studio runs locally and needs no account. AzWeave is an independent open-source project, not a Microsoft product.

**[Try it in your browser at azweave.com](https://azweave.com)**, with no sign-in. Diagrams stay in your browser.

**AzWeave is built first and foremost for Microsoft Azure Solution Engineers in vendor presales.** Use Studio to draft the recommendation. Draw it yourself or revise an AI draft, explain the trade-offs, and distinguish assumptions and open questions from agreements. A customer or partner can take the design forward.

A successful presales conversation can end with a proposal. A consulting engagement, approved baseline, implementation specification or deployment is optional.

**[Install Studio locally](docs/INSTALL.md)** · **[Try your first design](#quick-start)** · **[Connect an assistant](docs/MCP.md#connect)** · **[Open designs at azweave.com](docs/MCP.md#connect-without-a-clone)** · **[Plan implementation with GitHub Spec Kit](docs/SPEC_KIT.md)**

Try the [guided Orders workshop](docs/WORKSHOP.md#guided-orders-workshop) to preview a design from requirements, check identity prerequisites, capture decisions and export a Markdown summary.

Its local Model Context Protocol (MCP) server lets a connected agent draft and check designs. Studio lets you edit and present them in your browser. Use plain D2 for drawings or the [AzWeave language preview](docs/AZWEAVE.md) for requirements, decisions and open questions. Import and export Mermaid for interoperability.

**New to architecture?** Imagine telling an architect, “I want solar panels and enough battery power to keep the house running for a day.” A blueprint shows where the battery goes. The plan also needs to record how long it must last. AzWeave lets you keep both kinds of information together for a technology project. [See how AzWeave works in plain English →](docs/HOW_IT_WORKS.md)

[Install](docs/INSTALL.md) · [Workshop walkthrough](docs/WORKSHOP.md) · [MCP setup](docs/MCP.md) · [Agent workflows](docs/AGENT_GUIDE.md) · [D2 field guide](docs/D2.md) · [Contribute](CONTRIBUTING.md)

![AzWeave Studio showing the Orders platform canvas, Orders API properties and open workshop questions](docs/studio.png)

## Quick start

Studio runs on your computer. You can design and present without Docker, an Azure subscription or an AI account.

**First install?** On Windows, use the [installer](docs/INSTALL.md#windows-installer), which needs no Node.js. Otherwise follow the [Windows PowerShell](docs/INSTALL.md#windows-powershell) or [macOS and Linux](docs/INSTALL.md#macos-or-linux) instructions after [getting the source](docs/INSTALL.md#1-get-the-source). The [source ZIP](https://github.com/ffa2-personal/AzWeave/archive/refs/heads/main.zip) works without Git.

If you have Git and [Node.js](https://nodejs.org/en/download) 22.12 or later with npm, run these commands in a terminal. The first build downloads Microsoft icons. Review the [icon terms](THIRD_PARTY_NOTICES.md) before building. On Windows, use `npm.cmd` if PowerShell blocks `npm.ps1`.

```sh
git clone https://github.com/ffa2-personal/AzWeave.git
cd AzWeave
npm ci
npm run build
npm start
```

If `npm ci` can't find `@d2lang/d2` on a company npm feed, run `node scripts/install.mjs` [in its place](docs/INSTALL.md#2-build-and-start).

Open **[http://127.0.0.1:3789/](http://127.0.0.1:3789/)** and keep the terminal open. [Verify your first save](docs/INSTALL.md#3-verify-your-first-save) with a fictional design. Wait for **Saved locally** and download any modified requirements companion before stopping the server with **Ctrl+C**. Next time run `npm start` from the same folder or double-click `Start AzWeave.cmd` on Windows.

**First session:** open **Orders platform** or create a copy with **Home → New diagram → AzWeave · Orders platform**. In **Design**, select **Orders API → Connections → Orders DB** and set **Network** to **Private endpoint**. Open the linked question and enter a workshop answer. Use **Save answer** for the reply alone. Use **Record decision** only after participants explicitly agree. Under **Requirements**, choose **Use Orders example** to evaluate the [example companion](examples/Orders%20platform.spec.json). The SQL check reads the declared connection. Recovery still needs a measurement.

**Try a larger diagram:** choose **Home → New diagram → AzWeave · Commerce landing zone**. This [fictional example](examples/Commerce%20landing%20zone.azweave) has 34 components, 10 groups and 55 connections. [See the full canvas](docs/commerce.png). Press **Ctrl+K**, enter `orders.api` and press **Enter** to zoom to that API. Open **Connections** to follow a flow into another spoke. Use **Views → Executive** to fold the diagram into eight shapes, then expand **Orders spoke** in the outline.

To choose another library, set `AZWEAVE_DIR` to an absolute path before starting. The default library is seeded from `examples/` once. A custom library starts empty. Keep personal files out of `examples/`; `Diagrams/` is ignored by Git.

## Studio workspaces

Open [AzWeave Studio](docs/STUDIO_UI.md) to design, review, present and share a recommendation. Existing `.d2` and `.azweave` files open in place.

| Workspace | What you can do |
| --- | --- |
| Home | Search, create or import diagrams. Use the menu on a card to rename, duplicate or delete a file. |
| Design | Edit in Canvas, Code or Split. Use **Insert** for services, Markdown, code and notes. Find references, groups and layout tools under **…**. |
| Views | Choose a perspective, collapse groups, inspect connections and export a view. Choose **Back to Design** to return to the canvas. |
| Review | Browse findings, track questions, record decisions, apply suggestions and compare architecture changes. |
| Review → Requirements | Edit workload targets and review links, checks, policies and evidence from selected local files. |
| Workshop | Discuss the design, keep unanswered questions and prepare a recap. |
| Deliver | Preview a draft for a customer or partner. Optional engineering tools include baselines, contracts and implementation checks. |
| Present | Preview scenes, edit and save a story, or start a full-screen presentation. |

Choose the AzWeave logo for Home, the diagram name to switch files or the Studio menu for Settings. Use **Ctrl+K** for Quick find. On the canvas use **V** to select, **H** to pan, **C** to connect and **F** to fit. In **Settings**, adjust the dot grid, service cards and open question markers or open **Connect assistant**.

## Diagram formats for customer workshops

**New diagram** defaults to **AzWeave · Blank architecture**. Add a service, add a boundary or define requirements on the empty canvas. Choose an Azure or Fabric example for a populated architecture. Simple diagrams, workshops, flowcharts and sequences also default to `.azweave`. Select **File format → D2 (.d2)** to create one in D2. Existing files keep their format. Studio reopens your last diagram and shows [Orders platform](examples/Orders%20platform.azweave) on first launch with a freshly seeded default library.

### Try the `.azweave` preview

Open [Order intent](examples/Order%20intent.azweave) in **Review → More tools → Intent** to trace the order asset, compare requested permissions and simulate a failed write. Set the review date to `2027-01-16` to see which decision depends on an overdue assumption. [MCP](docs/MCP.md#design-intent) supports the same workflow.

Open [Order interactions](examples/Order%20interactions.azweave) to compare a request, an event and a batch transfer over HTTPS. Select a connection in Studio or use [MCP](docs/MCP.md#interaction-and-delivery) to edit delivery intent. Review asks how the inventory service handles duplicate order confirmations.

Open [Checkout objectives](examples/Checkout%20objectives.azweave) in **Review → More tools → Objectives** to compare checkout, order status and API latency targets in the 0.5 preview. Load its [requirements companion](examples/Checkout%20objectives.spec.json) in **Requirements** to trace each journey target. [MCP](docs/MCP.md#scoped-latency-objectives) supports the same scopes.

Open [Checkout journeys](examples/Checkout%20journeys.azweave) in **Review → More tools → Journeys** to follow a checkout or status lookup in the 0.4 preview. Choose each numbered call to see its connection. Use [MCP journey tools](docs/MCP.md#journeys) to inspect or edit the same paths.

Open [Order operations](examples/Order%20operations.azweave) to try the [0.3 preview](docs/AZWEAVE.md#named-operations). Swap the two connection lines. The decision still points to the write and the question still points to the read. Studio and MCP both use the operation names.

Choose **New diagram → AzWeave · API + SQL**. Open **Review → More tools → Model** to see the service identities, authentication method and recovery targets in the [Orders API example](examples/Orders%20API.azweave). Change `recovery-point` in Code and reopen **Review → Findings** to see the updated recovery question.

To start from a Microsoft baseline, choose one of the [reference architectures](knowledge/README.md#reference-architecture-starters) under **New diagram**: App Service, AKS, a Foundry chat application, a Fabric medallion lakehouse or a hub-and-spoke network. Each names its Microsoft Learn source and the date it was checked, and lists the baseline's usual open questions under **Review → Questions**.

```d2
api: "Orders API" {service: azure.app-service; identity: system-assigned}
db: "Orders database" {service: azure.sql-database}
api -> db: "Insert order" {authentication: managed-identity; protocol: TDS}
```

Keep `.azweave` as the editable source. Export JSON for analysis, compiled D2 for the diagram, or portable D2 with embedded icons. Existing `.d2` files keep their original meaning. See the [language specification and workshop](docs/AZWEAVE.md).

**Insert snippet** appends an editable example with a unique key. Choose Markdown, comparison tables, SQL schemas, SQL, Python, KQL, Bicep, a sequence diagram, or architecture components. **Format** runs D2’s formatter. D2 runs locally through the [D2.js](https://d2lang.com/tour/d2js/) WebAssembly package (`@d2lang/d2` 0.4.0, MPL-2.0).

```d2
orders: Azure SQL {icon: "azure:sql-database"}
lake: Lakehouse {icon: "fabric:lakehouse"}
orders -> lake: Ingest
note: |md
  **Goal:** refresh hourly
|
```

Choose **TALA**, **ELK** or **Dagre** in Code for automatic layout. On the canvas, drag nodes, connect them with a handle, add nodes and change simple labels and icons. D2 manual edits pin positions in `# @azweave` comments and use orthogonal connectors for moved nodes. **Auto layout** or a layout change clears the pins. Use **More design tools** for tables and classes. Use Code for complex declarations and quoted keys. D2 uses `# @ref` for documentation links, with dotted IDs for nested nodes. Native D2 `link` properties are also supported. The renderer works with single-file diagrams; it does not load sibling files.

## Intelligence

You can open **Review** while a large TALA drawing is still loading. The tabs share one review and reopening the same unchanged diagram reuses it. A source edit starts a fresh review the next time you open it. If you pinned shapes by hand, overlap warnings may need to wait for the selected layout.

**Where do the services come from?** Press **Ctrl+K**, open **Service catalog** and search for `Microsoft.Web/sites`. Both App Service and Azure Functions use that Azure resource type. Expand **Bicep** on either profile to see the API version and fields from Microsoft's published definitions. The [local knowledge base](knowledge/README.md) also indexes thousands of Azure resource types beyond the curated profiles. No Azure sign-in is needed.

**Review → Findings** checks the base diagram and suggests customer questions tied to real node IDs. Use the prompts to guide a workshop. **Suggestions** offers Learn links and possible connections as editable D2. **Services** searches 81 curated profiles, including Azure, Fabric, Foundry, Entra and Power Platform. Microsoft Learn articles open online. Profiles are matched by icon code.

**Guidance** searches a curated knowledge base spanning Azure Architecture Center patterns and reference architectures, Well-Architected recommendations, the Cloud Adoption Framework and service documentation. In Review and Suggestions, expand **Why this matters** for the trade-off and Microsoft sources. Rules use observed icons, group membership and connections. For example, an App Service → Azure SQL connection prompts a question about managed identity; it doesn't establish how the application authenticates.

For an `.azweave` file, **Requirements** lists customer requirements from a [companion JSON file](docs/AZWEAVE.md#requirements-companion) you select, with the current value of any goal they reference. Its links show which connection, service or decision addresses each requirement, how many agreed mandatory requirements are traced, and which links are broken. Its [checks](docs/AZWEAVE.md#checks) compare a declared field, such as a connection's `connectivity`, with the value a requirement expects, and show each as satisfied, violated or unknown. A check describes the declared design, not a deployment. Edits stay in memory. Use **Download companion** to keep a working copy before reloading or changing diagrams. The original companion file stays unchanged.

For a recovery-time requirement verified by observation, select an [evidence file](docs/AZWEAVE.md#evidence) and enter a UTC time in **Requirements**. AzWeave compares the user-supplied measurement with the goal for that design. **Deliver → Baseline & approval** lists blockers and lets a named reviewer [approve and export the revision](docs/AZWEAVE.md#baselines). Assistants can use `evaluate_architecture`, `prepare_baseline` and `verify_baseline`; `approve_baseline` requires a write session and explicit user approval.

Run the same [checks in CI](docs/ARCHITECTURE_CI.md) with `node bin/azweave.mjs check Orders.azweave --spec Orders.spec.json --strict`. Add `--policy FILE` for each [pinned policy pack](docs/AZWEAVE.md#policy-packs).

For engineering handoff, use **Deliver** to preview and download an [implementation contract](docs/AZWEAVE.md#implementation-contract), prepare [GitHub Spec Kit context](docs/SPEC_KIT.md), or [compare an approved design with an offline snapshot](docs/AZWEAVE.md#compare-implementation). Assistants can use `build_contract`, `prepare_spec_kit_context` and `compare_implementation` in read-only sessions.

**Compare** puts the open diagram beside another one from your library, such as [Orders API (App Service)](<examples/Orders API (App Service).azweave>) and [Orders API (Container Apps)](<examples/Orders API (Container Apps).azweave>). It shows both drawings, what differs, and the review questions that apply to only one design or to both. Different targets or requirements are flagged first. Nothing is scored. Assistants get the same comparison from `compare_alternatives`.

**Changes** lists what changed in the architecture since you opened the file, such as `Recovery point: 15m → 5m` or `api → db: connectivity added (private)`. Moving shapes and other layout edits are left out. With a companion selected in Requirements, it also lists the [requirements to review again](docs/AZWEAVE.md#links) and why, for example after a linked connection changes `connectivity`. Assistants get the same summary from `compare_designs`.

Intelligence runs locally without an AI account or API key. For AI-assisted design, use [Connect assistant](#connect-an-assistant) to give your preferred MCP client access to `architecture_guidance`, `review_design` and `service_catalog`.

## Architecture storytelling

Open **Present → Edit story**. Try the five-scene [Fabric sales intelligence](examples/Fabric%20sales%20intelligence.azweave) example, or select components on the canvas before opening Present to start with that selection.

**Native D2 boards:** choose **Insert snippet → Story boards** to try a layer, a proposed scenario and two cumulative steps. When the file has no saved story, AzWeave adds each board as a scene automatically. For an existing story, add a scene and select a board under **Diagram view → D2 boards**. Board contents are edited in Code.

1. Add a scene, give it a title and customer caption, and choose a view. **Highlight selected** dims the rest. **Show selected only** starts a reveal sequence. **Reveal with previous scene** adds to the previous selection, keeping the same canvas positions. **Whole architecture** shows everything.
2. Check components or use **+ Neighbors** to include directly connected nodes. Optionally animate the active connections. In `.azweave` stories, **Include open questions in caption** adds the current workshop questions to the preview and exported presentation. The final scene in Orders platform uses this option. Reorder scenes with Earlier and Later.
3. Use **From beginning** to start at the first scene or **Present from here** to continue from a selected scene. Use left/right arrows, Home or End. **Notes** displays the presenter text on the same screen. **Exit** returns to editing.
4. **Save story** writes scenes and notes to a `# @story` source comment. Closing without saving discards story edits. **Export → Presentation (.html)** creates an offline slide viewer with customer captions and reference links, excluding presenter notes. Use Next/Back or select a scene dot and use the arrow keys.

### Share a design

- **Offline viewer (.html)**: send one file to a colleague. Open it in a current browser, choose **Collapse all** in the outline, then search for a service and press Enter to reveal it. Select a connection to inspect its endpoints. Switch between Full, Executive, Logical, Network and Security, use **Check layout**, and download the current view as SVG or PNG. The file includes the layout engine (about 6 MB) and works offline with JavaScript and WebAssembly enabled. Following an external reference needs connectivity. Sequence diagrams retain the simple image viewer.
  - **Before sharing:** anyone with the HTML can reveal the entire base diagram, including folded and filtered components, labels, links and the reasons for including components in each view. To share only the visible view, use **Views → Export → View (.svg)** or **View (.png)**. The HTML excludes editable diagram source, child boards, presenter notes, companion files and review suggestions.
- **Design summary (.md)**: a Markdown handoff of what the source records: requirements, decisions, open and answered questions, services, connections and references, plus the Review questions that no record tracks yet. With a companion selected in Requirements, it also lists each active requirement with its links, how many are traced and which links are broken. It is dated with today's date and named `{diagram}-summary.md`. Assistants get the same text from `design_summary`.
- **SVG**: vector artwork with clickable reference badges when opened directly. **PNG**: a flat image for presentations.
- **D2 source**: compact editable file for AzWeave. **D2 with embedded icons**: embeds the local icon data in the source for other D2 renderers. AzWeave-specific layout and reference comments are ignored by standard D2 tools, so use SVG or HTML to preserve the exact drawing.

### Mermaid interchange

In **Home**, **Import** a `.mmd` or `.mermaid` file, or use **Convert Mermaid files** for originals already in `Diagrams/`. Review conversion warnings and choose a new D2 filename. The originals stay on disk and are read-only in AzWeave. There is no bulk conversion on startup.

Flowcharts support nodes, nested groups, labeled connections, common shapes, local icon codes, references and approximate legacy pins. Architecture diagrams simplify ports. Single-level sequence alternatives keep their guards and message order. Check warnings for nested or unsupported constructs before creating a D2 copy. Gantt imports as a text schedule. Unsupported diagram types return an error. Review the result before sharing.

**Export → Mermaid (.mmd)** generates a simplified flowchart or sequence from the base diagram. Flowchart icons become labels with optional `%% @icon` comments for reimport. Rich blocks become plain labels; styling, layout, stories, notes and other boards are excluded. Use SVG or HTML for a faithful view.

## Draw a flowchart

In **Home → New diagram**, choose **Flowchart · Blank** or [**Flowchart · Mortgage intake**](examples/Mortgage%20intake.azweave). To work on an existing `.azweave` or `.d2` graph, choose **Flowchart** in the Design toolbar. The original Mermaid file stays read-only after conversion.

- Click or drag a shape, or use **1–5** with the flowchart palette open. Enter the label and press Enter. Escape cancels.
- Select a step and choose **Next step** to add a successor. Use **Connect** to link existing steps, including a retry. Decision outcomes start with editable Yes and No suggestions.
- Double-click a step to rename it. Use **Selected item** to pick a specific connector, edit its endpoints, reverse it or insert a step. Inserting a step keeps the condition on the first connector.
- If someone changes the file while you edit, choose **Save a copy** to save your draft under a new name and keep the other version intact.
- Select a process finding to inspect the affected item. You can save an incomplete draft. Use Code for grouped steps, chained arrows and annotated connections that cannot be edited safely.

### Show handoffs with swimlanes

Open **Flowchart · Mortgage intake**. Choose **Add lane** for Applicant, Intake and Underwriting. Select Submit, choose **Move to lane**, and assign it to Applicant. Move Review to Underwriting. The preview lists the affected connectors before you confirm. Dragging a step into another lane opens the same confirmation.

**Manage lanes** changes names and order. Removing a populated lane requires a destination for its steps. The diagram uses automatic placement while lanes exist and keeps manual pins for later. SVG and PNG include the ownership headers. Keep the original `.azweave` or `.d2` file for editable lane membership. Lanes work with flat graphs running down or right.

## Draw a sequence

In **Home → New diagram**, choose **Sequence · Blank** and name the first participant, or start with **Sequence · User login (both outcomes)**. Select a participant in the inspector to rename it or move its lifeline. **Add message** lets you choose the endpoints, insertion point and request or reply style. Moving a participant preserves the order of messages.

To show a choice, select the first message, use **Wrap in alternative** and select the last message in that path. Enter the name and guard. Use **Add branch** for another outcome. The [Mermaid login example](examples/User%20login.mmd) shows a success path and a failure path. For older flattened conversions, reimport the original or group the paths manually.

Select a message and choose **Add note**, **Add wait** or **Add activation**. A wait describes a pause. An activation starts and ends on messages involving the same participant within one branch. Use **Nest alternative** inside a branch for a retry or timeout. Mermaid export omits activation spans.

## Design tables, classes and layouts

The [MCP visual editing workflow](docs/MCP.md#visual-editing) covers the same seven editors. Use `inspect_visual`, `preview_visual_edit` and `apply_visual_edit` to work with the same local files. Reconnect existing MCP clients after upgrading.

Open a blank architecture or simple diagram. In **Design**, open **More design tools** or press **Ctrl+K** and search by tool name.

| Tool | First edit |
| --- | --- |
| Database tables | Add two tables with typed columns and keys. Under **Edit → Relationships**, connect a column to its referenced key. Studio previews affected links when you rename a key. |
| UML classes | Add fields and methods such as `submit(order: int)`. Set visibility and choose a relationship between classes. |
| Shared styles | Pick a fill, line or text color. Choose items, preview the result and apply. Explicit local colors take precedence. |
| Grid layout | Select a group with explicitly declared children, choose columns or rows and use **Move up** or **Move down**. Preview before applying. Unpin affected items first. |

## Save views and present changes

In **Views → Save view**, give a selection a name or choose a visibility rule and adjust the included components. The view remembers collapsed groups. Select it from **Architecture view** to update it, save a copy or export it with **Export → View**. A source file and the interactive offline viewer can contain the full diagram. Use the view SVG or PNG when you only want to share visible items.

In **Design → More design tools → Scenarios & steps**, create a scenario to compare alternatives. Steps build on one another in order. Layers start empty. Choose a component or add one, optionally connect it, and use **Preview changes → Save board**. A service icon here is a visual proposal and leaves the base service model unchanged.

In **Present → Edit story**, choose a saved view or board under **Diagram view**. Save the story before exporting a presentation. To read a board without a story, choose it from the page list in **Views**. See the [Studio guide](docs/STUDIO_UI.md) for editing limits and keyboard checks.

## Keyboard and display options

Open **Shortcuts** for key commands. In Code, press **Escape** then **Tab** to leave the editor. In Split, use the arrow keys on the separator to resize the panes. **Settings** lets you disable single-key shortcuts. Use **Selected item** in a flowchart or the sequence inspector to edit without dragging. On a narrow screen, **Toggle inspector** switches between the drawing and its controls.

See the [Studio interface guide](docs/STUDIO_UI.md) for shared interaction patterns and checks.

## Edit a node label

For private details, select a node or directed connection in **Design** and choose **Documentation**. Add Markdown notes or named code snippets. These stay beside the diagram in a separate local file. Choose **Export → Documentation (.json)** to preview and share only selected entries. See [storage and links](docs/AZWEAVE.md#attached-documentation) and [MCP tools](docs/MCP.md#attached-documentation).

In **Design**, select a node and click **Edit label** (the pencil in the inspector). Choose **Text**, **Markdown** or **Code**. Use the formatting buttons or choose a code language, check the preview, then select **Save label**. **Clear label** followed by **Save label** hides the caption. Undo restores the previous version.

Labels are visible in the diagram and its exports. Keep secrets out of examples. Both `.d2` and `.azweave` support the same [MCP label tools](docs/MCP.md#rich-node-labels).

## D2 canvas tools

**Views** opens a read-only copy of the current base diagram. Use **Collapse all** to see the system boundaries, then expand one group or search for a component. **Connections** lists the original calls behind a bundled line. The **−** control beside a group in Outline opens Views with that group folded.

| View | What you see |
| --- | --- |
| Full | The original layout when all groups are expanded |
| Executive | Top-level groups folded into summary cards alongside ungrouped components, without unconnected text notes |
| Logical | Components, their groups and direct flows with simplified styling, without unconnected text notes |
| Network | Groups declaring `boundary: vnet`, `virtual-network`, `subnet` or `network`, or an `address-space`; network and gateway services; endpoints of connections with `protocol` or `connectivity` |
| Security | Identity and security services, services with a declared `identity` and endpoints of connections with `authentication` |

Hover over a component in the list for its inclusion reasons. Each names the node or connection that supplied the evidence and the field or catalog profile that matched, such as `(api -> db)[0] authentication: managed-identity`. A declared `service` is matched by its catalog ID and other shapes by their exact icon code. Labels and IDs are never read, so a box called "Secure gateway" is not a security service. The status line counts the shapes and flows the view omits. A connection through an omitted component is omitted too, never redrawn as a direct line.

Use search to include additional components. Plain D2 has no declared fields, so Network and Security say that only catalog evidence is available and offer **Show full diagram** when nothing matches. Check the filtered results before sharing. **Reset view** restores the selected preset. **Full** restores the original drawing at the zoom you left it. Changing the view never edits the file, and source, model and preview exports always contain the full diagram.

**Clear lines:** use the menu beside the layout choice to route connections around shapes, group titles and captions without moving any boxes. AzWeave spreads arrowheads along each side and keeps the sides you chose with `# @ports`. Clear lines is on by default for `.azweave` files. Choose **Engine lines** (`# @routing engine`) to turn it off. For `.d2` files, choose **Clear lines** (`# @routing clear`) to turn it on. The choice also applies to layers, scenarios and steps. While you drag a box, only its connections follow it. Releasing it reroutes the drawing.

**Views → Check layout** lists connections that kept their original routes. Select one in the full drawing to find it. If a shape is crowded, try a wider rectangle or move its label. If you reach the routing limit, split the drawing into smaller files: all boards in a file share one limit. D2 handles connections to table rows and class members.

**Check layout** counts conflicts: lines through shapes or labels, shared routes, crowded captions and crossings that fall on a bend. Two lines crossing on straight runs are counted separately and need no fix. With **Engine lines**, **Improve connectors** tries moving captions and adding detours on straight lines, taking a caption along with the span it moves. It measures curves approximately and keeps their shape, and leaves a conflict listed when there is no room to avoid it. Inspect the result and use **Restore routes** to discard the changes.

Use **Export view SVG** or **PNG** inside Views to share the current view. The image contains only what the view shows, with the view name in a strip below the drawing. In **Full** with every group expanded, **Apply to preview** also updates the main drawing and its SVG, PNG and offline HTML exports. To undo this, reopen **Full → Check layout → Restore original preview**. Editing the source or reloading also resets these adjustments.

**Slow previews:** TALA can take from seconds to minutes on a large diagram. If it takes more than 2.5 seconds, the editor shows an ELK preview with a notice and TALA carries on in the background. The preview switches to TALA when it finishes, once dialogs are closed and canvas edits are complete. An edit starts the layout again, and a layout that exceeds three minutes is abandoned with a notice (set `AZWEAVE_TALA_SECONDS` to change the limit). Finished layouts are stored in a hidden `.azweave-cache` folder beside your diagrams, so reopening an unchanged diagram is immediate; you can delete the folder at any time. Your saved layout stays unchanged. Visual exports use the displayed preview, so wait for the TALA badge before exporting.

**Large diagrams:** select **Compare layouts…** in the layout menu above Code. It previews ELK and Dagre in two directions, wrapping long plain captions. TALA is included automatically for small diagrams and available separately for larger ones. The first alternative gives the largest fit on a 16:9 screen. Check crossings and labels before applying. Close to keep your original, or use Undo after applying. Applying resets manual positions. Locked diagrams, sequences and boards are excluded.

Use **Outline** to search labels, dotted IDs or icon codes and click a result to zoom to it. **Fit** returns to the whole design.

Studio opens editable diagrams in **Design → Canvas**. Choose **…** for the editing toolbar. Hide the inspector for more room.

- **Snap**: choose **Guides** to line up edges and centers with nearby nodes, or **Grid** for 16-unit steps. Hold **Alt** while dragging to bypass snapping. The setting starts off and is remembered on this browser.
- **Arrange**: select two or more nodes to align their edges or centers. With three or more, choose **Space horizontally** or **Space vertically** to equalize gaps. Undo reverses the whole operation.
- **Minimap**: use the map button next to Fit in Preview. Click or drag on the overview to center the view, or focus it and use the arrow keys to pan.
- **Actions**: select nodes and use **Copy**, **Paste** or **Duplicate** (`Ctrl/Cmd+C`, `V` or `D`). The canvas clipboard lasts for this tab until reload and works between diagrams of the same format. Copies are added at canvas level with fresh IDs, attached references and simple connections between selected nodes. Use Code for complex edge syntax or inherited styles.
- **Nudge**: click a node and press an arrow key to move the selection one diagram unit, or hold Shift for ten units.
- **Lock position**: select one or more nodes and choose **Actions → Lock position**. A gold outline indicates a lock in Edit mode. Unlock before moving the selection, changing group membership or resetting the layout. Position locks and group sizes are saved in `# @canvas` comments.
- **Resize**: select a component or group and drag a corner, or enter a width and height under **Size** in the inspector. **Reset size** returns to automatic sizing. See [Resizing](docs/STUDIO_UI.md#resizing-a-component-or-group).
- **Icon palette** (blocks button): search or filter the offline Microsoft catalog, then drag a tile onto the canvas. Click a tile to add it near the center instead. Close the palette to return to Code.
- **Multi-select**: Shift-click (or Ctrl/Cmd-click) to toggle individual nodes. Shift-drag from empty space to add everything in a selection box. Drag any selected node to move them together. Undo restores the entire move. Click empty space or press Escape to clear.
- **Groups**: Alt-click a group title or border, or open **Groups** on the editing toolbar. Rename it, change the background, or choose **+ New group** and check the nodes to include. Select another group or **Canvas · No group**, check the nodes to move, then **Apply**. D2 uses dotted IDs for members, so moving a node can change its ID. Use Code for complex or quoted keys.
- **Group icons**: drag a palette tile into a highlighted boundary to create a member. **+ Add icon inside** does the same through the picker. **Group icon** sets the group's own badge instead. Both options are also available under **Microsoft icons → Add to**.
- **Connection points** (chain button): choose a connection or Alt-click its line, then choose Auto, Top, Right, Bottom or Left independently at either end. Manual routes use right angles and avoid other node boxes when space permits. Group backgrounds can be crossed; overlapping nodes can make a clear path impossible. Side choices are stored in `# @ports` comments and are kept by **Clear lines**.

## Connect an assistant

[![M8ven Score](https://m8ven.ai/badge/mcp/ffa2-personal-azweave-793m6s?v=e8c5ac9e3e8ffefd4dee42ac6243ca31)](https://m8ven.ai/mcp/ffa2-personal-azweave-793m6s?s=readme)

For Claude Code, choose **Connect assistant → Claude Code → Install plugin** to add the local MCP server, design and workshop skills, and four commands. Start a new session and try `/azweave:review Orders API.azweave` with the sample library. See [plugin setup and client variants](docs/MCP.md#local-plugin-and-skills) for VS Code and Codex. MCP clients with prompt support can also prepare a meeting, turn notes into a checked draft or [list unresolved decisions](docs/AGENT_GUIDE.md#se-workflows).

Click **Settings → Connect assistant**, choose your client and select **Add to…**. AzWeave detects supported local installations of GitHub Copilot CLI, Codex, Claude Code and Claude Desktop. Start read-only or check **Allow diagram editing** before adding. Follow the restart instructions, then **Copy prompt** to try the D2 tools. **Test local MCP** verifies the server independently. Local clients launch the server themselves; no hosted URL or running editor is required.

If automatic setup is unavailable, expand **Manual setup** and merge the generated configuration here:

| Client | Where to configure |
| --- | --- |
| Claude Desktop | Settings → Developer → Edit Config (`claude_desktop_config.json`) |
| Claude Code | Project `.mcp.json` |
| GitHub Copilot in VS Code or the terminal | `~/.copilot/mcp-config.json` |
| Codex | `~/.codex/config.toml` |
| Other stdio clients | Command `node`, arguments `["/absolute/path/to/mcp.mjs","--read-only"]` |

Try: “Use the AzWeave D2 reference to teach me how containers work. Draft a two-tier Azure application and verify that the client reaches the nested API, not a new root node.”

The server includes a searchable offline D2 manual, working examples, formatting, compiler diagnostics and topology checks. See the [MCP tool and prompt catalog](docs/MCP.md). Read-only sessions exclude all write tools. Updates require the revision from a prior read. The editor checks for changes every five seconds when visible and saved. Clients may send content to their AI provider. To share only selected files, set `AZWEAVE_DIR` to a separate directory.

Try: “Use d2_snippets and search_icons to design a Fabric sales pipeline with a KPI table. Validate it with validate_d2, save as Sales.d2 and add Learn links.”

### Optional Streamable HTTP

For HTTP clients, run this separately in PowerShell:

```powershell
$env:AZWEAVE_MCP_TOKEN = node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
node mcp.mjs --http --read-only
```

The MCP endpoint is `http://127.0.0.1:3790/mcp`. Set the client's `Authorization` header to `Bearer ` followed by the value of `AZWEAVE_MCP_TOKEN`. Supply your own secret through the environment to reuse it across sessions. Remove `--read-only` to enable writes.

[ChatGPT web](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt) and [Microsoft 365 Copilot](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/configure-plugin-mcp-servers) can't start a local stdio process. Use a supported secure tunnel or an authenticated HTTPS gateway that forwards to **3790**, passing the local bearer token and rewriting Host to `127.0.0.1:3790`. Configure client-facing authorization (such as OAuth) at the gateway. Availability depends on client and organization policies. Do not publish the editor or its file API on port 3789. No tunnel, cloud account or gateway is configured by AzWeave.

## References

Click **References** to attach a title and HTTP(S) URL to the diagram or a node. For recognized Microsoft icons, **Use Microsoft Learn article** fills in a suggested title and URL. The arrow badge on a node opens its link. Node links are also embedded in standalone SVG exports. PNG is a flat image.

References are stored in the `.d2` itself as comments. Omit `node` for diagram-wide links.

```text
# @ref {"title":"OneLake overview","url":"https://learn.microsoft.com/en-us/fabric/onelake/onelake-overview","node":"data"}
```

## Microsoft icons

Open a diagram, click **Microsoft icons**, and choose a new or existing node or group. Use the same local codes in D2, for example `lake: OneLake {icon: "fabric:onelake"}`.
The `azure:`, `fabric:`, `power:` and `entra:` packs are bundled locally. SVG and PNG exports include the artwork. `azure:ai-foundry` and `azure:microsoft-foundry` both resolve to Microsoft Foundry. Examples: `fabric:fabric`, `fabric:onelake`, `fabric:lakehouse`, `fabric:purview`, `power:copilot-studio`, `entra:entra-id`.

See [installation and troubleshooting](docs/INSTALL.md) for icon preparation, updates and disconnected environments.

## Project

[MIT license](LICENSE) · [Third-party notices](THIRD_PARTY_NOTICES.md) · [Security](SECURITY.md) · [Release notes](CHANGELOG.md) · [Repository layout and tests](CONTRIBUTING.md) · [Publishing guide](docs/PUBLISHING.md)

AzWeave is an independent community project. Microsoft product names and icons belong to their respective owners.
