# AW-32 Diagram quality standards

**Priority** P1 · **Size** M · **Wave** 3 · **Depends on** AW-19, VIS-04

[Roadmap](../ROADMAP.md) · [Delivery status and shared rules](README.md)

## Why

Geometry checks catch collisions but do not tell a presenter whether the audience can read a label at fit-to-screen size.

This spec defines the presentable threshold in the [product direction](../ROADMAP.md#product-direction): customer-presentable, readable and technically accurate. It is not a race for visual polish. A diagram that misplaces a boundary, such as showing a private database outside its private group, fails on accuracy even if it looks clean.

## Scope

Extend AW-19 diagnostics for full and selected views. Publish a Microsoft diagram style guide and synthetic reference images. Begin with a 1440 × 900 viewport and a 1280 × 720 presentation frame.

## Design

Use the actual fitted SVG transform to measure text in CSS pixels. Start with a configurable 12 px advisory minimum. Report clipping, label overlap, connector intrusion, icon-to-box proportion and inconsistent sizing among equivalent service shapes. Record viewport, scale, rule, severity, measured value and affected IDs. Mark unmeasurable content as unknown.

Cover standalone icons, restrained boundaries, spacing and captions in the guide. Show focus links and suggested adjustments in Studio. Distinguish line crossings from label collisions. Use the same geometry for MCP checks where available. Leave pinned positions and authored styles intact.

## Files

Extend `src/core/layout-check.mjs`, `src/editor/diagram-checks.js`, `check_layout`, `test/layout-check.test.mjs` and `scripts/browser-drag.mjs`. Add examples to `docs/AGENT_GUIDE.md`.

## Acceptance

1. A synthetic client, API and SQL fixture reproduces a caption crossing. Its corrected version clears the warning at both reference sizes.
2. A fitted label just below the configured threshold is reported with its node ID. Equality passes. Hidden groups do not contribute false positives.
3. Check an oversized box with a tiny icon and a deliberate container. Only the service shape triggers the proportion rule.
4. Compare SVG and browser measurements within a documented tolerance. Checking leaves source, graph IDs and pins unchanged.

## Out of scope

Automatic restyling, a new layout engine and guarantees of accessibility from geometry alone.
