import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {join} from 'node:path'
import {compareDesigns} from '../src/core/semantic-diff.mjs'
import {inferRenames,renameTargets,carry} from '../src/core/renames.mjs'
import {disposeD2} from '../src/core/d2-engine.mjs'

test.after(disposeD2)

const example=name=>fs.readFileSync(join(import.meta.dirname,'..','examples',name),'utf8')
const orders=example('Orders API.azweave'),records=example('Orders API decisions.azweave')
const compare=(before,after,format='azweave')=>compareDesigns({text:before,format},{text:after,format})
const quiet=changes=>Object.values(changes).every(s=>!s.added.length&&!s.removed.length&&!s.changed.length)

test('a tightened recovery point is the only summary line',async()=>{
  const {summary,changes,storyChanged}=await compare(orders,orders.replace('recovery-point: "15m"','recovery-point: "5m"'))
  assert.deepEqual(summary,['Recovery point: 15m → 5m'])
  assert.deepEqual(changes.requirements,{added:[],removed:[],changed:[{id:'recovery-point',field:'value',from:'15m',to:'5m'}]})
  assert.equal(storyChanged,false)
  const {requirements,...rest}=changes
  assert.ok(quiet(rest))
})

test('a new connection field is one change from undefined',async()=>{
  const {summary,changes}=await compare(orders,orders.replace('protocol: TDS','protocol: TDS\n  connectivity: private'))
  assert.deepEqual(changes.connections.changed,[{id:'api -> db',field:'connectivity',from:undefined,to:'private'}])
  assert.deepEqual(summary,['api → db: connectivity added (private)'])
  const back=await compare(orders.replace('protocol: TDS','protocol: TDS\n  connectivity: private'),orders.replace('managed-identity','key'))
  assert.deepEqual(back.summary,['api → db: authentication managed-identity → key','api → db: connectivity removed (was private)'])
})

test('layout metadata is not an architecture change',async()=>{
  const moved=orders+'\n# @azweave {"version":1,"positions":{"api":[40,260],"db":[420,20]}}\n'
  const pinned=await compare(orders,moved)
  assert.deepEqual(pinned.summary,[])
  assert.ok(quiet(pinned.changes))
  assert.deepEqual(pinned.warnings,[])
  const again=await compare(moved,moved.replace('[40,260]','[90,300]'))
  assert.deepEqual(again.summary,[])
  const dressed=await compare(orders,`# @layout elk\n${moved.replace('direction: right','direction: down')}# @routing clear\n# @ports {"(api -> db)[0]":["bottom","top"]}\n# @canvas {"sizes":{"api":[200,90]},"locks":["api"]}\n# @ref {"node":"api","title":"App Service","url":"https://learn.microsoft.com/en-us/azure/app-service/"}\n`)
  assert.deepEqual(dressed.summary,[])
  assert.ok(quiet(dressed.changes))
})

test('the shared rename rule needs one candidate on each side, and a renamed companion keeps everything but its targets',()=>{
  const sign=s=>s.kind+'|'+s.label,shape=(id,label,kind='sql')=>({id,label,kind})
  assert.deepEqual(inferRenames([shape('db','Orders')],[shape('orders_db','Orders')],sign).pairs,[{from:'db',to:'orders_db'}])
  assert.deepEqual(inferRenames([shape('db','Orders')],[shape('orders_db','Orders','cosmos')],sign).pairs,[])
  assert.deepEqual(inferRenames([shape('db','Orders')],[shape('a','Orders'),shape('b','Orders')],sign).pairs,[])
  assert.deepEqual(inferRenames([shape('a','Orders'),shape('b','Orders')],[shape('c','Orders')],sign).pairs,[])
  const nested=inferRenames([shape('net','Network','vnet'),shape('net.db','Orders')],[shape('vnet','Network','vnet'),shape('vnet.store','Orders')],sign)
  assert.deepEqual([nested.pairs,nested.rename('net.db'),nested.rename('net.other'),nested.rename('network')],
    [[{from:'net',to:'vnet'},{from:'net.db',to:'vnet.store'}],'vnet.store','vnet.other','network'])
  const spec={schemaVersion:1,note:'db',requirements:[{id:'db',statement:'Keep db.'}],blockingQuestions:['db'],
    links:[{requirement:'db',target:{node:'db'}},{requirement:'db',target:{edge:{src:'api',dst:'db.replica',index:1}}},{requirement:'db',target:{decision:'db'}},{requirement:'db',target:{node:'dbx'}}],
    checks:[{id:'db',requirement:'db',target:{node:'db'},field:'region',op:'eq',expected:'db'}]},kept=JSON.stringify(spec)
  const {companion,rewritten}=renameTargets(spec,id=>carry([{from:'db',to:'store'}],id))
  assert.equal(JSON.stringify(spec),kept)
  assert.deepEqual(rewritten,['/links/0/target','/links/1/target','/checks/0/target'])
  assert.deepEqual(companion,{...spec,links:[{requirement:'db',target:{node:'store'}},{requirement:'db',target:{edge:{src:'api',dst:'store.replica',index:1}}},spec.links[2],spec.links[3]],
    checks:[{...spec.checks[0],target:{node:'store'}}]})
  assert.deepEqual(renameTargets({links:'x',checks:[null,{target:'db'}]},id=>id+'!'),{companion:{links:'x',checks:[null,{target:'db'}]},rewritten:[]})
})

