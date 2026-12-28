# Third-party notices

The [MIT license](LICENSE) covers original AzWeave work. Third-party software,
fonts, marks and artwork remain subject to their respective terms. AzWeave is
an independent project, not a Microsoft product or endorsement.

## Microsoft architecture icons

Microsoft permits use in architectural diagrams, training materials and
documentation. Copying, distribution and display are limited to the permitted
uses unless Microsoft gives explicit permission. Microsoft reserves other
rights. Review the current terms and design guidelines before use:

- [Azure Architecture Icons, V25](https://learn.microsoft.com/azure/architecture/icons/)
- [Fabric icons](https://learn.microsoft.com/fabric/fundamentals/icons) from `@fabric-msft/svg-icons`
- [Power Platform icons](https://learn.microsoft.com/power-platform/guidance/icons)
- [Microsoft Entra architecture icons](https://learn.microsoft.com/entra/architecture/architecture-icons)

The source repository includes diagram examples using identifiers and
documentation screenshots. The build prepares the original SVG artwork locally.
Do not redistribute the generated catalogs as a standalone icon library.
Exports with embedded artwork remain subject to the icon terms.

## Software and fonts

`knowledge/azure-types.json` contains metadata derived from [Azure/bicep-types-az](https://github.com/Azure/bicep-types-az) (Copyright (c) Microsoft Corporation). The [MIT permission and warranty terms](LICENSE) apply to that metadata with Microsoft's copyright notice. See also the [upstream license](https://github.com/Azure/bicep-types-az/blob/main/LICENSE).

- [D2.js](https://github.com/terrastruct/d2/tree/master/d2js) (`@d2lang/d2`, MPL-2.0) provides the local WebAssembly compiler. See [D2 source](https://github.com/terrastruct/d2) and the [MPL](https://www.mozilla.org/MPL/2.0/).
- [resvg-js](https://github.com/thx/resvg-js) (`@resvg/resvg-wasm`, MPL-2.0) draws PNG images for the MCP server from [resvg](https://github.com/linebender/resvg), compiled to WebAssembly. See the [source](https://github.com/thx/resvg-js) and the [MPL](https://www.mozilla.org/MPL/2.0/).
- [Mermaid](https://github.com/mermaid-js/mermaid) provides the flowchart parser for interchange.
- [CodeMirror](https://codemirror.net/), [Lucide](https://lucide.dev/), [DOMPurify](https://github.com/cure53/DOMPurify), [esbuild](https://esbuild.github.io/), [MCP TypeScript SDK](https://github.com/modelcontextprotocol/typescript-sdk), [Zod](https://zod.dev/), [fflate](https://github.com/101arrowz/fflate) and [Playwright](https://playwright.dev/) retain their upstream licenses.
- The Windows installer includes the [Node.js](https://nodejs.org/) runtime under its own license, installed as `licenses/Node.js.txt`, and the packages above with their license files. It holds no Microsoft architecture icons; Studio downloads them from Microsoft at its first start.
- Inter and JetBrains Mono are installed through Fontsource under the SIL Open Font License. See the license files in `@fontsource-variable/inter` and `@fontsource/jetbrains-mono`.

For exact versions and dependency metadata see [package-lock.json](package-lock.json).
Retain upstream licenses and required notices when redistributing builds.
