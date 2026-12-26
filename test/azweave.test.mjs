import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {compileAzWeave,since,modelSignature,durationSeconds,serviceFields,boundaryFields,edgeFields,goals} from '../src/core/azweave.mjs'
import schema from '../schemas/azweave-model.schema.json' with {type:'json'}
import {inspect} from '../src/core/inspect.mjs'
import {catalogRevision} from '../src/intelligence/services.mjs'
import {runD2,disposeD2} from '../src/core/d2-engine.mjs'

test('semantic maps compile to real D2 shapes and scoped edges',async t=>{
  t.after(disposeD2)
  const result=compileAzWeave(`# azweave: 0.1
requirements: { availability: 99.95%; recovery-time: 4h; recovery-point: 15m; data-residency: EU }
cloud: Azure {
  boundary: vnet; address-space: 10.1.0.0/16
  api: "Orders" {service: azure.app-service; identity: system-assigned; region: westeurope; sku: P1v3; style.opacity: 1}
  api -> _.db: Read { authentication: managed-identity; connectivity: private; protocol: TDS }
}
db: { service: azure.sql-database; redundancy: zone }
`)
  assert.deepEqual(result.warnings,[])
  assert.deepEqual(result.model,{
    version:'0.1',
    catalog:catalogRevision,
    services:[
      {id:'cloud.api',service:'azure.app-service',icon:'azure:app-services',catalogId:'azure.app-service',resourceType:'Microsoft.Web/sites',identity:'system-assigned',region:'westeurope',sku:'P1v3'},
      {id:'db',service:'azure.sql-database',icon:'azure:sql-database',catalogId:'azure.sql-database',resourceType:'Microsoft.Sql/servers/databases',redundancy:'zone'}
    ],
    connections:[{src:'cloud.api',dst:'db',arrow:'->',authentication:'managed-identity',connectivity:'private',protocol:'TDS'}],
    boundaries:[{id:'cloud',boundary:'vnet','address-space':'10.1.0.0/16'}],
    requirements:{availability:'99.95%','recovery-time':'4h','recovery-point':'15m','data-residency':'EU'}
  })
  const {shapes,edges}=await runD2({text:result.text,check:true})
  assert.deepEqual(shapes.map(s=>s.id).sort(),['cloud','cloud.api','db'])
  assert.deepEqual(edges.map(e=>[e.src,e.dst,e.label]),[['cloud.api','db','Read']])
  for(const {id,icon} of result.model.services)assert.equal(shapes.find(s=>s.id===id).icon,icon)
})

test('ordinary D2 and rich strings pass through byte for byte',()=>{
  const source=`# service: azure.app-service
vars: {service: demo; region: test}
""" # comment with "quotes" and }
service: azure.app-service
"""
group: {region: Region; identity: Person; service: {a -> b}}
note: ||md
  # azweave: 9
  | a | b |
  { service: azure.sql-database; # }
||
client: "a -> b; # { }" {tooltip: 'literal; # }'}
client -> group.region: Read
(client -> group.region)[0].style.stroke: red`
  const {text,model}=compileAzWeave(source)
  assert.equal(text,source)
  assert.deepEqual(model.services,[])
  assert.deepEqual(model.connections.at(-1),{src:'client',dst:'group.region',arrow:'->'})
})

test('source offsets survive adjacent deletions, CRLF, generated icons and Unicode',()=>{
  const source=`requirements: { # keep me
  availability: 99%
}
app: "🌍" {service: azure.app-services;sku: B1;region: eastus;style.fill: red} # still here
app -> b -> c: "query" {protocol: https;style.stroke: blue}`.replaceAll('\n','\r\n')
  const {text,mapOffset,model}=compileAzWeave(source)
  assert.equal(model.services[0].icon,'azure:app-services')
  assert.deepEqual(model.connections,[{src:'app',dst:'b',arrow:'->',protocol:'https'},{src:'b',dst:'c',arrow:'->',protocol:'https'}])
  for(const token of ['# keep me','app:','"🌍"','style.fill: red','# still here','app ->','style.stroke: blue']){
    const start=text.indexOf(token)
    assert.equal(mapOffset(start),source.indexOf(token))
    assert.equal(mapOffset(start+token.length),source.indexOf(token)+token.length)
  }
  assert.ok(text.includes('# keep me'))
  assert.equal(mapOffset(text.indexOf('icon:')),source.indexOf('service:'))
  assert.equal(mapOffset(text.length),source.length)
  assert.throws(()=>mapOffset(-1),RangeError)
})

test('mixed chains carry annotations per segment and preserve D2 arrow semantics',async t=>{
  t.after(disposeD2)
  const source=`"a" <-- b ---> c -- d <-> e: "Read -> write" {
    protocol: HTTPS; authentication: 'managed-identity'; connectivity: private; style.stroke: red
  }
  (a <- b)[0].style.stroke: blue`
  const {model,edges,warnings}=await runD2({text:source,sourceFormat:'azweave',check:true})
  assert.deepEqual(warnings,[])
  assert.deepEqual(model.connections,[
    {src:'b',dst:'a',arrow:'<-'},
    {src:'b',dst:'c',arrow:'->'},
    {src:'c',dst:'d',arrow:'--'},
    {src:'d',dst:'e',arrow:'<->'}
  ].map(edge=>({...edge,protocol:'HTTPS',authentication:'managed-identity',connectivity:'private'})))
  assert.deepEqual(edges.map(e=>[e.src,e.dst,e.srcArrow,e.dstArrow]),[
    ['a','b','triangle','none'],['b','c','none','triangle'],
    ['c','d','none','none'],['d','e','triangle','triangle']
  ])
  assert.ok(edges.every(e=>e.label==='Read -> write'))
})

test('dotted paths, parent maps and quoted IDs resolve like D2',async t=>{
  t.after(disposeD2)
  const source=`a.b: {
    c: {service: azure.app-service}
    c -> _.d: {protocol: TDS}
    _.team."east.zone": {
      "api": {service: azure.sql-database}
      api -> _._.d
    }
  }
  A.team."east.zone"."API" -> a.b.c
  "it's" -> 'a"b'
  a\\.b -> "a.b"`
  const {model,edges,shapes}=await runD2({text:source,sourceFormat:'azweave',check:true})
  assert.deepEqual(model.services.map(s=>s.id),['a.b.c','a.team."east.zone".api'])
  assert.deepEqual(model.connections[0],{src:'a.b.c',dst:'a.d',arrow:'->',protocol:'TDS'})
  for(const {id,icon} of model.services)assert.equal(shapes.find(s=>s.id===id)?.icon,icon)
  assert.deepEqual(model.connections.map(e=>[e.src,e.dst]),edges.map(e=>[e.src,e.dst]))
})

