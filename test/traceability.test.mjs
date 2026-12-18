import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {trace,impact,coverageText,targetKey,describe,endpoints} from '../src/core/traceability.mjs'
import {parseSpec} from '../src/core/architecture-spec.mjs'
import {inspect} from '../src/core/inspect.mjs'
import {compareDesigns} from '../src/core/semantic-diff.mjs'
import {disposeD2} from '../src/core/d2-engine.mjs'

test.after(disposeD2)
const example=name=>readFileSync(new URL('../examples/'+name,import.meta.url),'utf8')
// The worked example of docs/specs/SDA.md: two services and one private connection.
const orders=`# azweave: 0.2
api: "Orders API" {service: azure.app-service}
db: "Orders database" {service: azure.sql-database}
api -> db: "Insert order" {connectivity: private-endpoint}
`
const companion=example('Orders API.spec.json')
const sqlPath={edge:{src:'api',dst:'db',index:0}}
const withLinks=(...links)=>{
  const spec=JSON.parse(companion)
  spec.links=links.map(([requirement,target])=>({requirement,target}))
  return spec
}
async function read(text,spec=companion){
  const {shapes,edges,model}=await inspect(text,{format:'azweave'})
  return trace(parseSpec(spec,model),{shapes,edges},model)
}
const found=index=>index.diagnostics.map(({code,pointer})=>[code,pointer])
const reasons=result=>result.targets.map(({target,reason,requirements})=>[describe(target),reason,requirements])
function freeze(value){
  if(value&&typeof value==='object')Object.values(Object.freeze(value)).forEach(freeze)
  return value
}

test('1. the Orders example traces 1/2; an agreed decision gives 2/2 and a question alone does not',async()=>{
  const index=await read(orders)
  assert.deepEqual(index.diagnostics,[])
  assert.deepEqual(index.coverage,{traced:1,eligible:2,fraction:.5,untraced:['audit-owner']})
  assert.equal(coverageText(index.coverage),'1/2 (50%)')
  assert.deepEqual(index.links,[{requirement:'sql-private',target:sqlPath,key:targetKey(sqlPath),pointer:'/links/0',resolved:true,covers:true,
    edge:'(api -> db)[0]',connection:0}])
  // The same links read from the requirement and from the target.
  assert.deepEqual(index.requirements,[{id:'sql-private',eligible:true,traced:true,links:[0]},{id:'audit-owner',eligible:true,traced:false,links:[]}])
  assert.deepEqual(index.targets,[{key:targetKey(sqlPath),target:sqlPath,resolved:true,requirements:['sql-private'],links:[0]}])
  assert.deepEqual((await read(example('Orders API.azweave'))).coverage,index.coverage)

  const decided=orders+'decisions: {audit-team: "The operations team reviews audit logs weekly" {status: agreed}}\n'
  const agreed=await read(decided,withLinks(['sql-private',sqlPath],['audit-owner',{decision:'audit-team'}]))
  assert.deepEqual(agreed.diagnostics,[])
  assert.deepEqual(agreed.coverage,{traced:2,eligible:2,fraction:1,untraced:[]})
  assert.equal(coverageText(agreed.coverage),'2/2 (100%)')
  assert.deepEqual(agreed.orphanDecisions,[])

  const asked=orders+'questions: {audit-team: "Which team reviews the audit logs?" {on: db}}\n'
  const question=await read(asked,withLinks(['sql-private',sqlPath],['audit-owner',{question:'audit-team'}]))
  assert.deepEqual(question.diagnostics,[])
  assert.deepEqual(question.coverage,index.coverage)
  assert.deepEqual(question.links[1],{requirement:'audit-owner',target:{question:'audit-team'},key:targetKey({question:'audit-team'}),pointer:'/links/1',
    resolved:true,covers:false,status:'open'})
  // A node counts like a connection, and one requirement can have several links.
  const node=await read(orders,withLinks(['audit-owner',{node:'db'}],['audit-owner',sqlPath],['sql-private',sqlPath]))
  assert.equal(coverageText(node.coverage),'2/2 (100%)')
  assert.deepEqual(node.targets.map(target=>[describe(target.target),target.requirements]),[['connection api → db [0]',['audit-owner','sql-private']],['node db',['audit-owner']]])

  // Only active agreed mandatory requirements are counted; none gives N/A.
  const edit=change=>{
    const spec=withLinks(['sql-private',sqlPath])
    change(spec.requirements)
    return spec
  }
  for(const [change,expected] of [
    [records=>{records[1].status='retired'},'1/1 (100%)'],
    [records=>{records[1].priority='recommended'},'1/1 (100%)'],
    [records=>{records[0].status='proposed'},'0/1 (0%)'],
    [records=>{records[0].status='retired';records[1].status='proposed'},'N/A'],
    [records=>{records.length=0},'N/A']
  ]){
    const spec=edit(change)
    if(!spec.requirements.length)spec.links=[]
    const {coverage,diagnostics}=await read(orders,spec)
    assert.deepEqual(diagnostics,[])
    assert.equal(coverageText(coverage),expected)
    assert.equal(coverage.fraction===null,expected==='N/A')
  }
  // Requirements can precede the design: nothing resolves, and nothing is invented.
  const early=trace(parseSpec(withLinks()))
  assert.deepEqual([early.diagnostics,coverageText(early.coverage),early.orphanDecisions],[[],'0/2 (0%)',[]])
})

