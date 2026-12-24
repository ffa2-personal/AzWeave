import {test,after} from 'node:test'
import assert from 'node:assert/strict'
import {previewWorkshopCopy} from '../src/core/workshop-copy.mjs'
import {designProposal} from '../src/core/design-proposal.mjs'
import {disposeD2} from '../src/core/d2-engine.mjs'
import {compileAzWeave} from '../src/core/azweave.mjs'
import {upsertRecord} from '../src/core/azweave-records.mjs'
import spec from '../examples/Orders API private.spec.json' with {type:'json'}

after(disposeD2)
test('keep only selected clarification lines, with stable question IDs on recheck',async()=>{
  const first='Who signs off?',second='Who signs off!',secret='Unshared negotiation note'
  const options={spec,clarifications:[first,secret,first,second],retainClarifications:[first,first,second]}
  const proposal=await designProposal(options)
  assert.equal(proposal.canCreate,true)
  const {questions,decisions}=compileAzWeave(proposal.text).model
  assert.equal(questions.length,3)
  assert.deepEqual(questions.slice(1).map(q=>q.text),[first,second])
  assert.equal(new Set(questions.map(q=>q.id)).size,3)
  assert.ok(questions.every(q=>q.status==='open'&&!q.owner&&!q.answer))
  assert.equal(decisions,undefined)
  assert.ok(!proposal.text.includes(secret))
  assert.ok(!JSON.stringify(proposal.companion).includes('Who signs off'))
  const again=await designProposal({...options,spec:proposal.companion,text:proposal.text})
  assert.equal(again.text,proposal.text)
  const answered=upsertRecord(proposal.text,{kind:'question',id:questions[1].id,fields:{status:'answered',answer:'Team'}})
  await assert.rejects(designProposal({...options,text:answered.text}),/resolved/)
  await assert.rejects(designProposal({...options,retainClarifications:['not supplied']}),/supplied/)
  const ordinary=await designProposal({spec,clarifications:[first]})
  assert.ok(!ordinary.text.includes(first))
})
test('Workshop adds only a prefix and preserves labels, arrows, views and routing in D2',async()=>{
  const source=['# @layout elk','# @story [{"title":"Pilot","caption":"Start","ids":["a"],"mode":"only","notes":"Private"}]',
    '# @views [{"id":"view-1","name":"Pilot","preset":"full","include":["a"],"exclude":[],"collapsed":[]}]',
    '# @ref {"title":"Guide","url":"https://example.com/","node":"a"}',
    'a: |md','  ## Goals','|','b: Service','a -> b: One','a -> b: Two','b -> a: Response',
    '# @explain {"version":1,"links":[["a","b"]]}',''].join('\r\n')
  const p=await previewWorkshopCopy(source)
  assert.deepEqual(p.blockers,[])
  assert.equal(p.text,'# azweave: 0.7\r\n# @routing engine\r\n'+source)
  assert.deepEqual(p.topology.before,p.topology.after)
  assert.equal(p.topology.after.edges.length,3)
  assert.equal(p.topology.after.references.length,1)
  assert.equal(p.topology.after.scenes.length,1)
  assert.equal(p.topology.after.views[0].name,'Pilot')
  const markdown='intro: |md\n  # AzWeave workshop\n  Meet the team\n|\na -> b\n'
  const withMarkdown=await previewWorkshopCopy(markdown)
  assert.deepEqual(withMarkdown.blockers,[])
  assert.equal(withMarkdown.text,withMarkdown.prefix+markdown)
  const routed=await previewWorkshopCopy('# @routing clear\nx -> y\n')
  assert.equal(routed.text,'# azweave: 0.7\n# @routing clear\nx -> y\n')
})
test('reserved names, changed meaning and existing headers never produce workshop source',async()=>{
  for(const original of ['questions: {legacy: Child}','a: {service: azure.app-service}','# azweave: 0.1\nx -> y']){
    const plan=await previewWorkshopCopy(original)
    assert.ok(plan.blockers.length)
    assert.equal(plan.text,undefined)
  }
})
