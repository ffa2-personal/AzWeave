# AW-11 Compare alternatives

**Priority** P0 · **Size** M · **Wave** 2B · **Depends on** AW-06, AW-16 wave A

**Status** Implemented on `feature/aw-11-alternatives`.

- `requirements` also returns `values` for each differing goal and is `null` when either side is `.d2`.
- Findings match by rule, shapes and operation, and follow renamed shapes. A shared finding carries `inB` when side B words it differently.
- A companion applies to its own side only. `companions.comparison` compares requirements by ID.
- Studio puts this in its own **Review → Compare** tab beside **Changes**. The server draws the thumbnails with `portableSvg`, the renderer behind MCP `render_diagram`, because B is not open in the editor.
- Platform exception: Studio returns drawings with the comparison. MCP clients call `render_diagram` for each side.

## Why

Customers often ask "App Service or Container Apps?" Showing two designs side by side, with the semantic differences and the review questions that apply to only one of them, makes the trade-off concrete.

## Scope

Compare two saved files. Alternatives live as separate files, for example `Orders API (App Service).azweave` and `Orders API (Container Apps).azweave`. This avoids board semantics, which v0.1 explicitly excludes from the model.

## Design

### `src/core/alternatives.mjs`

```js
export async function compareAlternatives(a,b) // {text,format,name}
// returns {diff, onlyA:[finding], onlyB:[finding], shared:[finding], requirements:{same,differs}}
```

- `diff` comes from `compareDesigns(a,b)` (AW-06).
- Run `review()` on both. Match findings by `id` plus a sorted `ids` key. Findings present on one side only go to `onlyA` or `onlyB`.
- `requirements.differs` lists keys whose values differ. Comparing alternatives with different targets is allowed, but the warning should be prominent.

### Editor

Add **Compare alternatives** alongside Studio’s existing semantic changes view to pick another `.azweave` or `.d2` file from the library. The view has two columns of Preview thumbnails (reuse the existing SVG export render at a small scale), the diff summary lines, and then three lists: "Only in A", "Only in B" and "Both", each with "Why this matters" from guidance.

Allow each side to supply an optional inline requirements companion. Compare shared IDs and acceptance criteria separately from inline workload goals. Flag different inputs or missing companions before interpreting findings. A D2 comparison is limited to graph and review information. Reuse the comparison function for [AW-26](AW-26-what-if.md) without requiring an on-disk candidate.

### MCP

`compare_alternatives {a:{name?|text?,format?,spec?}, b:{...}}` is read-only. Each side supplies exactly one of `name` and `text`. Validate inline companions independently and identify the side of any input error.

## Files

- New `src/core/alternatives.mjs` and `test/alternatives.test.mjs`.
- `src/editor/intelligence.js`, `public/index.html`, `mcp.mjs`, `test/mcp.test.mjs`.
- Two synthetic examples under `examples/` (App Service vs. Container Apps with the same SQL backend). Check that both services exist in `src/intelligence/services.mjs`. If Container Apps is missing, add the profile with a Learn link first.
- `docs/MCP.md`, `README.md`.

## Acceptance

1. For the two examples, `onlyA` includes App Service-specific findings (for example `web-baseline`). `shared` includes the SQL findings.
2. `diff.summary` mentions the service change on the API node.
3. With different `recovery-point` values, `requirements.differs` is `['recovery-point']`.
4. Comparing a file with itself gives empty `onlyA`, `onlyB` and `diff.summary`.
5. Change only a companion acceptance criterion. The comparison warns that the targets differ even when the inline goals match. Comparing D2 files shows no claim about requirement coverage.

## Out of scope

More than two alternatives. Cost comparison (AW-14). Scoring or recommending a winner: AzWeave asks questions, it doesn't decide.
