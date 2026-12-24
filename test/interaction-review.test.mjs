import {test,after} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {review} from '../src/intelligence/intelligence.mjs'
import {disposeD2} from '../src/core/d2-engine.mjs'
import {trackFinding,answerQuestion} from '../src/core/workshop.mjs'
import {setField} from '../src/core/azweave-edit.mjs'
import {previewMigration} from '../src/core/migration.mjs'

after(disposeD2)
const format='azweave'
const read=text=>review(text,{format})
const repeated=report=>report.findings.filter(f=>f.id==='repeat-delivery')
const source=readFileSync(new URL('../examples/Order interactions.azweave',import.meta.url),'utf8')
test('one protocol covers three patterns and only the declared repeatable event raises a duplicate question',async()=>{
  const result=await read(source)
  assert.deepEqual(result.nodes.map(n=>n.id),['orders','stock'])
  assert.deepEqual(result.flows.map(e=>e.id),['(orders -> stock)[0]','(orders -> stock)[1]','(stock -> orders)[0]'])
  const {connections}=result.model
  assert.deepEqual(connections.map(c=>c.protocol),['HTTPS','HTTPS','HTTPS'])
  assert.deepEqual(connections.map(c=>c.interaction),['request','event','batch'])
  assert.deepEqual(connections.map(c=>c.delivery),[undefined,'at-least-once',undefined])
  assert.deepEqual(repeated(result).map(f=>f.operation),['order-confirmed'])
  assert.match(repeated(result)[0].question,/duplicate.*order-confirmed/)
})
test('only explicit at-least-once intent raises a duplicate question, including on messaging services',async()=>{
  const base='# azweave: 0.6\n# @layout elk\nbus: {service: azure.service-bus}\n'
  for(const delivery of ['','at-most-once','exactly-once','at-least-once']){
    const report=await read(base+'worker <- bus: Sync {interaction: batch'+(delivery?'; delivery: '+delivery:'')+'}')
    assert.ok(report.findings.some(f=>f.id==='delivery'))
    const duplicates=report.findings.filter(f=>/duplicate/i.test(f.question))
    assert.equal(duplicates.length,delivery==='at-least-once'?1:0)
    if(duplicates.length)assert.deepEqual(duplicates[0].ids,['bus','worker'])
    if(!delivery)assert.ok(!Object.hasOwn(report.model.connections[0],'delivery'))
  }
  const old=await read(base.replace('0.6','0.5')+'bus -> worker: Sync')
  assert.ok(old.findings.some(f=>f.id==='delivery'&&/duplicate/i.test(f.question)))
})
test('the workshop can track and resolve one exact event when parallel calls reorder',async()=>{
  const header='# azweave: 0.6\n# @layout elk\n'
  const event=id=>'a -> b: Publish {operation: '+id+'; interaction: event; delivery: at-least-once}\n'
  const text=header+event('first')+event('second')
  const report=await read(text)
  assert.equal(repeated(report).length,2)
  const saved=trackFinding(text,repeated(report)[1],report.flows)
  const next=saved.text.replace(event('first')+event('second'),event('second')+event('first'))
  const again=await read(next)
  const q=again.model.questions[0]
  assert.equal(q.on.operation,'second')
  assert.deepEqual(repeated(again).filter(f=>f.tracked).map(f=>f.operation),['second'])
  const resolved=await read(answerQuestion(next,q,'Use the order ID.',true))
  assert.deepEqual(repeated(resolved).map(f=>f.tracked?.kind),['decision',undefined])
})
test('0.6 edits require opt-in, leaving older diagrams and nested D2 names alone',async()=>{
  const old='# azweave: 0.5\n# @layout elk\nbox: {interaction: Event; delivery: Date}\na -> b: Send'
  const edit={edge:{src:'a',dst:'b'},field:'interaction',value:'event'}
  assert.throws(()=>setField(old,edit),/0\.6/)
  const preview=await previewMigration({text:old})
  assert.deepEqual(preview.topology.before,preview.topology.after)
  assert.match(preview.blockers[0],/Diagnostics changed/)
  assert.equal(preview.text,undefined)
  assert.deepEqual(preview.topology.after.nodes,['a','b','box','box.delivery','box.interaction'])
  const changed=setField(old.replace('0.5','0.6'),edit).text
  assert.match(changed,/interaction: Event; delivery: Date/)
})