test('literal punctuation in labels and custom block fences cannot hide declarations',async t=>{
  t.after(disposeD2)
  const labels=`foo: 12 " screen
bar: Name [preview
note: |~!md
  | text | # fake
  { service: azure.typo; a -> b }
~!|
`
  const {text,model}=compileAzWeave(labels+`"api": {service: azure.app-service}
api -> foo: {protocol: HTTPS}`)
  assert.ok(text.startsWith(labels))
  assert.deepEqual(model.services.map(s=>s.id),['api'])
  assert.deepEqual(model.connections,[{src:'api',dst:'foo',arrow:'->',protocol:'HTTPS'}])
  const {shapes}=await runD2({text,check:true})
  assert.deepEqual(shapes.map(s=>s.id).sort(),['api','bar','foo','note'])
})

test('duplicate declarations merge in source order without stale derived icons',async t=>{
  t.after(disposeD2)
  const {model,warnings,text}=compileAzWeave(`requirements: {availability: 99%; recovery-time: 1h}
requirements: {availability: 99.9%; recovery-point: 0}
a: {boundary: vnet; region: west; "api": {service: azure.app-service; sku: B1}}
"a": {boundary: subnet; address-space: 10.0.0.0/16}
A.api: {service: azure.sql-database; region: east}`)
  assert.deepEqual(warnings.map(w=>[w.code,w.id]),[
    ['duplicate-requirements','requirements'],['duplicate-id','a'],['duplicate-id','a.api']
  ])
  assert.deepEqual(model.requirements,{availability:'99.9%','recovery-time':'1h','recovery-point':'0'})
  assert.deepEqual(model.boundaries,[{id:'a',boundary:'subnet',region:'west','address-space':'10.0.0.0/16'}])
  assert.deepEqual(model.services,[{id:'a.api',service:'azure.sql-database',icon:'azure:sql-database',catalogId:'azure.sql-database',resourceType:'Microsoft.Sql/servers/databases',sku:'B1',region:'east'}])
  assert.doesNotMatch(text,/app-services/)
  const {shapes}=await runD2({text,check:true})
  assert.equal(shapes.find(s=>s.id==='a.api').icon,'azure:sql-database')
  const unknown=compileAzWeave('a: {service: azure.app-service}; a: {service: unknown}')
  assert.doesNotMatch(unknown.text,/icon:/)
  assert.equal(unknown.model.services[0].icon,null)
})

test('a boundary with a service keeps fields in their respective records',()=>{
  const {model}=compileAzWeave('g: {service: azure.app-service; sku: B1; boundary: subnet; region: west; address-space: 10.0.0.0/16}')
  assert.deepEqual(model.services,[{id:'g',service:'azure.app-service',icon:'azure:app-services',catalogId:'azure.app-service',resourceType:'Microsoft.Web/sites',sku:'B1',region:'west'}])
  assert.deepEqual(model.boundaries,[{id:'g',boundary:'subnet',region:'west','address-space':'10.0.0.0/16'}])
})

test('earlier catalog IDs compile as aliases with the same icon and a hint',()=>{
  const canonical=compileAzWeave('bus: {service: azure.service-bus}')
  const alias=compileAzWeave('bus: {service: azure.azure-service-bus}')
  assert.deepEqual(canonical.warnings,[])
  assert.equal(alias.text,canonical.text)
  assert.deepEqual(alias.model.services,[{id:'bus',service:'azure.azure-service-bus',icon:'azure:azure-service-bus',catalogId:'azure.service-bus',resourceType:'Microsoft.ServiceBus/namespaces'}])
  assert.deepEqual(alias.warnings.map(w=>[w.code,w.id]),[['alias-service','bus']])
  assert.match(alias.warnings[0].message,/^Line 1: .*prefer azure\.service-bus/)
  const unknown=compileAzWeave('x: {service: azure.nope}')
  assert.equal(unknown.model.services[0].catalogId,null)
  assert.match(unknown.model.catalog,/^[\da-f]{8}$/)
})

for(const [product,code,resourceType] of [
  ['container-apps','worker-container-app','Microsoft.App/containerApps'],
  ['static-web-apps','static-apps','Microsoft.Web/staticSites'],
  ['virtual-machine','virtual-machine','Microsoft.Compute/virtualMachines'],
  ['virtual-machine-scale-set','vm-scale-sets','Microsoft.Compute/virtualMachineScaleSets'],
  ['container-registry','container-registries','Microsoft.ContainerRegistry/registries'],
  ['application-gateway','application-gateways','Microsoft.Network/applicationGateways'],
  ['front-door','front-door-and-cdn-profiles','Microsoft.Cdn/profiles'],
  ['load-balancer','load-balancers','Microsoft.Network/loadBalancers'],
  ['web-application-firewall-policy','web-application-firewall-policies-waf','Microsoft.Network/ApplicationGatewayWebApplicationFirewallPolicies'],
  ['firewall','firewalls','Microsoft.Network/azureFirewalls'],
  ['network-security-group','network-security-groups','Microsoft.Network/networkSecurityGroups'],
  ['dns','dns-zones','Microsoft.Network/dnsZones'],
  ['bastion','bastions','Microsoft.Network/bastionHosts'],
  ['vpn-gateway','virtual-network-gateways','Microsoft.Network/virtualNetworkGateways'],
  ['expressroute-circuit','expressroute-circuits','Microsoft.Network/expressRouteCircuits'],
  ['nat-gateway','nat','Microsoft.Network/natGateways'],
  ['postgresql-flexible-server','azure-database-postgresql-server','Microsoft.DBForPostgreSql/flexibleServers'],
  ['mysql-flexible-server','azure-database-mysql-server','Microsoft.DBForMySql/flexibleServers'],
  ['sql-managed-instance','sql-managed-instance','Microsoft.Sql/managedInstances'],
  ['managed-redis','azure-managed-redis','Microsoft.Cache/redisEnterprise'],
  ['event-grid','event-grid-topics','Microsoft.EventGrid/topics'],
  ['logic-apps','logic-apps','Microsoft.Logic/workflows'],
  ['log-analytics-workspace','log-analytics-workspaces','Microsoft.OperationalInsights/workspaces'],
  ['user-assigned-managed-identity','managed-identities','Microsoft.ManagedIdentity/userAssignedIdentities']
])test(`azure.${product} compiles with its icon and ARM type`,()=>{
  const service=`azure.${product}`
  const {model,warnings}=compileAzWeave(`x: {service: ${service}}`)
  assert.deepEqual(warnings,[])
  assert.deepEqual(model.services,[{id:'x',service,icon:`azure:${code}`,catalogId:service,resourceType}])
})

