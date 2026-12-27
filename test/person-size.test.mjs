import assert from 'node:assert/strict'
import test,{after} from 'node:test'
import {runD2,inspectD2,disposeD2} from '../src/core/d2-engine.mjs'
import {layoutIssues} from '../src/core/layout-check.mjs'
import {D2} from '@d2lang/d2'
import {sizePeople,sizePeopleOnce} from '../src/core/person-size.mjs'

after(disposeD2)
const sizes=result=>Object.fromEntries(result.shapes.filter(s=>s.type==='person').map(s=>[s.id,[s.width,s.height]]))

test('a person keeps one size and its proportions however long its name is',async()=>{
  for(const layout of ['tala','elk','dagre'])for(const name of ['Bo','Customer','Contoso Outdoors store manager'])
    assert.deepEqual(sizes(await runD2({text:`# @layout ${layout}\nuser: ${name} {shape: person}\nuser -> api\n`})),{user:[58,66]},layout+' '+name)
  const text='# azweave: 0.2\n# @layout elk\nuser: Customer with a very long name {shape: person}\nuser -> api\n'
  assert.deepEqual(sizes(await runD2({text,sourceFormat:'azweave'})),{user:[58,66]})
  // MCP reviews measure the same drawing.
  assert.deepEqual(sizes(await inspectD2(text,'azweave')),{user:[58,66]})
})

test('a size the author set on a person is kept',async()=>{
  const text='# @layout elk\na: Customer {shape: person; width: 120; height: 90}\nb: Customer {shape: person}\nb.width: 100\nb.height: 80\n'
  assert.deepEqual(sizes(await runD2({text})),{a:[120,90],b:[100,80]})
})

test('people on every board and inside groups get the same size',async()=>{
  const result=await runD2({text:'# @layout elk\ng: { user: Inner customer name {shape: person} }\nlayers: { next: { other: Another customer {shape: person} } }\n',boardDetails:'inventory'})
  assert.deepEqual(sizes(result),{'g.user':[58,66]})
  assert.deepEqual(sizes(result.boards[0]),{other:[58,66]})
})

test('long names under people stay readable in every layout',async()=>{
  for(const layout of ['tala','elk','dagre'])for(const direction of ['right','down'])for(const routing of ['','# @routing clear\n']){
    const text=`# @layout ${layout}\n${routing}direction: ${direction}\na: Customer with a long name {shape: person}\nb: Another long customer name {shape: person}\nc: Partner {shape: person}\na -> api: Order\nb -> api: Order\nc -> api\n`
    const result=await runD2({text})
    // D2's own routes can already cross a name or share a line at any size.
    if(routing)assert.deepEqual(layoutIssues(result,text).issues,[],`${layout} ${direction} ${routing}`)
    const labels=[...result.svg.matchAll(/<text x="([\d.-]+)" y="([\d.-]+)"[^>]*text-bold[^>]*>([^<]+)</g)].map(([,x,y,s])=>({x:+x,y:+y,w:s.length*7}))
    for(const [i,p] of labels.entries())for(const q of labels.slice(i+1))
      assert.ok(Math.abs(p.y-q.y)>=16||Math.abs(p.x-q.x)>=(p.w+q.w)/2,`${layout} ${direction}: names overlap`)
  }
})

test('a figure stays wide where the layout leaves no room for its name',async()=>{
  const text='# @layout dagre\ndirection: down\na: Customer with a long name {shape: person}\nb: Another long customer name {shape: person}\na -> api\nb -> api\n'
  const {a,b}=sizes(await runD2({text}))
  assert.ok(a[0]>150&&b[0]>150)
})

test('sizing people leaves source ranges and sequence diagrams alone',async()=>{
  const text='user: Customer {shape: person}\napi: API\nuser -> api: Order\n'
  assert.deepEqual((await runD2({text})).fragments.statements.map(([from,to])=>text.slice(from,to)),text.trim().split('\n'))
  assert.equal((await runD2({text,move:{ids:['user'],rename:'buyer'}})).text,text.replaceAll('user','buyer'))
  const sequence=await runD2({text:'shape: sequence_diagram\n'+text})
  assert.notDeepEqual(sizes(sequence),{user:[58,66]})
})

test('a slow layout arranges a diagram with people once',async t=>{
  const d2=new D2(),layouts=[]
  t.after(()=>d2.dispose())
  const engine={compile(text,options){layouts.push(options.layout);return d2.compile(text,options)}}
  const text='user: Customer {shape: person}\napi: API\nuser -> api: Order\n',options={layout:'tala',pad:32}
  const once=await sizePeopleOnce(engine,text,options)
  // ELK reads the author's text. Only the sized diagram goes to the slow layout.
  assert.deepEqual(layouts,['elk','tala'])
  const twice=await sizePeople(d2,text,options,await d2.compile(text,options))
  assert.deepEqual(once.diagram,twice.diagram)
  assert.deepEqual(once.graph.ast,twice.graph.ast)
  // No figure to size: the author's text is laid out as it is, without looking again.
  for(const plain of ['person: Not a figure\napi: API\n','shape: sequence_diagram\n'+text]){
    layouts.length=0
    assert.equal(await sizePeopleOnce(engine,plain,options),'plain')
    assert.deepEqual(layouts,['elk'])
  }
  // Names that would collide keep the engine's own sizes.
  layouts.length=0
  const crowded='direction: down\na: Customer with a long name {shape: person}\nb: Another long customer name {shape: person}\na -> api\nb -> api\n'
  assert.equal(await sizePeopleOnce(engine,crowded,{layout:'dagre',pad:32}),'plain')
  assert.deepEqual(layouts,['elk','dagre'])
  // Nothing is known without the word, or when ELK cannot read the source.
  layouts.length=0
  assert.equal(await sizePeopleOnce(engine,'api: API\n',options),null)
  assert.deepEqual(layouts,[])
  assert.equal(await sizePeopleOnce(engine,'user: {shape: person}\nuser -> {',options),null)
})
