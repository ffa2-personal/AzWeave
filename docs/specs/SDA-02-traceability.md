# SDA-02 Trace requirements to decisions and model elements

**Priority** P0 · **Size** M · **Depends on** SDA-01, AW-02, AW-03 · **Status** Done on `feature/sda-02-traceability`

**Note** Summary (AW-05) and semantic diff (AW-06) integration is done on `feature/sda-02b-summary-diff`: the diff feeds change impact, and the design summary lists traced requirements.

Follow the [track contract](SDA.md) and [repository spec rules](README.md#rules-for-every-spec).

## Why

A designer removing a database should see which commitments need another review. A reviewer should be able to start with a requirement and follow the same links in reverse.

## Scope

Build a bidirectional index over explicit links. Supply coverage and change impact to Intelligence, AW-05 and AW-06.

## Design

Implement `trace(spec, inventory, model)`. Each link contains requirement and exactly one target object. Support node by full rendered ID, decision or question by record ID, and edge by src, dst and zero-based index among parallel directed edges in compiled order. Resolve against the base graph. Reject missing, duplicate or ambiguous targets. Keep the ordered endpoint pair intact. Use explicit links only.

Report the count of active agreed mandatory requirements with at least one resolved node, edge or agreed decision divided by all active agreed mandatory requirements. Display counts alongside the fraction. Zero eligible records gives N/A. A question or proposed decision is context only. A link establishes traceability alone.

For impact, walk both old and new indexes using AW-06 changes when available. Return sorted unique requirement IDs, changed targets and reasons. For a linked decision include its existing on target as a dependency. Changes to parallel edge order or membership require reconfirmation of indexed links for the pair. On rename report dangling references and suggest a reviewed edit. Never silently match by label.

## Files

Add `src/core/traceability.mjs` and `test/traceability.test.mjs`. Wire `src/editor/intelligence.js`. Extend `src/core/summary.mjs` and `src/core/semantic-diff.mjs` when AW-05/06 land.

## Acceptance

1. The worked example gives 1/2. Adding an agreed decision link for the second requirement gives 2/2. Adding a question alone leaves it at 1/2.
2. Deleting db flags the broken edge and reports sql-private through the old index.
3. Two parallel edges resolve independently. Reordering them raises a reconfirmation notice. Reversing direction never matches.
4. A rejected or superseded decision cannot supply coverage. An orphan decision is listed separately.
5. Moving a label changes no links. A rename without an explicit mapping gives a diagnostic.

## Out of scope

Inferring intent from labels, transitive reachability, automatic rewrites and requirements satisfaction.
