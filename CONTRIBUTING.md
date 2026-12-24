# Contributing to AzWeave

Start with [installation](docs/INSTALL.md). Fork the project, create a short-lived branch from `main` and submit a focused pull request. Describe the problem, how to reproduce it and which checks you ran. Use fictional examples and screenshots. For sensitive issues see [Security](SECURITY.md).

## Repository map

| Path | Responsibility |
| --- | --- |
| `server.mjs`, `mcp.mjs` | Stable entry points for the loopback editor and MCP transports |
| `src/editor/` | CodeMirror, preview, visual editing, panels, stories and HTML viewer |
| `src/core/` | D2 engine, source operations, layout, icons, metadata and Mermaid interchange |
| `src/intelligence/` | Service profiles, source registry, architecture guidance and matching |
| `src/server/` | Library storage, revision checks and MCP client registration |
| `public/` | HTML, CSS and brand mark; bundle and fonts are generated |
| `scripts/` | Build, icon preparation, article checks and browser regression |
| `examples/`, `test/`, `docs/` | Public examples, automated tests and user/agent guidance |

## Definition of done

Studio and MCP parity is part of the definition of done. Specify equivalent outcomes, share core validation and preserve both source formats. For edits, provide read-only inspection and preview plus revision-checked writes. Verify both directions with MCP integration tests and a Studio browser walkthrough, and update both guides. Document any platform-specific exception and its rationale in the spec.

## Development loop

```sh
npm ci
npm run build
npm test
npm run test:browser
npm run test:parity
```

[GitHub Actions](.github/workflows/ci.yml) runs the build and tests on Linux with Node.js 22 and Windows with Node.js 24. Separate Windows jobs run the full browser suite and parity checks. All pull requests, including documentation updates, get these checks. New commits cancel superseded verification runs on the same PR. Each push to `main` runs independently. External fork contributions require maintainer approval to run workflows. Keep customer files and credentials out of test fixtures.

The [Studio workflow suite](docs/specs/Studio-integration.md#phase-10-functional-parity) builds pinned historical versions for rollback. Use a checkout with full history. To repeat individual journeys, pass their names, for example `npm run test:parity -- studio review session delivery`.

Rebuild after editing browser modules. Restart the local server and any MCP clients after server changes. Browser tests use Chrome or Edge, or a Chromium executable set in `AZWEAVE_BROWSER`. They start a temporary server, create an isolated library and remove it afterwards. Use a disposable `AZWEAVE_DIR` for manual testing too.

- Keep the author's `.d2` or `.azweave` file as the source of truth. Preserve unrelated metadata, D2 keys and Mermaid originals. Share the conversion functions between both entry points.
- For language changes, update the [versioned specification](docs/AZWEAVE.md), compiler diagnostics, example and MCP tests together. Check actual D2 IDs and source round trips after visual edits. Keep the language version separate from product releases. Breaking syntax needs a new language version and an explicit migration path.
- Keep filename and concurrency checks in `src/server/store.mjs`. Never register mutation tools in a read-only MCP session.
- For changes to a tool, update [the MCP catalog](docs/MCP.md), [agent guide](docs/AGENT_GUIDE.md) and the stdio integration tests. Compile new D2 examples with the bundled renderer.
- For guidance, cite a relevant Microsoft article in `src/intelligence/guidance-sources.mjs`. Add applicability, rationale and an observable condition in `guidance.mjs`. Test a positive and a negative example. Run `npm run check:guidance -- --verbose` to check public article availability, then review the advice manually.
- Keep generated catalogs, browser bundles, private diagrams, exports, credentials and machine-specific settings out of commits. Review `git diff --cached` before pushing.

Contributions to the original code are under the [MIT license](LICENSE). Respect [third-party terms](THIRD_PARTY_NOTICES.md). Maintainers: see [Publishing](docs/PUBLISHING.md).
