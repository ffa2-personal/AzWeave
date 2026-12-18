import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {trace,impact,coverageText,targetKey,describe,endpoints} from '../src/core/traceability.mjs'
import {parseSpec} from '../src/core/architecture-spec.mjs'
import {inspect} from '../src/core/inspect.mjs'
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
