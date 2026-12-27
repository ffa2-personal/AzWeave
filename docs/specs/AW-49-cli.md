# AW-49 Command line for terminal assistants

**Size** M · **Wave** To be confirmed · **Status** Draft for review, 26 December 2026. Not started.

Follow the [repository spec rules](README.md#rules-for-every-spec). Builds on [SDA-07](SDA-07-cli-ci.md) and [AW-47](AW-47-studio-links.md).

## Why

Assistants that have a terminal (Claude Code, Codex, GitHub Copilot CLI) increasingly work through commands instead of MCP. A command costs no context until it runs, and its output can be piped, saved and scripted. The MCP server's 68 tool definitions are 122,000 characters, which a client that loads them all sends before the first question. See [Measurements](#measurements).

MCP stays the main route. Chat assistants without a terminal can only use MCP, and it keeps typed inputs, per-tool approval and image results. The command line is a second door to the same tools, not a second product.

## Scope

One `azweave` command that runs every MCP tool with the same inputs, results, checks and revision rules. A short index and per-command help replace the up-front tool descriptions. The command ships in the package people already install.

## Approaches

| Approach | Trade-off | Decision |
| --- | --- | --- |
| Generate the commands from the MCP tool registry | Every tool is available on day one and cannot drift from MCP. Flags follow the tool inputs, so some are less natural to type than hand-written ones | Proposed |
| Hand-write a few commands (validate, render, check) | Pleasant to type, but a second surface to design, document and keep equal. Most tools would be missing | Rejected: parity would depend on discipline |
| Tell terminal assistants to call the MCP server through a generic MCP command-line client | Nothing to build, but needs a third-party tool and still loads the tool list | Rejected: does not remove the context cost |
| Rely on the client loading tool definitions on demand | Nothing to build. Claude Code does this by default on supported models. Other clients may not, and it gives no piping or scripting | Not enough alone |
| Let the MCP server offer a subset of tools, as the GitHub server does with `--toolsets` | Cuts the cost for chat assistants too, which the command line cannot reach. The user must choose a subset up front | Separate spec. Worth doing first: it also helps with VS Code's limit of 128 tools per request, which 68 AzWeave tools can reach beside other servers. VS Code can group tools on demand when over the limit |

How each call runs:

| Approach | Trade-off | Decision |
| --- | --- | --- |
| A new process per call | 0.7 to 0.9 seconds for a call that draws, measured. Nothing to manage | Proposed |
| A background service started on first use | About 0.1 seconds per call after the first. Needs a local socket, an idle timeout, a version check after upgrades and clean-up on Windows | Rejected: the saving is small beside the assistant's own time per step |
| Several calls in one process, read as lines from standard input | Fast for a known sequence, but an assistant usually decides the next call from the last result | Later, from real use |

## Design

### Commands

Each MCP tool is one command. Underscores become hyphens, and each input becomes a flag of the same name.

```
azweave validate-d2 --text @draft.d2
azweave compile-azweave --text - < Orders.azweave
azweave inspect-diagram Orders.azweave
azweave render-diagram Orders.azweave --format png --out Orders.png
azweave set-field Orders.azweave --node api --field tier --value Premium --revision 3f9c…
```

- The diagram name may be given first without `--name`.
- A value of `@FILE` reads that local file, and `-` reads standard input. Only paths written on the command line are read, as in SDA-07.
- Inputs that are lists or objects take JSON. `--input @FILE` or `--input -` supplies all inputs as one JSON object, exactly as an MCP call would.
- Inputs are checked against the same schema as the MCP tool before anything runs.

Commands that are not tools:

| Command | Result |
| --- | --- |
| `azweave` or `azweave help` | The index: one line per command, grouped as in the agent guide. At most 6,000 characters, so each line is written for the index and is not the tool's full description |
| `azweave help COMMAND` | The tool's description and its flags, taken from the registry |
| `azweave guide [TOPIC]` | The agent guide, as `get_agent_guide` returns it |
| `azweave setup` | About ten lines to paste into `AGENTS.md` or `CLAUDE.md`: when to use AzWeave, to read the index first, and the research-before-design rule |
| `azweave check …` | The SDA-07 command, unchanged in flags, output and exit status |
| `azweave --version` | The package version |

### Results

- Standard output carries only the result, as the JSON the MCP tool returns. No banners. Diagnostics go to standard error.
- `--out FILE` writes an image, exported file or source to that path and prints the path and size instead. A PNG is never printed to the terminal. An existing file is replaced only with `--force`.
- Exit 0 on success. Exit 1 when the tool reports a failure: an invalid diagram, a revision conflict, a refused edit. Exit 2 for unknown commands, invalid flags, unreadable inputs and execution errors. The message is the same as the MCP error text.

### Library

The library is the current folder, so a diagram kept in a repository works without configuration. Decided by the product owner on 26 December 2026. The first of these that applies replaces it:

1. `--dir FOLDER`.
2. The folder part of the name, when it is a path: `azweave inspect-diagram docs/architecture/Orders.azweave`.
3. `AZWEAVE_DIR`.

The command line uses the same store as MCP. It never creates the library folder and never copies the examples into it. Private documentation and the save lock are written beside the diagram, as in any library. To work on the diagrams the MCP server saves, pass its folder with `--dir` or `AZWEAVE_DIR`.

### Writes

Editing commands go through the store with the same revision checks, so a stale revision is refused. `--read-only`, or `AZWEAVE_READ_ONLY=1`, removes the editing commands from the index, help and execution, as it does for MCP. `approve-baseline` keeps its rule: only when the user asks and names the reviewer.

A terminal assistant can already edit files directly. The checks exist so that it has no reason to.

### Implementation

- Move tool registration out of `mcp.mjs` into one registry module that both `mcp.mjs` and the command line read. Behaviour over MCP must not change.
- The index and help load neither the D2 engine, the icon catalogs nor the MCP library.
- Each call is a new process. It ends as soon as the result is written: the D2 engine's worker otherwise keeps the process alive.

### Measurements

Taken on 26 December 2026 on one Windows laptop with Node 24.19, against `main` at 1.1.0-preview.2, through the MCP server over standard input.

| Measure | Result |
| --- | --- |
| All 68 tool definitions | 122,000 characters. 73,000 for the 46 read-only tools |
| Tool names alone | 1,100 characters |
| Index with the first sentence of each description | 7,200 characters |
| Starting Node | 50 ms |
| Starting the server until it answers | 450 to 500 ms, of which the MCP library is about 130 ms. Node's compile cache made no difference |
| First call that uses the D2 engine | 190 to 430 ms: validate 200, compile 240, check layout 300, SVG 300, PNG 400 |
| The same calls once the engine is running | 30 to 175 ms |
| Calls without the engine (guide, icon search) | under 10 ms |
| Existing `check` command refusing its arguments | 110 to 130 ms |

So a command that draws takes 0.7 to 0.9 seconds, and one that does not takes about 0.5 seconds, or less without the MCP library. A five-step draft, check and render costs about 4 seconds in total, against about 1 second in a running server. Not measured: macOS, Linux, a slow disk, the first run after installation and large diagrams.

### Package

The existing `.tgz` gains a second command, `azweave`, beside `azweave-mcp`. The guide recommends `npm install -g <release address>` for terminal use, because `npx` resolves the package on every call. Icons are fetched in the background on first use, as for the server.

## Files

Add `src/server/tools.mjs` (registry), `bin/cli.mjs` (flags, input, output), `test/cli.test.mjs` and `docs/CLI.md`. Change `mcp.mjs`, `bin/azweave.mjs`, `scripts/build-mcp.mjs`, `scripts/check-mcp-package.mjs`, `scripts/mcp-package/README.md`, `docs/MCP.md`, `docs/AGENT_GUIDE.md`, `docs/RELEASING_MCP.md` and `CHANGELOG.md`.

## Studio and MCP parity

The command line adds no capability and no check of its own. Every command is an MCP tool, and Studio parity is whatever that tool already has. Exception: `help`, `setup` and `--out` exist only here, because they replace what an MCP client does itself (list tools, read instructions, receive an image).

## Acceptance

1. Every tool registered for MCP appears in the index and in `help`, and no other tool does. With `--read-only` the same holds for the read-only set.
2. For each tool in a sample covering read, edit, render and export, the command's standard output equals the MCP `structuredContent` for the same inputs in the same isolated library.
3. A stale revision exits 1 with the MCP conflict message and changes no file. A write with `--read-only` exits 2.
4. Invalid flags, an unknown command and an unreadable `@FILE` exit 2 and print nothing to standard output.
5. JSON standard output parses with no extra lines, including on the first run while icons are missing.
6. `--out` writes the same bytes MCP returns for SVG and PNG, and refuses an existing file without `--force`.
7. The index is at most 6,000 characters and prints without loading the engine. The package check fails if `azweave help` takes over 1 second or one `validate-d2` over 3 seconds.
8. `azweave check` passes the existing `test/architecture-cli.test.mjs` unchanged.
9. A bare name is read from the current folder. A path name uses its folder and creates nothing in the current folder. `--dir` wins over both, and a missing folder exits 2 without being created.
10. The package check installs the `.tgz` and runs `azweave --version` and one render on Windows and Linux.
11. `test/mcp.test.mjs` passes unchanged after the registry move.

## Out of scope

- Replacing or reducing the MCP server.
- Hand-written shortcuts such as `azweave render`. Add them later from real use.
- A background service, an interactive mode and shell completion.
- Publishing to the npm registry.
- Studio changes.

## Open questions

1. **Wave and priority.** To be confirmed. The primary user works in a chat assistant, so this serves a secondary audience.
2. **Tool subsets for MCP.** Whether to specify them before this, since they reduce the same cost for chat assistants.
