# AW-48 Component and group size

**Size** S · **Status** Implemented for [issue 45](https://github.com/ffa2-personal/AzWeave/issues/45)

## Outcome

People can resize a component or group on the canvas or from the keyboard. An assistant can make the same change. Before this, the only way to resize a component was to write `width` and `height` in Code.

## Behavior

- Studio and MCP use one `size` edit in `src/core/sizing.mjs`. Studio previews it through the same function as `preview_visual_edit`.
- A component's size is standard D2 `width` and `height`, written in its own block when it has one. A group's size stays in `# @canvas`, as before.
- The edit pins every position, as a move does. Nothing else moves, and connection sides in `# @ports` stay.
- ELK draws a box with an icon taller than its declared height. The edit declares a smaller height so that the drawn size is the one asked for.
- A size that is too small for the label, icon or members is refused with the smallest size. A size the component already has is always allowed. Label widths are estimates, as in the layout check.
- Studio wraps the titles of service cards, so they can be narrower than plain D2 boxes. An SVG or PNG rendered by MCP does not wrap a title, and a long one can extend past a narrow card.
- Locked components, swimlanes, quoted IDs and content blocks are refused with the reason.

## Studio and MCP parity

Both can set, move a corner of and reset the same shapes, and get the same source. Handles are only on the canvas. A group has one handle because its top-left corner follows its members. Search in the code editor is only in Studio: an assistant reads the source itself.

## Acceptance

`test/sizing.test.mjs` covers the edit in all three layout engines. `test/mcp.test.mjs` covers preview, save and conflict. `scripts/browser-resize.mjs` covers dragging, fields, Undo, groups and locks in both formats, and code search.
