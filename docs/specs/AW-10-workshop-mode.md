# AW-10 Workshop mode

**Priority** P0 · **Size** L · **Depends on** AW-04, AW-05, [AW-17](AW-17-targeted-edits.md)

Split into two PRs: **10a** steps 1–2, **10b** steps 3–4.

## Why

An SE screen-sharing with a customer needs a guided flow, not a code editor. Workshop mode is the shape of the product demo: requirements, services, questions answered live, and a summary at the end.

## Scope

A full-screen guided panel for v0.2 `.azweave` files with four steps. The first three steps edit the source through shared modules. Summary is read-only. The Code view stays the source of truth.

## Design

Studio already edits goals, node and connection fields, tracks findings and previews summaries. Reuse those controls and the current document session. The remaining work is a guided sequence, audience-safe presentation, keyboard navigation and round-trip tests.

Entry through **Start workshop** in Studio Design for v0.2 files. Explain the required version for older files and leave their header unchanged. Esc or **Exit** returns to the editor. The layout is the diagram on the left (read-only Preview, with highlighting) and the step panel on the right.

| Step | Panel | Writes |
| --- | --- | --- |
| 1. Outcome | An outcome text area and fields for each requirement key, with hints from the AZWEAVE.md meanings | Store each public outcome line as a `# Workshop outcome: ` comment after the header. Leave other comments private and untouched. Use `setField(text, {field, value})` for `requirements`. |
| 2. Services | Studio’s inspector, icon palette and Services search. Selecting a node shows service, identity, region, SKU and redundancy fields. Selecting an edge shows authentication, protocol and connectivity | AW-17 `setField` with the selected `node` or `edge` |
| 3. Questions | Untracked Review findings and open questions as cards. Card actions are Answer, Decide, Track and Skip, using AW-04. The card's target is highlighted in the diagram | Reuse the Review and Questions actions backed by `upsertRecord` |
| 4. Summary | An audience-safe preview of the AW-05 summary with **Export .md** and **Copy** using the editor's existing `summary` request | Nothing |

Rules:

- Presentation-safe: no file paths, internal warnings or presenter notes in the panel. Show compiler warnings only as a small "n source warnings" link that exits to Code.
- All edits go through the same undo stack as Code. Keep Studio autosave and its conflict handling. Show saving, saved or conflict state in the workshop header. A conflict pauses edits and offers a return to Design for resolution.
- Keyboard: Ctrl+Enter submits the current card. Alt+←/→ moves between steps.
- Field controls must round-trip. Editing a value in the panel, then in Code, then reopening the panel shows the Code value.

### Shared edits

Use `setField(text, {node, edge, field, value}, inventory)` from `src/core/azweave-edit.mjs` on the current Code buffer. Pass the matching compiled inventory for connection edits. Apply the returned `text` as one undo step; leave the buffer untouched on failure. Keep source rewriting, validation, quoting and line endings in the shared helpers.

- Omit both targets for a requirement. For a node, pass its dotted ID as `node`. Set `service` before a dependent field. On a braceless node the helper can append a separate declaration, leaving the original label intact.
- For an existing connection, use `connectionPairs` from `src/core/traceability.mjs` to find the selected edge's position in its matched pair. Pass `edge: {src, dst, index}`. Count from 0 in compiled order, reversing `<-` and keeping `--` and `<->` in written order. Use the same selection for `value: null` to remove only that field on that connection.
- If the selection is stale, ambiguous, part of a chain or cannot be paired with a declaration, stop and let the user reselect or edit in Code. Never default to the first parallel connection.
- Share the AW-04 actions in `src/editor/intelligence.js` and `upsertRecord` in `src/core/azweave-records.mjs`. Refresh the panel from the current model after Code edits, group moves or Undo. The shared move already updates inline `on` targets.

## Files

- Compose `src/editor/studio-inspector.js`, `src/editor/studio-review.js` and `src/editor/studio.js` through a new `src/editor/workshop.js` (wired from `src/editor/app.js`), `public/index.html`, `public/style.css`.
- Reuse the existing field, record and summary helpers. Share controls and actions with `src/editor/intelligence.js` where needed.
- `scripts/browser-drag.mjs` (browser scenario: open the Orders API example, enter Workshop, change RPO, track a question, export the summary).
- `README.md` (Workshop section), `docs/WORKSHOP.md`.

## Acceptance

1. In Services, select the second of two parallel connections, set `connectivity: private`, then remove it. The first connection and any reverse connection stay unchanged. An ambiguous selection leaves Code untouched.
2. Assign a service to a braceless node. Its label survives, the model shows the new service and Undo restores the original source.
3. Browser: Workshop → Outcome → set RPO to `5m`. Code shows `recovery-point: "5m"`, and one Undo restores `15m`.
4. Browser: in the Questions step, Track a finding. The card moves to "Tracked" and the Questions badge increments.
5. For the public Orders fixture the exported Markdown matches `designSummary()` for the same buffer. Exclude private comments, paths and presenter notes from the shared screen and workshop export. Preview the exact outgoing text before copying.
6. D2 and v0.1 remain unchanged when workshop mode is unavailable.
7. Use the keyboard to complete the flow. Reopen after an edit in Code and verify the updated value. A concurrent save stops edits without displaying paths or losing the buffer.

## Out of scope

Multi-user sessions. Recording audio or transcripts. Timers.