test('a renamed key is a rename, not an add and a remove',async()=>{
  const {summary,changes}=await compare(orders,orders.replace('db: "Orders database"','orders_db: "Orders database"').replace('api -> db:','api -> orders_db:'))
  assert.deepEqual(summary,['Renamed db → orders_db'])
  assert.deepEqual(changes.shapes.renamed,[{from:'db',to:'orders_db'}])
  assert.ok(quiet(changes))
  const targets=await compare(records,records.replaceAll('"api -> db"','"api -> orders_db"').replaceAll('on: db','on: orders_db')
    .replace('db: "Orders database"','orders_db: "Orders database"').replace('api -> db:','api -> orders_db:'))
  assert.deepEqual(targets.summary,['Renamed db → orders_db'])
  const replaced=await compare(orders,orders.replace('db: "Orders database"','store: "Order store"').replace('api -> db:','api -> store:'))
  assert.deepEqual(replaced.changes.shapes.renamed,[])
  assert.deepEqual(replaced.summary,['Added connection api → store (authentication: managed-identity, protocol: TDS)','Removed connection api → db',
    'Added service store (SQL Database)','Removed service db (SQL Database)'])
})

test('decisions and questions come before connections, services and topology',async()=>{
  const after=records.replace('status: proposed','status: agreed\n    owner: "Network team"')
    .replace('rule: private-dns','rule: private-dns\n    status: answered\n    answer: "Private endpoint, January."')
    .replace('recovery-time: "1h"','recovery-time: "30m"')
    .replace('protocol: TDS','protocol: TDS\n  connectivity: private')
    .replace('  service: azure.sql-database','  service: azure.sql-database\n  redundancy: zone')
    +'cache: "Order cache" {service: azure.managed-redis}\napi -> cache: "Read"\nnote: "Pilot scope"\n'
  const {summary,changes}=await compare(records,after)
  assert.deepEqual(summary,[
    'Recovery time: 1h → 30m',
    'Decision sql-network: proposed → agreed',
    'Decision sql-network: owner added ("Network team")',
    'Question private-access answered: "Private endpoint, January."',
    'api → db: connectivity added (private)',
    'Added connection api → cache',
    `Added service cache (${changes.services.added[0].title})`,
    'db: redundancy added (zone)',
    'Added note (Pilot scope)'
  ])
  assert.deepEqual(changes.decisions.changed.map(c=>c.field),['status','owner'])
  assert.deepEqual(changes.questions.changed.map(c=>[c.field,c.to]),[['status','answered'],['answer','Private endpoint, January.']])
  assert.deepEqual(changes.shapes.added.map(s=>s.id),['cache','note'])
  assert.deepEqual(await compare(records,after),await compare(records,after))
  assert.doesNotMatch(JSON.stringify(changes),/"line"/)
  const moved=await compare(records,records.replace('# Agreed in the first workshop.\n',''))
  assert.deepEqual(moved.summary,[])
  const dropped=await compare(after,records)
  assert.deepEqual(dropped.summary.slice(1,5),['Decision sql-network: agreed → proposed','Decision sql-network: owner removed (was "Network team")',
    'Question private-access: answered → open','Question private-access: answer removed (was "Private endpoint, January.")'])
  const added=await compare(orders.replace('0.1','0.2'),records)
  assert.deepEqual(added.summary,[
    'Added decision sql-auth: "Use managed identity from the API to SQL" (agreed)','Added decision sql-network: "Keep SQL public during the pilot" (proposed)',
    'Added question private-access: "Will the API reach SQL over a private endpoint?"',
    'Added question sql-grants: "Who creates the database user for the API\'s identity?" (answered)'])
})

