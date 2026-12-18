import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {compileAzWeave,since} from '../src/core/azweave.mjs'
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
  ['power.dataverse','power:dataverse',null]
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

test('version syntax is checked on the header and editor metadata passes through',()=>{
  assert.throws(()=>compileAzWeave('# azweave: 0.3'),{
    message:'Line 1: Unsupported AzWeave version or malformed header. Use # azweave: 0.1 or 0.2.'
  })
  for(const header of ['# azweave:','# azweave 0.1','# azweave: 0.1 extra','# azweave: 7','# azweave = 0.1'])
    assert.throws(()=>compileAzWeave(header+'\na'),/Line 1: .*0\.1/)
  for(const source of ['# @azweave: {"version":1}','# azweave: 0.1\r\na','a # azweave: 9'])
    assert.equal(compileAzWeave(source).text,source)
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
