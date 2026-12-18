import {d2Icon,searchIcons} from '../core/azure.js'
import {learnUrl} from '../core/references.mjs'
import {resourceFor} from './azure-resources.mjs'

// Exact catalog IDs only. The role describes the service, not its configuration.
const profiles=[
  ['azure:app-services','Compute','Host web applications and HTTP APIs.','azure/app-service/overview'],
  ['azure:function-apps','Compute','Run event-driven functions.'],
  ['azure:kubernetes-services','Compute','Orchestrate containerized workloads.'],
  ['azure:api-management-services','Gateway','Publish APIs and enforce request policies.','azure/api-management/api-management-key-concepts'],
  ['azure:sql-database','Storage','Store relational data and execute transactional queries.'],
  ['azure:storage-accounts','Storage','Store objects, files, queues and tables.'],
  ['azure:azure-cosmos-db','Storage','Distribute application data across regions.','azure/cosmos-db/introduction'],
  ['azure:azure-service-bus','Messaging','Decouple producers and consumers with queues and topics.','azure/service-bus-messaging/service-bus-messaging-overview'],
  ['azure:event-hubs','Messaging','Ingest streams of events for downstream processing.','azure/event-hubs/event-hubs-about'],
  ['azure:data-factories','Integration','Orchestrate data movement and transformations.'],
  ['azure:virtual-networks','Network','Define private network address spaces and subnets.','azure/virtual-network/virtual-networks-overview'],
  ['azure:private-endpoints','Network','Connect to a supported service through a private IP.','azure/private-link/private-endpoint-overview'],
  ['azure:key-vaults','Security','Manage secrets, cryptographic keys and certificates.','azure/key-vault/general/overview'],
  ['entra:entra-id','Identity','Authenticate users and workloads.'],
  ['azure:monitor','Operations','Collect metrics and logs and configure alerts.','azure/azure-monitor/fundamentals/overview'],
  ['azure:application-insights','Operations','Trace requests, dependencies and failures.','azure/azure-monitor/app/app-insights-overview'],
  ['fabric:fabric','Analytics','Unify data workloads on a shared analytics platform.'],
  ['fabric:pipeline','Integration','Coordinate Fabric data movement and processing.','fabric/data-factory/pipeline-overview'],
  ['fabric:onelake','Storage','Provide a shared logical data lake for Fabric.'],
  ['fabric:lakehouse','Storage','Organize files and Delta tables for analytics.'],
  ['fabric:semantic-model','Analytics','Define relationships, measures and access rules for reporting.','power-bi/connect-data/service-datasets-understand'],
  ['fabric:power-bi','Reporting','Deliver interactive reports and dashboards.'],
  ['fabric:purview','Governance','Catalog, classify and govern data assets.'],
  ['fabric:data-agent','AI','Answer natural-language questions over configured data sources.'],
  ['azure:ai-foundry','AI','Develop and evaluate models and agents.'],
  ['azure:foundry-agent-service','AI','Orchestrate agent instructions, tools and model calls.'],
  ['azure:azure-openai','AI','Serve generative models through an API.','azure/ai-foundry/openai/overview'],
  ['azure:cognitive-search','Search','Index content for keyword and vector retrieval with Azure AI Search.','azure/search/search-what-is-azure-search'],
  ['power:copilot-studio','AI','Build conversational agents with actions and knowledge.','microsoft-copilot-studio/fundamentals-what-is-copilot-studio']
]
export const services=profiles.map(([icon,role,description,path])=>{
  const {title,family}=d2Icon(icon)
  const service=icon==='azure:app-services'?'azure.app-service':icon.replace(':','.')
  return {icon,service,title,family,role,description,resource:resourceFor(service),learn:path?'https://learn.microsoft.com/en-us/'+path:learnUrl(title)}
})
export function serviceProperty(icon,semantic){
  const service=semantic&&profile(icon)?.service
  return service?`service: ${service}`:`icon: "${icon}"`
}
export function profile(icon){
  const code=d2Icon(icon)?.code
  return services.find(s=>s.icon===code)
}
export function findServices(query=''){
  const matches=new Set(searchIcons(query).map(i=>i.code))
  return services.filter(s=>matches.has(s.icon)||`${s.role} ${s.description} ${s.service} ${s.resource?.type??''}`.toLowerCase().includes(query.toLowerCase()))
    .sort((a,b)=>Number(b.icon===query)-Number(a.icon===query))
}
