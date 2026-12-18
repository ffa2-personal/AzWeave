# AW-10 Workshop mode

**Priority** P2 · **Size** L · **Depends on** AW-04, AW-05, [AW-17](AW-17-targeted-edits.md)

Split into two PRs: **10a** steps 1–2, **10b** steps 3–4.

## Why

An SE screen-sharing with a customer needs a guided flow, not a code editor. Workshop mode is the shape of the product demo: requirements, services, questions answered live, and a summary at the end.

## Scope

A full-screen guided panel for `.azweave` files with four steps. Every step edits the source through shared modules. The Code view stays the source of truth.

## Design

Entry: a **Workshop** button in the Preview toolbar, enabled only for `.azweave` files. Esc or **Exit** returns to the editor. The layout is the diagram on the left (read-only Preview, with highlighting) and the step panel on the right.

| Step | Panel | Writes |
| --- | --- | --- |
| 1. Outcome | An outcome text area (stored as leading `#` comment lines after the header) and fields for each requirement key, with hints from the AZWEAVE.md meanings | Outcome comments; `setField(text, {field, value})` for `requirements` |
| 2. Services | The existing icon palette and Services search. Selecting a node shows service, identity, region, SKU and redundancy fields. Selecting an edge shows authentication, protocol and connectivity | AW-17 `setField` with the selected `node` or `edge` |
| 3. Questions | Untracked Review findings and open questions as cards. Card actions are Answer, Decide, Track and Skip, using AW-04. The card's target is highlighted in the diagram | Reuse the Review and Questions actions backed by `upsertRecord` |
| 4. Summary | A rendered AW-05 Markdown preview with **Export .md** and **Copy** using the editor's existing `summary` request | Nothing |

Rules:

- Presentation-safe: no file paths, internal warnings or presenter notes in the panel. Show compiler warnings only as a small "n source warnings" link that exits to Code.
- All edits go through the same undo stack as Code. Saving follows the normal save button. Show an unsaved marker in the workshop header.
- Keyboard: Ctrl+Enter submits the current card. Alt+←/→ moves between steps.
- Field controls must round-trip. Editing a value in the panel, then in Code, then reopening the panel shows the Code value.

### Shared edits

Use `setField(text, {node, edge, field, value}, inventory)` from `src/core/azweave-edit.mjs` on the current Code buffer. Pass the matching compiled inventory for connection edits. Apply the returned `text` as one undo step; leave the buffer untouched on failure. Keep source rewriting, validation, quoting and line endings in the shared helpers.

- Omit both targets for a requirement. For a node, pass its dotted ID as `node`. Set `service` before a dependent field. On a braceless node the helper can append a separate declaration, leaving the original label intact.
- For an existing connection, use `connectionPairs` from `src/core/traceability.mjs` to find the selected edge's position in its matched pair. Pass `edge: {src, dst, index}`. Count from 0 in compiled order, reversing `<-` and keeping `--` and `<->` in written order. Use the same selection for `value: null` to remove only that field on that connection.
- If the selection is stale, ambiguous, part of a chain or cannot be paired with a declaration, stop and let the user reselect or edit in Code. Never default to the first parallel connection.
- Share the AW-04 actions in `src/editor/intelligence.js` and `upsertRecord` in `src/core/azweave-records.mjs`. Refresh the panel from the current model after Code edits, group moves or Undo. The shared move already updates inline `on` targets.

## Files

- New `src/editor/workshop.js` (wired from `src/editor/app.js`), `public/index.html`, `public/style.css`.
- Reuse the existing field, record and summary helpers. Share controls and actions with `src/editor/intelligence.js` where needed.
- `scripts/browser-drag.mjs` (browser scenario: open the Orders API example, enter Workshop, change RPO, track a question, export the summary).
- `README.md` (Workshop section), `docs/WORKSHOP.md`.

## Acceptance

1. In Services, select the second of two parallel connections, set `connectivity: private`, then remove it. The first connection and any reverse connection stay unchanged. An ambiguous selection leaves Code untouched.
2. Assign a service to a braceless node. Its label survives, the model shows the new service and Undo restores the original source.
3. Browser: Workshop → Outcome → set RPO to `5m`. Code shows `recovery-point: "5m"`, and one Undo restores `15m`.
4. Browser: in the Questions step, Track a finding. The card moves to "Tracked" and the Questions badge increments.
5. The Summary step's Markdown equals `designSummary()` for the same buffer.
6. The Workshop button is disabled for `.d2` files.

## Out of scope

Multi-user sessions. Recording audio or transcripts. Timers.