// Fabric and Power Platform items, Foundry Models and Foundry Tools have no ARM type.
for(const [service,icon,resourceType] of [
  ['fabric.warehouse','fabric:data-warehouse-item',null],
  ['fabric.eventhouse','fabric:eventhouse',null],
  ['fabric.eventstream','fabric:eventstream',null],
  ['fabric.notebook','fabric:notebook',null],
  ['fabric.dataflow-gen2','fabric:dataflow-gen2',null],
  ['fabric.mirrored-database','fabric:mirrored-generic-database',null],
  ['azure.databricks','azure:azure-databricks','Microsoft.Databricks/workspaces'],
  ['azure.data-explorer','azure:azure-data-explorer-clusters','Microsoft.Kusto/clusters'],
  ['azure.stream-analytics','azure:stream-analytics-jobs','Microsoft.StreamAnalytics/streamingjobs'],
  ['azure.foundry-models','azure:foundry-models',null],
  ['azure.foundry-tools','azure:cognitive-services',null],
  ['azure.speech','azure:speech-services','Microsoft.CognitiveServices/accounts'],
  ['azure.document-intelligence','azure:form-recognizers','Microsoft.CognitiveServices/accounts'],
  ['azure.content-safety','azure:content-safety','Microsoft.CognitiveServices/accounts'],
  ['azure.language','azure:language','Microsoft.CognitiveServices/accounts'],
  ['azure.machine-learning','azure:azure-machine-learning','Microsoft.MachineLearningServices/workspaces'],
  ['power.power-apps','power:power-apps',null],
  ['power.power-automate','power:power-automate',null],
  ['power.dataverse','power:dataverse',null],
  // Defender for Cloud, Azure Policy and Entra External ID have no single representative ARM type.
  ['azure.sentinel','azure:azure-sentinel','Microsoft.SecurityInsights/onboardingStates'],
  ['azure.defender-for-cloud','azure:microsoft-defender-for-cloud',null],
  ['azure.ddos-protection-plan','azure:ddos-protection-plans','Microsoft.Network/ddosProtectionPlans'],
  ['azure.policy','azure:policy',null],
  ['azure.entra-external-id','azure:external-id',null],
  ['azure.recovery-services-vault','azure:recovery-services-vaults','Microsoft.RecoveryServices/vaults'],
  ['azure.backup-vault','azure:backup-vault','Microsoft.DataProtection/backupVaults'],
  ['azure.managed-grafana','azure:azure-managed-grafana','Microsoft.Dashboard/grafana'],
  ['azure.automation-account','azure:automation-accounts','Microsoft.Automation/automationAccounts']
])test(`${service} compiles with its icon and resource type`,()=>{
  const {model,warnings}=compileAzWeave(`x: {service: ${service}}`)
  assert.deepEqual(warnings,[])
  assert.deepEqual(model.services,[{id:'x',service,icon,catalogId:service,resourceType}])
})

test('Azure resource types are valid services, mapped to a profile only when unambiguous',async t=>{
  t.after(disposeD2)
  const plain=compileAzWeave('cache: "Session cache" {service: Microsoft.Cache/redis; sku: Standard}\napi -> cache')
  assert.deepEqual(plain.warnings,[])
  assert.deepEqual(plain.model.services,[{id:'cache',service:'Microsoft.Cache/redis',icon:null,catalogId:null,resourceType:'Microsoft.Cache/Redis',sku:'Standard'}])
  assert.doesNotMatch(plain.text,/service:|icon:|sku:/)
  const {shapes}=await runD2({text:plain.text,check:true})
  assert.deepEqual(shapes.map(s=>s.id).sort(),['api','cache'])

  const custom=compileAzWeave('cache: {service: microsoft.cache/REDIS; icon: "azure:cache-redis"}')
  assert.equal(custom.model.services[0].resourceType,'Microsoft.Cache/Redis')
  assert.match(custom.text,/icon: "azure:cache-redis"/)

  const mapped=compileAzWeave('bus: {service: microsoft.servicebus/NAMESPACES}')
  assert.equal(mapped.text,compileAzWeave('bus: {service: azure.service-bus}').text)
  assert.deepEqual(mapped.model.services[0],{id:'bus',service:'microsoft.servicebus/NAMESPACES',icon:'azure:azure-service-bus',catalogId:'azure.service-bus',resourceType:'Microsoft.ServiceBus/namespaces'})
  assert.deepEqual(mapped.warnings.map(w=>w.code),['catalog-service'])
  assert.match(mapped.warnings[0].message,/prefer service: azure\.service-bus/)

  const shared=compileAzWeave('web: {service: microsoft.web/SITES}')
  assert.deepEqual(shared.model.services[0],{id:'web',service:'microsoft.web/SITES',icon:null,catalogId:null,resourceType:'Microsoft.Web/sites'})
  assert.deepEqual(shared.warnings.map(w=>w.code),['shared-resource-type'])
  assert.match(shared.warnings[0].message,/azure\.app-service, azure\.functions/)

  const accounts=compileAzWeave('ai: {service: Microsoft.CognitiveServices/accounts}')
  assert.deepEqual(accounts.model.services[0],{id:'ai',service:'Microsoft.CognitiveServices/accounts',icon:null,catalogId:null,resourceType:'Microsoft.CognitiveServices/accounts'})
  assert.deepEqual(accounts.warnings.map(w=>w.code),['shared-resource-type'])
  assert.match(accounts.warnings[0].message,/used by azure\.speech, azure\.document-intelligence, azure\.content-safety, azure\.language, azure\.foundry, azure\.openai\./)

  // Classic CDN, ExpressRoute gateways, Azure Cache for Redis Enterprise and
  // Foundry hubs share these types, so the single profile is suggested, not chosen.
  for(const [type,service] of [['Microsoft.Cdn/profiles','azure.front-door'],['Microsoft.Network/virtualNetworkGateways','azure.vpn-gateway'],['Microsoft.Cache/redisEnterprise','azure.managed-redis'],['Microsoft.MachineLearningServices/workspaces','azure.machine-learning']]){
    const {model,warnings}=compileAzWeave(`x: {service: ${type}}`)
    assert.deepEqual(model.services[0],{id:'x',service:type,icon:null,catalogId:null,resourceType:type})
    assert.deepEqual(warnings.map(w=>w.code),['shared-resource-type'])
    assert.match(warnings[0].message,new RegExp(`outside the catalog\\. Use ${service.replace('.','\\.')} if`))
  }

  const typo=compileAzWeave('cache: {service: Microsoft.Cache/rediss}')
  assert.deepEqual(typo.warnings.map(w=>w.code),['unknown-service'])
  assert.match(typo.warnings[0].message,/Did you mean Microsoft\.Cache\/Redis\?/)
  assert.deepEqual(typo.model.services[0],{id:'cache',service:'Microsoft.Cache/rediss',icon:null,catalogId:null,resourceType:null})
  assert.match(compileAzWeave('x: {service: Nope.Nothing/at-all-here}').warnings[0].message,/Use a catalog ID/)
})

