# Run a customer architecture workshop

Use the fictional [Fabric sales example](../examples/Fabric%20sales%20intelligence.d2) for a first walkthrough. The goal is to agree how regional managers will see hourly sales figures and identify decisions that need validation.

## 1. Prepare a working copy

Go to **Home** and find **Fabric sales intelligence**. If it isn't listed, import the example from `examples/`. Use the card's **…** menu to duplicate it as `Regional sales workshop`. Make changes in the copy. The original includes a business question, metric definitions, illustrative SQL and five scenes.

## 2. Trace the data

Follow the path from `source` through `fabric.lake`, `fabric.curated` and `fabric.model` to `report`. Ask who owns ingestion and what “hourly” means when a batch fails. The arrows describe logical movement, not a deployed connection.

In **Design → Code**, change the label of `report` to “Regional sales dashboard” while keeping its key. Wait for **Saved locally**. In **Split**, drag the report and observe the position metadata in D2. Use Undo to restore the previous layout.

## 3. Review the design

Open **Review → Findings**. Pick one question about access or recovery and expand **Why this matters**. Use **Design → … → Guidance** to search for `Direct Lake` and compare the assumptions with the customer's capacity and data model. In **Review → Suggestions**, inspect the proposed D2 before applying any change. A possible dependency isn't proof of a missing service.

Use **Design → … → References** to add a Microsoft Learn article to a specific component. Open the link while connected and check that it addresses the customer's decision. The diagram remains usable offline.

## 4. Bring an assistant if useful

Follow [MCP setup](MCP.md) and start read-only. In the connected assistant, try:

> Inspect Regional sales workshop.d2. Research the prerequisites for hourly ingestion and per-region access. Separate required dependencies from optional enhancements. Cite Microsoft sources and the actual node IDs. Give me three discovery questions. Do not save changes.

If live research is unavailable, check the cited documentation yourself. For proposed changes, ask for a draft with expected nodes and edges, then review the compiler output before saving.

## 5. Present and hand off

Open **Present → Start presentation**. Move forward with the right arrow. Use the first two scenes to agree on scope before discussing technology. Confirm ingestion, reporting and pilot criteria in the following scenes. Notes appear on the same display when enabled.

Save story edits and export **Presentation (.html)**. Open it in a fresh browser window to check navigation and captions. Editable D2 includes presenter notes; presentation HTML excludes them. Review all visible data and links before sharing. Use PNG for a slide, SVG for a scalable diagram, or D2 for collaboration.
