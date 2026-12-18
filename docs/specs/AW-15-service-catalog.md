# AW-15 Service catalog as data, stable IDs and resource-type services

**Priority** P0 · **Size** L (split into 15a and 15b) · **Depends on** –. Can run in parallel with AW-01.

## Why

`service:` accepts only the 29 profiles hard-coded in `src/intelligence/services.mjs`. Anything else (Container Apps, Front Door, Redis, PostgreSQL, Event Grid, Log Analytics, virtual machines…) produces `unknown-service`, so the service gets no icon, model profile or review. The demo breaks the first time a customer names a common service.

There are three underlying problems:

1. **IDs come from icon filenames.** That's why there's `azure.azure-service-bus`, `azure.function-apps`, and a special case that turns `azure:app-services` into `azure.app-service`. If an icon pack renames a file, the language changes.
2. **The catalog is code.** Adding a service means editing a JavaScript array, and nothing checks that the icon, Learn link and resource mapping are consistent.
3. **The Bicep index isn't usable.** The [knowledge base](../../knowledge/README.md) indexes thousands of resource types, but "an indexed type does not automatically become a `.azweave` service". Only 17 of the 29 profiles are mapped.

## Scope

- **15a:** move the catalog to a data file with stable IDs and aliases. Everything that compiles today compiles the same way.
- **15b:** accept Azure resource types as `service` values, so any indexed type is valid immediately.

## Design

### 15a: `knowledge/catalog.json`

One entry per service:

```json
{
  "id": "azure.service-bus",
  "title": "Azure Service Bus",
  "family": "azure",
  "role": "Messaging",
  "description": "Decouple producers and consumers with queues and topics.",
  "icon": "azure:azure-service-bus",
  "resource": {"type": "Microsoft.ServiceBus/namespaces"},
  "learn": "azure/service-bus-messaging/service-bus-messaging-overview",
  "aliases": ["azure.azure-service-bus"]
}
```

| Field | Rule |
| --- | --- |
| `id` | `{family}.{product}` in kebab-case, named after the **product**, not the icon file. Never reused for another product. |
| `icon` | Must resolve with `d2Icon()` from `src/core/azure.js`. |
| `role` | One of the existing roles used by `guidance.mjs`. Adding a role requires checking every rule that matches by role. |
| `resource` | Optional. Non-ARM services (Fabric, Power Platform, Entra) omit it. For shared types, add a discriminator: `{"type":"Microsoft.Web/sites","kind":"functionapp"}`. |
| `learn` | A path under `learn.microsoft.com/en-us/`, checked by `npm run check:guidance`. |
| `aliases` | Old IDs that keep compiling. All 29 current IDs must remain valid, either as `id` or as an alias. |

Changes:

- `src/intelligence/services.mjs` loads `catalog.json` and keeps its current exports and shapes (`services`, `profile`, `findServices`, `serviceProperty`). `knowledge/azure-services.json` is folded into `resource` and deleted. Update `azure-resources.mjs` and `scripts/sync-knowledge.mjs` to read mappings from the catalog.
- `src/core/azweave.mjs` builds its `icons` map from `id` plus `aliases`, and removes the `azure.app-service` special case.
  - When an alias is used, emit an `alias-service` hint: `azure.azure-service-bus is an alias; prefer azure.service-bus`.
  - `model.services[].service` keeps the written value. Add a `catalogId` field with the canonical ID, so exports and Review use one key.
- `test/knowledge.test.mjs` validates every entry: unique IDs and aliases, icon resolves, role is known, the resource type exists in `azure-types.json`, and `learn` is well-formed.

### 15b: resource-type services

```d2
cache: "Session cache" {service: Microsoft.Cache/redis}
```

- A `service` value matching `^[A-Za-z]+\.[A-Za-z]+/[A-Za-z/]+$` is looked up case-insensitively in `knowledge/azure-types.json`.
  - **Found and mapped to a catalog entry:** behaves exactly as if the catalog ID had been written. A hint suggests the catalog ID.
  - **Found but not mapped:** valid, with no warning. `model.services[]` gets `{service:'Microsoft.Cache/redis', resourceType, catalogId:null, icon:null}`. No icon is derived; the author can add a D2 `icon`. Review treats the service as having no role, so only topology rules apply.
  - **Not found:** `unknown-service`, with a "Did you mean" suggestion from the index.
- Resource types change the meaning of nothing that compiles today. They used to be `unknown-service` warnings, so this needs no header gate.
- A type maps to the catalog only when exactly one entry uses it. Shared types (`Microsoft.Web/sites`) stay unmapped, with `catalogId:null`, no icon and a `shared-resource-type` hint listing the candidates. Picking one would be a guess.
- Every service record gains `resourceType`: the indexed spelling (e.g. `Microsoft.Cache/Redis`), the profile's mapped type for catalog IDs, or `null`.

### The catalog is versioned separately from the language

Adding services is not a language change. A catalog update can turn an `unknown-service` warning into an icon. That's the intended exception to "old files keep their meaning", and it's documented in `docs/AZWEAVE.md`. `model.catalog` records the catalog revision (the hash of `catalog.json`), so exports and diffs can show which catalog was used.

## Files

- New `knowledge/catalog.json`. Delete `knowledge/azure-services.json`.
- `src/intelligence/services.mjs`, `src/intelligence/azure-resources.mjs`, `src/core/azweave.mjs`, `scripts/sync-knowledge.mjs`, `scripts/check-guidance.mjs` (read Learn paths from the catalog).
- `test/knowledge.test.mjs`, `test/azweave.test.mjs`, `test/intelligence.test.mjs`.
- `knowledge/README.md`, `docs/AZWEAVE.md` (catalog IDs, aliases, resource-type values), `docs/AGENT_GUIDE.md`, `docs/LANGUAGE_ROADMAP.md`.

## Acceptance

1. **15a:** every example in `examples/` compiles to byte-identical D2 and an identical model, apart from the added `catalogId` and `catalog` fields. Existing tests change only where they assert those model shapes or the renamed IDs in `azure_resource_types`.

**15a implementation notes:** titles and families are still derived from the icon (no `title` in the JSON), so review text is unchanged. The ID prefix is the icon *pack*, so Foundry entries stay `azure.*`. The catalog revision is an FNV-1a hash of the entries, which also works in the browser bundle.
2. `service: azure.azure-service-bus` compiles with the same icon as `azure.service-bus`, plus an `alias-service` hint.
3. The catalog validation test fails if an entry's icon doesn't resolve or its resource type is missing from the index (test with a temporary bad entry).
4. **15b:** `service: Microsoft.Cache/redis` compiles with no warning, `resourceType` set and `icon:null`.
5. `service: microsoft.web/SITES` matches case-insensitively, stays unmapped and emits `shared-resource-type` listing App Service and Functions.
6. `service: Microsoft.Nope/things` gives `unknown-service` with a suggestion.
7. `service_catalog` and the Services panel show `catalogId`. `azure_resource_types` results show which catalog entries map to each type.

## Out of scope

Adding new curated services (AW-16). Fabric item types and Power Platform APIs as resource identifiers.
