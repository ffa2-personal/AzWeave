import {test,after} from 'node:test'
import assert from 'node:assert/strict'
import {disposeD2} from '../src/core/d2-engine.mjs'
import {designSummary} from '../src/core/summary.mjs'
import {inspect} from '../src/core/inspect.mjs'
import {outcome,editOutcome,editFields,edgeSelection,answerQuestion,reopenQuestion,decisionDraft} from '../src/core/workshop.mjs'
import {compileAzWeave} from '../src/core/azweave.mjs'

after(disposeD2)
const source='# azweave: 0.2\nrequirements: {recovery-point: "15m"}\napi: Orders\ndb: Data\napi -> db: write\napi -> db: read\ndb -> api: reply\n'
const format='azweave'
test('workshop outcome is explicitly public and source comments stay private',async()=>{
  const marker='# private C:\\Users\\example\n# @story [{"title":"Public","mode":"all","notes":"SECRET","caption":"","ids":[]}]\n'
  const original=source.replace('requirements:',marker+'requirements:').replaceAll('\n','\r\n')
  const before=compileAzWeave(original).model.requirements
  const next=editOutcome(original,'Write orders\nConfirm success',before,{'recovery-point':'5m'})
  assert.equal(outcome(next),'Write orders\nConfirm success')
  assert.doesNotMatch(next,/(?<!\r)\n/)
  assert.match(next,/recovery-point: "5m"/)
  assert.ok(next.includes('private C:\\Users'))
  const {markdown}=await designSummary(next,{format,workshop:true})
  assert.match(markdown,/Write orders/)
  assert.doesNotMatch(markdown,/private C|SECRET|Users/)
  assert.equal((await designSummary(source,{format,workshop:true})).markdown,(await designSummary(source,{format})).markdown)
})
test('services preserve braceless labels and target an exact parallel connection',async()=>{
  const assigned=editFields(source,{}, {service:'azure.app-service',identity:'system-assigned'},{node:'api'})
  const inventory=await inspect(assigned,{format})
  assert.equal(inventory.shapes.find(n=>n.id==='api').label,'Orders')
  const {fields,target}=edgeSelection(inventory,inventory.edges.find(e=>e.id==='(api -> db)[1]'))
  const updated=editFields(assigned,fields,{connectivity:'private'},target,inventory)
  assert.deepEqual(compileAzWeave(updated).model.connections.map(c=>c.connectivity),[undefined,'private',undefined])
  const removed=editFields(updated,{connectivity:'private'},{connectivity:''},target,inventory)
  assert.ok(compileAzWeave(removed).model.connections.every(c=>!c.connectivity))
  assert.equal(edgeSelection(inventory,{...inventory.edges[1]}),undefined)
  const ambiguous={...inventory,edges:inventory.edges.slice(1)}
  assert.equal(edgeSelection(ambiguous,ambiguous.edges[0]),undefined)
})
test('an answer alone never claims agreement',()=>{
  const text=source+'questions: {access: "Who grants access?" {status: open}}\n'
  const q=compileAzWeave(text).model.questions[0]
  assert.throws(()=>answerQuestion(text,q,' ',true))
  const model=compileAzWeave(answerQuestion(text,q,'Ask the owner')).model
  assert.equal(model.questions[0].status,'answered')
  assert.equal(model.decisions?.length??0,0)
})
test('a reopened question is undecided again',()=>{
  const text=source+'questions: {access: "Who grants access?" {status: open}}\n'
  const read=text=>compileAzWeave(text).model
  const decided=answerQuestion(text,read(text).questions[0],'The platform team\nAfter a weekly review',true)
  const reopen=text=>reopenQuestion(text,read(text).questions[0],read(text).decisions)
  const reopened=reopen(decided)
  // The agreement goes back to proposed and stays linked; the old answer leaves the record.
  assert.equal(reopened.decision,'access')
  assert.deepEqual(read(reopened.text).questions.map(({line,...q})=>q),[{id:'access',text:'Who grants access?',status:'open',decision:'access'}])
  assert.deepEqual(read(reopened.text).decisions.map(d=>[d.id,d.status,d.rationale]),[['access','proposed','The platform team\nAfter a weekly review']])
  assert.deepEqual(compileAzWeave(reopened.text).warnings,[])
  // A decision that was never agreed, or no longer is, stays as it is.
  for(const status of ['proposed','rejected','superseded']){
    const result=reopen(decided.replace('status: agreed','status: '+status))
    assert.equal(result.decision,undefined)
    assert.deepEqual(read(result.text).decisions.map(d=>d.status),[status])
    assert.equal(read(result.text).questions[0].status,'open')
  }
  // Without a decision only the question changes.
  const dropped=text.replace('status: open','status: dropped')
  assert.deepEqual(reopen(dropped),{text,decision:undefined})
})
test('a decision title gives the question and what was agreed',()=>{
  const text=source+'questions: {access: "Who grants access?" {status: open}}\n'
  const q=compileAzWeave(text).model.questions[0]
  const decide=answer=>{const {title,rationale,status}=compileAzWeave(answerQuestion(text,q,answer,true)).model.decisions[0];return [title,rationale,status]}
  assert.deepEqual(decide('The platform team'),['Who grants access? The platform team',undefined,'agreed'])
  // A longer answer stays complete in the rationale.
  assert.deepEqual(decide('The platform team\nAfter a weekly review'),['Who grants access? The platform team','The platform team\nAfter a weekly review','agreed'])
  assert.equal(decisionDraft({text:'Pilot region'},'East').title,'Pilot region: East')
  assert.deepEqual(decisionDraft({text:'Pilot region?'},''),{title:'Pilot region?',rationale:''})
})
