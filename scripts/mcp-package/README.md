# AzWeave MCP server

Ask your assistant for an Azure architecture diagram, then open it in Studio at [azweave.com](https://azweave.com). The server runs on your computer. You need [Node.js](https://nodejs.org/en/download) 22.12 or later.

Setup, privacy and limits: [Connect without a clone](https://github.com/ffa2-personal/AzWeave/blob/main/docs/MCP.md#connect-without-a-clone).

- Diagrams are saved in `Documents/AzWeave` inside your user folder, even if OneDrive moves your Documents. Set `AZWEAVE_DIR` to an absolute path to use another folder.
- Add `--tools=core` to start with the 25 tools for preparing and revising a design. Without it the server offers every tool.
- Add `--read-only` to remove the editing tools.
- Icons download from Microsoft in the background and appear from the second start. Review the icon terms in `THIRD_PARTY_NOTICES.md`.

AzWeave is an independent project, not a Microsoft product.
