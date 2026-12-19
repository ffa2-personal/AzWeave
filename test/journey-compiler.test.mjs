import test from 'node:test'
import assert from 'node:assert/strict'
import {compileAzWeave,fieldsFor,journeyIssue,maxJourneySteps,operationId} from '../src/core/azweave.mjs'
import schema from '../schemas/azweave-model.schema.json' with {type:'json'}

const header='# azweave: 0.4\n'
const submit='client -> shop.api: Submit {operation: submit-order}'
const save='shop: {db <- api: Save {operation: write-order; data: internal}}'
const returnCall='shop.db -> client: Receipt {operation: receipt}'
const calls=[submit,save,returnCall]
const checkout=steps=>`journeys: {
  checkout: "Place order" {
    steps: "${steps}" # keep the agreed path
  }
}\n`

test('journeys reference the same directed operations regardless of declaration order or spelling',()=>{
  for(const order of [calls,[returnCall,save,submit]]){
    const source=(header+checkout('submit-order, write-order,receipt, submit-order')+order.join('\n')+
      '\njourneys: {store: "Save only" {steps: write-order}}').replaceAll('\n','\r\n')
    const {model,declarations,text,warnings,mapOffset}=compileAzWeave(source)
    assert.deepEqual(model.journeys,[
      {id:'checkout',title:'Place order',steps:['submit-order','write-order','receipt','submit-order'],line:3},
      {id:'store',title:'Save only',steps:['write-order'],line:10}
    ])
    assert.equal(declarations.journeys.length,2)
    assert.equal(model.connections.length,3)
    assert.deepEqual(warnings,[])
    assert.match(text,/# keep the agreed path\r\n/)
    assert.doesNotMatch(text,/journeys|checkout|steps:|write-order/)
    assert.equal(mapOffset(text.indexOf('Submit')),source.indexOf('Submit'))
  }
})

test('journeys use only the top-level 0.4 map and do not disable prior fields',()=>{
  const source='journeys: {checkout: "Visible child"}'
  for(const prefix of ['','# azweave: 0.1\n','# azweave: 0.2\n','# azweave: 0.3\n']){
    const {text,model}=compileAzWeave(prefix+source)
    assert.equal(text,prefix+source)
    assert.ok(!Object.hasOwn(model,'journeys'))
  }
  const nested=header+'shop: {'+source+'}'
  assert.equal(compileAzWeave(nested).text,nested)
  assert.equal(compileAzWeave(header+'journeys: {}').model.journeys,undefined)
  assert.deepEqual(fieldsFor('0.4'),fieldsFor('0.3'))
  const {model}=compileAzWeave(header+submit+'\nquestions: {q: "Who checks?" {on: "operation:submit-order"}}')
  assert.deepEqual(model.questions[0].on,{operation:'submit-order',src:'client',dst:'shop.api'})
})

test('journey validation reports the first unusable step and does not infer a route',()=>{
  for(const [steps,message] of [
    ['submit-order,missing',/Line 4: Journey "checkout", step 2: unknown operation "missing"/],
    ['submit-order,receipt',/Line 4: Journey "checkout", step 2: "submit-order" ends at "shop.api" but "receipt" starts at "shop.db"/],
    ['write-order,write-order',/Line 4: Journey "checkout", step 2: .*ends at/],
    ['submit-order,,receipt',/Line 4: Journey "checkout", step 2: .*operation ID/],
    ['operation:submit-order',/Line 4: Journey "checkout", step 1: .*operation ID/]
  ])assert.throws(()=>compileAzWeave(header+checkout(steps)+calls.join('\n')),message)
  const cycle=n=>header+checkout(Array(n).fill('repeat').join(','))+'api -> api: Retry {operation: repeat}'
  assert.equal(compileAzWeave(cycle(128)).model.journeys[0].steps.length,128)
  assert.throws(()=>compileAzWeave(cycle(129)),/Line 4: Journey "checkout", step 129: .*128/)
})

test('a journey requires a unique ID, a title and a single steps field',()=>{
  for(const [item,message] of [
    ['9check: "Order" {steps: submit-order}',/Invalid journey ID "9check"/],
    ['checkout: {steps: submit-order}',/Journey "checkout".*title/],
    ['checkout: "   " {steps: submit-order}',/Journey "checkout".*title/],
    ['checkout: "Order"',/Journey "checkout".*steps/],
    ['checkout: "Order" {steps: ""}',/Journey "checkout".*steps/],
    ['checkout: "Order" {steps: submit-order; steps: write-order}',/Journey "checkout".*only once/],
    ['checkout: "Order" {step: submit-order}',/Journey "checkout".*unknown field/]
  ])assert.throws(()=>compileAzWeave(header+'journeys: {'+item+'}\n'+submit),message)
  assert.throws(()=>compileAzWeave(header+checkout('submit-order').repeat(2)+submit),/Line 8: Duplicate journey "checkout"/)
})

test('schema and shared validator enforce journey shape, limits and target continuity',()=>{
  const {properties}=schema.properties.journeys.items
  assert.ok(schema.properties.version.enum.includes('0.4'))
  assert.equal(properties.steps.maxItems,maxJourneySteps)
  assert.equal(properties.steps.items.pattern,operationId.source)
  const operations=new Map([['submit-order',{src:'client',dst:'api'}]])
  const item={id:'checkout',title:'[withheld]',steps:['submit-order']}
  assert.equal(journeyIssue(item,operations),undefined)
  for(const bad of [null,{},[],42,{toString:null}]){
    for(const key of ['id','title','steps'])
      assert.equal(typeof journeyIssue({...item,[key]:bad},operations),'string')
    assert.equal(typeof journeyIssue({...item,steps:[bad]},operations),'string')
  }
})
