# Feature specs: next wave

These specs strengthen what sets AzWeave apart: **architecture decisions, customer workshops and handoff**. Drawing is left to D2. Each spec is sized so that one agent session can implement, test and document it.

## Spec-driven Architecture

The [SDA track and worked example](SDA.md) connect customer requirements to decisions, checks, reviewed baselines and engineering handoff. Every SDA feature ships in the editor and over MCP together.

## Status

Update this table when a spec starts or lands. Claim a spec by setting **In progress** with the branch name before starting, so parallel agents don't overlap.

| Track | Done | In progress | Next up |
| --- | --- | --- | --- |
| Visual sequences | — | — | [AW-22](AW-22-visual-sequences.md) A ordered exchanges, then B alternate outcomes |
| Visual flowcharts | — | — | [AW-23](AW-23-visual-flowcharts.md) A process editing, then B swimlanes |
| Group navigation | VIS-01 and VIS-03: nested folding, search, keyboard focus; five views with sourced inclusion reasons; labelled SVG and PNG exports; source, revision, undo history and graph IDs checked per interaction; no TALA requests. [VIS-05](VIS-05-offline-explore.md): standalone interactive Explore export from the editor and MCP. | — | — |
| Connector routing | VIS-02: diagnostics, detours on straight spans and caption adjustments. VIS-04: clear connector router, on by default for `.azweave` and opt-in for `.d2` with `# @routing clear`; crossings reported separately from conflicts | — | Decide the `.d2` default after a release of use. Very large or dense boards can exhaust the routing budget; the remaining lines keep the engine route and are listed. Fully curved routes are out of scope |
| Service catalog | AW-15a, AW-15b, AW-16 waves A, B and C (81 profiles, 55 resource mappings); shared resource types need an explicit catalog ID | — | Gaps: Private DNS zone, Fabric Activator, Site Recovery and managed Prometheus lack distinct icons; catalog titles come from icon files. Unverified `kind` values: `FormRecognizer`, `ContentSafety`, Machine Learning `Default` |
| Language | AW-01, AW-02 decision records, AW-03 open questions, AW-04 review loop, AW-08 ownership, environment, tier, data, encryption and performance goals. Targeted edits preserve line endings and trailing comments. Renames and group moves carry inline `on` targets. | — | Review external companion links separately after a rename. |
| Review | AW-07 requirement checks, AW-05 design summary and AW-06 semantic diff | — | AW-11 |
| MCP and plugin | AW-09 customer meeting prompts, AW-17, AW-18, AW-19 `render_diagram` (SVG) and `check_layout`, AW-20 five reference architecture starters, [AW-21 local plugin and skills](AW-21-plugin-and-skills.md) | — | PNG rendering still needs the editor |
| Spec-driven Architecture | [SDA-01](SDA-01-requirements.md) companion, [SDA-02](SDA-02-traceability.md) traceability, [SDA-03](SDA-03-baselines.md) baselines, [SDA-04](SDA-04-fitness-functions.md) checks, [SDA-05](SDA-05-evidence.md) recovery-time evidence, [SDA-06](SDA-06-policy-packs.md) policies, [SDA-07](SDA-07-cli-ci.md) CLI, [SDA-08](SDA-08-implementation-contract.md) contracts, [SDA-09](SDA-09-spec-kit.md) Spec Kit and [SDA-10](SDA-10-architecture-drift.md) offline comparison. [Automated handoff tests](../../test/reference-handoff.test.mjs) cover the AW-20 Fabric and Foundry starters. | — | Pilot the handoff with a delivery engineer. ARM import depends on AW-13. Only the base diagram is evaluated. `evaluatorVersion` stays 1 until a release has produced baselines |

Sprint 2 was integrated on `integration/sprint-2` from `main` at `0ea15e7`.
Sprint 3 (VIS-04, AW-05, AW-06, AW-16 wave C, AW-20) was integrated on `integration/sprint-3` from `main` at `2a2a2c9`.
SDA-01 through SDA-10 and AW-04 were merged into `main` at `2186f04`.
Claim further work here before starting.

## Priority and relevance

| ID | Spec | Priority | Size | Depends on | Relevance |
| --- | --- | --- | --- | --- | --- |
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
| [AW-10](AW-10-workshop-mode.md) | Workshop mode | P2 | L | AW-04, AW-05, AW-17 | Guided customer session in the editor |
| [AW-11](AW-11-alternatives.md) | Compare alternatives | P2 | M | AW-06, AW-16 wave A | Shows trade-offs between two designs |
| [AW-12](AW-12-bicep-draft.md) | Bicep draft export | P3 | L | AW-08 | Links the design to delivery |
| [AW-13](AW-13-bicep-import.md) | Bicep import | P3 | L | – | Turns "someone built a visualizer" into an import path |
| [AW-14](AW-14-pricing-export.md) | Pricing estimate export | P3 | M | AW-08 | Rough cost signal |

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
| [AW-22](AW-22-visual-sequences.md) | Visual sequence editor and guarded branches | P1 | M per milestone | B follows A | Sketch and correct a login without Code or MCP |
| [AW-23](AW-23-visual-flowcharts.md) | Flowchart palette, decisions and swimlanes | P1 | M per milestone | B follows A | Trace business paths and ownership in a workshop |

### Language and service catalog delivery

AW-01 through AW-07 and AW-15 through AW-16 wave C are implemented. The worked [Orders API example](SDA.md) connects decisions and open questions to requirements, review and handoff.

**Deliberately not planned:** real-time collaboration, hosted accounts, more layout engines, and AWS/GCP icon packs. These conflict with the local-first approach or compete on drawing.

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

1. **Edit source modules**, not generated bundles. Shared logic goes in `src/core/` or `src/intelligence/` so the editor and MCP use the same code.
2. **Language changes** go through `src/core/azweave.mjs`. Existing `.d2` files and v0.1 `.azweave` files must keep their meaning byte for byte. Add a regression test that proves it.
3. **MCP contract changes**: register tools in `mcp.mjs` with the correct `readOnlyHint`, because read-only sessions must not register write tools. Writes go through `api()` in `src/server/store.mjs` with a revision. Update `docs/AGENT_GUIDE.md`, `docs/MCP.md` and `test/mcp.test.mjs`.
4. **Language docs**: update `docs/AZWEAVE.md`, add a synthetic example under `examples/` when useful, and update `docs/ROADMAP.md`.
5. **Guidance content**: every new rule cites a Microsoft source in `src/intelligence/guidance-sources.mjs`. Phrase rules as questions, not verdicts. Run `npm run check:guidance` when adding URLs.
6. **Tests**: use `node:test` with synthetic fixtures and an isolated `AZWEAVE_DIR`. Never use `Diagrams/` as a fixture.
7. **Done when:** `npm run build` and `npm test` pass. Editor changes must also pass `npm run test:browser`. Add a `CHANGELOG.md` entry.

## Spec template

Each spec has the same sections: **Why**, **Scope**, **Design**, **Files**, **Acceptance**, **Out of scope**. Acceptance items are written as test cases. Implement them as tests before marking the spec done.
