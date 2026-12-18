import test,{after} from 'node:test'
import assert from 'node:assert/strict'
import {runD2,disposeD2} from '../src/core/d2-engine.mjs'
import {visibleGraph,projectionSource} from '../src/core/visibility.mjs'
import {selectView,views,networkBoundaries} from '../src/core/architecture-views.mjs'
import {services} from '../src/intelligence/services.mjs'

after(disposeD2)
async function graphOf(text,sourceFormat='d2'){
  const {shapes,edges,model}=await runD2({text:'# @layout elk\n'+text,sourceFormat,check:true})
  return {nodes:new Map(shapes.map(s=>[s.id,s])),edges,model}
}
function project(graph,view,extra){
  const selection=selectView(graph,view,extra)
  return {...selection,...visibleGraph(graph,selection.collapsed,selection.included)}
}
// Each drawn line stands for original edges whose endpoints fold into exactly its endpoints.
function assertOriginal(graph,{links,visible,representative,omitted}){
  let count=omitted
  for(const {src,dst,arrow,originals} of links){
    assert.ok(originals.length>0)
    for(const e of originals){
      assert.ok(graph.edges.includes(e))
      const ends=[representative.get(e.src),representative.get(e.dst)]
      if(arrow==='->')assert.deepEqual(e.dstArrow==='none'?ends.reverse():ends,[src,dst])
      else assert.deepEqual(ends.sort(),[src,dst].sort())
    }
    count+=originals.length
  }
  for(const node of visible.values())count+=node.internal.length
  assert.equal(count,graph.edges.length)
}
const design=`user: Customer
zone: "Virtual network" {
  boundary: vnet
  api: "Orders API" {service: azure.app-service; identity: system-assigned}
  db: "Orders store" {service: azure.sql-database}
}
worker: "Secure network identity worker"
note: "Keep the secure network key in a drawer" {shape: text}
user -> zone.api: Place order {protocol: HTTPS}
zone.api -> zone.db: Write {authentication: managed-identity}
zone.api -> worker: Enqueue
worker -> zone.db: Reconcile`
const call='(user -> zone.api)[0] protocol: HTTPS',write='zone.(api -> db)[0] authentication: managed-identity'

test('each preset shows exact IDs, omitted counts and reasons naming the source and field',async()=>{
  const graph=await graphOf(design,'azweave')
  const before=structuredClone(graph)
  assert.deepEqual([...graph.nodes.keys()],['user','zone','zone.api','zone.db','worker','note'])
  const expected={
    full:{reasons:Object.fromEntries([...graph.nodes.keys()].map(id=>[id,[`${id} full diagram`]])),shapes:0,flows:0,links:4},
    executive:{reasons:{user:['user ungrouped component'],zone:['zone top-level group, collapsed'],worker:['worker ungrouped component']},
      shapes:1,flows:0,links:3},
    logical:{reasons:{user:['user component'],zone:['zone contains zone.api'],'zone.api':['zone.api component'],
      'zone.db':['zone.db component'],worker:['worker component']},shapes:1,flows:0,links:4},
    network:{reasons:{user:[call],zone:['zone boundary: vnet'],'zone.api':[call]},shapes:3,flows:3,links:1},
    security:{reasons:{zone:['zone contains zone.api'],'zone.api':['zone.api identity: system-assigned',write],'zone.db':[write]},
      shapes:3,flows:3,links:1}
  }
  assert.deepEqual(Object.keys(expected),views)
  for(const view of views){
    const result=project(graph,view),{reasons,shapes,flows,links}=expected[view]
    assert.deepEqual([...result.visible.keys()],Object.keys(reasons),view)
    assert.deepEqual(Object.fromEntries([...result.visible.keys()].map(id=>[id,result.reasons.get(id)])),reasons,view)
    assert.equal(result.omitted,flows,view)
    assert.equal(selectView(graph,view).omitted,shapes,view)
    assert.equal(result.links.length,links,view)
    assertOriginal(graph,result)
    const drawn=await graphOf(projectionSource(result).text)
    assert.equal(drawn.nodes.size,result.visible.size)
    assert.equal(drawn.edges.length,links)
    assert.doesNotMatch(projectionSource(result).text,view==='full'?/^$/:/drawer/)
  }
  const executive=project(graph,'executive')
  assert.deepEqual([executive.visible.get('zone').leaves,executive.visible.get('zone').internal.map(e=>e.label)],[2,['Write']])
  assert.deepEqual(executive.links.map(l=>[l.src,l.dst,l.originals.map(e=>e.label)]),
    [['user','zone',['Place order']],['zone','worker',['Enqueue']],['worker','zone',['Reconcile']]])
  assert.deepEqual(executive.reasons.get('zone.api'),['zone.api inside top-level group zone'])
  assert.deepEqual(graph,before)
})

