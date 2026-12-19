# AW-25 Customer review package

**Priority** P0 · **Size** M · **Wave** 3 · **Depends on** AW-05, SDA-08, AW-24

[Roadmap](../ROADMAP.md) · [Delivery status and shared rules](README.md)

## Why

A recipient needs a coherent review packet for one revision. Separate exports make it easy to combine stale diagrams with newer decisions or expose private notes.

## Scope

Add a local Handoff preview and ZIP download. Default to a static diagram, selected decision and question text, requirement status and evidence gaps. Show a draft label unless approval is verified for the exact inputs.

## Design

Freeze the source revision and selected evaluation inputs. Build an allowlisted Markdown brief, a sanitized static diagram and a manifest with schema version, content digests, evaluation time, included sections and omissions. Present every outgoing file for review. Remove source metadata, local paths, private comments, notes, raw evidence, external image references and active content. Exclude interactive HTML because folded content remains accessible.

Offer an implementation contract only as an explicit attachment after reviewing its complete contents. Recheck approved exports with SDA-08 at export time. Never modify a signed-off artifact to redact it. Omit unsafe attachments. Label filtered summaries as excerpts and preserve blocker counts. A changed revision invalidates the preview. MCP returns the same logical file set read-only.

## Files

Add `src/core/review-package.mjs`, `src/editor/review-package.js` and `test/review-package.test.mjs`. Reuse `summary.mjs`, `implementation-contract.mjs` and AW-24. Document contents in `docs/WORKSHOP.md`.

## Acceptance

1. Unpack a draft offline. Every manifest entry resolves to a unique relative filename with the expected digest. No approved claim appears.
2. Seed private markers in notes, comments, evidence references and SVG metadata. Scan all default entries for leakage and verify the visible selection.
3. Expire evidence or change the source after preview. Approved export stops with a reason and offers a fresh draft preview.
4. A deselected question is absent. The packet still reports omitted items and outstanding blockers. Studio and MCP agree on file contents.

## Out of scope

Email, publishing, encrypted archives and a guarantee that user-selected prose contains no confidential information.
