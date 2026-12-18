# VIS-01 Collapsible groups

**Priority** P0 · **Size** M · **Depends on** none

## Why

During a workshop, an engineer should be able to explain the whole system, then open one busy subsystem while keeping its callers and destinations visible.

## Scope

Add collapse and expand controls to Preview and Outline for nested groups in the base diagram. Include **Collapse all** and **Expand all**. The initial view remains fully expanded.

## Design

1. Keep a session-only set of collapsed group IDs. Derive the visible nodes from compiled group membership. Preserve nested choices when closing and reopening a parent. **Expand all** clears the set.
2. Replace each outermost collapsed group with a compact card showing its label, icon if present, hidden leaf count and internal connection count. Reclaim unused space locally. Keep the selected group in view.
3. Map each hidden endpoint to its visible ancestor. Count internal edges once. Aggregate crossing edges by visible endpoints and direction, retaining the original edge IDs and captions for inspection. Keep opposite directions separate. Preserve genuine connections to the group itself.
4. Use keyboard-accessible controls with `aria-expanded`. An Outline search hit expands its ancestors and focuses the selected node. Return focus to the group when it hides the selected child.
5. Preserve the full graph and its geometry. Entering Edit or Story restores the full diagram; returning to Preview restores the session selection. Source exports always use the original. Clear state on file change and discard removed IDs on recompile.

## Files

- New `src/core/visibility.mjs` for visible nodes, endpoint mapping and original edge IDs.
- `src/editor/app.js`, `src/editor/d2-view.js`, `public/index.html`, `public/style.css`.
- New `test/visibility.test.mjs` and isolated scenarios in `scripts/browser-drag.mjs`.

## Acceptance

- Collapse a group containing two nodes and one internal edge. Two outbound calls to one destination display a count of two; one return call remains distinct. Inspecting either direction returns exactly its original edge IDs.
- Collapse a child, collapse its parent, then reopen the parent. The child stays collapsed. Searching for a hidden leaf reveals and focuses it.
- With two identically labeled groups in different scopes, toggling one leaves the other unchanged. A quoted key containing a dot retains its actual parent.
- Expand all after repeated toggles. Compare original node positions, ports, locks and edge IDs. No generated card or aggregate edge appears in source, review results or exports.
- Pass the [shared performance tests](README.md#large-diagram-performance-tests).

## Out of scope

Persistent folding syntax, editing aggregate connections, modifying D2 boards and inferring groups from proximity.
