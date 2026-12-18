# SDA-05 Record evidence and verification limits

**Priority** P1 · **Size** M · **Depends on** SDA-04 · **Status** Done on `feature/sda-05-evidence`

Follow the [track contract](SDA.md) and [repository spec rules](README.md#rules-for-every-spec).

## Why

A declared backup strategy cannot establish a tested recovery time. Reviewers need to see what a result actually establishes.

## Scope

Define a common report envelope and allow explicit external observations for acceptance criteria that require testing.

## Design

Add `reportVersion`, designDigest, toolVersion, catalogRevision, policyDigests, results, diagnostics and counts. Each result carries id, requirement, basis (model or observation), outcome, target, reason, expected, observed and evidenceRefs. Keep model and observation outcomes separate. Missing values use null.

Accept an optional evidence JSON input with records containing id, requirement, designDigest, method, sourceRef, capturedAt, optional expiresAt, measuredMs and comparator target from a referenced recovery-time goal. Start with recovery-time observations only. Require nonnegative safe integer milliseconds and UTC timestamps. Normalize the goal with the existing duration parser. Pass an explicit asOf whenever evaluating observations. Reject future timestamps and conflicting duplicate IDs. Select the newest applicable record by capturedAt. Ties with different measurements return unknown. Expired or mismatched evidence remains visible with a reason and cannot establish satisfaction.

A record with verification set to observation requires current evidence for approval. An ordinary model check never supplies that evidence. Display the supplied reference as inert text and label the observation user-supplied. No network reads.

## Files

Add `schemas/architecture-report-v1.schema.json`, `schemas/architecture-evidence-v1.schema.json`, `src/intelligence/evidence.mjs` and `test/evidence.test.mjs`. Extend baseline and summary consumers.

## Acceptance

1. A 30m target and 1,800,000 ms measurement satisfy the criterion. One millisecond more violates it.
2. At expiresAt the observation is unknown. A different design digest also yields unknown.
3. Without evidence the mandatory observation blocks approval even when model checks pass.
4. Changing the evidence bundle changes the review candidate digest but leaves the underlying design digest unchanged.
5. Reordering records yields identical results. No external reference is fetched.

## Out of scope

Attesting evidence authenticity, automated cloud collection and deriving service guarantees from SKU names.
