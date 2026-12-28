import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {parseSpec,kinds,priorities,statuses,targetKinds,verifications,observedGoals,checkOps,checkable,vocabulary,maxSpecSource} from '../src/core/architecture-spec.mjs'
import {compileAzWeave} from '../src/core/azweave.mjs'
import {geographyOf,regionNames,regionName} from '../src/intelligence/regions.mjs'
import schema from '../schemas/architecture-spec-v1.schema.json' with {type:'json'}

const example=name=>readFileSync(new URL((name.endsWith('.d2')?'./fixtures/':'../examples/')+name,import.meta.url),'utf8')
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
    const {requirements,links,goals,diagnostics}=parseSpec(orders,model)
    assert.deepEqual(diagnostics,[])
    assert.deepEqual(goals,[])
    // A link is read for shape alone here; the diagram need not exist yet.
    assert.deepEqual(links,[{requirement:'sql-private',target:{edge:{src:'api',dst:'db',index:0}}}])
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
  assert.deepEqual(parseSpec({schemaVersion:1,requirements:[]}),{requirements:[],links:[],checks:[],blockingQuestions:[],policyBindings:[],exclusions:[],goals:[],diagnostics:[]})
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
    ['invalid-record','/requirements/1'],
    // The example links sql-private, an ID this edit removed from the file.
    ['unknown-requirement','/links/0/requirement']
  ])
  for(const id of ['a--b','-a','a-','A','a b','',7])
    assert.deepEqual(found(parseSpec(edit(records=>{records[0].id=id}))),[['invalid-field','/requirements/0/id'],['unknown-requirement','/links/0/requirement']],String(id))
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
  assert.deepEqual(found(later),[['unknown-key','/notes']])
  assert.match(later.diagnostics[0].message,/^Unknown key "notes"\. Use schemaVersion, requirements, links, checks, blockingQuestions, policyBindings and exclusions\.$/)
  const methods=parseSpec(edit(records=>{
    records[0].verification='observation'
    records[1].verification='inspection'
  }))
  assert.deepEqual(found(methods),[['missing-goal-ref','/requirements/0/goalRef'],['invalid-field','/requirements/1/verification']])
  assert.match(methods.diagnostics[0].message,/^goalRef: required when verification is observation\. Name the goal the measurement is compared with: recovery-time\.$/)
  assert.match(methods.diagnostics[1].message,/^verification: use one of review, model, observation\.$/)
  // An observation is a measurement compared with a recovery-time goal of the source, so the requirement names that goal.
  const goals={requirements:{'recovery-time':'30m','recovery-point':'15m'}}
  const observed=(goalRef,model=goals)=>parseSpec(edit(records=>{Object.assign(records[0],{verification:'observation',goalRef})}),model)
  assert.deepEqual([found(observed('recovery-time')),observed('recovery-time').requirements[0].verification,observed('recovery-time').goals[0]],
    [[],'observation',{key:'recovery-time',value:'30m',requirements:['sql-private']}])
  assert.deepEqual([found(observed('recovery-point')),observed('recovery-point').requirements.map(r=>r.id)],[[['unsupported-observation','/requirements/0/goalRef']],['audit-owner']])
  assert.match(observed('recovery-point').diagnostics[0].message,/^goalRef: a "recovery-point" goal cannot be verified by observation\. Use recovery-time, or another verification method\.$/)
  assert.deepEqual(found(observed('recovery-time',null)),[['broken-goal-ref','/requirements/0/goalRef']])
  assert.deepEqual(found(observed(7)),[['invalid-field','/requirements/0/goalRef']])
  assert.deepEqual(observedGoals,['recovery-time'])
  // A requirement can be verified by review or by the model; a model one may still lack its check here.
  for(const verification of verifications.slice(0,2)){
    const read=parseSpec(edit(records=>{records[0].verification=verification}))
    assert.deepEqual([found(read),read.requirements[0].verification,read.checks],[[],verification,[]])
  }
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

