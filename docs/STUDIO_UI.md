# Studio interface guide

[Install Studio and verify your first save](INSTALL.md) · [Run a workshop](WORKSHOP.md) · [Connect an assistant](MCP.md#connect)

## Working in Studio

**The primary user is a Microsoft Azure Solution Engineer in vendor presales.** Start from a blank diagram, a saved file or an assistant draft. Use the same editor to refine the design and explain a recommendation to a customer or partner. Approval and engineering handoff are optional.

- Choose the diagram name to switch files. Use the Studio menu for Settings, Requirements and Home. **Ctrl+K** finds tools by name.
- Keep the same tab open for undo and redo. Finish dialog edits and save story edits before leaving. Press Escape in a block width field to cancel a pending width.
- Findings opens with **Ask the customer first**: the question, why it matters and how many items remain. The list follows the same order as `priorities` in MCP's `review_design`. Settled items move to the end. Run `node scripts/parity/run.mjs priorities` to check it.
- When continuing an MCP sketch, use Review to check outstanding findings and proposed choices with the customer. A clean layout does not resolve open questions. The temporary dependency map, proposed assumptions and interview answers stay in the conversation unless explicitly recorded in the design.
- Review and Workshop keep unsubmitted answers for the current session. Save the answer before changing diagrams or reloading. Saving an answer alone does not record an agreement.
- If an assistant changes the source while you edit, **Decide later** keeps your edits local. Use **Ctrl+S** to reopen the choices. On a Mac, use **Cmd** in place of **Ctrl**. Check **Saved locally** before closing the tab.
- **Diagram saved · Requirements unsaved** means your edits to the companion are still in this tab. Choose **Review → Requirements → Download companion**. Check the latest JSON in your downloads before leaving. After reopening, choose **Select companion file** and select that copy.
- In Workshop, **Add a question** starts at **Whole diagram**. To attach it to a component or connection, use **Ask about this** or choose **Linked to**.
- Draft workload targets are provisional. Enter a value such as `3s` in **Edit targets**. Record the conditions in a proposed decision or an open question such as “Can the two pilot regions meet 3s at 25 concurrent users?” A slide caption alone stays outside the engineering contract. Check the actual files before sharing.

To draw manually, use **Design → Insert** to create shapes, services, Markdown, code and notes. Edit a block in the inspector. **Link explanation** draws a dotted association. Choose a regular arrow for a runtime connection. Use **Views → Back to Design** to return to the editor. **Review** collects questions and checks, **Workshop** supports discussion, the arrow beside **Present** opens the story editor, and **Deliver** prepares customer packages and engineering handoff.

## Moving around the canvas

Scroll to pan, or hold **Shift** to pan sideways with a mouse wheel. Pinch on a trackpad, or hold **Ctrl** (**Cmd** on a Mac) and scroll, to zoom at the pointer. If you prefer the wheel to zoom, choose **Settings → Zoom with the mouse wheel instead of panning**.

When an assistant or another tool saves the open file, Studio loads the change without moving your view. Zoom and selection stay as they were, and **Undo** restores the previous version.

## Opening boards

When a design has layers, scenarios or steps, **Views** shows a page list with the base drawing and every board. Boards are read-only pages with the same zoom controls. Drag or scroll to pan, and pinch or hold **Ctrl** and scroll to zoom. With the drawing focused, press **+**, **−** or **0** to zoom or fit. **Export** saves the open page.

A shape with a link such as `link: layers.details` has a link icon that opens the board. For a linked connection, select it and choose **Open board** in the inspector. On a board, select the linked shape itself. **Back to…** returns to the page you came from, and **Back to Design** returns to the editor.

## Zooming while presenting

In **Present**, pinch or hold **Ctrl** and scroll to zoom at the pointer, then drag or scroll to pan. You can also press **+** and **−**, pan with **Shift** and the arrow keys, and press **0** to fit the scene again. Plain arrow keys always change scene, and each scene starts fitted. The zoom controls disappear while the pointer is still.

An exported HTML presentation contains no scripts, so it can't zoom at the pointer. Select **Actual size** and scroll, or use the browser's own zoom. **Actual size** stays on when you change slide.

## Keeping a manual layout

TALA arranges a diagram when Studio first shows it, when you choose **Reapply layout**, when you change the layout engine, when **Grid layout** or a new `direction`, grid or `near` changes how shapes are arranged, and when steps are put in swimlanes or taken out of them. Every other edit, in the canvas, the inspector, Code or by an assistant, is drawn on the arrangement already on screen, so the drawing updates in under a second even with dozens of services.

The first time you drag a component, Studio pins every component where it is drawn. Adding a block or a service, editing a label in the inspector or resizing a component does the same. An edit in Code pins nothing: components already drawn stay where they were, and the source keeps no positions.

- A service dropped from the palette goes where you drop it. One added from **Insert** or the catalog, or a block inserted from the menu, goes to the right of the drawing. A component added in Code goes below the members of its group, or to the right of the drawing, and a new group fits the components added to it.
- A new component takes the size TALA gives it, with a service's label below its icon. Groups stay as drawn, and a group that gains or loses a member fits its members again.
- A new connection is routed between the components where they are. TALA would also move some labels; Studio leaves them.
- A relabelled, resized or restyled component, or one with a new icon or shape, keeps its top-left corner and takes the size TALA gives it. It may overlap its neighbours: nothing moves to make room. Its group fits its members again.
- A renamed ID, from `rename_node` or in Code, keeps the shape and connections it had.
- A component moved into another group with **Groups** keeps its size and goes just below that group, which grows to hold it. The group it left fits its other members again. The same holds for a move in Code, where a whole group moved into another keeps its members where they are.

Pages, swimlanes and sequences keep their layout the same way:

- Every layer, scenario and step keeps its own arrangement. An edit on the base page shows on each scenario and step where that page drew it. A new scenario starts from its parent's arrangement, and a new step from the step before it. A new layer starts empty, so TALA arranges the file once when it first has content.
- Swimlanes place steps by lane and order, and a sequence follows D2's sequence rules. Neither needs TALA after an edit, and the drawing is the same as TALA's.
- A sequence inside a larger diagram stays where it is as one box, and its messages are redrawn inside it.
- On a page nobody has dragged, a connector keeps the path TALA drew unless one of its ends changed.

A source that has little in common with the drawing on screen, such as another diagram pasted into Code, is arranged by TALA as a new diagram.

To arrange the whole diagram again, open **More design tools** and choose **Reapply layout**. It appears once you have pinned positions, or when edits were drawn on an earlier arrangement. Studio says how many positions it will discard and asks first. Connection points, routing and sizes stay, and one **Undo** brings your positions back. Without pins the source does not change. Unlock locked components first.

## Resizing a component or group

Select a component and drag one of its corners, or enter **Width** and **Height** under **Size** in the inspector and press **Enter**. **Reset size** returns to automatic sizing. One Undo reverses a resize.

- Other components stay where they are, and connections reroute. Like a move, a resize fixes the positions in the drawing.
- A component keeps room for its label and icon. The inspector gives the smallest size when a value is too small.
- A group starts at its first member, so it has one handle, at the bottom right. It always has room for its members.
- Circles and squares keep equal sides. Text, notes and code blocks have a width only, under **Content**.
- Unlock a locked component first. Swimlanes set their own sizes.

## Searching the code

Press **Ctrl+F** (**Cmd+F** on a Mac) in the code editor to search the whole file. **Enter** finds the next match and **Shift+Enter** the previous one. **Escape** closes the search and returns to the code. You can also replace text, and Undo reverses it.

## Removing a service

Select one or more services and press **Delete** (or **Backspace**), or choose **Delete** under **Actions** in **More design tools**. Studio removes their connections too, keeps everything else in place and says what changed. One **Undo** restores all of it. Saved views and scenes drop the removed service. Attached documentation is kept and marked as missing its node, so you can point it at another service.

Studio stops and names the reason when removal would lose more than the drawing:

- A question, decision, journey, objective, scenario or step refers to the service. Change that link first.
- The service is locked, or a saved view or scene would be left empty.
- The item is a group. Remove its contents first.
- The code uses quoted names or chained connections such as `a -> b -> c`. Edit it in Code.

## Removing a connection

Select an arrow and press **Delete** (or **Backspace**). Both services stay where they are, and one **Undo** restores the arrow with its label and properties. Other arrows between the same two services keep their own style and connection points.

Studio stops and names the reason when a question or decision is linked to the connection and no other arrow joins the same two services in that direction. It does the same when a journey or objective uses its operation, when a scenario or step refers to it, or when it is part of a chain such as `a -> b -> c`. In a flowchart, remove connections in Code.

## Undoing in Review

**Ctrl+Z** and **Ctrl+Shift+Z** (**Cmd** on a Mac) undo and redo edits made since you opened Review. Inside a text field they undo your typing instead. After **Drop**, choose **Undo** in the message to restore the question. Earlier canvas edits are under **Undo** in Design, where you can see what changes.

**Enter** submits a one-line field in the short forms, such as **Add question**. In a longer field, use **Ctrl+Enter**.

## Editing a connection label

A connection is selected as soon as you draw it, so **F2** names it straight away.

In Design, select an arrow and choose **Edit connection label** in the inspector. You can also double-click the caption or press **F2** with the arrow selected and keyboard shortcuts enabled. **Enter** saves, **Shift+Enter** inserts a line break and **Escape** cancels. To remove the caption, choose **Clear label** and then **Save label**.

For example, rename the Orders API arrow from **TDS** to **Write order**. Its protocol stays **TDS**. Use the sequence editor for sequence messages. Use Code for rich captions or declarations that share one label across several arrows.

## Opening designs created by an assistant

Studio opens D2 and AzWeave. Saved views preserve Markdown formatting, code indentation and sticky notes. In **Orders platform**, open **Views** and select **Order intake** in the acceptance sample. The brief should show a heading and a dotted link to the API. The database stays outside the view.

Select a standalone Markdown or code block and use **Edit label** to change its content. Dotted purple links on the base canvas explain a component and move with it. The normal connection tool still draws an architecture arrow. A saved view shows the dotted link when both items are visible. Hiding a block or folding its target into a group hides the link. A presentation dims the link with an unfocused item and removes it when an endpoint is hidden. Scenarios and steps inherit links. Independent layers start separately. Mermaid omits the dotted links and displays a warning.

To share just one perspective, export that view as SVG or PNG. An interactive offline viewer lets the recipient reveal the entire base diagram. Keep private notes in attached documentation. **Deliver → Packages → Editable source** keeps scene captions and source comments and clears presenter notes in the copy. **Export → Source** preserves the full original, including presenter notes. Review comments, captions and visible content before sharing either file. For an `.azweave` design, the **Export** dialog states how many decisions, questions and assumptions **Mermaid** and **Compiled D2** leave out, and that compiled D2 keeps source comments and presenter notes. Share the `.azweave` file, the design summary or the contract when the recipient needs those records. A D2 diagram has no records, so its dialog shows no such line.

For a compatible D2 diagram, choose **Enable Workshop** and review the proposed copy before creating it. Open the separate AzWeave file to save questions and decisions. A copy keeps inline comments and speaker notes. Attached documentation stays with the original D2. Saved questions can be included in the recap. In the proposal form, choose which lines should become public open questions. Only selected lines are retained. The [shared integration](specs/Studio-integration.md) supports this selection through the proposal API and MCP.

## Edit without dragging

In **Design**, open **Toggle inspector** if the panel is hidden. In a flowchart, use **Selected item** to find a step and change its lane. In a sequence, choose a participant to change its position or choose a message to edit that exchange. For worked examples, see [Mortgage intake](../README.md#draw-a-flowchart) and [User login](../README.md#draw-a-sequence).

Use **Settings** to turn off single-key shortcuts. **Ctrl+K** still opens quick find. In Code, press **Escape** and then **Tab** to move out of the editor. In Split, focus the divider and use the left and right arrows to adjust the width. In Views, choose **Fit view** to follow changes in canvas size. Manual zoom stays in effect across resizes until you fit again.

In **More design tools**, open the icon palette or Microsoft icons. Tab into the results once, then use the arrow keys to browse, **Home** or **End** to jump, and **Enter** to choose. In the palette, **Escape** clears an active search first. Press it again to close the palette.

On narrow screens, opening the inspector moves focus to **Hide inspector**. Press **Escape** there to return to the inspector toggle. In Present, **Start presentation** confines keyboard navigation to the player. **Escape** returns to the story editor and hides presenter notes.

## Visual editing tools

The [visual designers](../README.md#design-tables-classes-and-layouts) work in both source formats. Open **More design tools** or find an editor by name with **Ctrl+K**. Use **Tab** to move between fields, **Enter** to activate the focused button and **Escape** to cancel. Return to Design to undo or redo a saved edit.

- Tables and classes support top-level declarations with simple identifiers, individual SQL constraints and direct relationships. Use Code for custom declarations and complex relationship syntax.
- Shared styles use D2 classes. Local overrides survive updates. The preview checks text and fill contrast for explicit hex colors. Use Code to change existing class assignments or custom selectors.
- Grid layout preserves the order of explicitly declared sibling items in one scope. Pinned positions block an overlapping grid. Remove the grid to return to automatic layout.
- In Views, a named selection uses stable IDs. A rule also includes future matches. Review missing components before updating. View filters control presentation and do not restrict access to the source.
- The board editor handles top-level scenarios, layers and steps. Use Code for nested boards. Later steps depend on earlier steps, so remove them in reverse order. Review linked scenes before deleting a board.

## Shared visual and interaction rules

Use the [Studio styles](../public/studio.css) and [control helpers](../src/editor/studio-controls.js) for new controls. Keep diagram-specific rules in the feature stylesheet.

| Area | Standard |
| --- | --- |
| Typography | Use Inter with system fallbacks for the interface and Mono for source and identifiers. Left-align labels and values. Allow names and validation messages to wrap. |
| Panels and controls | Use `--panel-padding` (18px) and `--panel-radius` (12px) for standard panels. Use `--control-height` (36px), `--control-radius` (7px) and `--control-border` for form fields. Keep compact actions large enough for touch. |
| State | Use `--ink` for content and `--muted` for secondary text. Use `--accent` and `--selected` with an outline, checkmark or text for selection. Distinguish focus with a visible `--focus` outline. Describe errors in words next to the relevant field. |
| Input | Prefer native buttons and form fields. Give fields persistent labels. Keep accessible names when compact layouts hide button text. Expose pressed, expanded and disabled states. Pair drag gestures with keyboard-operable controls. |
| Focus | Keep controls in reading order. When a panel closes or rerenders, move focus to its trigger or the corresponding updated control. Keep modal focus inside the dialog and support Escape to cancel. |
| Reflow | Center the drawing and leave clearance for floating tools. At 800px and below, use the inspector overlay and stack the Views outline. At 640px and below, compact the navigation and tool labels. Fit forms to their container and keep overflow local to long toolbars, source or the drawing. |

## Verification

Run `npm run build`, `npm test` and `npm run test:browser` with an isolated `AZWEAVE_DIR`. The [browser runner](../scripts/browser-drag.mjs) uses a temporary library. Run `npm run test:parity` for the [workflow, export and rollback checks](specs/Studio-integration.md#phase-11b).

| Walkthrough | What to check |
| --- | --- |
| [Session continuity](../scripts/browser-continuity.mjs) | Check legacy bookmarks and preferences, pending and failed saves, undo, redo, conflicts, drafts, story protection and Markdown edits. |
| [Flowcharts](../scripts/browser-flowchart.mjs) and [lanes](../scripts/browser-lanes.mjs) | Create decisions, move steps, check handoffs, undo, reload and inspect exported SVG and PNG in both directions. |
| [Sequences](../scripts/browser-sequence.mjs) | Reorder participants, edit repeated messages, follow both guarded outcomes, undo and reload. |
| [Keyboard and dialogs](../scripts/browser-accessibility.mjs) | Check control names, focus return, menu navigation, shortcut preferences, split resizing, both icon grids and mobile export. At 320px, open the workshop, navigate the inspector and play a story. Verify that browsing the palette leaves node positions intact. |
| [Journeys](../scripts/browser-journeys.mjs) and [documentation](../scripts/browser-documentation.mjs) | Follow ordered steps to their connections, check validation and undo, and verify note previews and selected downloads. |
| [Objectives](../scripts/browser-objectives.mjs) and [interactions](../scripts/browser-interactions.mjs) | Check scope validation, inline field errors, tabbing from Interaction to Delivery after a preview, and focus on the same operation after tracking a finding. Check a long operation ID at 320px. |
| [Intent](../scripts/browser-intent.mjs) | Follow an asset to its exact operation. Edit access, simulate a failure and check overdue assumptions on an explicit review date. Verify field errors, keyboard focus, undo and dialog reflow at 320px. |
| [Tables and classes](../scripts/browser-designers.mjs), [styles and grids](../scripts/browser-canvas-tools.mjs) | Create relationships, preview edits, preserve overrides, reorder items, undo and inspect exported geometry. |
| [Named views and boards](../scripts/browser-views.mjs) | Reopen views, verify hidden labels are absent from images, link a cumulative step, check playback and cancel deletion. |
| [Visual accessibility](../scripts/browser-visual-a11y.mjs) | Check keyboard focus, reflow and control bounds at 320 and 1360 pixels. Set `AZWEAVE_AXE` to a trusted local axe.min.js to run the additional automated accessibility scan. |
| [Alternatives](../scripts/browser-alternatives.mjs) | Compare two files, check that both drawings load, read the warnings before the findings, add a companion to each side and compare with a D2 file. Check reflow at 390px and confirm that no file changes. |
| [Save conflicts](../scripts/browser-conflict.mjs) and [offline viewer](../scripts/browser-offline.mjs) | Check conflict choices and recovery. Exercise the exported viewer with the editor stopped. |
| [Inspector](../scripts/browser-inspector.mjs) | Fit a wide design and select boxes at both ends. Check that each stays in view and clear of the toolbar at the same zoom, and that decision and question icons differ by status. Check that **Views → Check layout** names board text that is too small to present. |
| [Links](../scripts/browser-links.mjs) | Open a design with a link to a file. Read the warning, then select and drag the shape. Check that a web link still opens in a new tab. |
| [Boards and presenting](../scripts/browser-pages.mjs) | Open boards from the page list, a link icon and the inspector, follow nested links and return. Check that the list is hidden without boards. In Present, zoom, pan and fit with the mouse and keyboard, change scene and open the exported presentation at actual size. |
| [Keyboard editing](../scripts/browser-editing.mjs) | Delete one or several services, or one connection, and undo once. Check locked, linked, grouped and flowchart items, name a new connection, save an answer with Ctrl+Enter, undo it in Review, drop a question and restore it, add a question with Enter and read the question count with invalid code. |
| [Studio workspaces](../scripts/browser-studio.mjs) | Check navigation and overflow from 320px through desktop widths. Resize Explore with both automatic fit and manual zoom. |
| [Large diagrams](../scripts/browser-large-edits.mjs) | Open a 36-service TALA diagram in both formats. Add a service in Code before anything is pinned, then reapply the layout without pins. Time a drag, a Markdown note, a removal, a palette drop, a service from **Insert**, a new connection, a new label, a new size, a move into another group and a move out of one: none waits for TALA, the code edit included. Then edit a file with steps and a layer, a swimlane flow and a sequence in Code: each is drawn on what was shown, and the step shows the new service, and no other component moves. Cancel **Reapply layout**, then confirm it and check that only the positions are removed. |

Before release, repeat the editing tasks with a screen reader and keyboard, check the operating system's high contrast and reduced motion settings, and verify zoom and touch on real devices. Record the browser, assistive technology and any blockers. Automated checks alone cannot establish accessibility conformance. The [live presenter rehearsal](ROADMAP.md#wave-1--discovery-and-guided-workshops) remains a separate release requirement.
