# AW-35 Dependency validation

**Priority** P0 · **Size** L · **Wave** 1 · **Depends on** AW-15, AW-16, AW-04

[Roadmap](../ROADMAP.md) · [Delivery status and shared rules](README.md)

## Why

An isolated node warning cannot explain whether a particular integration needs a prerequisite. A diagram can also omit a dependency that is managed elsewhere.

## Scope

Ship an offline, versioned rule set for two researched integrations from the workshop pilots. Publish a coverage list and a checked date for each. Start with advisory findings in Review and `review_design`.

## Design

Use the [research process](../AGENT_GUIDE.md#research-dependencies-before-design) for each rule. Read current Microsoft documentation for the exact integration. Record rule ID, catalog IDs, direction, purpose, trigger fields, required/conditional/optional classification, acceptable alternatives, observable evidence, source ID and checked date. Document conflicting or unavailable evidence as an open question. Never derive a rule from a sample alone.

Match explicit declarations and compiled IDs. Distinguish runtime traffic, deployment references, permissions and name resolution. Return target IDs, triggering facts, evidence and a question. Use declared, unconfirmed, contradicted or inapplicable states. An absent shape alone is unconfirmed. An unknown trigger asks for clarification. Optional enhancements stay outside gap counts. Show unsupported services separately.

Evaluate each rule and target once, including cyclic maps. Retain stable finding IDs for AW-04 tracking. Surface the rule revision. No network calls during evaluation and no changes to approval or CI semantics.

## Files

Add `knowledge/dependencies.json`, `src/intelligence/dependencies.mjs` and `test/dependencies.test.mjs`. Register sources in `src/intelligence/guidance-sources.mjs`. Integrate with `src/intelligence/intelligence.mjs` and Studio Review.

## Acceptance

1. For each published rule test satisfied, absent and conflicting declarations against independently specified IDs. Each result points to its checked source.
2. Test true, false and unknown triggers. A supported alternative satisfies the rule. External management without evidence stays unconfirmed.
3. Reverse a directed edge and add an unrelated same-label node. Neither satisfies the original relationship. Cycles terminate without duplicate findings.
4. Reject missing citations and unknown catalog IDs at build time. Studio and MCP agree offline. Run `npm run check:guidance` during rule maintenance.

## Out of scope

Live Azure inspection, automatic diagram edits, compliance claims and converting advisory findings into mandatory policy.