test('a management group is a boundary, and services without a profile use their resource type',()=>{
  const group=compileAzWeave('platform: "Platform" {boundary: management-group; icon: "azure:management-groups"; vault: {service: azure.backup-vault}}')
  assert.deepEqual(group.warnings,[])
  assert.deepEqual(group.model.boundaries,[{id:'platform',boundary:'management-group'}])
  assert.deepEqual(group.model.services.map(s=>s.id),['platform.vault'])
  // Azure Site Recovery replicates into a Recovery Services vault.
  const vault=compileAzWeave('dr: {service: Microsoft.RecoveryServices/vaults}')
  assert.deepEqual(vault.warnings.map(w=>w.code),['catalog-service'])
  assert.equal(vault.model.services[0].catalogId,'azure.recovery-services-vault')
  // Managed Prometheus stores metrics in an Azure Monitor workspace.
  const metrics=compileAzWeave('metrics: {service: Microsoft.Monitor/accounts}')
  assert.deepEqual(metrics.warnings,[])
  assert.deepEqual(metrics.model.services,[{id:'metrics',service:'Microsoft.Monitor/accounts',icon:null,catalogId:null,resourceType:'Microsoft.Monitor/accounts'}])
})

test('0.2 opts into the version gate without changing Orders API compilation',async()=>{
  const source=await readFile(new URL('../examples/Orders API.azweave',import.meta.url),'utf8')
  const original=compileAzWeave(source)
  const next=compileAzWeave(source.replace('# azweave: 0.1','# azweave: 0.2'))
  assert.equal(original.model.version,'0.1')
  assert.deepEqual(next.model,{...original.model,version:'0.2'})
  assert.equal(next.text,original.text.replace('# azweave: 0.1','# azweave: 0.2'))
  assert.deepEqual(next.warnings,[])
  assert.equal(compileAzWeave('a').model.version,'0.1')
  assert.equal(since('0.1','0.2'),false)
  assert.equal(since('0.2','0.2'),true)
  assert.equal(since('0.2','0.1'),true)
})

const performanceSource=`requirements: {latency: 200ms; throughput: 500/s}
api: {service: azure.app-service; owner: "API team"; environment: staging; sku: P1v3; tier: "Premium v3"}
zone: {boundary: subscription; owner: Platform; db: {service: azure.sql-database}}
api -> zone.db: Read {connectivity: private; data: confidential; encryption: "TLS 1.2"}`

test('0.2 service, boundary, connection and performance fields are model facts only',async t=>{
  t.after(disposeD2)
  const {model,text,warnings}=compileAzWeave('# azweave: 0.2\n'+performanceSource)
  assert.deepEqual(warnings,[])
  assert.deepEqual(model.requirements,{latency:'200ms',throughput:'500/s'})
  assert.deepEqual(model.services[0],{id:'api',service:'azure.app-service',icon:'azure:app-services',catalogId:'azure.app-service',
    resourceType:'Microsoft.Web/sites',owner:'API team',environment:'staging',sku:'P1v3',tier:'Premium v3'})
  assert.deepEqual(model.boundaries,[{id:'zone',boundary:'subscription',owner:'Platform'}])
  assert.deepEqual(model.connections,[{src:'api',dst:'zone.db',arrow:'->',connectivity:'private',data:'confidential',encryption:'TLS 1.2'}])
  assert.doesNotMatch(text,/\b(?:latency|throughput|owner|environment|tier|data|encryption):/)
  const {shapes,edges}=await runD2({text,check:true})
  assert.deepEqual(shapes.map(s=>s.id).sort(),['api','zone','zone.db'])
  assert.deepEqual(edges.map(e=>[e.src,e.dst,e.label]),[['api','zone.db','Read']])
})

test('0.1 and headerless sources retain D2 children and unknown requirements',async t=>{
  t.after(disposeD2)
  for(const header of ['# azweave: 0.1\n','']){
    const {model,text,warnings}=compileAzWeave(header+performanceSource)
    assert.deepEqual(warnings.map(w=>w.code),['unknown-requirement','unknown-requirement'])
    assert.deepEqual(model.requirements,{})
    assert.equal(model.services[0].owner,undefined)
    assert.deepEqual(model.boundaries,[{id:'zone',boundary:'subscription'}])
    assert.deepEqual(model.connections,[{src:'api',dst:'zone.db',arrow:'->',connectivity:'private'}])
    // Unknown D2 edge attributes pass through verbatim. Render the node maps separately.
    assert.match(text,/data: confidential; encryption: "TLS 1.2"/)
    const {shapes}=await runD2({text:text.slice(0,text.indexOf('api ->')),check:true})
    for(const id of ['api.owner','api.environment','api.tier','zone.owner'])assert.ok(shapes.some(s=>s.id===id),id)
  }
})

test('0.2 validates classifications and rates, and ignores invalid targets even after duplicates',()=>{
  const compile=body=>compileAzWeave('# azweave: 0.2\n'+body)
  for(const data of ['public','internal','confidential','restricted']){
    const {warnings,model}=compile(`a -> b -> c: {data: ${data}}`)
    assert.deepEqual(warnings,[])
    assert.deepEqual(model.connections.map(c=>c.data),[data,data])
  }
  for(const rate of ['500/s','0.5 / m','1/h'])assert.deepEqual(compile(`requirements: {throughput: ${rate}}`).warnings,[])
  for(const rate of ['fast','5','5/d','0.1/S','-1/m','1./s','12e3/h'])assert.equal(compile(`requirements: {throughput: ${rate}}`).warnings[0].code,'invalid-field',rate)
  const {warnings,model}=compile(`requirements: {latency: 1s; throughput: 500/s}
requirements: {latency: fast; throughput: fast}
a -> b: {data: public; data: secret}`)
  assert.deepEqual(warnings.map(w=>w.code),['duplicate-requirements','invalid-field','invalid-field','invalid-field','duplicate-field'])
  assert.match(warnings[3].message,/data: .*public, internal, confidential, restricted/)
  assert.deepEqual(model.requirements,{})
  assert.deepEqual(model.connections,[{src:'a',dst:'b',arrow:'->'}])
})

