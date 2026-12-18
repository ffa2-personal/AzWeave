# Microsoft architecture knowledge base

AzWeave combines a generated resource index with curated service names and design guidance. The editor and MCP read the same local files. No Azure credentials, CLI installation or subscription are required.

| Question | Source |
| --- | --- |
| What resource types and API versions are published? | Microsoft's [Bicep type index](https://github.com/Azure/bicep-types-az/tree/main/generated), normalized into [azure-types.json](azure-types.json). |
| Which Azure resource corresponds to a service? | The `resource` of each entry in the [service catalog](catalog.json), a reviewed mapping to a representative resource type. A `kind` or `properties` discriminator distinguishes products that share a type, such as App Service and Functions. |
| What fields does that type expose? | Selected Bicep `types.json` definitions. Each mapped schema records its upstream reference and top-level field names, including read-only fields. |
| What should I ask about this design? | [Service profiles](../src/intelligence/services.mjs), [review rules](../src/intelligence/guidance.mjs) and [Microsoft Learn sources](../src/intelligence/guidance-sources.mjs). |

## Try it

Search the 81 curated profiles in **Intelligence → Services** for `Microsoft.Web/sites`. App Service and Functions share this resource type. Selecting a type alone cannot tell you which product or configuration was intended. Search `Microsoft.Network/privateDnsZones` to browse versions even without a curated service profile. Narrow the query if there are more than 20 results. Assistants can page through the full index with [`azure_resource_types`](../docs/MCP.md).

The index groups resource paths case-insensitively, retaining one spelling. The latest date-only API version is shown as stable. When only suffixed versions exist, the stable value is empty. This is an inventory of published definitions, not a recommendation to use a specific version. It does not validate deployments, infer prerequisites, inspect subscriptions or check regional availability. Any indexed type can be written as a `.azweave` service, such as `service: Microsoft.Cache/redis`, but only a catalog profile adds an icon, role and review questions.

## Coverage and gaps

Wave A covers 24 of 25 requested services. `azure.container-apps` uses the bundled Worker Container App icon. The WAF policy represents Application Gateway, Event Grid represents custom topics, and Logic Apps represents Consumption workflows. Front Door represents Standard/Premium profiles. The catalog's `kind` distinguishes products. VPN Gateway has no `kind` field, so its entry records `"properties": {"gatewayType": "Vpn"}` instead. Front Door and Azure Managed Redis report their kinds as read-only metadata. Classic CDN, ExpressRoute gateways and Azure Cache for Redis Enterprise share these three types, so a bare resource type reports `shared-resource-type` instead of choosing the profile.

Load Balancer and NAT Gateway use `Network` because neither enforces HTTP API policies. Front Door and Application Gateway use `Gateway`. A direct arrow from either to a `Compute` service prompts a question about bypassing the edge.

Wave B covers 19 of 20 requested services. Fabric and Power Platform items have no ARM type, so they have no `resource`. Neither do Foundry Models, which are deployments inside a Foundry resource, or `azure.foundry-tools`, the family that Microsoft Learn previously called Azure AI services: its multi-service resource is the Foundry resource that `azure.foundry` maps. Speech, Document Intelligence, Content Safety and Language share `Microsoft.CognitiveServices/accounts` with Foundry and Azure OpenAI, each with its own `kind`. Azure Machine Learning records the `Default` workspace kind because Foundry hubs and projects use the same type. Some titles come from the bundled icon and predate the current product name: Cognitive Services (Foundry Tools), Form Recognizers (Document Intelligence), Data Warehouse (Item) and Mirrored Generic Database.

Warehouse, Eventhouse, Mirrored database, Azure Data Explorer and Dataverse use `Storage` because they hold queryable data. Eventstream uses `Messaging`, and Notebook, Azure Databricks and Stream Analytics use `Analytics`. Content Safety uses `Security` because it filters content and does not act for a caller. Power Apps uses `Compute` as the application that users open. A direct arrow from a `Compute` service to Azure OpenAI, Foundry Models or Foundry prompts a question about filtering prompts and responses.

Wave C covers 9 of 11 requested services. Management groups are a scope, not a service: draw one as a container with `boundary: management-group` and, for artwork, `icon: "azure:management-groups"`. Microsoft Sentinel maps to `Microsoft.SecurityInsights/onboardingStates`, the resource that enables Sentinel on a Log Analytics workspace. Defender for Cloud and Azure Policy have no `resource` because plans, assignments and definitions are separate resources at each scope. Neither does Entra External ID: B2B collaboration is a feature of the workforce tenant, and the external tenant type `Microsoft.AzureActiveDirectory/ciamDirectories` is published only as a preview version. None of the six mapped types has a `kind`. Two titles come from the bundled icon: Azure Sentinel (Microsoft Sentinel) and external id (Microsoft Entra External ID).

Sentinel, Defender for Cloud and the DDoS Protection plan use `Security`, Azure Policy uses `Governance` and Entra External ID uses `Identity`. Both vaults, Managed Grafana and the Automation account use `Operations`. A vault holds copies of data that other services own, so it is not a `Storage` service that needs its own recovery plan. When an `.azweave` file declares `recovery-time` or `recovery-point` and shows neither vault, review asks which service protects each `Storage` service.

### Gaps

