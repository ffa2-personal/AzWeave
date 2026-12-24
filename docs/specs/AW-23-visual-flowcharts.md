# AW-23 Visual flowchart designer

**A and B implemented locally** · **Wave** 2A · **Priority** P0 · **Size** M per milestone · **Dependencies** Existing D2 graph editor. B follows A. Independent of [AW-22](AW-22-visual-sequences.md).

## Why

In a mortgage workshop, a seller should be able to ask “Who handles an incomplete application?” and draw the answer immediately. Show the decision, the request for missing documents and the return to review. The resulting file must remain editable in Design and Code without an assistant.

## Scope

### A — Draw and revise a process

- Home → New diagram → Flowchart offers Blank and Mortgage intake. In Design, expose the same palette on existing editable `.azweave` and `.d2` graphs, including converted Mermaid flowcharts. Never infer a mode from a diamond alone. Keep sequence controls separate.
- Offer Start and End (oval), Process (rectangle), Decision (diamond), Document (document) and a connector tool. Show shape names and shortcuts in the palette. Add by drag, click or keyboard. Focus the new label for immediate editing. Escape cancels without creating an object.
- Connect handles or select source and target in a form. From a selected node, allow adding a connected successor. For a decision, suggest editable Yes and No labels. Allow additional named outcomes, merges, retries and cycles. Labels describe conditions without executing them.
- Edit labels inline, change node type, reconnect either endpoint, reverse an edge or insert a step on it. When splitting A → B, retain the condition on A → new and leave new → B unlabelled. Block splitting if annotations cannot be preserved safely. Identify parallel edges independently.
- Preview affected connectors before deleting a node. Cancel by default. Confirm removes only that node and its incident edges. Support undo/redo as one action per gesture. Provide top-to-bottom and left-to-right layout, respecting existing pin/reset behaviour.
- Offer advisory checks for missing start/end, incoming edges to Start, outgoing edges from End, decisions with fewer than two exits, blank or repeated outcome labels and steps unreachable from all starts. Skip reachability if no Start exists. Focus the exact item from a finding. Allow saving drafts. Cycles alone are valid.

### B — Show ownership with swimlanes

- Add a named responsibility lane, rename it and reorder lanes. Use side-by-side lanes for downward flows and stacked lanes for rightward flows. Keep headers visible and distinguish lanes without relying on colour.
- Assign a step by dragging or choosing Move to lane. Preview membership and affected links. Allow cross-lane handoffs and return paths. Preserve branch labels and references when moving steps. Changing lane order must never change process order.
- Removing a populated lane requires choosing another lane or moving steps to the unassigned canvas. Show counts and allow cancellation. Never cascade-delete steps. Ordinary D2 groups remain ordinary groups unless explicitly converted.

## Design

Extend the graph editor and local D2 renderer. Preserve the active source format. [AW-38](AW-38-native-diagrams.md) defaults new flowcharts to `.azweave` with optional `.d2`. Use ordinary shapes, groups and labelled edges. Record distinctions D2 shapes alone cannot express (Start versus End, lane identity and order) in documented, versioned AzWeave comments following existing metadata conventions. Missing metadata leaves generic ovals and groups. Offer explicit role assignment. Run process checks only in the flowchart context.

The [lane layout](../../src/core/swimlanes.mjs) keeps membership in the version 1 `# @flowchart` comment. Its ordered `lanes` array stores objects such as `{"id":"lane_1","name":"Intake","steps":["complete","request"]}`. Steps retain their existing D2 keys. Cross-lane moves change only this comment. Unassigned is a derived lane. The shared renderer places every shape below or to the right of the lane headers, routes the connections and includes lane frames in SVG and PNG exports.

Use a single flat D2 flowchart, with direction down or right. Lane layout takes precedence over manual pin positions until all lanes are removed. Existing D2 groups, nested boards and sequences keep their own layouts. The editor disables incompatible controls in lane mode and blocks moves with unresolved dependencies.

