# Install and update AzWeave

AzWeave runs a local Node.js process and opens in a browser. The editor, D2 compiler, architecture rules and diagram library run on your machine. You don't need an Azure subscription or an AI account to draw or present.

## First installation

1. Install [Node.js](https://nodejs.org/) 22.12+ with npm (24 LTS recommended). Verify with `node --version` and `npm --version`. Use a current desktop browser.
2. [Download the source ZIP](https://github.com/ffa2-personal/AzWeave/archive/refs/heads/main.zip) and extract it to a writable directory, or clone the repository with Git. Open a terminal in the directory containing `package.json`.
3. Review [Microsoft icon terms](../THIRD_PARTY_NOTICES.md). The first build uses Microsoft artwork for architecture diagrams.
4. Run the following commands, one at a time:

```sh
npm ci
npm run build
npm start
```

On Windows, use `npm.cmd` in place of `npm` if PowerShell blocks `npm.ps1`. The build creates two catalogs in `generated/` and the editor bundle, offline viewer template and fonts in `public/`. Expect 643 Azure, 92 Fabric, 8 Power Platform and 7 Entra icons with the pinned inputs. The Azure pack also contains Foundry artwork.

5. Open [the editor](http://127.0.0.1:3789/). Studio opens **Orders platform** on a fresh default library. Try the [first session](../README.md#quick-start) or open the Fabric sales example for the [workshop](WORKSHOP.md). Wait for **Saved locally** before closing. Stop the server with Ctrl+C. Start it again with `npm start` or `Start AzWeave.cmd` on Windows.

## Choose the library

By default, AzWeave copies the examples into `Diagrams/` when that directory is first created. An existing directory is left alone. A custom folder starts without examples. To use a separate library outside the checkout:

```powershell
# PowerShell
$env:AZWEAVE_DIR = Join-Path $HOME 'AzWeave diagrams'
$env:AZWEAVE_PORT = '3789'
npm.cmd start
```

```sh
# macOS or Linux
AZWEAVE_DIR="$HOME/AzWeave diagrams" AZWEAVE_PORT=3789 npm start
```

These settings apply to this launch environment. Point the [MCP client](MCP.md) at the same absolute library path, or use a dedicated folder to limit what an assistant can access. **Open local folder** shows the active library. Back up `.d2`, `.azweave` and any original `.mmd` or `.mermaid` files directly. Browser exports use the browser's download location.

## Connectivity and icon archives

`npm ci` obtains packages from the npm registry. The initial build fetches Azure, Power Platform and Entra ZIPs from Microsoft and checks each SHA-256 before extracting SVGs. Fabric comes from the locked npm dependency. Subsequent builds reuse the local catalogs. Opening Learn articles or using a cloud assistant requires separate connectivity.

For a restricted network, obtain the exact archives linked in [scripts/icons.mjs](../scripts/icons.mjs) through an approved connection. Keep them zipped. Place them in one folder as `azure.zip`, `power.zip` and `entra.zip`. Set `AZWEAVE_ICON_ARCHIVES` to its absolute path before running `npm run build`. Dependencies still need a populated npm cache or registry access. Use `npm run icons` to regenerate existing catalogs, then rebuild.

## Update and troubleshoot

- **After upgrading to Studio:** use **Home → New diagram** to try Orders platform or Commerce landing zone in an existing library. For the previous interface, choose **Settings → Switch to Classic**. Switching layouts reloads the saved file and resets undo history.
- **Upgrade:** wait for saves, stop AzWeave, back up your library and pull with `git pull --ff-only`. For ZIP installs, extract into a new folder and point `AZWEAVE_DIR` at the existing library. Run `npm ci`, `npm run build` and `npm start`. Restart MCP clients. If the checkout moved, register the new path in **Settings → Connect assistant**.
- **Missing `generated/*.json`, blank page or missing fonts:** run the build from the repository root, check that it completes and refresh the browser. The MCP process also needs generated catalogs.
- **Offline viewer unavailable:** run `npm run build` to create `public/offline.html`, restart AzWeave and any MCP clients, then refresh the editor. Share the exported HTML file with your diagram in it. The build template alone is empty.
- **Archive download or checksum error:** check proxy configuration and the pinned file versions. A Microsoft archive may have changed. Report the archive name and HTTP status; don't disable verification.
- **Port in use:** stop the other process or choose another `AZWEAVE_PORT`. Use the URL printed in the terminal. The optional MCP HTTP server uses its own port, 3790.
- **Save conflict:** copy your unsaved source to a separate file, reload the latest revision, then merge the intended changes. AzWeave checks revisions to protect concurrent work.
- **Remove AzWeave:** remove its MCP entry from your assistant, stop the server, and copy the library somewhere safe before deleting the checkout. A default library lives inside it.
