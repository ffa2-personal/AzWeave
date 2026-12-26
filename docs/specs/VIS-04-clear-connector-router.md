# VIS-04 Clear connector router

**Priority** P0 · **Size** L · **Depends on** VIS-02 collision checks, AW-19 `check_layout`

## Why

On a large architecture, the layout engines draw lines through boxes, group titles and captions. **Improve connectors** (VIS-02) patches one straight span at a time and leaves most conflicts in place. A reader should be able to follow every line and read every name without guessing.

Two lines crossing each other is acceptable. A crossing at a right angle, away from a caption, stays readable, and many architectures cannot be drawn without one.

## Evidence

A spike on branch `spike/connector-router` (`scripts/spike/run.mjs`) routed three synthetic diagrams on the boxes ELK had placed. Counts are from `collisions()`.

| Diagram | ELK as drawn | ELK + Improve | Spike router | Left over |
| --- | --- | --- | --- | --- |
| Nested chain, 45 shapes, 42 lines | 62 | 58 | 39 | Crossings only |
| Landing zone, 44 shapes, 55 lines | 61 | 58 | 30 | Crossings only |
| Data platform, 25 shapes, 26 lines | 15 | 15 | 6 | Crossings only |

Lines near a name, overlapping captions, captions over boxes and lines through boxes all reached zero, and every caption found a clear place. The spike took 0.2 to 1.5 seconds per diagram on a uniform 12-unit grid, which is too slow. Its fixtures had no line through a box before routing, so that case needs its own fixture here.

## Scope

A router that owns every connector path and caption position in a drawing. It keeps the boxes where the layout engine or the author put them. It is on by default for `.azweave` files and opt-in for `.d2` files.

## Design

1. **Rules, in order.** A line never passes through a box it does not connect, a group title or another caption. Two lines never run along the same track. A caption sits on its own line, clear of everything else. Crossings are allowed: they cost a little, must be at right angles, and must not fall on a bend or under a caption. After these, prefer fewer bends, then shorter lines.
2. **Search.** Route at right angles through free space with a shortest-path search that carries direction, so bends have a cost. Start with the shortest connectors, breaking ties by ID. The second pass revisits missing paths, tight clearances, relaxed routes and captions that did not fit. A straight crossing alone needs no further search.

   **As built: bounded work.** A file shares 3,000,000 search steps across all boards. With child boards, the base receives up to half; each child gets the remaining steps divided by the number of boards still to route. Scenarios and steps reuse parent paths when the endpoints and caption dimensions match and the path and caption still clear nearby shapes and titles. A drag gets 250,000 steps. Each strict search stops after 100,000 steps. The limits count deterministic search work, including retries and caption candidates. Compilation, grid construction and rendering take additional time. A grid over 1,000,000 intersections skips new searches. As the budget tightens, the first pass favours quicker paths and the second may skip refinements. Unfinished lines remain visible and are reported.
3. **Free space.** Do not use a uniform grid. Build tracks from box edges plus clearance and from evenly spaced lanes in the gaps between boxes, so cost follows the number of shapes and not the canvas area.
4. **Ends.** A line leaves and enters a box at a right angle. Spread several lines over a side with a minimum gap so arrowheads do not stack. Honor `# @ports` sides. Support self-loops, parallel and reverse connectors, a group as an endpoint, and a connector between a group and something inside it.

   **As built.** Line ends spread from the middle of a side, at least 12 units apart. If a new end cannot fit, the router tries reassigning neighbouring ends. It aims for 6 units of clearance from other boxes. After other connections are placed, loops wrap available corners and extend outwards while there is room for both ends. Excess lines and loops keep their original routes. Scenarios and steps inherit `# @ports` from their parent. A layer starts afresh even if a connection has the same ID.

   **Shapes (bundled `@d2lang/d2` 0.4.0, by drawing each one).** D2 does not trim supplied routes to the outline. Rectangles, squares, code, text and images take lines along each side. Ovals, circles and diamonds take them on the computed outline. Other shapes have more limited attachment points, recorded in `sidesOf`. For example, person shapes accept the top midpoint, the bottom edge and, because the title under the figure can close that edge, the middle half of the left and right sides, where a line ends on the drawn figure; hexagons accept the middle half of the top and bottom edges and the left and right midpoints. D2 handles connectors to tables, classes and sequence members; these are listed in `routing.left` and separately in `check_layout` notes.
5. **Groups.** A line may cross a group border, at a right angle. It pays a small cost to pass through a group that holds neither end, and a larger one to run along a border.

   **As built.** A span parallel to a border pays three times its length within 16 units of it and seven times within 6, and each border gets a track 22 units to either side, so a line keeps a visible gap wherever a track that far out is free. Where boxes leave no such track the line still runs, nearer the border.

   **Titles (bundled `@d2lang/d2` 0.4.0, by experiment).** The layout engine chooses where a title goes, so the router reads each shape's `labelPosition`, `labelWidth` and `labelHeight`. ELK and Dagre use top-centre; TALA also uses corners, the bottom and the outside of the top edge. D2 draws the label box 5 units inside the edge or corner an `INSIDE_` position names; an `OUTSIDE_` one sits 5 units beyond the edge and 5 in from the corner, except `OUTSIDE_TOP_LEFT`, which starts 5 units left of the box; a `BORDER_` one is centred on the edge. All 33 positions are tested against the drawn text. A group's title is always kept clear, and a leaf's when it is outside or on the border. Not covered: a title inside a container that is not a rectangle, where D2 uses the shape's inner box.
