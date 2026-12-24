# AzWeave language proposals

[Language roadmap](../LANGUAGE_ROADMAP.md#proposed-language-backlog) · [Current language reference](../AZWEAVE.md) · [Compatibility and migration](../specs/AW-31-compatibility.md)

LANG-01 through LANG-08 are available in the [v0.7 preview](../AZWEAVE.md#design-intent). LANG-09 uses a [versioned companion](../AZWEAVE.md#attached-documentation). Earlier headers retain their meanings. Each proposal needs an explicit future header, a model schema change, a working consumer and a migration preview before release. Keep plain D2 and earlier headers unchanged.

## LANG-01 — Stable connection IDs (0.3 preview)

Two calls share endpoints. Only one is covered by the decision.

```text
# azweave: 0.3
api -> db: "Read order"  {operation: read-order}
api -> db: "Write order" {operation: write-order}
decisions: {
  commit: "Acknowledge only after commit" {
    status: agreed
    on: "operation:write-order"
  }
}
```

Allow one optional, unique operation ID per explicit directed connection. Resolve a named reference to exactly one compiled edge. Retain the existing pair form for decisions covering every call between two endpoints. Keep the D2 index for locating an edge in a specific rendering. Strip the semantic field from the drawing.

**Acceptance.** Reverse the declaration order, change the caption and rewrite the write as `db <- api`. Review must still select only the write. A changed destination under the same ID must appear in the semantic diff. Duplicate IDs, missing targets and IDs on multi-segment chains produce diagnostics with source locations. Never fall back to an endpoint pair. Test a pre-existing D2 child named `operation` during migration.

**Verified scope.** The [compiler](../../test/operation-compiler.test.mjs), [consumer tests](../../test/operation-consumers.test.mjs) and [Studio walkthrough](../../scripts/browser-operations.mjs) cover this behavior. A referenced name cannot be removed by a single-field edit. Companion edge addresses retain their existing indices.

## LANG-02 — Named end-to-end journeys

Add an incoming `submit-order` operation from `client` to `api` to the preceding example.

```text
journeys: {
  checkout: "Place order" {
    steps: "submit-order, write-order"
  }
}
```

The model stores an ordered list of operation references. Review highlights the declared calls and lists their owners. A journey reuses the diagram's topology. It adds no edges. Limit the first prototype to linear paths, with explicit repetition allowed when endpoints connect.

**Acceptance.** Reordering edge declarations leaves the journey unchanged. Reversing the two steps reports the first disconnected pair. A missing operation reports the journey ID and step number. Never infer a route through other nodes.

**Verified scope.** [Checkout journeys](../../examples/Checkout%20journeys.azweave) exercises two parallel paths. Studio Review and MCP support editing and inspecting ordered calls. The compiler accepts at most 128 steps per journey. Semantic comparisons include step order.

## LANG-03 — Scoped service objectives

```text
objectives: {
  checkout-speed: {
    on: "journey:checkout"
    latency: 250ms
    percentile: p95
    window: 30d
  }
}
```

Keep workload-wide `requirements` intact. Introduce separately identified targets for a journey or service. Start with latency, explicit units, percentile and observation window. Export the scope alongside the target. The requirements companion retains business rationale, acceptance criteria and evidence links.

**Acceptance.** A checkout target and a reporting target coexist without overwriting a workload goal. Reject incompatible units and unresolved scopes. Report conflicting targets for the same scope, metric, percentile and window. A declared target alone never counts as measured performance. Compare the prototype with a companion-only solution before adopting syntax.

**Implemented choice.** The [companion comparison](../../test/objective-edit.test.mjs) shows that two requirements with `goalRef: "latency"` resolve to the same workload value. Keeping two limits in prose would lose unit validation and independent change tracking. The 0.5 source therefore declares each scoped limit once. The companion uses `goalRef: "objective:checkout-speed"` for rationale and acceptance criteria. [Studio](../../scripts/browser-objectives.mjs) and [MCP](../MCP.md#scoped-latency-objectives) can edit a target without replacing its journey. A changed step list flags associated requirements. Rewiring a call while keeping its ID and the step list unchanged is reported as a connection change.

## LANG-04 — Interaction and delivery semantics

Example edge fields include `interaction: event` and `delivery: at-least-once`. Keep transport in the existing `protocol` field. Review can ask how repeated deliveries are handled.

**Acceptance.** Changing the interaction while retaining the same protocol appears in the diff. Flag unsupported combinations. Omitted delivery stays unknown even when a service profile suggests a common default.

**Implemented in 0.6.** [Order interactions](../../examples/Order%20interactions.azweave) keeps HTTPS constant across a request, an event and a batch transfer. [Studio](../../scripts/browser-interactions.mjs) and [MCP](../MCP.md#interaction-and-delivery) edit explicit directed calls. [Review tests](../../test/interaction-review.test.mjs) cover duplicate handling for declared `at-least-once` delivery and tracking on parallel operations. Delivery remains a design target.

## LANG-05 — Data assets and lineage

Declare a named asset such as `customer-contact` with a classification and retention target. Reference it from operations using `reads: customer-contact` or `writes: customer-contact`. Keep the current edge-level `data` classification usable on its own.

**Acceptance.** An impact report lists only declared reads and writes. A missing asset or a conflict between its classification and the edge classification triggers a diagnostic. Never infer storage, deletion or residency from a connection. Use synthetic asset names and exclude payloads.

**Implemented in 0.7.** [Order intent](../../examples/Order%20intent.azweave) declares one asset with a 30-day retention target. One read and one write per named operation are supported. Studio and MCP show the exact calls using an asset and reject deletion while references remain.

## LANG-06 — Authorization intent

For `write-order`, declare a principal reference, an action such as `insert` and a resource scope such as `db`. Authentication already describes how the caller proves its identity. This proposal records what it needs permission to do.

**Acceptance.** A handoff lists distinct read and write permissions for the same caller. An unresolved principal or resource is reported. Missing permissions remain unknown. No roles are generated and no deployed access is asserted.

**Implemented in 0.7.** A named call may request one action by a declared service on a declared service. Both references follow service renames. [Handoff tests](../../test/intent-consumers.test.mjs) cover distinct permissions on parallel calls.

## LANG-07 — Failure behavior and fallback paths

Example journey fields include `on-failure: degrade` and `fallback: queued-checkout`. The fallback names a separately declared journey. Start with one explicit failure point per scenario, such as loss of `write-order`.

**Acceptance.** What-if analysis distinguishes a declared stop, degraded operation and unspecified behavior. Diagnose cycles, missing journeys and fallbacks that still use the failed operation. A fallback declaration supplies no evidence that recovery works.

**Implemented in 0.7.** Each journey can name one failure point and either stop or degrade. Degraded journeys can reference one fallback. The [compiler](../../test/intent-compiler.test.mjs) checks the entire fallback chain. The scenario selector evaluates only the chosen failure.

## LANG-08 — Assumptions with review dates

Trial an assumption such as “Peak traffic remains below 500 requests per second” using a v0.2 question with an owner, due date and target. Consider a dedicated record only if Review also needs to link dependent decisions and distinguish confirmed, rejected and pending assumptions.

**Acceptance.** Given an explicit review date, flag an overdue pending assumption and list affected decisions without changing their status. A missing review date produces no time-based conclusion. Retain existing questions if they satisfy the pilot.

**Implemented in 0.7.** A question can hold a date and owner, but its optional decision is the resolution of that question. A pending assumption can affect several existing decisions and can be confirmed or rejected independently. A dedicated record preserves that distinction. [Review](../../test/intent.test.mjs) requires an explicit date to flag overdue assumptions.

## LANG-09 — Attached documentation

An architect wants a short database label on the diagram and a design note with two example queries available on demand. Keep the visible D2 label independent of optional documentation on a node or connection. Prototype Markdown notes and multiple named snippets with stable IDs, titles, languages and raw content. Compare a companion file with an inline future-header map before choosing storage. Require an unambiguous target for parallel calls, using LANG-01 where needed.

**Studio and MCP.** Show an indicator and expandable, sanitized preview in Studio. Support adding, editing and removing notes and snippets. Provide equivalent read-only list and retrieval tools and revision-checked mutation tools in MCP. Preserve links on moves and report unresolved targets. Never execute snippets or fetch embedded resources.

**Acceptance.** Attach a note and two different snippets, edit one through MCP, and reopen it in Studio. Check that the visible label, diagram geometry and other snippet stay unchanged. Keep attached content out of shared exports by default. Offer an explicit selection and preview before inclusion. Test exported files for accidental disclosure, including source bundled in offline viewers.

**Implemented choice.** An inline map would travel with every source export and require a new language version. The v1 companion also works on plain D2 and leaves the diagram byte-for-byte unchanged. Sharing selected items produces a separate JSON download. The [Studio walkthrough](../../scripts/browser-documentation.mjs) edits a saved note through MCP, checks a stale draft and verifies selected content. [Integration tests](../../test/mcp.test.mjs) cover two snippets, targeted edits, renames and default exports. A raw source rewrite can leave unresolved IDs. Repair those links explicitly.

## Prototype gate

For each candidate, capture the source, compiled D2, shape and edge IDs, model, diagnostics and consumer output. Pin the catalog revision. Compare headerless, v0.1 and v0.2 fixtures before and after the change, including collisions with proposed names. A migration preview must show changed meaning and broken references before save. Run the same fixtures through the compiler and the relevant consumer twice to verify determinism.
