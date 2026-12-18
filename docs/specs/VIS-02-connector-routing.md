# VIS-02 Connector routing and label clearance

**Priority** P1 · **Size** L · **Depends on** VIS-01 graph mapping

## Why

A line through a caption can make two otherwise correct flows look like a single connection. Readers need to trace each arrow and read its purpose at normal presentation size.

## Scope

First deliver collision measurement and diagnostics. Then add an optional **Improve connectors** preview for the current layout. Keep original node positions and port choices.

## Design

1. Measure node bodies, icons, group headers and rendered text bounds after fonts load. Convert everything to diagram coordinates. Treat group interiors as traversable and reserve four diagram units around captions.
2. Detect line-to-label, label-to-label, line-to-node and line-to-line conflicts. Exclude intended endpoint contact and shared endpoints from crossing counts. Identify each conflict by edge ID and affected object ID.
3. Extend the existing orthogonal router. Honor explicit ports and avoid unrelated node bodies first. Try alternative bends and caption positions along straight segments. Rank valid candidates by caption collisions, crossings, shared segment length, bends, then length. Break ties by stable ID. Retain arrowheads and the full caption.
4. During drag, update incident edges only. On release, recompute affected neighbors within a bounded search budget. Keep the original route if no safer route exists. List unresolved conflicts with **Focus** actions and show before/after counts.
5. Apply the chosen geometry to Preview and its SVG, PNG and offline visual exports. Recalculate from the original graph after edits. Keep the routing preference local to the view. Do not alter the source or reinterpret a port to improve the score.

## Files

- `src/core/routing.mjs`, new `src/core/collisions.mjs`, `src/core/d2-engine.mjs`.
- `src/editor/d2-view.js`, `src/editor/visual.js`, `src/editor/app.js`, `public/index.html`, `public/style.css`.
- Routing and collision unit tests plus `scripts/browser-drag.mjs` for real font measurements and exports.

## Acceptance

- In a synthetic client → API → database diagram with long captions, no connector intersects a label or unrelated node after improvement. Verify bounds at two zoom levels.
- On a fixture with an avoidable crossing, reduce the crossing count without introducing a caption collision, moving nodes or changing fixed ports.
- Distinguish parallel calls, reverse calls and self-loops. Identical inputs yield identical paths. Preserve every original endpoint, arrowhead and caption.
- On an impossible route, retain a visible connection, show the unresolved conflict and focus the correct edge. Never report zero conflicts by hiding text.
- Compare exported SVG paths and label positions with Preview. Pass the [shared performance tests](README.md#large-diagram-performance-tests).

## Out of scope

New layout engines, moving services between groups, changing service dependencies and guarantees of zero crossings on arbitrary graphs.
