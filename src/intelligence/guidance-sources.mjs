// Editorial source registry. Only the maintenance command fetches these pages.
const articles={
  flows:['Well-Architected','Create architecture design diagrams','azure/well-architected/architect-role/design-diagrams'],
  queue:['Architecture pattern','Queue-Based Load Leveling','azure/architecture/patterns/queue-based-load-leveling'],
  consumers:['Architecture pattern','Competing Consumers','azure/architecture/patterns/competing-consumers'],
  gateway:['Architecture pattern','Gateway Offloading','azure/architecture/patterns/gateway-offloading'],
  origin:['Azure Front Door','Secure traffic to origins','azure/frontdoor/origin-security'],
  safety:['Well-Architected','Responsible AI in Azure workloads','azure/well-architected/ai/responsible-ai'],
  guardrails:['Microsoft Foundry','Guardrails and controls overview','azure/foundry/guardrails/guardrails-overview'],
  retry:['Architecture pattern','Retry','azure/architecture/patterns/retry'],
  web:['Reference architecture','Baseline App Service architecture','azure/architecture/web-apps/app-service/architectures/baseline-zone-redundant'],
  api:['Reference architecture','Protect APIs with Application Gateway and API Management','azure/architecture/web-apps/api-management/architectures/protect-apis'],
  hub:['Reference architecture','Hub-spoke network topology','azure/architecture/networking/architecture/hub-spoke'],
  worker:['Architecture Center','Web-Queue-Worker','azure/architecture/guide/architecture-styles/web-queue-worker'],
  rag:['Architecture Center','Retrieval-augmented generation','azure/architecture/ai-ml/guide/rag/rag-solution-design-and-evaluation-guide'],
  recovery:['Well-Architected','Disaster recovery','azure/well-architected/reliability/disaster-recovery'],
  access:['Well-Architected','Identity and access management','azure/well-architected/security/identity-access'],
  capacity:['Well-Architected','Capacity planning','azure/well-architected/performance-efficiency/capacity-planning'],
  monitoring:['Well-Architected','Monitoring and alerting','azure/well-architected/operational-excellence/observability'],
  cost:['Well-Architected','Cost modeling','azure/well-architected/cost-optimization/cost-model'],
  landing:['Cloud Adoption Framework','Azure landing zones','azure/cloud-adoption-framework/ready/landing-zone/'],
  network:['Cloud Adoption Framework','Network topology and connectivity','azure/cloud-adoption-framework/ready/landing-zone/design-area/network-topology-and-connectivity'],
  governance:['Cloud Adoption Framework','Cloud governance','azure/cloud-adoption-framework/govern/'],
  identity:['Service documentation','App Service to Azure SQL with managed identity','azure/app-service/tutorial-connect-msi-sql-database'],
  privateDns:['Service documentation','Private endpoint DNS','azure/private-link/private-endpoint-dns'],
  data:['Service documentation','Azure Blob Storage connector','azure/data-factory/connector-azure-blob-storage'],
  lake:['Service documentation','Lakehouse connector','fabric/data-factory/connector-lakehouse-copy-activity'],
  direct:['Service documentation','Direct Lake','fabric/fundamentals/direct-lake-overview'],
  reports:['Service documentation','Power BI semantic models','power-bi/connect-data/service-datasets-understand'],
  agent:['Service documentation','Fabric data agent in Copilot Studio','fabric/data-science/data-agent-microsoft-copilot-studio'],
  tools:['Service documentation','Foundry Agent Service','azure/foundry/agents/overview'],
  telemetry:['Service documentation','Application Insights','azure/azure-monitor/app/app-insights-overview'],
  bus:['Service documentation','Service Bus trigger for Azure Functions','azure/azure-functions/functions-bindings-service-bus-trigger'],

  // Model checks (requirements compared with declarations).
  regions:['Azure reliability','List of Azure regions','azure/reliability/regions-list'],
  residency:['Azure reliability','Azure regions and data residency','azure/reliability/regions-overview'],
  targets:['Well-Architected','Reliability targets','azure/well-architected/reliability/metrics'],
  redundancy:['Well-Architected','Redundancy','azure/well-architected/reliability/redundancy'],
  managedIdentity:['Service documentation','Managed identities for Azure resources','entra/identity/managed-identities-azure-resources/overview'],
  backup:['Service documentation','Azure Backup','azure/backup/backup-overview']
}
export const sources=Object.fromEntries(Object.entries(articles).map(([id,[collection,title,path]])=>
  [id,{id,collection,title,url:'https://learn.microsoft.com/en-us/'+path}]))