test('2. deleting db flags the broken edge and reports sql-private through the old index',async()=>{
  const before=freeze(await read(orders)),snapshot=JSON.stringify(before)
  const deleted='# azweave: 0.2\napi: "Orders API" {service: azure.app-service}\n'
  const after=await read(deleted)
  assert.deepEqual(found(after),[['missing-target','/links/0/target']])
  assert.match(after.diagnostics[0].message,/^No connection api → db in the base diagram\./)
  assert.deepEqual([after.links[0].resolved,after.links[0].covers,after.links[0].problem],[false,false,'missing-target'])
  assert.equal(coverageText(after.coverage),'0/2 (0%)')
  const result=impact(before,after)
  assert.deepEqual(result.requirements,['sql-private'])
  assert.deepEqual(result.targets.map(({target,reason,requirements,dangling})=>[target,reason,requirements,dangling]),[[sqlPath,'removed',['sql-private'],['/links/0']]])
  // The old index still names the requirement after its link is deleted too.
  const unlinked=await read(deleted,withLinks())
  assert.deepEqual(unlinked.diagnostics,[])
  const quiet=impact(before,unlinked)
  assert.deepEqual([quiet.requirements,reasons(quiet)],[['sql-private'],[['connection api → db [0]','removed',['sql-private']]]])
  assert.equal(quiet.targets[0].dangling,undefined)
  // Removing only the connection breaks the link the same way.
  const cut=await read(orders.replace(/^api -> db.*\n/m,''))
  assert.deepEqual(found(cut),[['missing-target','/links/0/target']])
  assert.deepEqual(impact(before,cut).requirements,['sql-private'])
  // The earlier index is history: comparing never changes it.
  assert.equal(JSON.stringify(before),snapshot)
  assert.deepEqual(impact(before,before),{requirements:[],targets:[]})
  // Restoring the connection is reported against the same requirement.
  assert.deepEqual(reasons(impact(after,before)),[['connection api → db [0]','added',['sql-private']]])
})

