import test from 'node:test'
import assert from 'node:assert/strict'
import {review} from '../src/intelligence/intelligence.mjs'
import {services,findServices} from '../src/intelligence/services.mjs'
import {disposeD2} from '../src/core/d2-engine.mjs'
import {guidance} from '../src/intelligence/guidance.mjs'
import {sources} from '../src/intelligence/guidance-sources.mjs'

test.after(disposeD2)
test('origin restrictions apply only to direct edge-to-compute paths',async()=>{
  const result=await review(`edge: {service: azure.front-door}
gateway: {service: azure.application-gateway}
api: {service: azure.container-apps}
web: {service: azure.app-service}
storage: {service: azure.managed-redis}
proxy: {service: azure.api-management}
edge -> api
edge -> api
web <- gateway
web -> edge
gateway -- api
edge -> storage
edge -> proxy -> web`,{format:'azweave'})
  const origins=result.findings.filter(f=>f.id==='front-door-origin')
  assert.deepEqual(origins.map(f=>f.ids),[['edge','api'],['gateway','web']])
  assert.ok(guidance('application gateway').some(r=>r.id==='front-door-origin'))
})
test('prompt filtering applies only to direct app-to-generative-model paths',async()=>{
  const result=await review(`web: {service: azure.app-service}
app: {service: power.power-apps}
worker: {service: azure.functions}
proxy: {service: azure.api-management}
model: {service: azure.openai}
catalog: {service: azure.foundry-models}
hub: {service: azure.foundry}
speech: {service: azure.speech}
filter: {service: azure.content-safety}
web -> model
web -> model
catalog <- app
worker -> hub
model -> worker
app -- model
web -> speech
web -> filter
proxy -> catalog`,{format:'azweave'})
  const filtered=result.findings.filter(f=>f.id==='content-safety')
  assert.deepEqual(filtered.map(f=>f.ids),[['web','model'],['app','catalog'],['worker','hub']])
  assert.equal(filtered[0].question,'Where are prompts and responses filtered, and who reviews blocked content?')
  assert.deepEqual(filtered[0].sources.map(s=>s.url),['https://learn.microsoft.com/en-us/azure/well-architected/ai/responsible-ai','https://learn.microsoft.com/en-us/azure/foundry/guardrails/guardrails-overview'])
  assert.ok(guidance('foundry models').some(r=>r.id==='content-safety'))
})
test('guidance is searchable and traces every rule to an official source',()=>{
  const all=guidance()
  assert.equal(new Set(all.map(r=>r.id)).size,all.length)
  const used=new Set()
  for(const r of all){
    assert.ok(r.appliesWhen&&r.rationale&&r.sources.length,r.id)
    for(const s of r.sources){
      assert.equal(new URL(s.url).origin,'https://learn.microsoft.com')
      used.add(s.id)
    }
  }
  assert.deepEqual(used,new Set(Object.keys(sources)))
  assert.ok(guidance('landing zone').some(r=>r.sources.some(s=>s.collection==='Cloud Adoption Framework')))
  assert.ok(guidance('queue').some(r=>r.sources.some(s=>s.id==='queue')))
})
const text=`cloud: {
  web: Web {icon: "azure:app-services"}
  db: Orders {icon: "azure:sql-database"}
  web -> db: Query
}`
test('service profiles resolve to Learn and review distinguishes evidence from suggestions',async()=>{
  for(const s of services)assert.equal(new URL(s.learn).origin,'https://learn.microsoft.com')
  assert.equal(findServices('APIM')[0].role,'Gateway')
  const r=await review(text)
  assert.ok(r.findings.some(f=>f.pillar==='Reliability'&&f.ids.includes('cloud.db')))
  assert.ok(!r.suggestions.some(s=>s.dst==='cloud.db'))
  const suggestion=r.suggestions.find(s=>s.target.icon==='azure:application-insights')
  assert.ok(suggestion.sources.some(s=>s.id==='telemetry'))
  const next=await review(text+'\n'+suggestion.d2)
  assert.ok(next.flows.some(e=>e.src==='cloud.web'&&e.dst==='cloud.application_insights'))
  assert.ok(!next.suggestions.some(s=>s.target.icon==='azure:application-insights'))
})
test('managed identity guidance follows directed paths, not proximity or label text',async()=>{
  for(const [edge,expected] of [['web -> db',1],['db <- web',1],['db -> web',0],['db -- web',0],['web -> proxy -> db',0],['web -> db; web -> db',1]]){
    const result=await review(text.replace('web -> db',edge))
    const matched=result.findings.filter(f=>f.id==='managed-sql')
    assert.equal(matched.length,expected,edge)
    if(expected)assert.deepEqual(matched[0].ids,['cloud.web','cloud.db'])
  }
})
