import {test,after} from 'node:test'
import assert from 'node:assert/strict'
import {runD2,disposeD2} from '../src/core/d2-engine.mjs'
import {layoutSignature} from '../src/core/layout-options.mjs'

after(disposeD2)
test('layout alternatives preserve nested service IDs, parallel edges, semantics and comments',async()=>{
  const text=`# azweave: 0.1
# @layout elk
direction: right
requirements: {recovery-time: "1h"}
cloud: {
  boundary: subscription
  apps: {
    api: "Regional application programming interface for sales" {service: azure.app-service}
  }
  data: {
    db: "Regional sales data and reporting history" {service: azure.sql-database}
  }
  apps.api -> data.db: "Store order information and audit details" {protocol: TDS}
  apps.api -> data.db: "Read the previous order history"
}
# Keep this very long comment unchanged in all results
# @azweave {"version":1,"positions":{"cloud.apps.api":[50,30]}}
`
  const sourceFormat='azweave'
  const initial=await runD2({text,sourceFormat,compare:true})
  assert.equal(initial.comparison.wrapped,4)
  assert.equal(initial.comparison.options.length,6)
  assert.deepEqual(initial.edges.map(e=>e.id),['cloud.(apps.api -> data.db)[0]','cloud.(apps.api -> data.db)[1]'])
  for(const option of initial.comparison.options){
    assert.match(option.text,/# Keep this very long comment unchanged in all results/)
    assert.doesNotMatch(option.text,/# @azweave /)
    const result=await runD2({text:option.text,sourceFormat})
    assert.equal(layoutSignature(result),layoutSignature(initial))
    assert.match(result.svg,/<svg/)
  }
})

test('layout alternatives shift record lines without changing the signature',async()=>{
  const text='# azweave: 0.2\ndecisions: {\n  sql-auth: "Use managed identity" {status: agreed; on: "api -> db"}\n}\napi -> db\n'
  const sourceFormat='azweave'
  const initial=await runD2({text,sourceFormat,compare:true})
  for(const option of initial.comparison.options){
    const result=await runD2({text:option.text,sourceFormat})
    assert.deepEqual(result.model.decisions.map(d=>[d.line,d.on]),[[4,{src:'api',dst:'db'}]])
    assert.equal(layoutSignature(result),layoutSignature(initial))
  }
  const changed=await runD2({text:text.replace('agreed','rejected'),sourceFormat})
  assert.notEqual(layoutSignature(changed),layoutSignature(initial))
})

test('comparison leaves rich text intact and refuses locked diagrams',async()=>{
  const text='note: |md\n  **A long note which should retain its original formatting**\n|\n'
  const {comparison}=await runD2({text,compare:true})
  assert.ok(comparison.options.every(o=>o.text.includes(text)))
  await assert.rejects(runD2({text:text+'# @canvas {"locks":["note"]}',compare:true}),/Unlock/)
})
