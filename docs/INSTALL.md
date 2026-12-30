# Install AzWeave Studio locally

Studio runs on your computer in a desktop browser. You can draw a design, review it and present a recommendation without Azure credentials, an AI account or Docker. An [MCP assistant](MCP.md#connect) is optional.

## Windows installer

On 64-bit Windows 10 or 11 you can install Studio without Node.js, Git or a terminal.

1. Open the [Releases page](https://github.com/ffa2-personal/AzWeave/releases) and download `AzWeave-Setup-VERSION.exe` from the latest **AzWeave Studio for Windows** release.
2. Run the file. It is not code-signed, so Windows may show **Windows protected your PC**. If you downloaded it from this repository, choose **More info → Run anyway**. The installer shows the [icon terms](../THIRD_PARTY_NOTICES.md), installs for your account only in `%LOCALAPPDATA%\Programs\AzWeave` and never asks for administrator rights.
3. Start **AzWeave** from the Start menu. The first start downloads the Microsoft icons, prepares Studio and opens your browser. It needs internet access once. If the download fails, Studio opens with blank icons and tries again at the next start.

Keep the AzWeave window open while editing and close it to stop Studio. Designs are saved in `Documents\AzWeave` inside your user folder, even if OneDrive moves your Documents. The [standalone MCP server](MCP.md#connect-without-a-clone) uses the same folder. An empty library opens Home, so continue with [Verify your first save](#3-verify-your-first-save). To use another library or port, set `AZWEAVE_DIR` or `AZWEAVE_PORT` as Windows user environment variables before starting.

- **Update.** Wait for **Saved locally**, close the AzWeave window and run the newer installer. Your designs stay where they are. The icons download again at the next start.
- **Uninstall.** Remove AzWeave from your assistants first, because their settings point into the installation. Then use **Settings → Apps → Installed apps**. `Documents\AzWeave` is kept.

The rest of this guide installs Studio from source on any operating system.

## 1. Get the source

Install [Node.js](https://nodejs.org/en/download) with npm. Use Node.js 24 if possible. The project requires at least 22.12. Open a new terminal after installing.

Choose **one** way to get the current Studio from GitHub.

- **Download a ZIP** if you want to try Studio without installing Git. [Download main.zip](https://github.com/ffa2-personal/AzWeave/archive/refs/heads/main.zip), extract it into a writable folder and open the extracted `AzWeave-main` folder containing `package.json`. On Windows, right-click inside that folder and choose **Open in Terminal**. On macOS or Linux, open Terminal and use `cd` to enter that folder.
- **Clone with Git** if you want to pull updates later. In a terminal, go to the parent folder where you want to keep AzWeave and run the following commands.

```sh
git clone https://github.com/ffa2-personal/AzWeave.git
cd AzWeave
```

## 2. Build and start

Run the block for your operating system from the folder containing `package.json`. Run one command at a time and stop if a command fails. The first install needs network access for npm packages and Microsoft artwork. Review the [icon terms](../THIRD_PARTY_NOTICES.md) before building. On a restricted network, see [icon archives](#connectivity-and-icon-archives).

**Company npm feed behind the public registry?** If `npm ci` fails with `E404` or `ETARGET` for `@d2lang/d2`, run `node scripts/install.mjs` in place of `npm ci`, then continue with the build. It runs `npm ci`, and where the feed has no D2 0.5.1 it installs 0.5.0 instead. Your lockfile is left unchanged. TALA layouts are slower with 0.5.0. Use the same command after each update until the feed has 0.5.1.

### Windows PowerShell

```powershell
node --version
npm.cmd --version
npm.cmd ci
npm.cmd run build
npm.cmd start
```

Using `npm.cmd` avoids PowerShell execution-policy errors with `npm.ps1`. You can leave your execution policy unchanged.

### macOS or Linux

```sh
node --version
npm --version
npm ci
npm run build
npm start
```

The build prepares icon catalogs in `generated/` and the browser bundle, offline viewer and fonts in `public/`. The pinned inputs produce 643 Azure, 92 Fabric, 8 Power Platform and 7 Entra icons.

Keep the terminal open. Look for **AzWeave is running at** and **Files**. Open the URL printed there, normally **[http://127.0.0.1:3789/](http://127.0.0.1:3789/)**. The Files line identifies the active library. Use the local URL on the same computer. Opening `public/index.html` directly skips the server.

## 3. Verify your first save

On a first launch with the default library, Studio opens **Orders platform**. An empty custom library opens Home.

1. Choose **New** or select the AzWeave logo to go Home and choose **New diagram**.
2. Select **AzWeave · Orders platform (.azweave)**. Name it `My first workshop` and choose **Create**.
3. Find **Orders API** on the canvas. Wait for **Saved locally** and reload the tab. The design should reopen. Check for `My first workshop.azweave` in the folder printed after **Files**.
4. Open **Review** to see the questions. Return to **Design** to edit the canvas, use **Split** to edit the source alongside it, or try the [guided workshop](WORKSHOP.md#guided-orders-workshop).

**Save requirements separately.** If Studio shows **Diagram saved · Requirements unsaved**, choose **Review → Requirements → Download companion**. Confirm the JSON arrived in your downloads and keep it with your project. After reopening, use **Select companion file** to load the latest copy. Save answers and story edits before leaving.

## Stop and start again

After saving, press **Ctrl+C** in the server terminal. Next time, open a terminal in the same project folder and run `npm.cmd start` on Windows or `npm start` on macOS or Linux. On Windows you can also double-click `Start AzWeave.cmd` after the first build. It opens the browser for you. If you used a custom library or port, start from the terminal with the same settings.

## Choose the library

Studio creates `Diagrams/` in the project folder and copies the examples there on first creation. It leaves an existing folder alone. A new custom folder starts empty. To keep designs outside the installation, stop the server and use one of these examples **instead of the usual start command**. These examples also show how to use a different port.

**Windows PowerShell**

```powershell
$env:AZWEAVE_DIR = Join-Path $HOME 'AzWeave diagrams'
$env:AZWEAVE_PORT = '3788'
npm.cmd start
```

**macOS or Linux**

```sh
AZWEAVE_DIR="$HOME/AzWeave diagrams" AZWEAVE_PORT=3788 npm start
```

Open [http://127.0.0.1:3788/](http://127.0.0.1:3788/). Changing libraries does not move any files. Repeat the settings in each new terminal. On macOS and Linux the inline settings apply to that command only. For the defaults, start from a fresh terminal without those variables.

Check **Studio menu → Settings → Open local folder**. Back up the entire library, including any original Mermaid files, plus downloaded companions, exports and other project files. Keep customer data out of `examples/` and Git commits. The browser uses its download location for exports.

To work with an assistant, open **Studio menu → Settings → Connect assistant** and check the absolute library path. Start read-only. A cloud assistant may receive information from the selected library. See [MCP setup](MCP.md#connect).

## Connectivity and icon archives

`npm ci` obtains packages from the npm registry. The initial build fetches Azure, Power Platform and Entra ZIPs from Microsoft and checks each SHA-256 before extracting SVGs. Fabric comes from the locked npm dependency. Subsequent builds reuse the local catalogs. Opening Learn articles or using a cloud assistant requires separate connectivity.

For a restricted network, obtain the exact archives linked in [scripts/icons.mjs](../scripts/icons.mjs) through an approved connection. Keep them zipped. Place them in one folder as `azure.zip`, `power.zip` and `entra.zip`. Set `AZWEAVE_ICON_ARCHIVES` to its absolute path before running `npm run build`. Dependencies still need a populated npm cache or registry access. Use `npm run icons` to regenerate existing catalogs, then rebuild.

## Update an installation

Choose the update method that matches your original installation.

1. Wait for **Saved locally**, download edited companions, close Studio tabs and stop the server. Pause connected MCP clients and back up the files listed under [Choose the library](#choose-the-library). For a ZIP upgrade, keep the old installation until you have reopened a design in the new one.
2. **Git install** — In your project folder, use `git status` and `git branch --show-current`. On a clean `main` tracking this repository, run `git pull --ff-only`. If Git reports local changes or diverging history, preserve your work and resolve it before continuing. Avoid a hard reset.
3. **ZIP install** — Instead of pulling, extract the new ZIP into a separate folder. Set `AZWEAVE_DIR` to the absolute path of your existing library before starting. If that library is inside the old folder, keep that folder until you have moved and verified the library.
4. From the updated project folder repeat [Build and start](#2-build-and-start). Check the **Files** path, reopen a known design and confirm the companion loads. Restart MCP clients. If the project or library moved, update **Connect assistant** as well.

Existing `.d2` and `.azweave` files open in the same Studio without bulk conversion. Test older versions on copies of designs if you need to return to a previous build.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| `node` or `npm` is missing | Install Node.js with npm and reopen the terminal. Verify the versions in step 2. |
| `ENOENT` or missing `package.json` | Enter the extracted or cloned project folder. It should contain `package.json`, `package-lock.json` and `server.mjs` together. |
| Archive download or checksum error | Check your proxy and the [archive instructions](#connectivity-and-icon-archives). Report the archive and HTTP status if the problem persists. Keep checksum verification enabled. |
| Missing catalogs, blank page, missing fonts or offline viewer | Run the build again, check that it finishes, restart Studio and MCP, then refresh the browser. Share the exported HTML file. The build template alone contains no diagram. |
| `EADDRINUSE` or the page will not open | Check the URL printed by the running server. Stop the previous instance or [choose another port](#choose-the-library). The optional MCP HTTP server defaults to port 3790. |
| Missing diagrams | Check **Files** and `AZWEAVE_DIR`. Empty custom libraries are expected. Opening a different installation can select another default library. |
| Save conflict | Copy unsaved source to a private file, reload the latest revision and merge the intended changes. |

To uninstall, remove the MCP registration from your assistant and stop the server. Verify your backup outside the project folder before removing the installation.
