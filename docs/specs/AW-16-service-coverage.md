# AW-16 Service coverage waves

**Priority** P1 (wave A), P2 (waves B and C) · **Size** S per wave, one PR each · **Depends on** AW-15a

## Why

AW-15b makes every Azure resource type a *valid* `service`. A curated profile is what makes it *useful*: a stable ID, an icon, a role that triggers review questions, a description, a Learn link and a resource mapping. This spec decides which services get curated, in what order, and to what quality bar.

## Definition of done for a curated service

Each new `knowledge/catalog.json` entry must meet AW-15's schema, plus:

1. **Icon checked** with `search_icons` or `searchIcons()`. If no bundled icon exists, skip the service and record it under "Gaps" below rather than reusing an unrelated icon.
2. **Learn link** points to the product overview and passes `npm run check:guidance`.
3. **Resource mapping** uses the type that represents the product to a customer (for example the flexible server, not its databases), with `kind` when the type is shared. Check it against the indexed schema.
4. **Role** is chosen so that existing rules apply correctly. A cache or database counts as `Storage` because it holds durable or important state. A reverse proxy or edge service is `Gateway`. Check every rule in `guidance.mjs` that matches the role.
5. **Test:** a one-line `.azweave` compile test per service (`x: {service: <id>}` gives the expected icon, no warnings, and the expected `resourceType`).
6. **At most one new review rule per wave**, cited and phrased as a question, for the most common decision that the wave unlocks.

## Wave A: application hosting, edge, networking, data (P1)

The services that show up in almost every web or API workshop.

| Area | Services |
| --- | --- |
| Compute | Container Apps, Static Web Apps, Virtual Machines, Virtual Machine Scale Sets, Container Registry |
| Edge and ingress | Application Gateway, Front Door, Load Balancer, Web Application Firewall policy |
| Networking | Azure Firewall, Network Security Group, Private DNS zone, Azure DNS, Bastion, VPN Gateway, ExpressRoute circuit, NAT Gateway |
| Data | Azure Database for PostgreSQL (flexible server), Azure Database for MySQL (flexible server), SQL Managed Instance, Azure Managed Redis or Azure Cache for Redis (check current product naming on Learn) |
| Integration | Event Grid, Logic Apps |
| Operations and identity | Log Analytics workspace, user-assigned managed identity |

**Rule for this wave:** `front-door-origin`. Front Door or Application Gateway → a compute service asks "How is direct access to the origin restricted so traffic can't bypass the edge?" (the same pattern as the existing `gateway-access`).

**AW-11 needs this wave**, because its examples use Container Apps.

## Wave B: data, analytics and AI (P2)

| Area | Services |
| --- | --- |
| Fabric items | Warehouse, Eventhouse, Eventstream, Notebook, Dataflow Gen2, Mirrored database, Activator (non-ARM: no `resource`) |
| Azure analytics | Azure Databricks, Azure Data Explorer, Stream Analytics |
| AI | Foundry Models, Azure AI Services (Speech, Document Intelligence, Content Safety, Language as separate entries if icons exist), Azure Machine Learning |
| Power Platform | Power Apps, Power Automate, Dataverse (non-ARM) |

**Rule for this wave:** `content-safety`. A generative model with a public-facing app asks "Where are prompts and responses filtered, and who reviews blocked content?"

## Wave C: security, governance and resilience (P2)

| Area | Services |
| --- | --- |
| Security | Microsoft Sentinel, Microsoft Defender for Cloud, DDoS Protection plan |
| Governance | Azure Policy, management groups (as a boundary), Entra External ID |
| Resilience | Recovery Services vault, Backup vault, Azure Site Recovery |
| Operations | Azure Managed Grafana, Azure Monitor managed service for Prometheus, Automation account |

**Rule for this wave:** `backup-target`. Recovery targets are declared (AW-07) and no backup or recovery service is shown, which asks "Which service protects {id}, and how often are restores tested?"

## Gaps

Keep a list in `knowledge/README.md` of services that couldn't be curated (no bundled icon, no single representative resource type), with the reason. It's honest about coverage and serves as a to-do list when the icon packs update.

## Files (per wave)

- `knowledge/catalog.json`, `src/intelligence/guidance.mjs` and `guidance-sources.mjs` (one rule), `test/knowledge.test.mjs`, `test/azweave.test.mjs`, `test/intelligence.test.mjs` (the new rule).
- `README.md` and `knowledge/README.md`: update the curated-profile count and the Gaps list. `CHANGELOG.md`.

## Acceptance (per wave)

1. Every listed service is either in the catalog, meeting the definition of done, or in Gaps with a reason.
2. `npm run check:guidance` passes.
3. The wave's rule fires on a synthetic fixture and doesn't fire on a near-miss fixture.
4. No existing review test changes output. If a role choice changes an existing finding, the PR explains why.
5. `service_catalog` with no query returns the new count.
