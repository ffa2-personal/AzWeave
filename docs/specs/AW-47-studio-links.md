# AW-47 Standalone MCP server with Studio links

**Size** M · **Wave** Hosted edition · **Status** Design approved on 25 December 2026. In progress on `feature/aw-47-mcp-links`.

[Roadmap](../ROADMAP.md#hosted-edition) · [Hosted Studio](AW-46-hosted-studio.md)

## Why

Someone using [azweave.com](https://azweave.com) should be able to add AzWeave to their assistant with one command, ask for a design and open it in Studio. Today the MCP server needs a clone and a build, and its diagrams cannot reach the hosted Studio.

## What the user sees

1. They add the server to Claude Code, Claude Desktop, Codex or VS Code with a command copied from the README. They need Node.js 22.12 or later.
2. They ask for a design. The assistant drafts, checks and saves it in a folder on their computer.
3. They ask to see it. Their browser opens azweave.com, which shows the design's name and asks **Add to this browser?**
4. They choose **Add** and edit it as their own copy.

To continue with the assistant after editing in Studio, they download the file and give it back. The assistant shows what changed before it saves.

## Approaches

| Approach | Trade-off | Decision |
| --- | --- | --- |
| One-way link, as draw.io's local server does | Works without pairing or browser permission. The assistant cannot see later edits | Chosen by the product owner on 25 December 2026 |
| Live pairing with an open tab | Two-way, but needs pairing, a browser permission and a wider security policy. Managed devices may refuse | Later, in [AW-46 phase 5](AW-46-hosted-studio.md#release-1) |
| Hosted MCP server | Nothing to install, but sends diagrams to Azure | Release 2 of AW-46 |

## Design

### Link

`https://azweave.com/#open=1.<data>`, where `1` is the format version (`2` when it includes documentation) and `<data>` is the filename and source as JSON, compressed with raw deflate and encoded as base64url. Browsers do not send the part after `#` to the server.

- The link carries the source, including speaker notes and recorded decisions. It leaves out attached private documentation unless the user asks for it. The tool result says which. Version 2 makes a Studio that would drop the items refuse the link instead.
- The limit is 1,000,000 characters. A larger design is refused with advice to import the file in Studio.
- The encoder and decoder share one module in `src/core`.

### MCP tool

`open_in_studio` accepts a saved filename, or inline source with a name. It validates the design, opens the browser and returns the name, link length and a warning that anyone with the link can read the design. The link itself is returned only on request, because it repeats the whole design in the conversation.

The browser opens through a small temporary page that redirects to the link, because operating systems limit the length of an address passed to a program. The page is readable only by the user and is deleted shortly after.

The tool changes no diagram, so read-only sessions keep it. The address is fixed to azweave.com, with an environment variable for tests.

### Studio

Hosted Studio reads the link at startup, then clears it from the address bar and that history entry. It treats the content as untrusted: it checks the version, size while decompressing, filename and source before showing the name. Nothing is saved until the user chooses **Add**. An existing name gets a numbered copy and is never overwritten. A damaged link shows a message and opens Studio normally.

### Package

- One `.tgz` attached to a GitHub Release, run with `npx`. It holds the existing server's own source and guides, so there is nothing to build and no second implementation. `npx` installs its dependencies from npm at the versions locked in the package.
- It includes all current tools. Diagrams are saved in `Documents/AzWeave` unless `AZWEAVE_DIR` is set. `--read-only` removes the editing tools.
- It contains no Microsoft artwork, because [our notices](../../THIRD_PARTY_NOTICES.md) rule out redistributing the catalogs. The first start downloads the icons from Microsoft in the background and checks their hashes, as the build does today. The server never waits for them, because some clients allow only 10 seconds. Until they arrive, drawings leave icons blank, everything else works, and the next start tries again. The package holds icon names, so icon search works from the start.
- It includes our licence and notices. Each dependency arrives with its own licence.

### Returning a copy

Studio stores the name and revision of the design a link carried, beside the copy. The source stays exactly as it was. Only a download of the source adds a final `# @origin` comment with both values. `compare_studio_copy` reads that line, or `openedRevision` from the conversation, and works out which side changed. `save_studio_copy` writes only when the saved design still has that revision, and removes the line. When both changed or the origin is unknown, it writes nothing. There is no automatic merge.

## Studio and MCP parity

Both use the same encoder, limits and validation. Local Studio already shares a folder with its MCP server and needs no link. Returning a copy is an MCP task because only the assistant can reach the saved original. In local Studio, import the download as a new file and use **Review → Compare**. Local and hosted Studio could later offer **Copy link**. That is out of scope here.

## Acceptance

1. On a clean Windows and Linux machine with only Node.js, the published command starts the server and a client lists its tools.
2. A design opened through the link has the same source, shape IDs and edge IDs as the saved file, in both formats, in Edge, Chrome and Firefox.
3. Marker text placed in a design appears in no request to the site.
4. Damaged, oversized, highly compressed and script-bearing links save nothing and run nothing.
5. Opening the same link twice never overwrites a diagram.
6. The package contains no artwork, private library, export, secret or local path.
7. Existing build, unit, browser, hosted and parity checks pass.

## Measured before design

- The largest of 21 designs in the repository makes a link of 6,936 characters. The median is 359.
- Edge and Chrome opened links of 1.5 million characters through a local redirect page. Both failed at 2.2 million. The test server never received the design. Firefox and Safari are not tested yet.
- A trial bundle of the server is 3.8 MB, or 1 MB compressed. That excludes artwork and guides. Running from the bundle is not tested yet.

## Out of scope

Live edits, reading diagrams saved in the browser, short links, publishing to the npm registry and a hosted MCP server.
