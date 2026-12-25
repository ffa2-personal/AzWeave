# AW-19 Visual feedback for assistants: render_diagram and check_layout

**Priority** P0 · **Size** M · **Depends on** VIS-02 (collision checks, owned by the visual track). **Coordinate before starting.**

## Why

`docs/ROADMAP.md` records the failure: Claude's first API → SQL diagram compiled correctly, but a connector crossed its label and small icons sat in large boxes. Assistants can't fix what they can't see. Multimodal clients can review an image; every client can act on structured collision data.

## Scope

- `render_diagram {name? | text?, format?, scale?}`: read-only. Returns MCP **image content** (PNG, max 1600 px on the long side) plus `structuredContent` with `width`, `height` and the shape/edge inventory. SVG rendering already exists in `runD2`. Rasterize locally: reuse the editor's PNG export path if it can run in Node, otherwise return SVG as an embedded resource and document that PNG needs the editor.
- `check_layout {name? | text?, format?}`: read-only. Returns `issues` such as `label-crossed`, `edge-through-node`, `overlap`, `oversized-container` and `tiny-icon`, each with shape or edge IDs and a suggested fix (`direction`, `near`, grouping, label shortening). **Reuse the collision module from VIS-02** (`src/core/collisions.mjs` in the visual track) rather than writing a second one.
- Prompt `polish_diagram {name}`: render, check, fix one issue at a time with `set_field`, `rename_node` or `update_diagram`, re-check, and stop when no issues remain or after three rounds.

## PNG output

`render_diagram` returns SVG by default and PNG with `output: "png"`. The MCP server draws PNGs with `@resvg/resvg-wasm`, one package for every platform, in `src/server/png.mjs`. The fonts D2 embeds have no family name, so the server adds it before drawing.

**Platform exception:** Studio exports PNG through the browser, which can use fonts installed on the computer. The MCP server cannot, so it names the labels whose characters are missing. Both start from the same SVG.

## Acceptance

1. The ROADMAP acceptance example (client → API over HTTPS → Azure SQL) renders, and `check_layout` reports the crossed label on the synthetic fixture that reproduces it.
2. After applying the suggested fix, `check_layout` reports no issues for that fixture.
3. Both tools are available read-only, never write, and render offline.

## Out of scope

Automatic fixing inside the tools. Fixes go through the existing write tools so revisions and review still apply.
