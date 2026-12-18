# AzWeave design backlog

**Current delivery order for large diagrams:** VIS-01 collapsible groups →
VIS-02 connector diagnostics, then routing → VIS-03 architecture views and
exports. Each step builds on the same compiled graph. The language and
service catalog tracks retain their separate AW priorities.

## Next wave: decisions, workshops and handoff

Prioritized, agent-ready specs are in [specs/](specs/README.md). Start with
AW-01 to AW-07: decision records, open questions, the review loop, design
summaries, semantic diffs and requirement checks.

The [language roadmap](LANGUAGE_ROADMAP.md) covers `.azweave` itself, from
v0.1 to a stable 1.0.

## Spec-driven Architecture

The [SDA delivery plan](specs/SDA.md) builds on AW-04 through AW-07. Its worked example traces an Orders API requirement to a connection, checks the declared design and records a reviewed baseline.

**Available:** Intelligence and `evaluate_architecture` read a [requirements companion](AZWEAVE.md#requirements-companion), resolve [links](AZWEAVE.md#links), report coverage and run [checks](AZWEAVE.md#checks) on declared fields. [Baselines](AZWEAVE.md#baselines) record reviewer acceptance. [Evidence](AZWEAVE.md#evidence) adds recovery-time measurements supplied by the user and checks their freshness against a specific design.

[Policy packs](AZWEAVE.md#policy-packs) bind pinned organization rules to project targets. The editor and MCP report each result, exclusion and conflict, and compare revisions with a reviewed baseline.

The [architecture check command](ARCHITECTURE_CI.md) runs locally and in CI. The editor, MCP and CLI share review readiness and default and strict exit codes. Export a draft or approved [implementation contract](AZWEAVE.md#implementation-contract) from Baseline or via `build_contract`.

For [GitHub Spec Kit](SPEC_KIT.md), prepare planning context, a checklist and a task and test mapping in Baseline or via `prepare_spec_kit_context`. After handoff, [compare an approved contract](AZWEAVE.md#compare-implementation) with a normalized IaC or observed inventory in Baseline or via `compare_implementation`. The first version compares declared region and system-assigned identity. Direct ARM template import depends on AW-13.

## Current focus: navigating large architectures

| Spec | Workshop outcome |
| --- | --- |
| [VIS-01 · Collapsible groups](specs/VIS-01-collapsible-groups.md) | Start with system boundaries, then open one group without losing its external connections. |
| [VIS-02 · Connector routing](specs/VIS-02-connector-routing.md) | Follow a flow without lines obscuring labels, and identify unresolved collisions. |
| [VIS-03 · Architecture views](specs/VIS-03-architecture-views.md) | Switch between executive, logical, network and security perspectives on one design. |

All three share the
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

**Remaining acceptance work:** verify complex groups across more D2 shapes,
evaluate fully curved paths, and measure drag and view-switch latency
on additional large fixtures. The complete specs remain open.

## Preview: `.azweave` architecture source

The [language specification](AZWEAVE.md) covers service identities, boundaries,
connection properties and workload objectives. The editor and MCP share one
compiler. Plain `.d2` remains the default and needs no migration.

Before stabilizing the language:

- [x] Extend diagnostics for misspelled properties in v0.1 and v0.2.
- [ ] Extend diagnostics for ambiguous scopes. Compare the
  semantic model with actual D2 IDs for complex paths, overrides and boards.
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
- Provide reference architectures and visual review feedback before saving.
  MCP `check_layout` and `render_diagram` now give assistants that feedback
  ([AW-19](specs/AW-19-visual-feedback.md)); reference architectures remain open.

Acceptance example: a client calls an API inside Azure over HTTPS, and the API
queries Azure SQL. Both service labels and connector captions should be legible
at fit-to-screen size. Use a synthetic fixture for regression tests.
