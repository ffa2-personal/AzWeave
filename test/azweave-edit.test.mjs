import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {setField,semanticFields} from '../src/core/azweave-edit.mjs'
import {upsertRecord} from '../src/core/azweave-records.mjs'
import {compileAzWeave} from '../src/core/azweave.mjs'
import {runD2,disposeD2} from '../src/core/d2-engine.mjs'

const orders=readFileSync(new URL('../examples/Orders API.azweave',import.meta.url),'utf8')
const changed=(a,b)=>{
  const x=a.split('\n'),y=b.split('\n')
  return {removed:x.filter(l=>!y.includes(l)),added:y.filter(l=>!x.includes(l))}
}

test('set_field edits only the affected lines and keeps quoting',()=>{
  assert.deepEqual(changed(orders,setField(orders,{field:'recovery-point',value:'5m'}).text),
    {removed:['  recovery-point: "15m"'],added:['  recovery-point: "5m"']})
  assert.deepEqual(changed(orders,setField(orders,{edge:{src:'api',dst:'db'},field:'connectivity',value:'private-endpoint'}).text),
    {removed:[],added:['  connectivity: private-endpoint']})
  assert.deepEqual(changed(orders,setField(orders,{node:'db',field:'sku',value:'General Purpose'}).text),
    {removed:[],added:['  sku: "General Purpose"']})
  assert.deepEqual(changed(orders,setField(orders,{node:'api',field:'identity',value:null}).text),
    {removed:['  identity: system-assigned'],added:[]})
  assert.equal(setField(orders,{node:'api',field:'identity',value:'system-assigned'}).text,orders)
})

test('set_field handles single-line maps, bare edges, scopes, CRLF and missing requirements',()=>{
  let text='# azweave: 0.1\n# Intro\na: {service: azure.app-service}\nb\na -> b\n'
  text=setField(text,{node:'a',field:'sku',value:'B1'}).text
  text=setField(text,{edge:{src:'a',dst:'b'},field:'protocol',value:'HTTPS'}).text
  text=setField(text,{field:'availability',value:'99.9%'}).text
  text=setField(text,{node:'b',field:'service',value:'azure.sql-database'}).text
  assert.equal(text,'# azweave: 0.1\n# Intro\nrequirements: {\n  availability: 99.9%\n}\n\na: {service: azure.app-service; sku: B1}\nb\na -> b: {protocol: HTTPS}\nb: {service: azure.sql-database}\n')
  assert.equal(setField('a: {service: azure.app-service; sku: B1}',{node:'a',field:'sku',value:null}).text,'a: {service: azure.app-service}')
  const scoped='cloud: {\n  api: {service: azure.app-service}\n  api <- _.db: Read\n}\ndb\n'
  assert.match(setField(scoped,{edge:{src:'db',dst:'cloud.api'},field:'protocol',value:'TDS'}).text,/api <- _\.db: Read \{protocol: TDS\}/)
  const crlf=orders.replaceAll('\n','\r\n')
  const edited=setField(crlf,{node:'db',field:'redundancy',value:'zone'}).text
  assert.ok(!/[^\r]\n/.test(edited))
  assert.equal(compileAzWeave(edited).model.services[1].redundancy,'zone')
})

test('set_field refuses edits that would be ignored or invalid',()=>{
  const cases=[
    [{field:'availability',value:'101%'},/percentage/],
    [{node:'b',field:'identity',value:'system-assigned'},/no service declaration/],
    [{edge:{src:'c',dst:'d'},field:'protocol',value:'x'},/part of a chain/],
    [{edge:{src:'b',dst:'a'},field:'protocol',value:'x'},/No connection b -> a/],
    [{node:'a',field:'service',value:null},/Remove sku/],
    [{node:'a',field:'protocol',value:'x'},/belongs on a connection/],
    [{field:'colour',value:'x'},/Unknown AzWeave field/],
    [{node:'a',field:'sku',value:'two\nlines'},/single-line/]
  ]
  const text='a: {service: azure.app-service; sku: B1}\nb\na -> b\nc -> d -> e\n'
  for(const [args,message] of cases)assert.throws(()=>setField(text,args),message)
  // Replacing one invalid value with another does not increase the warning count.
  assert.throws(()=>setField('requirements: {availability: 101%}',{field:'availability',value:'102%'}),/percentage/)
})

