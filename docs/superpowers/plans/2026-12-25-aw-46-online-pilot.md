# AW-46 Online Pilot Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Open the complete Studio editor at `https://azweave.com` with no login, server or connector, saving drafts in the browser.

**Architecture:** Studio already sends every request through one `api(action, data)` function. The web build swaps that function's transport from `fetch('/api/…')` to a browser host. The host runs the existing `src/core` engine in a Web Worker and keeps diagrams in IndexedDB. Azure Static Web Apps serves static files only.

**Tech Stack:** Existing esbuild build, `@d2lang/d2` browser build, IndexedDB, Web Workers, `node --test`, Playwright with installed Edge/Chrome, Azure Static Web Apps. No new runtime dependency.

**Spec:** [AW-46 Hosted Studio](../../specs/AW-46-hosted-studio.md), phases 1 to 3. Folders, live MCP, offline use and release checks (phases 4 to 8) each get their own plan after the pilot.

## Global Constraints

- "Editing, rendering, saving and exporting send no diagram content, filenames or notes to Azure."
- "Compare the revision inside an IndexedDB transaction and report a save only after it succeeds."
- "Serve scripts, fonts and icons from the app's own origin under a strict Content Security Policy."
- "The web build must exclude the generated plugin, private libraries, exports, caches, secrets and local paths."
- "The local edition still passes its existing build, unit, browser and parity checks."
- Never upload a diagram to make a check pass. Test with synthetic files and an isolated `AZWEAVE_DIR`.
- Static Web Apps Free limits: 250 MB per environment, 15,000 files, `staticwebapp.config.json` at most 20 KB.
- Creating Azure resources, deploying and changing DNS each need the owner's explicit yes at that step.

## Phase 1 evidence so far

A throwaway trial on 2026-12-25 bundled the unmodified `src/core` engine for browsers (10.1 MB, 5.5 MB compressed).

| Check | Result |
| --- | --- |
| 22 diagrams, Edge 159 against Node: shapes, edges, model, warnings, SVG and review findings | All identical |
| ELK, Dagre and TALA | All work, at speeds close to Node |
| 150-shape diagram, ELK | About 0.3 s |
| Rename, thumbnail, summary, inspect, Mermaid import and export, both comparisons | Work in Edge and Chrome 159 |
| Requests other than the page and engine | None recorded |
| CSP `script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:` | Works in Edge. The local server's current CSP blocks the D2 worker |

Not yet tested: label edits, TALA cancellation, Firefox, Safari, HTTPS hosting, connector pairing on a managed device. Pairing does not affect the pilot and moves to the phase 5 plan.

## Decisions to confirm

1. **One address from the first day.** Browser drafts belong to one exact address. Drafts made at the temporary `azurestaticapps.net` address, or at `www.azweave.com`, would not appear at `azweave.com`. Use `https://azweave.com` as the only address for real work and redirect `www` to it.
2. **Icons.** Microsoft allows its icons in diagrams, training materials and documentation. The terms do not clearly cover a public app serving the full catalog. The owner decides before Task 7 whether to rely on that reading, ask Microsoft, or launch with the icon catalog removed.

## File Structure

| File | Responsibility |
| --- | --- |
| `src/core/library-rules.mjs` (new) | Name, size and format rules shared by the disk and browser stores |
| `src/core/documentation.mjs`, `documentation-validation.mjs`, `documentation-moves.mjs`, `visual-schema.mjs` (moved from `src/server/`) | Rules that need no Node |
| `src/browser/store.mjs` (new) | IndexedDB library with the same actions and errors as `src/server/store.mjs` |
| `src/browser/actions.mjs` (new) | Maps an action name to the store or the engine |
| `src/browser/engine-worker.mjs`, `src/browser/preview.mjs` (new) | Runs actions off the main thread. TALA timeout and cancellation |
| `src/editor/transport.js` (new) | Local transport, today's `fetch` code |
| `src/browser/transport.js` (new) | Hosted transport, same exports |
| `scripts/build-web.mjs`, `web/staticwebapp.config.json` (new) | Builds `dist-web/` |
| `scripts/browser-hosted.mjs` (new) | Browser tests against `dist-web/` served statically |

