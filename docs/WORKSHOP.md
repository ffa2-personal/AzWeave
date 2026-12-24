# Run a customer architecture workshop

## Guided Orders workshop

1. In Studio choose **Home → New diagram → AzWeave · From requirements (Orders pilot)**. Enter a new name and choose **Create** to open the preview dialog. Nothing is saved yet.
2. Select the [Orders companion](../examples/Orders%20API%20private.spec.json), enter any unresolved notes and choose **Preview draft**. Confirm that the proposed API and SQL path fits the brief. Examine the actual IDs, open audit ownership question and [dependency checks](MCP.md#dependency-coverage). Under **Save as open questions**, check only the lines you want to discuss publicly. Unchecked lines stay in the preview. Selected questions appear in Review and Workshop and may appear in customer exports. If you change the selection, choose **Preview draft** again. Choose **Download companion**, confirm the JSON arrived, then choose **Create new design**. Studio keeps the companion in memory during the session. Select the downloaded file again after reopening.
3. Choose **Workshop** in the top bar. In **Outcome**, enter the public outcome and a recovery point of `5m`. Choose **Apply outcome**. Try **Undo**. The guided flow requires v0.2 and never changes a header automatically.
4. In **Services**, select the API, a service ID from the catalog or a specific connection. Apply properties to update the shared Code buffer. Use **Questions** to track a finding. **Save answer** records the reply. Choose **Record decision** only after participants explicitly agree. **Skip** lasts for this session.
5. In **Summary**, check the exact Markdown before copying or downloading. Workshop exports omit file names, private introductory comments, references from the source and presenter metadata. Diagram labels, property values, answers, owners and decision text are audience-visible. Check those fields before screen sharing. The ordinary Design summary export has different disclosure rules.

Use **Alt+←/→** to move between steps, **Ctrl+Enter** for the primary action, and **Esc** to leave. Apply edits before switching steps. Changes use Studio autosave. A conflict pauses editing until you exit and resolve it in Design.

## Start with an imported diagram

Open a compatible D2 file, or convert a Mermaid file to D2 and check the result first. Choose **Enable Workshop**, expand **Review source changes**, give the copy a new name and choose **Create & start workshop**. Studio opens a separate `.azweave` copy. The original D2 file and its attached documentation stay in place. Keep the Mermaid original as well. The working copy can include source comments and presenter notes, so preview the customer package before sharing.

## Fabric sales walkthrough

Use the fictional [Fabric sales example](../examples/Fabric%20sales%20intelligence.azweave) for a first walkthrough. The goal is to agree how regional managers will see hourly sales figures and identify decisions that need validation.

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

> Inspect Regional sales workshop.azweave. Research the prerequisites for hourly ingestion and per-region access. Separate required dependencies from optional enhancements. Cite Microsoft sources and the actual node IDs. Give me three discovery questions. Do not save changes.

If live research is unavailable, check the cited documentation yourself. For proposed changes, ask for a draft with expected nodes and edges, then review the compiler output before saving.

## 5. Present and hand off

Open **Present → Start presentation**. Move forward with the right arrow. Use the first two scenes to agree on scope before discussing technology. Confirm ingestion, reporting and pilot criteria in the following scenes. Notes appear on the same display when enabled.

Save story edits and export **Presentation (.html)**. Open it in a fresh browser window to check navigation and captions. The original editable source includes presenter notes. Presentation HTML and the editable copy in a Deliver package exclude presenter notes. Review all visible data and links before sharing. Use PNG for a slide, SVG for a scalable diagram, or a reviewed editable copy for collaboration.