test('latency accepts milliseconds while recovery goals keep their original duration grammar',()=>{
  for(const [value,seconds] of [['200ms',0.2],['1.5 MS',0.0015],['1s250ms',1.25],['1 minute 500ms',60.5],['PT1M',60],['0',0]]){
    assert.equal(durationSeconds(value),seconds,value)
    assert.deepEqual(compileAzWeave(`# azweave: 0.2\nrequirements: {latency: ${value}}`).warnings,[])
  }
  for(const value of ['ms','2m s','PT2MS','1msx','1.5','-1ms'])assert.equal(durationSeconds(value),null,value)
  for(const key of ['recovery-time','recovery-point']){
    assert.equal(durationSeconds('200ms',key),null)
    assert.equal(durationSeconds('1.5 minutes',key),90)
    for(const version of ['0.1','0.2'])
      assert.equal(compileAzWeave(`# azweave: ${version}\nrequirements: {${key}: 200ms}`).warnings[0].code,'invalid-field')
  }
})

test('new typo suggestions and scope diagnostics apply only in 0.2',()=>{
  const source=`api: {service: azure.app-service; enviroment: dev; teir: x}
zone: {boundary: subnet; onwer: Ops}
api -> db: {daat: public; encrpytion: TLS}
requirements: {latncy: 50ms; throughpt: 50/s}
api.owner: Team`
  const {warnings}=compileAzWeave('# azweave: 0.2\n'+source)
  assert.deepEqual(warnings.slice(0,-1).map(w=>w.message.match(/Did you mean "([^"]+)"\?$/)?.[1]),
    ['environment','tier','owner','data','encryption','latency','throughput'])
  assert.equal(warnings.at(-1).code,'unsupported-scope')
  assert.match(warnings.at(-1).message,/a service or boundary map/)
  const old=compileAzWeave(source)
  assert.deepEqual(old.warnings.map(w=>w.code),['unknown-requirement','unknown-requirement'])
  assert.ok(old.warnings.every(w=>!w.message.includes('Did you mean')))
})

test('the model schema covers all exported semantic fields, including 0.2 constraints',()=>{
  for(const [section,fields] of [['services',serviceFields],['boundaries',boundaryFields],['connections',edgeFields],['requirements',goals]]){
    const rule=schema.properties[section]
    for(const name of fields)assert.equal((rule.items??rule).properties[name].type,'string',`${section}.${name}`)
  }
  assert.deepEqual(schema.properties.connections.items.properties.data.enum,['public','internal','confidential','restricted'])
  const rate=new RegExp(schema.properties.requirements.properties.throughput.pattern)
  assert.match('1.5 / h',rate)
  assert.doesNotMatch('fast',rate)
})

const decisions=`decisions: {
  sql-auth: "Use managed identity from the API to SQL" {
    status: agreed
    on: "api -> db"
    owner: "Data platform team"
    date: 2026-12-10
    rationale: "Removes stored database passwords."
    rule: managed-sql
  }
  sql-network: "Keep SQL public during the pilot" {
    status: proposed
    on: db
  }
}
`
const topology=`api: "Orders API" {service: azure.app-service}
db: {service: azure.sql-database}
api -> db: Insert
`

test('0.2 decisions compile into the model and leave only the diagram in D2',async t=>{
  t.after(disposeD2)
  const source='# azweave: 0.2\n'+decisions+topology
  const {text,model,warnings}=compileAzWeave(source)
  assert.deepEqual(warnings,[])
  assert.deepEqual(model.decisions,[
    {id:'sql-auth',title:'Use managed identity from the API to SQL',status:'agreed',on:{src:'api',dst:'db'},owner:'Data platform team',
      date:'2026-12-10',rationale:'Removes stored database passwords.',rule:'managed-sql',line:3},
    {id:'sql-network',title:'Keep SQL public during the pilot',status:'proposed',on:{node:'db'},line:11}
  ])
  assert.doesNotMatch(text,/decisions|sql-auth|sql-network|status|managed-sql|pilot/)
  const {shapes,edges}=await runD2({text,check:true})
  assert.deepEqual(shapes.map(s=>s.id).sort(),['api','db'])
  assert.deepEqual(edges.map(e=>[e.src,e.dst]),[['api','db']])
  assert.deepEqual((await inspect(source,{format:'azweave'})).warnings,[])
})

test('decisions stay an ordinary D2 container in 0.1 and headerless files',async t=>{
  t.after(disposeD2)
  for(const header of ['# azweave: 0.1\n','']){
    const source=header+decisions+'api -> db'
    const {text,model,warnings}=compileAzWeave(source)
    assert.equal(text,source)
    assert.deepEqual(warnings,[])
    assert.equal(Object.hasOwn(model,'decisions'),false)
    const {shapes}=await runD2({text,check:true})
    for(const id of ['decisions','decisions.sql-auth','decisions.sql-auth.status','decisions.sql-network.on'])
      assert.ok(shapes.some(s=>s.id===id),id)
  }
  const nested=compileAzWeave('# azweave: 0.2\ncloud: {decisions: {a: A {status: agreed}}}\ndecisions: Text')
  assert.equal(Object.hasOwn(nested.model,'decisions'),false)
  assert.match(nested.text,/status: agreed/)
})