6. **Captions.** Reserve a caption's place while routing, so later lines keep off it. Prefer a horizontal span near the middle of the line. If no span is long enough, lengthen the route to make one before giving up.
7. **When no clear path exists.** Keep the engine's own route for that connector, leave it visible and report it. Never hide a line or a caption to reach zero.

   **As built.** Each routed board reports `unrouted`, `reasons`, `left`, `close`, `relaxed`, `missed`, `hurried`, `work`, `spent` and `reused`. Explore lists fallback connections separately from conflicts. The manual fallback honours moved endpoints and fixed sides. Its obstacle search uses the remaining board budget. When exhausted, only the two endpoints are considered, so a fallback can cross other shapes. In Dagre it clears `isCurve` on the replacement polyline, including for engine-mode `.d2` files that previously failed to render. D2 draws sequence diagrams.
8. **Applying the result.** Route in `src/core/d2-engine.mjs` after layout and manual positions, and set each connection's `route` before `engine.render`, as manual mode already does. Route layers, scenarios and steps the same way, one board at a time, so a story does not switch drawing style between steps. `check_layout` still measures the base board only. The same drawing then reaches Preview, Explore, exports and MCP `render_diagram`. The implementer must confirm how D2 places a caption on a supplied route (`labelPosition` and `labelPercentage`) and record the answer here before building item 6.
   **Finding (bundled `@d2lang/d2` 0.4.0, by experiment).** D2 does place a caption where the router wants it. With `labelPosition: "UNLOCKED_MIDDLE"`, the renderer centres the caption on the point at `labelPercentage` (0 to 1) of the supplied route's length, measured along the points as given, before corners are rounded. The top-left corner is rounded to a whole unit, so the centre can be half a unit off. `INSIDE_MIDDLE_CENTER`, the default, always uses the midpoint and ignores `labelPercentage`; `UNLOCKED_TOP` and `UNLOCKED_BOTTOM` offset the caption to one side of the line; shape positions such as `INSIDE_TOP_LEFT` are rejected for a connection. The drawn wash is `labelWidth + 10` by `labelHeight + 4`. A connection that Dagre marked `isCurve` must have `isCurve` cleared, or the renderer rejects a route that is not 1 + 3n points. The router therefore reserves a box of the wash size on a span, and the engine sets `UNLOCKED_MIDDLE`, the percentage and `isCurve: false`.
9. **Choice.** `.azweave` files use the router unless the source says `# @routing engine`. `.d2` files use it only with `# @routing clear`; without that line nothing changes for them. The editor offers the choice beside the layout choice. With it on, manual mode uses this router in place of the per-connector `route()`, and **Improve connectors** is hidden because it has nothing to add. TALA, ELK and Dagre placements are all supported; a stored TALA layout includes its routes.
10. **Dragging.** While a box moves, reroute only its attached connectors. A simple path keeps a line attached if the drag budget runs out; this path may cross obstacles. On release, reroute everything.
11. **Reporting.** `render_diagram` and `check_layout` use the same base allocation as Preview and report how many boards they skipped in `warnings` and `notes` respectively. `check_layout` and Explore count straight crossings separately from conflicts. A crossing on a bend or under a caption remains a conflict.

## Files

- New `src/core/connector-router.mjs`; `src/core/d2-engine.mjs`, `src/core/routing.mjs`, `src/core/d2-source.mjs`.
- `src/core/collisions.mjs`, `src/core/layout-check.mjs`, `src/editor/diagram-checks.js`, `src/editor/explorer.js` for item 11. The kind strings stay as they are.
- `src/editor/d2-view.js`, `src/editor/visual.js`, `src/editor/app.js`, `public/index.html`.
- `docs/AGENT_GUIDE.md`, `docs/MCP.md`, `docs/D2.md`, `docs/AZWEAVE.md`, `README.md`, `CHANGELOG.md`; MCP integration tests for the `check_layout` change.
- Unit tests for the router; `scripts/browser-drag.mjs` for real text sizes, drag and exports. Move the three spike fixtures into the tests.

## Acceptance

- On the three spike fixtures and the shared `Nested.d2` fixture, with ELK and with Dagre: no line through an unconnected box, no line near a title or caption, no overlapping captions, no shared route. Every connector is routed and every caption is on its line.
- On a new fixture where ELK or Dagre draws a line through a box, the router clears it.
- On a fixture with no free path, the connector keeps its engine route and `check_layout` names it.
- Every endpoint, arrowhead, caption text and `# @ports` side is unchanged. Boxes do not move. The source changes only by a `# @routing` line the author chooses.
- Identical input gives identical paths across runs and platforms.
- A `.d2` file without `# @routing clear`, and any file with `# @routing engine`, renders byte-identically to today.
- An existing `.azweave` file renders with the router and its source is unchanged. The changelog says that `.azweave` drawings change and how to turn it off.
- A diagram with steps or scenarios is routed on every board.
- Routing adds under 250 ms to a first preview of the shared fixture on the reference machine. Dragging passes the [shared performance tests](README.md#large-diagram-performance-tests).
- Exported SVG and PNG, and MCP `render_diagram`, match Preview.
- `check_layout` reports crossings separately from conflicts, and the agent guide says so.

## Out of scope

Moving or resizing boxes, a placement engine, curved routes, sequence diagrams, and making the router the default for `.d2` files. Decide that after one release of use on real diagrams.

