# AW-01 Language v0.2 header and typo diagnostics

**Priority** P0 · **Size** S · **Depends on** –

## Why

Later specs add top-level maps (`decisions`, `questions`) and new fields. In v0.1, an unknown key is treated as an ordinary D2 shape, so adding keywords would change the meaning of existing files. A version header gates the new keywords.

There's a second problem. A misspelled field such as `identiy` currently renders as a child shape without any warning. The roadmap already lists this ("Extend diagnostics for misspelled properties").

## Scope

- Accept `# azweave: 0.2` as well as `# azweave: 0.1`. No header still means 0.1.
- Expose the version as `model.version` and as a `version` value that the compiler can check internally.
- Add an `unknown-field` warning for likely typos in semantic maps, in both versions.

## Design

**Header.** In `parse()` (`src/core/azweave.mjs`), replace the fixed `0.1` check with a list of supported versions `['0.1','0.2']`. Return the detected version instead of the constant `'0.1'`. Unknown versions still fail with: `Unsupported AzWeave version or malformed header. Use # azweave: 0.1 or 0.2.`

**Gating.** Add a helper `since(version,'0.2')` that later specs use to enable their keywords. This spec adds no new keywords.

**Typo diagnostics.** Inside a map that has a `service`, `boundary` or connection declaration, look at each child entry that:

- has a scalar value and no children,
- is not an active field for that map,
- is not a D2 keyword (`label`, `icon`, `shape`, `style`, `tooltip`, `link`, `near`, `width`, `height`, `direction`, `class`, `constraint`, `grid-rows`, `grid-columns`, `top`, `left`, and any key starting with `style.`).

If its Damerau–Levenshtein distance to an active or semantic field is ≤ 2, and the key is at least 4 characters long, emit:

```text
{code:'unknown-field', id, message:'Line N: "identiy" is not an AzWeave field and will render as a D2 child. Did you mean "identity"?'}
```

Apply the same check to keys inside `requirements` against `goals`. The existing `unknown-requirement` warning gains the same "Did you mean" suffix when there's a close match.

Diagnostics never change the compiled text.

## Files

- `src/core/azweave.mjs`: version list, returned version, `distance()` helper, typo warning.
- `test/azweave.test.mjs`: new cases.
- `docs/AZWEAVE.md`: header section and diagnostics table (add `unknown-field`).
- `docs/ROADMAP.md`: tick the typo item.

## Acceptance

1. `# azweave: 0.2` followed by the Orders API body compiles with `model.version==='0.2'` and the same `text` output as the 0.1 version, except for the header line.
2. `# azweave: 0.3` throws the unsupported-version error.
3. No header gives `model.version==='0.1'`.
4. `api: {service: azure.app-service; identiy: system-assigned}` produces exactly one `unknown-field` warning that mentions `identity`. The compiled D2 is unchanged from today.
5. `api: {service: azure.app-service; tooltip: hi; label: x; style.fill: red}` produces no warnings.
6. Within `requirements`, `recovery-pont: 15m` produces `unknown-requirement` with `Did you mean "recovery-point"?`.
7. A plain map without `service`, `boundary` or an arrow, such as `group: {identiy: x}`, produces no warning. It's ordinary D2.
8. The existing "ordinary D2 passes through byte for byte" test still passes.

## Out of scope

New keywords (AW-02, AW-03, AW-08). Editor UI changes beyond what already shows compiler warnings.