test('a link names one requirement and exactly one target',()=>{
  const link=target=>({requirement:'audit-owner',target})
  const read=links=>parseSpec(edit((records,spec)=>{spec.links=links}))
  const targets=[{node:'cloud.db'},{decision:'audit-team'},{question:'sql-network'},{edge:{src:'api',dst:'db',index:1}}]
  const all=read(targets.map(link))
  assert.deepEqual(all.diagnostics,[])
  assert.deepEqual(all.links,targets.map(link))
  // The section is optional, and an edge is returned with its keys in one order.
  assert.deepEqual(parseSpec(edit((records,spec)=>{delete spec.links})).links,[])
  assert.equal(JSON.stringify(read([link({edge:{index:0,dst:'db',src:'api'}})]).links[0].target),'{"edge":{"src":"api","dst":"db","index":0}}')
  // A retired requirement keeps its links; an ID that is not in the file is an error.
  assert.deepEqual(parseSpec(edit((records,spec)=>{
    records[1].status='retired'
    spec.links=[link({node:'db'})]
  })).diagnostics,[])
  const invalid=read([
    {requirement:'audit-ownr',target:{node:'db'}},
    link({node:'db',decision:'audit-team'}),
    link({}),
    link({service:'db'}),
    link('db'),
    link({node:' '}),
    link({decision:'Audit Team'}),
    link({question:7}),
    link({edge:'api -> db'}),
    link({edge:{src:'api',dst:'',index:-1,label:'Insert order'}}),
    link({edge:{src:'api',dst:'db',index:'0'}}),
    link({edge:{src:'api',dst:'db',index:1.5}}),
    link({edge:{src:'api'}}),
    {requirement:'audit-owner',target:{node:'db'},note:'x'},
    {target:{node:'db'}},
    {requirement:'audit-owner'},
    'audit-owner -> db',
    link({node:'db'})
  ])
  assert.deepEqual(found(invalid),[
    ['unknown-requirement','/links/0/requirement'],
    ['invalid-target','/links/1/target'],
    ['invalid-target','/links/2/target'],
    ['invalid-target','/links/3/target'],
    ['invalid-target','/links/4/target'],
    ['invalid-field','/links/5/target/node'],
    ['invalid-field','/links/6/target/decision'],
    ['invalid-field','/links/7/target/question'],
    ['invalid-field','/links/8/target/edge'],
    ['unknown-key','/links/9/target/edge/label'],
    ['invalid-field','/links/9/target/edge/dst'],
    ['invalid-field','/links/9/target/edge/index'],
    ['invalid-field','/links/10/target/edge/index'],
    ['invalid-field','/links/11/target/edge/index'],
    ['missing-field','/links/12/target/edge/dst'],
    ['missing-field','/links/12/target/edge/index'],
    ['unknown-key','/links/13/note'],
    ['missing-field','/links/14/requirement'],
    ['missing-field','/links/15/target'],
    ['invalid-record','/links/16']
  ])
  assert.match(invalid.diagnostics[0].message,/no requirement "audit-ownr" in this file/)
  assert.match(invalid.diagnostics[1].message,/exactly one of \{"node": id\}, \{"decision": id\}, \{"question": id\} or \{"edge": \{"src", "dst", "index"\}\}/)
  // Only links that passed every check are returned, and the requirements are unaffected.
  assert.deepEqual(invalid.links,[link({node:'db'})])
  assert.equal(invalid.requirements.length,2)
  for(const [links,code] of [[{},'invalid-field'],['none','invalid-field'],[null,'invalid-field'],[Array(10_001).fill(link({node:'db'})),'too-large']])
    assert.deepEqual(found(read(links)),[[code,'/links']])
  // A link to a record that was itself rejected is not reported a second time.
  assert.deepEqual(found(parseSpec(edit((records,spec)=>{
    records[1].priority='urgent'
    spec.links=[link({node:'db'})]
  }))),[['invalid-field','/requirements/1/priority']])
})

