# AW-38 — Native diagrams across Studio

Wave 2A · P0 · After AW-37, AW-22 and AW-23

Start a flowchart, sequence, workshop, simple drawing or architecture in a versioned
`.azweave` file. Keep explicit D2 creation, import, editing and export available.
Never rename existing files or silently upgrade their source.

## How it works

Studio shares the drawing starters with MCP. A new drawing gets the current
AzWeave header unless the user explicitly chooses D2. Architecture templates
keep their own versioned source. Import, rename and duplicate preserve the
original format, and Mermaid conversion continues to create a D2 copy.

Flowchart roles and lane membership stay in the same versioned comment in both
formats. Sequence branches group messages between the original participants.
The renderer draws lifelines but excludes them from connection validation.

## Acceptance

- Create each diagram type from Home and verify the extension and source on disk.
- Use the same visual tools in both formats. Check edits with the current compiler
  and verify the rendered IDs before applying them. Unsupported syntax remains intact.
- Save, undo and reopen a flowchart with lanes and a sequence with alternatives.
  Preserve roles, ownership, message order, guards and the language header.
- Keep explicit D2 workflows and read-only Mermaid originals working. Document
  creation choices for Studio and MCP and run build, unit and isolated browser tests.
- Retain the live workshop rehearsal as a release requirement.