test('decision fields report invalid values, unknown rules and broken references',()=>{
  const codes=body=>compileAzWeave(`# azweave: 0.2\ndecisions: {\n${body}\n}`).warnings.map(w=>[w.code,w.id])
  assert.deepEqual(codes('a: A {status: maybe}'),[['invalid-field','a']])
  assert.deepEqual(codes('a: A {status: agreed; date: 10/12/2026}'),[['invalid-field','a']])
  assert.deepEqual(codes('a: A {status: agreed; date: 2026-02-30}'),[['invalid-field','a']])
  assert.deepEqual(codes('a: A {status: agreed; rule: no-such-rule}'),[['unknown-rule','a']])
  assert.deepEqual(codes('a: A {status: agreed; rule: managed-sql}\nb: B {status: agreed; rule: lake-model}'),[])
  // Model-based review rules are guidance IDs too.
  assert.deepEqual(codes('a: A {status: agreed; rule: residency-region}\nb: B {status: agreed; rule: content-safety}'),[])
  assert.deepEqual(codes('a: A {status: agreed; supersedes: b}'),[['unknown-supersedes','a']])
  assert.deepEqual(codes('b: B {status: agreed; supersedes: a}\na: A {status: superseded}'),[])
  assert.deepEqual(codes('a: {status: agreed}\nb {status: agreed}\nc: |md x| {status: agreed}'),[['missing-title','a'],['missing-title','b'],['missing-title','c']])
  assert.deepEqual(codes('a: A'),[['invalid-field','a']])
  assert.deepEqual(codes('Bad_ID: A {status: agreed}\nx -> y: A {status: agreed}'),[['invalid-field','Bad_ID'],['invalid-field','x -> y']])
  assert.deepEqual(codes('a: A {status: agreed; owner: |md x|; stauts: agreed; owner: {x}; date: 2026-01-01; date: 2026-01-02}'),
    [['invalid-field','a'],['unknown-field','a'],['invalid-field','a'],['duplicate-field','a']])
  for(const on of ['"a -> b -> c"','"a <- b"','"a -- b"','"a <-> b"','"a ->"','"-> b"','"a; b"','"a: b"','"(a -> b)[0]"','"a # b"','"\\"a"'])
    assert.deepEqual(codes(`a: A {status: agreed; on: ${on}}`),[['invalid-field','a']],on)
  const {model,warnings}=compileAzWeave(`# azweave: 0.2
decisions: {
  a: First {status: proposed; owner: Team}
  a: Second {status: agreed}
  b: "No status" {status: maybe; date: soon; on: "a -> b -> c"}
}`)
  assert.deepEqual(warnings.map(w=>w.code),['duplicate-decision','invalid-field','invalid-field','invalid-field'])
  assert.match(warnings[0].message,/^Line 4: .*last one wins/)
  assert.deepEqual(model.decisions,[{id:'a',title:'Second',status:'agreed',line:4},{id:'b',title:'No status',line:5}])
})

test('decision targets follow D2 scoping and spelling; rationale accepts block strings',()=>{
  const {model,warnings,text}=compileAzWeave(`# azweave: 0.2
decisions: {
  first: "Above the diagram" {
    status: agreed
    on: "CLOUD.API -> cloud.\\"east.zone\\".db"
    rationale: |md
      Removes **stored** passwords.

        - grants stay explicit
    |
  }
  second: 'It''s whole-diagram' {status: rejected; rationale: |\`md inline | text \`|}
  third: Unquoted {status: proposed; on: Cloud.Api}
}
decisions: {
  fourth: Later map {status: proposed; supersedes: first}
}
cloud: {
  api: {service: azure.app-service}
  "east.zone": {db: {service: azure.sql-database}}
  api -> "east.zone".db
}`)
  assert.deepEqual(warnings,[])
  assert.deepEqual(model.services.map(s=>s.id),['cloud.api','cloud."east.zone".db'])
  assert.deepEqual(model.decisions,[
    {id:'first',title:'Above the diagram',status:'agreed',on:{src:'cloud.api',dst:'cloud."east.zone".db'},
      rationale:'Removes **stored** passwords.\n\n  - grants stay explicit',line:3},
    {id:'second',title:"It's whole-diagram",status:'rejected',rationale:'inline | text',line:12},
    {id:'third',title:'Unquoted',status:'proposed',on:{node:'cloud.api'},line:13},
    {id:'fourth',title:'Later map',status:'proposed',supersedes:'first',line:16}
  ])
  assert.doesNotMatch(text,/stored|grants|fourth/)
})

test('a missing decision target passes the compiler and is reported from rendered topology',async t=>{
  t.after(disposeD2)
  const record=on=>`# azweave: 0.2\ndecisions: {a: A {status: agreed; on: ${on}}}\napi -> db\nweb <-> api\ndb -- cache\nlogs <- api`
  const missing=async on=>{
    assert.deepEqual(compileAzWeave(record(on)).warnings,[])
    return (await inspect(record(on),{format:'azweave'})).warnings.filter(w=>w.code==='missing_decision_target').map(w=>w.id)
  }
  for(const on of ['"api -> nowhere"','nowhere','"db -> api"','"logs -> api"'])assert.deepEqual(await missing(on),['a'],on)
  for(const on of ['"api -> db"','db','"web -> api"','"api -> web"','"db -> cache"','"cache -> db"','"api -> logs"'])assert.deepEqual(await missing(on),[],on)
  const {warnings}=await inspect(record('"api -> nowhere"'),{format:'azweave'})
  assert.match(warnings[0].message,/api → nowhere/)
})

test('comments inside a removed decisions map keep their lines in the compiled D2',async t=>{
  t.after(disposeD2)
  const source=`# azweave: 0.2
decisions: { # why we chose this
  # agreed in workshop 1
  sql-auth: "Managed identity" {
    status: agreed # by everyone
    rationale: |md
      # not a comment
    |
  }
  """
  block comment
  """
}
api -> db # later shape`.replaceAll('\n','\r\n')
  const {text,mapOffset,model}=compileAzWeave(source)
  const before=source.split('\r\n'),after=text.split('\r\n')
  assert.equal(after.length,before.length)
  for(const [i,line] of ['# azweave: 0.2','# why we chose this','# agreed in workshop 1','','# by everyone','','','','','"""','  block comment','  """','','api -> db # later shape'].entries())
    assert.equal(after[i].trim(),line.trim(),`line ${i+1}`)
  assert.equal(model.decisions[0].rationale,'# not a comment')
  assert.equal(mapOffset(text.indexOf('api -> db')),source.indexOf('api -> db'))
  const formatted=await runD2({text:source.replaceAll('\r\n','\n'),sourceFormat:'azweave',format:true})
  assert.notEqual(compileAzWeave(formatted.text).model.decisions[0].line,undefined)
  assert.equal(modelSignature(compileAzWeave(formatted.text).model),modelSignature(model))
})

const questions=`questions: {
  sql-network: "Will the API reach SQL over a private endpoint?" {
    status: open
    on: "api -> db"
    owner: "Customer network team"
    rule: private-dns
  }
  rpo-test: "When was restore last tested against 15m?" {
    status: answered
    on: db
    answer: "Never. Test is scheduled for January."
    decision: sql-auth
  }
}
`

