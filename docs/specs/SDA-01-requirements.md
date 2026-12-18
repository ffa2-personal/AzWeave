# SDA-01 Capture architecture requirements

**Priority** P0 · **Size** M · **Depends on** AW-01, AW-02, AW-03 · **Status** In progress on `feature/sda-01-requirements`

Follow the [track contract](SDA.md) and [repository spec rules](README.md#rules-for-every-spec).

## Why

An architect needs to capture a customer constraint before choosing a service. Each requirement needs a stable identity so a later edit can trigger review.

## Scope

Add a versioned JSON companion to the existing design. Start with a standalone schema, parser and read-only requirement list. Preserve the four existing workload goals and any future AW-08 goals in the architecture source.

## Design

Implement `parseSpec(json, model)` returning normalized records and diagnostics with JSON pointers. See the [worked example](SDA.md#orders-api-example). Each record requires a unique lowercase kebab-case id, nonblank statement, kind, priority and status. Reject unknown keys. Permit optional nonblank owner, source, acceptance and goalRef strings. Preserve a source citation as text without fetching it.

| Field | Allowed values |
| --- | --- |
| kind | objective, functional, quality, constraint, principle, assumption |
| priority | mandatory, recommended, optional |
| status | proposed, agreed, retired |

An agreed mandatory item requires acceptance text. A goalRef names an existing model.requirements key. Resolve the value from the model on every evaluation. Never copy the target into a second editable value. A missing referenced goal is an error. Show goals without records separately as unlinked goals. Retired records keep their IDs for history.

Present statement, status, owner, resolved goal and acceptance in Intelligence. Permit specification authoring before modeling with an empty model and no goal references. In the first increment users edit JSON outside the studio and explicitly select it for reading.

## Files

Add `schemas/architecture-spec-v1.schema.json`, `src/core/architecture-spec.mjs` and `test/architecture-spec.test.mjs`. Integrate the list in `src/editor/intelligence.js`.

## Acceptance

1. Parse the Orders example with no services and no goalRef. Both requirements remain visible.
2. Reject duplicate IDs, unknown priority, blank statement and agreed mandatory records lacking acceptance. Report the record index and field.
3. Bind a recovery-point goal to 15m. Editing the source to 5m changes the resolved value without touching the companion. Deleting the goal reports a broken reference.
4. Changing a title preserves its ID. Retiring the record keeps it available for history.
5. Compile the existing D2 and both language-version fixture sets with no companion and compare outputs byte for byte.

## Out of scope

Inline language keywords, extraction from meeting transcripts, automatic agreement and deployment checks.
