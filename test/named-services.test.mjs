import {test} from 'node:test'
import assert from 'node:assert/strict'
import {inspect} from '../src/core/inspect.mjs'
import {checkDraft} from '../src/core/draft-check.mjs'
import {namedService} from '../src/intelligence/named-services.mjs'
import {disposeD2} from '../src/core/d2-engine.mjs'

test.after(disposeD2)

const code='undeclared_service'
const found=async(text,format='d2')=>(await inspect(text,{format})).warnings.filter(w=>w.code===code)

test('a box that names a Microsoft service without declaring it says how to add its icon',async()=>{
  const d2=await found('web: App Service\ndb: "Orders database\\nAzure SQL Database"\nweb -> db: query')
  assert.deepEqual(d2.map(w=>w.id),['web','db'])
  assert.match(d2[0].message,/no icon.*icon: azure:app-services/i)
  assert.match(d2[1].message,/icon: azure:sql-database/)
  const native=await found('# azweave: 0.7\nweb: App Service\ndb: Azure SQL Database\nweb -> db: query','azweave')
  assert.match(native[0].message,/service: azure\.app-service/)
  assert.match(native[1].message,/service: azure\.sql-database/)
})

test('a declared service, a chosen icon, a group and an ordinary word raise nothing',async()=>{
  assert.deepEqual(await found('# azweave: 0.7\nweb: App Service {service: azure.app-service}\n','azweave'),[])
  // A resource type without a profile is declared, even though it has no artwork.
  assert.deepEqual(await found('# azweave: 0.7\nweb: App Service {service: Microsoft.Web/sites}\n','azweave'),[])
  assert.deepEqual(await found('web: App Service {icon: azure:app-services}\nnet: Virtual network {api: Orders API}'),[])
  assert.deepEqual(await found('a: Company policy\nb: Monitor stock\nc: Release notebook\nd: Sales pipeline\ne: Natural language\nf: Customers'),[])
  assert.deepEqual(await found('shape: sequence_diagram\napi: App Service\ndb: Azure SQL Database\napi -> db: query'),[])
})

test('common names and abbreviations resolve to the service a person means',()=>{
  for(const [label,id] of Object.entries({
    'Azure App Service':'azure.app-service','Azure Functions':'azure.functions','Function App':'azure.functions',
    'Azure SQL':'azure.sql-database','SQL Managed Instance':'azure.sql-managed-instance','AKS cluster':'azure.kubernetes-service',
    'Azure Front Door':'azure.front-door','Application Gateway + WAF':'azure.application-gateway','API Management':'azure.api-management',
    'Key Vault':'azure.key-vault','Cosmos DB':'azure.cosmos-db','Blob Storage':'azure.storage-account','Azure Storage':'azure.storage-account',
    'Service Bus queue':'azure.service-bus','Event Hubs':'azure.event-hubs','Container Apps':'azure.container-apps',
    'Microsoft Entra ID':'entra.entra-id','Azure OpenAI':'azure.openai','Azure AI Search':'azure.ai-search','Azure Monitor':'azure.monitor',
    'Azure Cache for Redis':undefined,'Private endpoint':'azure.private-endpoint','Azure Database for PostgreSQL':'azure.postgresql-flexible-server',
    'App Service integration subnet':undefined,'Business apps':undefined,'Data lakehouse':undefined,'Private DNS zone':'azure.dns',
    'Fabric Lakehouse':'fabric.lakehouse','Orders API':undefined,'Web app':undefined,'Database':undefined
  }))assert.equal(namedService(label)?.service,id,label)
})

test('check_draft tells the assistant to declare the services before showing the drawing',async()=>{
  const text='# azweave: 0.7\nweb: App Service\ndb: Azure SQL Database\nweb -> db: query\n',map={expectedNodes:['web','db'],expectedEdges:[{src:'web',dst:'db'}]}
  const draft=await checkDraft({text,format:'azweave'},map)
  assert.equal(draft.status,'open-items')
  assert.match(draft.next,/^Declare the services/)
  assert.equal(draft.warnings.filter(w=>w.code===code).length,2)
  const fixed=await checkDraft({text:text.replace('App Service','App Service {service: azure.app-service}').replace('SQL Database','SQL Database {service: azure.sql-database}'),format:'azweave'},map)
  assert.doesNotMatch(fixed.next,/Declare the services/)
  // Declaring them is also what lets review ask about them.
  assert.ok(fixed.forCustomer.length>draft.forCustomer.length)
})
