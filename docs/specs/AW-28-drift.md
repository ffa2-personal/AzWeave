# AW-28 Expanded implementation comparison

**Priority** P1 · **Size** L · **Wave** 4 · **Depends on** SDA-10, SDA-08

[Roadmap](../ROADMAP.md) · [Delivery status and shared rules](README.md)

## Why

SDA-10 checks region and system-assigned identity. A delivery engineer also needs to detect a changed SKU or resilience setting without guessing what the inventory means.

## Scope

First extend explicit service comparisons to SKU, redundancy and user-assigned identity mode. Then compare connectivity on explicitly mapped connections. Support normalized inputs independently of AW-13.

## Design

Version the contract and snapshot formats when adding fields. Preserve v1 comparison and digest verification. Define supported values, units where relevant, source kind, mapping cardinality and normalization for each field. Compare identity modes only where intent is explicit. A combined mode needs an explicit matching rule.

Require explicit service mappings and directed edge mappings with an index for connectivity. Distinguish declared infrastructure from observed configuration. Deployment order cannot establish network connectivity. Reuse SDA-10 time, environment, scope and approval checks. Return field, intended and observed values, reason, linked records and evidence source. Unsupported, ambiguous or stale evidence remains unknown.

## Files

Extend `src/core/implementation-contract.mjs`, `src/core/implementation-diff.mjs`, versioned schemas, Studio Handoff and `compare_implementation`. Add fixtures under `examples/drift/` and tests in `test/implementation-diff.test.mjs`.

## Acceptance

1. Replay existing v1 inputs with identical results. Reject unsupported versions and mismatched environment or baseline digest.
2. Change only SKU. Report one difference with its linked requirement. An unresolved expression yields unknown.
3. Test equal, unequal and absent values for each new field. Ambiguous identity modes never match by substring.
4. Map the second of two connections. Only that connection is assessed. A deployment reference alone leaves connectivity unknown.

## Out of scope

Live provider queries, remediation, name-based inference and validating effective network reachability.
