# AW-06 Semantic diff

**Priority** P1 · **Size** M · **Depends on** AW-02, AW-03 (works on v0.1 models without them)

## Why

"What changed since last week?" A text diff shows moved braces. A semantic diff says *RPO tightened from 15m to 5m, SQL connection now private, decision sql-auth agreed.* It's useful in pull requests, at the start of each workshop, and for AI assistants explaining their edits.

## Scope

- A pure function that compares two sources.
- A read-only MCP tool.
- An editor view comparing the unsaved buffer with the saved file.

## Design

### `src/core/semantic-diff.mjs`

```js
export async function compareDesigns(before,after) // each: {text,format}
// returns {summary:[string], changes:{...}, warnings}
```

Run `inspect` on both. For `.azweave`, it returns `model`. Compare these sections, keyed as follows:

| Section | Key | Compared fields |
| --- | --- | --- |
| `shapes` | `id` | `label`, `icon`, group membership (parent path) |
| `edges` | `src`, `dst`, index | `label` |
| `services` | `id` | `service`, `identity`, `region`, `sku`, `redundancy` |
| `boundaries` | `id` | `boundary`, `address-space`, `region` |
| `connections` | `src→dst` and `arrow` | `authentication`, `connectivity`, `protocol` |
| `requirements` | key | value |
| `decisions` | `id` | all fields. Changes to `status` are listed first |
| `questions` | `id` | all fields. Open → answered is listed first |

Each section returns `{added:[...], removed:[...], changed:[{id,field,from,to}]}`.

`summary` holds plain-English lines, ordered: requirements, decisions, questions, connections, services, then topology. Examples:

- `Recovery point: 15m → 5m`
- `Decision sql-auth: proposed → agreed`
- `Question sql-network answered: "Private endpoint, January."`
- `api → db: connectivity added (private)`
- `Added service cache (Azure Cache for Redis)`
- `Removed connection api → legacy`

Don't report layout pins, ports, canvas metadata or story changes. Report story changes as a single line `Story changed`, if anything.

Detect renames only for shapes. If one shape is removed and one added with the same icon and label, report `Renamed old → new`.

### MCP

`compare_designs {before:{name?|text?,format?}, after:{name?|text?,format?}}` is read-only. Use `documentSource()` for each side.

### Editor

Add **Intelligence → Changes**: compare the Code buffer with the last loaded or saved text (already tracked for dirty-state). Show the `summary` lines. When there are no changes, show "No architecture changes since last save." Layout-only edits should say the same.

## Files

- New `src/core/semantic-diff.mjs` and `test/semantic-diff.test.mjs`.
- `mcp.mjs`, `test/mcp.test.mjs`, `src/editor/intelligence.js`, `public/index.html`.
- `docs/MCP.md`, `docs/AGENT_GUIDE.md` (agents should call `compare_designs` and report the summary after `update_diagram`).

## Acceptance

1. Orders API with `recovery-point` changed from `15m` to `5m` gives `summary` exactly `['Recovery point: 15m → 5m']`.
2. Adding `connectivity: private` to `api -> db` gives one connection change with `from:undefined,to:'private'`.
3. Moving a node (only the `# @azweave` pins change) gives an empty summary.
4. Renaming key `db` to `orders_db` with the same label and service gives a rename line, not an add plus a remove.
5. A decision status change is listed before topology changes.
6. Two `.d2` files compare their shapes and edges only, without errors.
7. `compare_designs` works in read-only mode with one side by name and the other inline.

## Out of scope

History or version storage (use Git). Three-way merges.
