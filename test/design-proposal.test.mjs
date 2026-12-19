import {test,after} from 'node:test'
import assert from 'node:assert/strict'
import {disposeD2} from '../src/core/d2-engine.mjs'
import {designProposal} from '../src/core/design-proposal.mjs'
import spec from '../examples/Orders API private.spec.json' with {type:'json'}

after(disposeD2)
test('goals come from explicit values and survive a candidate recheck',async()=>{
  const input=structuredClone(spec)
  input.requirements[1].goalRef='recovery-point'
  await assert.rejects(designProposal({spec:input}),/goalRef/)
  const proposal=await designProposal({spec:input,goals:{'recovery-point':'15m'}})
  assert.equal(proposal.canCreate,true)
  assert.match(proposal.text,/recovery-point: 15m/)
  assert.equal((await designProposal({spec:proposal.companion,text:proposal.text})).canCreate,true)
})
test('Orders proposals preserve requirements, apply explicit checks and separate unknowns',async()=>{
  const clarifications=['Which region?']
  const p=await designProposal({spec,clarifications})
  assert.equal(p.canCreate,true)
  assert.deepEqual(p.companion.requirements,spec.requirements)
  assert.deepEqual(p.requirements.map(r=>r.traced),[true,false])
  assert.deepEqual(p.clarifications,clarifications)
  assert.equal(p.checks.results[0].outcome,'satisfied')
  assert.doesNotMatch(p.text,/\s(owner|region):|status: agreed/)
  assert.deepEqual(p.edgeIds,['(api -> db)[0]'])
  assert.deepEqual(await designProposal({spec:p.companion,text:p.text,clarifications}),p)
})
test('the pilot map survives a broken candidate or incorrect companion target',async()=>{
  const {text,companion}=await designProposal({spec})
  const cut=await designProposal({spec:companion,text:text.replace(/^api -> db:.*$/m,'')})
  assert.equal(cut.canCreate,false)
  assert.match(cut.errors.join(' '),/Expected connection/)
  companion.links[0].target.edge.index=1
  companion.checks[0].target.edge.index=1
  assert.equal((await designProposal({spec:companion,text})).canCreate,false)
  await assert.rejects(designProposal({spec:'not JSON'}),/JSON/)
})
