# Studio interface guide

## Opening designs created by an assistant

Classic Studio continues to open both D2 and AzWeave. Select a standalone Markdown or code block and use **Edit label** to change its content. Dotted purple links on the base canvas explain a component and move with it. The normal connection tool still draws an architecture arrow. The full SVG includes these links. Check alternate views and interchange exports before sharing.

Open a separate Workshop copy from the library to save questions and decisions. A copy keeps inline comments and speaker notes. Attached documentation stays with the original D2. Saved questions can be included in the recap. Classic's proposal form continues to treat free-text clarifications as temporary. The [shared integration](specs/Studio-integration.md) supports explicit selection through the proposal API and MCP.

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

Run `npm run build`, `npm test` and `npm run test:browser` with an isolated `AZWEAVE_DIR`. The [browser runner](../scripts/browser-drag.mjs) uses a temporary library.

| Walkthrough | What to check |
| --- | --- |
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
