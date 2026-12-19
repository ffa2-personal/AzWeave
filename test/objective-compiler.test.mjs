import test from 'node:test'
import assert from 'node:assert/strict'
import {compileAzWeave,fieldsFor,objectiveValidator,operationId} from '../src/core/azweave.mjs'
import schema from '../schemas/azweave-model.schema.json' with {type:'json'}

const header='# azweave: 0.5\n'
const graph=`journeys: {checkout: "Place order" {steps: submit}}
client -> cloud.api: Submit {operation: submit}
cloud: {api: {service: azure.app-service}}
requirements: {latency: 1s}`
const fields='on: "service:cloud.api"; latency: 290ms; percentile: p95; window: 1d'
const objective=(id,body=fields)=>`objectives: {\n  ${id}: {${body}}\n}\n`

test('scoped objectives resolve forward references and preserve workload latency and D2 offsets',()=>{
  const source=(header+objective('api-speed')+objective('checkout-speed',
    'on: "journey:checkout"; latency: 0.5s; percentile: p99.9; window: 30d')+graph).replaceAll('\n','\r\n')
  const {model,declarations,text,warnings,mapOffset}=compileAzWeave(source)
  assert.deepEqual(model.objectives,[
    {id:'api-speed',on:{service:'cloud.api'},latency:'290ms',percentile:'p95',window:'1d',line:3},
    {id:'checkout-speed',on:{journey:'checkout'},latency:'0.5s',percentile:'p99.9',window:'30d',line:6}
  ])
  assert.deepEqual(model.requirements,{latency:'1s'})
  assert.equal(declarations.objectives.length,2)
  assert.deepEqual(declarations.targets.map(t=>[t.entry.key,t.on]),[['on',{service:'cloud.api'}]])
  assert.doesNotMatch(text,/objectives|speed|percentile|window/)
  assert.equal(mapOffset(text.indexOf('Submit')),source.indexOf('Submit'))
  assert.deepEqual(warnings,[])
})

test('objectives is reserved only as a top-level map starting with 0.5',()=>{
  const map='objectives: {goal: Target}'
  for(const prefix of ['','# azweave: 0.1\n','# azweave: 0.2\n','# azweave: 0.3\n','# azweave: 0.4\n',header+'team: {']){
    const source=prefix+map+(prefix.endsWith('{')?'}':'')
    const {text,model}=compileAzWeave(source)
    assert.equal(text,source)
    assert.ok(!Object.hasOwn(model,'objectives'))
  }
  assert.equal(compileAzWeave(header+'objectives: {}').model.objectives,undefined)
  assert.deepEqual(fieldsFor('0.5'),fieldsFor('0.4'))
})

test('objective errors identify the field line and objective ID',()=>{
  for(const [bad,message] of [
    ['service:api',/unknown service "api"/],['service:client',/unknown service "client"/],
    ['journey:missing',/unknown journey "missing"/],['operation:submit',/use on/]
  ])assert.throws(()=>compileAzWeave(header+objective('goal',fields.replace('service:cloud.api',bad))+graph),message)
  for(const field of fields.split('; ')){
    const incomplete=fields.split('; ').filter(f=>f!==field).join('; ')
    assert.throws(()=>compileAzWeave(header+objective('goal',incomplete)+graph),new RegExp('Line 3: Objective "goal".*'+field.split(':')[0]))
  }
  for(const [bad,message] of [
    ['cost: 3',/unknown field "cost"/],['window: 1h',/one scalar value for window/],
    ['window: {min: 2}',/one scalar value for window/]
  ])assert.throws(()=>compileAzWeave(header+objective('goal',fields+'\n'+bad)+graph),message)
  const badLimit=fields.replace(' latency: 290ms','\n latency: 0ms')
  assert.throws(()=>compileAzWeave(header+objective('goal',badLimit)+graph),/Line 4: Objective "goal": latency must be positive/)
  assert.throws(()=>compileAzWeave(header+'objectives: "Title" {}'),/Line 2: .*without a label/)
  assert.throws(()=>compileAzWeave(header+'objectives: {goal: "Title" {}}'),/Line 2: Objective "goal".*without a label/)
  assert.throws(()=>compileAzWeave(header+objective('bad_ID')+graph),/Invalid objective ID/)
  assert.throws(()=>compileAzWeave(header+objective('goal').repeat(2)+graph),/Line 6: Duplicate objective "goal"/)
})

test('conflicts compare exact decimal limits, percentile and window across all maps',()=>{
  const second='on: "service:cloud.api"; latency: 0.290s; percentile: p95.0; window: 24h'
  const compile=body=>compileAzWeave(header+objective('first')+objective('second',body)+graph)
  assert.equal(compile(second).model.objectives[1].latency,'0.290s')
  const conflict=second.replace('0.290s','290.000000000000001ms')
  for(const window of ['24h','1440m','1d'])
    assert.throws(()=>compile(conflict.replace('24h',window)),/Line 6: Objective "second".*conflicts with "first"/)
  for(const [original,changed] of [['24h','2d'],['p95.0','p100'],['p95.0','p1'],['service:cloud.api','journey:checkout']])
    assert.equal(compile(conflict.replace(original,changed)).model.objectives.length,2)
})

test('schema and contract validation reject invalid objective values',()=>{
  assert.ok(schema.properties.version.enum.includes('0.5'))
  const {properties}=schema.properties.objectives.items
  assert.equal(properties.id.pattern,operationId.source)
  const model=compileAzWeave(header+objective('goal')+graph).model
  const check=objectiveValidator(model),goal=model.objectives[0]
  for(const [key,bad] of Object.entries({
    id:['null','Invalid','1goal'],latency:['0ms','0.00s','-1s','1h','1','1e3ms'],
    percentile:['p0','p0.99','p100.1','p101','95'],window:['0d','-1m','1.5h','20s','1w']
  })){
    for(const value of bad){
      assert.equal(typeof check({...goal,[key]:value}),'string')
      if(value!=='null')assert.doesNotMatch(value,new RegExp(properties[key].pattern))
    }
  }
  for(const key of ['id','on','latency','percentile','window'])
    for(const value of [null,42,[],{toString:null}])assert.equal(typeof check({...goal,[key]:value}),'string')
  assert.equal(typeof check({...goal,on:{service:'cloud.api',journey:'checkout'}}),'string')
  assert.equal(check(goal),undefined)
  assert.match(check(goal),/Duplicate/)
})
