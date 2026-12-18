# SDA-07 Run architecture checks in CI

**Priority** P1 · **Size** M · **Depends on** SDA-04, SDA-05 · **Status** Done on `feature/sda-07-cli-ci`

Follow the [track contract](SDA.md) and [repository spec rules](README.md#rules-for-every-spec).

## Why

A pull request should show which declared requirements a change affects, even when no editor or AI client is running.

## Scope

Provide a local Node command and one sample GitHub Actions workflow using the shared validation code. No running editor, Azure account or AI provider is required.

## Design

Expose `node bin/azweave.mjs check Orders.azweave --spec Orders.spec.json --format json` with optional repeated `--policy`, `--evidence`, `--as-of`, `--baseline` and `--strict`. Reject policy arguments until SDA-06 is available. Resolve only explicit input paths. Emit one report to stdout, human diagnostics to stderr. Support text and JSON. Never modify inputs.

Exit 2 for invalid inputs, compilation or execution errors. Exit 1 for agreed mandatory violations, unresolved policy conflicts and, in strict mode, mandatory unknowns, uncovered mandatory items, blocking questions or missing required evidence. Exit 0 otherwise. Errors take precedence. Show readiness separately from exit status. A default exit 0 with unknowns still reports incomplete review. A baseline requests an AW-06 impact summary and leaves approval unchanged.

Use a disposable library and pinned local dependencies in the example workflow. Run strict checks on synthetic fixtures. Print affected IDs and reasons, omit raw evidence and source text from CI output by default.

## Files

Add `bin/azweave.mjs`, `test/architecture-cli.test.mjs`, `docs/ARCHITECTURE_CI.md` and an example workflow under `examples/ci/`. Document the command in `package.json` scripts.

## Acceptance

1. The same inputs yield identical ordered result IDs and outcomes across CLI, MCP and editor.
2. Public connectivity exits 1. Missing connectivity exits 0 with unknown by default and 1 in strict mode.
3. Malformed JSON and a stale policy digest exit 2, including when other checks fail.
4. JSON stdout parses with no banners. An isolated run creates no changes in the source directory.
5. A layout-only diff identifies no affected requirements.

## Out of scope

Installing branch protections, CI credentials, automatic commits or remote enforcement.