test('set_field writes and removes 0.2 fields only on opted-in sources',()=>{
  const body='requirements: {availability: 99%}\napi: {service: azure.app-service}\nzone: {boundary: subscription}\napi -> zone: {protocol: HTTPS}\n'
  const source='# azweave: 0.2\n'+body
  const edge={src:'api',dst:'zone'}
  for(const edit of [
    {node:'api',field:'owner',value:'API team'},{node:'api',field:'tier',value:'Premium v3'},
    {node:'api',field:'environment',value:'pilot'},{node:'zone',field:'owner',value:'Ops'},
    {edge,field:'data',value:'restricted'},{edge,field:'encryption',value:'TLS 1.2'},
    {field:'latency',value:'200ms'},{field:'throughput',value:'1.5 / h'}
  ]){
    assert.ok(semanticFields.includes(edit.field))
    const {text,warnings}=setField(source,edit)
    assert.deepEqual(warnings,[])
    assert.notEqual(text,source)
    assert.equal(setField(text,{...edit,value:null}).text,source)
    for(const header of ['','# azweave: 0.1\n']){
      assert.throws(()=>setField(header+body,edit),/0\.2/)
      assert.throws(()=>setField(header+body,{...edit,value:null}),/0\.2/)
    }
  }
  assert.throws(()=>setField(source,{node:'zone',field:'tier',value:'Premium'}),/no service declaration/)
  assert.throws(()=>setField(source,{edge,field:'data',value:'secret'}),/confidential/)
  assert.throws(()=>setField(source,{field:'throughput',value:'fast'}),/500\/s/)
  assert.throws(()=>setField(source,{field:'latency',value:'250'}),/duration/)
  assert.throws(()=>setField(source,{field:'recovery-point',value:'200ms'}),/duration/)
})

test('shared owner requires a service or boundary and survives removal of either one',()=>{
  const source='# azweave: 0.2\napi: {service: azure.app-service; boundary: network}'
  const edit=(text,field,value=null)=>setField(text,{node:'api',field,value}).text
  const owned=edit(source,'owner','Ops')
  const model=compileAzWeave(owned).model
  assert.equal(model.services[0].owner,'Ops')
  assert.equal(model.boundaries[0].owner,'Ops')
  for(const [first,last] of [['service','boundary'],['boundary','service']]){
    const remaining=edit(owned,first)
    assert.match(remaining,/owner: Ops/)
    assert.throws(()=>edit(remaining,last),/Remove owner/)
  }
  const child='api: {service: azure.app-service; owner: Ops}'
  assert.throws(()=>edit(child,'owner'),/0\.2/)
  assert.equal(edit(child,'service'),'api: {owner: Ops}')
})

test('review question owners follow resolved node and caller IDs, including optional D2 quotes',()=>{
  const source='# azweave: 0.2\nCloud: {API: {service: azure.app-service; owner: "Order team"}}\nCloud.API -> db'
  const ask=fields=>compileAzWeave(upsertRecord(source,{kind:'question',label:'Confirmed?',fields}).text).model.questions[0]
  const rule='sensitive-public'
  assert.equal(ask({rule,on:'cloud."api" -> db'}).owner,'Order team')
  assert.equal(ask({rule,on:'Cloud.api'}).owner,'Order team')
  assert.equal(ask({rule,on:'Cloud.API',owner:null}).owner,undefined)
  assert.equal(ask({rule}).owner,undefined)
  assert.equal(ask({on:'Cloud.API'}).owner,undefined)
})

