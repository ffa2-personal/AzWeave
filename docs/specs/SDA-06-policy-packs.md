# SDA-06 Reuse versioned architecture policies

**Priority** P1 · **Size** M · **Depends on** SDA-04, SDA-05 · **Status** Done on `feature/sda-06-policy-packs`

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

### Integration API

- [Policy format, pins and example](../AZWEAVE.md#policy-packs). `policies` is an array of JSON texts or objects. `parsePolicy(value)` in `src/intelligence/policy-packs.mjs` returns `{pack, digest, diagnostics}`; only a valid pack has a digest.
- `resolvePolicies(parseSpec(companion, model), policies)` returns `{spec, policyDigests, diagnostics, conflicts, packs, exclusions}`. Stop on any diagnostic. For low-level consumers use `spec.checks` for the effective constraints, `spec.policyBindings` for their origins and `designInput({model, inventory, companion: spec, policyDigests})` for the normalized design. Keep the other outputs out of `designInput`.
- `architectureReport(parsed, model, inventory, {policies, evidence, asOf})` resolves the original `parseSpec` result internally. It returns `resolution` alongside `designDigest`, `checks`, `observations` and `report`. With valid packs the report adds `packs`, `exclusions` and `conflicts`. Treat a nonempty `report.conflicts` as a blocker even when the individual results are advisory.
- For `prepareBaseline`, `approve` (in `inputs`) and `verifyBaseline`, pass the original `companion`, `policies` and `evaluate: true` along with the source, model, inventory and review inputs. `invalid-policy` blocks before evaluation. `policy-conflict` blocks after all checks have run. `designSummary` and each side of `compareDesigns` accept `policies` beside the original `spec` content. Do not pass an already expanded spec to a consumer that resolves packs internally.

## Acceptance

1. The same pack binds to two designs with different node IDs and evaluates the intended targets.
2. Editing a pinned pack without updating the digest fails before checks run.
3. Conflicting allowed sets yield the same conflict in either load order.
4. Omitting a rule binding without an exclusion fails. A documented exclusion appears in the summary.
5. Unknown keys requesting imports or executable content are rejected.

## Out of scope

Remote registries, automatic updates, scripts, legal interpretations and exception approval workflows.
