# VIS-05 Explore in offline HTML

**Priority** P1 · **Size** L · **Depends on** VIS-01, VIS-03, VIS-04 · **Status** Planned

## Why

After a workshop, a recipient should be able to open one HTML file, collapse the architecture to its main groups and follow a connection into a subsystem just as the presenter did in Explore.

## Scope

Upgrade **Export → Offline viewer (.html)** for `.d2` and `.azweave` base diagrams. Match Explore's appearance, controls, keyboard behavior and interactions. Omit suggestions, recommended changes and editor actions. Keep **Presentation (.html)** and its story navigation unchanged.

## Design

- Open directly in Explore's **Full** view with the exported drawing, outline, toolbar and zoom controls. Support nested group toggles on the drawing and in the outline, **Collapse all**, **Expand all**, search and focus, **Fit** and **Reset view**.
- Include Full, Executive, Logical, Network and Security views, inclusion reasons, omitted counts, **Connections**, factual layout diagnostics and current-view SVG/PNG downloads. Preserve reference links. Exclude suggestion payloads and controls such as **Improve connectors** and **Apply to preview**.
- Share Explore's UI and graph logic. The editor currently requests `/api/d2` to draw folded and filtered views. Provide an offline rendering path for arbitrary combinations of groups and views. Embed the necessary runtime, artwork, fonts and diagram data in one file.
- Keep the viewer read-only. Explain before export that recipients can reveal the entire base diagram, including collapsed and filtered content. Exclude editable source, presenter notes, private companion files and local paths. Treat labels and links as untrusted data. Only an explicit click on an external reference may open a network destination.
- Offer the same standalone export through a read-only MCP tool using the shared exporter. Document the tool, permission behavior and output in the agent guide and MCP reference.

## Files

Start with `src/editor/viewer.js`, `src/editor/explorer.js`, `src/core/visibility.mjs`, `src/core/architecture-views.mjs`, `mcp.mjs`, `scripts/browser-drag.mjs` and `test/mcp.test.mjs`.

## Acceptance

1. Open the exported file via `file://` in a fresh browser with AzWeave stopped and network access blocked. Compare the UI and behavior with Explore on the same synthetic `.d2` and `.azweave` fixtures. No server or external asset requests occur.
2. Collapse a child, close and reopen its parent, then search for a hidden component. Verify nested state, keyboard focus and original connection IDs, captions and directions. **Expand all** restores the original geometry.
3. Exercise all five views, reset, zoom, fit and image downloads. Compare visible IDs and omitted counts with Explore. Filtering A → B → C must never invent A → C.
4. Verify the HTML contains no suggestions, private source or notes. Test hostile labels and links, confirm reference navigation requires user action and regression-test the existing presentation export.
5. Open the MCP export in the same browser tests. Confirm both session modes leave the library unchanged. Run the [large diagram performance tests](README.md#large-diagram-performance-tests).

## Out of scope

Editing or saving architecture changes, review recommendations, hosted sharing and changes to the slide viewer.
