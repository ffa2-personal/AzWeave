# SDA-03 Review and baseline an architecture revision

**Priority** P0 · **Size** M · **Depends on** SDA-02, AW-04, AW-06 · **Status** Done on `feature/sda-03-baselines`

Follow the [track contract](SDA.md) and [repository spec rules](README.md#rules-for-every-spec).

## Why

A team must be able to reconstruct the design it agreed to and identify what changed since the last review.

## Scope

Define draft, in-review, approved and superseded states. Capture immutable, user-exported review records and compare them with the current inputs.

## Design

Implement `prepareBaseline(inputs, previous?)` and `approve(candidate, approval)`. Bind each candidate to a canonical input digest and preserve exact source digests separately. Record schema and tool versions, catalog revision, linked requirement IDs, open questions, unresolved blockers, predecessor digest and the semantic diff. Include check and evidence reports once supported. Unsupported requested checks block approval.

A user submits the draft for review. Require a named reviewer, explicit approval action and supplied UTC timestamp. Recompute the digest immediately before approval. Block on invalid input, broken links, uncovered agreed mandatory items, unresolved mandatory checks and any questions explicitly listed in blockingQuestions. Other questions remain visible. Before SDA-04 ships label scope as traceability only and reject nonempty checks.

Store the approved snapshot separately. A semantic edit creates a new draft while the old approval remains historical. A later approval can supersede its predecessor through a forward reference to the old digest. Show the old record as superseded when reading the chain. Export through a user-selected destination. Never overwrite a baseline.

## Files

Add `src/core/baseline.mjs`, `schemas/architecture-baseline-v1.schema.json` and `test/baseline.test.mjs`. Add approval and diff controls to `src/editor/intelligence.js`.

## Acceptance

1. An uncovered mandatory record blocks approval and names its ID. Resolving it enables review.
2. Changing a goal after review rejects the stale candidate. A formatting-only change preserves semantic identity and shows the new source hash.
3. An approved snapshot remains byte-identical after a successor is approved.
4. Missing reviewer or timestamp prevents approval. No MCP prompt can silently approve.
5. A missing required evaluation cannot be treated as a clean report.

## Out of scope

Identity verification, digital signatures, multi-party approval infrastructure and automatic acceptance of risk.

**Foundation** canonical JSON and digests are implemented in `src/core/digest.mjs` on `feature/sda-03a-digests`; states, approval and UI are not. The module is pure and bundles for the browser. Use `sourceDigest(text)` for the exact source, `designDigest(parts)` for the semantic design, `candidateDigest(parts)` for one evaluation with a supplied UTC `evaluatedAt`, and `baselineDigest(record)` for the approved record, which must carry `candidateDigest` and cannot carry its own `baselineDigest`. `designInput(parts)` returns what the design digest covers; its comment lists what is kept and left out. Bump `evaluatorVersion` when evaluation semantics or that input change.
