# Release the Windows installer

The installer is a setup program attached to a GitHub Release. It installs Studio and the local MCP server for one user, with the Node.js runtime beside them. It holds no Microsoft icons; Studio downloads them at its first start. See [installation](INSTALL.md#windows-installer).

Build it on 64-bit Windows with [Inno Setup 6](https://jrsoftware.org/isdl.php). Set `ISCC` to the path of `ISCC.exe` if it is installed somewhere unusual.

1. Set the version in `package.json`. To change the bundled Node.js, update the version and checksum together in [scripts/build-windows.mjs](../scripts/build-windows.mjs).
2. From a clean, reviewed commit on `main`, build the installer and try a real installation. The check installs into a temporary folder, starts Studio, saves a design and uninstalls. It needs network access and refuses to run for a user who has AzWeave installed.

```sh
npm ci
npm run build
npm run build:windows
node scripts/check-windows-installer.mjs dist-windows/AzWeave-Setup-1.1.0-preview.7.exe
```

3. Run the installer by hand on a computer without Node.js. Start AzWeave from the Start menu, [verify a first save](INSTALL.md#3-verify-your-first-save), connect an assistant and uninstall.
4. Create the release. This publishes the file, so get the owner's approval first.

```sh
gh release create studio-v1.1.0-preview.7 dist-windows/AzWeave-Setup-1.1.0-preview.7.exe --target main --prerelease --title "AzWeave Studio for Windows 1.1.0-preview.7"
```

The file is not code-signed, so Windows SmartScreen warns before running it. Say so in the release notes. Never replace the file of a published release. Publish a new version instead.

Every pull request builds and checks the installer in the **Windows installer** job and keeps the file as a workflow artifact for seven days.