test('first record refuses any 0.1 upgrade that would absorb a D2 child or activate a goal',()=>{
  const add=source=>upsertRecord(source,{kind:'question',label:'Ready?'})
  for(const header of ['','# azweave: 0.1\n']){
    for(const [source,key] of [
      ['api: {service: azure.app-service; owner: Ops}','owner'],
      ['api: {environment: {inside: x}; service: azure.app-service}','environment'],
      ['cloud: {api: {service: azure.app-service; tier}}','tier'],
      ['zone: {boundary: subnet; owner: Ops}','owner'],
      ['a -> b: {data: secret}','data'],
      ['a -> b -> c: {encryption: TLS}','encryption'],
      ['requirements: {latency: 1s}','latency'],
      ['requirements: {throughput: 500/s}','throughput']
    ])assert.throws(()=>add(header+source),new RegExp(`0\\.2.*"${key}"`),source)
    const safe='api: {owner: Ops}\napi: {service: azure.app-service; "owner": Ops}\nzone: {boundary: vnet; tier: Gold}'
    assert.ok(add(header+safe).text.endsWith(safe))
  }
})

test('field replacements preserve the original value delimiters, comments and line endings',()=>{
  for(const eol of ['\n','\r\n']){
    const text=['# azweave: 0.2','requirements: {recovery-time:  15m  }',
      'api: {','  service: azure.app-service','  region:\twesteurope','  sku: "B1"  # B1 is the old SKU',
      '}','api -> db: {protocol: \'TDS\'; connectivity: private  }',''].join(eol)
    const edge={src:'api',dst:'db'}
    for(const [target,field,old,value] of [
      [{},'recovery-time','15m','5m'],[{node:'api'},'region','westeurope','eastus'],
      [{node:'api'},'sku','B1','B2'],[{edge},'protocol','TDS','HTTPS'],[{edge},'connectivity','private','public']
    ]){
      assert.equal(setField(text,{...target,field,value}).text,text.replace(old,value))
      assert.equal(setField(text,{...target,field,value:old}).text,text)
    }
    assert.equal(setField(text,{node:'api',field:'sku',value:null}).text,text.replace('sku: "B1"  ',''))
    for(const suffix of [eol,'  # note'+eol,'  ']){
      const line=`api: {service: azure.app-service; region: west${suffix}}${eol}`
      assert.equal(setField(line,{node:'api',field:'region',value:null}).text,line.replace('; region: west',''))
    }
  }
})

test('an index selects one parallel connection for both writes and removals',async t=>{
  t.after(disposeD2)
  const text='a -> b: Read {protocol: x}\nb -> a: Return {protocol: y}\nb <- a: Write {protocol: z}\n'
  const inventory=await runD2({text,sourceFormat:'azweave',check:true})
  const change=(index,value)=>setField(text,{edge:{src:'a',dst:'b',index},field:'protocol',value},inventory).text
  for(const value of [null,'HTTPS']){
    assert.throws(()=>change(undefined,value),/edge.index/)
    for(const index of [-1,0.5,2,null,'0'])assert.throws(()=>change(index,value),/edge.index/)
  }
  assert.equal(change(0,'HTTPS'),text.replace('protocol: x','protocol: HTTPS'))
  assert.equal(change(1,'HTTPS'),text.replace('protocol: z','protocol: HTTPS'))
  assert.equal(change(1,null),text.replace('protocol: z',''))
  const reverse={edge:{src:'b',dst:'a'},field:'protocol',value:null}
  assert.equal(setField(text,reverse,inventory).text,text.replace('protocol: y',''))
  assert.throws(()=>setField(text,reverse,{edges:[]}),/Cannot pair/)
  const chain='a -> b -> c: {protocol: x}\na -> b: {protocol: y}\n'
  const edit=index=>setField(chain,{edge:{src:'a',dst:'b',index},field:'protocol',value:null}).text
  assert.throws(()=>edit(0),/part of a chain/)
  assert.equal(edit(1),chain.replace('protocol: y',''))
  const twoWay='a <-> b: Both\n'
  assert.equal(setField(twoWay,{...reverse,value:'HTTPS'}).text,'a <-> b: Both {protocol: HTTPS}\n')
  assert.throws(()=>setField(twoWay,{...reverse,edge:{...reverse.edge,index:0}}),/No connection/)
  const masked='a -> b: Read {protocol: HTTPS}\n(a -> b)[0]: null\n* -> b: Probe'
  const drawn=await runD2({text:masked,sourceFormat:'azweave',check:true})
  assert.deepEqual(drawn.edges.map(e=>e.label),['Probe'])
  assert.throws(()=>setField(masked,{edge:{src:'a',dst:'b',index:0},field:'protocol',value:null},drawn),/Cannot pair/)
})

