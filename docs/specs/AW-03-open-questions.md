# AW-03 Open questions

**Priority** P0 · **Size** M · **Depends on** AW-01 (shares the parsing approach with AW-02)

## Why

Review asks good questions but forgets them every time it runs. SEs need a list of what's still undecided that persists between workshops and drives the next meeting.

## Scope

- Add a top-level `questions: { ... }` map, active only in v0.2 files.
- Compile it into `model.questions` and remove it from the compiled D2.
- Show an open-question count and list in the editor.

## Design

### Source

```d2
# azweave: 0.2
questions: {
  sql-network: "Will the API reach SQL over a private endpoint?" {
    status: open
    on: "api -> db"
    owner: "Customer network team"
    rule: private-dns
  }
  rpo-test: "When was restore last tested against 15m?" {
    status: answered
    on: db
    answer: "Never. Test is scheduled for January."
    decision: sql-auth
  }
}
```

| Field | Rule |
| --- | --- |
| label | The question text. Required. |
| `status` | `open`, `answered` or `dropped`. Defaults to `open` when omitted. |
| `on` | Same syntax and normalization as AW-02. |
| `owner` | Text. Who must answer. |
| `due` | `YYYY-MM-DD`. |
| `answer` | Text. Block strings allowed. Allowed only when `status: answered` (warn otherwise). |
| `rule` | A guidance ID. Same validation as AW-02. |
| `decision` | The ID of a decision in the same file that resolved this question. |

### Compiler

Reuse the AW-02 code path for parsing, normalization of `on`, warnings and the source spans in `declarations.targets`. The model gets `model.questions=[{id,text,status,on,owner,due,answer,rule,decision,line}]`. The shared [AW-17 rewrite](AW-17-targeted-edits.md) remaps these inline targets during `rename_node` and editor group moves.

Additional warnings: `answer-without-status` (an answer while the status is still `open`), `unknown-decision`.

### Inspect

Emit `missing_question_target`, mirroring AW-02.

### Editor

- **Intelligence → Questions**: a new view listing open questions first, then answered, then dropped. Each item shows its target, owner and due date. An overdue question gets a subtle marker, computed from the browser's local date and never stored.
- The Intelligence button in the sidebar shows a badge with the number of open questions when it's greater than 0.

## Files

- `src/core/azweave.mjs` (shared helper with AW-02), `src/core/inspect.mjs`, `src/editor/intelligence.js`, `public/index.html` (view tab and badge), `public/style.css`.
- Tests: `test/azweave.test.mjs`, `test/semantic-editor.test.mjs`, `test/mcp.test.mjs`.
- Docs: `docs/AZWEAVE.md`, `docs/AGENT_GUIDE.md`.

## Acceptance

1. The source above compiles with no warnings into two `model.questions` entries. The first has `status:'open'` and the second `status:'answered'`.
2. Omitting `status` gives `status:'open'`.
3. `answer` while `status: open` gives `answer-without-status`.
4. `decision: nope` gives `unknown-decision` when no such decision exists. It's valid when AW-02's `decisions` has a matching ID.
5. In v0.1, `questions` remains an ordinary D2 key.
6. The Questions view lists open items first. The badge shows `1` for the example.
7. Both `decisions` and `questions` in the same file share line-preserving removal. Compiled D2 line numbers match the source for later shapes.
8. Moving `db` into `cloud` changes `on: "api -> db"` to `on: "api -> cloud.db"`. Renaming `cloud` also updates descendant targets. Question IDs, text, answers, comments and `decision` links stay unchanged. Undoing the editor move restores the original source.

## Out of scope

Generating questions from Review (AW-04). Reminders or notifications.