test('0.2 questions compile into the model beside the decisions they reference',async t=>{
  t.after(disposeD2)
  const source='# azweave: 0.2\n'+questions+decisions+topology
  const {text,model,warnings}=compileAzWeave(source)
  assert.deepEqual(warnings,[])
  assert.deepEqual(model.questions,[
    {id:'sql-network',text:'Will the API reach SQL over a private endpoint?',status:'open',on:{src:'api',dst:'db'},owner:'Customer network team',rule:'private-dns',line:3},
    {id:'rpo-test',text:'When was restore last tested against 15m?',status:'answered',on:{node:'db'},answer:'Never. Test is scheduled for January.',decision:'sql-auth',line:9}
  ])
  assert.equal(model.decisions.length,2)
  assert.doesNotMatch(text,/questions|decisions|rpo-test|private|January/)
  const {shapes,warnings:rendered}=await inspect(source,{format:'azweave'})
  assert.deepEqual(shapes.map(s=>s.id).sort(),['api','db'])
  assert.deepEqual(rendered,[])
  // The spec's source on its own names a decision that the file does not record.
  const alone=compileAzWeave('# azweave: 0.2\n'+questions+topology)
  assert.deepEqual(alone.warnings.map(w=>[w.code,w.id]),[['unknown-decision','rpo-test']])
  assert.match(alone.warnings[0].message,/^Line 13: /)
  assert.equal(Object.hasOwn(alone.model,'decisions'),false)
})

test('question status defaults to open; answers and decision references are checked',()=>{
  const compile=body=>compileAzWeave(`# azweave: 0.2\nquestions: {\n${body}\n}`)
  const codes=body=>compile(body).warnings.map(w=>[w.code,w.id])
  assert.deepEqual(compile('a: "Which region?"').model.questions,[{id:'a',text:'Which region?',status:'open',line:3}])
  assert.deepEqual(compile('a: "Which region?" {owner: Ops; due: 2027-01-15}').model.questions,[{id:'a',text:'Which region?',status:'open',owner:'Ops',due:'2027-01-15',line:3}])
  assert.deepEqual(codes('a: "Which region?"'),[])
  assert.deepEqual(codes('a: Q {answer: Yes}'),[['answer-without-status','a']])
  assert.deepEqual(codes('a: Q {status: open; answer: Yes}'),[['answer-without-status','a']])
  assert.deepEqual(codes('a: Q {status: dropped; answer: Yes}'),[['answer-without-status','a']])
  assert.deepEqual(codes('a: Q {status: answered; answer: |md\n  **Yes**, from January.\n|}'),[])
  assert.equal(compile('a: Q {status: answered; answer: |md\n  **Yes**, from January.\n|}').model.questions[0].answer,'**Yes**, from January.')
  assert.deepEqual(codes('a: Q {decision: nope}'),[['unknown-decision','a']])
  assert.deepEqual(codes('a: Q {status: agreed; due: 15/01/2027; rule: nope}'),[['invalid-field','a'],['invalid-field','a'],['unknown-rule','a']])
  assert.equal(compile('a: Q {status: agreed}').model.questions[0].status,'open')
  assert.deepEqual(codes('a: {status: open}\na: Again\na: Last {supersedes: a}'),[['missing-text','a'],['duplicate-question','a'],['unknown-field','a'],['duplicate-question','a']])
  const linked=compileAzWeave('# azweave: 0.2\nquestions: {a: Q {status: answered; decision: later}}\ndecisions: {later: D {status: agreed}}')
  assert.deepEqual(linked.warnings,[])
  assert.equal(linked.model.questions[0].decision,'later')
})

test('questions stay an ordinary D2 container in 0.1 and headerless files',async t=>{
  t.after(disposeD2)
  for(const header of ['# azweave: 0.1\n','']){
    const source=header+questions+decisions+'api -> db'
    const {text,model,warnings}=compileAzWeave(source)
    assert.equal(text,source)
    assert.deepEqual(warnings,[])
    assert.equal(Object.hasOwn(model,'questions'),false)
    const {shapes}=await runD2({text,check:true})
    for(const id of ['questions','questions.sql-network','questions.rpo-test.answer','decisions.sql-auth'])assert.ok(shapes.some(s=>s.id===id),id)
  }
})

test('decisions and questions are removed together without moving later lines',async t=>{
  t.after(disposeD2)
  const source=`# azweave: 0.2
questions: {
  # still open
  net: "Private endpoint?" {on: db}
}
first: {service: azure.app-service}
decisions: {
  auth: "Managed identity" {
    status: agreed # agreed
    on: "first -> db"
  }
}
first -> db: Query
questions: {later: "Second map?" {on: nowhere}}
last`
  const {text,model,warnings,mapOffset}=compileAzWeave(source)
  assert.deepEqual(warnings,[])
  const before=source.split('\n'),after=text.split('\n')
  assert.equal(after.length,before.length)
  assert.deepEqual(after.map(line=>line.trim()),['# azweave: 0.2','','# still open','','','first: {icon: "azure:app-services"}','','','# agreed','','','','first -> db: Query','','last'])
  for(const token of ['first:','first -> db: Query','last'])assert.equal(mapOffset(text.indexOf(token)),source.indexOf(token))
  assert.deepEqual(model.questions.map(q=>[q.id,q.line]),[['net',4],['later',14]])
  assert.deepEqual(model.decisions.map(d=>[d.id,d.line]),[['auth',8]])
  const result=await inspect(source,{format:'azweave'})
  assert.deepEqual(result.shapes.map(s=>s.id).sort(),['db','first','last'])
  assert.deepEqual(result.warnings.map(w=>[w.code,w.id]),[['missing_question_target','later']])
  assert.match(result.warnings[0].message,/nowhere/)
})

test('version syntax is checked on the header and editor metadata passes through',()=>{
  assert.throws(()=>compileAzWeave('# azweave: 0.8'),{
    message:'Line 1: Unsupported AzWeave version or malformed header. Use # azweave: 0.1, 0.2, 0.3, 0.4, 0.5, 0.6 or 0.7.'
  })
  for(const header of ['# azweave:','# azweave 0.1','# azweave: 0.1 extra','# azweave: 7','# azweave = 0.1'])
    assert.throws(()=>compileAzWeave(header+'\na'),/Line 1: .*0\.1/)
  for(const source of ['# @azweave: {"version":1}','# azweave: 0.1\r\na','a # azweave: 9'])
    assert.equal(compileAzWeave(source).text,source)
})

test('inactive fields and unsupported D2 scopes explain where to declare semantics',()=>{
  for(const version of ['0.1','0.2']){
    const source=`# azweave: ${version}
api: {region: eastus}
api.identity: system-assigned
*.region: west
classes: {web: {service: azure.app-service}}
vars: {sku: B1}
layers: {other: {db: {service: azure.sql-database}}}
steps.next.api: {region: eastus}
scenarios: {failover: {api: {region: west}}}
(api -> db)[0].protocol: HTTPS
(api -> db)[1]: {connectivity: private}`
    const {text,warnings,model}=compileAzWeave(source)
    assert.equal(text,source)
    assert.deepEqual(model.services,[])
    assert.deepEqual(model.connections,[])
    assert.deepEqual(warnings.map(w=>w.id),['region','api.identity','*.region','service','sku','service','region','region','(api -> db)[0].protocol','connectivity'])
    warnings.forEach(({code,message},i)=>{
      assert.equal(code,'unsupported-scope')
      assert.ok(message.startsWith(`Line ${i+2}: `))
      assert.match(message,/Declare it directly/)
    })
    assert.match(warnings.at(-1).message,/indexed override.*explicit connection/)
  }
})

