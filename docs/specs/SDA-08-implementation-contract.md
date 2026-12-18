# SDA-08 Export a reviewed implementation contract

**Priority** P1 · **Size** M · **Depends on** SDA-03, SDA-05, AW-05 · **Status** Done on `feature/sda-08-contract`

Follow the [track contract](SDA.md) and [repository spec rules](README.md#rules-for-every-spec).

## Why

Delivery teams need the agreed architecture, outstanding questions and verification obligations in a form that both engineers and agents can inspect.

## Scope

Generate a deterministic package in memory. Support explicit draft and approved exports with a preview of included files.

## Design

Implement `buildContract(snapshot, options)` returning a manifest and UTF-8 entries. Include architecture-model.json, requirements.json, decisions.json, traceability.json, validation-report.json and implementation-brief.md. Include applied policy identities, bindings and effective constraints. The brief uses AW-05 and adds requirement IDs, mandatory acceptance criteria, responsible owners, unresolved items and evidence gaps. Include an ID mapping for every scoped component and connection.

Write manifest.json last with contractVersion, state, designDigest, baselineDigest or null, tool and catalog versions, and sorted file paths with SHA-256 hashes of the actual bytes. Exclude the manifest from its own list. A draft has a visible draft warning. An approved export requires matching approval, input digests and current mandatory evidence at the caller-supplied evaluation time. Fail closed if verification is impossible.

Exclude raw source, private notes, evidence contents and local absolute paths by default. Preview included owner data and rationale before sharing. Return files to the caller for an explicit download. Provide a read-only MCP tool returning the same entries.

## Files

Add `src/core/implementation-contract.mjs`, `schemas/architecture-contract-v1.schema.json`, `test/implementation-contract.test.mjs`, editor export controls and `mcp.mjs` registration.

**Integration.** [Editor export](../AZWEAVE.md#implementation-contract) and [MCP](../MCP.md#export-an-implementation-contract) share `await buildContract({source, companion, evidence?, baseline?, packs?}, {state, asOf, resolvePolicies?})`. The browser-safe `verifyContract` in `src/core/contract-verification.mjs` reads the downloaded JSON directly. The trusted SDA-06 adapter `resolvePolicies(parsed, packs)` must validate the supplied packs, reject invalid input and return `{parsed, identities: [{id, version, digest}], policyDigests, bindings, exclusions, effectiveChecks}`. Use the same normalized `parsed` and effective checks as the baseline evaluator. Until that adapter is connected, pack inputs are refused.

## Acceptance

1. Two exports with identical inputs and evaluation time hash identically. A one-byte change fails manifest verification.
2. A stale baseline or expired mandatory evidence rejects approved mode. Explicit draft mode still labels gaps.
3. Every mandatory requirement appears in the brief with its ID and verification method. All included links resolve.
4. A sentinel placed only in presenter notes or raw evidence is absent from all entries.
5. The package works for a service with no Bicep mapping.

## Out of scope

Infrastructure generation, publishing, guaranteed secret detection and automated deployment.