Use stable keys independent of display labels and resolve edge occurrences against the current revision. Patch affected spans only. When reparenting changes a qualified D2 ID, update every affected endpoint, pin and resolvable reference atomically. Block the move and identify the dependency if any reference cannot be safely rewritten. Preserve unrelated source, styling and comments.

Share draft, history and selection across Code and Design. Compile locally and verify topology and roles before applying a visual edit. Keep the last valid preview on errors. For unsupported syntax explain the limitation and offer Code. On revision conflict keep the draft and offer reload or Save a copy. Never rewrite on open or overwrite external edits silently.

Every operation must work by keyboard without dragging. Show focus, announce the selected step and lane, and restore focus after rendering. Keep original Mermaid files read-only. Warn before conversion or export loses roles or lane semantics.

## Files

- Extend Design, New diagram, inspector and history in editor source modules. Share parsing, validation and layout in src/core/. Reuse src/core/interchange.mjs and revision checks in src/server/store.mjs.
- Add a synthetic mortgage starter under examples/ and automated coverage under test/. Update README.md, docs/D2.md, docs/AGENT_GUIDE.md and CHANGELOG.md on delivery. Follow the [shared rules](README.md#rules-for-every-spec).

## Acceptance

The [browser walkthrough](../../scripts/browser-flowchart.mjs) covers A1–A6. The [compiler tests](../../test/flowchart.test.mjs) also check implicit endpoints, reversed arrows, pinned shapes, invalid metadata and unsafe edits. Process editing targets simple top-level steps and individual directed connectors. Use Code for scoped IDs, edge chains and annotations that the visual editor cannot preserve.

The [swimlane walkthrough](../../scripts/browser-lanes.mjs) checks B1–B3, including dragging, keyboard entry, undo, lane order, SVG headers and PNG pixels in both directions. [Swimlane tests](../../test/swimlanes.test.mjs) verify header clearance, preserved dependencies and rejected moves.

| ID | Test | Expected result |
| --- | --- | --- |
| A1 | With MCP disconnected and Code closed, draw Start → Submit → Complete? → Yes → Review → End. Route No to Request documents and back to Submit. | Six nodes and six edges survive save/reopen. Yes and No are edge labels. No cycle warning. |
| A2 | Insert Verify identity on Yes, rename it, undo twice and redo twice. | The condition stays on the edge leaving Complete?. Undo restores the original source and redo restores the split. |
| A3 | Create parallel edges, reconnect one, cancel node deletion, then confirm and undo. | Only the chosen edge changes. Cancel preserves bytes. Undo restores incident edges and labels. |
| A4 | Duplicate an outcome label, check findings, then disconnect Review from the decision. | Each applicable finding focuses its target. Fixing the graph clears findings. Saving remains available throughout. |
| A5 | Repeat A1 by keyboard. Edit a quoted label in Code, then simulate a competing save. | Focus remains visible, Design reflects the literal label and both versions remain recoverable. |
| A6 | Open an ordinary architecture with ovals, a sequence and a v0.1 .azweave file. Convert a Mermaid flowchart separately. | No automatic role assignment or source rewrites. The converted D2 is editable and original Mermaid unchanged. |
| B1 | Assign Submit to Applicant, Complete? and Request documents to Intake, and Review to Underwriting. Move Review to Intake and undo. | All six connections, labels, pins and references resolve before and after reload. Undo restores ownership. |
| B2 | Reorder lanes, switch direction and export SVG and PNG. | Both exports match displayed ownership and order. No node overlaps a header. Cross-lane arrows retain direction. |
| B3 | Cancel lane removal, then move its steps to Unassigned and remove it. Repeat a move with an unresolved dependency. | No step is lost. Unsafe moves leave the entire source unchanged and identify the blocker. |

Use isolated AZWEAVE_DIR fixtures. Run npm run build, npm test and npm run test:browser for each implementation milestone.

## Out of scope

BPMN compliance, workflow execution, simulation, automatic inference of business rules, nested lanes, new MCP tools and .azweave grammar changes. Sequence lifelines and timed message order belong to AW-22.
