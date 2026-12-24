# AW-34 Requirement-driven design

**Priority** P0 · **Size** L · **Wave** 1 · **Depends on** AW-09, AW-20, SDA-02

[Roadmap](../ROADMAP.md) · [Delivery status and shared rules](README.md)

## Why

Meeting prompts produce fragments. An SE still has to connect each requirement to a proposed design and explain what remains unresolved.

## Scope

Start with notes supplied to an assistant or a selected v1 requirements companion in Studio. Produce a new base-view v0.2 draft, companion preview and list of assumptions. Support the Orders pilot first.

## Design

1. Extend the AW-09 workflow. The assistant extracts candidate requirements and preserves supplied IDs, statuses and acceptance criteria. Studio accepts structured input without sending notes to a model. Keep incomplete items in a separate clarification list.
2. Follow [dependency research](../AGENT_GUIDE.md#research-dependencies-before-design) before choosing a starter. Show the map, sources and assumptions. Derive expected nodes and edges from the brief and map independently of generated text. AW-35 can supplement this review when available.
3. Validate the proposed source with `compile_azweave`, inspect actual IDs, then run `review_design`, `check_layout` and `evaluate_architecture`. Show each requirement with its resolved targets, proposed rationale or open question. Distinguish unresolved items from traced ones.
4. Return the checked draft and companion separately. Studio previews both and creates a new file only on explicit save. MCP drafting is read-only. Keep the companion user-managed.

## Files

Extend `mcp.mjs` prompts and `src/editor/reference-starters.js`. Share validation in `src/core/design-proposal.mjs`. Add `test/design-proposal.test.mjs` and a workshop browser scenario.

## Acceptance

1. With two supplied Orders requirements and one ambiguous note, preserve both IDs and show the unresolved note without inventing agreement, a region or an owner.
2. Remove an expected edge or substitute an incorrect parallel index. The preview identifies the discrepancy and prevents saving the invalid proposal.
3. A question-only link remains untraced. Identical structured inputs and candidate source produce identical reports in Studio and MCP.
4. Cancel or use a read-only session. No source, companion or baseline changes.

## Out of scope

Hosted generation, automatic approval, recording meetings and replacing an existing design.
