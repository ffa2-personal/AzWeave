import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {parseSpec,kinds,priorities,statuses,maxSpecSource} from '../src/core/architecture-spec.mjs'
import {compileAzWeave} from '../src/core/azweave.mjs'
import schema from '../schemas/architecture-spec-v1.schema.json' with {type:'json'}

const example=name=>readFileSync(new URL('../examples/'+name,import.meta.url),'utf8')
const orders=example('Orders API.spec.json')
const edit=change=>{
  const spec=JSON.parse(orders)
  change(spec.requirements,spec)
  return spec
}
const found=result=>result.diagnostics.map(({code,pointer})=>[code,pointer])
function freeze(value){
  if(value&&typeof value==='object')Object.values(Object.freeze(value)).forEach(freeze)
  return value
}

test('the Orders companion parses before any service is modelled',()=>{
  for(const model of [undefined,null,compileAzWeave('').model]){
    const {requirements,goals,diagnostics}=parseSpec(orders,model)
    assert.deepEqual(diagnostics,[])
    assert.deepEqual(goals,[])
    assert.deepEqual(requirements,[
      {id:'sql-private',statement:'The Orders API must use a private endpoint for SQL.',kind:'constraint',priority:'mandatory',status:'agreed',
        verification:'review',acceptance:'The API to SQL connection declares private-endpoint.'},
      {id:'audit-owner',statement:'Assign responsibility for reviewing order audit logs.',kind:'functional',priority:'mandatory',status:'agreed',
        verification:'review',acceptance:'Record an agreed decision naming the responsible team.'}
    ])
  }
  // Text, a parsed value and a file saved with a byte order mark read the same.
  assert.deepEqual(parseSpec(JSON.parse(orders)),parseSpec(orders))
  assert.deepEqual(parseSpec('﻿'+orders),parseSpec(orders))
  assert.deepEqual(parseSpec({schemaVersion:1,requirements:[]}),{requirements:[],goals:[],diagnostics:[]})
})

test('invalid records are rejected with the record index and field',()=>{
  const result=parseSpec(edit(records=>{
    records.push({...records[0]},{...records[1],id:'cost',priority:'urgent'},{...records[1],id:'blank',statement:' \n'})
    delete records[1].acceptance
  }))
  assert.deepEqual(found(result),[
    ['missing-acceptance','/requirements/1/acceptance'],
    ['duplicate-id','/requirements/2/id'],
    ['invalid-field','/requirements/3/priority'],
    ['invalid-field','/requirements/4/statement']
  ])
  assert.match(result.diagnostics[1].message,/"sql-private" is already used at \/requirements\/0/)
  assert.match(result.diagnostics[2].message,/^priority: use one of mandatory, recommended, optional\.$/)
  // Only records that passed every check are returned.
  assert.deepEqual(result.requirements.map(r=>r.id),['sql-private'])
  // Acceptance is required only once a mandatory requirement is agreed.
  for(const change of [{status:'proposed'},{priority:'recommended'},{status:'retired'}])
    assert.deepEqual(found(parseSpec(edit(records=>{
      delete Object.assign(records[0],change).acceptance
    }))),[])
  assert.deepEqual(found(parseSpec(edit(records=>{records[0].acceptance=''}))),[['invalid-field','/requirements/0/acceptance']])
  assert.deepEqual(found(parseSpec(edit(records=>{
    records[0]={id:'Sql_Private',kind:'rule',status:'done',owner:7,source:null,note:'x','a/b~c':1}
    records[1]='audit-owner'
  }))),[
    ['unknown-key','/requirements/0/note'],
    ['unknown-key','/requirements/0/a~1b~0c'],
    ['invalid-field','/requirements/0/id'],
    ['missing-field','/requirements/0/statement'],
    ['invalid-field','/requirements/0/kind'],
    ['missing-field','/requirements/0/priority'],
    ['invalid-field','/requirements/0/status'],
    ['invalid-field','/requirements/0/owner'],
    ['invalid-field','/requirements/0/source'],
    ['invalid-record','/requirements/1']
  ])
  for(const id of ['a--b','-a','a-','A','a b','',7])
    assert.deepEqual(found(parseSpec(edit(records=>{records[0].id=id}))),[['invalid-field','/requirements/0/id']],String(id))
})

