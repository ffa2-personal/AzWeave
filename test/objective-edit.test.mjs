import {test,after} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {compileAzWeave} from '../src/core/azweave.mjs'
import {editObjective,editJourney} from '../src/core/azweave-records.mjs'
import {disposeD2,runD2} from '../src/core/d2-engine.mjs'
import {inspect} from '../src/core/inspect.mjs'
import {parseSpec} from '../src/core/architecture-spec.mjs'
import {compareDesigns} from '../src/core/semantic-diff.mjs'
import {previewMigration} from '../src/core/migration.mjs'
import {buildContract} from '../src/core/implementation-contract.mjs'
import {prepareSpecKitContext} from '../src/core/spec-kit-context.mjs'

after(disposeD2)
const read=ext=>readFileSync(new URL('../examples/Checkout objectives.'+ext,import.meta.url),'utf8')
const source=read('azweave'),spec=JSON.parse(read('spec.json'))
const edit={id:'checkout-speed',on:'journey:checkout',latency:'0.2s',percentile:'p99.9',window:'7d'}
const model=text=>compileAzWeave(text).model
test('targeted edits preserve existing text, line endings, topology and global goals',async()=>{
  const before=source.replace('30d}','30d} # keep').replace(/\r?\n/g,'\r\n')
  const {text}=editObjective(before,edit)
  assert.equal(text,before.replace('250ms','0.2s').replace('p95','p99.9').replace('30d','7d'))
  assert.equal(editObjective(text,edit).text,text)
  const copy=editObjective(text,{...edit,id:'read',on:'journey:status'}).text
  assert.equal(editObjective(copy,{id:'read',remove:true}).text,text)
  const first=await inspect(before,{format:'azweave'}),second=await inspect(copy,{format:'azweave'})
  assert.deepEqual(first.shapes.map(n=>n.id),['cart','api','db'])
  assert.deepEqual(first.edges.map(e=>e.id),second.edges.map(e=>e.id))
  assert.equal(second.edges.length,4)
  assert.equal(second.model.requirements.latency,'1s')
  assert.throws(()=>editJourney(text,{id:'checkout',remove:true}),/unknown journey/)
  assert.throws(()=>editObjective(text,{...edit,id:'x; a -> b'}),/ID/)
  assert.throws(()=>editObjective(text,{...edit,latency:'100ms"; a -> b'}),/latency/)
})
test('a service scope follows structural renames and nested moves independently of journey references',async()=>{
  const original=source+'\ncloud: {other: Other}\nquestions: {q: "Name?" {on: api}}\n'
  const move=async(text,id,change)=>(await runD2({text,sourceFormat:'azweave',move:{ids:[id],...change}})).text
  const moved=await move(original,'api',{target:'cloud'})
  const renamed=await move(moved,'cloud',{rename:'platform'})
  assert.deepEqual(model(renamed).objectives.map(o=>o.on),[{journey:'checkout'},{journey:'status'},{service:'platform.api'}])
  assert.equal(model(renamed).questions[0].on.node,'platform.api')
})
test('a companion alone cannot differentiate two workload latency references, scoped goals can',async()=>{
  const workloadOnly={...spec,requirements:spec.requirements.map(r=>({...r,goalRef:'latency'}))}
  const parsed=parseSpec(workloadOnly,model(source))
  assert.equal(parsed.goals.find(g=>g.key==='latency').requirements.length,2)
  const linked=parseSpec(spec,model(source))
  assert.deepEqual(linked.diagnostics,[])
  const goal=key=>linked.goals.find(g=>g.key===key)
  assert.deepEqual(goal('objective:checkout-speed').requirements,['checkout-response'])
  assert.match(goal('objective:checkout-speed').value,/journey:checkout.*p95.*250ms.*30d/)
  assert.match(goal('objective:status-speed').value,/journey:status.*100ms/)
  const observation={...spec,requirements:[{...spec.requirements[0],verification:'observation'}]}
  assert.equal(parseSpec(observation,model(source)).diagnostics[0].code,'unsupported-observation')
  const removed=editObjective(source,{id:edit.id,remove:true}).text
  assert.equal(parseSpec(spec,model(removed)).diagnostics[0].code,'broken-goal-ref')
  const changed=editObjective(source,edit).text
  const diff=await compareDesigns({text:source,format:'azweave',spec},{text:changed,format:'azweave'})
  assert.deepEqual(diff.impact.requirements,['checkout-response'])
})
test('scoped targets survive design handoff and flag changed acceptance criteria for review',async()=>{
  const companion=structuredClone(spec)
  companion.requirements[0].status='agreed'
  const pack=async(text,previousMapping)=>{
    const contract=await buildContract({source:text,companion},{state:'draft',asOf:'2026-12-18T09:30:00Z'})
    return prepareSpecKitContext(contract,{previousMapping}).entries
  }
  const first=await pack(source)
  assert.match(first[1].text,/journey:checkout.*250ms/)
  const updated=await pack(editObjective(source,edit).text,first[2].text)
  const rows=JSON.parse(updated[2].text).requirements
  assert.deepEqual(rows.filter(r=>r.review).map(r=>r.id),['checkout-response'])
})
test('migration from an older D2 objectives container refuses changed meaning',async()=>{
  const text='# azweave: 0.4\n# @layout elk\nobjectives: {goal: Target}\n'
  assert.throws(()=>editObjective(text,edit),/0\.5/)
  await assert.rejects(previewMigration({text}),/goal/)
})
