import test from 'node:test'
import assert from 'node:assert/strict'
import {disposeD2} from '../src/core/d2-engine.mjs'
import {inspect} from '../src/core/inspect.mjs'
import {designSummary} from '../src/core/summary.mjs'
import {compareDesigns} from '../src/core/semantic-diff.mjs'
import {prepareBaseline,approve,verifyBaseline} from '../src/core/baseline.mjs'
import {buildContract,verifyContract} from '../src/core/implementation-contract.mjs'
import {prepareSpecKitContext} from '../src/core/spec-kit-context.mjs'
import {canonicalJson,digest,sha256} from '../src/core/digest.mjs'

test.after(disposeD2)

const read='api -> db: Read {operation: read; protocol: HTTPS; interaction: request}'
const write='db <- api: Notify {operation: notify; protocol: HTTPS; interaction: event; delivery: at-least-once}'
const send=write.replace('at-least-once','exactly-once')
const source=(...calls)=>['# azweave: 0.6','# @layout elk','api','db',...calls,
  'decisions: {commit: "Publish after write" {status: agreed; on: "operation:notify"}}'].join('\n')
const text=source(read,write)
const spec={schemaVersion:1,requirements:[{
  id:'orders',statement:'Notify after commit.',kind:'functional',priority:'mandatory',status:'agreed',acceptance:'Publish the committed change.'
}],links:[{requirement:'orders',target:{decision:'commit'}}]}
const evaluatedAt='2026-12-18T09:30:00Z'
const draft=source=>buildContract({source,companion:spec},{state:'draft',asOf:evaluatedAt})
const mapping=(contract,previousMapping)=>JSON.parse(prepareSpecKitContext(contract,{previousMapping}).entries.at(-1).text)
async function inputs(source){
  const {shapes,edges,model}=await inspect(source,{format:'azweave'})
  return {source,model,inventory:{shapes,edges},companion:spec,evaluatedAt}
}
async function reviewed(source){
  const data=await inputs(source),candidate=prepareBaseline(data)
  return approve(candidate,{inputs:data,reviewer:'Reviewer',action:'approve',approvedAt:'2026-12-18T10:00:00Z',
    acceptances:candidate.requirements.acceptance}).record
}

test('parallel HTTPS calls keep distinct interaction and delivery intent in summaries, contracts and handoff',async()=>{
  const {markdown}=await designSummary(text,{format:'azweave'})
  const contract=await draft(text),{brief,model}=verifyContract(contract)
  for(const summary of [markdown,brief]){
    assert.ok(summary.includes('| Protocol | Interaction | Delivery target |'))
    assert.ok(summary.includes('| api | db | read | Read | HTTPS | request |  |'))
    assert.ok(summary.includes('| api | db | notify | Notify | HTTPS | event | at-least-once |'))
  }
  assert.equal(model.connections[0].delivery,undefined)
  assert.equal(model.connections[1].interaction,'event')
  const context=prepareSpecKitContext(contract).entries[0].text
  assert.ok(context.includes('"delivery":"at-least-once"'))
})

test('named call reorders stay quiet, and changed interaction or delivery reaches only linked requirements',async()=>{
  const initial=await reviewed(text),prior=mapping(await draft(text))
  for(const [after,field,affected] of [
    [source(write,read),null,false],
    [source(write,read.replace('request','batch')),'interaction',false],
    [source(write.replace('event','batch'),read),'interaction',true],
    [source(send,read),'delivery',true]
  ]){
    const diff=await compareDesigns({text,spec},{text:after})
    const baseline=verifyBaseline(initial,await inputs(after))
    const next=mapping(await draft(after),prior)
    if(!field)assert.deepEqual(diff.summary,[])
    else{
      assert.equal(diff.summary.length,1)
      const [change]=diff.changes.connections.changed
      assert.equal(change.field,field)
      assert.equal(change.id,affected?'operation:notify':'operation:read')
    }
    assert.deepEqual(baseline.diff.changes.connections.changed,diff.changes.connections.changed)
    assert.deepEqual(diff.impact.requirements,affected?['orders']:[])
    assert.deepEqual(baseline.impact.requirements,diff.impact.requirements)
    for(const item of [next.requirements[0],next.decisions[0]])assert.equal(item.review,affected?'changed':null)
  }
})

test('earlier contracts retain their fingerprints and pair IDs, with no inferred delivery or interaction',async()=>{
  const old=text.replace('0.6','0.3').replace('; interaction: request','').replace('; interaction: event; delivery: at-least-once','')
  const contract=await draft(old),{records,brief}=verifyContract(contract)
  assert.equal(mapping(contract).decisions[0].fingerprint,digest(records.decisions[0]))
  assert.doesNotMatch(brief,/Interaction|Delivery target/)
  const result=verifyBaseline(await reviewed(old),await inputs(old.replace('HTTPS','TCP')))
  assert.equal(result.diff.changes.connections.changed[0].id,'api -> db')
})

test('contract import validates version, directed edge, interaction and delivery together',async()=>{
  const contract=await draft(text+'\napi -> queue: Jobs {interaction: batch}')
  for(const edit of [
    m=>{m.language='0.5'},
    m=>{m.connections[0].delivery='at-most-once'},
    m=>{delete m.connections[1].interaction},
    m=>{m.connections[1].delivery='sometimes'},
    m=>{m.connections[2].interaction='publish'},
    m=>{m.connections[2].arrow='--'},
    m=>{m.connections[2].arrow='<-'}
  ]){
    const copy=structuredClone(contract),entry=copy.entries[0],data=JSON.parse(entry.text)
    edit(data)
    entry.text=canonicalJson(data)
    copy.manifest.files[0].sha256=sha256(entry.text)
    copy.entries.at(-1).text=canonicalJson(copy.manifest)
    assert.throws(()=>verifyContract(copy),/invalid model field|interaction/)
  }
})
