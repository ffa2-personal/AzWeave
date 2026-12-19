import test from 'node:test'
import assert from 'node:assert/strict'
import {inspect} from '../src/core/inspect.mjs'
import {disposeD2} from '../src/core/d2-engine.mjs'
import {designSummary} from '../src/core/summary.mjs'
import {compareDesigns} from '../src/core/semantic-diff.mjs'
import {canonicalJson,sha256} from '../src/core/digest.mjs'
import {prepareBaseline,approve,verifyBaseline} from '../src/core/baseline.mjs'
import {buildContract,verifyContract} from '../src/core/implementation-contract.mjs'

test.after(disposeD2)

const path=`# azweave: 0.5
# @layout elk
client -> api: Submit {operation: submit}
api: API {service: azure.app-service}
db: DB {service: azure.sql-database}
api -> db: Write {operation: write}
journeys: {checkout: "Place order" {steps: "submit, write"}}
`
const fast='fast: {on: "journey:checkout"; latency: 250ms; percentile: p95; window: 30d}'
const store='store: {on: "service:db"; latency: 100ms; percentile: p99.9; window: 24h}'
const source=path+'objectives: {'+fast+'; '+store+'}'
const spec={schemaVersion:1,requirements:[{
  id:'orders',statement:'Bound checkout latency.',kind:'quality',priority:'mandatory',status:'agreed',
  acceptance:'Agree a budget for all steps.',goalRef:'objective:fast'
}],links:[{requirement:'orders',target:{node:'db'}}]}
const evaluatedAt='2026-12-18T09:30:00Z'
async function inputs(text){
  const {shapes,edges,model}=await inspect(text,{format:'azweave'})
  return {source:text,model,inventory:{shapes,edges},companion:spec,evaluatedAt}
}

test('summaries and implementation briefs distinguish scoped latency limits from measurements',async()=>{
  const {markdown}=await designSummary(source,{format:'azweave',spec})
  const {brief,model,report}=verifyContract(await buildContract({source,companion:spec},{state:'draft',asOf:evaluatedAt}))
  for(const text of [markdown,brief]){
    assert.match(text,/## Latency objectives\n\nThese design targets include no measured results/)
    assert.ok(text.includes('| fast | Journey checkout | 250ms | p95 | 30d |'))
    assert.ok(text.includes('| store | Service db | 100ms | p99.9 | 24h |'))
    assert.match(text,/objective:fast.*journey:checkout.*p95.*250ms/)
  }
  assert.deepEqual(report.results,[])
  assert.deepEqual(model.objectives[0],{id:'fast',on:{journey:'checkout'},latency:'250ms',percentile:'p95',window:'30d'})
})

test('target changes and path edits flag only the requirements referencing the affected objective',async()=>{
  const initial=await inputs(source),candidate=prepareBaseline(initial)
  const baseline=approve(candidate,{inputs:initial,reviewer:'Reviewer',action:'approve',approvedAt:'2026-12-18T10:00:00Z',
    acceptances:candidate.requirements.acceptance}).record
  for(const [text,key,field,affected] of [
    [source.replace('250ms','350ms'),'objectives','latency',['orders']],
    [source.replace('journey:checkout','service:api'),'objectives','on',['orders']],
    [source.replace('submit, write','submit'),'journeys','steps',['orders']],
    [source.replace('24h','12h'),'objectives','window',[]]
  ]){
    const diff=await compareDesigns({text:source,spec},{text})
    const comparison=verifyBaseline(baseline,await inputs(text))
    assert.equal(comparison.designMatches,false)
    assert.equal(diff.changes[key].changed[0].field,field)
    assert.deepEqual(comparison.diff.changes[key],diff.changes[key])
    assert.deepEqual(diff.impact.requirements,affected)
    assert.deepEqual(comparison.impact.requirements,affected)
  }
  const reordered=path+'objectives: {\n  '+store+'\n  '+fast+'\n}'
  assert.equal(verifyBaseline(baseline,await inputs(reordered)).designMatches,true)
  assert.deepEqual((await compareDesigns({text:source},{text:reordered})).summary,[])
  assert.match((await compareDesigns({text:path},{text:source})).summary[0],/^Added objective fast/)
  assert.match((await compareDesigns({text:source},{text:path})).summary[0],/^Removed objective fast/)
})

test('imported objectives retain the language version, scope resolution, unit and conflict rules',async()=>{
  const contract=await buildContract({source,companion:spec},{state:'draft',asOf:evaluatedAt})
  for(const edit of [
    m=>{m.language='0.4'},
    m=>{m.objectives.push(m.objectives[0])},
    m=>{m.objectives[0].line=2},
    m=>{m.objectives[0].on={journey:'db'}},
    m=>{m.objectives[0].on={service:'client'}},
    m=>{m.objectives[0].on={journey:'checkout',service:'api'}},
    m=>{m.objectives[0].latency='0ms'},
    m=>{m.objectives[0].percentile='p101'},
    m=>{m.objectives.push({...m.objectives[0],id:'slower',latency:'1s',window:'720h'})}
  ]){
    const copy=structuredClone(contract),entry=copy.entries[0],data=JSON.parse(entry.text)
    edit(data)
    entry.text=canonicalJson(data)
    copy.manifest.files[0].sha256=sha256(entry.text)
    copy.entries.at(-1).text=canonicalJson(copy.manifest)
    assert.throws(()=>verifyContract(copy),/objective/)
  }
})
