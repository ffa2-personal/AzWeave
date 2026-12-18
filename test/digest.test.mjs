import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {build} from 'esbuild'
import * as digests from '../src/core/digest.mjs'
import {parseSpec} from '../src/core/architecture-spec.mjs'
import {compileAzWeave} from '../src/core/azweave.mjs'
import {runD2,disposeD2} from '../src/core/d2-engine.mjs'
import {pin} from '../src/core/d2-source.mjs'
import {catalogRevision} from '../src/intelligence/services.mjs'

const {canonicalJson,byCodePoint,sha256,digest,sourceDigest,utcTime,designInput,designDigest,candidateInput,candidateDigest,baselineDigest,evaluatorVersion}=digests
const modulePath=fileURLToPath(new URL('../src/core/digest.mjs',import.meta.url))
// The Orders requirements alone; links and later sections are added where a test needs them.
const {links:exampleLinks,...unlinked}=JSON.parse(readFileSync(new URL('../examples/Orders API.spec.json',import.meta.url),'utf8'))
const orders=JSON.stringify(unlinked)
const node=text=>createHash('sha256').update(text).digest('hex')
const source=`# azweave: 0.2
requirements: {recovery-point: 15m}
api: Orders API {service: azure.app-service}
db: Orders database {service: azure.sql-database}
api -> db: Read orders {connectivity: private-endpoint}
decisions: {
  sql-auth: "Use managed identity" {status: proposed; on: "api -> db"}
}
questions: {
  sql-network: "Who owns the private DNS zone?" {on: db}
}
`
// An inventory as runD2 returns it, without the engine.
const shape=(id,label,x=0,y=0)=>({id,pos:{x,y},width:132,height:70,type:'rectangle',label,language:'',group:false,icon:undefined})
const edge=(src,dst,label='',index=0,srcArrow='none',dstArrow='triangle')=>({id:`(${src} -> ${dst})[${index}]`,src,dst,label,srcArrow,dstArrow})
const drawn={shapes:[shape('api','Orders API',21,0),shape('db','Orders database',0,174)],edges:[edge('api','db','Read orders')]}
const parts=(change={})=>({model:compileAzWeave(source).model,inventory:drawn,companion:{requirements:parseSpec(orders).requirements},...change})
function freeze(value){
  if(value&&typeof value==='object')Object.values(Object.freeze(value)).forEach(freeze)
  return value
}
function shuffled(value){
  if(Array.isArray(value))return value.map(shuffled)
  if(!value||typeof value!=='object')return value
  return Object.fromEntries(Object.entries(value).reverse().map(([key,item])=>[key,shuffled(item)]))
}

test('canonical JSON is compact, sorted by code point and rejects what JSON cannot hold',()=>{
  const value={b:[3,{d:null,c:true},'x'],a:{z:-0,y:1.5,x:1e21},'':false,skipped:undefined}
  assert.equal(canonicalJson(value),'{"":false,"a":{"x":1e+21,"y":1.5,"z":0},"b":[3,{"c":true,"d":null},"x"]}')
  assert.equal(canonicalJson(shuffled(value)),canonicalJson(value))
  assert.equal(canonicalJson(JSON.parse(canonicalJson(value))),canonicalJson(value))
  for(const [input,text] of [[null,'null'],['','""'],[0,'0'],[[],'[]'],[{},'{}'],['é\n" ','"é\\n\\" "'],['\ud800','"\\ud800"'],[Object.create(null),'{}']])
    assert.equal(canonicalJson(input),text)
  // Code units would put the astral key first, a locale would fold case and
  // accents, and property order would put 9 before 10.
  const keys={'\u{1F600}':1,'':2,b:3,a:4,B:5,'é':6,Z:7,'':8,10:9,9:10,'a\u{1F600}':11,'a￿':12}
  assert.equal(canonicalJson(keys),'{"":8,"10":9,"9":10,"B":5,"Z":7,"a":4,"a￿":12,"a\u{1F600}":11,"b":3,"é":6,"":2,"\u{1F600}":1}')
  assert.deepEqual(['','\u{1F600}'].sort(),['\u{1F600}',''])
  assert.deepEqual(['\u{1F600}','','b','B','','a'].sort(byCodePoint),['','B','a','b','','\u{1F600}'])
  assert.ok(byCodePoint('a','ab')<0&&byCodePoint('ab','a')>0&&byCodePoint('ab','ab')===0)
  const cycle={list:[]}
  cycle.list.push({cycle})
  class Custom{}
  for(const [input,message] of [
    [NaN,/non-finite number at the top level/],[{a:[1,Infinity]},/non-finite number at \/a\/1/],[-Infinity,/non-finite/],
    [undefined,/undefined at the top level/],[[1,undefined],/undefined at \/1/],[Array(2),/undefined at \/0/],
    [{f(){}},/a function at \/f/],[[Symbol('s')],/a symbol at \/0/],[{n:1n},/a bigint at \/n/],[cycle,/a cycle at \/list\/0\/cycle/],
    [new Date(0),/not plain/],[new Map(),/not plain/],[{c:new Custom()},/not plain at \/c/]
  ])assert.throws(()=>canonicalJson(input),message)
  // The same object twice is not a cycle.
  const shared={id:'a'}
  assert.equal(canonicalJson([shared,shared]),'[{"id":"a"},{"id":"a"}]')
})

