# AW-10 Workshop mode

**Priority** P2 · **Size** L · **Depends on** AW-04, AW-05

Split into two PRs: **10a** steps 1–2, **10b** steps 3–4.

## Why

An SE screen-sharing with a customer needs a guided flow, not a code editor. Workshop mode is the shape of the product demo: requirements, services, questions answered live, and a summary at the end.

## Scope

A full-screen guided panel for `.azweave` files with four steps. Every step edits the source through shared modules. The Code view stays the source of truth.

## Design

Entry: a **Workshop** button in the Preview toolbar, enabled only for `.azweave` files. Esc or **Exit** returns to the editor. The layout is the diagram on the left (read-only Preview, with highlighting) and the step panel on the right.

| Step | Panel | Writes |
| --- | --- | --- |
| 1. Outcome | An outcome text area (stored as leading `#` comment lines after the header) and fields for each requirement key, with hints from the AZWEAVE.md meanings | `requirements` map, using a new `upsertRequirement()` in `azweave-records.mjs` |
| 2. Services | The existing icon palette and Services search. Selecting a node shows service, identity, region, SKU and redundancy fields. Selecting an edge shows authentication, protocol and connectivity | Field upserts within the node or edge map (new `setField(text,{id|edge},key,value)` in `azweave-records.mjs`) |
| 3. Questions | Untracked Review findings and open questions as cards. Card actions are Answer, Decide, Track and Skip, using AW-04. The card's target is highlighted in the diagram | `questions`, `decisions` |
| 4. Summary | A rendered AW-05 Markdown preview with **Export .md** and **Copy** | Nothing |

Rules:

- Presentation-safe: no file paths, internal warnings or presenter notes in the panel. Show compiler warnings only as a small "n source warnings" link that exits to Code.
- All edits go through the same undo stack as Code. Saving follows the normal save button. Show an unsaved marker in the workshop header.
- Keyboard: Ctrl+Enter submits the current card. Alt+←/→ moves between steps.
- Field controls must round-trip. Editing a value in the panel, then in Code, then reopening the panel shows the Code value.

### `setField` contract

`setField(text,{node:'api'}|{edge:{src,dst}},key,value|null)`

- `null` removes the field.
- If the target map doesn't exist (for example `api: "Orders API"` without braces), convert it to `api: "Orders API" {key: value}`.
- If the edge doesn't exist, throw. Workshop mode doesn't create edges.
- When there are several matching edge statements, edit the first explicit `src -> dst` statement and warn.

## Files

- New `src/editor/workshop.js` (wired from `src/editor/app.js`), `public/index.html`, `public/style.css`.
- `src/core/azweave-records.mjs` (`upsertRequirement`, `setField`) and its tests.
- `scripts/browser-drag.mjs` (browser scenario: open the Orders API example, enter Workshop, change RPO, track a question, export the summary).
- `README.md` (Workshop section), `docs/WORKSHOP.md`.

## Acceptance

1. `setField` adds `connectivity: private` to `api -> db` and leaves the other lines unchanged. `null` removes it.
2. `setField` on a braceless node converts it correctly, and the result compiles.
3. Browser: Workshop → Outcome → set RPO to `5m`. Code shows `recovery-point: "5m"`, and one Undo restores `15m`.
4. Browser: in the Questions step, Track a finding. The card moves to "Tracked" and the Questions badge increments.
5. The Summary step's Markdown equals `designSummary()` for the same buffer.
6. The Workshop button is disabled for `.d2` files.

## Out of scope

Multi-user sessions. Recording audio or transcripts. Timers.
