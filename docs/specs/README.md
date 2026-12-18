# Feature specs: next wave

These specs strengthen what sets AzWeave apart: **architecture decisions, customer workshops and handoff**. Drawing is left to D2. Each spec is sized so that one agent session can implement, test and document it.

## Status

Update this table when a spec starts or lands. Claim a spec by setting **In progress** with the branch name before starting, so parallel agents don't overlap.

| Track | Done | In progress | Next up |
| --- | --- | --- | --- |
| Group navigation | Nested folding, search, keyboard focus; source, revision, undo history and graph IDs checked per interaction; no TALA requests | VIS-03 · `feature/vis-03-views`. VIS-01 leftovers ride along: document the reference machine; compare the Explore canvas after Expand all; test the Edit/Story round trip | – |
| Connector routing | Diagnostics and detours on straight spans between curves | VIS-02 · `feature/vis-02-acceptance` · fully curved and arc (`A`, relative) paths; self-loops; re-check neighbors after drag; client → API → database fixture at two zooms; determinism, PNG export and Improve timing on the shared fixture | Share collision checks with AW-19 |
| Service catalog | AW-15a, AW-15b, AW-16 wave A (24 of 25 profiles); shared resource types need an explicit catalog ID | AW-16 wave B · `feature/aw-16b-coverage`. Private DNS zone still needs a distinct icon | Wave C |
| Language | AW-01 · header and typo diagnostics | AW-02, then AW-03 · `feature/aw-02-03-records` | AW-04 |
| Review | – | AW-07 · `feature/aw-07-requirement-checks` | – |
| MCP and plugin | AW-17, AW-18 including model schema | AW-19 · `feature/aw-19-visual-feedback` | AW-09 |

Sprint 2 starts from `main` at `0ea15e7`. AW-02 and AW-03 run in sequence on
one branch because they share `readRecords`; that branch also extends the
model schema. AW-07 only adds the `durationSeconds` export to the compiler.
VIS-02 owns `collisions.mjs`, `diagram-checks.js` and routing and keeps the
exported signatures stable; AW-19 consumes them through its own Node adapter.
VIS-03 owns `architecture-views.mjs` and the view parts of Explore. Validate
each branch independently and check their combined behavior before merging.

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
| [AW-10](AW-10-workshop-mode.md) | Workshop mode | P2 | L | AW-04, AW-05 | Guided customer session in the editor |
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

### MCP, skills and plugin

| ID | Spec | Priority | Size | Depends on | Relevance |
| --- | --- | --- | --- | --- | --- |
| [AW-17](AW-17-targeted-edits.md) | `set_field` and `rename_node` | P0 | M | – | Small, safe edits instead of resending whole files |
| [AW-19](AW-19-visual-feedback.md) | `render_diagram` and `check_layout` | P0 | M | VIS-02 | Assistants can see and fix crossed labels and overlaps |
| [AW-18](AW-18-mcp-protocol-features.md) | Completions, diagram resources, model schema | P1 | M | – | Better behavior in every MCP client at low cost |
| [AW-20](AW-20-reference-architectures.md) | Reference architecture starters | P1 | M | AW-16 wave A | Start a workshop from a validated baseline |
| [AW-21](AW-21-plugin-and-skills.md) | Plugin, design and workshop skills, slash commands | P1 | M | – | One install; SE workshop know-how as a skill |

### Language and service catalog delivery order

**Recommended order:** AW-01 → AW-02 → AW-03 → AW-04 → AW-05 → AW-06 → AW-07. Run the catalog track in parallel: AW-15a → AW-15b → AW-16 wave A. AW-07 has no dependencies and can run alongside either track. Together, the P0 and P1 specs make the demo: *agreed decisions, open questions, a summary document and what changed since last week.*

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

`npm run test:browser` prints the timings; it never fails on them. It runs
headless Chrome or Edge at 1440 × 900 with a device scale factor of 1.25
against a local server and the `Nested.d2` fixture. Each import line is the
time from confirming the import to the first saved preview. The two
`Nested preview` lines cover 20 warm Explore interactions each, after
unmeasured warm-up runs: **Collapse all** and **Expand all** alternately, then
Executive, Logical and Full in turn. *Feedback* is the time from the input to
the next animation frame. *Settled* is the time until the export buttons are
enabled again and one more frame has been drawn. Both are the 19th of 20
sorted samples.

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
