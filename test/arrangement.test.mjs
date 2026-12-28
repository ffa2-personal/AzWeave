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

after(disposeD2)
// The positions Studio writes after a drag: every shape that is not a group.
const pinAll=(text,result,shift={})=>pin(text,Object.fromEntries(result.shapes
  .filter(s=>!result.shapes.some(o=>o.id.startsWith(s.id+'.')))
  .map(s=>[s.id,[Math.round(s.pos.x+(shift[s.id]?.[0]||0)),Math.round(s.pos.y+(shift[s.id]?.[1]||0))]])))
const drawing=({svg,shapes,edges,routing})=>({svg,shapes,edges,routing})
// Every connector's path as drawn.
const paths=({svg})=>[...svg.matchAll(/<path d="([^"]+)"[^>]*class="connection /g)].map(m=>m[1])
const note='markdown_block: |md\n  ## Business objective\n|'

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
  // Not every shape has a position yet: TALA places the rest.
  assert.equal(await reused(pin(text,{'zone0.s0':[0,0]})),false)
  // A changed label or a set size changes TALA's sizes and label positions.
  assert.equal(await reused(moved.replace('Service 1.2','Renamed service')),false)
  assert.equal(await reused(moved.replace('s1: Service 1.2 {','s1: Service 1.2 {width: 300; ')),false)
  // ELK stretches a shape for its connectors, so a service added together
  // with a connection has a size only TALA can tell.
  const service=pin(moved.replace(/\n# @azweave /,'\nextra: Extra {icon: "azure:key-vaults"}\nextra -> zone0.s0\n# @azweave '),{...pins(moved),extra:[0,0]})
  assert.equal(await reused(service),false)
  // Boards are arranged by TALA too.
  assert.equal(await reused(moved.replace(/\n# @azweave /,'\nlayers: {detail: {x -> y}}\n# @azweave ')),false)
  // Another layout engine has nothing to keep.
  assert.equal((await runD2({text:'# @layout elk\n'+moved,arrangement:true,candidates})).arrangement,undefined)
})

const add=(text,lines,positions={})=>pin(text.replace(/\n# @azweave /,`\n${lines}\n# @azweave `),{...pins(text),...positions})
const box=(result,id)=>{
  const s=result.shapes.find(s=>s.id===id)
  return [s.pos,s.width,s.height]
}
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
  const next=await restarted.preview({text:again,sourceFormat:'azweave'},{cache,draw:()=>assert.fail('drew a stand-in')})
  assert.equal(next.pending,undefined)
  assert.equal(stored()[0].arrangement.reused,true)
  assert.equal(stored().length,3)
})

test('a person keeps the size TALA gave it, unless the source sets one',async()=>{
  for(const format of ['azweave','d2']){
    const text=largeDiagram(format==='azweave',2,4)+'customer: Customer {shape: person}\ncustomer -> zone0.s0: HTTPS\n'
    const arranged=await runD2({text,sourceFormat:format,arrangement:true})
    const candidates=[arranged.arrangement]
    const moved=pinAll(text,arranged,{customer:[0,-40]})
    const kept=await runD2({text:moved,sourceFormat:format,arrangement:true,candidates})
    assert.equal(kept.arrangement.reused,true,format)
    assert.deepEqual(drawing(kept),drawing(await runD2({text:moved,sourceFormat:format})),format)
    const sized=moved.replace('customer: Customer {shape: person','customer: Customer {shape: person; width: 90; height: 100')
    assert.equal((await runD2({text:sized,sourceFormat:format,arrangement:true,candidates})).arrangement.reused,undefined,format)
  }
})
