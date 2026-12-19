# AW-30 Architecture lifecycle

**Priority** P1 · **Size** M · **Wave** 2B · **Depends on** AW-06, SDA-03, SDA-10

[Roadmap](../ROADMAP.md) · [Delivery status and shared rules](README.md)

## Why

Several files can describe the same workload. Reviewers need to know which revision was approved and which implementation was compared with it.

## Scope

Introduce a portable, user-selected project manifest for one workload. Track current and proposed sources, reviewed baselines, approved contracts and implementation snapshots per environment.

## Design

Store schema version, stable project ID, artifact IDs, roles, digests, environment and explicit predecessor links. Use logical references only. Resolve against items supplied by the user, never paths embedded in content. Keep the Studio library usable without a manifest.

Show revision history, semantic differences and missing inputs. Verify approvals through SDA-03 and contracts through SDA-08. A current design may be unapproved. A snapshot represents declared or observed implementation separately. Keep previous records immutable. Export a new manifest on explicit action. Provide a read-only MCP report with inline inputs.

## Files

Add `schemas/project-v1.schema.json`, `src/core/project.mjs`, `src/editor/project.js` and `test/project.test.mjs`. Reuse baseline, semantic diff and implementation comparison modules.

## Acceptance

1. Load two proposals with the same title and different digests. Show each independently with the correct predecessor.
2. Edit the approved source. History retains the original approval and labels the new revision unreviewed.
3. Reject cycles and duplicated IDs. Report missing artifacts, wrong environments and mismatched digests without borrowing approval.
4. Reopen the exported manifest with reordered inputs on another machine. History and comparisons agree without absolute paths.

## Out of scope

Hosted project storage, collaboration, Git synchronization and changing source formats.
