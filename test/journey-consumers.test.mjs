import test from 'node:test'
import assert from 'node:assert/strict'
import {compileAzWeave} from '../src/core/azweave.mjs'
import {disposeD2} from '../src/core/d2-engine.mjs'
import {describeJourneys} from '../src/core/journeys.mjs'
import {editOutcome,outcome} from '../src/core/workshop.mjs'
import {designSummary} from '../src/core/summary.mjs'
import {compareDesigns} from '../src/core/semantic-diff.mjs'
import {designInput,canonicalJson,sha256} from '../src/core/digest.mjs'
import {diffDesigns} from '../src/core/baseline.mjs'
import {buildContract,verifyContract} from '../src/core/implementation-contract.mjs'

test.after(disposeD2)

const calls=`# azweave: 0.4
# @layout elk
client -> api: Submit {operation: submit}
api: API {service: azure.app-service; owner: Apps}
db: DB {service: azure.sql-database; owner: Data}
db <- api: Write {operation: write}
db -> api: Return {operation: reply}
`
const path='submit, write, reply, write'
const source=calls+'journeys: {checkout: "Place order" {steps: "'+path+'"}}'
const steps=path.split(', ')
const model=text=>compileAzWeave(text).model
const spec={schemaVersion:1,requirements:[{
  id:'orders',statement:'Persist orders.',kind:'functional',priority:'mandatory',status:'agreed',acceptance:'Persist before acknowledgement.'
}],links:[{requirement:'orders',target:{node:'db'}}]}

test('workshop outcomes round-trip on a v0.4 source without changing journey semantics',()=>{
  const next=editOutcome(source,'Confirm checkout',{}, {})
  assert.equal(outcome(next),'Confirm checkout')
  assert.deepEqual(describeJourneys(model(next)),describeJourneys(model(source)))
})

test('journeys expose repeated operations and declared caller owners, without inventing an owner',async()=>{
  const send={operation:'write',src:'api',dst:'db',owner:'Apps'}
  assert.deepEqual(describeJourneys(model(calls)),[])
  assert.deepEqual(describeJourneys(model(source)),[{id:'checkout',title:'Place order',steps:[
    {operation:'submit',src:'client',dst:'api'},send,{operation:'reply',src:'db',dst:'api',owner:'Data'},send
  ]}])
  const {markdown}=await designSummary(source,{format:'azweave'})
  assert.match(markdown,/## Journeys\n\n### Place order/)
  assert.ok(markdown.includes('| 4 | write | api | db | Apps |'))
  assert.ok(markdown.includes('| 3 | reply | db | api | Data |'))
})

test('semantic and baseline diffs notice changed step lists but ignore source line numbers',async()=>{
  const compare=(before,after)=>compareDesigns({text:before},{text:after})
  const inserted=source.replace('journeys:', '\n# note\njourneys:')
  const short=source.replace(path,'submit, write')
  const input=source=>designInput({model:model(source)})
  assert.deepEqual(input(source),input(inserted))
  assert.deepEqual((await compare(source,inserted)).summary,[])
  assert.deepEqual(input(source).graph.journeys,[{id:'checkout',title:'Place order',steps}])
  for(const diff of [await compare(source,short),diffDesigns(input(source),input(short))]){
    assert.deepEqual(diff.changes.journeys.changed,[{id:'checkout',field:'steps',from:steps,to:steps.slice(0,2)}])
    assert.match(diff.summary[0],/^Journey checkout: steps/)
  }
  assert.match((await compare(calls,source)).summary[0],/^Added journey checkout/)
  assert.match((await compare(source,calls)).summary[0],/^Removed journey checkout/)
  assert.match((await compare(source,source.replace('Place order','Checkout'))).summary[0],/^Journey checkout: title/)
})

test('contract round-trip preserves journeys and rejects unknown, disconnected and duplicate journeys',async()=>{
  const contract=await buildContract({source,companion:spec},{state:'draft',asOf:'2026-12-18T09:30:00Z'})
  const {model,brief}=verifyContract(contract)
  assert.deepEqual(model.journeys,[{id:'checkout',title:'Place order',steps}])
  assert.ok(brief.includes('| 4 | write | api | db | Apps |'))
  for(const edit of [
    m=>{m.language='0.3'},
    m=>{m.journeys.push(m.journeys[0])},
    m=>{m.journeys[0].steps=['missing']},
    m=>{m.journeys[0].steps=['submit','reply']},
    m=>{m.journeys[0].line=2}
  ]){
    const copy=structuredClone(contract),entry=copy.entries[0],data=JSON.parse(entry.text)
    edit(data)
    entry.text=canonicalJson(data)
    copy.manifest.files[0].sha256=sha256(entry.text)
    copy.entries.at(-1).text=canonicalJson(copy.manifest)
    assert.throws(()=>verifyContract(copy),/journey/)
  }
})
