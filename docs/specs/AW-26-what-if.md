# AW-26 What-if analysis

**Priority** P1 · **Size** M · **Wave** 2B · **Depends on** AW-11, AW-17, AW-35, SDA-07

[Roadmap](../ROADMAP.md) · [Delivery status and shared rules](README.md)

## Why

A workshop participant wants to see the effect of one change before committing to a second design.

## Scope

Simulate one service, region or connectivity edit against the active base-view .azweave buffer. Use AW-11 for saved alternatives.

## Design

Capture the source revision, exact node or indexed connection, companion, evidence, packs and evaluation time. Apply setField to an in-memory copy. Compile and review both copies with identical inputs. Compare semantic changes, dependency questions, requirement checks, linked decisions and evidence validity. Flag fields needing review after a service change.

Distinguish newly affected, resolved, unchanged and unknown results. Explain each change with before and after values and target IDs. Mark any prior approval as belonging to the original. Discard stale results. Offer Save as new design after validation.

## Files

Add `src/core/scenario.mjs`, `src/editor/scenario.js` and `test/scenario.test.mjs`. Reuse AW-11 comparison, `azweave-edit.mjs` and SDA evaluation. Expose a read-only MCP preview.

## Acceptance

1. Changing only the second parallel connection changes its linked check and leaves the first and reverse edges untouched.
2. A region edit lists the affected requirement and linked decision. Evidence bound to the old design cannot verify the candidate.
3. A no-op yields an empty impact list. Ambiguous edits and invalid candidates explain the failure.
4. Cancel, switch files or receive a concurrent save. Source, revision, undo history and baseline remain intact.

## Out of scope

Automatic recommendations, cost forecasts and batch optimization.