test('a malformed or newer companion is rejected, never read in part',()=>{
  for(const [input,code,pointer] of [
    ['{"schemaVersion":1,','invalid-json',''],
    ['[]','invalid-spec',''],
    [null,'invalid-spec',''],
    [{requirements:[]},'unsupported-version','/schemaVersion'],
    [{schemaVersion:2,requirements:[]},'unsupported-version','/schemaVersion'],
    [{schemaVersion:'1',requirements:[]},'unsupported-version','/schemaVersion'],
    [{schemaVersion:1},'missing-field','/requirements'],
    [{schemaVersion:1,requirements:{}},'invalid-field','/requirements'],
    [{schemaVersion:1,requirements:Array(10_001).fill({})},'too-large','/requirements'],
    [' '.repeat(maxSpecSource+1),'too-large','']
  ]){
    const result=parseSpec(input)
    assert.deepEqual(found(result),[[code,pointer]])
    assert.deepEqual(result.requirements,[])
  }
  // Sections and verification methods from later specs are named, not skipped.
  const later=parseSpec(edit((records,spec)=>{
    Object.assign(spec,{links:[],blockingQuestions:[],checks:[],policyBindings:[],exclusions:[],notes:'x'})
  }))
  assert.deepEqual(found(later),[...['links','blockingQuestions','checks','policyBindings','exclusions'].map(key=>['unsupported-section','/'+key]),['unknown-key','/notes']])
  assert.match(later.diagnostics[0].message,/not supported yet/)
  assert.deepEqual(found(parseSpec(edit(records=>{
    records[0].verification='model'
    records[1].verification='inspection'
  }))),[['unsupported-verification','/requirements/0/verification'],['invalid-field','/requirements/1/verification']])
  assert.deepEqual(found(parseSpec(edit(records=>{records[0].verification='review'}))),[])
})

test('a goal reference resolves from the source on every evaluation',()=>{
  const source='# azweave: 0.2\nrequirements: {recovery-point: 15m; availability: 99.9%}\n'
  const companion=JSON.stringify(edit(records=>{
    records.push({id:'order-loss',statement:'Lose at most the agreed window of orders.',kind:'quality',priority:'recommended',status:'proposed',goalRef:'recovery-point'})
  }))
  const read=text=>parseSpec(companion,compileAzWeave(text).model)
  const bound=read(source)
  assert.deepEqual(bound.diagnostics,[])
  assert.deepEqual(bound.goals,[{key:'recovery-point',value:'15m',requirements:['order-loss']},{key:'availability',value:'99.9%',requirements:[]}])
  // The companion names the goal and never holds its value.
  assert.deepEqual(bound.requirements[2],{id:'order-loss',statement:'Lose at most the agreed window of orders.',kind:'quality',priority:'recommended',status:'proposed',
    verification:'review',goalRef:'recovery-point'})
  const edited=read(source.replace('15m','5m'))
  assert.equal(edited.goals[0].value,'5m')
  assert.deepEqual(edited.requirements,bound.requirements)
  const deleted=read(source.replace('recovery-point: 15m; ',''))
  assert.deepEqual(found(deleted),[['broken-goal-ref','/requirements/2/goalRef']])
  assert.match(deleted.diagnostics[0].message,/no "recovery-point" goal/)
  assert.deepEqual(deleted.goals,[{key:'availability',value:'99.9%',requirements:[]}])
  assert.equal(deleted.requirements.length,3)
  // Only a goal declared in the model resolves, whatever the key is called.
  for(const goalRef of ['__proto__','constructor','toString','recovery-pont'])
    assert.deepEqual(found(parseSpec(edit(records=>{records[0].goalRef=goalRef}),compileAzWeave(source).model)),[['broken-goal-ref','/requirements/0/goalRef']],goalRef)
  // A retired record keeps its reference but no longer accounts for the goal.
  const retired=parseSpec(edit(records=>{
    Object.assign(records[0],{status:'retired',goalRef:'recovery-point'})
    Object.assign(records[1],{goalRef:'availability'})
  }),compileAzWeave(source).model)
  assert.deepEqual(retired.diagnostics,[])
  assert.deepEqual(retired.goals.map(goal=>goal.requirements),[[],['audit-owner']])
})

