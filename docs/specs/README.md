# AzWeave feature backlog

Start with the [planned work](#planned-work) and the [roadmap](../ROADMAP.md). Split large specs into independently testable changes. Follow the [shared rules](#rules-for-every-spec) for every change.

## Spec-driven Architecture

The [SDA track and worked example](SDA.md) connect customer requirements to decisions, checks, reviewed baselines and engineering handoff. Apply the [interface decision](#choosing-studio-mcp-or-both) to each SDA task. Shared evaluations must agree on the same inputs.

## Status

**Active work · [AW-50 agent handoff](AW-50-status.md)**. The [AW-52 scorecard](AW-52-results.md) ranks the gaps measured on 27 December 2026. Start here for the checkpoint, decisions, remaining risks, reproducible checks and next client rehearsal.

Update this table when a spec starts or lands. Claim a spec by setting **In progress** with the branch name before starting, so parallel agents don't overlap.

| Track | Done | In progress | Next up |
| --- | --- | --- | --- |
| Studio integration | [Phase 12](Studio-integration.md#phase-12) merged on `main`. One Studio for Microsoft Azure Solution Engineers in vendor presales. [Classic recovery](Studio-integration.md#recovering-classic) | — | Keep [Phase 13 checks](Studio-integration.md#phase-13) green. |
| Visual editing | [AW-39 through AW-45](../ROADMAP.md#visual-editing-milestones) in both file formats | — | Live rehearsal and [manual accessibility checks](../STUDIO_UI.md#verification). |
| Native diagram formats | [AW-38](AW-38-native-diagrams.md) AzWeave defaults and dual-format flowchart and sequence editing | — | Rehearse both formats before release. |
| Blank architecture | [AW-37](AW-37-blank-architecture.md) blank default, visual first steps and native architecture examples | — | Rehearse the first edit. |
| Rich labels | [AW-36](AW-36-node-labels.md) Studio and MCP edits for D2 and AzWeave, plus [LANG-09](../AZWEAVE.md#attached-documentation) private notes and snippets | — | Rehearse selective sharing |
| Guided workshops | AW-34 Orders proposals, AW-35 dependency review and AW-10 Studio workshop | — | Rehearse with a presenter. Coverage is limited to the Orders pilot and [two dependency rules](../MCP.md#dependency-coverage). |
| Visual flowcharts | [AW-23A/B](AW-23-visual-flowcharts.md) process editing, advisory checks, swimlanes and image exports | — | Lanes support flat graphs running down or right in both formats. |
| Visual sequences | [AW-22A/B](AW-22-visual-sequences.md) ordered messages and [AW-40](AW-40-advanced-sequences.md) nested guards, notes, waits and activations | — | Use Code for custom message styles. |
| Group navigation | VIS-01 and VIS-03: nested folding, search, keyboard focus; five views with sourced inclusion reasons; labelled SVG and PNG exports; source, revision, undo history and graph IDs checked per interaction; no TALA requests. [VIS-05](VIS-05-offline-explore.md): standalone interactive Explore export from the editor and MCP. | — | — |
| Connector routing | VIS-02: diagnostics, detours on straight spans and caption adjustments. VIS-04: clear connector router, on by default for `.azweave` and opt-in for `.d2` with `# @routing clear`; crossings reported separately from conflicts | — | Decide the `.d2` default after a release of use. Very large or dense boards can exhaust the routing budget; the remaining lines keep the engine route and are listed. Fully curved routes are out of scope |
| Service catalog | AW-15a, AW-15b, AW-16 waves A, B and C (81 profiles, 55 resource mappings); shared resource types need an explicit catalog ID | — | Gaps: Private DNS zone, Fabric Activator, Site Recovery and managed Prometheus lack distinct icons; catalog titles come from icon files. Unverified `kind` values: `FormRecognizer`, `ContentSafety`, Machine Learning `Default` |
| [Language](../LANGUAGE_ROADMAP.md) | AW-01, AW-02 decisions, AW-03 questions, AW-04 review loop, AW-08 model fields and performance goals. LANG-01 named operations (0.3), LANG-02 ordered journeys (0.4), [LANG-03 scoped latency objectives](../AZWEAVE.md#scoped-latency-objectives) (0.5) and [LANG-04 interaction and delivery](../AZWEAVE.md#interaction-and-delivery) (0.6). [LANG-05 through LANG-08](../AZWEAVE.md#design-intent) add lineage, permissions, failure scenarios and dated assumptions (0.7) in Studio and MCP. AW-31 includes versioned fixtures and upgrade previews. | — | Validate the 0.7 preview in a workshop. Review external companion links separately after a rename. |
| Studio | Design, Views, Review, Workshop, Present and Deliver on `main`. Requirements are in Review. See [unreleased changes](../../CHANGELOG.md#unreleased). | — | [Studio UI checks](../STUDIO_UI.md) for AW-50 handoff |
| Review | AW-07 requirement checks, AW-05 design summary, AW-06 semantic diff and [AW-11](AW-11-alternatives.md) alternatives in Studio and MCP | — | AW-50 review using existing checks. AW-24 later. |
| MCP and plugin | AW-09 customer meeting prompts, AW-17, AW-18, AW-19 `render_diagram` (SVG and PNG) and `check_layout`, AW-20 five reference architecture starters, [AW-21 local plugin and skills](AW-21-plugin-and-skills.md) | AW-50 workflow validation. The first build is in MCP preview `1.1.0-preview.4`. [Live rehearsals](AW-50-se-rehearsal.md#live-assistant-rehearsal) done in Claude Code and Codex | [AW-50 comparative trial](AW-50-benchmark.md) with Solution Engineers |
| Spec-driven Architecture | [SDA-01](SDA-01-requirements.md) companion, [SDA-02](SDA-02-traceability.md) traceability, [SDA-03](SDA-03-baselines.md) baselines, [SDA-04](SDA-04-fitness-functions.md) checks, [SDA-05](SDA-05-evidence.md) recovery-time evidence, [SDA-06](SDA-06-policy-packs.md) policies, [SDA-07](SDA-07-cli-ci.md) CLI, [SDA-08](SDA-08-implementation-contract.md) contracts, [SDA-09](SDA-09-spec-kit.md) Spec Kit and [SDA-10](SDA-10-architecture-drift.md) offline comparison. [Automated handoff tests](../../test/reference-handoff.test.mjs) cover the AW-20 Fabric and Foundry starters. | — | Pilot the handoff with a delivery engineer. ARM import depends on AW-13. Only the base diagram is evaluated. `evaluatorVersion` stays 1 until a release has produced baselines |

Sprint 2 was integrated on `integration/sprint-2` from `main` at `0ea15e7`.
Sprint 3 (VIS-04, AW-05, AW-06, AW-16 wave C, AW-20) was integrated on `integration/sprint-3` from `main` at `2a2a2c9`.
SDA-01 through SDA-10 and AW-04 were merged into `main` at `2186f04`.
Use the planned work table below for the next waves.

## Planned work

Follow the [roadmap](../ROADMAP.md) for wave exit tests and the [product direction](../ROADMAP.md#product-direction). The Wave 2A visual editors are on `main` through AW-45. AW-50 is in progress, ahead of Wave 2B. AW-51A through AW-51C follow it and come before canvas enhancements such as AW-48. Defer new drawing and modeling work and AW-49 while validating the MCP meeting workflow. When starting a spec, add the branch to **In progress** in the status table. On completion move the row to the implemented index and record any remaining limitations above.

| Wave | ID | Spec | Priority | Size | Depends on | Outcome |
| --- | --- | --- | --- | --- | --- | --- |
| 2C (active) | [AW-50](AW-50-guided-mcp.md) | Guided architecture and MCP context budgets | P0 | L | AW-34, AW-35, AW-47 for hosted handoff | Guide an SE from a brief to a recommendation with explicit assumptions and prioritized questions. |
| Next after 2C | [AW-51A](AW-51-review.md#aw-51a) | Check a changed answer | P0 | M | AW-50 | Detect stale maps and obsolete paths. Surface mandatory findings even on a matching draft. |
| Next after 2C | [AW-51B](AW-51-review.md#aw-51b) | Trace the impact | P0 | M | AW-51A | Explain which linked decisions, owners and tests to revisit. Preserve unrelated decisions. |
| Next after 2C | [AW-51C](AW-51-review.md#aw-51c) | Compare views | P0 | M | AW-51B | Show one revision consistently without exposing private content. |
| Evaluation · automated suites done | [AW-52](AW-52-evaluation.md) | Architecture evaluation | P0 | L | AW-50 benchmark | Measure change handling, defect detection, history, round trips and scoring on synthetic fixtures. [Scorecard](AW-52-results.md). Live suites need an approved budget. |
| Done on `eval/architecture-benchmark` | [AW-52 G1, G4–G9](AW-52-gaps.md) | Prohibited connections, questions already answered, reviewed-evidence expiry, save log, renames, Spec Kit questions, export omissions | P0–P2 | S–M each | AW-51A, AW-51F, AW-30 | Seven gaps closed or narrowed in [PR 82](https://github.com/ffa2-personal/AzWeave/pull/82): 1 of 9 seeded defects is still missed and no control raises a finding. |
| Next after 2C | [AW-52 wave B: G2, G3](AW-52-gaps.md#batch-2) | Decisions the design contradicts, assumptions and reopening | P0 | M each | AW-51B | Planned, decisions recorded, not started. Then the [follow-ups](AW-52-gaps.md#follow-ups-from-the-merged-gaps): private ways in for a prohibited entry point, and coalesced Studio save logs. |
| Built, [first live runs](AW-53-live-runs.md) done | [AW-53](AW-53-meeting-to-design.md) | From a meeting to a design | P0 proposed | S + S, then M | AW-09, AW-34, AW-50. Slice C is deferred with G3 | From a summary or transcript, create a checked design with its questions and findings, or show what a later meeting changes and puts in doubt. |
| Built, [first live runs](AW-53-live-runs.md) done | [AW-54](AW-54-mcp-core.md) | A core set of MCP tools | To be confirmed | S, then M | AW-50, AW-53 | New connections start with the 25 tools an SE uses. The full set stays available, and a limit stops the core from growing. |
| Built, [live rerun](AW-53-live-runs.md#second-round-after-aw-55) done | [AW-55](AW-55-one-answer.md) | One answer settles what it covers | To be confirmed | M | AW-53 | The assistant matches an answer to every open item it covers, the SE confirms, and one save closes them. Review groups findings by topic and separates customer questions from design work. |
| Trial · scripted run done | [AW-51D](AW-51-review.md#aw-51d) | Azure MCP discovery | P0 | S | AW-50 web control | No adapter: Cloud Architect added a turn and no Azure advice. Failure cases and an SE run remain. |
| Trial | [AW-51E](AW-51-review.md#aw-51e) | Studio usability | P1 | S | AW-50 | Record where an SE loses context and propose the smallest fix. |
| After 2C | [AW-51F](AW-51-review.md#aw-51f) | Evidence gaps | P1 | M | AW-51B | Test one additional comparison at a time with freshness and provenance. |
| Trial | [AW-51G](AW-51-review.md#aw-51g) | Delivery interoperability | P1 | S per receiver | Two reviewed exports | Record which IDs, decisions and checks survive in each receiver. |
| Preview–5 | [AW-31](AW-31-compatibility.md) | Language compatibility and migration | P1 | L | AW-01, AW-06, AW-18 | Detect changes in meaning and preview safe upgrades. |
| 2B | [AW-24](AW-24-health.md) | Architecture health dashboard | P0 | M | SDA-07, AW-04 | Find review blockers and the next action in Studio. |
| 2B | [AW-26](AW-26-what-if.md) | What-if analysis | P1 | M | AW-11, AW-17, AW-35, SDA-07 | Preview the consequences of one proposed edit. |
| 2B | [AW-30](AW-30-lifecycle.md) | Architecture lifecycle | P1 | M | AW-06, SDA-03, SDA-10 | Track current, proposed, approved and observed revisions. |
| 3 | [AW-25](AW-25-review-package.md) | Customer review package | P0 | M | AW-05, SDA-08, AW-24 | Share a reviewed selection of diagrams, decisions and evidence gaps. |
| 3 | [AW-27](AW-27-patterns.md) | Reusable architecture patterns | P1 | L | AW-20, AW-35 | Compose researched fragments without breaking existing IDs. |
| 3 | [AW-32](AW-32-visual-quality.md) | Diagram quality standards | P1 | M | AW-19, VIS-04 | Check legibility at presentation size. |
| 4 | [AW-13](AW-13-bicep-import.md) | Bicep and ARM import | P1 | L | AW-15, SDA-10 | Import a draft and prepare a mapped IaC snapshot. |
| 4 | [AW-12](AW-12-bicep-draft.md) | Bicep draft export | P1 | L | AW-08 | Hand off a starter template with explicit gaps. |
| 4 | [AW-28](AW-28-drift.md) | Expanded implementation comparison | P1 | L | SDA-10, SDA-08 | Compare SKU, redundancy, identity and network declarations. |
| 4 | [AW-29](AW-29-measurements.md) | Verification of service objectives | P1 | L | SDA-05, SDA-07 | Evaluate availability, recovery point, latency and throughput evidence. |
| 4 | [AW-14](AW-14-pricing-export.md) | Pricing worksheet | P2 | M | AW-08 | Prepare a rough estimate with explicit assumptions. |
| 5 | [AW-33](AW-33-distribution.md) | Installation and upgrades | P2 | M | AW-21 | Verify local setup, upgrades and rollback. The per-user Windows installer is built; diagnostics and rollback remain. |
| Hosted | [AW-46](AW-46-hosted-studio.md) | Hosted Studio without sign-in | To be confirmed | XL | Phase 1 feasibility | Open the complete Studio from a link and keep diagrams on the device. |
| Editing | [AW-48](AW-48-component-size.md) | Resize components and groups | To be confirmed | S | None | Drag a corner, enter a size, reset it, and make the same change through MCP. |
| Hosted | [AW-47](AW-47-studio-links.md) | Standalone MCP server with Studio links | To be confirmed | M | AW-46 online pilot | Install one package, ask for a design and open it at azweave.com. |
| Deferred | [AW-49](AW-49-cli.md) | Command line for terminal assistants | To be confirmed | M | AW-47 | Run every MCP tool as a command, with a short index instead of up-front tool descriptions. |

AW-31 covers versioned conformance fixtures and the Studio and MCP upgrade preview. Studio on `main` supports separate D2 Workshop copies through Enable Workshop, the shared API and MCP. Grammar and deprecation rules remain open. AW-11 builds on Studio’s existing semantic comparison. AW-28 can use normalized fixtures while AW-13 is in development.

## Implemented feature index

Priorities below describe the original implementation order. See the [SDA index](SDA.md#delivery-order) for SDA-01 through SDA-10.

| ID | Spec | Priority | Size | Depends on | Relevance |
| --- | --- | --- | --- | --- | --- |
| [Studio Phase 9](Studio-integration.md#phase-9-switching-contract) | Two interfaces in one editor | P0 | L | Phase 8 | Keep Classic as the default and preserve work when switching. |
| [Studio Phase 8](Studio-integration.md) | Shared rendering, editing and Workshop copy checks | P0 | L | Phase 7 | One local engine and file contract for Classic, the isolated client and MCP. |
| [AW-11](AW-11-alternatives.md) | Compare alternatives | P0 | M | AW-06, AW-16 wave A | Compare saved designs and their findings. |
| [AW-39](AW-39-database-designer.md) | Visual database and ERD designer | P0 | L | AW-38 | Edit tables, columns, keys and relationships on the canvas. |
| [AW-40](AW-40-advanced-sequences.md) | Advanced visual sequences | P0 | L | AW-22, AW-38 | Edit activation spans, notes, waits and nested alternatives. |
| [AW-41](AW-41-model-views.md) | Multiple visual views of one model | P0 | L | AW-38 | Save executive, technical and deployment views of one model. |
| [AW-42](AW-42-visual-styles.md) | Reusable styles and visual design rules | P1 | M | AW-38 | Preview and apply shared styles across nodes and connectors. |
| [AW-43](AW-43-uml-designer.md) | Visual UML class designer | P1 | M | AW-38 | Edit class members, signatures, visibility and relationships. |
| [AW-44](AW-44-grid-layout.md) | Grid and structured layout designer | P1 | M | AW-38 | Arrange rows, columns and groups with keyboard controls. |
| [AW-45](AW-45-visual-scenarios.md) | Visual scenarios and progressive diagrams | P1 | L | AW-38, AW-41 | Author scenarios and cumulative steps for presentations. |
| [AW-38](AW-38-native-diagrams.md) | Native diagrams across Studio | P0 | M | AW-37, AW-22, AW-23 | Default every new diagram type to AzWeave and retain D2 editing. |
| [AW-37](AW-37-blank-architecture.md) | Blank AzWeave architecture | P0 | S | Studio and compiler | Start with a service, boundary or requirements. |
| [AW-22](AW-22-visual-sequences.md) | Ordered messages and guarded branches | P1 | M per milestone | B follows A | Sketch and correct a login without Code or MCP. |
| [AW-23B](AW-23-visual-flowcharts.md) | Swimlanes and handoffs | P0 | M | AW-23A | Show ownership on the canvas and in exports. |
| [AW-23A](AW-23-visual-flowcharts.md) | Visual process editing | P0 | M | D2 graph editor | Draw decisions, edit connectors and check paths in Studio. |
| [AW-34](AW-34-discovery.md) | Requirement-driven design | P0 | L | AW-09, AW-20, SDA-02 | Turn a brief into a checked draft with traceable choices. |
| [AW-35](AW-35-dependencies.md) | Dependency validation | P0 | L | AW-15, AW-16, AW-04 | Explain service prerequisites and gaps using cited rules. |
| [AW-10](AW-10-workshop-mode.md) | Guided workshop | P0 | L | AW-04, AW-05, AW-17 | Join existing Studio actions in a guided flow. |
| [AW-01](AW-01-language-v02-gate.md) | Language v0.2 header and typo diagnostics | P0 | S | – | Foundation. Lets new keys arrive without changing v0.1 meaning |
| [AW-15](AW-15-service-catalog.md) | Service catalog as data, stable IDs, resource-type services | P0 | L | – | Accepts indexed Azure resource types alongside curated profiles |
| [AW-02](AW-02-decision-records.md) | Decision records | P0 | M | AW-01 | Core differentiator. Records *why* in the source |
| [AW-03](AW-03-open-questions.md) | Open questions | P0 | M | AW-01 | Core differentiator. Shows what is still undecided |
| [AW-04](AW-04-review-loop.md) | Review → question → decision loop | P0 | M | AW-02, AW-03 | Turns Review prompts into recorded outcomes |
| [AW-05](AW-05-design-summary.md) | Design summary export | P1 | M | AW-02, AW-03 | Customer handoff document SEs write by hand today |
| [AW-06](AW-06-semantic-diff.md) | Semantic diff | P1 | M | AW-02, AW-03 | "What changed since the last workshop" |
| [AW-07](AW-07-requirement-checks.md) | Requirement consistency checks | P1 | S | – | Review grounded in declared intent |
| [AW-16](AW-16-service-coverage.md) | Service coverage waves A, B, C | P1 / P2 | S per wave | AW-15a | Curated profiles for the services customers actually name |
| [AW-08](AW-08-language-fields.md) | More language fields | P2 | M | AW-01 | Covers more of a real design conversation |
| [AW-09](AW-09-se-prompts.md) | SE workflow MCP prompts | P2 | S | AW-03, AW-05 | Lets any AI assistant run these workflows |

### Large diagram delivery order

| ID | Spec | Priority | Size | Depends on | Relevance |
| --- | --- | --- | --- | --- | --- |
| [VIS-01](VIS-01-collapsible-groups.md) | Collapsible groups | P0 | M | – | Explore one subsystem at a time while keeping external flows visible |
| [VIS-02](VIS-02-connector-routing.md) | Connector routing and label clearance | P1 | L | VIS-01 graph mapping | Detect conflicts before changing routes |
| [VIS-03](VIS-03-architecture-views.md) | Architecture views | P2 | L | VIS-01, VIS-02 | Present four perspectives from the same source |
| [VIS-04](VIS-04-clear-connector-router.md) | Clear connector router | P0 | L | VIS-02, AW-19 | No line through a box, title or caption on a large architecture |
| [VIS-05](VIS-05-offline-explore.md) | Explore in offline HTML | P1 | L | VIS-01, VIS-03, VIS-04 | Share the interactive Explore experience without suggestions or an AzWeave installation |

### MCP, skills and plugin

| ID | Spec | Priority | Size | Depends on | Relevance |
| --- | --- | --- | --- | --- | --- |
| [AW-17](AW-17-targeted-edits.md) | `set_field` and `rename_node` | P0 | M | – | Small, safe edits instead of resending whole files |
| [AW-19](AW-19-visual-feedback.md) | `render_diagram` and `check_layout` | P0 | M | VIS-02 | Assistants can see and fix crossed labels and overlaps |
| [AW-18](AW-18-mcp-protocol-features.md) | Completions, diagram resources, model schema | P1 | M | – | Better behavior in every MCP client at low cost |
| [AW-20](AW-20-reference-architectures.md) | Reference architecture starters | P1 | M | AW-16 wave A | Start a workshop from a validated baseline |
| [AW-21](AW-21-plugin-and-skills.md) | Plugin, design and workshop skills, slash commands | P1 | M | – | One install; SE workshop know-how as a skill |

### Delivery example

The worked [Orders API example](SDA.md) connects decisions and open questions to requirements, review and handoff.

**Deliberately not planned:** real-time collaboration, hosted accounts, cloud diagram storage, more layout engines, and AWS/GCP icon packs. These conflict with the local-first approach or compete on drawing. [AW-46](AW-46-hosted-studio.md) hosts the application without accounts or stored diagrams.

## Large diagram performance tests

VIS-01 through VIS-03 share an isolated synthetic fixture: at least 45 shapes,
three levels of nesting, 41 connections, parallel and reverse edges, long
captions, fixed ports and pinned nodes. Use a separate sparse fixture as a
control. Record the initial compile time separately from interaction latency.

- Reuse the last valid compiled graph. Collapse, expand and view changes must
  issue zero TALA requests. Cache only within the current diagram revision.
- On a documented reference machine at 1440 × 900, measure 20 warm interactions.
  Target p95 under 250 ms from input to visible feedback and under 1 second
  to settled geometry. Report timings separately from deterministic CI tests.
- Simulate a stalled optional TALA comparison. Keep the existing preview usable,
  allow immediate dismissal, and discard late results after a source or file
  change. A slow comparison must not block the next editor render.
- For each interaction, assert unchanged source bytes, revision, undo history
  and full graph IDs. Test `.d2` and `.azweave` in a disposable library.

`npm run test:browser` prints the timings. It fails on one of them only:
**Improve connectors** on `Nested.d2` must finish within 1 second. It runs
headless Chrome or Edge at 1440 × 900 with a device scale factor of 1.25
against a local server and the `Nested.d2` fixture. Each import line is the
time from confirming the import to the first saved preview. The two
`Nested preview` lines cover 20 warm Explore interactions each, after
unmeasured warm-up runs: **Collapse all** and **Expand all** alternately, then
Executive, Logical and Full in turn. *Feedback* is the time from the input to
the next animation frame. *Settled* is the time until the export buttons are
enabled again and one more frame has been drawn. Both are the 19th of 20
sorted samples. The `Improve connectors` line is a single run, from the click
until the improved routes are shown, with the conflict counts before and after.
The `Routed.azweave` lines use the same fixture with the clear connector router
([VIS-04](VIS-04-clear-connector-router.md)): the median of five preview
requests with the engine's lines and with clear lines, whose difference is
what routing adds, and the 19th of 20 sorted drag moves from the pointer event
to the next animation frame.

The `Nested offline` lines repeat the 20 warm folds and view changes on the
standalone HTML export, after the test server stops. The browser opens local
files in a fresh context with networking disabled.

There is no shared reference machine. Record the processor, memory, operating
system, browser version and Node.js version beside any numbers you report,
and compare runs only on the same machine.

## Rules for every spec

Follow [AGENTS.md](../../AGENTS.md). In particular:

0. **Product test.** State in the spec how the change helps an architect make, explain, preserve or validate a better architectural decision. A change that only makes diagrams look better than the [presentable threshold](../ROADMAP.md#product-direction) needs, or matches a feature of a diagramming product, waits behind work that passes this test.
1. **Edit source modules**, not generated bundles. Shared logic goes in `src/core/` or `src/intelligence/` so the editor and MCP use the same code.
2. **Language changes** go through `src/core/azweave.mjs`. Existing `.d2` files and v0.1 `.azweave` files must keep their meaning byte for byte. Add a regression test that proves it.
3. **MCP contract changes**: register tools in `mcp.mjs` with the correct `readOnlyHint`, because read-only sessions must not register write tools. Writes go through `api()` in `src/server/store.mjs` with a revision. Update `docs/AGENT_GUIDE.md`, `docs/MCP.md` and `test/mcp.test.mjs`.
4. **Language docs**: update `docs/AZWEAVE.md`, add a synthetic example under `examples/` when useful, and update `docs/ROADMAP.md`.
5. **Guidance content**: every new rule cites a Microsoft source in `src/intelligence/guidance-sources.mjs`. Phrase rules as questions, not verdicts. Run `npm run check:guidance` when adding URLs.
6. **Tests**: use `node:test` with synthetic fixtures and an isolated `AZWEAVE_DIR`. Never use `Diagrams/` as a fixture.
7. **Shared evaluation**. Reuse SDA readiness and versioned inputs. Keep Studio and MCP results consistent. Treat external companions as user-supplied data and make any proposed changes explicit. No diagram, manifest or evidence content may trigger automatic file or network reads.
8. [Choose Studio, MCP or both](#choosing-studio-mcp-or-both) for each user task. Record the decision and its acceptance tests in the spec.
9. **MCP size.** A new capability first tries the agent guide, a prompt or an existing tool. A new [core tool](AW-54-mcp-core.md) replaces one: the limit is 25, and a test holds it.
10. **Done when:** `npm run build` and `npm test` pass. Editor changes must also pass `npm run test:browser`. Add a `CHANGELOG.md` entry.

## Choosing Studio, MCP or both

Start with the task the Solution Engineer needs to complete. Use the smallest change that lets them finish it. An existing tool, control or handoff may already be enough.

| When the SE needs to... | Start with | Check for success |
| --- | --- | --- |
| Clarify an incomplete brief, research prerequisites, compare trade-offs or explain a recommendation | MCP | The SE sees consequential assumptions, missing evidence and the next useful question. |
| Inspect or directly edit a design, navigate a meeting or select what to present | Studio | The SE can complete the task manually, without an assistant or re-entering the brief. |
| Validate a design, preserve references or apply a decision consistently | Shared core | Identical inputs and scope yield the same findings, IDs and decision status wherever used. |
| Start in one interface and continue in the other | Existing handoff first | The recipient can continue from the intended revision without retyping context or exposing private notes. |

Add a second entry point only when a concrete task needs it. Identify who would be blocked, what they would have to redo or which important error they could miss. A customer question may need recording in either interface. Presentation zoom belongs in Studio. Assistant tool discovery belongs in MCP. Sharing validation alone does not require another form or tool.

For new or revised specs record **Interface and handoff** in a few lines.

- **Task and decision**. Who acts, what they need, which existing path works, and why Studio, MCP, both or core alone is appropriate.
- **State and safety**. Identify what persists, what stays private or transient, and how the recipient continues. Preserve source format, IDs, links, layout and the distinction between assumptions, proposals and agreements. Keep read-only sessions free of writes. Assistant edits need inspection, preview and revision checks. Approval always requires explicit authorization.
- **Proof**. State a visible outcome and failure case. Test core rules with isolated fixtures, MCP behavior with integration tests and Studio behavior in the browser as applicable. For changes to shared state or handoff, verify every supported direction across Studio and MCP, including stale revisions for writes and both directions for editable round trips. Cover both formats where supported. Update the affected guides and both sides of a changed handoff.

Existing capabilities and tests remain supported. A decision to retire a workflow or change a public contract needs its own compatibility review.

## Spec template

Each spec has the same sections: **Why**, **Scope**, **Design**, **Files**, [**Interface and handoff**](#choosing-studio-mcp-or-both), **Acceptance**, **Out of scope**. Acceptance items are written as test cases. Implement them as tests before marking the spec done.

### Handoff for a contributor starting without the original discussion

Keep the roadmap short. Name the user, the decision they need to make, the observed failure, the current priority and the evidence that unlocks the next task. Link to a stable task heading on this board or in its spec. Give each independently verifiable change its own ID.

In the spec, make the following questions answerable from the checkout alone.

- **Why and scope.** What can the user do now? Give one concrete before and after example. Distinguish an observation on a named revision from a hypothesis or proposed behavior.
- **Design and files.** Where does the data enter, which existing function owns the rule and which tests already cover it? Identify inputs, outputs, error states, persistence and adjacent specs to avoid duplicating.
- **Interface and handoff.** State who acts next, what they can see, what stays private, and which decisions require human confirmation. Include one example of the expected user-visible result.
- **Acceptance and boundaries.** Give a command or reproducible walkthrough with a positive case, a failure case and an invariant. State the stopping point. For research, specify the artifact, the comparison and what would justify implementation. Leave unavailable trials unscored.
- **On handoff.** Record branch, commit, commands, actual results, remaining unknowns and one next action in the linked status note. Update the board in the same change. Never describe a planned result as measured.

For an example, see the [AW-51 worked change](AW-51-review.md#worked-example).