test('moves and renames update only parsed decision and question targets, including descendants',async t=>{
  t.after(disposeD2)
  const text=['# azweave: 0.2','decisions: {','  db: "Keep cloud.db" {','    status: agreed',
    '    on:  cloud.db  # cloud.db','    rationale: "on: cloud.db"','  }','}',
    'questions: {ask: "Call cloud.api?" {on: "cloud.api -> cloud.db"; decision: db}; other: "Other?" {on: cloud2}}',
    'cloud: {','  api: API {service: azure.app-service}','  db: DB {service: azure.sql-database}',
    '  api -> db: Query {protocol: TDS}','}','cloud2: Other',''].join('\r\n')
  const move=async move=>(await runD2({text,sourceFormat:'azweave',move})).text
  const renamed=await move({ids:['cloud'],rename:'platform'})
  assert.equal(renamed,text.replace('on:  cloud.db','on:  platform.db')
    .replace('"cloud.api -> cloud.db"','"platform.api -> platform.db"').replace('cloud: {','platform: {'))
  const moved=compileAzWeave(await move({ids:['cloud.db'],target:''})).model
  assert.deepEqual(moved.decisions[0].on,{node:'db'})
  assert.deepEqual(moved.questions[0].on,{src:'cloud.api',dst:'db'})
  assert.equal(moved.questions[0].decision,'db')
  const plain='# azweave: 0.1\napi: API\nquestions: {nested: {on: api}}\n'
  const unchanged=await runD2({text:plain,sourceFormat:'azweave',move:{ids:['api'],rename:'web'}})
  assert.equal(unchanged.text,plain.replace('api: API','web: API'))
})

test('rename updates nested children, scopes, references, pins, locks, ports and stories',async t=>{
  t.after(disposeD2)
  const text=`cloud: Azure {
  api: API
  api -> _.db: Query
}
db: DB
cloud.api -> ext: Call
# @ref {"title":"x","url":"https://example.com/","node":"cloud.api"}
# @azweave {"version":1,"positions":{"cloud.api":[10,20],"db":[100,20]}}
# @canvas {"sizes":{"cloud":[300,200]},"locks":["cloud.api"]}
# @ports {"(cloud.api -> db)[0]":["right","left"]}
# @story [{"title":"Intro","caption":"","mode":"only","ids":["cloud.api"],"notes":""}]
`
  const {text:renamed}=await runD2({text,move:{ids:['cloud'],rename:'platform'}})
  assert.doesNotMatch(renamed,/cloud/)
  assert.match(renamed,/^platform: Azure \{\n  api: API\n  api -> _\.db: Query\n\}/)
  assert.match(renamed,/platform\.api -> ext: Call/)
  for(const meta of ['"node":"platform.api"','"platform.api":[10,20]','"sizes":{"platform":[300,200]}','"locks":["platform.api"]','"(platform.api -> db)[0]":["right","left"]','"ids":["platform.api"]'])
    assert.ok(renamed.includes(meta),meta)
  assert.doesNotMatch(renamed,/\n\n\n/)
  const {shapes}=await runD2({text:renamed,check:true})
  assert.deepEqual(shapes.map(s=>s.id).sort(),['db','ext','platform','platform.api'])

  const semantic='api: {service: azure.app-service}\ndb: {service: azure.sql-database}\napi -> db: {authentication: managed-identity}\n'
  const {text:az}=await runD2({text:semantic,sourceFormat:'azweave',move:{ids:['db'],rename:'orders_db'}})
  assert.deepEqual(compileAzWeave(az).model.connections,[{src:'api',dst:'orders_db',arrow:'->',authentication:'managed-identity'}])
  for(const [id,to,message] of [['db','api',/already exists/],['nope','x',/simple named/],['db','a.b',/simple key/]])
    await assert.rejects(runD2({text:semantic,sourceFormat:'azweave',move:{ids:[id],rename:to}}),message)
})
