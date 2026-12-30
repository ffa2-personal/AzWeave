# Release the standalone MCP server

The package is a `.tgz` attached to a GitHub Release. `npx` runs it from that address, so each version keeps its own link. See [AW-47](specs/AW-47-studio-links.md).

1. Deploy a hosted Studio that opens links first. See [hosting](HOSTING.md#deploy-the-site). An older site ignores them.
2. Set the version in `package.json` and update the address in [Connect without a clone](MCP.md#connect-without-a-clone).
3. From a clean, reviewed commit on `main`, build the package and try a real installation. The check needs network access.

```sh
npm ci
npm run build
npm run build:mcp
node scripts/check-mcp-package.mjs
```

4. Create the release. This publishes the file, so get the owner's approval first.

```sh
gh release create mcp-v1.1.0-preview.10 dist-mcp/azweave-mcp-1.1.0-preview.10.tgz --target main --prerelease --title "AzWeave MCP server 1.1.0-preview.10"
```

5. Follow the published instructions on a computer without a checkout, ask for a design and open it in Studio.

Never replace the file of a published release, because installed copies are cached by address. Publish a new version instead.
