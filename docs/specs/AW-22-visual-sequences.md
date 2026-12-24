# AW-22 Visual sequence diagrams

**A and B implemented locally** · **Wave** 2A · **Priority** P1 · **Size** M per milestone · **Dependency** B follows A

## Why

An architect should be able to sketch a login during a workshop and correct who sends a message without opening Code or connecting MCP. The [login example](../../examples/User%20login.mmd) also illustrates why order alone is insufficient. Flattening its branches makes a successful login appear to end in access denied.

A D2 flowchart uses ordinary nodes, decision diamonds and labelled edges to show possible paths. A D2 sequence uses participant order and message order to show interactions over time. Keep the existing graph editor for flowcharts. Activate sequence controls only for supported sequence documents.

## Scope

### A — Ordered exchanges

- Home → New diagram → Sequence offers Blank and User login (successful path only). Prompt for the first participant on an empty canvas. Cancel creates no file. Save as `.azweave` by default, or `.d2` by choice under [AW-38](AW-38-native-diagrams.md). Open supported sequences from Code, conversion or MCP in the same editor.
- In Design, add, rename and drag participant headers to reorder lifelines. Provide Move left/right. Preserve IDs on rename and distinguish duplicate names in selectors. Before removal list affected messages and default to Cancel. Require explicit confirmation to remove them together.
- Drag between lifelines at a highlighted insertion gap or use Add message. Choose sender, receiver, label, position and solid request or dashed reply. Support self-calls. Style and direction are independent.
- Select any message to edit its fields, reverse, duplicate immediately below, delete or move in time. Vertical moves change chronology only. Horizontal participant moves preserve endpoints and chronology.
- Provide keyboard alternatives for every drag, visible focus, announced selection and position, Escape to cancel and focus restoration after rendering. Keep the selected item visible at any zoom.

### B — Alternate outcomes

- Wrap a contiguous range in a named alternative. Add, rename, reorder and remove guarded branches. Move messages between branches explicitly. Reject accidental boundary crossings, overlapping ranges and empty branches on apply. Confirm destructive changes with affected counts.
- Use labelled D2 sequence groups with a documented reversible convention validated against the bundled renderer. Display each guard beside its messages. Keep unrelated groups distinct. Add a full login starter.
- Preserve single-level Mermaid alt/else in editor and MCP conversion. Report unsupported constructs before saving a copy and warn before lossy export. Keep originals read-only. Offer reimport or manual grouping for flattened files. Never infer missing guards.

## Design

The open source file remains authoritative. Derive ordered participants, message occurrences, group membership and source spans per revision. Identify repeated messages by occurrence, never just endpoints or label. Derive order from source independent of SVG coordinates.

Patch only affected source spans, escaping user text and preserving unrelated comments, references and styles. Compile locally and compare the reparsed model to the intended edit before committing. One gesture creates one undo entry. Discard stale renders. Code and Design share a draft and history. Rebuild after valid Code edits.

On invalid or unsupported input retain the draft, identify the limitation and offer Go to Code. Disable unsafe visual writes. Keep the last valid preview clearly marked. Opening, switching modes and cancelling leave source unchanged. On revision conflict retain the draft and offer Reload or Save a copy without overwriting external changes.

## Files

- Add shared parsing and patch logic under src/core/ and integrate the editor's New diagram, Design, Code and history controls in source modules.
- Reuse src/core/interchange.mjs for conversion and src/server/store.mjs for revisioned saves. Add synthetic fixtures and node:test and browser coverage under test/.
- Update README.md, docs/D2.md, docs/AGENT_GUIDE.md and CHANGELOG.md at delivery. Follow the [shared rules](README.md#rules-for-every-spec).

## Verification and supported files

The [browser walkthrough](../../scripts/browser-sequence.mjs) covers keyboard authoring, participant drag, repeated occurrences, self-calls, guarded messages, export, revision conflicts and undo. The [sequence tests](../../test/sequence.test.mjs) exercise single-level Mermaid import and export, source preservation and unsupported structures.

Use a root D2 sequence with simple participant IDs and one declaration or message per line. A guarded path is an edge group named `az_alt_<family>_<branch>`, with a quoted label containing the alternative name, ` · ` and the guard. Adjacent groups with the same family represent one alternative. Their order in the file is authoritative. Nested alternatives, general D2 groups, multiline syntax and custom message styles remain editable through Code. Converting unsupported Mermaid control blocks preserves ordered messages with an explicit flattening warning. Mermaid export keeps supported guards and omits the alternative title.

## Acceptance

Automate these cases with an isolated AZWEAVE_DIR before closing each milestone.

| ID | Action | Expected result |
| --- | --- | --- |
| A1 | With MCP disconnected, create User, App and Server from Blank. Add Sign in, Verify credentials, Session created and Show dashboard. Save and reopen. | Four messages in order, last two dashed and returning to App then User. No Code step. SVG and PNG preserve order. |
| A2 | Duplicate Verify credentials, edit only the second occurrence, add a self-call and move Server left. | Only the selected occurrence changes. Self-call and endpoints survive reload. |
| A3 | Cancel removal of App, then confirm, undo and redo. | Cancel is byte-identical. Confirm removes exactly its dependent messages. One undo restores original source. Redo reapplies removal. |
| A4 | Use quotes, colons, braces and Unicode in labels. Edit in Code and return to Design. | Literal text renders, no extra statements appear and unrelated comments survive. |
| A5 | Test unsupported nested groups, invalid Code and a competing external save independently. | No destructive rewrite. Conflict leaves both versions recoverable. |
| A6 | Repeat A1 using keyboard only. Open a diamond decision flowchart and a v0.1 .azweave fixture. | Focus stays visible. Existing graph controls and source bytes are unchanged. |
| B1 | Import the login fixture and reopen saved D2. | Two common messages precede two paths. Valid credentials contains Session created and Show dashboard. Invalid credentials contains Access denied and Try again. Mermaid stays unchanged. |
| B2 | Build B1 visually, reorder branches and undo. Compare with MCP conversion. | Guards travel with messages. Undo restores the ordered model produced by both conversion paths. |
| B3 | Open a flattened copy and try an unsupported nested import. | No invented guards. Loss is disclosed before conversion and cancelling creates no file. |

Run npm run build, npm test and npm run test:browser for each implementation milestone.

## Out of scope

Free-positioned lifelines, nested fragments, loops, parallel execution, activation bars, new MCP tools, .azweave language changes and a dedicated flowchart palette.
