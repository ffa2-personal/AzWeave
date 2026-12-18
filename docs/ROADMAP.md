# AzWeave design backlog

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
