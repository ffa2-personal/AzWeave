# AzWeave design backlog

**Current delivery order for large diagrams:** VIS-01 collapsible groups →
VIS-02 connector diagnostics, then routing → VIS-03 architecture views and
exports → VIS-04 clear connector routing → VIS-05 interactive offline HTML
viewer. Each step builds on the same compiled graph. The language and
service catalog tracks retain their separate AW priorities.

## Next wave: decisions, workshops and handoff

[The backlog](specs/README.md) tracks delivery and priorities. AW-01 through AW-09
are implemented: decision records, open questions, the review loop, design
summaries, semantic diffs, requirement checks, ownership, data classification,
performance goals and customer meeting prompts. The [local plugin](MCP.md#local-plugin-and-skills)
adds design and workshop skills. The [workshop review](specs/AW-21-plugin-and-skills.md) was completed on 2026-12-18.

The [language roadmap](LANGUAGE_ROADMAP.md) covers `.azweave` itself, from
v0.1 to a stable 1.0.

## Proposed: visual sequence diagrams

[AW-22](specs/AW-22-visual-sequences.md) (P1) lets workshop participants
create and edit sequences in Design without writing D2 or connecting MCP.
Ordinary D2 flowcharts continue to use the graph editor.

1. **A — Ordered exchanges.** Arrange lifelines, edit requests and replies,
   undo changes and reopen the saved D2.
2. **B — Alternate outcomes.** Author guarded branches and preserve the
   success and failure paths when converting the Mermaid login example.

## Proposed: visual flowchart designer

[AW-23](specs/AW-23-visual-flowcharts.md) (P1) extends the D2 graph editor
independently of AW-22. Use mortgage intake to test both milestones.

1. **A — Process editing.** Draw start and end points, steps, decisions and
   documents. Label outcomes, insert steps and check paths for missing links.
2. **B — Swimlanes.** Assign owners, move steps across lanes and preserve
   handoffs in saved D2 and image exports.

## Spec-driven Architecture

The [SDA delivery plan](specs/SDA.md) builds on AW-04 through AW-07. Its worked example traces an Orders API requirement to a connection, checks the declared design and records a reviewed baseline.

**Available:** Intelligence and `evaluate_architecture` read a [requirements companion](AZWEAVE.md#requirements-companion), resolve [links](AZWEAVE.md#links), report coverage and run [checks](AZWEAVE.md#checks) on declared fields. [Baselines](AZWEAVE.md#baselines) record reviewer acceptance. [Evidence](AZWEAVE.md#evidence) adds recovery-time measurements supplied by the user and checks their freshness against a specific design.

[Policy packs](AZWEAVE.md#policy-packs) bind pinned organization rules to project targets. The editor and MCP report each result, exclusion and conflict, and compare revisions with a reviewed baseline.

The [architecture check command](ARCHITECTURE_CI.md) runs locally and in CI. The editor, MCP and CLI share review readiness and default and strict exit codes. Export a draft or approved [implementation contract](AZWEAVE.md#implementation-contract) from Baseline or via `build_contract`.

For [GitHub Spec Kit](SPEC_KIT.md), prepare planning context, a checklist and a task and test mapping in Baseline or via `prepare_spec_kit_context`. After handoff, [compare an approved contract](AZWEAVE.md#compare-implementation) with a normalized IaC or observed inventory in Baseline or via `compare_implementation`. The first version compares declared region and system-assigned identity. Direct ARM template import depends on AW-13.

## Future opportunities

These ideas are open for consideration. Specifications and delivery order are still undecided.

| Feature | Value |
| --- | --- |
| Requirement-driven architecture | Start with customer requirements and have an assistant propose a design that traces each choice to a requirement and lists its assumptions. |
| Architecture health dashboard | See unresolved decisions, requirement coverage, policy violations, stale evidence and approval readiness together. |
| Dependency validation | Flag potentially missing service prerequisites and cite the Microsoft guidance behind each finding. |
| What-if analysis | Try a different service, region or connectivity option and immediately see which requirements, decisions and checks it affects. |
| Architecture review package | Export diagrams, decisions, requirements, evidence gaps and implementation contracts together for review. |
| Reusable architecture patterns | Combine validated architectural building blocks into larger designs. |

## Current focus: navigating large architectures

| Spec | Workshop outcome |
| --- | --- |
| [VIS-01 · Collapsible groups](specs/VIS-01-collapsible-groups.md) | Start with system boundaries, then open one group without losing its external connections. |
| [VIS-02 · Connector routing](specs/VIS-02-connector-routing.md) | Follow a flow without lines obscuring labels, and identify unresolved collisions. |
| [VIS-03 · Architecture views](specs/VIS-03-architecture-views.md) | Switch between executive, logical, network and security perspectives on one design. |
| [VIS-04 · Clear connector routing](specs/VIS-04-clear-connector-router.md) | Follow connections around shapes, titles and captions. |
| [VIS-05 · Explore in offline HTML](specs/VIS-05-offline-explore.md) | Share one interactive file through **Export → Offline viewer (.html)** or `export_offline_viewer` over MCP. Recipients can collapse and expand groups, search, inspect connections, switch views and download images offline. |

These features share the
[large diagram performance tests](specs/README.md#large-diagram-performance-tests).
Once the full diagram is open, exploring it must work without waiting for TALA.

**Initial implementation:** the read-only Explore panel supports group folding,
flow inspection, collision checks, bounded connector detours, four perspectives
and SVG/PNG exports. The main editor continues to use the full source.

**Connector progress:** Explore measures curved paths, flags shared routes,
and tries moving captions alongside their lines. Full-view adjustments can
be applied to Preview and its visual exports until the next edit. Connectors
with rounded corners can detour along their straight sections while retaining
the original curves and arrow directions. Dragging updates only attached lines
before the normal render on release.

**Follow-up testing:** verify complex groups across more D2 shapes and measure
drag and view-switch latency on additional large fixtures. Fully curved
routes remain outside the VIS-04 scope.

## Preview: `.azweave` architecture source

The [language specification](AZWEAVE.md) covers service identities, boundaries,
connection properties and workload objectives. The editor and MCP share one
compiler. Plain `.d2` remains the default and needs no migration.

Before stabilizing the language:

- [x] Extend diagnostics for misspelled properties in v0.1 and v0.2.
- [x] Warn about unsupported field scopes and compare semantic declarations
  with base D2 node IDs and connections. Board-specific models remain planned.
- Add source-preserving property controls and an explicit D2 adoption workflow.
- Version catalog identifiers independently of service display names. Require
  source-backed prerequisites and regression examples for dependency rules.

## Deferred: Microsoft architecture visual design system

Teach assistants how to compose a customer-ready diagram alongside D2 syntax.
The first Claude-generated API and database example compiled correctly, but
the API connector crossed its label and small service icons sat in large boxes.

- Give MCP authors examples of standalone Microsoft icons, consistent sizing,
  whitespace and restrained subscription and network boundary styling.
- Use [VIS-02](specs/VIS-02-connector-routing.md) for label clearance and collision checks.
- Use the five [reference architecture starters](specs/AW-20-reference-architectures.md)
  and MCP `check_layout` and `render_diagram` for visual review before saving
  ([AW-19](specs/AW-19-visual-feedback.md)).

Acceptance example: a client calls an API inside Azure over HTTPS, and the API
queries Azure SQL. Both service labels and connector captions should be legible
at fit-to-screen size. Use a synthetic fixture for regression tests.
