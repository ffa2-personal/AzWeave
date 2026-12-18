import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {setField} from '../src/core/azweave-edit.mjs'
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
  // Removal clears every separate declaration, but never silently leaves a chain's value.
  const edge={src:'a',dst:'b'},field='protocol',value=null
  assert.equal(setField('a -> b: {protocol: x}\na -> b: {protocol: y}\n',{edge,field,value}).text,'a -> b: {}\na -> b: {}\n')
  assert.throws(()=>setField('a -> b -> c: {protocol: x}\na -> b: {protocol: y}\n',{edge,field,value}),/Another declaration still sets protocol/)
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