test('filtering the middle of a chain never bridges its neighbours',async()=>{
  const graph=await graphOf(`a: {service: azure.key-vault}
b: Middle
c: {service: azure.key-vault}
group: {d: {service: azure.firewall}; e}
a -> b: first
b -> c: second
a -> b -> group.d
group.e -> c
c -> a: direct {authentication: key}`,'azweave')
  const {included}=selectView(graph,'security')
  assert.deepEqual([...included],['a','c','group','group.d'])
  for(const collapsed of [new Set(),new Set(['group'])]){
    const result=visibleGraph(graph,collapsed,included)
    assert.deepEqual(result.links.map(l=>[l.src,l.dst,l.originals.map(e=>e.id)]),[['c','a',['(c -> a)[0]']]])
    assert.equal(result.omitted,5)
    assertOriginal(graph,result)
    assert.equal((await graphOf(projectionSource(result).text)).edges.length,1)
  }
  // Including the middle component brings back its own connections, still one line per original.
  const widened=project(graph,'security',['b'])
  assert.deepEqual(widened.reasons.get('b'),['b manually included'])
  assert.deepEqual(widened.links.map(l=>l.originals.map(e=>e.id)),
    [['(a -> b)[0]'],['(b -> c)[0]'],['(a -> b)[1]'],['(b -> group.d)[0]'],['(c -> a)[0]']])
  assertOriginal(graph,widened)
  for(const view of views)for(const collapsed of [new Set(),new Set(['group'])])
    assertOriginal(graph,visibleGraph(graph,collapsed,selectView(graph,view).included))
})

test('plain D2 reports missing semantics, and words in labels or IDs are not evidence',async()=>{
  const plain=await graphOf(`secure: "Secure network identity firewall"
"key vault": "Azure Key Vault (secure)"
vnet: "Virtual network" { subnet: "Private subnet" }
secure -> vnet.subnet: "authenticated HTTPS over private link"`)
  for(const view of ['network','security']){
    const result=selectView(plain,view)
    assert.equal(result.included.size,0,view)
    assert.equal(result.omitted,4)
    assert.match(result.notice,/no declared semantic fields/)
    assert.equal(visibleGraph(plain,result.collapsed,result.included).visible.size,0)
  }
  for(const view of ['full','executive','logical'])assert.equal(selectView(plain,view).notice,'')
  assert.equal(selectView(plain,'full').included.size,4)
  const labelled=await graphOf(`secure: "Secure identity firewall" {service: azure.app-service}
api: "Network gateway" {icon: azure:storage-accounts}
secure -> api: "secure authenticated call"`,'azweave')
  for(const view of ['network','security']){
    assert.equal(selectView(labelled,view).included.size,0,view)
    assert.equal(selectView(labelled,view).notice,'')
  }
})

test('catalog roles come from the declared catalog ID, or an exact icon when nothing is declared',async()=>{
  const graph=await graphOf(`fw: Edge {service: azure.firewall}
old: Bus {service: azure.azure-service-bus}
vault: Secrets {service: azure.key-vault; icon: azure:storage-accounts}
disguised: Store {service: azure.sql-database; icon: azure:key-vaults}
cache: Cache {service: Microsoft.Cache/redis; icon: azure:firewalls}
unknown: Thing {service: azure.not-a-service; icon: entra:entra-id}
drawn: Directory {icon: entra:entra-id}
lb: Balancer {icon: azure:load-balancers}
gateway: Entry {service: azure.application-gateway}
near: Lookalike {icon: azure:key-vault}`,'azweave')
  const security=selectView(graph,'security')
  assert.deepEqual(Object.fromEntries(security.reasons),{
    fw:['fw service: azure.firewall (catalog azure.firewall, Security)'],
    vault:['vault service: azure.key-vault (catalog azure.key-vault, Security)'],
    drawn:['drawn icon: entra:entra-id (catalog entra.entra-id, Identity)']
  })
  assert.deepEqual(Object.fromEntries(selectView(graph,'network').reasons),{
    lb:['lb icon: azure:load-balancers (catalog azure.load-balancer, Network)'],
    gateway:['gateway service: azure.application-gateway (catalog azure.application-gateway, Gateway)']
  })
  // The same icon evidence is all a plain D2 file has.
  const plain=await graphOf('kv: Secrets {icon: azure:key-vaults}\napp: Site {icon: azure:app-services}\napp -> kv')
  const result=selectView(plain,'security')
  assert.deepEqual(Object.fromEntries(result.reasons),{kv:['kv icon: azure:key-vaults (catalog azure.key-vault, Security)']})
  assert.match(result.notice,/only catalog evidence/)
  // If two profiles ever share an icon, it must not be used to pick between different roles.
  const byIcon=Map.groupBy(services,s=>s.icon)
  for(const [icon,entries] of byIcon)if(new Set(entries.map(s=>s.role)).size>1){
    const shared=await graphOf(`x: {icon: ${icon}}`)
    for(const view of ['network','security'])assert.equal(selectView(shared,view).included.size,0,icon)
  }
})

