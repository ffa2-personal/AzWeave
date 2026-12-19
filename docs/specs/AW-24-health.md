# AW-24 Architecture health dashboard

**Priority** P0 · **Size** M · **Wave** 2B · **Depends on** SDA-07, AW-04

[Roadmap](../ROADMAP.md) · [Delivery status and shared rules](README.md)

## Why

Review information is split across findings, requirements and Handoff. A reviewer needs to know what prevents approval and where to resolve it.

## Scope

Extend Studio’s existing readiness panel with one revision-specific overview. Share the same report with MCP using the existing evaluation inputs.

## Design

Project the shared readiness result into blockers, mandatory coverage, policy results and exclusions, evidence freshness, open questions and proposed decisions. Show advisory findings separately. Include revision, evaluation time, selected inputs and whether the view is limited to the base diagram.

Each count opens its filtered list. Each row links to a record, field or input diagnostic. Group repeated references to one blocker by stable ID. Reuse evaluator exit codes and approval rules. Missing inputs, invalid evaluations and zero eligible requirements have distinct labels. Invalidate on source, companion, pack, evidence or evaluation-time changes. Discard late responses.

## Files

Extend `src/editor/studio-review.js` and add `src/intelligence/health.mjs` over `readiness.mjs`. Cover with `test/health.test.mjs`, CLI parity fixtures and browser navigation tests.

## Acceptance

1. A traced requirement with expired mandatory evidence shows coverage and a blocker simultaneously. Clicking the blocker opens that requirement.
2. No companion shows “Select requirements”. An empty eligible set shows N/A. Invalid input surfaces its diagnostic without old totals.
3. A policy conflict blocks approval. An advisory finding alone leaves readiness unchanged. Compare with CLI and MCP for identical inputs.
4. Switch files during a pending evaluation. No count or link from the old file appears.

## Out of scope

Weighted health scores, cross-customer reporting and a second approval engine.
