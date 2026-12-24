import test from 'node:test'
import assert from 'node:assert/strict'
import {compileAzWeave,edgeFields,fieldsFor,operationId,targetService} from '../src/core/azweave.mjs'
import {runD2,disposeD2} from '../src/core/d2-engine.mjs'
import schema from '../schemas/azweave-model.schema.json' with {type:'json'}

const header='# azweave: 0.3\n'
const read='api -> db: Read {operation: read-order; data: internal}'
const write='api -> db: Write {operation: write-order; protocol: TDS}'
const records=`decisions: {commit: "Confirm after commit" {status: agreed; on: "operation:write-order"}}
questions: {
  audit: "Who audits?" {on: "operation:write-order"}
  pair: "All calls?" {on: "shop.api -> shop.db"}
  owner: "Who owns this?" {on: shop.api}
}`

test('operation references survive reordering, caption changes and reversed spelling in a nested scope',async t=>{
  t.after(disposeD2)
  const target={operation:'write-order',src:'shop.api',dst:'shop.db'}
  for(const calls of [[read,write],['db <- api: Save {operation: "write-order"; protocol: TDS}',read]]){
    const source=header+records+'\nshop: {\n  api: {service: azure.app-service; owner: Orders}\n  '+calls.join('\n  ')+'\n}'
    const {text,model,warnings,declarations,mapOffset}=compileAzWeave(source)
    assert.deepEqual(warnings,[])
    assert.deepEqual(model.decisions[0].on,target)
    assert.deepEqual(model.questions.map(q=>q.on),[target,{src:'shop.api',dst:'shop.db'},{node:'shop.api'}])
    assert.deepEqual(declarations.targets.slice(0,2).map(t=>t.on),[target,target])
    assert.equal(targetService(model,'operation:write-order').owner,'Orders')
    assert.equal(model.connections.find(c=>c.operation==='write-order').protocol,'TDS')
    assert.doesNotMatch(text,/operation:|write-order|read-order/)
    assert.equal(mapOffset(text.indexOf('Read')),source.indexOf('Read'))
    const {edges,shapes}=await runD2({text,check:true,previewLayout:'elk'})
    assert.deepEqual(shapes.map(s=>s.id).sort(),['shop','shop.api','shop.db'])
    assert.equal(edges.length,2)
    assert.deepEqual(edges.map(e=>e.label).sort(),calls[0]===read?['Read','Write']:['Read','Save'])
  }
})

test('operation is opt-in and plain children, Markdown and comments retain their meaning',()=>{
  const source=read+'\noperation: "A node"\n'
  for(const prefix of ['','# azweave: 0.1\n','# azweave: 0.2\n']){
    const {model,text}=compileAzWeave(prefix+source)
    assert.match(text,/operation: read-order/)
    assert.equal(model.connections[0].operation,undefined)
    assert.ok(!fieldsFor(model.version).edgeFields.includes('operation'))
  }
  const plain='operation: "A node"\n# operation: one\nnote: |md\n  operation: one\n|\n'
  assert.equal(compileAzWeave(header+plain).text,header+plain)
  assert.deepEqual(fieldsFor('0.3').edgeFields,[...edgeFields,'operation'])
  assert.ok(!edgeFields.includes('operation'))
  assert.ok(schema.properties.version.enum.includes('0.3'))
  for(const kind of ['decisions','questions','connections']){
    const fields=schema.properties[kind].items.properties
    assert.equal((fields.on?.properties??fields).operation.pattern,operationId.source)
  }
})

test('an operation must identify exactly one explicit directed call',()=>{
  for(const declaration of ['api -> db -> log','api -- db','api <-> db','* -> db','api -> *','(api -> db)[0]']){
    assert.throws(()=>compileAzWeave(header+declaration+': {\n  operation: write-order\n}'),/^SyntaxError: Line 3: .*explicit directed connection/)
  }
  assert.throws(()=>compileAzWeave(header+'*: {api -> db: {operation: write-order}}'),/Line 2: .*wildcards/)
  assert.throws(()=>compileAzWeave(header+read+'\nother: {'+read+'}'),/Line 3: Duplicate operation "read-order"/)
  assert.throws(()=>compileAzWeave(header+'a -> b: {operation: first; operation: second}'),/Line 2: .*one operation/)
  for(const bad of ['','null','A','1-order','a.b','a_b','two words','a'.repeat(65),'{}'])
    assert.throws(()=>compileAzWeave(header+'a -> b: {operation: '+bad+'}'),/Line 2: operation:/)
  const longest='a'.repeat(64)
  assert.equal(compileAzWeave(header+'a -> b: {operation: '+longest+'}').model.connections[0].operation,longest)
})

test('missing or malformed operation targets fail on the reference line without widening to all calls',()=>{
  assert.throws(()=>compileAzWeave(header+records+'\nshop: {'+read+'}'),/Line 2: Unknown operation "write-order"/)
  for(const bad of ['','read.order','Write-order',' read-order'])
    assert.throws(()=>compileAzWeave(header+'questions: {q: Ask {\n  on: "operation:'+bad+'"\n}}'),/Line 3: on: .*operation ID/)
})
