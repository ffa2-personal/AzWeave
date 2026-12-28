# AzWeave roadmap

## Product direction

AzWeave is a Spec-Driven Architecture platform. The diagram is one of its interfaces, not the product. Its advantage should come from the quality of architectural decisions, the reasoning behind them, their traceability and their preservation through the engineering lifecycle. It is acceptable for a diagramming product to draw a more attractive picture.

| Pillar | What it means |
| --- | --- |
| **Design** | Create accurate, understandable and technically sound architectures. |
| **Decide** | Capture requirements, assumptions, alternatives, trade-offs, agreements and rationale. |
| **Deliver** | Preserve architectural intent through engineering specifications, implementation and verification. |

**The test for every proposed feature:** does this help an architect make, explain, preserve or validate a better architectural decision? If not, it waits, however good it would look.

- **Architectural intelligence comes first.** Requirements, decisions, change impact, traceability and handoff are where AzWeave must lead. [AW-51A through AW-51C](specs/README.md#planned-work) come before further canvas enhancements.
- **Diagramming has a threshold, not a race.** A diagram must be customer-presentable, readable and technically accurate. Past that, more visual polish is a lower priority. An inaccurate diagram is a correctness problem, not a styling one.
- **Learn from diagramming products without copying them.** Keep studying Eraser and others for usability, editing experience and efficiency, and record the lessons in the [benchmark](specs/AW-50-benchmark.md#learn-reuse-and-avoid). Do not turn the roadmap into feature parity with them.
- **Measure what matters.** The [competitive benchmark](specs/AW-50-benchmark.md#what-the-benchmark-measures) gives architectural correctness 20%, requirements discovery and traceability 20%, decisions and rationale 15%, change impact 15%, handoff 15%, agent efficiency 10% and visual quality 5%.

- **Priorities follow measured gaps.** The [AW-52 scorecard](specs/AW-52-results.md#roadmap-priorities-from-this-evidence) found that AzWeave preserves what it is given and does not yet notice most of what a change invalidates. [G1 through G4](specs/AW-52-gaps.md) join AW-51A and AW-51B as the next work. [AW-30](specs/AW-30-lifecycle.md) follows AW-51B, ahead of the rest of Wave 2B, because 11 of 15 history questions were partial or lost.

The ambition is a better way to architect.

**Wave 1 is on `main` for the Orders pilot.** Start with a brief, propose a design, show which dependencies need confirmation and capture the customer’s decisions. A delivery engineer should be able to trace an approved decision back to the requirement and forward to an implementation check.

**[Wave 2A visual editing](#wave-2a--visual-editing) is on `main` through AW-45.** [MCP visual edits](MCP.md#visual-editing) cover all seven features. For future work, [choose Studio, MCP or both](specs/README.md#choosing-studio-mcp-or-both) based on the task. Try the database and class designers, advanced sequences, shared styles, grid layouts, saved views and scenarios. The [Studio interface guide](STUDIO_UI.md) describes keyboard access, responsive layouts and validation.

Use the [engineering backlog](specs/README.md#planned-work) for priorities, dependencies and acceptance tests. The [language roadmap](LANGUAGE_ROADMAP.md) tracks syntax and compatibility separately. Wave numbers group related work. The current priority takes precedence. P0 identifies the core customer workflow, P1 extends it and P2 improves adoption or estimation. A later P0 can depend on earlier work.

## Current priority — MCP for Azure Solution Engineers

See the [AW-50 agent handoff](specs/AW-50-status.md) for current evidence and the next evaluation.

[AW-50](specs/AW-50-guided-mcp.md) (Wave 2C) comes first, ahead of Wave 2B. An SE preparing for a customer meeting should be able to explain what the customer asked for, what the assistant recommends, why it matters and what still needs an answer.

1. Reproduce the three-tier web request in an MCP client. Record what the SE actually sees and measure context use on the same run. Use the same proposal workflow for an analytics brief to verify it works across workloads.
2. Guide the conversation. Ask only questions that change the recommendation, explain defaults and keep a quick sketch available.
3. Review the proposal. Surface blockers and the next customer question, then verify that a saved change carries through to Studio.

Pause feature expansion while validating the current workflow with the [capability review scenarios](specs/AW-50-capability-review.md#decision-test). Use observed failures to decide what to change. Keep responses concise throughout. Defer new drawing and modeling features, the standalone health dashboard and the [CLI proposal](specs/AW-49-cli.md). After AW-50, [AW-51A through AW-51C](specs/AW-51-review.md) come before any further canvas enhancement. Use existing Studio features for inspection, revision and presentation.

**Exit test.** Give an MCP assistant a web front end, API and SQL brief. A quick sketch proceeds without interruption and discloses assumptions. Guided design asks only questions that affect the design. The assistant surfaces outstanding review items even when layout passes. Open the saved design in Studio and verify its recorded questions and decisions. The SE can explain the recommendation and revise it without recording an assumption as an agreement. See the [meeting rehearsal](specs/AW-50-guided-mcp.md#meeting-rehearsal).

### Customer change review

A Solution Engineer can leave a meeting with a convincing diagram that still reflects yesterday's answer. In the [AW-50 controls](specs/AW-50-benchmark.md#reproduce-the-controls), the old diagram matched the old map in all three cases. Changing the statement alone did not invalidate either. This is a way to reproduce a failure, not a comparison with other products.

| Order | Task and owner | Decision required to move on |
| --- | --- | --- |
| Active · AW-50 | A facilitator and an SE run the [web change](specs/AW-50-benchmark.md#web) in a real client. Capture the answer visible to the SE separately from tool output. | Record whether the SE caught the obsolete caller, the first useful question, preparation time and any manual repair in the [handoff](specs/AW-50-status.md). Apply the AW-50 exit test above. |
| Next · AW-51A, ahead of canvas work | A core contributor [replays the failure](specs/AW-51-review.md#aw-51a) and checks map freshness, forbidden paths and mandatory constraints separately. | A correct drawing can still be flagged for review. No change to existing save permissions. |
| Next · AW-51B and C, ahead of canvas work | Follow [one customer change](specs/AW-51-review.md#worked-example) through linked decisions and into customer and delivery views. | The recipient can identify what changed and why. Unrelated agreements survive and private context stays private. |
| Evaluation only | Azure MCP for discovery [added no advice](specs/AW-51-review.md#aw-51d) in a scripted run. Eraser's agent tools met the web key but saved only the diagram. Try [Eraser's editor](specs/AW-51-review.md#aw-51e) for Studio usability and [delivery tools](specs/AW-51-review.md#aw-51g) for handoff. | Record a reproducible gap or a reason to keep the existing workflow. A trial does not authorize a runtime dependency. |

Use the [board](specs/README.md#planned-work) to claim one task. AW-51 defines how changes affect existing findings. AW-24 owns the dashboard, AW-26 the what-if editor, AW-30 lifecycle and approvals, and AW-25 packaging. Keep those features in their existing waves. A successful customer proposal can end before any engineering handoff.

## Next preview

The [single Studio](STUDIO_UI.md) shipped on `main` in [Phase 12](specs/Studio-integration.md#phase-12). [Phase 13](specs/Studio-integration.md#phase-13) updated CI. [Install from source](INSTALL.md) to use these changes before the next tagged release. Complete these checks before publishing the next preview.

- [ ] Follow the [release checklist](PUBLISHING.md) from a clean install. Run build, unit and integration tests, browser tests, offline export and a read-only MCP smoke test with a disposable library.
- [ ] Rehearse [the workshop](WORKSHOP.md) and record where the presenter must leave Studio or manually repair a link. Use these observations to refine AW-10.
- [ ] Pilot the [Spec Kit handoff](SPEC_KIT.md) with a delivery engineer. Have them locate a requirement, identify the corresponding implementation task and explain a changed region using the [drift fixtures](../examples/drift/). Record blockers separately from automated test results.
- [x] Start [AW-31](specs/AW-31-compatibility.md) with pinned fixtures and a header upgrade preview for existing AzWeave files.
- [ ] Rehearse [named operations](AZWEAVE.md#named-operations) with a presenter and verify existing companion links after parallel calls change order.

Record the build, fixture, task completion, elapsed time and unresolved issues for each pilot. Use synthetic data and local notes. Keep customer materials out of the repository.

## Wave 1 — Discovery and guided workshops

Available in the [guided Orders walkthrough](WORKSHOP.md#guided-orders-workshop). The automated Orders walkthrough passed. A live presenter rehearsal remains required before release.

1. [AW-34 requirement-driven design](specs/AW-34-discovery.md) connects notes and structured requirements to a checked draft.
2. [AW-35 dependency validation](specs/AW-35-dependencies.md) brings researched, source-backed prerequisite questions into Review. Coverage starts with App Service to SQL and Application Gateway to Key Vault. Manual research remains necessary for other integrations.
3. [AW-10 Guided workshop](specs/AW-10-workshop-mode.md) connects existing Studio controls into a presentation-safe flow.

**Exit test.** On the Orders pilot, account for every input requirement with a resolved link or an explicit gap. Change a recovery goal, track a question and export a summary without opening Code. No invented agreement or unverified prerequisite appears as a fact.

## Wave 2A — Visual editing

### Start from scratch

[AW-37 — Blank AzWeave architecture](specs/AW-37-blank-architecture.md) (P0, implemented locally) makes a blank architecture the default for new diagrams. Start with a service, a boundary or requirements. Azure application, Fabric analytics, Fabric sales intelligence and Commerce landing zone are optional AzWeave examples.

[AW-38 — Native diagrams across Studio](specs/AW-38-native-diagrams.md) (P0, implemented locally after AW-37) makes `.azweave` the default for every new diagram type. Edit flowcharts and sequences in both formats and preserve existing D2 files.

### Rich node labels and documentation

- **[AW-36 — Visible labels](specs/AW-36-node-labels.md) (P0, implemented locally).** Edit text, Markdown and code directly on nodes through Studio and MCP in both file formats. Existing D2 syntax keeps these labels portable.
- **[LANG-09 — Attached documentation](language/proposals.md#lang-09--attached-documentation) (P0, implemented locally).** Studio and MCP edit private notes and named snippets for nodes and calls. Choose what to include in a separate export.

### Visual flowchart designer

[AW-23](specs/AW-23-visual-flowcharts.md) (P0) extends the D2 graph editor
independently of AW-22. Use mortgage intake to test both milestones.

1. **A — Process editing (implemented locally).** Draw start and end points, steps, decisions and
   documents. Label outcomes, insert steps and check paths for missing links.
2. **B — Swimlanes (implemented locally).** Assign owners, move steps across lanes and preserve
   handoffs in `.azweave`, `.d2` and image exports.

### Visual sequence diagrams

[AW-22](specs/AW-22-visual-sequences.md) (P1) lets workshop participants
create and edit sequences in Design without writing D2 or connecting MCP.
Ordinary D2 flowcharts continue to use the graph editor.

1. **A — Ordered exchanges (implemented locally).** Arrange lifelines, edit requests and replies,
   undo changes and reopen the saved `.azweave` or `.d2` file.
2. **B — Alternate outcomes (implemented locally).** Author guarded branches and preserve the
   success and failure paths when converting the Mermaid login example.

**Scope.** Lanes use flat, downward or rightward flows in both formats. The sequence inspector supports nested alternatives, message notes, descriptive waits and activation spans. Unsupported structures remain editable in Code. [AW-32](specs/AW-32-visual-quality.md) covers future presentation legibility diagnostics separately.

**Exit test.** With Code closed and MCP disconnected, draw the mortgage intake flow with labelled outcomes and a retry loop. Move a step between lanes, save and reopen the `.azweave` file, then verify ownership and handoffs in SVG and PNG. Reopen the login sequence and confirm both outcomes and message order. Repeat with D2 selected.

### Visual editing milestones

All three milestones are implemented locally. The [automated walkthrough](STUDIO_UI.md#verification) passed in both source formats. The live presenter rehearsal and manual accessibility checks remain open before release.

#### 2A.1 — Diagram designers

- [AW-39 — Visual database and ERD designer](specs/AW-39-database-designer.md) (P0). Edit tables, columns, keys and relationships on the canvas.
- [AW-40 — Advanced visual sequences](specs/AW-40-advanced-sequences.md) (P0). Edit activation spans, notes, waits and nested alternatives.
- [AW-43 — Visual UML class designer](specs/AW-43-uml-designer.md) (P1). Edit class members, signatures, visibility and relationships.

#### 2A.2 — Styles and layout

- [AW-42 — Reusable styles and visual design rules](specs/AW-42-visual-styles.md) (P1). Preview and apply shared styles across nodes and connectors.
- [AW-44 — Grid and structured layout designer](specs/AW-44-grid-layout.md) (P1). Arrange rows, columns and groups with keyboard controls.

#### 2A.3 — Views and presentations

- [AW-41 — Multiple visual views of one model](specs/AW-41-model-views.md) (P0). Save executive, technical and deployment views of one model.
- [AW-45 — Visual scenarios and progressive diagrams](specs/AW-45-visual-scenarios.md) (P1). Author scenarios and cumulative steps for presentations.

**Exit test.** In an isolated library, use the keyboard to edit a schema and a login sequence, then present two named views of one architecture. Apply a shared style and grid, edit a class and show a proposed change in a scenario. Verify undo, reopen and export in both source formats. Keep the live workshop rehearsal as a release requirement.

## Wave 2B — Architecture decisions

- [AW-11 Compare alternatives](specs/AW-11-alternatives.md) compares two saved designs and is implemented. [AW-26 what-if analysis](specs/AW-26-what-if.md) then previews a single edit without saving.
- [AW-24 architecture health dashboard](specs/AW-24-health.md) shows blockers and next actions using the same evaluation as the CLI.
- [AW-30 architecture lifecycle](specs/AW-30-lifecycle.md) ties current and proposed revisions to approvals and snapshots.

**Exit test.** Compare two alternatives against the same objectives, identify a changed check and trace it to a requirement. A reviewer can find the blocker from the overview. The original approval stays attached to its revision.

## Wave 3 — Customer deliverables

- [AW-25 customer review package](specs/AW-25-review-package.md) combines selected diagrams, decisions, requirements and gaps for one revision. It can ship independently of the other two items once AW-24 is ready.
- [AW-27 reusable architecture patterns](specs/AW-27-patterns.md) adapts reviewed fragments to an existing design.
- [AW-32 diagram quality standards](specs/AW-32-visual-quality.md) checks fit-to-screen legibility, including the client → API → SQL caption regression.

**Exit test.** A recipient opens the packet offline and identifies the decision, outstanding risk and review status. All files match the manifest and the default export contains zero private test markers.

## Wave 4 — Engineering integration

- [AW-13 ARM and Bicep import](specs/AW-13-bicep-import.md) supplies drafts and an explicit snapshot adapter. [AW-12 Bicep drafts](specs/AW-12-bicep-draft.md) supports the reverse handoff.
- [AW-28 expanded implementation comparison](specs/AW-28-drift.md) extends offline comparisons. [AW-29 verification of service objectives](specs/AW-29-measurements.md) adds four types of measurement.
- [AW-14 Pricing worksheet](specs/AW-14-pricing-export.md) follows the higher-priority engineering work.

**Exit test.** A delivery engineer can map a synthetic template to an approved contract, find a changed SKU and distinguish unresolved expressions from verified matches. The same observation inputs give consistent readiness in Studio, MCP and CLI.

## Wave 5 — Language stability and distribution

Finish [AW-31 language compatibility and migration](specs/AW-31-compatibility.md) with the guided D2 Workshop control, grammar, compatibility and deprecation rules. [Phase 8](specs/Studio-integration.md) supplies the shared separate-copy path. Evaluate semantic reuse and board-specific models against the [language milestones](LANGUAGE_ROADMAP.md) before advancing the header. Deliver [AW-33 installation and upgrades](specs/AW-33-distribution.md) alongside clean-install and rollback tests.

**Exit test.** The versioned corpus passes, unsupported upgrades preserve the source and a failed application upgrade can be rolled back without changing the library. Language 1.0 still requires its own grammar and compatibility commitments.

## Hosted edition

**The online pilot runs at [azweave.com](https://azweave.com).** [AW-46](specs/AW-46-hosted-studio.md) lets anyone open the complete Studio from a link, without signing in. Pilot diagrams stay in the browser. The standalone MCP preview opens an editable copy through a link. Live connector pairing remains planned.

1. **Prove it first.** Check browser rendering and connector pairing before starting the migration.
2. **Open designs from an assistant.** [AW-47](specs/AW-47-studio-links.md) adds a standalone MCP server that opens a design in Studio through a link.
3. **Release 1.** Complete Studio in the browser, with local saving, offline use and live edits from local assistants. An online pilot comes earlier.
4. **Release 2.** ChatGPT and Claude plugins that open an independent editable copy in Studio.

The local edition stays supported. Further hosted work follows the current MCP priority.

**Exit test.** Open a link in a clean browser, prepare a recommendation, close the tab, reopen it offline and export a customer package. Network traffic contains no diagram content.

## Implemented foundations

Implemented means available in this source tree. See the [changelog](../CHANGELOG.md) for release boundaries and the [status table](specs/README.md#status) for remaining limitations.

| Area | Available today | Remaining boundary |
| --- | --- | --- |
| Design and review | [v0.1 through v0.7](AZWEAVE.md), [lineage, permission requests, failures and assumptions](AZWEAVE.md#design-intent), interaction and delivery intent, scoped latency objectives, journeys, private attached documentation, targeted edits, decisions, questions, summaries and semantic diffs | Base-view semantics. Recheck external companion links after renames. Plain D2 stays supported. |
| Agents and catalog | [Local skills and prompts](MCP.md#local-plugin-and-skills), five reference starters, 81 curated profiles and 55 resource mappings | Research dependencies before designing. Catalog coverage alone cannot establish prerequisites. |
| Large diagrams | VIS-01–05 cover folding, views, diagnostics, routing and offline HTML from Studio and MCP | Dense routes may exhaust the budget. Test more shapes and [measure interactions](specs/README.md#large-diagram-performance-tests) before changing the D2 routing default. |
| [Spec-driven Architecture](specs/SDA.md) | Requirements, traceability, baselines, checks, evidence, policies, [CLI and CI](ARCHITECTURE_CI.md), contracts, Spec Kit and snapshot comparison | Observations cover recovery time. Drift covers region and system-assigned identity in supplied normalized inventories. |

Keep rendering, conversion and review on the user's device, including in the planned [hosted edition](#hosted-edition). Its release 2 chat plugins are the exception: they process only the source a user submits. Hosted accounts, cloud diagram storage, real-time collaboration, additional layout engines and AWS/GCP icon packs remain outside the plan.
