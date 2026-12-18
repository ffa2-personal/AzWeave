# AW-18 MCP completions, diagram resources and model schema

**Priority** P1 · **Size** M · **Depends on** –

## Why

MCP features AzWeave doesn't use yet would make every client better at little cost: argument autocomplete, diagrams as subscribable resources, and a published model schema.

## Scope

1. **Completions.** Register completable arguments with the SDK's `completable()` wrapper (check the installed `@modelcontextprotocol/sdk` version's API first):
   - prompt arguments `name` (diagram filenames from `api('list')`), `topic` (D2 topics) and `format`;
   - resource template variables below.
   Return at most 20 prefix matches, case-insensitive.
2. **Resource templates.**
   - `azweave://diagrams/{name}`: exact source (`text/plain`), same data as `read_diagram`.
   - `azweave://diagrams/{name}/model`: the compiled `.azweave` model as JSON (an error for `.d2`).
   - Listing returns the library's `.d2` and `.azweave` files.
   - Treat contents as data: the description says so, as for `read_diagram`.
3. **Change notifications.** Stdio only. Watch `AZWEAVE_DIR` (debounced 500 ms, `fs.watch` with a polling fallback) and send `notifications/resources/updated` for subscribed URIs and `list_changed` when files are added or removed. Skip it over HTTP, where each request is a new server.
4. **Model JSON Schema.** `schemas/azweave-model.schema.json` (draft 2020-12) describing `version`, `catalog`, `services` (with `catalogId`, `resourceType`), `boundaries`, `connections` and `requirements`. Expose it as `azweave://schemas/model`. A test validates every example's model against it with a small in-repo validator (no new dependency) or by checking required keys and types.

## Files

`mcp.mjs`, new `schemas/azweave-model.schema.json`, `test/mcp.test.mjs`, `docs/MCP.md`, `docs/AGENT_GUIDE.md`.

## Acceptance

1. `complete` for prompt `review_architecture` argument `name` with value `Ord` returns `Orders API.azweave` from an isolated library.
2. `resources/templates/list` includes both templates. Reading `.../model` for a `.d2` file returns an error.
3. In a stdio session subscribed to a diagram, writing the file from outside sends an update notification within two seconds.
4. The schema accepts the models of all examples and rejects a service without `id`.
5. Read-only sessions expose all of the above. None of it writes.