## Review Focus

1. **Storage is full or blocked** (private window, quota): Studio says the change is not saved and keeps the text on screen. Task 3.
2. **Same diagram open in two tabs:** the second save gets the existing conflict dialog, never a silent overwrite. Task 3.
3. **Tab closed or reloaded just after an edit:** every edit reported as saved is there on reopening. Task 5.
4. **A new version is deployed while a tab is open:** the open tab keeps working and drafts survive the reload. Task 6.
5. **Slow TALA layout while the user keeps typing:** the newest text wins and the editor stays responsive. Task 4.

---

### Task 1: Browser-safe engine

**Files:** Modify `src/core/layout-check.mjs:9`. Create `test/browser-safe.test.mjs`.

**Interfaces:** Produces a guarantee that engine modules bundle for browsers without Node APIs.

- [ ] **Step 1: Write the failing test.** `engine modules use no Node APIs`: bundle an entry exporting the modules used by `server.mjs` actions from `src/core` and `src/intelligence` with esbuild `platform:'browser'`, `write:false`, `metafile:true`. Assert zero errors, and that no input under `src/` or `knowledge/` matches `/\bBuffer\.|\bprocess\.|from ['"]node:/`.
- [ ] **Step 2:** Run `node --test test/browser-safe.test.mjs`. Expected: FAIL naming `layout-check.mjs`.
- [ ] **Step 3:** Replace `Buffer.from(…).toString('base64')` with UTF-8 bytes from `TextEncoder` passed to `btoa`. Add an assertion that a non-ASCII ID (`"Zürich 東京"`) encodes to the same string as before.
- [ ] **Step 4:** Run the new test and `node --test test/layout-check.test.mjs`. Expected: PASS.
- [ ] **Step 5:** Commit `Make the engine browser-safe`.

### Task 2: Share the library rules

**Files:** Create `src/core/library-rules.mjs`. Move the four `src/server/` files listed above to `src/core/`. Modify `src/server/store.mjs`, `src/server/workshop-copy.mjs`, `server.mjs`, `mcp.mjs` and test imports.

**Interfaces:**
- Produces `fail(message, status = 400)`, `checkName(name)`, `checkText(text)` (8,000,000 characters), `documentationLimit` (2 MiB), `encodeDocumentation(items) -> string`, `remapDocumentation(items, moves) -> items | undefined`.
- Produces `createDocumentation({api}) -> documentation(request)`, `createVerifyMoves({api}) -> verifyMoves(request)` and `createWorkshopCopy({api}) -> workshopCopy(request)`. Each awaits `api`, so a synchronous or asynchronous store works.

- [ ] **Step 1: Write failing tests** in `test/library-rules.test.mjs`: `checkName` rejects `''`, `' a.d2'`, `'con.d2'`, `'a/b.d2'` and `'a.txt'` with today's messages, and accepts `Orders.azweave`. `remapDocumentation` returns `undefined` when no target moves.
- [ ] **Step 2:** Run it. Expected: FAIL, module not found.
- [ ] **Step 3:** Extract the rules without changing any message or status. Disk-only checks (links, locks, `lstat`) stay in `store.mjs`.
- [ ] **Step 4:** Run `npm run build` and `npm test`. Expected: the same pass count as before this task, plus the new tests.
- [ ] **Step 5:** Commit `Share library rules between hosts`.

### Task 3: Browser library

**Files:** Create `src/browser/store.mjs`, `test/browser-store.html-cases.mjs` and `scripts/browser-hosted.mjs`.