test('a check names one requirement, one node or connection, one field and the values it accepts',()=>{
  const checked=example('Orders API private.spec.json'),sqlPath={edge:{src:'api',dst:'db',index:0}},api={node:'api'}
  const read=(checks,links=[sqlPath,api].map(target=>({requirement:'sql-private',target})))=>parseSpec({...JSON.parse(checked),links,checks})
  const check=change=>({id:'sql-path',requirement:'sql-private',target:sqlPath,field:'connectivity',op:'eq',expected:'private-endpoint',...change})
  const valid=[check(),check({id:'sql-auth',field:'authentication',op:'in',expected:['managed-identity','entra-id']}),check({id:'sql-wire',field:'protocol',expected:'TDS'}),
    check({id:'api-identity',target:api,field:'identity',expected:'system-assigned'}),check({id:'api-region',target:api,field:'region',op:'in',expected:['westeurope']})]
  const all=read(valid)
  assert.deepEqual(all.diagnostics,[])
  assert.deepEqual(all.checks,valid)
  // The section is optional, and a check is returned as a copy with its keys in one order.
  assert.deepEqual(parseSpec(orders).checks,[])
  assert.equal(JSON.stringify(read([{expected:['private','public'],op:'in',field:'connectivity',target:{edge:{index:0,dst:'db',src:'api'}},requirement:'sql-private',id:'sql-path'}]).checks[0]),
    '{"id":"sql-path","requirement":"sql-private","target":{"edge":{"src":"api","dst":"db","index":0}},"field":"connectivity","op":"in","expected":["private","public"]}')
  assert.notEqual(all.checks[1].expected,valid[1].expected)
  // The published pair reads cleanly, and a retired requirement keeps its checks.
  assert.deepEqual(parseSpec(checked).checks,[check()])
  const retired=JSON.parse(checked)
  retired.requirements[0].status='retired'
  assert.deepEqual([found(parseSpec(retired)),parseSpec(retired).checks.length],[[],1])
  const invalid=read([
    check(),
    check(),
    check({id:'Sql_Path'}),
    check({id:'a',requirement:'sql-privat'}),
    check({id:'b',expected:'Private-Endpoint'}),
    check({id:'c',op:'in',expected:['private','privatelink','private']}),
    check({id:'d',op:'in',expected:[]}),
    check({id:'e',op:'in',expected:'private'}),
    check({id:'f',expected:['private']}),
    check({id:'g',expected:' '}),
    check({id:'h',op:'in',expected:['private',7,'']}),
    check({id:'i',field:'protocol',expected:'TDS 7.4'}),
    check({id:'j',target:api,field:'region',expected:'West Europe'}),
    check({id:'k',target:api,field:'region',expected:'mars-1'}),
    check({id:'l',target:{node:'db'},field:'identity',expected:'none'}),
    check({id:'m',requirement:'audit-owner'}),
    check({id:'n',target:{edge:{src:'db',dst:'api',index:0}}}),
    check({id:'o',target:{edge:{src:'api',dst:'db'}}}),
    check({id:'p',note:'x'}),
    'sql-path',
    check({id:'q',target:{node:'api',edge:sqlPath.edge}}),
    check({id:'r',expected:null}),
    check({id:'s',field:7}),
    check({id:'t',op:'ne'}),
    {id:'u'}
  ])
  assert.deepEqual(found(invalid),[
    ['duplicate-id','/checks/1/id'],
    ['invalid-field','/checks/2/id'],
    ['unknown-requirement','/checks/3/requirement'],
    ['unknown-value','/checks/4/expected'],
    ['unknown-value','/checks/5/expected/1'],
    ['invalid-expected','/checks/5/expected/2'],
    ['invalid-expected','/checks/6/expected'],
    ['invalid-expected','/checks/7/expected'],
    ['invalid-expected','/checks/8/expected'],
    ['invalid-expected','/checks/9/expected'],
    ['invalid-expected','/checks/10/expected/1'],
    ['invalid-expected','/checks/10/expected/2'],
    ['invalid-expected','/checks/11/expected'],
    ['unknown-value','/checks/12/expected'],
    ['unknown-value','/checks/13/expected'],
    // The same requirement must be linked to the same target, in the same direction.
    ['missing-link','/checks/14'],
    ['missing-link','/checks/15'],
    ['missing-link','/checks/16'],
    ['missing-field','/checks/17/target/edge/index'],
    ['unknown-key','/checks/18/note'],
    ['invalid-record','/checks/19'],
    ['invalid-target','/checks/20/target'],
    ['invalid-expected','/checks/21/expected'],
    ['unsupported-field','/checks/22/field'],
    ['invalid-operator','/checks/23/op'],
    ...['requirement','target','field','op','expected'].map(field=>['missing-field','/checks/24/'+field])
  ])
  const message=code=>invalid.diagnostics.filter(d=>d.code===code).map(d=>d.message)
  assert.match(message('duplicate-id')[0],/^id: "sql-path" is already used at \/checks\/0\. Give each check its own ID\.$/)
  assert.deepEqual(message('unknown-value'),[
    'expected: "Private-Endpoint" is not a recognized connectivity. Use one of private, private-endpoint, service-endpoint, vnet-integration, public, peering, vpn, expressroute.',
    'expected: "privatelink" is not a recognized connectivity. Use one of private, private-endpoint, service-endpoint, vnet-integration, public, peering, vpn, expressroute.',
    'expected: "West Europe" is not a recognized region. Use westeurope.',
    'expected: "mars-1" is not a recognized region. Use the programmatic name of an Azure region, e.g. westeurope.'])
  assert.equal(message('missing-link')[0],'Check l has no link from requirement sql-private to its target. Add {"requirement": "sql-private", "target": {"node":"db"}} to links.')
  assert.match(invalid.diagnostics[5].message,/^expected: "private" is listed twice\./)
  assert.match(invalid.diagnostics[12].message,/^expected: "TDS 7\.4" is not one token\./)
  // Only checks that passed validation are returned.
  assert.deepEqual(invalid.checks,[check()])
  for(const [checks,code] of [[{},'invalid-field'],['none','invalid-field'],[null,'invalid-field'],[Array(10_001).fill(check()),'too-large']])
    assert.deepEqual(found(read(checks)),[[code,'/checks']])
  // A check on a link or a requirement that was itself rejected is not reported a second time.
  assert.deepEqual(found(read([check()],[{requirement:'sql-private',target:sqlPath,note:'x'}])),[['unknown-key','/links/0/note']])
  const urgent=JSON.parse(checked)
  urgent.requirements[0].priority='urgent'
  assert.deepEqual(found(parseSpec(urgent)),[['invalid-field','/requirements/0/priority']])
  // Without links there is nothing for a check to share.
  assert.deepEqual(found(read([check()],[])),[['missing-link','/checks/0']])
})

