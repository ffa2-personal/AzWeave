# AW-04 Review → question → decision loop

**Priority** P0 · **Size** M · **Depends on** AW-02, AW-03 · **Status** Done on `feature/aw-04-review-loop`

## Why

Today, Review findings disappear when the panel closes. This spec lets the SE (in the editor) or an AI assistant (through MCP) turn a finding into a tracked question, answer it, and promote the answer to a decision, with every step stored in the source.

## Scope

- A shared, source-preserving editing module for `decisions` and `questions` entries.
- Editor actions on Review findings and on Questions items.
- MCP write tools `record_question` and `record_decision` (not registered in read-only sessions).
- Review hides findings that already have a matching question or decision.

## Design

### Shared edit module: `src/core/azweave-records.mjs`

```js
upsertRecord(text,{kind:'question'|'decision',id,label,fields}) // returns new text
removeRecord(text,{kind,id})                                   // returns new text
nextRecordId(text,kind,base)                                   // unique kebab-case id
```

- Locate the top-level `questions` or `decisions` map using the parser in `azweave.mjs`. Export the parser as `parseAzWeave` for internal use, or add a small `locateRecords()` helper. If the map is missing, append it after `requirements` if present, otherwise after the header and leading comments.
- If the file has no `# azweave: 0.2` header, upgrade it: replace a `0.1` header, or insert one at the top. This is the only automatic edit outside the map. Report it in the return value as `{text,upgraded:true}`.
- Update an existing record in place. Change only the lines for fields that changed. Keep comments, field order and indentation.
- Quote labels and values with `JSON.stringify` when they contain anything other than `[\w.-]`.
- Before returning, check that `compileAzWeave(newText)` produces no new syntax errors. Throw if it does.

### Linking findings to records

A Review finding `f` has `f.id` (the rule ID) and `f.ids` (node IDs; two IDs for a path rule). A finding is **tracked** when some question or decision has `rule===f.id`, and its `on` matches `f.ids` (a node, or an edge with `src=ids[0]` and `dst=ids[1]`) or the record has no `on`.

`review()` in `src/intelligence/intelligence.mjs` marks findings `tracked:{kind,id,status}`. They stay in the result, so the editor can show them dimmed and MCP clients can filter them out.

### Editor

- On each Review finding: **Track question**. This creates a question whose label is `f.question`, with `rule:f.id`, `on` derived from `f.ids`, and `status: open`.
- On each finding: **Record decision**. This opens a small form (title, status, rationale) prefilled from the finding.
- In the Questions view: **Answer** (an inline text box that sets `answer` and `status: answered`), **Drop**, and **Promote to decision** (creates a decision, then sets the question's `decision` field to it).
- Every action edits the Code buffer through `upsertRecord`. It uses the existing undo history, and saving follows the normal flow. Nothing is saved implicitly.

### MCP (`mcp.mjs`)

```text
record_question  {name, revision, id?, text, on?, owner?, due?, rule?, status?, answer?, decision?}
record_decision  {name, revision, id?, title, status, on?, owner?, date?, rationale?, rule?, supersedes?}
```

- Both have `readOnlyHint:false`, so they aren't registered with `--read-only`. They aren't destructive. They read the file through `api('read')` and write with `write('save',...)`, so the revision check applies.
- `.azweave` only. A `.d2` file returns `Decision and question records require an .azweave file.`
- They return the `write()` result plus `{id,upgraded}`.
- `review_design` output includes `tracked` on findings. Document it in its tool description.

## Files

- New `src/core/azweave-records.mjs` and `test/azweave-records.test.mjs`.
- `src/core/azweave.mjs` (export the parser), `src/intelligence/intelligence.mjs`, `src/editor/intelligence.js`, `mcp.mjs`.
- `test/mcp.test.mjs` (tools registered only in write mode, revision conflict, `.d2` rejection), `test/intelligence.test.mjs` (`tracked` flag), browser test for Track question.
- `docs/AGENT_GUIDE.md`, `docs/MCP.md`.

## Acceptance

1. `upsertRecord` on the v0.1 Orders API example adds a `questions` map, upgrades the header to 0.2, and leaves all other lines unchanged (line-by-line comparison, excluding the header and inserted block).
2. Updating an existing question's status changes exactly one line.
3. Two `upsertRecord` calls with the same base produce IDs `x` and `x-2`.
4. Review on App Service → SQL with a question `{rule:managed-sql,on:"api -> db"}` marks the `managed-sql` finding as `tracked`.
5. `record_question` isn't listed in read-only mode. In write mode with a stale revision, it returns the revision-conflict message.
6. Browser: clicking **Track question** on a finding adds the question to Code, the Questions badge becomes `1`, and Undo removes it.
7. **Promote to decision** creates a decision and links it with `decision:` on the question.

## Out of scope

Bulk import from meeting notes (AW-09 prompt). Assigning or notifying owners.