- **Private DNS zone:** the bundled Azure icons include DNS Zones (used for public Azure DNS) and DNS Private Resolver. There is no distinct private zone icon. Use `service: Microsoft.Network/privateDnsZones` until one is available.
- **Fabric Activator:** the bundled Fabric icons have no Activator or Reflex item icon. Activator is not an ARM resource, so no resource type can stand in for it. Use a plain node until the icon pack adds one.
- **Azure Site Recovery:** the bundled Azure icons have no Site Recovery icon, and replication is configured in a Recovery Services vault, which has no `kind` to tell the two apart. Use `azure.recovery-services-vault` and name the node after its purpose.
- **Azure Monitor managed service for Prometheus:** the bundled Azure icons have no Prometheus or Azure Monitor workspace icon. Use `service: Microsoft.Monitor/accounts`, the Azure Monitor workspace that stores the metrics.

## Reference architecture starters

[reference-architectures](reference-architectures) holds one `.azweave` file for each common Microsoft baseline. Choose one under **New diagram → Reference architectures**, or call `list_reference_architectures` and `get_reference_architecture` over MCP.

| ID | Baseline | Written as a resource type |
| --- | --- | --- |
| `app-service-baseline` | [App Service baseline, zone-redundant](https://learn.microsoft.com/en-us/azure/architecture/web-apps/app-service/architectures/baseline-zone-redundant) | DDoS protection plan, private DNS zones |
| `aks-baseline` | [AKS baseline](https://learn.microsoft.com/en-us/azure/architecture/reference-architectures/containers/aks/baseline-aks) | Azure Monitor workspace |
| `foundry-chat-baseline` | [Chat with RAG on Microsoft Foundry and Azure AI Search](https://learn.microsoft.com/en-us/azure/architecture/ai-ml/architecture/baseline-microsoft-foundry-chat) | DDoS protection plan, private DNS zones |
| `fabric-medallion-lakehouse` | [Fabric medallion lakehouse](https://learn.microsoft.com/en-us/fabric/onelake/onelake-medallion-lakehouse-architecture) | None |
| `hub-spoke-network` | [Hub-and-spoke network](https://learn.microsoft.com/en-us/azure/architecture/networking/architecture/hub-spoke) | None |

Each file is AzWeave's own reading of the page, not a copy of it. Its first four lines are fixed: the `# azweave: 0.2` header, then `# Reference architecture:`, `# Source:` and `# Checked:` with the date the page was last compared. The comments that follow say what the baseline requires and what the starter leaves out. Services use catalog IDs, or a resource type where no profile exists. Requirements stay as commented placeholders, the baseline's usual open questions are recorded as `questions`, and no decisions, regions or address ranges are filled in.

The starters are not kept in step with every revision of the source. The checked date shows how old the comparison is. To add or refresh one, read the current page, edit the file, update the date, add its import to `src/editor/reference-starters.js`, and run `npm run build`, `npm test` and `npm run check:guidance`, which also requests each source URL.

## Add a service to the catalog

Add one entry to [catalog.json](catalog.json):

- `id`: `{pack}.{product}` in kebab-case, named after the product. Never reuse an ID for another product. When renaming, keep the old ID in `aliases`.
- `icon`: an exact code from `search_icons`. The ID prefix must match the icon pack.
- `role`: an existing role. Check every rule in `src/intelligence/guidance.mjs` that matches it.
- `description`: one sentence ending in a period.
- `learn` (optional): a path under `learn.microsoft.com/en-us/`. Without it, the title's default article is used.
- `resource` (optional): `{"type": ..., "kind": ...}` for ARM services. Every entry sharing a type except one needs a discriminator. Use `kind` only when the definition has that top-level field; otherwise record the distinguishing property, such as `"properties": {"gatewayType": "Vpn"}`. Add a discriminator when products outside the catalog share the type, too: a bare resource type then reports `shared-resource-type` instead of choosing the profile.

Run `npm run knowledge:sync` to fetch the schema of a newly mapped type, then `npm run check:guidance` and `npm test`. `test/knowledge.test.mjs` checks icons, roles, aliases and resource mappings.

## Refresh and review

The [weekly workflow](../.github/workflows/knowledge.yml) runs Mondays at 06:23 UTC on the default branch and can be started manually. It reports added, changed and removed types, mapped schema changes and broken Learn links. It does not publish changes or ingest article text. A live link does not establish that the guidance is current.

1. Run `npm run knowledge:check` to compare the snapshot with Microsoft's current `main` without writing files. The script resolves one commit before fetching the index and all mapped definitions. A changed upstream commit alone does not trigger a failure. When data changes, the workflow uses `--candidate` to attach a proposed snapshot to the failed run for 14 days.
2. Run `npm run knowledge:sync` to regenerate the snapshot. For reproduction, set `AZWEAVE_BICEP_REVISION` to the full upstream SHA from the check or snapshot first. `indexSha256` records the original index digest.
3. Review `git diff -- knowledge/`. Check deleted versions, changed fields and shared types against the pinned definitions. Maintain service mappings separately from upstream changes. Read relevant Microsoft documentation before changing advice.
4. Run `npm run build`, `npm run check:guidance`, `npm test` and `npm run test:browser`. Submit the reviewed changes together. Restart the editor and MCP clients after updating.

Resource metadata is derived from Microsoft Bicep Types for Azure under the [MIT license](../THIRD_PARTY_NOTICES.md). The generated snapshot contains no diagrams, account data or subscription inventory.