**Interfaces:**
- Consumes Task 2's rules and `sha256` from `src/core/digest.mjs`.
- Produces `openStore({name = 'azweave'}) -> Promise<{api(action, data)}>` for `list`, `legacy` (always `[]`), `read`, `create`, `save`, `rename`, `delete`, `readDocumentation` and `saveDocumentation`, with the result shapes of the disk store.
- One object store, `diagrams`, keyed by lowercase name: `{name, text, documentation, updated}`. The diagram and its notes share a record, so they change together.

- [ ] **Step 1: Write failing cases**, run in a real browser page by `scripts/browser-hosted.mjs`:
  - `create` then `read` returns the same text, and `revision === sha256(text)`, equal to the disk store's revision for the same text.
  - `create` with an existing name in different case rejects with `Name already in use.`
  - `save` with a stale revision rejects with status 409 and leaves the stored text unchanged.
  - Two store connections saving from the same revision at once: exactly one succeeds.
  - `save` with `nodeMoves` updates the text and the documentation targets together. A failure changes neither.
  - A transaction aborted with `QuotaExceededError` rejects with `Browser storage is full. This change is not saved. Download the diagram to keep it.`
  - A blocked database rejects with `This browser is blocking storage. Changes will not be saved.`
- [ ] **Step 2:** Run `node scripts/browser-hosted.mjs`. Expected: FAIL, module not found.
- [ ] **Step 3:** Implement. Compute hashes synchronously inside one `readwrite` transaction and resolve only on `transaction.oncomplete`.
- [ ] **Step 4:** Run again. Expected: PASS in Edge and Chrome.
- [ ] **Step 5:** Commit `Add the browser library`.

### Task 4: Browser actions and worker

**Files:** Create `src/browser/actions.mjs`, `src/browser/engine-worker.mjs` and `src/browser/preview.mjs`. Test in `scripts/browser-hosted.mjs`.

**Interfaces:**
- Consumes `openStore` and Task 2's factories.
- Produces `run(action, data) -> Promise<result>`, covering every action in `server.mjs` except `folder`, `setup`, `installAssistant` and `testAssistant`, which reject with `Available in the local edition.`
- Worker messages: `{id, action, data}` in, `{id, result}` or `{id, error: {message, status}}` out.

- [ ] **Step 1: Write failing cases:**
  - `every server action is handled`: read the action names from `server.mjs` and assert that each one is handled or on the local-only list.
  - `parity`: for each file in `examples/` and each layout engine, `d2`, `review`, `summary` and `thumbnail` results equal the local server's results for the same request. Include one label edit, one rename and one group move.
  - `newest request wins`: start a slow TALA preview, send a second with new text, and assert that the second resolves with its own text and the first never replaces it.
  - `slow TALA falls back`: with a 1 ms timeout the result has `pending: true` and the existing ELK message.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement. Keep the behaviour of `src/server/preview.mjs`: 2.5 s direct answer, 180 s budget, one TALA job at a time in its own worker, stopped with `terminate()`. Keep recent layouts in memory only.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit `Run Studio actions in the browser`.

### Task 5: Hosted Studio

**Files:** Create `src/editor/transport.js`, `src/browser/transport.js`, `scripts/build-web.mjs` and `web/staticwebapp.config.json`. Modify `src/editor/app.js:56-69`, `src/editor/panels.js`, `src/editor/studio.js:471-472`, `package.json` and `.gitignore`.

**Interfaces:**
- Both transports export `hosted: boolean` and `request(action, data) -> Promise<{result, version}>`, rejecting with an `Error` that has `status`.
- Produces `npm run build:web`, writing `dist-web/`, and `npm run test:hosted`.

