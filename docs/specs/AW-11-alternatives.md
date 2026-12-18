# AW-11 Compare alternatives

**Priority** P2 · **Size** M · **Depends on** AW-06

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

Add **Intelligence → Compare…** to pick another `.azweave` or `.d2` file from the library. The view has two columns of Preview thumbnails (reuse the existing SVG export render at a small scale), the diff summary lines, and then three lists: "Only in A", "Only in B" and "Both", each with "Why this matters" from guidance.

### MCP

`compare_alternatives {a:{name?|text?,format?}, b:{...}}` is read-only.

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

## Out of scope

More than two alternatives. Cost comparison (AW-14). Scoring or recommending a winner: AzWeave asks questions, it doesn't decide.
