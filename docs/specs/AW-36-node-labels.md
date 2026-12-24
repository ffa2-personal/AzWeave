# AW-36 — Visible rich node labels

**Wave 2A · P0 · Implemented locally** · [Roadmap](../ROADMAP.md) · [MCP](../MCP.md#rich-node-labels)

## User outcome

Select an ordinary node, write formatted notes or a code sample and see the content on the diagram. A collaborator can read or change the same label through MCP. Use existing D2 label syntax in both source formats. Longer attached notes are tracked in [LANG-09](../language/proposals.md#lang-09--attached-documentation).

## Acceptance

- Studio offers Text, Markdown and Code, a formatting toolbar, language selection and a sanitized preview. Save is one undo step. Cancel discards the draft.
- MCP exposes `get_node_label` in all sessions and `set_node_label` and `remove_node_label` only in writable sessions. Reject unknown IDs and stale revisions.
- Preserve comments, icons, connections, unrelated node labels and model properties. Size the D2 delimiter to accommodate pipes. Clear with an explicit empty label.
- Recompile before accepting a change. Reject edits that cannot round-trip. Keep unsupported shapes and complex overrides editable through Code.
- Verify both formats in [browser tests](../../scripts/browser-labels.mjs) and [MCP integration tests](../../test/mcp.test.mjs).
