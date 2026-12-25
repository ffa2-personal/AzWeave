import test,{after} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {blankAzWeave} from '../src/core/azweave.mjs'
import {previewVisual} from '../src/core/visual-edits.mjs'
import {visualEdit} from '../src/server/visual-schema.mjs'
import {disposeD2} from '../src/core/d2-engine.mjs'

after(disposeD2)
const remove=(...ids)=>visualEdit.parse({kind:'connection',action:{op:'remove',ids}})
const run=(text,ids,format='d2')=>previewVisual({text,format},remove(...ids))
const example=name=>readFileSync(new URL(`../examples/${name}.azweave`,import.meta.url),'utf8')

for(const format of ['d2','azweave']){
  const head=format==='azweave'?blankAzWeave:'# @layout elk\n'
  test(format+' connection removal keeps both components and every other line',async()=>{
    const text=head+`# Keep this note
team: Team {
  api: Orders API {width: 162; height: 78}
  db: Orders DB
  api -> db: Read
}
user: Customers
user -> team.api: Call # Keep this too
(team.api -> team.db)[0].style.stroke: "#112233"
`
    const {text:next,shapeIds,edgeIds,removedConnections}=await run(text,['team.(api -> db)[0]'],format)
    assert.deepEqual(shapeIds.sort(),['team','team.api','team.db','user'])
    assert.deepEqual(edgeIds,['(user -> team.api)[0]'])
    assert.deepEqual(removedConnections,['team.(api -> db)[0]'])
    assert.equal(next,text.replace('  api -> db: Read\n','').replace('(team.api -> team.db)[0].style.stroke: "#112233"\n',''))
  })
}
test('components declared only by the removed connection stay',async()=>{
  const {shapeIds,edgeIds,text}=await run('# @layout elk\r\na -> b: Read\r\n',['(a -> b)[0]'])
  assert.deepEqual(shapeIds.sort(),['a','b'])
  assert.deepEqual(edgeIds,[])
  assert.doesNotMatch(text,/(?<!\r)\n/)
})
test('an AzWeave component declared only by the removed connection stays',async()=>{
  const {shapeIds}=await run(blankAzWeave+'\na -> b: Read\n',['(a -> b)[0]'],'azweave')
  assert.deepEqual(shapeIds.sort(),['a','b'])
})
test('removing one of several parallel connections keeps the style and sides of the others',async()=>{
  const text=`# @layout elk
a -> b: First
a -> b: Second
a -> b: Third
b -> a: Reply
(a -> b)[0].style.stroke: "#111111"
(a -> b)[1].style.stroke: "#222222"
(a -> b)[2].style.stroke: "#333333"
# @ports {"(a -> b)[0]":["left","left"],"(a -> b)[2]":["right","top"],"(b -> a)[0]":["top","top"]}
`
  const {text:next,edgeIds}=await run(text,['(a -> b)[1]'])
  assert.deepEqual(edgeIds.sort(),['(a -> b)[0]','(a -> b)[1]','(b -> a)[0]'])
  assert.doesNotMatch(next,/Second|#222222/)
  assert.match(next,/\(a -> b\)\[0\]\.style\.stroke: "#111111"/)
  assert.match(next,/\(a -> b\)\[1\]\.style\.stroke: "#333333"/)
  assert.deepEqual(JSON.parse(next.match(/^# @ports (.*)$/m)[1]),
    {'(a -> b)[0]':['left','left'],'(a -> b)[1]':['right','top'],'(b -> a)[0]':['top','top']})
})
test('several connections go in one edit',async()=>{
  const {edgeIds,text}=await run('# @layout elk\na -> b: 1\na -> b: 2\na -> b: 3\nb -> c\n',['(a -> b)[0]','(a -> b)[2]','(b -> c)[0]'])
  assert.deepEqual(edgeIds,['(a -> b)[0]'])
  assert.match(text,/a -> b: 2/)
})
test('connection removal refuses unknown, chained, scenario and flowchart arrows without guessing',async()=>{
  await assert.rejects(run('a -> b\n',['(a -> c)[0]']),/Unknown connection/)
  await assert.rejects(run('a -> b -> c\n',['(a -> b)[0]']),/chained connection/)
  await assert.rejects(run('a -> b\nscenarios: {later: {(a -> b)[0].style.stroke: "#ffffff"}}\n',['(a -> b)[0]']),/scenario "later"/)
  await assert.rejects(run('# @flowchart {"version":1,"roles":{}}\na -> b\n',['(a -> b)[0]']),/flowchart/)
  assert.equal(visualEdit.safeParse({kind:'connection',action:{op:'remove',ids:[]}}).success,false)
  assert.equal(visualEdit.safeParse({kind:'connection',action:{op:'remove',ids:['x','x']}}).success,false)
})
test('a connection that a question or journey depends on is never removed by accident',async()=>{
  const orders=example('Orders platform')
  await assert.rejects(run(orders,['platform.(api -> db)[0]'],'azweave'),/linked to question "Will the API reach SQL.*Review first/)
  const {edgeIds,shapeIds}=await run(orders,['platform.(api -> insights)[0]'],'azweave')
  assert.ok(!edgeIds.includes('platform.(api -> insights)[0]')&&shapeIds.includes('platform.insights'))
  // A second connection between the same two services keeps the question's target.
  const twice=orders.trimEnd()+'\nplatform.api -> platform.db: Report\n'
  const kept=await run(twice,['platform.(api -> db)[1]'],'azweave')
  assert.ok(kept.edgeIds.includes('platform.(api -> db)[0]'))
  const journeys=example('Checkout journeys'),all=await previewVisual({text:journeys,format:'azweave'},{kind:'view',action:{op:'create',name:'All',preset:'full',include:[]}})
  await assert.rejects(run(journeys,[all.edgeIds[0]],'azweave'),/used by journey/)
})
