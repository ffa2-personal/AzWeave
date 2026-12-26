import test,{after} from 'node:test'
import assert from 'node:assert/strict'
import {previewVisual} from '../src/core/visual-edits.mjs'
import {visualEdit} from '../src/core/visual-schema.mjs'
import {disposeD2,runD2} from '../src/core/d2-engine.mjs'
import {drawingGeometry,layoutIssues} from '../src/core/layout-check.mjs'
import {smallestSize} from '../src/core/sizing.mjs'
import {mortgageFlow} from '../src/core/flowchart.mjs'
import {readPorts} from '../src/core/routing.mjs'

after(disposeD2)
const laned=mortgageFlow.replace('}}','},"lanes":'+JSON.stringify([{id:'lane_1',name:'Applicant',steps:['submit']},{id:'lane_2',name:'Bank',steps:['complete','request','review']}])+'}')
const edit=(text,id,action,format='d2')=>previewVisual({text,format},visualEdit.parse({kind:'size',id,action}))
const set=(text,id,size,format)=>edit(text,id,{op:'set',...size},format)
const draw=(text,sourceFormat='d2')=>runD2({text,sourceFormat,baseOnly:true})
const box=(result,id)=>{const {width,height,pos}=result.shapes.find(s=>s.id===id);return [width,height,pos.x,pos.y]}

for(const layout of ['tala','elk','dagre'])test(layout+' keeps every position and reaches the exact size',async()=>{
  const text=`# azweave: 0.4
# @layout ${layout}
team: Team {
  api: "Orders API" {service: azure.app-service; width: 162; height: 78}
  db: "Orders database" {service: azure.sql-database}
}
team.api -> team.db: Insert
# @ports {"version":1,"connections":{"team.(api -> db)[0]":["right","left"]}}
`
  const before=await draw(text,'azweave'),{text:next,size,affected}=await set(text,'team.api',{width:300,height:140},'azweave')
  const now=await draw(next,'azweave')
  assert.deepEqual([size,affected],[{width:300,height:140},['team.api']])
  assert.deepEqual(box(now,'team.api'),[300,140,...box(before,'team.api').slice(2)])
  assert.deepEqual(box(now,'team.db'),box(before,'team.db'))
  assert.match(next,/api: "Orders API" \{service: azure\.app-service; width: 300; height: \d+\}/)
  assert.deepEqual([...readPorts(next)],[...readPorts(text)])
  const reset=await edit(next,'team.api',{op:'reset'},'azweave')
  assert.doesNotMatch(reset.text,/width|height/)
  assert.deepEqual(box(await draw(reset.text,'azweave'),'team.api').slice(2),box(before,'team.api').slice(2))
  await assert.rejects(edit(reset.text,'team.api',{op:'reset'},'azweave'),/already has an automatic size/)
})
test('one side can change alone, a corner can move and declarations stay tidy',async()=>{
  const text='# @layout elk\r\na: Alpha # Keep\r\nb: Beta\r\na -> b\r\n'
  const {text:next}=await set(text,'a',{width:200,position:[-40,5]})
  assert.match(next,/a: Alpha # Keep\r\n[\s\S]*a\.width: 200\r\n/)
  assert.doesNotMatch(next,/height|[^\r]\n/)
  assert.deepEqual(box(await draw(next),'a').filter((_,i)=>i!==1),[200,-40,5])
  const again=await set(next,'a',{width:220,height:90})
  assert.equal(again.text.match(/a\.width/g).length,1)
  assert.equal((await edit(again.text,'a',{op:'reset'})).text.match(/a\.(width|height)/g),null)
})
test('groups use the canvas size and cannot cut off members',async()=>{
  const text='# @layout elk\ng: Team {\n  a: A\n  b: B\n}\n',{text:next,size}=await set(text,'g',{width:500,height:400})
  assert.deepEqual(size,{width:500,height:400})
  assert.match(next,/# @canvas \{"sizes":\{"g":\[500,400\]\}/)
  await assert.rejects(set(text,'g',{width:60}),/smallest size for "Team" is \d+ × \d+/)
  await assert.rejects(set(text,'g',{width:500,position:[0,0]}),/Move the members/)
  assert.doesNotMatch((await edit(next,'g',{op:'reset'})).text,/@canvas/)
})
test('equal sides, tables and other shapes',async()=>{
  assert.deepEqual((await set('# @layout elk\na: Label {shape: circle}\n','a',{width:200,height:150})).size,{width:200,height:200})
  assert.deepEqual((await set('# @layout elk\na: Label {shape: square}\n','a',{height:150})).size,{width:150,height:150})
  const table='# @layout elk\nt: Orders {\n  shape: sql-table\n  id: int\n  customer: varchar\n}\n'
  assert.deepEqual((await set(table,'t',{width:400})).size.width,400)
  await assert.rejects(set(table,'t',{width:60}),/smallest size/)
  for(const shape of ['cylinder','diamond','oval','hexagon','cloud','queue','page'])
    assert.deepEqual((await set(`# @layout elk\na: Label {shape: ${shape}}\n`,'a',{width:310,height:210})).size,{width:310,height:210},shape)
})
test('the smallest card still shows a readable icon and its label',async()=>{
  const text='# azweave: 0.4\n# @layout elk\napi: "Orders API" {service: azure.app-service}\nweb: Portal {service: azure.app-service}\napi -> web\n'
  const {shapes}=await draw(text,'azweave'),least=smallestSize(shapes[0],shapes,{card:true})
  const {text:next}=await set(text,'api',least,'azweave'),result=await draw(next,'azweave')
  assert.ok(least.width<shapes[0].width&&least.height<shapes[0].height)
  assert.deepEqual(layoutIssues(result,next).issues.filter(i=>i.kind==='tiny-icon'),[])
  // Plain D2 draws the label above a centred icon, so it needs more height.
  const plain='# @layout elk\napi: "Orders API" {icon: "azure:app-services"; width: 300; height: 200}\n'
  await assert.rejects(set(plain,'api',{height:80}),/smallest size/)
  const {icons,nodes}=drawingGeometry(await draw((await set(plain,'api',{height:96})).text))
  assert.ok(icons[0].y-nodes[0].y>=24,'the icon is below the label')
  await assert.rejects(set(text,'api',{...least,width:least.width-2},'azweave'),/smallest size/)
})
test('locked, laned, quoted, unknown and content shapes are refused',async()=>{
  const text='# @layout elk\na: A\nnote: |md\n  Why\n|\n"x.y": Quoted\n# @canvas {"sizes":{},"locks":["a"]}\n'
  await assert.rejects(set(text,'a',{width:200}),/Unlock "A"/)
  await assert.rejects(set(text,'none',{width:200}),/Unknown component/)
  await assert.rejects(set(text,'"x.y"',{width:200}),/in Code/)
  await assert.rejects(set(text,'note',{width:200}),/width of this content block/)
  await assert.rejects(set('a: A\n','a',{}),/width, a height or both/)
  await assert.rejects(set(laned,'submit',{width:200}),/Swimlanes/)
  assert.equal(visualEdit.safeParse({kind:'size',id:'a',action:{op:'set',width:1.5}}).success,false)
})
