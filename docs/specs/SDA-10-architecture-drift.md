# SDA-10 Compare approved intent with implementation evidence

**Priority** P2 · **Size** L · **Depends on** SDA-08, SDA-05 · **Status** Done on `feature/sda-10-drift`

Follow the [track contract](SDA.md) and [repository spec rules](README.md#rules-for-every-spec).

## Why

The architecture review should continue after handoff. A reviewer needs to distinguish a change in an infrastructure template from a change observed in a deployment.

## Scope

Start with offline, normalized snapshots of explicit service fields. Add an AW-13 adapter for declared infrastructure once available. Compare one environment per run.

## Design

A snapshot contains schemaVersion, sourceKind (iac or observed), environment, capturedAt, sourceDigest, scope, resources and explicit mappings from model IDs to resource IDs. Each resource has an ID, type and supported fields. Begin with region and system-assigned identity. Validate input and baseline hashes. Require an explicit environment match and compatible resource mapping. Do not infer correspondence from names.

Implement `compareImplementation(contract, snapshot, asOf)` returning sorted items with target, field, intended, observed, sourceKind, linked requirement and decision IDs, and status. Use matched or different for comparable values, unknown for missing fields, unsupported expressions or ambiguous mappings. Report missing resources only for an explicitly complete inventory of the selected scope. List extra resources separately without assigning violations. Flag stale snapshots using a caller-supplied freshness limit. Keep IaC and observed results separate.

Offer a read-only report with links to affected records. Neither the approved architecture nor the implementation changes. Split delivery into normalized comparator, AW-13 adapter and optional observation adapter with separate fixtures.

## Files

Add `schemas/implementation-snapshot-v1.schema.json`, `src/core/implementation-diff.mjs`, `test/implementation-diff.test.mjs` and synthetic snapshots under `examples/drift/`.

**Integration.** [Compare implementation](../MCP.md#compare-implementation) in Intelligence → Baseline and the read-only MCP tool share `compareImplementation(contract, snapshot, {asOf, maxAgeMs, environment, baselineDigest, expectedDigest?})`. The options bind the UTC evaluation time to explicit freshness and trust inputs. `snapshotDigest` hashes the normalized inventory, provenance and mappings. The [synthetic pilot](../../examples/drift/) includes separate IaC and observation inputs. AW-13 has no importer yet; raw ARM/Bicep and live providers are outside this normalized comparison.

## Acceptance

1. An explicit region change names the old and new values and affected requirements. An unmapped region yields unknown.
2. An absent resource in a partial inventory is unknown. A complete inventory reports it missing.
3. A matching template and a conflicting observation remain two separate results.
4. Wrong environment, invalid manifest and duplicate snapshot resource IDs fail validation.
5. A stale snapshot or unresolved template expression cannot produce matched. Input hashes remain unchanged.

## Out of scope

Cloud credentials, live subscription discovery, automated remediation, full dependency reconstruction and operational compliance claims.