test('an ID outlives a new statement and a retired record',()=>{
  const reworded=parseSpec(edit(records=>{
    records[0].statement='Reach SQL only over a private endpoint.'
    records[1].status='retired'
  }))
  assert.deepEqual(reworded.diagnostics,[])
  assert.deepEqual(reworded.requirements.map(({id,status})=>[id,status]),[['sql-private','agreed'],['audit-owner','retired']])
  assert.equal(reworded.requirements[0].statement,'Reach SQL only over a private endpoint.')
  // A retired ID stays taken.
  assert.deepEqual(found(parseSpec(edit(records=>{
    records[1].status='retired'
    records.push({...records[0],id:'audit-owner'})
  }))),[['duplicate-id','/requirements/2/id']])
})

// Captured before the companion existed. A change here means existing sources
// compile differently, which this track must never cause.
const compiled={
  'Fabric sales intelligence.d2':['e1263b0e225588134b53bcb6e8f4c3d4c41c0a08a3b254add29909aaf6d7f90e','d83ff81e6c6d77c7e597fee55e293787b007fe5e14894cc0f6df9f43c6aa4dca'],
  'Orders API.azweave':['b88d5a84398f2e2875de4ba5506f33be17d77db975200e941c7332edc8e12e99','8f6315ebeefdbfc49bf68cd17567df5033c6ffffcaa66bd44da075941d9c1d53'],
  'Orders API decisions.azweave':['603f911ac4f7e0477511082711c4a3e6270051a14fde7e2cddf5842a801ac737','b8b67e83ae22200ddf939c2bd17dcb8905347edd1a0abb2bfe150a3cb4b43ee7']
}
test('D2, v0.1 and v0.2 sources compile byte for byte as before, with or without a companion',()=>{
  const sha=text=>createHash('sha256').update(text).digest('hex')
  const digest=({text,model})=>[sha(text),sha(JSON.stringify({...model,catalog:undefined}))]
  for(const [name,expected] of Object.entries(compiled)){
    const source=example(name),before=compileAzWeave(source)
    assert.deepEqual(digest(before),expected,name)
    assert.deepEqual(before.warnings,[],name)
    // Reading a companion leaves the model and the companion untouched.
    const spec=freeze(JSON.parse(orders))
    assert.deepEqual(parseSpec(spec,freeze(before.model)).diagnostics,[],name)
    assert.deepEqual(spec,JSON.parse(orders))
    assert.deepEqual(digest(compileAzWeave(source)),expected,name)
  }
  assert.equal(compileAzWeave(example('Fabric sales intelligence.d2')).text,example('Fabric sales intelligence.d2'))
  assert.deepEqual(Object.keys(compiled).map(name=>compileAzWeave(example(name)).model.version),['0.1','0.1','0.2'])
})

test('the published schema and the parser agree',()=>{
  const record=schema.properties.requirements.items
  assert.equal(schema.properties.schemaVersion.const,1)
  assert.deepEqual(schema.required,['schemaVersion','requirements'])
  assert.equal(schema.additionalProperties,false)
  assert.equal(record.additionalProperties,false)
  assert.deepEqual([record.properties.kind.enum,record.properties.priority.enum,record.properties.status.enum],[kinds,priorities,statuses])
  // Every schema key is accepted, every other key is rejected, and each required key is required.
  const full={id:'a',statement:'s',kind:'quality',priority:'optional',status:'proposed',verification:'review',owner:'o',source:'c',acceptance:'t',goalRef:'availability'}
  assert.deepEqual(Object.keys(record.properties).sort(),Object.keys(full).sort())
  assert.deepEqual(parseSpec({schemaVersion:1,requirements:[full]},{requirements:{availability:'99%'}}).diagnostics,[])
  for(const key of Object.keys(full)){
    const {[key]:removed,...rest}=full
    assert.equal(parseSpec({schemaVersion:1,requirements:[rest]},{requirements:{availability:'99%'}}).diagnostics.length,Number(record.required.includes(key)),key)
  }
  const pattern=new RegExp(record.properties.id.pattern)
  for(const [id,valid] of [['sql-private',true],['a1',true],['a--b',false],['-a',false],['a-',false],['A',false]]){
    assert.equal(pattern.test(id),valid,id)
    assert.equal(!parseSpec({schemaVersion:1,requirements:[{...full,id}]},{requirements:{availability:'99%'}}).diagnostics.length,valid,id)
  }
  assert.deepEqual(record.if.properties,{status:{const:'agreed'},priority:{const:'mandatory'}})
  assert.deepEqual(record.then.required,['acceptance'])
})
