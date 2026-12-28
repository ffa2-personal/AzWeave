import test,{after} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {runD2,disposeD2} from '../src/core/d2-engine.mjs'
import {pin,pins} from '../src/core/d2-source.mjs'
import {preview} from '../src/server/preview.mjs'
import {largeDiagram} from '../scripts/browser-large-edits.mjs'

after(disposeD2)
// The positions Studio writes after a drag: every shape that is not a group.
const pinAll=(text,result,shift={})=>pin(text,Object.fromEntries(result.shapes
  .filter(s=>!result.shapes.some(o=>o.id.startsWith(s.id+'.')))
  .map(s=>[s.id,[Math.round(s.pos.x+(shift[s.id]?.[0]||0)),Math.round(s.pos.y+(shift[s.id]?.[1]||0))]])))
const drawing=({svg,shapes,edges,routing})=>({svg,shapes,edges,routing})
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
    assert.deepEqual(result.edges.map(e=>e.route),before.edges.map(e=>e.route))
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
  // A new service has an icon, whose label TALA may place outside.
  const service=pin(moved.replace(/\n# @azweave /,'\nextra: Extra {icon: "azure:key-vaults"}\n# @azweave '),{...pins(moved),extra:[0,0]})
  assert.equal(await reused(service),false)
  // A new connection has no TALA route to keep.
  assert.equal(await reused(moved.replace(/\n# @azweave /,'\nzone0.s0 -> zone1.s3\n# @azweave ')),false)
  // Boards are arranged by TALA too.
  assert.equal(await reused(moved.replace(/\n# @azweave /,'\nlayers: {detail: {x -> y}}\n# @azweave ')),false)
  // Another layout engine has nothing to keep.
  assert.equal((await runD2({text:'# @layout elk\n'+moved,arrangement:true,candidates})).arrangement,undefined)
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
