# AW-02 Decision records

**Priority** P0 · **Size** M · **Depends on** AW-01

## Why

A diagram shows *what*. Customers and delivery teams keep asking *why*. Recording decisions in the same source as the diagram is something neither whiteboards nor Mermaid offer, and it's the core of the pitch.

## Scope

- Add a top-level `decisions: { ... }` map, active only in v0.2 files.
- Compile it into `model.decisions`, remove it from the compiled D2, and validate its fields and targets.
- Show decisions in **Intelligence → Model**.

## Design

### Source

```d2
# azweave: 0.2
decisions: {
  sql-auth: "Use managed identity from the API to SQL" {
    status: agreed
    on: "api -> db"
    owner: "Data platform team"
    date: 2026-12-10
    rationale: "Removes stored database passwords."
    rule: managed-sql
  }
  sql-network: "Keep SQL public during the pilot" {
    status: proposed
    on: db
  }
}
```

- Each child is a decision. Its key is the stable decision ID (`[a-z0-9-]+`), and its label is the title. The title is required.
- Fields (all optional except `status`):

| Field | Rule |
| --- | --- |
| `status` | One of `proposed`, `agreed`, `rejected`, `superseded`. |
| `on` | A node ID (`api`, `cloud.api`) or one connection `"src -> dst"`, using full dotted paths. Optional. A decision with no `on` applies to the whole diagram. |
| `owner` | Text. |
| `date` | `YYYY-MM-DD`. |
| `rationale` | Text. Block strings (`|md ... |`) are allowed. Store the raw text without the fence. |
| `rule` | A guidance ID from `src/intelligence/guidance.mjs` (`checks` or `patterns`). Unknown IDs produce a warning. |
| `supersedes` | Another decision ID in the same file. |

- In v0.1 files, `decisions` stays an ordinary D2 key, which is today's behavior.

### Compiler (`src/core/azweave.mjs`)

- In `walk()`, handle top-level `decisions` the same way as `requirements`: read the children, then `replace(entry)` so that comments and line numbers survive.
- Model shape: `model.decisions=[{id,title,status,on,owner,date,rationale,rule,supersedes,line}]`. Omit absent fields. `on` is normalized to `{node:'api'}` or `{src:'api',dst:'db'}`. Endpoint paths are resolved with the existing `resolve([],...)` so case folding matches D2.
- Keep the source span of each parsed `on` with its resolved target in `declarations.targets`. [AW-17](AW-17-targeted-edits.md) uses these spans for `rename_node` and editor group moves. Inline connection targets name the pair without an `edge.index`.
- Warnings: `invalid-field` (bad status or date), `duplicate-decision` (the last one wins), `unknown-rule`, `unknown-supersedes`, `missing-title`.
- `rationale` is the only field that allows a block string. For it, `validate()` must accept `|...|`.

### Target check (`src/core/inspect.mjs`)

After D2 compiles, check each `model.decisions[].on` against the real shapes and edges. If no edge matches, emit `missing_decision_target` (an edge matches in either direction when `<->` is used). This is the only place that knows the rendered topology.

### Editor (`src/editor/intelligence.js`)

In `showModel()`, add a **Decisions** section grouped by status (agreed, proposed, rejected, superseded). Show the title, target, owner and date, with the rationale collapsed. Clicking a target selects the node or edge in Preview, using the same mechanism as Review findings.

## Files

- `src/core/azweave.mjs`, `src/core/inspect.mjs`, `src/editor/intelligence.js`.
- `test/azweave.test.mjs`, `test/semantic-editor.test.mjs` (Model panel render), `test/mcp.test.mjs` (`compile_azweave` returns decisions).
- `examples/Orders API.azweave`: keep it at v0.1. Add a new synthetic `examples/Orders API decisions.azweave` at v0.2.
- `docs/AZWEAVE.md` (new section), `docs/AGENT_GUIDE.md` (how agents should record decisions).

## Acceptance

1. The source above compiles with no warnings. `model.decisions` has two entries with normalized `on`, and the compiled D2 contains neither `decisions` nor its children. D2 renders only `api` and `db`.
2. The same `decisions` map under a `# azweave: 0.1` header (or no header) compiles exactly as today: a D2 container named `decisions`.
3. `status: maybe` gives `invalid-field`. `date: 10/12/2026` gives `invalid-field`.
4. `rule: no-such-rule` gives `unknown-rule`. `rule: managed-sql` gives no warning.
5. `on: "api -> nowhere"` passes the compiler but `inspect` reports `missing_decision_target`.
6. Comment lines inside `decisions` keep their line numbers in the compiled text (same test approach as requirements).
7. `compile_azweave` through MCP returns `model.decisions`.
8. The Model panel lists decisions grouped by status (browser or DOM test).
9. Renaming a group updates a decision's `on` when it names a descendant or a connection involving one. Moving a node into or out of a group does the same. Preserve decision IDs, `supersedes`, titles, rationale and comments, even when they contain the old node ID.

## Out of scope

Creating decisions from Review (AW-04). Diffing them (AW-06). Export formats (AW-05).