test('network boundaries are declared, not inferred from names',async()=>{
  const graph=await graphOf(`a: "Hub" {boundary: "Virtual Network"; x}
b: "Spoke" {boundary: SUBNET; x}
c: "Landing zone" {boundary: subscription; address-space: "10.1.0.0/16"; x}
d: "Network team" {boundary: network-team; x}
e: "vnet" {boundary: subscription; x}
network: "subnet" {x}
a.x -> b.x: peer {connectivity: peering}
c.x -> d.x`,'azweave')
  assert.ok(networkBoundaries.includes('vnet'))
  assert.deepEqual(Object.fromEntries(selectView(graph,'network').reasons),{
    a:['a boundary: Virtual Network'],'a.x':['(a.x -> b.x)[0] connectivity: peering'],
    b:['b boundary: SUBNET'],'b.x':['(a.x -> b.x)[0] connectivity: peering'],
    c:['c address-space: 10.1.0.0/16']
  })
})

test('connection evidence follows the exact edge, including reversed and repeated ones',async()=>{
  const graph=await graphOf(`a -> b: plain
a -> b: signed {authentication: token}
c <- a: reply {authentication: certificate}
b -- d: {protocol: AMQP; connectivity: private-endpoint}`,'azweave')
  assert.deepEqual(Object.fromEntries(selectView(graph,'security').reasons),{
    a:['(a -> b)[1] authentication: token','(c <- a)[0] authentication: certificate'],
    b:['(a -> b)[1] authentication: token'],
    c:['(c <- a)[0] authentication: certificate']
  })
  assert.deepEqual(Object.fromEntries(selectView(graph,'network').reasons),{
    b:['(b -- d)[0] connectivity: private-endpoint','(b -- d)[0] protocol: AMQP'],
    d:['(b -- d)[0] connectivity: private-endpoint','(b -- d)[0] protocol: AMQP']
  })
  // A declared connection that D2 did not draw is not evidence.
  const missing={...graph,edges:graph.edges.filter(e=>e.id!=='(c <- a)[0]')}
  assert.equal(selectView(missing,'security').reasons.has('c'),false)
})

test('Security shows declared data classifications and encryption on their exact connections',async()=>{
  const graph=await graphOf(`# azweave: 0.2
a -> b: confidential
a -> b: Read {data: confidential}
c <- b: Write {encryption: "TLS 1.2"}
c -> d: "TLS 1.2"`,'azweave')
  const data='(a -> b)[1] data: confidential',encryption='(c <- b)[0] encryption: TLS 1.2'
  assert.deepEqual(Object.fromEntries(selectView(graph,'security').reasons),{
    a:[data],b:[data,encryption],c:[encryption]
  })
  assert.equal(selectView(graph,'network').included.size,0)
})

test('removing a service leaves no stale IDs in any view, and Full shows what remains',async()=>{
  const graph=await graphOf(design,'azweave')
  const edited=await graphOf(design.split('\n').filter(line=>!/worker|zone\.db|db:/.test(line)).join('\n'),'azweave')
  const remaining=['user','zone','zone.api','note']
  assert.deepEqual([...edited.nodes.keys()],remaining)
  const stale=['worker','zone.db','zone.api']
  for(const view of views){
    assert.ok(stale.every(id=>selectView(graph,view,stale).included.has(id)))
    const result=selectView(edited,view,stale)
    const {visible,links,representative}=visibleGraph(edited,new Set([...result.collapsed,...stale]),result.included)
    for(const ids of [result.included,result.reasons.keys(),result.collapsed,visible.keys(),representative.keys(),
      links.flatMap(l=>[l.src,l.dst])])for(const id of ids)assert.ok(edited.nodes.has(id),`${view}: ${id}`)
    for(const reason of result.reasons.values())assert.doesNotMatch(reason.join(),/worker|zone\.db|\bdb\b/)
  }
  assert.deepEqual([...project(edited,'full').visible.keys()],remaining)
  // The store's evidence went with it: only the declared identity keeps the API in Security.
  assert.deepEqual(Object.fromEntries(selectView(edited,'security').reasons),
    {zone:['zone contains zone.api'],'zone.api':['zone.api identity: system-assigned']})
})
