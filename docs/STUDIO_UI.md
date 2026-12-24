# Studio interface guide

## Switching safely

Classic Studio opens first. Choose **Try new Studio** in the top bar, or open **Settings** to switch. In the new Studio, choose **Return to Classic Studio** in the footer or the **⋯ Studio menu**. The menu is available on narrow screens too. Use these controls in the **same tab** to keep your diagram, Code or Split view, pending saves and undo history.

- **Settings → Remember my preference** starts off. Turn it on to remember the current interface and subsequent choices in this browser for this Studio address. Turn it off to restore the Classic default for the next ordinary launch.
- Finish editing any open dialog first. Save story edits before switching. To cancel a pending block width, press Escape in the width field.
- An unsubmitted Review answer follows the question when switching. Exit Workshop and reopen its Questions or Discussion step to pick up a Workshop answer. These drafts last only in the open session. Save the answer before changing diagrams or reloading. Saving an answer alone does not record an agreement.
- If an assistant changes the source while you edit, **Decide later** leaves your edits local. Switching preserves that conflict. Use **Ctrl+S** to reopen the choices. Check **Saved locally** before closing the tab.
- For a fresh session, append `#classic` or `#studio` to the Studio address to open a specific interface. Opening a new tab reads the saved file. A launch link cannot carry over a draft or undo history.

In the new Studio, use **Design → Insert** to create shapes, services, Markdown, code and notes. Edit a block in the inspector. **Link explanation** draws a dotted association. Choose a regular arrow for a runtime connection. Use **Views → Back to Design** to return to the editor. **Review** collects questions and checks, **Workshop** supports discussion, the arrow beside **Present** opens the story editor, and **Deliver** prepares customer packages and engineering handoff.

## Editing a connection label

In Design, select an arrow and choose **Edit connection label** in the inspector. You can also double-click the caption or press **F2** with the arrow selected and keyboard shortcuts enabled. **Enter** saves, **Shift+Enter** inserts a line break and **Escape** cancels. To remove the caption, choose **Clear label** and then **Save label**.

For example, rename the Orders API arrow from **TDS** to **Write order**. Its protocol stays **TDS**. Undo and redo work across a switch between Classic and new Studio. Use the sequence editor for sequence messages. Use Code for rich captions or declarations that share one label across several arrows.

## Opening designs created by an assistant

Both interfaces open D2 and AzWeave. Saved views preserve Markdown formatting, code indentation and sticky notes. In **Orders platform**, open **Views** and select **Order intake** in the acceptance sample. The brief should show a heading and a dotted link to the API. The database stays outside the view.

Select a standalone Markdown or code block and use **Edit label** to change its content. Dotted purple links on the base canvas explain a component and move with it. The normal connection tool still draws an architecture arrow. A saved view shows the dotted link when both items are visible. Hiding a block or folding its target into a group hides the link. A presentation dims the link with an unfocused item and removes it when an endpoint is hidden. Scenarios and steps inherit links. Independent layers start separately. Mermaid omits the dotted links and displays a warning.

To share just one perspective, export that view as SVG or PNG. An interactive offline viewer lets the recipient reveal the entire base diagram. Keep private notes in attached documentation. Editable source includes comments and presenter notes.

For a compatible D2 diagram, choose **Enable Workshop** in the new Studio and review the proposed copy before creating it. Either interface can open the separate AzWeave file to save questions and decisions. A copy keeps inline comments and speaker notes. Attached documentation stays with the original D2. Saved questions can be included in the recap. Classic's proposal form continues to treat free-text clarifications as temporary. In the new proposal form, choose which lines should become public open questions. Only selected lines are retained. The [shared integration](specs/Studio-integration.md) supports this selection through the proposal API and MCP.

## Edit without dragging

