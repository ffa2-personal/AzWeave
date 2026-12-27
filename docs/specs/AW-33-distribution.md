# AW-33 Installation and upgrades

**Priority** P2 · **Size** M · **Wave** 5 · **Depends on** AW-21

[Roadmap](../ROADMAP.md) · [Delivery status and shared rules](README.md)

## Why

A user installing a release needs to know which prerequisites are missing and how to return to a working version without risking their library.

## Scope

Provide a local diagnostic command, clean-install walkthrough and side-by-side upgrade and rollback procedure for supported release platforms. Build on [publishing](../PUBLISHING.md).

## Design

Report application and Node versions, required build artifacts, local renderer availability, optional tools, plugin compatibility and read-only MCP startup. Distinguish missing required dependencies from optional capabilities. Report actionable repairs without exposing private paths, tokens or library contents. Provide human and JSON output with stable check IDs and documented exit codes.

Explain first-build network requirements separately from offline use. Verify release assets against published integrity information when supplied. Stage a new release beside the old one. Smoke-test with a disposable library, stop old writers before switching and retain the previous installation. Document configuration and lock changes and how to switch back without rewriting diagrams.

## Files

Add `scripts/doctor.mjs` and `test/doctor.test.mjs`. Update `package.json`, `docs/INSTALL.md`, `docs/PUBLISHING.md` and CI release smoke tests.

## Acceptance

1. A clean supported install builds, opens a synthetic diagram, exports an offline viewer and lists only read-only tools in a read-only session.
2. Missing required assets return nonzero with a repair step. Missing an optional renderer does not fail the core check.
3. Simulate a failed upgrade and rollback using two isolated installs. Source bytes, companion and baseline digests remain unchanged.
4. Run diagnostics offline with sentinel paths and credentials. Neither output format contains the sentinels or requires network access.

## Delivered early

A per-user [Windows installer](../INSTALL.md#windows-installer) for Studio, built by `scripts/build-windows.mjs` and checked by `scripts/check-windows-installer.mjs`. It asks for no administrator rights and does not update itself. The diagnostic command and the rollback procedure above remain open.

## Out of scope

Automatic updates, privileged installers, hosted accounts and background telemetry.
