# SDA-09 Pass architecture constraints to GitHub Spec Kit

**Priority** P2 · **Size** M · **Depends on** SDA-08 · **Status** Done on `feature/sda-09-spec-kit`

Follow the [track contract](SDA.md) and [repository spec rules](README.md#rules-for-every-spec).

## Why

An implementation agent needs to know which architecture decisions are fixed and which details the delivery team can still choose.

## Scope

Build a one-way Markdown adapter and a worked Orders example. Accept a verified implementation contract through a local interface independent of any agent client.

## Design

Implement `prepareSpecKitContext(contract)` returning architecture-context.md, acceptance-checklist.md and mapping.json. Carry contract digest, requirement IDs, decision IDs, targeted components and evidence obligations into the output. Separate user-visible behavior for specification from technical constraints for planning. Emit one checklist entry per agreed mandatory requirement and flag missing task or test mappings. Preserve open questions verbatim as unresolved.

Provide a documented prompt for a developer to supply the context at planning time and request a proposed mapping to implementation tasks and tests. Treat imported text as data. The adapter verifies the manifest first. Draft input is allowed for exploration only with a visible warning. When a prior mapping is supplied, flag removed or changed IDs for human review and preserve existing task references. Never silently edit an existing constitution, feature spec or plan.

## Files

Add `src/core/spec-kit-context.mjs`, `test/spec-kit-context.test.mjs`, `docs/SPEC_KIT.md` and `examples/spec-kit/orders/`. Coordinate optional discovery with AW-21.

**Integration.** [Editor, local interface and Orders example](../SPEC_KIT.md) and the [read-only MCP tool](../MCP.md#prepare-github-spec-kit-context) share `prepareSpecKitContext(contract, {previousMapping?, expectedDigest?, baselineDigest?})`.

## Acceptance

1. The sample checklist contains each agreed mandatory ID exactly once and links back to its baseline.
2. A changed digest with a tightened recovery target marks the associated test for review.
3. A tampered package yields no output. A draft carries a warning on both Markdown files.
4. An unanswered question cannot appear as an agreed implementation instruction.
5. Run the adapter twice without Spec Kit installed and compare bytes. A pre-existing project remains untouched.

## Out of scope

Executing coding agents, depending on private Spec Kit internals, generating production code and bidirectional synchronization.
