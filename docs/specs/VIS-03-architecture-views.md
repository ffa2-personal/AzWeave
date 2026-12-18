# VIS-03 Architecture views

**Priority** P2 · **Size** L · **Depends on** [VIS-01](VIS-01-collapsible-groups.md), [VIS-02](VIS-02-connector-routing.md)

## Why

An executive, application owner and security reviewer can have different questions about the same design. Maintaining separate drawings makes it easy for their answers to drift apart.

## Scope

Add a **View** selector to Preview with **Full** as the default. Deliver the four derived views first, then selected-view image exports. Support `.d2` and `.azweave` using the same compiled base diagram.

## Design

| View | Inclusion rule |
| --- | --- |
| Executive | Show top-level actors, ungrouped components and collapsed system groups. Summarize direct flows between them. |
| Logical | Show components, their containing groups and direct interactions. Allow the presenter to collapse supporting groups. |
| Network | Include declared network boundaries, recognized network services, edges with explicit connectivity or protocol, and their endpoints. |
| Security | Include identity and security services, services with declared identity, authenticated edges and their endpoints. |

Use declared fields first and exact catalog matches second. Include ancestor groups for context. Explain each inclusion with its source ID and matching field or profile. For plain D2, show a coverage notice when semantic information is unavailable. Offer **Show full diagram** when nothing matches.

Reuse VIS-01 for aggregation and VIS-02 for visible routing. A path through a filtered component must never become a new direct connection. Show counts of omitted components and flows. Let users temporarily include extra nodes, reset a view and return to Full with the previous viewport restored.

Keep selections per file in memory. Re-evaluate against each valid revision. Editing, validation, architecture review and source exports always use the full graph. **Export current view** produces SVG or PNG with a view label and only visible content. Describe the feature as a presentation aid; users must check exports before sharing.

## Files

- New `src/core/architecture-views.mjs`, `src/core/visibility.mjs`, `src/intelligence/services.mjs`.
- `src/editor/app.js`, `src/editor/d2-view.js`, `public/index.html`, `public/style.css`.
- New `test/architecture-views.test.mjs` and isolated browser export tests.

## Acceptance

- Use one synthetic design with a user, API, store, network boundary, authenticated call and unrelated worker. Assert exact visible IDs, omitted counts and inclusion reasons for each preset.
- Filtering the middle component from A → B → C never creates A → C. Every visible aggregate resolves to original connections.
- A plain D2 diagram with no matching evidence displays the coverage message and a route back to Full. A label containing “secure” alone never triggers inclusion.
- After an edit removes a service, switching views leaves no stale IDs. Returning to Full restores all remaining nodes, manual positions and zoom.
- Inspect SVG markup and PNG output for hidden labels, notes and unrelated content. Confirm editable exports retain the full model. Pass the [shared performance tests](README.md#large-diagram-performance-tests).

## Out of scope

Access control, automatic redaction, separate architecture files, new language syntax, board-specific projections and generated deployment configurations.
