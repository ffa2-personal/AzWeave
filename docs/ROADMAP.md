# AzWeave design backlog

## Preview: `.azweave` architecture source

The [v0.1 specification](AZWEAVE.md) covers service identities, boundaries,
connection properties and workload objectives. The editor and MCP share one
compiler. Plain `.d2` remains the default and needs no migration.

Before stabilizing the language:

- Extend diagnostics for misspelled properties and ambiguous scopes. Compare the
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
- Route around labels and check for collisions in the rendered view.
- Provide reference architectures and visual review feedback before saving.

Acceptance example: a client calls an API inside Azure over HTTPS, and the API
queries Azure SQL. Both service labels and connector captions should be legible
at fit-to-screen size. Use a synthetic fixture for regression tests.