test('3. parallel edges resolve independently, a new order needs reconfirmation and the reverse never matches',async()=>{
  const insert='api -> db: "Insert order" {connectivity: private-endpoint}\n',select='api -> db: "Read order" {connectivity: public}\n'
  const base=orders.replace(insert,''),second={edge:{src:'api',dst:'db',index:1}}
  const spec=withLinks(['sql-private',sqlPath],['audit-owner',second])
  const index=await read(base+insert+select,spec)
  assert.deepEqual(index.diagnostics,[])
  assert.deepEqual(index.links.map(({edge,connection,resolved})=>[edge,connection,resolved]),[['(api -> db)[0]',0,true],['(api -> db)[1]',1,true]])
  assert.deepEqual(index.targets.map(target=>target.requirements),[['sql-private'],['audit-owner']])
  const third=await read(base+insert+select,withLinks(['sql-private',{edge:{src:'api',dst:'db',index:2}}]))
  assert.deepEqual(found(third),[['missing-target','/links/0/target']])
  assert.match(third.diagnostics[0].message,/^api → db has 2 connections, so there is no index 2\. Use 0 to 1\./)

  // Both indexes still resolve after a swap, so only the comparison can tell.
  const swapped=await read(base+select+insert,spec)
  assert.deepEqual(swapped.diagnostics,[])
  assert.deepEqual(reasons(impact(index,swapped)),[['connection api → db [0]','reconfirm',['sql-private']],['connection api → db [1]','reconfirm',['audit-owner']]])
  assert.match(impact(index,swapped).targets[0].message,/changed order or membership\. Confirm that index 0 still names the intended one\./)
  assert.deepEqual(impact(index,swapped).requirements,['audit-owner','sql-private'])
  // Unlabelled edges that differ only in a declared field are told apart as well.
  const bare=[insert,select].map(line=>line.replace(/: "[^"]+"/,''))
  assert.deepEqual(impact(await read(base+bare[0]+bare[1],spec),await read(base+bare[1]+bare[0],spec)).requirements,['audit-owner','sql-private'])
  // Membership: a connection added or removed between the same ends.
  const grown=await read(base+'api -> db: "Health probe"\n'+insert+select,spec)
  assert.deepEqual(reasons(impact(index,grown)).map(([,reason])=>reason),['reconfirm','reconfirm'])
  const shrunk=await read(base+select,spec)
  assert.deepEqual(found(shrunk),[['missing-target','/links/1/target']])
  assert.deepEqual(reasons(impact(index,shrunk)),[['connection api → db [0]','reconfirm',['sql-private']],['connection api → db [1]','removed',['audit-owner']]])
  // Another pair is left alone.
  assert.deepEqual(impact(index,await read(base+insert+select+'db -> api: "Change feed"\n',spec)),{requirements:[],targets:[]})

  // Direction is part of the address.
  const reverse=await read(orders,withLinks(['sql-private',{edge:{src:'db',dst:'api',index:0}}]))
  assert.deepEqual(found(reverse),[['missing-target','/links/0/target']])
  assert.match(reverse.diagnostics[0].message,/api → db exists, but a link never matches the reverse direction\./)
  assert.equal(coverageText(reverse.coverage),'0/2 (0%)')
  const turned=await read(orders.replace('api -> db','db -> api'))
  assert.deepEqual(found(turned),[['missing-target','/links/0/target']])
  assert.deepEqual(impact(await read(orders),turned).requirements,['sql-private'])
  // `db <- api` is the same direction written the other way round.
  const written=await read(orders.replace('api -> db','db <- api'))
  assert.deepEqual([written.diagnostics,written.links[0].edge,written.links[0].connection],[[],'(db <- api)[0]',0])
  assert.deepEqual(endpoints({src:'db',dst:'api',srcArrow:'triangle',dstArrow:'none'}),['api','db'])
  // A two-way connection keeps the order it was written in.
  const both=orders.replace('api -> db','api <-> db')
  assert.deepEqual((await read(both)).diagnostics,[])
  assert.deepEqual(found(await read(both,withLinks(['sql-private',{edge:{src:'db',dst:'api',index:0}}]))),[['missing-target','/links/0/target']])
})

test('4. a rejected or superseded decision supplies no coverage and an orphan decision is listed separately',async()=>{
  const decisions=`decisions: {
  audit-team: "The operations team reviews audit logs weekly" {status: agreed; on: db}
  audit-vendor: "Outsource audit review" {status: rejected}
  audit-monthly: "Review audit logs monthly" {status: superseded}
  audit-daily: "Review audit logs daily" {status: proposed}
  sql-auth: "Use managed identity from the API to SQL" {status: agreed; on: "api -> db"}
}
`
  const linked=id=>read(orders+decisions,withLinks(['sql-private',sqlPath],['audit-owner',{decision:id}]))
  for(const [id,status] of [['audit-vendor','rejected'],['audit-monthly','superseded'],['audit-daily','proposed']]){
    const index=await linked(id)
    assert.deepEqual(index.diagnostics,[],id)
    assert.equal(coverageText(index.coverage),'1/2 (50%)',id)
    assert.deepEqual([index.links[1].resolved,index.links[1].covers,index.links[1].status],[true,false,status])
    assert.deepEqual(index.orphanDecisions,['audit-daily','audit-monthly','audit-team','audit-vendor','sql-auth'].filter(other=>other!==id))
  }
  const agreed=await linked('audit-team')
  assert.equal(coverageText(agreed.coverage),'2/2 (100%)')
  assert.deepEqual(agreed.links[1].on,{node:'db'})
  assert.deepEqual(agreed.orphanDecisions,['audit-daily','audit-monthly','audit-vendor','sql-auth'])
  // Context plus an agreed decision still counts; context alone never does.
  const mixed=await read(orders+decisions,withLinks(['audit-owner',{decision:'audit-vendor'}],['audit-owner',{decision:'audit-team'}]))
  assert.deepEqual(mixed.requirements[1],{id:'audit-owner',eligible:true,traced:true,links:[0,1]})
  const missing=await linked('audit-squad')
  assert.deepEqual(found(missing),[['missing-target','/links/1/target']])
  assert.match(missing.diagnostics[0].message,/^No decision "audit-squad" in the architecture source\./)

  // A status change on a linked decision is an impact; so is a change to what it is recorded on.
  const rejected=await read(orders+decisions.replace('status: agreed; on: db','status: rejected; on: db'),withLinks(['sql-private',sqlPath],['audit-owner',{decision:'audit-team'}]))
  assert.equal(coverageText(rejected.coverage),'1/2 (50%)')
  assert.deepEqual(reasons(impact(agreed,rejected)),[['decision audit-team','status',['audit-owner']]])
  assert.match(impact(agreed,rejected).targets[0].message,/changed from agreed to rejected/)
  const moved=await read(orders+decisions.replace('on: db','on: api'),withLinks(['sql-private',sqlPath],['audit-owner',{decision:'audit-team'}]))
  const retargeted=impact(agreed,moved)
  assert.deepEqual(reasons(retargeted),[['decision audit-team','dependency',['audit-owner']]])
  assert.deepEqual(retargeted.targets[0].dependency,{node:'api'})
  const viaEdge=withLinks(['audit-owner',{decision:'sql-auth'}])
  const lost=impact(await read(orders+decisions,viaEdge),await read((orders+decisions).replace(/^api -> db.*\n/m,''),viaEdge))
  assert.deepEqual(lost.targets.map(({reason,dependency,requirements})=>[reason,dependency,requirements]),[['dependency',{src:'api',dst:'db'},['audit-owner']]])
  assert.match(lost.targets[0].message,/^api → db, which decision sql-auth is recorded on, is no longer in the base diagram\./)
  // Changes found by a semantic diff reach requirements directly and through a decision.
  const same=await linked('audit-team')
  const supplied=impact(agreed,same,{changes:[{target:{node:'db'},reason:'changed',message:'db: redundancy removed.'},{target:{edge:{src:'api',dst:'db'}}},{target:{node:'cache'}}]})
  assert.deepEqual(reasons(supplied),[['decision audit-team','dependency',['audit-owner']],['connection api → db [0]','changed',['sql-private']]])
  assert.deepEqual(supplied.requirements,['audit-owner','sql-private'])
  assert.deepEqual(impact(agreed,same),{requirements:[],targets:[]})
})

test('5. moving a label changes no links and a rename without an explicit mapping gives a diagnostic',async()=>{
  const spec=withLinks(['sql-private',sqlPath],['audit-owner',{node:'db'}])
  const before=await read(orders,spec)
  const relabelled=await read(orders.replace('"Insert order"','"Orders database"').replace('db: "Orders database"','db: "Insert order"'),spec)
  for(const part of ['links','requirements','targets','coverage','diagnostics'])assert.deepEqual(relabelled[part],before[part],part)
  assert.deepEqual(impact(before,relabelled),{requirements:[],targets:[]})
  // A label is never an address.
  assert.deepEqual(found(await read(orders,withLinks(['audit-owner',{node:'Orders database'}],['sql-private',{edge:{src:'Orders API',dst:'Orders database',index:0}}]))),
    [['missing-target','/links/0/target'],['missing-target','/links/1/target']])

  // The same label and service under a new key is still a different node.
  const renamed=await read(orders.replaceAll('db','orders_db'),spec)
  assert.deepEqual(found(renamed),[['missing-target','/links/0/target'],['missing-target','/links/1/target']])
  assert.match(renamed.diagnostics[1].message,/^No node "db" in the base diagram\. Use its full dotted ID\. If it was renamed, edit this link and review it; a link is never matched by label\.$/)
  assert.ok(renamed.links.every(link=>!link.resolved&&!link.covers))
  assert.equal(coverageText(renamed.coverage),'0/2 (0%)')
  const dangling=impact(before,renamed)
  assert.deepEqual(dangling.requirements,['audit-owner','sql-private'])
  assert.deepEqual(dangling.targets.map(({reason,dangling,suggest})=>[reason,dangling,suggest]),[['removed',['/links/0'],undefined],['removed',['/links/1'],undefined]])
  assert.match(dangling.targets[1].message,/^node db is no longer in the base diagram\. If it was renamed, edit the link in the companion and review it; a link is never matched by label\.$/)
  // An explicit mapping words the edit. The link stays broken until someone makes it.
  const mapped=impact(before,renamed,{renames:[{from:'db',to:'orders_db'}]})
  assert.deepEqual(mapped.targets.map(({suggest})=>suggest),[{edge:{src:'api',dst:'orders_db',index:0}},{node:'orders_db'}])
  assert.match(mapped.targets[1].message,/A rename maps it to node orders_db\. Edit the link in the companion and review it\.$/)
  assert.deepEqual(mapped.requirements,dangling.requirements)
  assert.deepEqual(impact(before,renamed,{renames:[{from:'db',to:'ghost'}]}).targets.map(({suggest})=>suggest),[undefined,undefined])
  const edited=await read(orders.replaceAll('db','orders_db'),withLinks(['sql-private',mapped.targets[0].suggest],['audit-owner',mapped.targets[1].suggest]))
  assert.deepEqual([edited.diagnostics,coverageText(edited.coverage)],[[],'2/2 (100%)'])
})

test('missing, duplicate and ambiguous targets are rejected, and a node needs its full rendered ID',async()=>{
  const nested=orders.replace('db: "Orders database" {service: azure.sql-database}','data: {db: "Orders database" {service: azure.sql-database}}').replace('api -> db','api -> data.db')
  const full={edge:{src:'api',dst:'data.db',index:0}}
  const index=await read(nested,withLinks(['sql-private',full],['audit-owner',{node:'data.db'}],['audit-owner',{node:'db'}],['sql-private',sqlPath],
    ['audit-owner',{node:'data.db'}],['sql-private',{node:'data.db'}]))
  assert.deepEqual(found(index),[['missing-target','/links/2/target'],['missing-target','/links/3/target'],['duplicate-link','/links/4']])
  assert.match(index.diagnostics[2].message,/^Requirement audit-owner is already linked to node data\.db at \/links\/1\. Remove one\.$/)
  assert.deepEqual(index.links.map(link=>link.problem),[undefined,undefined,'missing-target','missing-target','duplicate-link',undefined])
  assert.equal(coverageText(index.coverage),'2/2 (100%)')
  assert.deepEqual(index.requirements.map(row=>row.links),[[0,3,5],[1,2]])
  assert.deepEqual(index.targets.find(target=>target.key===targetKey({node:'data.db'})).requirements,['audit-owner','sql-private'])
  // An inventory that lists an ID twice cannot settle which one is meant.
  const spec=parseSpec(withLinks(['audit-owner',{node:'db'}]))
  const twice=trace(spec,{shapes:[{id:'db'},{id:'db'}],edges:[]})
  assert.deepEqual(found(twice),[['ambiguous-target','/links/0/target']])
  assert.equal(twice.links[0].resolved,false)
  // A companion with any diagnostic is not traced at all.
  const broken=parseSpec(withLinks(['audit-ownr',{node:'db'}],['sql-private',{node:'db'}]))
  const refused=trace(broken,{shapes:[{id:'db'}],edges:[]})
  assert.deepEqual([found(refused),refused.links,refused.requirements,coverageText(refused.coverage)],[[['invalid-spec','']],[],[],'N/A'])
  assert.deepEqual(found(trace(undefined)),[['invalid-spec','']])
  // A hand-built spec gets the same check parseSpec makes.
  assert.deepEqual(found(trace({requirements:[],links:[{requirement:'ghost',target:{node:'db'}}]},{shapes:[{id:'db'}]})),[['unknown-requirement','/links/0/requirement']])
})

test('tracing is deterministic and leaves its inputs untouched',async()=>{
  const text=orders+'decisions: {audit-team: "The operations team reviews audit logs weekly" {status: agreed; on: db}}\nquestions: {sql-network: "Is DNS private?" {on: "api -> db"}}\n'
  const {shapes,edges,model}=freeze(await inspect(text,{format:'azweave'}))
  const spec=freeze(parseSpec(withLinks(['sql-private',sqlPath],['audit-owner',{decision:'audit-team'}],['sql-private',{question:'sql-network'}]),model))
  const first=trace(spec,{shapes,edges},model),second=trace(spec,{shapes,edges},model)
  assert.equal(JSON.stringify(first),JSON.stringify(second))
  assert.deepEqual(first.diagnostics,[])
  assert.deepEqual(first.graph,{
    nodes:['api','db'],
    edges:[{key:'["api","db"]',pair:['api','db'],members:['["Insert order","->",[["connectivity","private-endpoint"]]]']}],
    decisions:[{id:'audit-team',status:'agreed',on:{node:'db'},found:1}],
    questions:[{id:'sql-network',status:'open'}]
  })
  // The index survives JSON, so an old one can be kept and compared later.
  const kept=JSON.parse(JSON.stringify(first))
  assert.deepEqual(impact(kept,await read(text.replace(/^api -> db.*\n/m,''),withLinks(['audit-owner',{decision:'audit-team'}]))).requirements,['sql-private'])
})

// A comparison that carries the companion: the semantic diff feeds impact().
const compared=(after,{before=orders,spec=companion,next}={})=>compareDesigns({text:before,format:'azweave',spec},{text:after,format:'azweave',spec:next})
const hits=result=>result.impact.targets.map(({target,reason,requirements,message})=>[describe(target),reason,requirements,message])
const team='decisions: {audit-team: "The operations team reviews audit logs weekly" {status: agreed; on: db}}\n'

test('6. a changed field on a linked connection names its requirement; a moved node or a new label names none',async()=>{
  // The Orders table of docs/specs/SDA.md.
  const opened=await compared(orders.replace('private-endpoint','public'))
  assert.deepEqual(opened.summary,['api → db: connectivity private-endpoint → public'])
  assert.deepEqual(opened.impact.requirements,['sql-private'])
  assert.deepEqual(hits(opened),[['connection api → db [0]','changed',['sql-private'],'api → db: connectivity private-endpoint → public.']])
  assert.deepEqual(opened.diagnostics,[])
  const bare=await compared(orders.replace(' {connectivity: private-endpoint}',''))
  assert.deepEqual(hits(bare),[['connection api → db [0]','changed',['sql-private'],'api → db: connectivity removed (was private-endpoint).']])
  const moved=await compared(orders+'# @azweave {"version":1,"positions":{"api":[40,260],"db":[420,20]}}\n')
  assert.deepEqual([moved.summary,moved.impact],[[],{requirements:[],targets:[]}])
  // Removing the connection is a broken reference, reported once.
  const cut=await compared(orders.replace(/^api -> db.*\n/m,''))
  assert.deepEqual(cut.summary,['Removed connection api → db'])
  assert.deepEqual(cut.impact.targets.map(({target,reason,requirements,dangling})=>[target,reason,requirements,dangling]),[[sqlPath,'removed',['sql-private'],['/links/0']]])
  // A label is not a field: the change is listed, and no requirement is named.
  const relabelled=await compared(orders.replace('"Insert order"','"Write order"').replace('"Orders database"','"Order store"'))
  assert.deepEqual([relabelled.summary.length,relabelled.impact],[2,{requirements:[],targets:[]}])
  // The same connection drawn in both directions is a change to it.
  assert.deepEqual(hits(await compared(orders.replace('api -> db','api <-> db'))),
    [['connection api → db [0]','changed',['sql-private'],'Added connection api ↔ db (connectivity: private-endpoint); Removed connection api → db.']])
  // Among parallel connections the diff says what changed and the index still needs confirming.
  const select='api -> db: "Read order" {connectivity: private-endpoint}\n',second={edge:{src:'api',dst:'db',index:1}}
  const parallel=await compared(orders+select.replace('private-endpoint','public'),{before:orders+select,spec:withLinks(['sql-private',sqlPath],['audit-owner',second])})
  assert.deepEqual(hits(parallel).map(([name,reason,requirements])=>[name,reason,requirements]),[['connection api → db [0]','changed',['sql-private']],
    ['connection api → db [0]','reconfirm',['sql-private']],['connection api → db [1]','changed',['audit-owner']],['connection api → db [1]','reconfirm',['audit-owner']]])

  // Without a companion the result is the semantic diff alone; one companion serves both sides.
  const sides=[orders,orders.replace('private-endpoint','public')].map(text=>({text,format:'azweave'}))
  const plain=await compareDesigns(...sides)
  assert.deepEqual(Object.keys(plain),['summary','changes','storyChanged','warnings'])
  const {impact:found,diagnostics,...rest}=opened
  assert.deepEqual(rest,plain)
  assert.deepEqual(await compareDesigns(sides[0],{...sides[1],spec:JSON.parse(companion)}),opened)
  assert.equal(JSON.stringify(await compared(sides[1].text,{next:companion})),JSON.stringify(opened))
  // Nothing is compared from a companion that did not read cleanly, and a .d2 side has no model.
  const unread=await compared(sides[1].text,{next:'{'})
  assert.deepEqual([unread.impact,unread.diagnostics.map(({side,code,pointer})=>[side,code,pointer]),unread.summary],[null,[['after','invalid-json','']],opened.summary])
  assert.deepEqual((await compared(sides[1].text,{spec:'Orders API.spec.json'})).diagnostics.map(d=>d.side),['before','after'])
  await assert.rejects(compareDesigns({text:'api -> db',spec:companion},{text:'api -> db'}),/A companion is read against an \.azweave source/)
  // Requirements can precede the design: the first drawing adds the linked connection.
  assert.deepEqual(hits(await compareDesigns({text:'',spec:companion},sides[0])).map(([name,reason,requirements])=>[name,reason,requirements]),[['connection api → db [0]','added',['sql-private']]])
})

test('7. a changed service field, record or goal reaches the requirements linked to it',async()=>{
  const spec=withLinks(['sql-private',sqlPath],['sql-private',{node:'db'}],['audit-owner',{decision:'audit-team'}])
  // A node is named directly, and through the decision recorded on it.
  const zoned=await compared((orders+team).replace('azure.sql-database}','azure.sql-database; redundancy: zone}'),{before:orders+team,spec})
  assert.deepEqual(hits(zoned),[['decision audit-team','dependency',['audit-owner'],'db, which decision audit-team is recorded on, changed.'],
    ['node db','changed',['sql-private'],'db: redundancy added (zone).']])
  assert.deepEqual(zoned.impact.requirements,['audit-owner','sql-private'])
  // A decision's wording is a change to it; its status is reported once, by impact itself.
  const reworded=await compared(orders+team.replace('weekly','daily').replace('agreed','proposed'),{before:orders+team,spec})
  assert.deepEqual(hits(reworded),[['decision audit-team','changed',['audit-owner'],'Decision audit-team: title "The operations team reviews audit logs weekly" → "The operations team reviews audit logs daily".'],
    ['decision audit-team','status',['audit-owner'],'decision audit-team changed from agreed to proposed.']])
  const asked='questions: {sql-network: "Is DNS private?" {on: "api -> db"}}\n',context=withLinks(['sql-private',sqlPath],['audit-owner',{question:'sql-network'}])
  assert.deepEqual(hits(await compared(orders+asked.replace('{on','{owner: "Network team"; on'),{before:orders+asked,spec:context})),
    [['question sql-network','changed',['audit-owner'],'Question sql-network: owner added ("Network team").']])
  assert.deepEqual(hits(await compared(orders+asked.replace('{on','{status: answered; answer: "Yes."; on'),{before:orders+asked,spec:context})).map(([name,reason])=>[name,reason]),
    [['question sql-network','status']])
  // A goal reaches the requirements that reference it.
  const goal='requirements: {recovery-point: "15m"}\n',referring=withLinks(['sql-private',sqlPath])
  referring.requirements[1].goalRef='recovery-point'
  assert.deepEqual(hits(await compared(orders+goal.replace('15m','5m'),{before:orders+goal,spec:referring})),[['goal recovery-point','changed',['audit-owner'],'Recovery point: 15m → 5m.']])
  // A rename found by the diff words the edit; the link stays broken until someone makes it.
  const renamed=await compared(orders.replaceAll('db','orders_db'),{spec:withLinks(['sql-private',sqlPath],['audit-owner',{node:'db'}])})
  assert.deepEqual(renamed.summary,['Renamed db → orders_db'])
  assert.deepEqual(renamed.impact.targets.map(({reason,suggest,dangling})=>[reason,suggest,dangling]),
    [['removed',{edge:{src:'api',dst:'orders_db',index:0}},['/links/0']],['removed',{node:'orders_db'},['/links/1']]])
  assert.match(renamed.impact.targets[1].message,/A rename maps it to node orders_db\. Edit the link in the companion and review it\.$/)
  // A supplied change never repeats a target that was removed or added, and a goal needs the companions.
  const before=await read(orders),after=await read(orders.replace(/^api -> db.*\n/m,''))
  assert.deepEqual(reasons(impact(before,after,{changes:[{target:{edge:{src:'api',dst:'db'}}}]})),[['connection api → db [0]','removed',['sql-private']]])
  assert.deepEqual(impact(before,before,{changes:[{target:{goal:'recovery-point'}}]}),{requirements:[],targets:[]})
})

test('8. a change in the companion itself names the requirement it touches',async()=>{
  const edit=change=>{
    const spec=JSON.parse(companion)
    change(spec.requirements,spec.links,spec)
    return spec
  }
  const changed=async change=>hits(await compared(orders,{next:edit(change)}))
  assert.deepEqual(await changed(()=>{}),[])
  assert.deepEqual(await changed(records=>{records[0].statement='Keep SQL off the public network.'}),
    [['requirement sql-private','statement',['sql-private'],'The statement of requirement sql-private changed.']])
  assert.deepEqual(await changed(records=>{
    records[1].priority='recommended'
    delete records[1].acceptance
  }),[['requirement audit-owner','acceptance',['audit-owner'],'The acceptance of requirement audit-owner was removed.'],
    ['requirement audit-owner','priority',['audit-owner'],'requirement audit-owner changed priority from mandatory to recommended.']])
  assert.deepEqual(await changed(records=>{records[0].status='retired'}),[['requirement sql-private','status',['sql-private'],'requirement sql-private changed from agreed to retired.']])
  // A field that says nothing about what is asked is left alone.
  assert.deepEqual(await changed(records=>{records[0].owner='Security team'}),[])
  assert.deepEqual(await changed((records,links)=>{
    records.pop()
    records.push({id:'one-region',statement:'Host in one region.',kind:'constraint',priority:'optional',status:'proposed'})
    links.push({requirement:'one-region',target:{node:'db'}})
  }),[['requirement audit-owner','removed',['audit-owner'],'requirement audit-owner is no longer in the companion.'],
    ['requirement one-region','added',['one-region'],'requirement one-region was added to the companion.']])
  assert.deepEqual(await changed((records,links)=>{
    links[0]={requirement:'audit-owner',target:{node:'db'}}
    links.push({requirement:'audit-owner',target:{node:'api'}})
  }),[['requirement audit-owner','links',['audit-owner'],'requirement audit-owner is now linked to node db, node api.'],
    ['requirement sql-private','links',['sql-private'],'requirement sql-private is no longer linked to connection api → db [0].']])
  // Both at once, with a design change: every reason is listed and each requirement once.
  const both=await compared(orders.replace('private-endpoint','public'),{next:edit((records,links)=>{
    records[0].acceptance='The API to SQL connection declares private-endpoint or private-link.'
    links.push({requirement:'sql-private',target:{node:'db'}})
  })})
  assert.deepEqual(hits(both).map(([name,reason])=>[name,reason]),[['connection api → db [0]','changed'],['requirement sql-private','acceptance'],['requirement sql-private','links']])
  assert.deepEqual(both.impact.requirements,['sql-private'])
  // The same function without the companions reports the design alone.
  const index=await read(orders),specs=[companion,edit(records=>{records[0].statement='Changed.'})].map(spec=>parseSpec(spec))
  assert.deepEqual(impact(index,index),{requirements:[],targets:[]})
  assert.deepEqual(reasons(impact(index,index,{specs})),[['requirement sql-private','statement',['sql-private']]])
  // A check that is added or expects something else, and another verification method, change what a requirement is held to.
  const check={id:'sql-path',requirement:'sql-private',target:{edge:{src:'api',dst:'db',index:0}},field:'connectivity',op:'eq',expected:'private-endpoint'}
  assert.deepEqual(await changed((records,links,spec)=>{
    records[0].verification='model'
    spec.checks=[check]
  }),[['requirement sql-private','checks',['sql-private'],'The checks of requirement sql-private changed.'],
    ['requirement sql-private','verification',['sql-private'],'requirement sql-private is now verified by model, not review.']])
  const held=expected=>parseSpec(edit((records,links,spec)=>{spec.checks=[{...check,expected}]}))
  assert.deepEqual(held('private').diagnostics,[])
  assert.deepEqual(reasons(impact(index,index,{specs:[held('private-endpoint'),held('private')]})),[['requirement sql-private','checks',['sql-private']]])
  assert.deepEqual(impact(index,index,{specs:[held('private'),held('private')]}),{requirements:[],targets:[]})
})
