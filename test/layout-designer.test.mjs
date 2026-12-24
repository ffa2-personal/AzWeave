import {test,after} from 'node:test'
import assert from 'node:assert/strict'
import {runD2,disposeD2} from '../src/core/d2-engine.mjs'
import {layoutSignature} from '../src/core/layout-options.mjs'
import {inspectLayout,gridDraft,gridPins,styleDraft,contrast} from '../src/core/layout-designer.mjs'
import {pin,pins} from '../src/core/d2-source.mjs'

after(disposeD2)
const source='app: {\n a: Step {style.fill: "#ffbb11"}; b: Step; c: Review; d: Payment; e: Final\n}\napp.a -> app.b: Next\napp.a -> app.b: Again\n'
for(const sourceFormat of ['d2','azweave']){
  const start=(sourceFormat==='azweave'?'# azweave: 0.7\n':'')+source
  const draw=text=>runD2({text,sourceFormat,previewLayout:'elk'})
  test(sourceFormat+' class reuse keeps overrides and distinct parallel connector targets',async()=>{
    const before=await draw(start)
    const targets=['app.a','app.b',before.edges[1].id]
    const apply=(text,fill)=>styleDraft(text,inspectLayout(text,before.edges),{name:'accent',properties:{fill,stroke:'#003355'},targets})
    const first=apply(start,'#ccbbaa')
    const second=apply(first,'#aabbcc')
    assert.equal(second.split('classes.accent.style.fill').length,2)
    assert.equal(inspectLayout(second).get('app.a.style.fill'),'#ffbb11')
    const result=await draw(second)
    assert.equal(layoutSignature(before),layoutSignature(result))
    assert.match(result.svg,/fill="#ffbb11"/)
    assert.match(result.svg,/fill="#aabbcc"/)
    assert.equal(inspectLayout(second).get(before.edges[0].id+'.class'),'')
    assert.equal(inspectLayout(second).get(before.edges[1].id+'.class'),'accent')
    assert.throws(()=>styleDraft(second,inspectLayout(second),{name:'malicious: {}',targets}),/name/)
  })
  test(sourceFormat+' grid layout changes order, preserves edges and pinned positions',async()=>{
    const before=await draw(start)
    const plan={group:'app',axis:'grid-columns',count:2,gap:30,order:['app.b','app.a','app.c','app.d','app.e']}
    const text=gridDraft(start,plan)
    const result=await draw(text)
    assert.equal(layoutSignature(before),layoutSignature(result))
    const children=result.shapes.filter(n=>!n.group)
    assert.deepEqual(children.map(n=>n.id),plan.order)
    assert.equal(new Set(children.map(n=>n.pos.x)).size,2)
    const row=gridDraft(text,{...plan,axis:'grid-rows'})
    assert.equal(new Set((await draw(row)).shapes.filter(n=>!n.group).map(n=>n.pos.y)).size,2)
    const pinned=pin(row,{'app.b':[3,5]})
    assert.deepEqual(gridPins(pinned,'app'),['app.b'])
    const plain=gridDraft(pinned,{group:'app',remove:true})
    assert.deepEqual(pins(plain),pins(pinned))
    assert.equal(inspectLayout(plain).get('app.grid-rows'),'')
    assert.equal(layoutSignature(await draw(plain)),layoutSignature(before))
    assert.throws(()=>gridDraft(start,{...plan,count:0}),/Choose/)
  })
}
test('color contrast handles low and high contrast pairs',()=>{
  assert.equal(contrast('#ffffff','#000000'),21)
  assert.ok(contrast('#ffffff','#cccccc')<4.5)
})

test('grid and style edits keep service profiles, boundaries and operation IDs',async()=>{
  const src='# azweave: 0.7\nprod: {boundary: subscription; api: App {service: azure.functions}; data: Database {service: azure.sql-database}; api -> data: Read {operation: read}}\n'
  const grid=gridDraft(src,{group:'prod',axis:'grid-columns',count:2,gap:20,order:['prod.data','prod.api']})
  const text=styleDraft(grid,inspectLayout(grid),{name:'accent',properties:{fill:'#ffdd11'},targets:['prod.api','prod.data','prod.(api -> data)[0]']})
  const draw=text=>runD2({text,sourceFormat:'azweave',previewLayout:'elk'})
  const before=await draw(src),after=await draw(text)
  assert.deepEqual(after.warnings,[])
  assert.deepEqual(after.model.boundaries,before.model.boundaries)
  assert.deepEqual(after.model.services,before.model.services.toReversed())
  assert.deepEqual(after.model.connections,before.model.connections)
})
