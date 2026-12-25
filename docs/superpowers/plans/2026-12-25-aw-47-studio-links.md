# Standalone MCP server with Studio links Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One command installs the AzWeave MCP server, and its `open_in_studio` tool opens a design at azweave.com.

**Architecture:** One module in `src/core` encodes and decodes links for both sides. The MCP server opens them through a temporary redirect page. Hosted Studio reads them behind a confirmation. A build script assembles the package from the existing source.

**Tech Stack:** Node.js 22.12+, MCP SDK, CompressionStream, IndexedDB, Playwright, npm pack.

**Spec:** [AW-47](../../specs/AW-47-studio-links.md)

## Global Constraints

- Link: `https://azweave.com/#open=1.<base64url(raw deflate(JSON {name,text}))>`, at most 1,000,000 characters.
- Source limit while decompressing: 8,000,000 characters, as in `library-rules.mjs`.
- Diagrams default to `Documents/AzWeave`. `AZWEAVE_DIR` overrides it. `--read-only` removes editing tools.
- No Microsoft artwork, private library, export, secret or local path in the package.
- Tests never open the user's browser or contact azweave.com. Do not publish or deploy.

## Review Focus

- The same design opened twice: a numbered copy, never an overwrite (Task 3).
- Accents, emoji and Windows line endings in a name or source: identical after opening (Task 1).
- No browser available, such as SSH: a clear error that offers the link (Task 2).
- First start without a network: the server still starts and drafts (Task 4).
- A link opened while another diagram has unsaved edits: those edits are saved first (Task 3).

---

### Task 1: Link format

**Files:** Create `src/core/studio-link.mjs`, `test/studio-link.test.mjs`

**Interfaces:** Produces `encodeLink({name,text},base='https://azweave.com/'): Promise<string>`, `decodeLink(hash): Promise<{name,text}|null>` (null when the hash is not a link), `freeName(name,names): string`, `linkLimit`.

- [ ] Write failing tests: round trip for both formats with `Pédido 🚚.azweave` and CRLF; `freeName('Orders.d2',['orders.d2','Orders 2.d2'])==='Orders 3.d2'`; refusals for version 2, truncated data, a path in the name, `.mmd`, 9,000,000 repeated characters, and links over the limit; `decodeLink('#other')===null`.
- [ ] Run `node --test test/studio-link.test.mjs`. Expect failure: module not found.
- [ ] Implement with `CompressionStream('deflate-raw')`, counting bytes while reading. Reuse `checkName` and `checkText`.
- [ ] Run again. Expect pass. Commit.

### Task 2: `open_in_studio`

**Files:** Create `src/server/open-link.mjs`, `test/open-link.test.mjs`. Modify `mcp.mjs`, `scripts/parity/tools.json`.

**Interfaces:** Consumes `encodeLink`. Produces `openLink(url): Promise<void>`. Tool input `{name}` or `{text,format,title}` plus `includeLink?: boolean`; output `{name,opened,characters,notice,link?}`. `AZWEAVE_STUDIO_URL` and `AZWEAVE_OPENER` replace the site and the opening program.

- [ ] Write failing tests with a stub opener that copies the page it receives: the page redirects to a link that decodes to the saved source; read-only sessions list the tool; inline source works; an invalid design is refused; a missing opener returns an error naming `includeLink`; `includeLink` alone never opens a browser.
- [ ] Run. Expect failure: tool not found.
- [ ] Implement. The page lives in a private temporary folder, is deleted after 60 seconds, and older leftovers are swept on the next call.
- [ ] Run. Expect pass. Commit.

### Task 3: Hosted Studio opens links

**Files:** Create `src/browser/links.js`, `scripts/hosted/links.mjs`. Modify `src/browser/transport.js`, `src/editor/transport.js`, `src/editor/app.js`, `public/style.css`, `scripts/browser-hosted.mjs`.

**Interfaces:** Consumes `decodeLink`, `freeName`. Both transports export `incoming` (null in the local edition) with `start({api,open}): Promise<void>`.

- [ ] Write the failing browser group `links`: Add saves identical source, shape IDs and edge IDs in both formats; Cancel saves nothing; the address bar and Back hold no design; the same link twice gives `Orders 2`; damaged and script-bearing links save nothing and run nothing; marker text appears in no request; an open tab with an unsaved edit keeps it.
- [ ] Run `node scripts/browser-hosted.mjs links`. Expect failure.
- [ ] Implement. Clear the hash with `history.replaceState` before anything else. Copy: heading `Add to this browser?`, buttons **Add** and **Cancel**.
- [ ] Run. Expect pass in Edge, Chrome and Firefox. Commit.

### Task 4: Package

**Files:** Create `scripts/mcp-package/start.mjs`, `scripts/mcp-package/README.md`, `scripts/build-mcp.mjs`, `test/build-mcp.test.mjs`. Modify `scripts/icons.mjs`, `scripts/import-azure.mjs`, `scripts/import-microsoft.mjs`, `package.json`, `.gitignore`.

**Interfaces:** Produces `buildMcp(out): Promise<string>` returning the `.tgz` path, and `npm run build:mcp`.

- [ ] Write failing tests on the packed file: contents by allowlist; no catalog artwork, checkout path or `Diagrams`; installed outside the repository it starts, lists every tool, saves in the default folder and links; with downloads blocked it still starts and drafts; `--read-only` hides writes.
- [ ] Run. Expect failure.
- [ ] Implement. Ship empty catalogs, prepare icons in a child process with nothing on stdout, and wait at most 15 seconds. Replace the catalogs atomically.
- [ ] Run. Expect pass. Commit.

### Task 5: Docs and full verification

**Files:** Modify `README.md`, `docs/MCP.md`, `docs/AGENT_GUIDE.md`, `docs/STUDIO_UI.md`, `docs/ROADMAP.md`, `docs/specs/README.md`, `docs/specs/AW-46-hosted-studio.md`, `docs/specs/AW-47-studio-links.md`, `CHANGELOG.md`. Create `docs/RELEASING_MCP.md`.

- [ ] Document install, privacy, limits and the release steps. Mark the package as unpublished until a release exists.
- [ ] Run `npm run build`, `npm test`, `npm run test:browser`, `npm run test:parity`, `npm run build:web` and `npm run test:hosted`. Expect all to pass.
- [ ] Review the whole branch, fix findings and commit.
