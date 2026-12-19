# VIS-05 Explore in offline HTML

**Priority** P1 · **Size** L · **Depends on** VIS-01, VIS-03, VIS-04 · **Status** Implemented

## Why

After a workshop, a recipient should be able to open one HTML file, collapse the architecture to its main groups and follow a connection into a subsystem just as the presenter did in Explore.

## Scope

Upgrade **Export → Offline viewer (.html)** for `.d2` and `.azweave` base diagrams. Match Explore's appearance, controls, keyboard behavior and interactions. Omit suggestions, recommended changes and editor actions. Keep **Presentation (.html)** and its story navigation unchanged.

## Design

- Open directly in Explore's **Full** view with the exported drawing, outline, toolbar and zoom controls. Support nested group toggles on the drawing and in the outline, **Collapse all**, **Expand all**, search and focus, **Fit** and **Reset view**.
- Include Full, Executive, Logical, Network and Security views, inclusion reasons, omitted counts, **Connections**, factual layout diagnostics and current-view SVG/PNG downloads. Preserve reference links. Exclude suggestion payloads and controls such as **Improve connectors** and **Apply to preview**.
- Share Explore's UI and graph logic. The editor requests `/api/d2` to draw folded and filtered views. The offline viewer passes the same generated projection to a bundled D2 WebAssembly worker using ELK. Both use the same clear connector router. Full restores the original SVG, including manual placement and applied connector adjustments.
- Keep the viewer read-only. Explain before export that recipients can reveal the entire base diagram, including collapsed and filtered content. Exclude editable source, presenter notes, private companion files and local paths. Treat labels and links as untrusted data. Only an explicit click on an external reference may open a network destination.
- Offer the same standalone export through a read-only MCP tool using the shared exporter. Document the tool, permission behavior and output in the agent guide and MCP reference.

## Files

`scripts/build-viewer.mjs` builds the HTML template from the editor's Explore panel, shared styles, Inter font and `src/editor/offline.js`. A content security policy permits the hashed runtime, embedded worker, WebAssembly, inline styles and data images and fonts. Chromium blocks a blob module worker on a local file origin, so the viewer loads the packaged D2 worker from a data URL. No server, fetch or installation is required after export.

Studio and Classic load the template on demand. MCP reads it from disk. Both paths call `src/core/offline-viewer.mjs` to insert an allowlist of graph fields, the base SVG, used artwork, catalog descriptions, base-board references and preset inclusion reasons as inert JSON. The compiler identifies reference comments in the D2 syntax tree and flags Markdown captions. The viewer derives their text from the sanitized drawing to exclude hidden comments and link destinations. The exporter checks XML-decoded links for embedded credentials before packaging the drawing.

`src/core/visibility.mjs` resolves search additions and folds. `src/editor/drawing.js` sanitizes the SVG before display. `src/editor/explorer.js` supplies the same controls, connection mapping, diagnostics and downloads in both contexts. The viewer shares Studio's responsive outline and connection inspector in `src/editor/studio-outline.js`; only Studio supplies **Inspect in Design**. `src/editor/viewer.js` still handles presentations and the simple sequence viewer.

`scripts/browser-studio.mjs` exports Orders platform and Commerce landing zone from Studio. `scripts/browser-drag.mjs` exports Classic fixtures, stops the test server and hands off to `scripts/browser-offline.mjs`. `test/mcp.test.mjs` checks resource content and both permission modes.

## Acceptance

1. Open the exported file via `file://` in a fresh browser with AzWeave stopped and network access blocked. Compare the UI and behavior with Explore on the same synthetic `.d2` and `.azweave` fixtures. No server or external asset requests occur.
2. Collapse a child, close and reopen its parent, then search for a hidden component. Verify nested state, keyboard focus and original connection IDs, captions and directions. **Expand all** restores the original geometry.
3. Exercise all five views, reset, zoom, fit and image downloads. Compare visible IDs and omitted counts with Explore. Filtering A → B → C must never invent A → C.
4. Verify the HTML contains no suggestions, private source or notes. Test hostile labels and links, confirm reference navigation requires user action and regression-test the existing presentation export.
5. Open the MCP export in the same browser tests. Confirm both session modes leave the library unchanged. Run the [large diagram performance tests](README.md#large-diagram-performance-tests).

### Local verification

On 2026-12-18, the offline `Nested.d2` fixture (45 shapes, 42 connections) ran in Chrome 159.0.8154.112 at 1440 × 900, scale 1.25, on Windows 11 Home 10.0.26300, AMD Ryzen AI 9 365, 31 GiB usable memory, Node.js 24.19.0. Across 20 warm interactions per case, p95 feedback / settled times with the Studio outline were 37 / 50 ms for folds and 43 / 52 ms for view switches. These measurements exclude initial file load and worker startup.

In offline Edge 159.0.4402.55, visible component IDs and connector counts matched the shared graph logic for all five views of each of the five bundled reference architectures. A separate read-only MCP export of the Foundry chat baseline (39 shapes and 30 connections) produced a 6.58 MB file. All five views and a Network PNG download worked after the MCP process stopped.

## Out of scope

Editing or saving architecture changes, review recommendations, hosted sharing and changes to the slide viewer.