- [ ] **Step 1: Write failing tests.**
  - `test/build-web.test.mjs`: `dist-web/` contains only allow-listed files; no file contains the repository path, the home folder, `Diagrams/` or `sourceMappingURL`; every file is under 25 MB; the total is under 250 MB.
  - Browser walkthrough: first visit opens the synthetic `Orders platform.azweave`. Edit a label, move a shape, add a connection, wait for the saved status, reload, and find all three. Create a `.d2` diagram, rename it, import Mermaid, export SVG, PNG and source.
  - `private text stays local`: put a unique marker in a diagram name, a label and a note. Record every request during the walkthrough. Assert that all are `GET`s for `dist-web/` files and none contains the marker.
  - `Connect assistant` and `Open local folder` are absent when `hosted` is true and present in the local edition.
- [ ] **Step 2:** Run both. Expected: FAIL.
- [ ] **Step 3:** Implement. `build-web.mjs` aliases `src/editor/transport.js` to `src/browser/transport.js`. The saved status reads `Saved in this browser`. Request `navigator.storage.persist()` after the first successful edit. Show once, with a link to delete drafts: `Your diagrams stay in this browser. Anyone using this browser profile can open them, and clearing site data removes them. Download a copy to keep one.`
- [ ] **Step 4:** Set response headers in `web/staticwebapp.config.json`, and have the test server read them from that file:

```text
Content-Security-Policy: default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; connect-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data: blob:; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'none'
X-Content-Type-Options: nosniff
Referrer-Policy: no-referrer
```

- [ ] **Step 5:** Run `npm run test:hosted`, `npm test`, `npm run test:browser` and `npm run test:parity`. Expected: all PASS.
- [ ] **Step 6:** Commit `Build hosted Studio`.

### Task 6: Updates and phase 1 record

**Files:** Modify `scripts/build-web.mjs`, `scripts/browser-hosted.mjs`, `docs/specs/AW-46-hosted-studio.md`, `docs/HOW_IT_WORKS.md` and `CHANGELOG.md`.

- [ ] **Step 1: Write failing cases.** `update keeps drafts`: build versions A and B, edit in A, switch the server to B while the tab is open, keep editing, reload, and find every edit. Switch back to A and find them again. `unsafe input`: import a diagram with a `javascript:` link, a `<script>` label and a remote image. No script runs and no outside request is made.
- [ ] **Step 2:** Implement. Name scripts by content hash, serve them as immutable and `index.html` as `no-cache`. Load the worker script at startup so an open tab never needs a replaced file.
- [ ] **Step 3:** Record first paint, time to edit, memory and compressed transfer size for a cold visit. Test the walkthrough in Firefox. Record Safari as untested unless a Mac is available.
- [ ] **Step 4:** Add the evidence and the go or no-go result to the spec. State the platform exceptions: no assistant connection or local folder in the pilot.
- [ ] **Step 5:** Commit `Record browser feasibility and safe updates`.

### Task 7: Pilot on azweave.com

**Files:** Create `docs/HOSTING.md` with the deploy, rollback and domain steps. No secrets in the repository.

Every step marked **owner** needs an explicit yes before it runs.

- [ ] **Step 1 (owner):** Record the icon decision. Confirm the Azure subscription and region, and who provides DNS for `azweave.com`.
- [ ] **Step 2 (owner):** Create one resource group and one Static Web App on the Free plan.
- [ ] **Step 3 (owner):** Deploy `dist-web/` with the `swa` CLI. The deployment token is supplied at run time and never written to a file.
- [ ] **Step 4:** Run `npm run test:hosted -- --url <temporary address>`. Expected: PASS, including the private text check.
- [ ] **Step 5 (owner):** Add the ownership `TXT` record, then an `ALIAS`/`ANAME` or flattened `CNAME` for `azweave.com`. If the DNS provider supports none of these, use Azure DNS (small extra charge) rather than an `A` record. Redirect `www.azweave.com`. Existing mail records stay unchanged.
- [ ] **Step 6:** Run the hosted test against `https://azweave.com`. Deploy the previous build, confirm drafts survive, then deploy the current build again.
- [ ] **Step 7 (owner):** Invite the first pilot users. Record bandwidth after two weeks.
