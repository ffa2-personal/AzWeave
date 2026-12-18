# SDA-04 Evaluate explicit architecture constraints

**Priority** P0 · **Size** M · **Depends on** SDA-02, AW-07 · **Status** Done on `feature/sda-04-fitness`

Follow the [track contract](SDA.md) and [repository spec rules](README.md#rules-for-every-spec).

## Why

A workshop question can prompt discussion. A customer rule such as “the Orders API must declare a private endpoint for SQL” also needs a reproducible result when the design changes.

## Scope

Evaluate field comparisons on resolved, explicitly identified service nodes and directed connections. Keep AW-07 guidance independent. Use the same local evaluator for editor, CLI and MCP.

## Design

Implement `evaluateChecks(spec, model, inventory)` returning one result per check, sorted by ID. Each check requires id, requirement, target, field, op and expected. Require a corresponding trace link. Accept `eq` with one nonblank string and `in` with a nonempty unique string array. Compare case-sensitive canonical values. Start with node region, identity and edge connectivity, authentication, protocol. Validate enumerated values against a pinned vocabulary. For region use the catalog of recognized regions. Treat protocol as an exact token.

Resolve targets before comparing. Missing targets are structural errors. Missing fields, unrecognized enum values, ambiguous model-to-edge mappings and unsupported semantic scopes yield unknown with a reason. Never select the first parallel connection by default. Use not-applicable only for a retired requirement. Evaluate proposed requirements for information. Gate only agreed mandatory requirements. Return the expected and observed values and the precise model pointer. An empty check list gives zero checks and no assurance claim. Preserve AW-04 tracked findings independently of check outcomes.

## Files

Add `src/intelligence/fitness.mjs`, `test/fitness.test.mjs` and check definitions to the companion schema. Expose `evaluate_architecture` read-only in `mcp.mjs` and the same results in Intelligence.

## Acceptance

1. The Orders check produces satisfied for private-endpoint, violated for public, and unknown for missing or unrecognized connectivity.
2. A missing edge reports a broken reference. An unsupported board cannot inherit a base-view pass.
3. A tracked question or agreed decision leaves a contradictory check violated.
4. Invalid operators and target-field pairs fail validation before evaluation.
5. Repeated runs give byte-identical results. Existing AW-07 guidance still asks questions.

## Out of scope

Executable policies, general queries, compliance certification, deployment validation and inferred cloud behavior.
