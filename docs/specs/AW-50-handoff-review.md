# AW-50 handoff review

26 December 2026 | Local AW-50 working tree based on `0d678a5` | Synthetic data

**Keep Studio as the place to inspect and revise the recommendation.** The existing editor handled manual changes and tracked decisions. The highest risk is accepting an edited copy against the wrong customer file. Address that before adding another proposal entry point.

## Local correction after the rehearsal

A failing regression test reproduced the wrong-target risk. The revised comparison names the conflicting files and returns `canSave: false`. The save tool rechecks the origin independently and refuses replacement even with a current revision. Matching origins still work. If the semantic summary is empty but the source differs, a warning requests local inspection without quoting the private text. See [the return tests](../../test/open-link.test.mjs).

The name check applies to a valid origin stamp. A revision supplied for an unstamped file does not prove its filename. Continue reviewing the intended destination explicitly. Private source comments still travel with source.

## Observed before the correction

| Priority | Observation | Recommendation and acceptance check |
| --- | --- | --- |
| P0 | An edited copy from A compared against B with identical starting contents produced a filename warning, `studio-changed` and `canSave: true`. The save replaced B in both formats. A current revision alone did not disambiguate identical originals. | Treat a conflicting origin name as unresolved. Comparison should identify both files and disable replacement. A direct save should also refuse and leave both unchanged. Handle intentional renames separately. |
| P1 | Editing only a source comment produced `studio-changed` with an empty summary, empty change lists and no warnings in both formats. The note mentioned layout and styling but omitted comments. | Before consent, flag changed source outside the summary. Offer a local diff. Keep private comments out of the customer summary. |
| P1 | A matching AzWeave proposal had an assumption, an unanswered question and a requirements companion. Opening its unmodified candidate yielded only name and source. No temporary map, choice, assumption or companion traveled. A source comment marked private traveled verbatim in both formats. | Tell the SE what travels before sharing. Offer to record selected customer-facing questions with existing controls. Confirm that a recorded question survives, and unselected draft notes stay private. Review source comments and presenter notes before distributing a link. |

The last observation is a handoff boundary. Automatically embedding all draft context would expose private working notes. Keep the general review read-only.

### Reproducing the copy checks

Use the local stdio SDK client with a fresh temporary `AZWEAVE_DIR`. Set `AZWEAVE_STUDIO_URL` to a loopback address and request `includeLink: true`. Never publish the link.

1. Create identical A and B files in the temporary folder, first as D2 and then with the AzWeave 0.2 header. Use a comment, two nodes named `a` and `b`, and `a -> b`.
2. Call `open_in_studio` for A. Inspect the fragment with `decodeLink`. Edit one node label and stamp the returned source with A's name and opened revision using `stampCopy`. This simulates a Studio download.
3. Compare against B with `compare_studio_copy`. In the disposable library, call `save_studio_copy` with B's comparison revision and verify B on disk. Repeat against A with only the comment changed and inspect the summary.
4. Change A independently and retry the edited return against A. The stale revision was rejected. A fresh comparison reported `both-changed`, refused replacement even with the latest revision and preserved A's local edit.

For the proposal check, pass an inline v1 companion, the same candidate and an independent map for `a -> b` plus an assumption and one high-priority choice to `propose_design`. Verify that the returned source equals the input, then compare the decoded link with those inputs.

## Existing checks rerun

- `node scripts/parity/run.mjs review studio` passed both isolated headless browser scenarios. Manual insertion, editing, undo and reopen worked. MCP saw Studio's saved answer and decisions. Studio edited an MCP-created question and MCP read back the owner. Both D2 and AzWeave preserved bidirectional edits and rejected stale changes. The D2 walkthrough kept the original intact and did not offer native question records.
- `node --test test/open-link.test.mjs test/workshop.test.mjs` passed 13 checks. Read-only sessions could compare without a save tool. Attached documentation required opt-in. An answer alone did not establish agreement. Reopening a linked question returned the agreed decision to proposed.

## Inspection and limits

[Copy comparison](../../src/core/studio-copy.mjs) now checks both change state and stamped filename. [Studio import](../../src/browser/links.js) records the origin from the incoming name and source. [MCP](../../mcp.mjs) packages source and optionally all resolved attached documentation. No live hosted service, external sharing, real customer, end-to-end assistant conversation or timed presenter rehearsal was involved. The browser scenarios used local Studio. The return probes used generated origin markers.