test('two D2 files compare shapes and edges only',async()=>{
  const before='cloud: Azure {\n  api: API {icon: "azure:app-services"}\n  db: Store\n  api -> db: Write\n}\nuser -> cloud.api: HTTPS\nuser -> legacy\n'
  const after='cloud: Azure {\n  api: Orders API {icon: "azure:app-services"}\n}\ndb: Store\ncloud.api -> db: Insert\nuser -> cloud.api: HTTPS\nuser -> cloud.api: Retry\n'
  const {summary,changes,warnings}=await compare(before,after,'d2')
  assert.deepEqual(summary,[
    'Added connection user → cloud.api','Removed connection user → legacy',
    'Removed legacy','cloud.api: label "API" → "Orders API"','Moved db out of cloud','cloud.api → db: label "Write" → "Insert"'])
  assert.deepEqual(changes.shapes.renamed,[{from:'cloud.db',to:'db'}])
  assert.deepEqual(changes.edges.added.map(e=>[e.id,e.index,e.label]),[['user -> cloud.api #2',1,'Retry']])
  assert.deepEqual(changes.shapes.changed,[{id:'cloud.api',field:'label',from:'API',to:'Orders API'},{id:'db',field:'parent',from:'cloud',to:undefined}])
  for(const key of ['services','boundaries','connections','requirements','decisions','questions'])
    assert.deepEqual(changes[key],{added:[],removed:[],changed:[]})
  assert.deepEqual(warnings,[])
  const relabelled=await compare('a -> b: one','a -> b: two','d2')
  assert.deepEqual(relabelled.summary,['a → b: label "one" → "two"'])
  assert.deepEqual((await compare('a -> b','a -> b','d2')).summary,[])
})

test('a story edit is one line, an empty side is an empty design and a broken side is named',async()=>{
  const story='\n# @story [{"title":"Orders","mode":"only","ids":["api"],"caption":"","notes":"Private"}]\n'
  const told=await compare(orders,orders+story)
  assert.deepEqual(told.summary,['Story changed'])
  assert.equal(told.storyChanged,true)
  assert.ok(quiet(told.changes))
  const empty=await compareDesigns({text:''},{text:orders})
  assert.deepEqual(empty.summary.slice(0,2),['Recovery point added: 15m','Recovery time added: 1h'])
  await assert.rejects(compareDesigns({text:'a -> b'},{text:'a: {'}),/Could not compile the after design/)
})

test('a connection written in reverse is one connection in its flow direction',async()=>{
  const base='# azweave: 0.3\na: A\nb: B\n'
  const {summary,changes}=await compare(base,base+'b <- a: {protocol: https}\n')
  assert.deepEqual(summary,['Added connection a → b (protocol: https)'])
  assert.deepEqual(changes.edges.added.map(e=>[e.id,e.src,e.dst]),[['a -> b','a','b']])
  assert.deepEqual(changes.connections.added.map(c=>c.id),['a -> b'])
  const removed=await compare(base+'b <- a: {protocol: https}\n',base)
  assert.deepEqual(removed.summary,['Removed connection a → b'])
  const rewritten=await compare(base+'a -> b: {protocol: https}\n',base+'b <- a: {protocol: https}\n')
  assert.deepEqual(rewritten.summary,[])
  const field=await compare(base+'b <- a: {protocol: https}\n',base+'b <- a: {protocol: amqp}\n')
  assert.deepEqual(field.summary,['a → b: protocol https → amqp'])
  const d2=await compare('a: A\nb: B\n','a: A\nb: B\nb <- a: Reads\n','d2')
  assert.deepEqual(d2.summary,['Added connection a → b'])
})
