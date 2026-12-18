# SDA-06 Reuse versioned architecture policies

**Priority** P1 · **Size** M · **Depends on** SDA-04, SDA-05 · **Status** Proposed

Follow the [track contract](SDA.md) and [repository spec rules](README.md#rules-for-every-spec).

## Why

A platform team needs to apply the same standards across customer designs and reproduce the exact rules used for an earlier review.

## Scope

Load explicitly selected, local, data-only JSON packs and bind their rules to project targets. Use the SDA-04 evaluator.

## Design

A pack has schemaVersion, id, exact version, source, and rules. A rule has id, statement, field, op, expected and targetKind. A project binding supplies pack ID, version, SHA-256 digest, rule ID, local requirement and target. Require an explicit binding or a documented exclusion with rationale for every rule in each selected pack. Exclusions remain visible in the report for review. A mandatory requirement cannot be discharged by exclusion.

Resolve inputs by explicit ID from supplied content. Reject missing packs, digest mismatches, duplicate identities, unsupported schemas and incomplete bindings. Compile to namespaced checks using pack ID, rule ID and binding ID. Evaluate all rules independently. Report contradictory allowed sets on a shared target and field as policy conflicts that block approval. No last-writer override. Include each pack revision and exclusion in the baseline and diff.

Ship one synthetic organization pack for declared SQL connectivity and API identity. Keep customer-authored rules distinct from sourced Microsoft recommendations.

## Files

Add `schemas/architecture-policy-v1.schema.json`, `src/intelligence/policy-packs.mjs`, `test/policy-packs.test.mjs` and `examples/policies/orders.json`.

## Acceptance

1. The same pack binds to two designs with different node IDs and evaluates the intended targets.
2. Editing a pinned pack without updating the digest fails before checks run.
3. Conflicting allowed sets yield the same conflict in either load order.
4. Omitting a rule binding without an exclusion fails. A documented exclusion appears in the summary.
5. Unknown keys requesting imports or executable content are rejected.

## Out of scope

Remote registries, automatic updates, scripts, legal interpretations and exception approval workflows.
