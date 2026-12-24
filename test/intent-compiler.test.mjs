import test from 'node:test'
import assert from 'node:assert/strict'
import {compileAzWeave,fieldsFor,classifications,intentIssue,intentFields,failureFields} from '../src/core/azweave.mjs'
import schema from '../schemas/azweave-model.schema.json' with {type:'json'}
import fixture from './conformance/v07.json' with {type:'json'}

const compile=source=>compileAzWeave('# azweave: 0.7\n'+source)
const assets='assets: {contact: "Customer contact" {classification: internal; retention: 36500d}}'
const services='cloud: {api: {service: azure.app-service}; db: {service: azure.sql-database}}'
const permission='principal: cloud.api; action: insert; scope: cloud.db'
const edge=fields=>compile('cloud.db <- cloud.api: {\n  '+fields+'\n}\n'+assets+'\n'+services)

test('new declarations preserve ordinary D2 and earlier language versions',()=>{
  const d2='assets: {notes: Notes}\nassumptions: {draft: Draft}\napi -> db: {reads: contact; action: insert}'
  for(const version of ['', '0.1','0.2','0.3','0.4','0.5','0.6']){
    const source=version?'# azweave: '+version+'\n'+d2:d2
    const {model,text}=compileAzWeave(source)
    assert.equal(text,source)
    assert.ok(!model.assets&&!model.assumptions)
    assert.ok(!fieldsFor(model.version).edgeFields.some(field=>intentFields.includes(field)))
  }
  const nested='group: {assets: {name: A}; assumptions: {peak: B}}'
  assert.ok(compile(nested).text.endsWith(nested))
  assert.throws(()=>compileAzWeave('# azweave: 0.6\njourneys: {j: J {failure-point: foo}}'),/unknown field/)
  assert.deepEqual(fieldsFor('0.7').edgeFields,[...fieldsFor('0.6').edgeFields,...intentFields])
})

test('asset and permission references resolve against declared IDs and keep independent access intent',()=>{
  const {model,declarations,text,warnings}=edge('operation: copy; reads: contact; writes: contact; '+permission)
  assert.deepEqual(warnings,[])
  assert.deepEqual(model.assets,[{id:'contact',title:'Customer contact',classification:'internal',retention:'36500d'}])
  assert.deepEqual(model.connections,[{src:'cloud.api',dst:'cloud.db',arrow:'<-',operation:'copy',
    reads:'contact',writes:'contact',principal:'cloud.api',action:'insert',scope:'cloud.db'}])
  assert.equal(declarations.assets.length,1)
  assert.deepEqual(declarations.targets.map(t=>[t.entry.key,t.on.node]),[['principal','cloud.api'],['scope','cloud.db']])
  assert.doesNotMatch(text,/assets|contact|reads|writes|principal|action|scope/)
  assert.deepEqual(edge('data: public').model.connections,[{src:'cloud.api',dst:'cloud.db',arrow:'<-',data:'public'}])
})

test('asset and permission errors identify the bad declaration',()=>{
  for(const [fields,message] of [
    ['reads: contact',/Line 3: .*named directed/],
    ['operation: save; writes: missing',/Line 3: .*unknown asset/],
    ['operation: save; writes: contact; data: public',/conflicts with data/],
    ['operation: save; reads: contact; reads: contact',/only one reads/],
    ['operation: save; reads: "contact, second"',/reads: .*one lowercase/],
    ['operation: save; action: insert',/principal, action and scope together/],
    ['operation: save; '+permission.replace('insert','Insert'),/action: .*lowercase/],
    ['operation: save; '+permission.replace('cloud.api','api'),/principal .*unknown service/],
    ['operation: save; '+permission.replace('cloud.db','cloud'),/scope .*unknown service/]
  ])assert.throws(()=>edge(fields),message)
  for(const target of ['a -- b','a <-> b','a -> b -> c','* -> b','(a -> b)[0]'])
    assert.throws(()=>compile(target+': {reads: contact}'),/Line 2: .*explicit directed connection/)
  assert.throws(()=>compile(assets+'\n'+assets),/Line 3: Duplicate asset/)
  assert.throws(()=>compile('assets: {x: "Title" {}}'),/classification/)
  assert.throws(()=>compile(assets.replace('internal','secret')),/classification/)
  for(const bad of ['0d','36501d','1.5d','30h','7'])
    assert.throws(()=>compile(assets.replace('36500d',bad)),/retention/)
})

