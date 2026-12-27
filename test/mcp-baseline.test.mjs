import {test} from 'node:test'
import assert from 'node:assert/strict'
import {measureSession} from '../scripts/mcp-baseline.mjs'

for(const readOnly of [true,false]){
  test('SE baseline preserves review evidence and Orders behavior, readOnly='+readOnly,async()=>{
    const report=await measureSession(readOnly)
    for(const id of ['web','analytics']){
      const results=report.proposals.filter(p=>p.id===id)
      assert.deepEqual(results.map(p=>p.coverage),['unknown','matched','missing'])
      assert.deepEqual(results.map(p=>p.canCreate),[false,true,false])
      assert.ok(results.every(p=>p.withoutMap==='unknown'&&!p.ordersAssumption))
      assert.deepEqual(results.map(p=>p.independentMatch),[undefined,true,false])
    }
    assert.equal(report.promptTemplates,2)
    assert.equal(report.files,0)
    assert.equal(report.writes===0,readOnly)
    assert.equal(report.orders,true)
    assert.equal(report.web.expectationsMet,true)
    assert.equal(report.web.layout,0)
    for(const id of ['managed-sql','restore','least-privilege','capacity','observability','web-baseline'])
      assert.ok(report.web.findings.includes(id),id)
    // Six findings: one leads, five remain, and all six can still be read.
    const {ask,remaining,items,agreed}=report.web.priorities
    assert.equal(report.web.findings.length,6)
    assert.equal(ask.rule,'restore')
    assert.equal(remaining,5)
    assert.deepEqual(items.map(i=>i.rule).sort(),[...report.web.findings].sort())
    assert.deepEqual(agreed,[])
    assert.ok(report.eager.bytes>report.deferred.bytes)
    assert.ok(report.calls.every(call=>call.bytes>0))
  })
}
