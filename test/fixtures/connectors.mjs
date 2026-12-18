// Synthetic architectures only. No private diagrams.
const id=i=>`region${i%3}.tier.apps.node${i}`
export const nested=['direction: right',
  ...Array.from({length:36},(_,i)=>`${id(i)}: "Workshop service ${i} with long caption"`),
  ...Array.from({length:35},(_,i)=>`${id(i)} -> ${id(i+1)}: Request`),
  ...Array.from({length:6},(_,i)=>`${id(i+1)} -> ${id(i)}: Response`),
  `${id(0)} -> ${id(1)}: Audit`].join('\n')

const spokes=['orders','billing','catalog','shipping']
export const landingZone=['direction: right',
  'users: Customers','partners: Partner systems',
  'hub: "Hub virtual network" {','  firewall: Azure Firewall','  gateway: Application Gateway','  bastion: Bastion','  dns: Private DNS resolver','}',
  'shared: "Shared services subscription" {','  vault: Key Vault','  monitor: Azure Monitor','  identity: Microsoft Entra ID','  registry: Container Registry','}',
  ...spokes.flatMap(s=>[`${s}: "${s[0].toUpperCase()+s.slice(1)} spoke" {`,
    '  web: "Web front end"','  api: "API service"','  worker: "Background worker"',
    '  data: "Data subnet" {','    db: "SQL database"','    cache: "Redis cache"','    queue: "Service Bus"','  }','}']),
  'users -> hub.gateway: HTTPS','partners -> hub.firewall: "Site-to-site VPN"','hub.gateway -> hub.firewall: Inspect',
  ...spokes.flatMap(s=>[`hub.firewall -> ${s}.web: Forward`,`${s}.web -> ${s}.api: REST`,`${s}.api -> ${s}.data.db: "TDS with managed identity"`,
    `${s}.api -> ${s}.data.cache: Read through`,`${s}.api -> ${s}.data.queue: Publish`,`${s}.data.queue -> ${s}.worker: Consume`,
    `${s}.worker -> ${s}.data.db: Write`,`${s}.api -> shared.vault: Secrets`,`${s}.web -> shared.monitor: Telemetry`,
    `${s}.api -> shared.identity: Token`,`${s}.worker -> shared.registry: Pull image`,`${s}.api -> hub.dns: Resolve`]),
  'orders.api -> billing.api: Charge','orders.data.queue -> shipping.worker: Order placed','billing.api -> catalog.api: Price lookup',
  'shipping.api -> orders.api: Status'].join('\n')

export const dataPlatform=['direction: right',
  'sources: "Source systems" { erp: ERP; crm: CRM; iot: "IoT devices"; files: "Partner files" }',
  'ingest: Ingestion { factory: Data Factory; hubs: Event Hubs; stream: Stream Analytics }',
  'lake: Lakehouse { bronze: Bronze; silver: Silver; gold: Gold }',
  'serve: Serving { warehouse: Warehouse; model: "Semantic model"; api: "Data API" }',
  'consume: Consumers { reports: "Power BI reports"; apps: "Line of business apps"; science: "Data science notebooks" }',
  'govern: Governance { purview: Purview; vault: Key Vault; monitor: Monitor }',
  'sources.erp -> ingest.factory: Nightly extract','sources.crm -> ingest.factory: Change feed','sources.files -> ingest.factory: SFTP drop',
  'sources.iot -> ingest.hubs: Telemetry','ingest.hubs -> ingest.stream: Events','ingest.stream -> lake.bronze: Raw events',
  'ingest.factory -> lake.bronze: Land','lake.bronze -> lake.silver: Clean','lake.silver -> lake.gold: Aggregate',
  'lake.gold -> serve.warehouse: Load','serve.warehouse -> serve.model: Import','serve.model -> consume.reports: Query',
  'lake.gold -> serve.api: Serve','serve.api -> consume.apps: REST','lake.silver -> consume.science: Explore',
  'ingest.stream -> serve.api: Hot path','govern.purview -> lake.bronze: Scan','govern.purview -> lake.gold: Scan',
  'govern.purview -> serve.warehouse: Scan','ingest.factory -> govern.vault: Secrets','serve.api -> govern.vault: Secrets',
  'ingest.factory -> govern.monitor: Logs','ingest.stream -> govern.monitor: Logs','serve.api -> govern.monitor: Logs',
  'consume.science -> lake.gold: Publish features','consume.apps -> sources.crm: Write back'].join('\n')

export const fixtures={nested,landingZone,dataPlatform}