test('D2 topology checks report unmatched declarations and leave ordinary styling alone',async t=>{
  t.after(disposeD2)
  const draw=extra=>inspect('# azweave: 0.2\n# @layout elk\napi: {service: azure.app-service}\napi -> db: Read {protocol: TDS}\n'+extra,{format:'azweave'})
  const styled=await draw('*: {style.fill: blue}\n(api -> db)[0].style.stroke: red\n"*" -> db: Probe\nscenarios: {other: {api -> db: Write}}')
  assert.deepEqual(styled.warnings,[])
  const wildcard=await draw('* -> db: Probe')
  assert.ok(wildcard.warnings.some(w=>w.code==='unsupported-scope'&&w.id==='* -> db'))
  assert.ok(wildcard.warnings.some(w=>w.code==='unmatched-connection'&&w.id==='api -> db'))
  const hidden=await draw('(api -> db)[0]: null')
  assert.deepEqual(hidden.warnings.map(w=>[w.code,w.id]),[['unmatched-connection','api -> db']])
  assert.ok((await draw('api: null')).warnings.some(w=>w.code==='unmatched-node'&&w.id==='api'))
  await assert.rejects(draw('(api -> db)[0].protocol: HTTPS'),/indexed override.*explicit connection/)
})

test('field typos warn without changing D2 children in either version',()=>{
  for(const version of ['0.1','0.2']){
    const header=`# azweave: ${version}\n`
    const {text,warnings,model}=compileAzWeave(header+'api: {service: azure.app-service; identiy: system-assigned}')
    assert.equal(text,header+'api: {icon: "azure:app-services"; identiy: system-assigned}')
    assert.equal(model.services[0].identity,undefined)
    assert.deepEqual(warnings,[{code:'unknown-field',id:'api',message:'Line 2: "identiy" is not an AzWeave field and will render as a D2 child. Did you mean "identity"?'}])
  }
})

test('typo suggestions cover boundaries, edges and requirements within two edits',()=>{
  const {warnings}=compileAzWeave(`net: {boundary: vnet; grion: west; adress-spce: local}
api -> db: {protcol: HTTPS; authnetication: token}
requirements: {recovery-pont: 15m; latency: 1s}`)
  assert.deepEqual(warnings.map(w=>[w.code,w.id,w.message.match(/Did you mean "([^"]+)"\?$/)?.[1]]),[
    ['unknown-field','net','region'],
    ['unknown-field','net','address-space'],
    ['unknown-field','api -> db','protocol'],
    ['unknown-field','api -> db','authentication'],
    ['unknown-requirement','requirements','recovery-point'],
    ['unknown-requirement','requirements',undefined]
  ])
})

test('ordinary maps, D2 properties, short keys and non-scalars do not trigger typo warnings',()=>{
  const {warnings}=compileAzWeave(`group: {identiy: x}
api: {service: azure.app-service; tooltip: hi; label: x; style.fill: red; skx: y; identiy: x {child}; regon; regin: [west]; regonx: null; idenxxyz: y}`)
  assert.deepEqual(warnings,[])
})

test('bounds adversarial nesting, long chains and repeated annotation expansion',()=>{
  assert.throws(()=>compileAzWeave('x: {'.repeat(5000)+'}'.repeat(5000)),/nesting is too deep/)
  assert.throws(()=>compileAzWeave('x -> '.repeat(100001)+'y'),/Too many/)
  assert.throws(()=>compileAzWeave('x -> '.repeat(2000)+'y: {protocol: '+'a'.repeat(10000)+'}'),/model is too large/)
  const {warnings}=compileAzWeave('a -> b: {protocol: null}\n'.repeat(5000))
  assert.match(warnings.at(-1).message,/^Line 5000:/)
})

test('invalid metadata gives field-specific diagnostics without inventing icons',()=>{
  const {warnings,text}=compileAzWeave(`requirements: {availability: 101%; recovery-point: soon; latency: 1}
net: {boundary: vnet; address-space: 10.0.0.400/33}
app: {service: azure.typo; sku: ""; sku: B1}
app -> net: {protocol: {bad: map}}`)
  assert.deepEqual(warnings.map(w=>w.code),['invalid-field','invalid-field','unknown-requirement','invalid-field','invalid-field','duplicate-field','unknown-service','invalid-field'])
  assert.ok(warnings.every(w=>w.id&&/^Line \d+: /.test(w.message)))
  assert.doesNotMatch(text,/icon:|azure.typo|protocol:/)
  assert.throws(()=>compileAzWeave('# azweave: 2.0'),/0\.1/)
  assert.throws(()=>compileAzWeave('x: {service: azure.app-services'),/Close this map/)
})

test('a leading comment that only mentions AzWeave is not a version header',async t=>{
  t.after(disposeD2)
  const {readViews}=await import('../src/core/named-views.mjs')
  const {upsertRecord}=await import('../src/core/azweave-records.mjs')
  const {previewMigration}=await import('../src/core/migration.mjs')
  const views='# @views [{"id":"view-1","name":"All","preset":"full","include":[],"exclude":[],"collapsed":[]}]'
  assert.equal(readViews('# AzWeave export of the Contoso design\napi: API\n'+views+'\n')[0].name,'All')
  for(const comment of ['# AzWeave model for Contoso','# AzWeave export of the Contoso design','# azweave-generated','# AzWeave, version 0.1 of the design']){
    const source=comment+'\napi: API {service: azure.app-service}\n'
    const {model,text}=compileAzWeave(source)
    assert.equal(model.version,'0.1',comment)
    assert.equal(text.split('\n')[0],comment)
    // A first record and a migration add a real header and leave the comment alone.
    const recorded=upsertRecord(source,{kind:'question',id:'net',label:'Private?',fields:{status:'open'}}).text
    assert.equal(compileAzWeave(recorded).model.version,'0.2',comment)
    assert.ok(recorded.includes(comment+'\n'),comment)
    const migrated=(await previewMigration({text:source})).text
    assert.ok(migrated.startsWith('# azweave: ')&&migrated.includes(comment+'\n'),comment)
  }
  assert.equal(compileAzWeave('# Contoso\n# azweave: 0.3\napi: API').model.version,'0.3')
})