In **Design**, open **Toggle inspector** if the panel is hidden. In a flowchart, use **Selected item** to find a step and change its lane. In a sequence, choose a participant to change its position or choose a message to edit that exchange. For worked examples, see [Mortgage intake](../README.md#draw-a-flowchart) and [User login](../README.md#draw-a-sequence).

Use **Settings** to turn off single-key shortcuts. **Ctrl+K** still opens quick find. In Code, press **Escape** and then **Tab** to move out of the editor. In Split, focus the divider and use the left and right arrows to adjust the width. In Explore, choose **Fit view** to follow changes in canvas size. Manual zoom stays in effect across resizes until you fit again.

In **More design tools**, open the icon palette or Microsoft icons. Tab into the results once, then use the arrow keys to browse, **Home** or **End** to jump, and **Enter** to choose. In the palette, **Escape** clears an active search first. Press it again to close the palette.

On narrow screens, opening the inspector moves focus to **Hide inspector**. Press **Escape** there to return to the inspector toggle. In Present, **Start presentation** confines keyboard navigation to the player. **Escape** returns to the story editor and hides presenter notes.

## Visual editing tools

The [visual designers](../README.md#design-tables-classes-and-layouts) work in both source formats. Open **More design tools** or find an editor by name with **Ctrl+K**. Use **Tab** to move between fields, **Enter** to activate the focused button and **Escape** to cancel. Return to Design to undo or redo a saved edit.

- Tables and classes support top-level declarations with simple identifiers, individual SQL constraints and direct relationships. Use Code for custom declarations and complex relationship syntax.
- Shared styles use D2 classes. Local overrides survive updates. The preview checks text and fill contrast for explicit hex colors. Use Code to change existing class assignments or custom selectors.
- Grid layout preserves the order of explicitly declared sibling items in one scope. Pinned positions block an overlapping grid. Remove the grid to return to automatic layout.
- In Explore, a named selection uses stable IDs. A rule also includes future matches. Review missing components before updating. View filters control presentation and do not restrict access to the source.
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
| Reflow | Center the drawing and leave clearance for floating tools. At 800px and below, use the inspector overlay and stack the Explore outline. At 640px and below, compact the rail and tool labels. Fit forms to their container and keep overflow local to long toolbars, source or the drawing. |

## Verification

Run `npm run build`, `npm test` and `npm run test:browser` with an isolated `AZWEAVE_DIR`. The [browser runner](../scripts/browser-drag.mjs) uses a temporary library. Run `npm run test:browser -- --new-studio` to repeat the shared editing checks in the new interface. Run `npm run test:parity` for the [workflow, export and rollback checks](specs/Studio-integration.md#phase-10-functional-parity).

| Walkthrough | What to check |
| --- | --- |
| [Switching](../scripts/browser-studio-switch.mjs) | Check Classic launch, opt-in and reset, in-flight saves, undo, redo, conflicts, draft answers, story protection and cross-interface Markdown edits. |
| [Flowcharts](../scripts/browser-flowchart.mjs) and [lanes](../scripts/browser-lanes.mjs) | Create decisions, move steps, check handoffs, undo, reload and inspect exported SVG and PNG in both directions. |
| [Sequences](../scripts/browser-sequence.mjs) | Reorder participants, edit repeated messages, follow both guarded outcomes, undo and reload. |
| [Keyboard and dialogs](../scripts/browser-accessibility.mjs) | Check control names, focus return, menu navigation, shortcut preferences, split resizing, both icon grids and mobile export. At 320px, open the workshop, navigate the inspector and play a story. Verify that browsing the palette leaves node positions intact. |
| [Journeys](../scripts/browser-journeys.mjs) and [documentation](../scripts/browser-documentation.mjs) | Follow ordered steps to their connections, check validation and undo, and verify note previews and selected downloads. |
| [Objectives](../scripts/browser-objectives.mjs) and [interactions](../scripts/browser-interactions.mjs) | Check scope validation, inline field errors, tabbing from Interaction to Delivery after a preview, and focus on the same operation after tracking a finding. Check a long operation ID at 320px. |
| [Intent](../scripts/browser-intent.mjs) | Follow an asset to its exact operation. Edit access, simulate a failure and check overdue assumptions on an explicit review date. Verify field errors, keyboard focus, undo and dialog reflow at 320px. |
| [Tables and classes](../scripts/browser-designers.mjs), [styles and grids](../scripts/browser-canvas-tools.mjs) | Create relationships, preview edits, preserve overrides, reorder items, undo and inspect exported geometry. |
| [Named views and boards](../scripts/browser-views.mjs) | Reopen views, verify hidden labels are absent from images, link a cumulative step, check playback and cancel deletion. |
| [Visual accessibility](../scripts/browser-visual-a11y.mjs) | Check keyboard focus, reflow and control bounds at 320 and 1360 pixels. Set `AZWEAVE_AXE` to a trusted local axe.min.js to run the additional automated accessibility scan. |
| [Save conflicts](../scripts/browser-conflict.mjs) and [offline viewer](../scripts/browser-offline.mjs) | Check conflict choices and recovery. Exercise the exported viewer with the editor stopped. |
| [Studio workspaces](../scripts/browser-studio.mjs) | Check navigation and overflow from 320px through desktop widths. Resize Explore with both automatic fit and manual zoom. |

Before release, repeat the editing tasks with a screen reader and keyboard, check the operating system's high contrast and reduced motion settings, and verify zoom and touch on real devices. Record the browser, assistive technology and any blockers. Automated checks alone cannot establish accessibility conformance. The [live presenter rehearsal](ROADMAP.md#wave-1--discovery-and-guided-workshops) remains a separate release requirement.
