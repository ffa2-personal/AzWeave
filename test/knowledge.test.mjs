import test from 'node:test'
import assert from 'node:assert/strict'
import snapshot from '../knowledge/azure-types.json' with {type:'json'}
import catalog from '../knowledge/catalog.json' with {type:'json'}
import {services,catalogEntry,findServices} from '../src/intelligence/services.mjs'
import {searchResources} from '../src/intelligence/azure-resources.mjs'
import {d2Icon} from '../src/core/azure.js'
import {checks,patterns} from '../src/intelligence/guidance.mjs'

test('catalog entries have unique IDs, real icons, known roles and Learn paths',()=>{
  const ids=catalog.services.flatMap(s=>[s.id,...(s.aliases||[])])
  assert.equal(new Set(ids).size,ids.length,'IDs and aliases must be unique')
  const roles=new Set(['Compute','Gateway','Storage','Messaging','Integration','Network','Security','Identity','Operations','Analytics','Reporting','Governance','AI','Search'])
  for(const rule of [...checks,...patterns])for(const key of [rule.from,rule.to,...[rule.match].flat().flatMap(m=>m?.src?[m.src,m.dst]:[m])].flat())
    if(key&&!key.includes(':')&&!['unlabeled','isolated','azure-boundary'].includes(key))assert.ok(roles.has(key),`Guidance role ${key}`)
  for(const s of catalog.services){
    assert.match(s.id,/^(azure|fabric|power|entra)\.[a-z0-9]+(?:-[a-z0-9]+)*$/,s.id)
    assert.ok(d2Icon(s.icon),`${s.id}: icon ${s.icon} must resolve`)
    assert.ok(s.id.startsWith(s.icon.split(':')[0]+'.'),`${s.id}: prefix must match the icon pack`)
    assert.ok(roles.has(s.role),`${s.id}: role ${s.role}`)
    assert.ok(s.description?.endsWith('.'),s.id)
    if(s.learn)assert.match(s.learn,/^[a-z0-9-]+(?:\/[\w.-]+)+$/,s.id)
    for(const alias of s.aliases||[])assert.equal(catalogEntry(alias).service,s.id)
  }
})

test('unfiltered service search returns every profile with a distinct review icon',()=>{
  const all=findServices()
  assert.equal(all.length,81)
  assert.equal(new Set(all.map(s=>s.icon)).size,all.length)
})

test('all mapped services point to an indexed stable schema and pinned source',()=>{
  for(const {id,resource:{type,kind,properties}={}} of catalog.services.filter(s=>s.resource)){
    const {resource}=services.find(s=>s.service===id)
    const entry=searchResources(type).items[0]
    assert.equal(entry.type.toLowerCase(),type.toLowerCase(),`${id}: ${type} must be indexed`)
    assert.equal(resource.version,entry.stable)
    assert.equal(resource.kind,kind)
    assert.deepEqual(resource.properties,properties)
    // A kind discriminator must be a top-level field of the definition.
    if(kind)assert.ok(resource.fields.includes('kind'),`${id}: ${type} has no kind field`)
    assert.ok(entry.services.includes(id))
    assert.ok(resource.fields.includes('name'))
    assert.ok(resource.source.startsWith(`https://github.com/Azure/bicep-types-az/blob/${snapshot.revision}/generated/`))
  }
  for(const [type,shared] of Object.entries(Object.groupBy(catalog.services.filter(s=>s.resource),s=>s.resource.type.toLowerCase())))
    assert.ok(shared.filter(s=>!s.resource.kind&&!s.resource.properties).length<=1,`${type}: shared types need a discriminator on all but one entry`)
  assert.deepEqual(services.find(s=>s.service==='azure.vpn-gateway').resource.properties,{gatewayType:'Vpn'})
  assert.equal(services.find(s=>s.service==='fabric.lakehouse').resource,undefined)
})

test('every earlier catalog ID still resolves to the same icon',()=>{
  const earlier={
    'azure.app-service':'azure:app-services','azure.app-services':'azure:app-services','azure.function-apps':'azure:function-apps',
    'azure.kubernetes-services':'azure:kubernetes-services','azure.api-management-services':'azure:api-management-services',
    'azure.sql-database':'azure:sql-database','azure.storage-accounts':'azure:storage-accounts','azure.azure-cosmos-db':'azure:azure-cosmos-db',
    'azure.azure-service-bus':'azure:azure-service-bus','azure.event-hubs':'azure:event-hubs','azure.data-factories':'azure:data-factories',
    'azure.virtual-networks':'azure:virtual-networks','azure.private-endpoints':'azure:private-endpoints','azure.key-vaults':'azure:key-vaults',
    'entra.entra-id':'entra:entra-id','azure.monitor':'azure:monitor','azure.application-insights':'azure:application-insights',
    'fabric.fabric':'fabric:fabric','fabric.pipeline':'fabric:pipeline','fabric.onelake':'fabric:onelake','fabric.lakehouse':'fabric:lakehouse',
    'fabric.semantic-model':'fabric:semantic-model','fabric.power-bi':'fabric:power-bi','fabric.purview':'fabric:purview',
    'fabric.data-agent':'fabric:data-agent','azure.ai-foundry':'azure:ai-foundry','azure.foundry-agent-service':'azure:foundry-agent-service',
    'azure.azure-openai':'azure:azure-openai','azure.cognitive-search':'azure:cognitive-search','power.copilot-studio':'power:copilot-studio'
  }
  for(const [id,icon] of Object.entries(earlier))assert.equal(catalogEntry(id)?.icon,icon,id)
})

test('preview-only types never get a stable version and searches are paginated',()=>{
  const row=snapshot.types.find(r=>r.versions.every(v=>v.includes('preview')))
  assert.equal(searchResources(row.type).items[0].stable,null)
  const first=searchResources('Microsoft.Compute/',{limit:2})
  const next=searchResources('Microsoft.Compute/',{offset:first.nextOffset,limit:2})
  assert.equal(new Set([...first.items,...next.items].map(t=>t.type)).size,4)
  assert.equal(searchResources('unknown-provider/unknown').total,0)
})
