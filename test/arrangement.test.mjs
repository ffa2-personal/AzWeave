import test,{after} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {runD2,disposeD2} from '../src/core/d2-engine.mjs'
import {pin,pins} from '../src/core/d2-source.mjs'
import {preview} from '../src/server/preview.mjs'
import {largeDiagram} from '../scripts/browser-large-edits.mjs'
import {inspect,inspectTopology} from '../src/core/inspect.mjs'
import {previewVisual} from '../src/core/visual-edits.mjs'
import {carry} from '../src/core/renames.mjs'
import {mortgageFlow} from '../src/core/flowchart.mjs'

after(disposeD2)
// The positions Studio writes after a drag: every shape that is not a group.
const pinAll=(text,result,shift={})=>pin(text,Object.fromEntries(result.shapes
  .filter(s=>!result.shapes.some(o=>o.id.startsWith(s.id+'.')))
  .map(s=>[s.id,[Math.round(s.pos.x+(shift[s.id]?.[0]||0)),Math.round(s.pos.y+(shift[s.id]?.[1]||0))]])))
const drawing=({svg,shapes,edges,routing})=>({svg,shapes,edges,routing})
// Every connector's path as drawn.
const paths=({svg})=>[...svg.matchAll(/<path d="([^"]+)"[^>]*class="connection /g)].map(m=>m[1])
const note='markdown_block: |md\n  ## Business objective\n|'
const add=(text,lines,positions={})=>pin(text.replace(/\n# @azweave /,`\n${lines}\n# @azweave `),{...pins(text),...positions})
const box=(result,id)=>{
  const s=result.shapes.find(s=>s.id===id)
  return [s.pos,s.width,s.height]
}

for(const format of ['azweave','d2']){
  test(`a move on an arranged ${format} TALA diagram draws exactly what TALA would, without arranging again`,async()=>{
    const text=largeDiagram(format==='azweave',2,5)
    const arranged=await runD2({text,sourceFormat:format,arrangement:true})
    assert.equal(arranged.layout,'tala')
    assert.equal(arranged.arrangement.reused,undefined)
    const moved=pinAll(text,arranged,{'zone1.s2':[40,60]})
    const fresh=await runD2({text:moved,sourceFormat:format})
    const kept=await runD2({text:moved,sourceFormat:format,arrangement:true,candidates:[arranged.arrangement]})
    assert.equal(kept.arrangement.reused,true)
    assert.equal(kept.layout,'tala')
    assert.deepEqual(drawing(kept),drawing(fresh))
    // A second move is drawn on the arrangement the first one kept.
    const again=pinAll(moved,kept,{'zone0.s0':[-30,0]})
    const second=await runD2({text:again,sourceFormat:format,arrangement:true,candidates:[kept.arrangement]})
    assert.equal(second.arrangement.reused,true)
    assert.deepEqual(drawing(second),drawing(await runD2({text:again,sourceFormat:format})))
  })

  test(`a note added to a pinned ${format} TALA diagram keeps every other shape as it was`,async()=>{
    const text=largeDiagram(format==='azweave',2,5)
    const arranged=await runD2({text,sourceFormat:format,arrangement:true})
    const moved=pinAll(text,arranged)
    const before=await runD2({text:moved,sourceFormat:format,arrangement:true,candidates:[arranged.arrangement]})
    const right=Math.max(...before.shapes.map(s=>s.pos.x+s.width))+64
    const added=pin(moved.replace(/\n# @azweave /,`\n${note}\n# @azweave `),{...pins(moved),markdown_block:[right,0]})
    const result=await runD2({text:added,sourceFormat:format,arrangement:true,candidates:[before.arrangement]})
    assert.equal(result.arrangement.reused,true)
    const block=result.shapes.find(s=>s.id==='markdown_block')
    assert.deepEqual([block.pos.x,block.pos.y],[right,0])
    // TALA's sizes and the groups it drew are kept: ELK would make each service taller.
    for(const s of before.shapes){
      const now=result.shapes.find(o=>o.id===s.id)
      assert.deepEqual([now.pos,now.width,now.height],[s.pos,s.width,s.height],s.id)
    }
    assert.deepEqual(paths(result),paths(before))
  })
}

test('an edit that a kept arrangement cannot show is arranged again',async()=>{
  const text=largeDiagram(false,2,4)
  const arranged=await runD2({text,arrangement:true})
  const moved=pinAll(text,arranged)
  const candidates=[arranged.arrangement]
  const reused=async source=>(await runD2({text:source,arrangement:true,candidates})).arrangement.reused??false
  assert.equal(await reused(moved),true)
  // Another diagram never borrows the arrangement of this one.
  assert.equal(await reused('direction: right\na: Web {icon: "azure:app-services"}\nb: Data {icon: "azure:sql-database"}\na -> b\n'),false)
  assert.equal(await reused(text.replace(/Service/g,'Component')),false)
  // A new direction arranges the diagram again.
  assert.equal(await reused(text.replace('direction: right','direction: down')),false)
  // A new page that starts empty has never been arranged.
  assert.equal(await reused(moved.replace(/\n# @azweave /,'\nlayers: {detail: {x -> y}}\n# @azweave ')),false)
  // Another layout engine has nothing to keep.
  assert.equal((await runD2({text:'# @layout elk\n'+moved,arrangement:true,candidates})).arrangement,undefined)
})

for(const format of ['azweave','d2']){
  test(`a service dropped on a pinned ${format} TALA diagram takes TALA's size, and nothing else moves`,async()=>{
    const semantic=format==='azweave',icon=semantic?'service: azure.cosmos-db':'icon: "azure:azure-cosmos-db"'
    const text=largeDiagram(semantic,2,4)
    const arranged=await runD2({text,sourceFormat:format,arrangement:true})
    const moved=pinAll(text,arranged)
    const before=await runD2({text:moved,sourceFormat:format,arrangement:true,candidates:[arranged.arrangement]})
    const right=Math.max(...arranged.shapes.map(s=>s.pos.x+s.width))+48
    // The palette adds an image; Insert and the catalog add a service, sized
    // or not; a drop inside a group adds to that group.
    for(const [id,line] of [['svc',`svc: "Azure Cosmos DB" {shape: image; ${icon}; width: 64; height: 64}`],
      ['cosmos',`cosmos: "Azure Cosmos DB" {${icon}}`],['sized',`sized: "Azure Cosmos DB" {${icon}; width: 162; height: 78}`],
      ['zone1.svc',`zone1.svc: "Azure Cosmos DB" {shape: image; ${icon}; width: 64; height: 64}`]]){
      const at=id==='zone1.svc'?box(arranged,'zone1.s3')[0]:{x:right,y:0}
      const added=add(moved,line,{[id]:[at.x,at.y+(id==='zone1.svc'?120:0)]})
      const result=await runD2({text:added,sourceFormat:format,arrangement:true,candidates:[before.arrangement]})
      assert.equal(result.arrangement.reused,true,id)
      // The new service is as large as TALA would draw it, its label below.
      const fresh=await runD2({text:added,sourceFormat:format})
      assert.deepEqual(box(result,id),box(fresh,id),id)
      assert.equal(result.arrangement.shapes[id].labelPosition,'OUTSIDE_BOTTOM_CENTER',id)
      // TALA would draw the groups again; Studio keeps them as shown.
      for(const s of before.shapes)if(s.id!=='zone1'||id!=='zone1.svc')assert.deepEqual(box(result,s.id),box(before,s.id),`${id}: ${s.id}`)
      assert.deepEqual(paths(result),paths(before),id)
      if(id==='zone1.svc'){
        const zone=result.shapes.find(s=>s.id==='zone1'),svc=result.shapes.find(s=>s.id===id)
        assert.ok(zone.pos.y+zone.height>=svc.pos.y+svc.height+32,'zone1 grows around the new service')
      }
    }
  })

  test(`a connection drawn on a pinned ${format} TALA diagram is routed without arranging again`,async()=>{
    const semantic=format==='azweave'
    const text=largeDiagram(semantic,2,4)
    const arranged=await runD2({text,sourceFormat:format,arrangement:true})
    const moved=pinAll(text,arranged)
    const before=await runD2({text:moved,sourceFormat:format,arrangement:true,candidates:[arranged.arrangement]})
    const connected=add(moved,'zone0.s0 -> zone1.s3: Sync')
    const result=await runD2({text:connected,sourceFormat:format,arrangement:true,candidates:[before.arrangement]})
    assert.equal(result.arrangement.reused,true)
    // Every shape and connector stays as shown, and one path is added. TALA
    // would draw the groups and place some labels again.
    assert.deepEqual(result.shapes.map(s=>box(result,s.id)),before.shapes.map(s=>box(before,s.id)))
    const added=[...paths(result)]
    for(const path of paths(before))added.splice(added.indexOf(path)>>>0,1)
    assert.equal(added.length,1)
    assert.equal(paths(result).length,paths(before).length+1)
    assert.ok(result.edges.some(e=>e.src==='zone0.s0'&&e.dst==='zone1.s3'&&e.label==='Sync'))
    // A service added beside the drawing, then connected, keeps its size.
    const right=Math.max(...result.shapes.map(s=>s.pos.x+s.width))+48
    const dropped=add(connected,`cosmos: Cosmos {${semantic?'service: azure.cosmos-db':'icon: "azure:azure-cosmos-db"'}}`,{cosmos:[right,0]})
    const first=await runD2({text:dropped,sourceFormat:format,arrangement:true,candidates:[result.arrangement]})
    const linked=add(dropped,'zone1.s3 -> cosmos: Writes')
    const second=await runD2({text:linked,sourceFormat:format,arrangement:true,candidates:[first.arrangement]})
    assert.equal(second.arrangement.reused,true)
    assert.deepEqual(second.shapes.map(s=>[s.id,s.pos,s.width,s.height]),first.shapes.map(s=>[s.id,s.pos,s.width,s.height]))
  })
}

// The shapes that are not groups, with their boxes.
const leaves=result=>result.shapes.filter(s=>!result.shapes.some(o=>o.id.startsWith(s.id+'.'))).map(s=>[s.id,...box(result,s.id)])
const others=(result,id)=>leaves(result).filter(([other])=>other!==id)
for(const format of ['azweave','d2']){
  test(`a resize on a pinned ${format} TALA diagram takes TALA's size, keeps its place and moves nothing else`,async()=>{
    const text=largeDiagram(format==='azweave',2,4)
    const arranged=await runD2({text,sourceFormat:format,arrangement:true})
    const moved=pinAll(text,arranged)
    const before=await runD2({text:moved,sourceFormat:format,arrangement:true,candidates:[arranged.arrangement]})
    let shown=before,current=moved
    // Both sides, then the width alone, whose height TALA works out, then the automatic size again.
    for(const action of [{width:240,height:120},{width:260},{op:'reset'}]){
      const step=JSON.stringify(action)
      const draft=await previewVisual({text:current,format},{kind:'size',id:'zone0.s1',action})
      const result=await runD2({text:draft.text,sourceFormat:format,arrangement:true,candidates:[shown.arrangement]})
      assert.equal(result.arrangement.reused,true,step)
      const [pos,width,height]=box(result,'zone0.s1')
      assert.deepEqual([width,height],box(await runD2({text:draft.text,sourceFormat:format}),'zone0.s1').slice(1),step)
      assert.deepEqual(pos,box(before,'zone0.s1')[0],step)
      // The size Studio reports is the size drawn.
      assert.deepEqual(draft.size,{width,height},step)
      if(action.width)assert.equal(width,action.width,step)
      if(action.height)assert.equal(height,action.height,step)
      // Other shapes stay as shown, even where the resized one now overlaps them.
      assert.deepEqual(others(result,'zone0.s1'),others(before,'zone0.s1'),step)
      const zone=result.shapes.find(s=>s.id==='zone0')
      assert.ok(zone.pos.x+zone.width>=pos.x+width+32&&zone.pos.y+zone.height>=pos.y+height+32,`${step}: zone0 fits the service`)
      shown=result
      current=draft.text
    }
  })

  test(`a relabelled service on a pinned ${format} TALA diagram takes TALA's size and moves nothing else`,async()=>{
    const text=largeDiagram(format==='azweave',2,4)
    const arranged=await runD2({text,sourceFormat:format,arrangement:true})
    const moved=pinAll(text,arranged)
    const before=await runD2({text:moved,sourceFormat:format,arrangement:true,candidates:[arranged.arrangement]})
    for(const label of ['A much longer name for this service','Fn','"Two\\nlines"']){
      const relabelled=moved.replace('Service 1.2',label)
      const result=await runD2({text:relabelled,sourceFormat:format,arrangement:true,candidates:[before.arrangement]})
      assert.equal(result.arrangement.reused,true,label)
      assert.deepEqual(box(result,'zone0.s1').slice(1),box(await runD2({text:relabelled,sourceFormat:format}),'zone0.s1').slice(1),label)
      assert.deepEqual(box(result,'zone0.s1')[0],box(before,'zone0.s1')[0],label)
      assert.deepEqual(others(result,'zone0.s1'),others(before,'zone0.s1'),label)
      assert.match(result.arrangement.shapes['zone0.s1'].labelPosition,/^OUTSIDE_/,label)
    }
  })

  test(`a renamed ID on a pinned ${format} TALA diagram keeps its shape and connectors`,async()=>{
    const text=largeDiagram(format==='azweave',2,4)
    const arranged=await runD2({text,sourceFormat:format,arrangement:true})
    const moved=pinAll(text,arranged)
    const before=await runD2({text:moved,sourceFormat:format,arrangement:true,candidates:[arranged.arrangement]})
    // rename_node moves the key, its children, connections and positions.
    for(const [id,to] of [['zone0.s1','orders'],['zone1','data']]){
      const {text:renamed}=await runD2({text:moved,sourceFormat:format,move:{ids:[id],rename:to}})
      const result=await runD2({text:renamed,sourceFormat:format,arrangement:true,candidates:[before.arrangement]})
      assert.equal(result.arrangement.reused,true,id)
      const rename=old=>carry([{from:id,to:id.slice(0,id.lastIndexOf('.')+1)+to}],old)
      assert.deepEqual(result.shapes.map(s=>[s.id,...box(result,s.id)]),before.shapes.map(s=>[rename(s.id),...box(before,s.id)]),id)
      assert.deepEqual(paths(result),paths(before),id)
    }
  })

  test(`a move into another group on a pinned ${format} TALA diagram keeps every shape's box`,async()=>{
    // Keys must differ from those already in the target group.
    const {text}=await runD2({text:largeDiagram(format==='azweave',3,4),sourceFormat:format,move:{ids:['zone0.s1'],rename:'orders'}})
    const arranged=await runD2({text,sourceFormat:format,arrangement:true})
    const moved=pinAll(text,arranged)
    const before=await runD2({text:moved,sourceFormat:format,arrangement:true,candidates:[arranged.arrangement]})
    // Into another group, out of any group, and a whole group into another.
    for(const [id,target] of [['zone0.orders','zone1'],['zone0.orders',undefined],['zone2','zone1']]){
      const step=`${id} → ${target??'canvas'}`
      // Studio's group dialog places a moved service just below the target group.
      const group=before.shapes.find(s=>s.id===target)
      const place=group&&!before.shapes.some(s=>s.id.startsWith(id+'.'))?{[id]:[group.pos.x+40,group.pos.y+group.height+60]}:{}
      const {text:regrouped,nodeMoves}=await runD2({text:pin(moved,{...pins(moved),...place}),sourceFormat:format,move:{ids:[id],target}})
      const result=await runD2({text:regrouped,sourceFormat:format,arrangement:true,candidates:[before.arrangement]})
      assert.equal(result.arrangement.reused,true,step)
      const to=old=>nodeMoves.find(move=>move.from===old)?.to??old
      // Every leaf keeps TALA's box, and the one placed by the dialog takes its new place.
      for(const [old,pos,width,height] of leaves(before)){
        const [now,...drawn]=leaves(result).find(([key])=>key===to(old))
        assert.deepEqual(drawn,[place[old]?{x:place[old][0],y:place[old][1]}:pos,width,height],`${step}: ${now}`)
      }
      // Every group fits what it now holds.
      for(const s of result.shapes){
        const inside=result.shapes.filter(o=>o.id.startsWith(s.id+'.'))
        for(const o of inside)assert.ok(o.pos.x>=s.pos.x&&o.pos.y>=s.pos.y&&o.pos.x+o.width<=s.pos.x+s.width&&
          o.pos.y+o.height<=s.pos.y+s.height,`${step}: ${s.id} holds ${o.id}`)
      }
    }
  })
}

for(const format of ['azweave','d2']){
  test(`edits that TALA used to size keep the arrangement of a ${format} TALA diagram`,async()=>{
    const text=largeDiagram(format==='azweave',2,4)+'customer: Customer {shape: person}\ncustomer -> zone0.s0: HTTPS\n'
    const arranged=await runD2({text,sourceFormat:format,arrangement:true})
    const moved=pinAll(text,arranged)
    const before=await runD2({text:moved,sourceFormat:format,arrangement:true,candidates:[arranged.arrangement]})
    const service=format==='azweave'?'extra: Extra {service: azure.key-vault}':'extra: Extra {icon: "azure:key-vaults"}'
    const cases=[
      ['a relabelled person','customer',moved.replace('Customer {','Customer of the bank {')],
      ['a new icon','zone0.s1',format==='azweave'?moved.replace('service: azure.functions','service: azure.key-vault'):moved.replace('icon: "azure:function-apps"','icon: "azure:key-vaults"')],
      ['a service added with a connection','extra',add(moved,service+'\nextra -> zone0.s0',{extra:[0,-200]})]
    ]
    for(const [step,id,source] of cases){
      const result=await runD2({text:source,sourceFormat:format,arrangement:true,candidates:[before.arrangement]})
      assert.equal(result.arrangement.reused,true,step)
      // It takes the size a new TALA layout gives it, where it was or where it is pinned.
      const fresh=await runD2({text:source,sourceFormat:format})
      assert.deepEqual(box(result,id).slice(1),box(fresh,id).slice(1),step)
      assert.deepEqual(box(result,id)[0],pins(source)[id]?{x:pins(source)[id][0],y:pins(source)[id][1]}:box(before,id)[0],step)
      assert.deepEqual(others(result,id),others(before,id),step)
    }
  })

  test(`Code edits on an unpinned ${format} TALA diagram keep the arrangement it showed`,async()=>{
    const text=largeDiagram(format==='azweave',2,4)
    const shown=await runD2({text,sourceFormat:format,arrangement:true})
    const service=(id,kind)=>format==='azweave'?`${id}: New ${id} {service: azure.${kind}}`:`${id}: New ${id} {icon: "azure:${kind}s"}`
    // Every shape already drawn stays where TALA put it, and nothing is pinned.
    const relabelled=text.replace('Service 1.2','Orders API')
    const first=await runD2({text:relabelled,sourceFormat:format,arrangement:true,candidates:[shown.arrangement]})
    assert.equal(first.arrangement.reused,true)
    assert.deepEqual(others(first,'zone0.s1'),others(shown,'zone0.s1'))
    assert.deepEqual(box(first,'zone0.s1')[0],box(shown,'zone0.s1')[0])
    // New services go below the group they join, or to the right of the drawing, and new groups fit them.
    const grown=relabelled.replace(/^zone1: Zone 2 \{\n/m,m=>m+'  '+service('cache','key-vault')+'\n  cache -> s0\n')+
      service('edge','key-vault')+'\nedge -> zone0.s0\nzone9: New zone {\n  '+service('a','key-vault')+'\n  '+service('b','key-vault')+'\n  a -> b\n}\n'
    const second=await runD2({text:grown,sourceFormat:format,arrangement:true,candidates:[first.arrangement]})
    assert.equal(second.arrangement.reused,true)
    const at=id=>second.shapes.find(s=>s.id===id),end=s=>[s.pos.x+s.width,s.pos.y+s.height]
    for(const [id] of others(first,'-'))assert.deepEqual(box(second,id),box(first,id),id)
    const zone=first.shapes.filter(s=>s.id.startsWith('zone1.'))
    assert.ok(at('zone1.cache').pos.y>=Math.max(...zone.map(s=>end(s)[1])),'below the members of zone1')
    const right=Math.max(...first.shapes.map(s=>end(s)[0]))
    for(const id of ['edge','zone9'])assert.ok(at(id).pos.x>right,`${id} is right of the drawing`)
    for(const s of second.shapes)for(const o of second.shapes.filter(o=>o.id.startsWith(s.id+'.')))
      assert.ok(o.pos.x>=s.pos.x&&o.pos.y>=s.pos.y&&end(o)[0]<=end(s)[0]&&end(o)[1]<=end(s)[1],`${s.id} holds ${o.id}`)
    const fresh=await runD2({text:grown,sourceFormat:format})
    for(const id of ['zone1.cache','edge','zone9.a'])assert.deepEqual(box(second,id).slice(1),box(fresh,id).slice(1),id)
    // New connectors reach their shapes. Where the engine routes, the others keep the paths TALA drew.
    connected(second,'new services')
    if(format==='d2')for(const path of paths(first))assert.ok(paths(second).includes(path),'a connector between unchanged shapes keeps its path')
    // The next edit keeps the new services where they were placed, and the source has no positions.
    const third=await runD2({text:grown.replace('Service 2.2','Gateway'),sourceFormat:format,arrangement:true,candidates:[second.arrangement]})
    assert.equal(third.arrangement.reused,true)
    for(const id of ['zone1.cache','edge','zone9.a','zone9'])assert.deepEqual(box(third,id),box(second,id),id)
    connected(third,'the next edit')
    assert.deepEqual(pins(grown),{})
  })
}

test("Studio's check of a new service reads a pinned TALA diagram without TALA",async()=>{
  const text=largeDiagram(false,2,4)
  const moved=pinAll(text,await runD2({text}))
  const added=add(moved,'cosmos: Cosmos {icon: "azure:azure-cosmos-db"}',{cosmos:[900,0]})
  const quick=await inspectTopology(added,{format:'d2'}),full=await inspect(added,{format:'d2'})
  assert.equal(quick.layout,'elk')
  assert.equal(full.layout,'tala')
  const topology=r=>[r.shapes.map(s=>[s.id,s.icon]),r.edges.map(e=>[e.src,e.dst,e.label])]
  assert.deepEqual(topology(quick),topology(full))
})

test('a group fits its contents again when a shape inside it is removed',async()=>{
  const text=largeDiagram(false,2,4)
  const arranged=await runD2({text,arrangement:true})
  const moved=pinAll(text,arranged)
  const removed=moved.replace(/^ {2}s3: .*\n/m,'').replace(/^ {2}s2 -> s3: Call\n/m,'')
  const result=await runD2({text:removed,arrangement:true,candidates:[arranged.arrangement]})
  assert.equal(result.arrangement.reused,true)
  const box=id=>result.shapes.find(s=>s.id===id)
  const inside=result.shapes.filter(s=>s.id.startsWith('zone0.'))
  assert.equal(box('zone0').pos.x+box('zone0').width,Math.max(...inside.map(s=>s.pos.x+s.width))+32,'zone0 shrinks to its contents')
  const zone1=arranged.shapes.find(s=>s.id==='zone1')
  assert.deepEqual([box('zone1').pos,box('zone1').width],[zone1.pos,zone1.width],'zone1 is unchanged')
  // The next edit draws zone0 as it was fitted.
  const next=await runD2({text:removed.replace('Service 2.1','Gateway'),arrangement:true,candidates:[result.arrangement]})
  assert.equal(next.arrangement.reused,true)
  const later=next.shapes.find(s=>s.id==='zone0')
  assert.deepEqual([later.pos,later.width,later.height],[box('zone0').pos,box('zone0').width,box('zone0').height])
})

test('Studio draws a move from the arrangement it showed, and the editor never receives it',async t=>{
  const cache=fs.mkdtempSync(join(tmpdir(),'azweave-tala-'))
  t.after(()=>fs.rmSync(cache,{recursive:true,force:true}))
  // The stored drawings, newest first, with the arrangement each was made from.
  const stored=()=>fs.readdirSync(cache).map(name=>join(cache,name)).sort((a,b)=>fs.statSync(b).mtimeMs-fs.statSync(a).mtimeMs)
    .map(file=>JSON.parse(fs.readFileSync(file,'utf8')))
  const text=largeDiagram(true,2,5)
  const shown=await preview({text,sourceFormat:'azweave',wait:true},{cache})
  assert.equal(shown.layout,'tala')
  assert.equal(shown.arrangement,undefined)
  assert.equal(stored()[0].arrangement.reused,undefined)
  const moved=pinAll(text,shown,{'zone0.s1':[20,20]})
  // The kept arrangement answers in time, with no stand-in.
  const result=await preview({text:moved,sourceFormat:'azweave'},{cache,draw:()=>assert.fail('drew a stand-in')})
  assert.equal(result.layout,'tala')
  assert.equal(result.pending,undefined)
  assert.equal(result.arrangement,undefined)
  assert.equal(stored()[0].arrangement.reused,true)
  assert.deepEqual(drawing(result),drawing(await runD2({text:moved,sourceFormat:'azweave'})))
  // After a restart the stored drawing brings its arrangement back for the next move.
  const restarted=await import('../src/server/preview.mjs?arrangement')
  assert.deepEqual(await restarted.preview({text:moved,sourceFormat:'azweave'},{timeout:1,cache}),JSON.parse(JSON.stringify(result)))
  const again=pinAll(moved,result,{'zone1.s1':[0,40]})
  // The restarted engine starts cold, which can take seconds while other tests run.
  const next=await restarted.preview({text:again,sourceFormat:'azweave'},{cache,timeout:20000,draw:()=>assert.fail('drew a stand-in')})
  assert.equal(next.pending,undefined)
  assert.equal(stored()[0].arrangement.reused,true)
  assert.equal(stored().length,3)
})

test('tables moved one after another are drawn as TALA would draw them, each connector at its row',async()=>{
  const text='# @routing clear\ndirection: right\napi: API\norders: {\n  shape: sql-table\n  id: int {constraint: primary-key}\n  customer: int {constraint: foreign-key}\n}\n'+
    'customers: {\n  shape: sql-table\n  id: int {constraint: primary-key}\n  name: text\n}\norders.customer -> customers.id\napi -> orders\n'
  let source=text,shown=await runD2({text,arrangement:true})
  for(const shift of [{orders:[30,80]},{orders:[-60,40],customers:[20,-90]},{orders:[15,15],customers:[15,15],api:[15,15]}]){
    source=pinAll(source,shown,shift)
    const kept=await runD2({text:source,arrangement:true,candidates:[shown.arrangement]})
    assert.equal(kept.arrangement.reused,true)
    assert.deepEqual(drawing(kept),drawing(await runD2({text:source})))
    assert.equal(kept.edges.find(e=>e.src==='orders'&&e.dst==='customers').srcMember,'customer')
    shown=kept
  }
})

// Edits one after another, each drawn on the arrangement shown before it.
async function edits(text,sourceFormat,steps,each){
  let shown=await runD2({text,sourceFormat,arrangement:true,boardDetails:'inventory'})
  assert.equal(shown.layout,'tala')
  for(const [name,edit] of steps){
    const next=edit(text)
    assert.notEqual(next,text,name)
    const kept=await runD2({text:next,sourceFormat,arrangement:true,boardDetails:'inventory',candidates:[shown.arrangement]})
    await each(name,kept,shown,next)
    text=next
    shown=kept
  }
}
const whole=({svg,shapes,edges,boards})=>({svg,shapes,edges,boards:boards.map(b=>b.svg)})

test('swimlanes keep their layout: each edit is drawn as TALA would draw it, without arranging again',async()=>{
  const lanes=[{id:'lane_1',name:'Applicant',steps:['submit']},{id:'lane_2',name:'Intake',steps:['complete','request']},{id:'lane_3',name:'Underwriting',steps:['review']}]
  const text='# @layout tala\n'+mortgageFlow.replace('}}','},"lanes":'+JSON.stringify(lanes)+'}')
  await edits(text,'d2',[
    ['a new label',t=>t.replace(/^review: .*$/m,'review: "Review the whole application"')],
    ['a new step',t=>t.replace('# @flowchart','archive: Archive\nreview -> archive\n# @flowchart')],
    ['a step in another lane',t=>t.replace('"steps":["submit"]','"steps":["submit","archive"]')],
    ['a new lane',t=>t.replace('"lanes":[','"lanes":[{"id":"lane_9","name":"Audit","steps":[]},')]
  ],async(name,kept,shown,next)=>{
    assert.equal(kept.arrangement.reused,true,name)
    assert.deepEqual(whole(kept),whole(await runD2({text:next,boardDetails:'inventory'})),name)
  })
  // Putting steps in lanes, or taking them out, changes the layout: TALA arranges again.
  const plain='# @layout tala\n'+mortgageFlow
  const reused=async(source,from)=>(await runD2({text:source,arrangement:true,candidates:[(await runD2({text:from,arrangement:true})).arrangement]})).arrangement.reused??false
  assert.equal(await reused(plain,text),false)
  assert.equal(await reused(text,plain),false)
})

test('a sequence keeps its layout: each edit is drawn as TALA would draw it, without arranging again',async()=>{
  const text='# @layout tala\nlayout: sequence\nuser: User {shape: person}\nweb: Web app\napi: Orders API\ndb: Database\n'+
    'user -> web: Sign in\nweb -> api: Token\napi -> db: Query\ndb -> api: Rows\napi -> web: Result\nweb -> user: Page\napi.note: Cached for 5 min\n'
  await edits(text,'d2',[
    ['a new message label',t=>t.replace('Sign in','Sign in with a passkey')],
    ['a new actor and message',t=>t+'cache: Cache\napi -> cache: Store\n'],
    ['a removed message',t=>t.replace('db -> api: Rows\n','')],
    ['a renamed actor',t=>t.replace('web: Web app','web: Storefront')]
  ],async(name,kept,shown,next)=>{
    assert.equal(kept.arrangement.reused,true,name)
    assert.deepEqual(whole(kept),whole(await runD2({text:next,boardDetails:'inventory'})),name)
  })
})

// Every page of a file: the base and each board.
const pages=result=>new Map([['',result],...result.boards.map(b=>[b.title,b])])
const boxes=page=>new Map(page.shapes.map(s=>[s.id,[s.pos.x,s.pos.y,s.width,s.height]]))
// Each end of every connector is at a shape, not where another engine had one.
function connected(page,name){
  const near=([x,y])=>page.shapes.some(s=>x>=s.pos.x-14&&x<=s.pos.x+s.width+14&&y>=s.pos.y-14&&y<=s.pos.y+s.height+14)
  for(const d of paths(page)){
    const points=[...d.matchAll(/(-?\d+(?:\.\d+)?)[ ,](-?\d+(?:\.\d+)?)/g)].map(m=>[+m[1],+m[2]])
    assert.ok(near(points[0])&&near(points.at(-1)),`${name}: a connector ends away from every shape (${d})`)
  }
}
for(const format of ['azweave','d2']){
  test(`boards of a ${format} file keep their layout page by page`,async()=>{
    const semantic=format==='azweave',service=(kind,icon)=>semantic?`service: azure.${kind}`:`icon: "azure:${icon}"`
    const text=largeDiagram(semantic,2,3)+
      'layers: {\n  detail: {\n    a: A\n    b: B\n    c: C\n    a -> b\n    b -> c\n  }\n}\n'+
      'scenarios: {\n  failover: {\n    standby: Standby\n    zone1.s2 -> standby: Replicate\n  }\n}\n'+
      'steps: {\n  one: {\n    zone0.s0.style.opacity: 0.4\n  }\n  two: {\n    queue: Queue\n    zone0.s2 -> queue\n  }\n}\n'
    // The shapes an edit may change, on the pages it may change them.
    const expected={
      'a new label':{ids:['zone0.s1','zone0'],on:null},
      'a service on the base':{ids:['vault'],on:null},
      'a shape in a step':{ids:['worker'],on:['two']},
      'a shape in a layer':{ids:['d'],on:['detail']},
      'a new step':{ids:[],on:['three']},
      'a new scenario':{ids:[],on:['recovery']}
    }
    await edits(text,format,[
      ['a new label',t=>t.replace('Service 1.2','Orders API')],
      ['a service on the base',t=>t.replace('direction: right\n',`direction: right\nvault: Vault {${service('key-vault','key-vaults')}}\nzone0.s0 -> vault\n`)],
      ['a shape in a step',t=>t.replace('    zone0.s2 -> queue\n','    zone0.s2 -> queue\n    worker: Worker\n    queue -> worker\n')],
      ['a shape in a layer',t=>t.replace('    b -> c\n','    b -> c\n    d: D\n    c -> d\n')],
      ['a new step',t=>t.replace(/\n\}\n$/,'\n  three: {\n    monitor: Monitor\n    queue -> monitor\n  }\n}\n')],
      ['a new scenario',t=>t.replace('scenarios: {\n','scenarios: {\n  recovery: {\n    backup: Backup\n    zone1.s0 -> backup\n  }\n')]
    ],async(name,kept,shown)=>{
      assert.equal(kept.arrangement.reused,true,name)
      const {ids,on}=expected[name],before=pages(shown)
      for(const [title,page] of pages(kept)){
        connected(page,`${name}, ${title||'base'}`)
        const was=before.get(title)
        if(!was){
          assert.ok(on.includes(title),`${name}: ${title} is new`)
          continue
        }
        const old=boxes(was)
        for(const [id,box] of boxes(page)){
          if(ids.includes(id)&&(!on||on.includes(title)))continue
          assert.deepEqual(box,old.get(id),`${name}: ${id} on ${title||'the base'}`)
        }
      }
    })
  })
}

test('a new step starts from the step before it, and a new scenario from its parent',async()=>{
  const text='direction: right\nweb: Web\napi: API\nweb -> api\nsteps: {\n  one: {\n    db: Data\n    api -> db\n  }\n}\n'
  await edits(text,'d2',[
    ['a new step',t=>t.replace(/\n\}\n$/,'\n  two: {\n    cache: Cache\n    api -> cache\n  }\n}\n')],
    ['a new scenario',t=>t+'scenarios: {\n  outage: {\n    backup: Backup\n    api -> backup\n  }\n}\n']
  ],async(name,kept,shown)=>{
    assert.equal(kept.arrangement.reused,true,name)
    const now=pages(kept),before=pages(shown)
    const [page,from]=name==='a new step'?[now.get('two'),before.get('one')]:[now.get('outage'),before.get('')]
    for(const [id,box] of boxes(from))assert.deepEqual(boxes(page).get(id),box,`${name}: ${id}`)
    connected(page,name)
  })
})

test('a sequence inside a diagram moves as one box, and its contents are drawn as TALA draws them',async()=>{
  const text='# @layout tala\ndirection: right\nweb: Web\napi: API\nweb -> api: Call\n'+
    'flow: Sign-in {\n  layout: sequence\n  user: User\n  idp: Identity\n  app: App\n  user -> idp: Credentials\n  idp -> user: Token\n  user -> app: Token\n}\napi -> flow: Uses\n'
  // The sequence relative to its own corner.
  const inside=result=>{
    const {pos}=result.shapes.find(s=>s.id==='flow')
    return result.shapes.filter(s=>s.id.startsWith('flow.')).map(s=>[s.id,s.pos.x-pos.x,s.pos.y-pos.y,s.width,s.height])
  }
  await edits(text,'d2',[
    ['a new label outside',t=>t.replace('api: API','api: Orders API')],
    ['a new message',t=>t.replace('  user -> app: Token\n','  user -> app: Token\n  app -> user: Page\n')],
    ['a new actor',t=>t.replace('  app: App\n','  app: App\n  db: Database\n').replace('  app -> user: Page\n','  app -> db: Read\n  app -> user: Page\n')],
    ['a new shape outside',t=>t.replace('web -> api: Call','web -> api: Call\nvault: Vault\napi -> vault')]
  ],async(name,kept,shown,next)=>{
    assert.equal(kept.arrangement.reused,true,name)
    const fresh=await runD2({text:next}),at=(result,id)=>result.shapes.find(s=>s.id===id)
    assert.deepEqual(at(kept,'flow').pos,at(shown,'flow').pos,name)
    assert.deepEqual([at(kept,'flow').width,at(kept,'flow').height],[at(fresh,'flow').width,at(fresh,'flow').height],name)
    assert.deepEqual(inside(kept),inside(fresh),name)
    assert.deepEqual(box(kept,'web'),box(shown,'web'),name)
  })
})

test('Studio draws a Code edit from the arrangement it showed, and Reapply layout asks TALA again',async t=>{
  const cache=fs.mkdtempSync(join(tmpdir(),'azweave-tala-'))
  t.after(()=>fs.rmSync(cache,{recursive:true,force:true}))
  const text=largeDiagram(true,2,4)
  // Studio names the file, so the diagrams shown in other tests are not offered.
  const shown=await preview({text,sourceFormat:'azweave',name:'Orders.azweave',wait:true},{cache})
  assert.equal(shown.kept,undefined)
  // No position is set, yet the edit is drawn on what was shown, in time and without a stand-in.
  const edited=text.replace('Service 1.2','Orders API')
  const kept=await preview({text:edited,sourceFormat:'azweave',name:'Orders.azweave'},{cache,draw:()=>assert.fail('drew a stand-in')})
  assert.equal(kept.kept,true)
  assert.equal(kept.pending,undefined)
  assert.deepEqual(others(kept,'zone0.s1'),others(shown,'zone0.s1'))
  // Reapply layout arranges the same source with TALA, and that drawing is the one kept.
  const fresh=await preview({text:edited,sourceFormat:'azweave',name:'Orders.azweave',fresh:true,wait:true},{cache})
  assert.equal(fresh.kept,undefined)
  assert.deepEqual(drawing(fresh),drawing(await runD2({text:edited,sourceFormat:'azweave'})))
  const again=await preview({text:edited,sourceFormat:'azweave',name:'Orders.azweave'},{cache,draw:()=>assert.fail('drew a stand-in')})
  assert.deepEqual(again,fresh)
})

test('a person keeps the size TALA gave it, or takes the size its source sets',async()=>{
  for(const format of ['azweave','d2']){
    const text=largeDiagram(format==='azweave',2,4)+'customer: Customer {shape: person}\ncustomer -> zone0.s0: HTTPS\n'
    const arranged=await runD2({text,sourceFormat:format,arrangement:true})
    const candidates=[arranged.arrangement]
    const moved=pinAll(text,arranged,{customer:[0,-40]})
    const kept=await runD2({text:moved,sourceFormat:format,arrangement:true,candidates})
    assert.equal(kept.arrangement.reused,true,format)
    assert.deepEqual(drawing(kept),drawing(await runD2({text:moved,sourceFormat:format})),format)
    // A size in the source is drawn on the arrangement, as TALA draws it.
    const sized=moved.replace('customer: Customer {shape: person','customer: Customer {shape: person; width: 90; height: 100')
    const resized=await runD2({text:sized,sourceFormat:format,arrangement:true,candidates:[kept.arrangement]})
    assert.equal(resized.arrangement.reused,true,format)
    assert.deepEqual(box(resized,'customer'),[box(kept,'customer')[0],90,100],format)
  }
})