test('SHA-256 matches node:crypto for strings and bytes',()=>{
  assert.equal(sha256(''),'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855')
  assert.equal(sha256('abc'),'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
  assert.equal(sha256('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq'),'248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1')
  // Every padding boundary of the first three blocks.
  for(let length=0;length<200;length++)assert.equal(sha256('a'.repeat(length)),node('a'.repeat(length)),String(length))
  for(const text of ['Ünïcödé → 日本語 🌍 \u{1F600}','é'.repeat(1000),'x🌍\r\n'.repeat(50_000),'﻿# azweave: 0.2\n','lone \ud800 surrogate'])
    assert.equal(sha256(text),node(text))
  const bytes=Uint8Array.from({length:1000},(_,i)=>i*7)
  assert.equal(sha256(bytes),node(bytes))
  assert.equal(sha256(bytes.subarray(3,130)),node(bytes.subarray(3,130)))
  assert.equal(sha256(new TextEncoder().encode('日本語')),sha256('日本語'))
  assert.match(sha256('ABC'),/^[0-9a-f]{64}$/)
  for(const input of [undefined,null,7,[1,2],new Uint16Array(2),bytes.buffer])assert.throws(()=>sha256(input),TypeError)
  assert.equal(digest({b:1,a:'é'}),node('{"a":"é","b":1}'))
})

test('the source digest covers the exact text',()=>{
  assert.equal(sourceDigest(source),node(source))
  const variants=[source,source+'\n','﻿'+source,source.replaceAll('\n','\r\n'),source.replace('15m','15m '),source+'# reviewed\n']
  assert.equal(new Set(variants.map(sourceDigest)).size,variants.length)
  assert.equal(sourceDigest(''),sha256(''))
  for(const input of [undefined,null,new TextEncoder().encode(source)])assert.throws(()=>sourceDigest(input),TypeError)
})

test('the design input is normalized and hashes identically on every run',()=>{
  const built=designInput({
    model:{version:'0.2',catalog:'0a1b2c3d',
      services:[{id:'db',service:'azure.sql-database',icon:'azure:sql-database',catalogId:'azure.sql-database',resourceType:'Microsoft.Sql/servers/databases'},
        {id:'cloud.api',service:'azure.app-service',icon:'azure:app-services',catalogId:'azure.app-service',resourceType:'Microsoft.Web/sites',sku:'P1v3'}],
      connections:[{src:'cloud.api',dst:'db',arrow:'->',connectivity:'private-endpoint'}],
      boundaries:[{id:'cloud',boundary:'vnet'}],requirements:{'recovery-point':'15m',availability:'99.9%'},
      decisions:[{id:'sql-auth',title:'Use managed identity',status:'agreed',on:{src:'cloud.api',dst:'db'},line:9}],
      questions:[{id:'dns',text:'Who owns the zone?',status:'open',on:{node:'db'},line:12}]},
    inventory:{shapes:[shape('db','Orders database',0,174),{...shape('cloud','Azure'),group:true},shape('cloud.api','Orders\nAPI',21,0)],
      edges:[edge('cloud.api','db','Read\norders')]},
    companion:{requirements:[{id:'sql-private',statement:'Use a private endpoint for SQL.',kind:'constraint',priority:'mandatory',status:'agreed',verification:'review',acceptance:'The connection declares private-endpoint.'}]},
    policyDigests:[sha256('pack b'),sha256('pack a'),sha256('pack b')]
  })
  const text='{"catalogRevision":"0a1b2c3d","companion":{"requirements":[{"acceptance":"The connection declares private-endpoint.","id":"sql-private","kind":"constraint","priority":"mandatory","statement":"Use a private endpoint for SQL.","status":"agreed","verification":"review"}]},'+
    '"decisions":[{"id":"sql-auth","on":{"dst":"db","src":"cloud.api"},"status":"agreed","title":"Use managed identity"}],"evaluatorVersion":1,"goals":{"availability":"99.9%","recovery-point":"15m"},'+
    '"graph":{"boundaries":[{"boundary":"vnet","id":"cloud"}],"connections":[{"arrow":"->","connectivity":"private-endpoint","dst":"db","src":"cloud.api"}],"edges":[{"direction":"->","dst":"db","label":"Read orders","src":"cloud.api"}],"language":"0.2",'+
    '"nodes":[{"id":"cloud","label":"Azure","parent":null},{"id":"cloud.api","label":"Orders API","parent":"cloud"},{"id":"db","label":"Orders database","parent":null}],'+
    '"services":[{"catalogId":"azure.app-service","id":"cloud.api","resourceType":"Microsoft.Web/sites","service":"azure.app-service","sku":"P1v3"},{"catalogId":"azure.sql-database","id":"db","resourceType":"Microsoft.Sql/servers/databases","service":"azure.sql-database"}]},'+
    `"policyDigests":${JSON.stringify([sha256('pack a'),sha256('pack b')].sort())},"questions":[{"id":"dns","on":{"node":"db"},"status":"open","text":"Who owns the zone?"}]}`
  assert.equal(canonicalJson(built),text)
  assert.equal(digest(built),node(text))
  // Pinned: a change here changes every stored digest. Bump evaluatorVersion with it.
  assert.equal(digest(built),'622bff5c8f5705c8aceb2c538f1e56f27ae319d3a80e604fb3845a29a72373a8')
  assert.equal(evaluatorVersion,1)
  // Compact, with no trailing newline and none of the inventory's presentation keys.
  assert.equal(JSON.stringify(JSON.parse(text)),text)
  assert.doesNotMatch(text,/"(?:line|icon|pos|width|height|type|group|srcArrow|dstArrow)":/)
  // The real model and the Orders companion: same parts, same bytes.
  const first=designInput(freeze(parts())),again=designInput(parts())
  assert.equal(canonicalJson(first),canonicalJson(again))
  assert.equal(designDigest(parts()),digest(first))
  assert.equal(designDigest(parts()),designDigest(parts()))
  assert.equal(first.catalogRevision,catalogRevision)
  assert.deepEqual(first.companion.requirements.map(r=>r.id),['audit-owner','sql-private'])
  // A detached copy: editing the parts afterwards cannot rewrite it.
  const live=parts(),snapshot=designInput(live),before=canonicalJson(snapshot)
  live.model.decisions[0].on.src='gone'
  live.companion.requirements[0].statement='Edited'
  assert.equal(canonicalJson(snapshot),before)
})

test('key order and set order do not change the design digest; edge order and direction do',()=>{
  const base=designDigest(parts())
  const same=change=>assert.equal(designDigest(parts(change)),base)
  const differs=change=>assert.notEqual(designDigest(parts(change)),base)
  const {model}=parts(),{requirements}=parseSpec(orders)
  same({model:shuffled(model),inventory:shuffled(drawn),companion:shuffled({requirements})})
  same({model:{...model,services:model.services.toReversed()},inventory:{...drawn,shapes:drawn.shapes.toReversed()},companion:{requirements:requirements.toReversed()}})
  const more={...model,decisions:[...model.decisions,{id:'sql-network',title:'Keep SQL public',status:'proposed',line:8}],
    questions:[...model.questions,{id:'dns',text:'Who owns DNS?',status:'open',line:11}],boundaries:[{id:'b',boundary:'vnet'},{id:'a',boundary:'subnet'}]}
  assert.equal(designDigest(parts({model:more})),designDigest(parts({model:{...more,decisions:more.decisions.toReversed(),questions:more.questions.toReversed(),boundaries:more.boundaries.toReversed()}})))
  // IDs sort by code point, like keys.
  const ids=['b','\u{1F600}','','B','a'].map(id=>shape(id,id))
  assert.deepEqual(designInput(parts({inventory:{shapes:ids,edges:[]}})).graph.nodes.map(n=>n.id),['B','a','b','','\u{1F600}'])
  // Coordinates, sizes, shape types, icons, arrowhead styles, edge IDs and record lines are not part of the design.
  same({inventory:{shapes:drawn.shapes.map(s=>({...s,pos:{x:s.pos.x+300,y:9},width:400,height:200,type:'cylinder',icon:'azure:sql-database',language:'sql'})),
    edges:drawn.edges.map(e=>({...e,id:'cloud.(api -> db)[3]',dstArrow:'diamond'}))}})
  same({model:{...model,decisions:model.decisions.map(d=>({...d,line:d.line+40})),questions:model.questions.map(q=>({...q,line:1})),services:model.services.map(s=>({...s,icon:null}))}})
  // A caption wrapped by a layout alternative reads the same.
  same({inventory:{...drawn,edges:[edge('api','db','Read\norders')]}})
  // Links address parallel edges by index, so their compiled order is part of the design.
  const pair=[edge('api','db','Read orders',0),edge('api','db','Write orders',1)]
  const ordered=designDigest(parts({inventory:{...drawn,edges:pair}}))
  assert.notEqual(ordered,designDigest(parts({inventory:{...drawn,edges:pair.toReversed()}})))
  assert.notEqual(ordered,base)
  const twice=[...model.connections,{...model.connections[0],connectivity:'public'}]
  assert.notEqual(designDigest(parts({model:{...model,connections:twice}})),designDigest(parts({model:{...model,connections:twice.toReversed()}})))
  // Every direction of one pair is a different design.
  const directions=[edge('api','db','Read orders'),edge('db','api','Read orders'),edge('api','db','Read orders',0,'triangle','none'),
    edge('api','db','Read orders',0,'triangle','triangle'),edge('api','db','Read orders',0,'none','none')]
  assert.deepEqual(directions.map(e=>designInput(parts({inventory:{...drawn,edges:[e]}})).graph.edges[0].direction),['->','->','<-','<->','--'])
  assert.equal(new Set(directions.map(e=>designDigest(parts({inventory:{...drawn,edges:[e]}})))).size,5)
  differs({model:{...model,connections:[{...model.connections[0],src:'db',dst:'api'}]}})
  // Containment follows the rendered IDs; a dot inside a quoted segment is not a container.
  const nested=[shape('cloud','Azure'),shape('cloud.api','API'),shape('cloud."east.zone"','East'),shape('cloud."east.zone".db','DB'),shape('"a.b"','Quoted')]
  assert.deepEqual(designInput(parts({inventory:{shapes:nested,edges:[]}})).graph.nodes.map(n=>[n.id,n.parent]),
    [['"a.b"',null],['cloud',null],['cloud."east.zone"','cloud'],['cloud."east.zone".db','cloud."east.zone"'],['cloud.api','cloud']])
  differs({inventory:{...drawn,shapes:[shape('cloud','Azure'),shape('cloud.api','Orders API'),shape('db','Orders database')]}})
  differs({inventory:{...drawn,shapes:[shape('api','Billing API'),drawn.shapes[1]]}})
})

test('catalog revision, evaluator version, companion and policies are part of the design digest',()=>{
  const base=designDigest(parts()),{requirements}=parseSpec(orders)
  assert.equal(designDigest(parts({catalogRevision,evaluatorVersion,policyDigests:[]})),base)
  assert.notEqual(designDigest(parts({catalogRevision:'00000000'})),base)
  assert.notEqual(designDigest(parts({evaluatorVersion:evaluatorVersion+1})),base)
  assert.notEqual(designDigest({...parts(),model:{...parts().model,catalog:'00000000'}}),base)
  assert.notEqual(designDigest({...parts(),model:{...parts().model,version:'0.1'}}),base)
  // No companion is not an empty companion, and neither is the Orders one.
  const none=designDigest(parts({companion:undefined})),empty=designDigest(parts({companion:{requirements:[]}}))
  assert.equal(designDigest(parts({companion:null})),none)
  assert.equal(new Set([base,none,empty]).size,3)
  assert.equal(designInput(parts({companion:null})).companion,null)
  assert.deepEqual(designInput(parts({companion:{requirements:[]}})).companion,{requirements:[]})
  // An optional section left out reads like an empty one; a parse result can be passed whole.
  assert.equal(designDigest(parts({companion:{requirements,links:[],checks:[],blockingQuestions:[]}})),base)
  assert.equal(designDigest(parts({companion:parseSpec(orders,parts().model)})),base)
  // The links of the published example, as parseSpec normalizes them, are part of the design.
  const linked=parseSpec({...unlinked,links:exampleLinks},parts().model)
  assert.deepEqual([linked.diagnostics,linked.links.length],[[],exampleLinks.length])
  assert.notEqual(designDigest(parts({companion:linked})),base)
  // Later sections are sets too: with IDs by ID, without by content.
  const link=(requirement,target)=>({requirement,target}),index=0
  const links=[link('sql-private',{edge:{src:'api',dst:'db',index}}),link('audit-owner',{decision:'sql-auth'})]
  const checks=[{id:'sql-path',requirement:'sql-private',field:'connectivity',op:'eq',expected:'private-endpoint'},{id:'api-identity',requirement:'audit-owner',field:'identity',op:'in',expected:['system-assigned','user-assigned']}]
  const traced=designDigest(parts({companion:{requirements,links,checks,blockingQuestions:['sql-network','dns']}}))
  assert.equal(designDigest(parts({companion:{blockingQuestions:['dns','sql-network'],checks:checks.toReversed(),links:links.toReversed(),requirements}})),traced)
  assert.notEqual(traced,base)
  assert.notEqual(designDigest(parts({companion:{requirements,links:[links[0]]}})),traced)
  assert.notEqual(designDigest(parts({companion:{requirements,links:[links[0],link('audit-owner',{decision:'sql-network'})],checks,blockingQuestions:['sql-network','dns']}})),traced)
  // An array inside a record keeps its order.
  const swapped=[checks[0],{...checks[1],expected:checks[1].expected.toReversed()}]
  assert.notEqual(designDigest(parts({companion:{requirements,links,checks:swapped,blockingQuestions:['sql-network','dns']}})),traced)
  // A companion with diagnostics was not read in full.
  const broken=parseSpec(orders.replace('"mandatory"','"urgent"'))
  assert.equal(broken.diagnostics.length,1)
  assert.throws(()=>designDigest(parts({companion:broken})),/resolve its diagnostics first/)
  for(const companion of [[],'{}',{},{requirements:{}}])assert.throws(()=>designDigest(parts({companion})),/companion: provide/)
  // Policies are a set of pack digests.
  const [a,b]=[sha256('pack a'),sha256('pack b')]
  assert.equal(designDigest(parts({policyDigests:[a,b]})),designDigest(parts({policyDigests:[b,a,b]})))
  assert.equal(new Set([base,designDigest(parts({policyDigests:[a]})),designDigest(parts({policyDigests:[a,b]}))]).size,3)
  for(const policyDigests of [[a.toUpperCase()],['abc'],[7],a,null])assert.throws(()=>designDigest(parts({policyDigests})),/policyDigests: provide lowercase SHA-256/)
  // Requirements can precede the design, and plain D2 has no model.
  const early=designInput({model:compileAzWeave('').model,companion:{requirements}})
  assert.deepEqual([early.graph,early.goals,early.decisions,early.questions],[{language:'0.1',nodes:[],edges:[],services:[],boundaries:[],connections:[]},{},[],[]])
  assert.equal(designInput({inventory:drawn,catalogRevision}).graph.language,null)
  assert.equal(designDigest({model:compileAzWeave('').model}),designDigest({model:compileAzWeave('').model,inventory:{shapes:[],edges:[]},policyDigests:[]}))
  assert.throws(()=>designInput({inventory:drawn}),/catalogRevision: provide/)
  assert.throws(()=>designInput(),/catalogRevision: provide/)
  assert.throws(()=>designInput(parts({evaluatorVersion:'1'})),/evaluatorVersion: provide a positive integer/)
  assert.throws(()=>designInput(parts({model:[]})),/model: provide the compiled model/)
  // A model section this module has not been taught could change unnoticed.
  assert.throws(()=>designInput(parts({model:{...parts().model,zones:[]}})),/unknown section "zones"/)
  assert.throws(()=>designInput(parts({inventory:{shapes:[{label:'x'}],edges:[]}})),/inventory\.shapes\/0: id is required/)
  assert.throws(()=>designInput(parts({inventory:{shapes:[],edges:[{src:'api'}]}})),/inventory\.edges\/0: src and dst are required/)
  assert.throws(()=>designInput(parts({inventory:{shapes:{},edges:[]}})),/inventory\.shapes: provide an array/)
})

test('the Orders design keeps its digest through layout and formatting, not through a design change',async t=>{
  t.after(disposeD2)
  const sourceFormat='azweave'
  async function design(text,spec=orders){
    const {model,shapes,edges,warnings}=await runD2({text,check:true,sourceFormat})
    assert.deepEqual(warnings,[],text)
    const companion=parseSpec(spec,model)
    assert.deepEqual(companion.diagnostics,[])
    return {text,model,shapes,edges,design:designDigest({model,inventory:{shapes,edges},companion}),source:sourceDigest(text)}
  }
  const base=await design(source)
  assert.deepEqual(base.model.services.map(s=>[s.id,s.service]),[['api','azure.app-service'],['db','azure.sql-database']])
  assert.deepEqual(base.model.connections,[{src:'api',dst:'db',arrow:'->',connectivity:'private-endpoint'}])
  assert.deepEqual(base.edges.map(e=>[e.src,e.dst,e.label]),[['api','db','Read orders']])
  assert.match(base.design,/^[0-9a-f]{64}$/)
  assert.deepEqual(await design(source),base)
  assert.equal(base.design,designDigest(parts({inventory:base})))
  // Move a node after approval: no semantic change.
  const moved=await design(pin(source,{api:[400,40]}))
  assert.deepEqual(moved.shapes.find(s=>s.id==='api').pos,{x:400,y:40})
  assert.notDeepEqual(moved.shapes,base.shapes)
  const formatted=`# azweave: 0.2

db:   "Orders database" {
  service: azure.sql-database
}
api: "Orders API" { service: azure.app-service }
requirements: { recovery-point: 15m }
api -> db: "Read orders" {
  connectivity: private-endpoint
}
questions: {
  sql-network: "Who owns the private DNS zone?" { on: db }
}
decisions: {
  sql-auth: "Use managed identity" {
    on: "api -> db"
    status: proposed
  }
}
`
  const commented=source.replace('\n','\n# Reviewed with the customer.\n')+'# TODO: confirm the SKU\n'
  const layouts=[moved,await design(formatted),await design(commented),await design(source.replaceAll('\n','\r\n')),
    await design(source+'# @layout elk\n# @canvas {"sizes":{},"locks":["db"]}\n# @ports {"(api -> db)[0]":["bottom","top"]}\n'),
    await design(source,JSON.stringify(JSON.parse(orders)))]
  for(const result of layouts)assert.equal(result.design,base.design,result.text)
  assert.equal(new Set([base,...layouts.slice(0,5)].map(result=>result.source)).size,6)
  assert.notEqual(layouts[2].model.decisions[0].line,base.model.decisions[0].line)
  // Each of these is a different design. The source hash moves with them, except for a companion edit.
  const edit=(from,to)=>{
    assert.ok(source.includes(from),from)
    return design(source.replace(from,to))
  }
  const changes=[await edit('recovery-point: 15m','recovery-point: 5m'),await edit('{service: azure.app-service}','{service: azure.app-service; sku: P1v3}'),
    await edit('connectivity: private-endpoint','connectivity: public'),await edit(' {connectivity: private-endpoint}',''),await edit('Read orders','Write orders'),
    await edit('status: proposed','status: agreed'),await edit('api -> db: Read','db -> api: Read'),await edit('api: Orders API','api: Billing API'),
    await edit('# azweave: 0.2\n','# azweave: 0.2\ncache: Cache\n'),
    await design(source,orders.replace('must use a private endpoint','should use a private endpoint')),await design(source,orders.replace('"agreed"','"proposed"'))]
  assert.equal(new Set([base,...changes].map(result=>result.design)).size,changes.length+1)
  assert.equal(new Set([base,...changes.slice(0,9)].map(result=>result.source)).size,10)
  assert.deepEqual(changes.slice(9).map(result=>result.source),[base.source,base.source])
  // Swapping two parallel connections is a change, because links name them by index.
  const parallel=source.replace('api -> db: Read orders {connectivity: private-endpoint}\n','api -> db: Read orders {connectivity: private-endpoint}\napi -> db: Write orders\n')
  const swapped=source.replace('api -> db: Read orders {connectivity: private-endpoint}\n','api -> db: Write orders\napi -> db: Read orders {connectivity: private-endpoint}\n')
  const [one,other]=[await design(parallel),await design(swapped)]
  assert.deepEqual([one.edges.map(e=>e.label),other.edges.map(e=>e.label)],[['Read orders','Write orders'],['Write orders','Read orders']])
  assert.notEqual(one.design,other.design)
})

test('a candidate adds evidence, the report and a supplied time to the design digest',()=>{
  const design=designDigest(parts()),evaluatedAt='2026-12-18T09:30:00Z'
  const [a,b]=[sha256('evidence a'),sha256('evidence b')]
  const report={reportVersion:1,designDigest:design,results:[{id:'sql-path',outcome:'satisfied'},{id:'api-identity',outcome:'unknown'}]}
  const input=candidateInput({designDigest:design,evidenceDigests:[b,a,b],report,evaluatedAt})
  assert.deepEqual(input,{designDigest:design,evidenceDigests:[a,b].sort(),report,evaluatedAt:'2026-12-18T09:30:00.000Z'})
  assert.equal(canonicalJson(input),canonicalJson(candidateInput({evaluatedAt,report:shuffled(report),evidenceDigests:[a,b],designDigest:design})))
  const base=candidateDigest({designDigest:design,evidenceDigests:[a,b],report,evaluatedAt})
  assert.equal(base,digest(input))
  assert.equal(base,candidateDigest({designDigest:design,evidenceDigests:[b,a],report,evaluatedAt:'2026-12-18T09:30:00.0Z'}))
  assert.notEqual(base,design)
  // Evidence, the report and the time each change the candidate and never the design.
  const others=[{evidenceDigests:[a]},{evidenceDigests:[]},{report:{...report,results:report.results.toReversed()}},{report:{}},{report:null},
    {evaluatedAt:'2026-12-18T09:30:00.001Z'},{designDigest:designDigest(parts({evaluatorVersion:2}))}]
    .map(change=>candidateDigest({designDigest:design,evidenceDigests:[a,b],report,evaluatedAt,...change}))
  assert.equal(new Set([base,...others]).size,others.length+1)
  assert.equal(designDigest(parts()),design)
  // No report means no evaluation ran; it is never a clean report.
  const bare=candidateInput({designDigest:design,evaluatedAt})
  assert.deepEqual([bare.report,bare.evidenceDigests],[null,[]])
  assert.equal(candidateDigest({designDigest:design,evaluatedAt}),candidateDigest({designDigest:design,evaluatedAt,report:null,evidenceDigests:[]}))
  // The time is supplied, in UTC, and real. Nothing falls back to the clock.
  for(const time of [undefined,null,'',Date.UTC(2026,11,18),new Date(0),'2026-12-18','2026-12-18T09:30:00','2026-12-18T09:30:00+00:00','2026-12-18T10:30:00+01:00',
    '2026-12-18T09:30:00z','2026-12-18 09:30:00Z','2026-12-18T09:30Z','2026-12-18T09:30:00.0001Z','2026-02-30T00:00:00Z','2026-12-18T24:00:00Z','2026-12-18T09:30:60Z','2026-13-01T00:00:00Z'])
    assert.throws(()=>candidateInput({designDigest:design,evaluatedAt:time}),/evaluatedAt: provide a UTC time/,String(time))
  assert.equal(utcTime('2028-02-29T23:59:59.5Z'),'2028-02-29T23:59:59.500Z')
  assert.throws(()=>utcTime('2027-02-29T00:00:00Z','approvedAt'),/^TypeError: approvedAt: provide a UTC time/)
  for(const value of [undefined,'',design.toUpperCase(),design.slice(1),parts()])assert.throws(()=>candidateInput({designDigest:value,evaluatedAt}),/designDigest: provide/)
  assert.throws(()=>candidateInput({designDigest:design,evaluatedAt,evidenceDigests:['sha256:'+a]}),/evidenceDigests: provide lowercase SHA-256/)
  assert.throws(()=>candidateInput({designDigest:design,evaluatedAt,report:{measuredMs:NaN}}),/non-finite number at \/report\/measuredMs/)
  assert.throws(()=>candidateInput(),/designDigest: provide/)
})

test('the approved record is hashed on its own to give the baseline digest',()=>{
  const design=designDigest(parts())
  const candidate=candidateDigest({designDigest:design,evaluatedAt:'2026-12-18T09:30:00Z'})
  const record=freeze({candidateDigest:candidate,approver:'A. Reviewer',approvedAt:'2026-12-18T10:00:00.000Z',sourceDigest:sourceDigest(source),mandatoryRequirements:2})
  const baseline=baselineDigest(record)
  assert.equal(baseline,node(canonicalJson(record)))
  assert.equal(baseline,baselineDigest(shuffled(record)))
  assert.equal(new Set([design,candidate,baseline]).size,3)
  assert.notEqual(baselineDigest({...record,approver:'B. Reviewer'}),baseline)
  assert.notEqual(baselineDigest({...record,candidateDigest:candidateDigest({designDigest:design,evaluatedAt:'2026-12-19T09:30:00Z'})}),baseline)
  // A successor names the baseline it supersedes; the earlier record and its digest stay as they were.
  const text=canonicalJson(record)
  const successor=baselineDigest({...record,approvedAt:'2027-01-08T10:00:00.000Z',supersedes:baseline})
  assert.notEqual(successor,baseline)
  assert.equal(canonicalJson(record),text)
  assert.equal(baselineDigest(record),baseline)
  // No circular hashes, and no baseline without the candidate it approves.
  assert.throws(()=>baselineDigest({...record,baselineDigest:baseline}),/cannot contain its own hash/)
  for(const input of [undefined,null,[],{approver:'A. Reviewer'},{...record,candidateDigest:'latest'}])assert.throws(()=>baselineDigest(input),/reference the candidate by its candidateDigest/)
})

test('the module bundles for the browser and reads nothing from its environment',async()=>{
  const text=readFileSync(modulePath,'utf8')
  assert.doesNotMatch(text,/^\s*import\b|\bimport\(|\brequire\(|\bprocess\b|\bBuffer\b|Date\.now|new Date\(\)|\bfetch\(/m)
  const {outputFiles:[bundle],warnings}=await build({entryPoints:[modulePath],bundle:true,minify:true,platform:'browser',format:'esm',write:false,logLevel:'silent'})
  assert.deepEqual(warnings,[])
  assert.doesNotMatch(bundle.text,/\bnode:|\brequire\(|\bimport\b/)
  // The bundled copy gives the same answers as the module.
  const bundled=await import('data:text/javascript;base64,'+Buffer.from(bundle.text).toString('base64'))
  assert.deepEqual(Object.keys(bundled).sort(),Object.keys(digests).sort())
  assert.equal(bundled.sha256('Ünïcödé 🌍'),node('Ünïcödé 🌍'))
  assert.equal(bundled.canonicalJson(designInput(parts())),canonicalJson(bundled.designInput(parts())))
  assert.equal(bundled.designDigest(parts()),designDigest(parts()))
})
