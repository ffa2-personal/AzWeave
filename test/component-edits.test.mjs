import test,{after} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {blankAzWeave} from '../src/core/azweave.mjs'
import {previewVisual} from '../src/core/visual-edits.mjs'
import {visualEdit} from '../src/server/visual-schema.mjs'
import {disposeD2} from '../src/core/d2-engine.mjs'

after(disposeD2)
const remove=(...ids)=>visualEdit.parse({kind:'component',action:{op:'remove',ids}})
const run=(text,ids,format='d2')=>previewVisual({text,format},remove(...ids))

for(const format of ['d2','azweave']){
  const head=format==='azweave'?blankAzWeave:'# @layout elk\n'
  test(format+' removal takes the connections and keeps everything else',async()=>{
    const text=head+`# Keep this note
team: Team {
  api: Orders API {width: 162; height: 78}
  db: Orders DB
  api -> db: Read
  _.user -> api: Call
}
user: Customers
api: Another API
team.api.style.fill: "#ffffff"
team.api -> api: Sync
(team.api -> api)[0].style.stroke: "#112233"
api -> team.db: Report # Keep this too
`
    const {text:next,shapeIds,edgeIds,removed,removedConnections}=await run(text,['team.api'],format)
    assert.deepEqual(shapeIds.sort(),['api','team','team.db','user'])
    assert.deepEqual(edgeIds,['(api -> team.db)[0]'])
    assert.deepEqual(removed,['team.api'])
    assert.equal(removedConnections.length,3)
    assert.match(next,/# Keep this note/)
    assert.match(next,/api -> team\.db: Report # Keep this too/)
    assert.doesNotMatch(next,/Orders API|team\.api/)
  })
}
test('an endpoint declared only by a removed connection stays',async()=>{
  const {shapeIds,text}=await run('# @layout elk\na -> b: Read\nb -> a: Reply\nc -> b\n',['b'])
  assert.deepEqual(shapeIds.sort(),['a','c'])
  assert.doesNotMatch(text,/\bb\b/)
})
test('several components go in one edit, and CRLF source stays CRLF',async()=>{
  const {shapeIds,edgeIds,text}=await run('# @layout elk\r\na: A\r\nb: B\r\nc: C\r\nd: D\r\na -> b\r\nb -> c\r\nc -> d\r\n',['b','a'])
  assert.deepEqual(shapeIds,['c','d'])
  assert.deepEqual(edgeIds,['(c -> d)[0]'])
  assert.equal(text,'# @layout elk\r\nc: C\r\nd: D\r\nc -> d\r\n')
})
test('positions, ports, sizes, links, explanations, views and scenes drop the component',async()=>{
  const scene=(title,ids)=>({title,mode:'focus',caption:'',notes:'',ids})
  const text=`# @layout elk
a: A
b: B
c: C
note: |md
  Why
|
a -> b
b -> c
# @azweave {"version":1,"positions":{"a":[0,0],"b":[300,0],"c":[600,0],"note":[0,300]}}
# @ports {"(a -> b)[0]":["right","left"],"(b -> c)[0]":["right","left"]}
# @canvas {"sizes":{},"locks":["c"]}
# @ref {"title":"Docs","url":"https://learn.microsoft.com/","node":"a"}
# @explain {"version":1,"links":[["note","a"]]}
# @views [{"id":"view-1","name":"Sales","preset":"selection","include":["a","c"],"exclude":[],"collapsed":[]}]
# @story ${JSON.stringify([scene('Start',['a','b'])])}
`
  const {text:next,affected}=await run(text,['a'])
  assert.deepEqual(affected,['View Sales','Scene Start'])
  const line=name=>next.match(new RegExp('^# @'+name+' (.*)$','m'))?.[1]
  assert.deepEqual(Object.keys(JSON.parse(line('azweave')).positions),['b','c','note'])
  assert.deepEqual(JSON.parse(line('ports')),{'(b -> c)[0]':['right','left']})
  assert.deepEqual(JSON.parse(line('views'))[0].include,['c'])
  assert.deepEqual(JSON.parse(line('story'))[0].ids,['b'])
  assert.equal(line('ref'),undefined)
  assert.equal(line('explain'),undefined)
  await assert.rejects(run(text,['c']),/Unlock C/)
  await assert.rejects(run(next,['b']),/scene "Start" would be empty/)
  await assert.rejects(run(next.replace('"locks":["c"]','"locks":[]'),['c']),/view "Sales" would be empty/)
})
test('removal refuses groups, chains, boards and unknown IDs without guessing',async()=>{
  await assert.rejects(run('g: G {a: A}\n',['g']),/inside "G" first/)
  await assert.rejects(run('a -> b -> c\n',['b']),/chained connection/)
  await assert.rejects(run('a: A\nscenarios: {later: {a.style.fill: "#ffffff"}}\n',['a']),/scenario "later"/)
  await assert.rejects(run('a: A\n',['x']),/Unknown component/)
  await assert.rejects(run('# @flowchart {"version":1,"roles":{}}\na: A\n',['a']),/flowchart/)
  assert.equal(visualEdit.safeParse({kind:'component',action:{op:'remove',ids:[]}}).success,false)
  assert.equal(visualEdit.safeParse({kind:'component',action:{op:'remove',ids:['a','a']}}).success,false)
})
test('an agreed decision, question or journey is never removed by accident',async()=>{
  const read=name=>readFileSync(new URL(`../examples/${name}.azweave`,import.meta.url),'utf8')
  await assert.rejects(run(read('Orders platform'),['platform.api'],'azweave'),/linked to question ".*decision "Use managed identity for SQL"|decision "Use managed identity for SQL"|linked to question/)
  await assert.rejects(run(read('Orders platform'),['platform.db'],'azweave'),/Review first/)
  const {shapeIds}=await run(read('Orders platform'),['platform.monitor'],'azweave')
  assert.ok(!shapeIds.includes('platform.monitor')&&shapeIds.includes('platform.api'))
  const journeys=read('Checkout journeys'),{edgeIds}=await previewVisual({text:journeys,format:'azweave'},{kind:'view',action:{op:'create',name:'All',preset:'full',include:[]}})
  const target=edgeIds[0].match(/^(?:(.*)\.)?\((\S+) /)
  await assert.rejects(run(journeys,[(target[1]?target[1]+'.':'')+target[2]],'azweave'),/(used by|linked to)/)
})
