import test,{after} from 'node:test'
import assert from 'node:assert/strict'
import {runD2,disposeD2} from '../src/core/d2-engine.mjs'
import {visibleGraph,projectionSource} from '../src/core/visibility.mjs'
import {selectView} from '../src/core/architecture-views.mjs'
import {collisions,improveRoutes,pathPoints,placeCaptions} from '../src/core/collisions.mjs'

test('curve subdivision retains crossings at internal vertices and ignores tangencies',()=>{
  function path(id,d){
    const pts=pathPoints(d)
    return {id,parts:pts.slice(1).map((p,i)=>[pts[i],p])}
  }
  const curve=path('curve','M0 0 C0 100 100 100 100 0')
  for(const d of ['M50 0 L50 100','M50 0 L50 75 L50 100'])
    assert.deepEqual(collisions([curve,path('line',d)],[],[]),[{kind:'Crossing',ids:['curve','line']}])
  assert.deepEqual(collisions([curve,path('line','M0 75 L100 75')],[],[]),[])
  assert.equal(pathPoints('M0 0 Q10 10 20 0'),null)
  assert.deepEqual(pathPoints('M0 0 L1000 0 S1004 0 1004 4').at(-1),{x:1004,y:4})
})

test('crowded captions move clear of obstacles or stay put if constrained',()=>{
  const paths=['first','second'].map(id=>({id,masked:true,parts:[[{x:10,y:100},{x:300,y:100}]]}))
  const labels=paths.map(({id})=>({id,x:125,y:90,width:60,height:20,caption:true}))
  const bounds={x:0,y:0,width:320,height:200}
  const nodes=[{id:'box',x:100,y:60,width:100,height:25}]
  const result=placeCaptions(paths,labels,nodes,bounds)
  assert.equal(result.moved.size,2)
  assert.deepEqual(collisions(paths,result.labels,nodes).map(i=>i.kind),['Shared route'])
  assert.equal(placeCaptions(paths,labels,nodes,{...bounds,height:10}).moved.size,0)
})

after(disposeD2)
async function graphOf(text,sourceFormat='d2'){
  const {shapes,edges,model}=await runD2({text:'# @layout elk\n'+text,sourceFormat,check:true})
  return {nodes:new Map(shapes.map(s=>[s.id,s])),edges,model}
}
test('nested folding preserves direct group links, directions, counts and all edge IDs',async()=>{
  const graph=await graphOf(`outer: { "east.zone": {a; b; a -> b: internal} }
outer."east.zone".a -> client: first
outer."east.zone".b -> client: second
outer."east.zone".b <- client: reply
outer -> client: direct`)
  const nested='outer."east.zone"'
  const closed=new Set([nested,'outer'])
  const summary=visibleGraph(graph,closed)
  assert.equal(summary.visible.size,2)
  assert.equal(summary.visible.get('outer').leaves,2)
  assert.equal(summary.visible.get('outer').internal.length,1)
  assert.deepEqual(summary.links.map(l=>[l.src,l.dst,l.originals.length]),[['outer','client',2],['client','outer',1],['outer','client',1]])
  const all=[...summary.links.flatMap(l=>l.originals),...summary.visible.get('outer').internal]
  assert.deepEqual(all.map(e=>e.id).sort(),graph.edges.map(e=>e.id).sort())
  const compiled=await graphOf(projectionSource(summary).text)
  assert.equal(compiled.nodes.size,2)
  assert.equal(compiled.edges.length,3)
  closed.delete('outer')
  assert.equal(visibleGraph(graph,closed).visible.get(nested).folded,true)
  assert.equal(visibleGraph(graph).visible.size,graph.nodes.size)
})

test('folds use scoped IDs and resolve a hidden selection to the outermost visible group',async()=>{
  const graph=await graphOf(`east: {"a.b": Apps { api; db }}
west: {"a.b": Apps { api; db }}`, 'azweave')
  const child='east."a.b"',leaf=child+'.api',other='west."a.b".api'
  const before=structuredClone(graph)
  const closed=new Set([child,'east'])
  const outer=visibleGraph(graph,closed)
  assert.deepEqual(outer.ancestors.get(leaf),['east',child])
  assert.equal(outer.representative.get(leaf),'east')
  assert.equal(outer.representative.get(other),other)
  closed.delete('east')
  const inner=visibleGraph(graph,closed)
  assert.equal(inner.representative.get(leaf),child)
  assert.equal(inner.visible.get(child).leaves,2)
  assert.equal(inner.visible.get('west."a.b"').folded,false)
  closed.clear()
  assert.deepEqual([...visibleGraph(graph,closed).visible.keys()],[...graph.nodes.keys()])
  assert.deepEqual(graph,before)
})

test('views rely on declared and catalog evidence, never bridge filtered nodes',async()=>{
  const graph=await graphOf(`zone: {boundary: vnet; api: API {service: azure.app-service; identity: system-assigned}; db: Store {service: azure.sql-database}}
zone.api -> zone.db: Write {authentication: managed-identity; protocol: TDS}
zone.api -> worker -> zone.db
worker: "secure network identity"`, 'azweave')
  for(const view of ['network','security']){
    const {included}=selectView(graph,view)
    assert.deepEqual([...included].sort(),['zone','zone.api','zone.db'])
    const filtered=visibleGraph(graph,new Set(),included)
    assert.equal(filtered.links.length,1)
    assert.equal(filtered.omitted,2)
    assert.equal(filtered.links[0].originals[0].label,'Write')
    const projected=await graphOf(projectionSource(filtered).text)
    assert.equal(projected.edges.length,1)
  }
  assert.deepEqual([...selectView(graph,'executive').collapsed],['zone'])
  assert.equal(selectView(graph,'logical').included.size,4)
  assert.equal(selectView({...graph,model:null},'security').included.size,0)
})

test('detects line crossings and caption intrusions, ignoring shared tips',()=>{
  const paths=[{id:'e',parts:[[{x:0,y:0},{x:100,y:0}]]},
    {id:'f',parts:[[{x:50,y:-50},{x:50,y:50}]]},
    {id:'g',parts:[[{x:100,y:0},{x:110,y:10}]]}]
  const labels=[{id:'a',x:20,y:1,width:10,height:12}]
  assert.deepEqual(collisions(paths,labels,[]),[
    {kind:'Line near label',ids:['e','a']},{kind:'Crossing',ids:['e','f']}])
})

test('routing removes an avoidable crossing while retaining port tips and labels',()=>{
  const a={x:10,y:100},b={x:300,y:100}
  const paths=[{id:'a',src:'left',dst:'right',parts:[[a,b]]},
    {id:'b',src:'top',dst:'bottom',parts:[[{x:150,y:60},{x:150,y:140}]]}]
  const labels=[{id:'title',x:90,y:10,width:80,height:30}]
  const bounds={x:0,y:0,width:320,height:200}
  const routes=improveRoutes(paths,labels,[],bounds)
  const parts=routes.get('a')
  assert.deepEqual(parts[0][0],a)
  assert.deepEqual(parts.at(-1)[1],b)
  assert.equal(collisions([{...paths[0],parts},paths[1]],labels,[]).length,0)
  assert.deepEqual(routes,improveRoutes(paths,labels,[],bounds))
  assert.equal(improveRoutes(paths,labels,[],{...bounds,height:10}).size,0)
})