test('a blocking question is the unique ID of a question in the source',()=>{
  const source='# azweave: 0.2\nquestions: {\n  sql-network: "Who owns the private DNS zone?"\n  sku: "Which SKU covers the peak?" {status: answered; answer: "P1v3."}\n}\n'
  const {model}=compileAzWeave(source)
  const read=(blockingQuestions,against=model)=>parseSpec(edit((records,spec)=>{spec.blockingQuestions=blockingQuestions}),against)
  const listed=read(['sql-network','sku'])
  assert.deepEqual([listed.diagnostics,listed.blockingQuestions],[[],['sql-network','sku']])
  // The section is optional, and an empty one reads the same as none. Its status is read at approval, not here.
  assert.deepEqual([read([]).blockingQuestions,parseSpec(orders,model).blockingQuestions,read([]).diagnostics],[[],[],[]])
  assert.deepEqual(found(read(['sql-network','dns','sql-network','Sql Network',7,null,'sku'])),[
    ['unknown-question','/blockingQuestions/1'],
    ['duplicate-id','/blockingQuestions/2'],
    ['invalid-field','/blockingQuestions/3'],
    ['invalid-field','/blockingQuestions/4'],
    ['invalid-field','/blockingQuestions/5']
  ])
  const invalid=read(['sql-network','dns','sql-network'])
  assert.match(invalid.diagnostics[0].message,/^No question "dns" in the architecture source\. Record it under questions there, or remove it from blockingQuestions\.$/)
  assert.match(invalid.diagnostics[1].message,/"sql-network" is already listed at \/blockingQuestions\/0/)
  assert.equal(invalid.requirements.length,2)
  // Like a goal, a question resolves only from the model: a decision ID or a missing model does not.
  for(const against of [null,compileAzWeave('').model,compileAzWeave('# azweave: 0.2\ndecisions: {sql-network: "Keep SQL public" {status: proposed}}\n').model])
    assert.deepEqual(found(read(['sql-network'],against)),[['unknown-question','/blockingQuestions/0']])
  for(const [value,code] of [[{},'invalid-field'],['sql-network','invalid-field'],[null,'invalid-field'],[Array(10_001).fill('sql-network'),'too-large']])
    assert.deepEqual(found(read(value)),[[code,'/blockingQuestions']])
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
  // An observation needs the same goal reference in the schema and in the parser.
  assert.deepEqual(record.allOf,[{if:{required:['verification'],properties:{verification:{const:'observation'}}},then:{required:['goalRef'],properties:{goalRef:{enum:observedGoals}}}}])
  const measured={...full,verification:'observation',goalRef:'recovery-time'},timed={requirements:{availability:'99%','recovery-time':'30m'}}
  assert.deepEqual(parseSpec({schemaVersion:1,requirements:[measured]},timed).diagnostics,[])
  const {goalRef,...unmeasured}=measured
  for(const item of [unmeasured,{...measured,goalRef:'availability'}])assert.equal(parseSpec({schemaVersion:1,requirements:[item]},timed).diagnostics.length,1)
  // Links: the same keys, the same required keys and exactly one target key.
  const link=schema.properties.links.items,target=link.properties.target,edge=target.properties.edge
  assert.ok(!schema.required.includes('links'))
  assert.deepEqual([link,target,edge].map(rule=>rule.additionalProperties),[false,false,false])
  assert.deepEqual([target.minProperties,target.maxProperties],[1,1])
  assert.deepEqual(Object.keys(target.properties),targetKinds)
  assert.equal(link.properties.requirement.pattern,record.properties.id.pattern)
  const problems=entry=>parseSpec({schemaVersion:1,requirements:[full],links:[entry]},{requirements:{availability:'99%'}}).diagnostics.length
  const sample={node:'cloud.db',decision:'d-1',question:'q-1',edge:{src:'a',dst:'b',index:0}},whole={requirement:'a',target:{node:'db'}}
  for(const kind of targetKinds)assert.equal(problems({...whole,target:{[kind]:sample[kind]}}),0,kind)
  assert.deepEqual(Object.keys(link.properties),Object.keys(whole))
  for(const key of Object.keys(whole)){
    const {[key]:removed,...rest}=whole
    assert.equal(problems(rest),Number(link.required.includes(key)),key)
  }
  assert.deepEqual(Object.keys(edge.properties),Object.keys(sample.edge))
  for(const key of Object.keys(sample.edge)){
    const {[key]:removed,...rest}=sample.edge
    assert.equal(problems({...whole,target:{edge:rest}}),Number(edge.required.includes(key)),key)
  }
  for(const [kind,value,valid] of [['node',' ',false],['node','a b',true],['decision','a--b',true],['decision','A',false],['question','',false],['question','q1',true]]){
    assert.equal(new RegExp(target.properties[kind].pattern).test(value),valid,value)
    assert.equal(!problems({...whole,target:{[kind]:value}}),valid,value)
  }
  for(const end of ['src','dst'])assert.equal(edge.properties[end].pattern,target.properties.node.pattern)
  assert.deepEqual([edge.properties.index.type,edge.properties.index.minimum],['integer',0])
  // Checks: the same keys, operators, target and field pairs and vocabulary.
  assert.deepEqual(record.properties.verification.enum,verifications)
  // The comparison is the first of the three check forms; test/prohibited-connections.test.mjs covers the two prohibitions.
  const check=schema.properties.checks.items.anyOf[0],sql={edge:sample.edge},entry={id:'c',requirement:'a',target:{node:'db'},field:'identity',op:'eq',expected:'none'}
  const faults=item=>parseSpec({schemaVersion:1,requirements:[full],links:[whole,{requirement:'a',target:sql}],checks:[item]},{requirements:{availability:'99%'}}).diagnostics.length
  assert.ok(!schema.required.includes('checks'))
  assert.equal(check.additionalProperties,false)
  assert.deepEqual([Object.keys(check.properties),check.required],[Object.keys(entry),Object.keys(entry)])
  assert.equal(faults(entry),0)
  for(const key of Object.keys(entry)){
    const {[key]:removed,...rest}=entry
    assert.equal(faults(rest),1,key)
  }
  assert.deepEqual([check.properties.id.pattern,check.properties.requirement.pattern],[record.properties.id.pattern,record.properties.id.pattern])
  assert.deepEqual([check.properties.op.enum,check.properties.field.enum],[checkOps,Object.values(checkable).flat()])
  assert.deepEqual(checkOps.map(op=>check.allOf.find(rule=>rule.if.properties.op?.const===op).then.properties.expected.type),['string','array'])
  const pick=check.properties.target
  assert.deepEqual([pick.additionalProperties,pick.minProperties,pick.maxProperties,Object.keys(pick.properties)],[false,1,1,Object.keys(checkable)])
  for(const [kind,fields] of Object.entries(checkable)){
    // The same target forms as a link, and only the fields that kind of target has.
    assert.equal(pick.properties[kind].$ref,`#/properties/links/items/properties/target/properties/${kind}`)
    assert.deepEqual(check.allOf.find(rule=>rule.if.properties.target?.required[0]===kind).then.properties.field.enum,fields)
    const at=kind==='node'?{node:'db'}:sql
    for(const field of check.properties.field.enum){
      const ref='#/$defs/'+field,values=vocabulary[field]??['TDS']
      assert.deepEqual(check.allOf.find(rule=>rule.if.properties.field?.const===field).then.properties.expected.anyOf,[{$ref:ref},{type:'array',items:{$ref:ref}}])
      assert.equal(faults({...entry,target:at,field,expected:values[0]}),Number(!fields.includes(field)),field)
      if(!fields.includes(field))continue
      assert.equal(faults({...entry,target:at,field,op:'in',expected:values}),0,field)
      // Case-sensitive, and nothing outside the pinned list.
      for(const value of values.slice(0,3))assert.equal(faults({...entry,target:at,field,expected:value.toUpperCase()}),Number(field!=='protocol'),value)
    }
  }
  assert.deepEqual(Object.keys(schema.$defs),[...Object.keys(vocabulary),'protocol'])
  for(const [field,values] of Object.entries(vocabulary))assert.deepEqual(schema.$defs[field].enum,values,field)
  const token=new RegExp(schema.$defs.protocol.pattern)
  for(const [value,valid] of [['TDS',true],['HTTP/2',true],['TDS 7.4',false],[' TDS',false]]){
    assert.equal(token.test(value),valid,value)
    assert.equal(!faults({...entry,target:sql,field:'protocol',expected:value}),valid,value)
  }
  for(const section of ['policyBindings','exclusions'])assert.ok(!schema.required.includes(section),section)
  // The region list is the catalog Review recognizes, as programmatic names.
  assert.equal(vocabulary.region,regionNames)
  assert.equal(new Set(regionNames).size,regionNames.length)
  for(const name of regionNames)assert.deepEqual([regionName(name),typeof geographyOf(name),/^[a-z0-9]+$/.test(name)],[name,'string',true],name)
  assert.deepEqual(['West Europe','WESTEUROPE','mars-1',undefined].map(regionName),['westeurope','westeurope',undefined,undefined])
  // Blocking questions: optional unique IDs with the pattern of a question target.
  const blocking=schema.properties.blockingQuestions
  assert.ok(!schema.required.includes('blockingQuestions'))
  assert.deepEqual([blocking.type,blocking.uniqueItems,blocking.items.type,blocking.items.pattern],['array',true,'string',target.properties.question.pattern])
  // Every section of the schema is read, and nothing else is.
  assert.deepEqual(Object.keys(schema.properties),['schemaVersion','requirements','links','checks','blockingQuestions','policyBindings','exclusions'])
  const asked={questions:[{id:'q-1',text:'Why?',status:'open'}]}
  for(const [id,valid] of [['q-1',true],['Q-1',false],['',false]]){
    assert.equal(new RegExp(blocking.items.pattern).test(id),valid,id)
    assert.equal(!parseSpec({schemaVersion:1,requirements:[],blockingQuestions:[id]},asked).diagnostics.length,valid,id)
  }
})
