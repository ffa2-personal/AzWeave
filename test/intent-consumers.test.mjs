import test from 'node:test'
import assert from 'node:assert/strict'
import {disposeD2} from '../src/core/d2-engine.mjs'
import {inspect} from '../src/core/inspect.mjs'
import {describeJourneys} from '../src/core/journeys.mjs'
import {designSummary} from '../src/core/summary.mjs'
import {compareDesigns} from '../src/core/semantic-diff.mjs'
import {prepareBaseline,approve,verifyBaseline} from '../src/core/baseline.mjs'
import {buildContract,verifyContract} from '../src/core/implementation-contract.mjs'
import {prepareSpecKitContext} from '../src/core/spec-kit-context.mjs'
import {canonicalJson,sha256} from '../src/core/digest.mjs'

test.after(disposeD2)

const source=`# azweave: 0.7
# @layout elk
api: API {service: azure.app-service}
db: Store {service: azure.sql-database}
assets: {order: "Order reference" {classification: internal; retention: 30d}}
api -> db: Find {operation: lookup; reads: order; principal: api; action: select; scope: db}
db <- api: Persist {operation: save; writes: order; principal: api; action: insert; scope: db}
api -> queue: Queue {operation: enqueue}
journeys: {
  checkout: "Place order" {steps: save; failure-point: save; on-failure: degrade; fallback: retry}
  retry: "Hold for later" {steps: enqueue}
}
objectives: {fast: {on: "journey:checkout"; percentile: p95; latency: 250ms; window: 30d}}
decisions: {
  retain: "Keep order references" {status: agreed; on: "operation:save"}
  reuse: "Find existing orders" {status: agreed; on: "operation:lookup"}
}
assumptions: {
  volume: "Daily volume stays low" {owner: Orders; due: 2026-12-14; decisions: retain}
}
`
const ids=['retain','reuse','fast']
const spec={schemaVersion:1,requirements:ids.map(id=>({
  id,statement:'Review '+id,kind:'quality',priority:'mandatory',status:'agreed',acceptance:'Approve '+id,
  ...(id==='fast'&&{goalRef:'objective:fast'})
})),links:ids.map(requirement=>({requirement,target:requirement==='fast'?{node:'api'}:{decision:requirement}}))}
const evaluatedAt='2026-12-18T09:30:00Z'
const draft=source=>buildContract({source,companion:spec},{state:'draft',asOf:evaluatedAt})
const mapping=(contract,previousMapping)=>JSON.parse(prepareSpecKitContext(contract,{previousMapping}).entries.at(-1).text)
async function inputs(source){
  const {shapes,edges,model}=await inspect(source,{format:'azweave'})
  return {source,model,inventory:{shapes,edges},companion:spec,evaluatedAt}
}

test('summary and brief identify exact use, permissions, recovery choices and dependent decisions',async()=>{
  const {markdown}=await designSummary(source,{format:'azweave',asOf:evaluatedAt})
  const contract=await draft(source),{brief,model,records}=verifyContract(contract)
  for(const text of [markdown,brief]){
    assert.ok(text.includes('| order | Order reference | internal | 30d |'))
    assert.ok(text.includes('| lookup | api | db | order |  |'))
    assert.ok(text.includes('| save | api | db |  | order |'))
    assert.ok(text.includes('| lookup | api | select | db |'))
    assert.ok(text.includes('| save | api | insert | db |'))
    assert.ok(text.includes('| checkout | save | degrade | retry |'))
    assert.ok(text.includes('| retry |  | unspecified |  |'))
    assert.ok(text.includes('| volume | Daily volume stays low | pending | Orders | 2026-12-14 | Overdue | retain |'))
    assert.ok(text.includes('Keep order references (retain)'))
  }
  assert.equal(records.decisions[0].status,'agreed')
  assert.equal(describeJourneys(model)[0].fallback,'retry')
  assert.doesNotMatch((await designSummary(source,{format:'azweave',date:'2026-12-20'})).markdown,/Overdue/)
  const context=prepareSpecKitContext(contract).entries[0].text
  for(const field of ['"reads":"order"','"action":"insert"','"retention":"30d"','"fallback":"retry"','"decisions":["retain"]'])
    assert.ok(context.includes(field))
})

test('source, approved baseline and Spec Kit track only affected dependencies, including a fallback edit',async()=>{
  const initial=await inputs(source),candidate=prepareBaseline(initial)
  const baseline=approve(candidate,{inputs:initial,reviewer:'Reviewer',action:'approve',approvedAt:'2026-12-18T10:00:00Z',
    acceptances:candidate.requirements.acceptance}).record
  const prior=mapping(await draft(source))
  for(const [from,to,key,affected] of [
    ['retention: 30d','retention: 60d','assets',['retain','reuse']],
    ['action: insert','action: update','connections',['retain']],
    ['reads: order; ','','connections',['reuse']],
    ['steps: enqueue','steps: enqueue; failure-point: enqueue; on-failure: stop','journeys',['fast']],
    ['decisions: retain','status: rejected; decisions: retain','assumptions',['retain']],
    ['decisions: retain','decisions: reuse','assumptions',['retain','reuse']]
  ]){
    const after=source.replace(from,to)
    const diff=await compareDesigns({text:source,spec},{text:after})
    const comparison=verifyBaseline(baseline,await inputs(after))
    assert.equal(comparison.designMatches,false)
    assert.ok(diff.changes[key].changed.length)
    assert.deepEqual(comparison.diff.changes[key],JSON.parse(JSON.stringify(diff.changes[key])))
    assert.deepEqual(diff.impact.requirements,affected)
    assert.deepEqual(comparison.impact.requirements,affected)
    const next=mapping(await draft(after),prior)
    assert.deepEqual(next.requirements.filter(r=>r.review).map(r=>r.id),affected)
  }
})

test('contract import rechecks references, closed shapes, conflict rules and fallback behavior',async()=>{
  const contract=await draft(source)
  for(const edit of [
    m=>{m.language='0.6'},
    m=>{m.assets[0].payload='forbidden'},
    m=>{m.connections[0].data='restricted'},
    m=>{m.connections[0].reads='missing'},
    m=>{delete m.connections[0].action},
    m=>{m.connections[0].principal='queue'},
    m=>{m.journeys[0].fallback='checkout'},
    m=>{m.journeys[1].steps=['save']},
    m=>{m.assumptions[0].decisions=['missing']},
    m=>{m.assumptions[0].due='2026-02-30'}
  ]){
    const copy=structuredClone(contract),entry=copy.entries[0],data=JSON.parse(entry.text)
    edit(data)
    entry.text=canonicalJson(data)
    copy.manifest.files[0].sha256=sha256(entry.text)
    copy.entries.at(-1).text=canonicalJson(copy.manifest)
    assert.throws(()=>verifyContract(copy),/invalid model field|invalid asset/)
  }
})
