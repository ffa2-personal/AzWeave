# Microsoft architecture knowledge base

AzWeave combines a generated resource index with curated service names and design guidance. The editor and MCP read the same local files. No Azure credentials, CLI installation or subscription are required.

| Question | Source |
| --- | --- |
| What resource types and API versions are published? | Microsoft's [Bicep type index](https://github.com/Azure/bicep-types-az/tree/main/generated), normalized into [azure-types.json](azure-types.json). |
| Which Azure resource corresponds to a service? | [Reviewed mappings](azure-services.json) between AzWeave service IDs and representative resource types. |
| What fields does that type expose? | Selected Bicep `types.json` definitions. Each mapped schema records its upstream reference and top-level field names, including read-only fields. |
| What should I ask about this design? | [Service profiles](../src/intelligence/services.mjs), [review rules](../src/intelligence/guidance.mjs) and [Microsoft Learn sources](../src/intelligence/guidance-sources.mjs). |

## Try it

Search **Intelligence → Services** for `Microsoft.Web/sites`. App Service and Functions share this resource type. Selecting a type alone cannot tell you which product or configuration was intended. Search `Microsoft.Compute/virtualMachines` to browse versions even without a curated service profile. Narrow the query if there are more than 20 results. Assistants can page through the full index with [`azure_resource_types`](../docs/MCP.md).

The index groups resource paths case-insensitively, retaining one spelling. The latest date-only API version is shown as stable. When only suffixed versions exist, the stable value is empty. This is an inventory of published definitions, not a recommendation to use a specific version. It does not validate deployments, infer prerequisites, inspect subscriptions or check regional availability. An indexed type does not automatically become a `.azweave` service.

## Refresh and review

The [weekly workflow](../.github/workflows/knowledge.yml) runs Mondays at 06:23 UTC on the default branch and can be started manually. It reports added, changed and removed types, mapped schema changes and broken Learn links. It does not publish changes or ingest article text. A live link does not establish that the guidance is current.

1. Run `npm run knowledge:check` to compare the snapshot with Microsoft's current `main` without writing files. The script resolves one commit before fetching the index and all mapped definitions. A changed upstream commit alone does not trigger a failure. When data changes, the workflow uses `--candidate` to attach a proposed snapshot to the failed run for 14 days.
2. Run `npm run knowledge:sync` to regenerate the snapshot. For reproduction, set `AZWEAVE_BICEP_REVISION` to the full upstream SHA from the check or snapshot first. `indexSha256` records the original index digest.
3. Review `git diff -- knowledge/`. Check deleted versions, changed fields and shared types against the pinned definitions. Maintain service mappings separately from upstream changes. Read relevant Microsoft documentation before changing advice.
4. Run `npm run build`, `npm run check:guidance`, `npm test` and `npm run test:browser`. Submit the reviewed changes together. Restart the editor and MCP clients after updating.

Resource metadata is derived from Microsoft Bicep Types for Azure under the [MIT license](../THIRD_PARTY_NOTICES.md). The generated snapshot contains no diagrams, account data or subscription inventory.
