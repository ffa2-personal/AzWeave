# AW-31 Language compatibility and migration

**Priority** P1 · **Size** L · **Delivery** Preview–5 · **Depends on** AW-01, AW-06, AW-18

[Roadmap](../ROADMAP.md) · [Delivery status and shared rules](README.md)

## Current scope

The [pinned corpus](../../test/conformance/) covers headerless input and 0.1–0.7, including CRLF, comments, classes, boards, parallel edges and collisions. The [shared preview](../../src/core/migration.mjs) compares AzWeave source with a 0.7 header in Studio and read-only MCP. Studio can apply an unchanged-meaning upgrade through its existing save and undo path. Files that cannot compile under the new header require a manual correction. [Phase 8](Studio-integration.md) adds the shared Studio and MCP path for compatible D2 copies. The guided control, grammar and 1.0 tooling remain open.

## Why

New semantic keywords can reinterpret existing D2 children. Authors need to see those changes before choosing a new header.

## Scope

Begin a versioned conformance suite in the next preview. Deliver explicit adoption and migration previews before language 1.0. Follow the [language roadmap](../LANGUAGE_ROADMAP.md).

## Design

Pin representative headerless, v0.1 and v0.2 fixtures to a catalog revision. Store source, expected compiled D2, model, graph IDs and diagnostics. Test catalog updates separately with reviewed differences. Include classes, boards, indexed edges, comments, CRLF and keyword collisions.

For plain D2 adoption create a separate candidate .azweave file. For upgrades run both versions and show text, semantic and topology differences, including changed diagnostics and companion targets. Block unresolved reinterpretations and unsupported versions. Preserve original bytes on cancel. Offer a read-only `migrate_azweave` preview and an explicit Studio save with a revision check.

Before 1.0 publish grammar, schema, compatibility and deprecation rules, completion and hover coverage, and a repeatable conformance command. Gate new syntax on a consumer and a tested migration path.

## Files

Add `test/conformance/`, `test/conformance.test.mjs`, `src/core/migration.mjs` and `test/migration.test.mjs`. Update `src/core/azweave.mjs`, schemas, Studio, MCP and language documentation as versions land.

## Acceptance

1. Run the pinned corpus in CI. A changed model or lost shape fails with the fixture name and field difference.
2. Upgrade a v0.1 drawing with a child named decisions. Show the collision and prevent silent conversion.
3. Adopt D2 into a separate file and preserve the original diagram and metadata. Repeating a successful upgrade yields an empty diff.
4. Read-only preview, cancel and stale revision never overwrite the source. A changed external target is listed for review.

## Out of scope

Automatic upgrades on open, automatic companion rewrites and committing to exploratory syntax.
