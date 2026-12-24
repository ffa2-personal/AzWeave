import {test,after} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {disposeD2} from '../src/core/d2-engine.mjs'
import {inspectVisual,previewVisual,renderVisual} from '../src/core/visual-edits.mjs'
import {visualEdit} from '../src/server/visual-schema.mjs'
import {writeViews} from '../src/core/named-views.mjs'
import {labelLiteral} from '../src/core/node-label.mjs'

after(disposeD2)
const edit=(id,label)=>visualEdit.parse({kind:'connectionLabel',id,label})
const inventory=({edges})=>edges.map(({id,src,dst,label})=>[id,src,dst,label])
const heading='## Order intake\n\n- First item\n- Second item\n\n| A | B |\n|---|---|\n| X | Y |'
const query='SELECT name,\n  region\nFROM orders'
const more='brief: '+labelLiteral({format:'markdown',content:heading})+'\nquery: '+labelLiteral({format:'code',language:'sql',content:query})+
  '\nsticky_note: Reminder {shape: page; style.fill: "#FFF1B7"}\n# @explain {"version":1,"links":[["brief","api"]]}\n'
const view={id:'view-1',name:'Order intake',preset:'selection',include:['api','brief','query','sticky_note'],exclude:[],collapsed:[]}

test('Orders connection label changes independently of protocol and question records',async()=>{
  const text=readFileSync('examples/Orders platform.azweave','utf8'),format='azweave'
  const original=await inspectVisual({text,format})
  const edge=original.edges.find(e=>e.src==='platform.api'&&e.dst==='platform.db')
  const next=await previewVisual({text,format},edit(edge.id,'Write order'))
  assert.equal(next.text,text.replace('api -> db: TDS {','api -> db: "Write order" {'))
  assert.deepEqual(next.edgeIds,original.edges.map(e=>e.id))
  assert.equal(next.edgeIds.length,8)
})
test('a reverse arrow keeps its operation ID and attached decision when renamed',async()=>{
  const {source:text}=JSON.parse(readFileSync('test/conformance/v03.json','utf8'))
  const format='azweave',before=await inspectVisual({text,format})
  const target=before.edges.find(e=>e.label==='Write')
  const next=await previewVisual({text,format},edit(target.id,'Save order'))
  assert.equal(next.text,text.replace('db <- api: Write {','db <- api: "Save order" {'))
  assert.deepEqual(next.edgeIds,before.edges.map(e=>e.id))
})

test('inline and indexed labels replace only the declared value and preserve styling',async()=>{
  for(const text of ['a -> b: {label: Write; style.stroke: red}\n','a -> b\n(a -> b)[0].label: Write # keep\n']){
    const doc={text,format:'d2'}
    const {edges:[target]}=await inspectVisual(doc)
    const next=await previewVisual(doc,edit(target.id,'Save order'))
    assert.equal(next.text,text.replace('Write','"Save order"'))
  }
})

for(const format of ['d2','azweave']){
  const header=format==='azweave'?'# azweave: 0.7\n':''
  test(format+' exact parallel label edit, clear, add, escaping and stale targets',async()=>{
    const text=(header+'# Keep TDS\nteam: {api -> db: TDS; api -> db: TDS {style.stroke: red}; api -> db}\n').replaceAll('\n','\r\n')
    const original=await inspectVisual({text,format})
    const [first,second,third]=original.edges
    const label='Write "order" $5 #1; x -> y'
    const changed=await previewVisual({text,format},edit(second.id,label))
    const expected=inventory(original)
    expected[1][3]=label
    assert.deepEqual(inventory(await inspectVisual(changed)),expected)
    assert.ok(changed.text.startsWith(header.replaceAll('\n','\r\n')+'# Keep TDS\r\nteam: {api -> db: TDS;'))
    const cleared=await previewVisual(changed,edit(first.id,''))
    const added=await previewVisual(cleared,edit(third.id,'Third'))
    assert.deepEqual((await inspectVisual(added)).edges.map(e=>e.label),['',label,'Third'])
    await assert.rejects(previewVisual(added,edit('missing','x')),/connection/i)
    const chain={text:header+'a -> b -> c: Chain\n',format}
    await assert.rejects(previewVisual(chain,edit((await inspectVisual(chain)).edges[0].id,'Only first')),/Code/)
  })
  test(format+' named views preserve visible Markdown, indentation, notes, links and scope',async()=>{
    const base=header+'api: Orders API\ndb: Hidden DB\napi -> db: Hidden write\n'+more
    const project=include=>renderVisual({text:writeViews(base,[{...view,include}]),format},{view:view.id})
    const r=await project(view.include)
    const md=r.shapes.find(n=>n.language==='markdown'),sql=r.shapes.find(n=>n.type==='code')
    assert.equal(md?.label,heading)
    assert.equal(sql?.label,query)
    assert.equal(sql.language,'sql')
    assert.ok(r.shapes.some(n=>n.type==='page'&&n.label==='Reminder'))
    assert.ok(r.svg.includes('md-native')&&r.svg.includes('text-mono')&&r.svg.includes('explanatory'))
    assert.ok(!r.svg.includes('## Order intake')&&!r.svg.includes('Hidden DB'))
    assert.equal(r.edges.length,0)
    const hidden=await project(['api'])
    assert.ok(!/Order intake|Reminder|SELECT name|explanatory/.test(hidden.svg))
    assert.equal(hidden.shapes.length,1)
  })
}