const graph='a -> b: {operation: save}\na -> c: {operation: queue}\na -> d: {operation: wait}'
const path=(fields,more='')=>compile(`journeys: {
  checkout: "Checkout" {steps: save
    ${fields}
  }
  ${more}
}
${graph}`)
const degrade='failure-point: save; on-failure: degrade'
const alternate=degrade+'; fallback: queued'
const queued='queued: "Queued" {steps: queue; failure-point: queue; on-failure: degrade; fallback: last}'

test('stop, degrade and unspecified failure behavior stay distinct, with acyclic fallback paths',()=>{
  assert.equal(path('').model.journeys[0]['on-failure'],undefined)
  assert.equal(path(degrade).model.journeys[0]['on-failure'],'degrade')
  assert.equal(path('failure-point: save; on-failure: stop').model.journeys[0]['on-failure'],'stop')
  assert.equal(path(alternate,queued+'; last: "Wait" {steps: wait}').model.journeys[0].fallback,'queued')
  for(const [fields,message] of [
    ['failure-point: save',/Line 4: .*on-failure/],
    ['on-failure: stop',/Line 4: .*failure-point/],
    ['failure-point: queue; on-failure: stop',/operation in steps/],
    ['failure-point: save; on-failure: retry',/stop or .*degrade/],
    [alternate.replace('degrade','stop'),/fallback requires/],
    [alternate,/unknown fallback journey/],
    [degrade+'; on-failure: stop',/one scalar/]
  ])assert.throws(()=>path(fields),message)
  assert.throws(()=>path(alternate,queued.replace('last','checkout')),/cycle/)
  assert.throws(()=>path(alternate,'queued: "Repeat" {steps: save}'),/failed operation "save"/)
  assert.throws(()=>path(alternate,queued+'; last: "Repeat" {steps: save}'),/failed operation "save"/)
})

test('assumptions default to pending and keep existing decisions independent',()=>{
  const source=`assumptions: {
  peak: "Peak below 500" {owner: Orders; due: 2028-02-29; decisions: "delay, retry"; status: rejected}
  volume: "Small volume"
}
decisions: {delay: "Delay" {status: agreed}; retry: "Retry" {status: proposed}}`
  const {model,declarations}=compile(source)
  assert.deepEqual(model.assumptions,[
    {id:'peak',title:'Peak below 500',owner:'Orders',due:'2028-02-29',decisions:['delay','retry'],status:'rejected'},
    {id:'volume',title:'Small volume',status:'pending',decisions:[]}
  ])
  assert.equal(declarations.assumptions.length,1)
  assert.deepEqual(model.decisions.map(d=>d.status),['agreed','proposed'])
  for(const [field,bad,message] of [
    ['2028','2027',/due date/],['rejected','expired',/status/],['delay, retry','delay, delay',/only once/],
    ['delay, retry','missing',/unknown decision "missing"/],['volume','peak',/Duplicate assumption/],
    ['owner','assignee',/unknown field/],['Small volume',' ',/nonempty title/]
  ])assert.throws(()=>compile(source.replace(field,bad)),message)
})

test('fallback validation handles long paths and isolates callers sharing a fallback',()=>{
  const journeys=Array.from({length:12000},(_,i)=>({
    id:'journey-'+i,steps:['step-'+i],
    ...i&&{'failure-point':'step-'+i,'on-failure':'degrade',fallback:'journey-'+(i-1)}
  }))
  journeys.push({...journeys.at(-1),id:'parallel'})
  const model={services:[],connections:[],journeys}
  assert.equal(intentIssue(model),undefined)
  journeys[0].steps=['step-11999']
  assert.match(intentIssue(model),/failed operation "step-11999"/)
})

test('shared intent checks reject malformed exports and schema pins 0.7 fields',()=>{
  assert.ok(schema.properties.version.enum.includes('0.7'))
  assert.deepEqual(schema.properties.assets.items.properties.classification.enum,classifications)
  for(const key of failureFields)assert.ok(schema.properties.journeys.items.properties[key])
  for(const key of intentFields)assert.ok(schema.properties.connections.items.properties[key])
  assert.equal(intentIssue(fixture.model),undefined)
  for(const [kind,keys] of Object.entries({
    assets:['id','title','classification','retention'],assumptions:['id','title','owner','due','status','decisions'],
    connections:intentFields,journeys:failureFields
  })){
    for(const key of keys)for(const value of [null,42,{toString:null}]){
      const model=structuredClone(fixture.model)
      model[kind][0][key]=value
      assert.equal(typeof intentIssue(model),'string',kind+'.'+key)
    }
  }
})
