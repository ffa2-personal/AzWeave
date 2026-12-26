import test,{after} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runD2,disposeD2} from '../src/core/d2-engine.mjs'
import {convertMermaid,exportMermaid} from '../src/core/interchange.mjs'
import {flowRoles,flowChecks,blankFlow,mortgageFlow,planFlow} from '../src/core/flowchart.mjs'

after(disposeD2)
async function graph(text){
  const result=await runD2({text})
  const nodes=new Map(result.shapes.map(n=>[n.id,n]))
  return {...result,nodes,checks:flowChecks(nodes,result.edges,flowRoles(text))}
}
async function edit(text,action){
  const change=planFlow(text,await graph(text),action)
  change.verify(await graph(change.code))
  return change.code
}
test('Mortgage intake round trips as six steps with a valid retry and labelled outcomes',async()=>{
  const native=readFileSync(new URL('../examples/Mortgage intake.azweave',import.meta.url),'utf8').replaceAll('\r\n','\n')
  assert.equal(native,'# azweave: 0.7\n'+mortgageFlow)
  const rendered=await runD2({text:native,sourceFormat:'azweave'})
  assert.deepEqual(rendered.shapes.map(n=>n.id).sort(),['begin','complete','finish','request','review','submit'])
  assert.equal(rendered.edges.length,6)
  const g=await graph(mortgageFlow)
  assert.equal(g.nodes.size,6)
  assert.equal(g.edges.length,6)
  assert.deepEqual(g.checks,[])
  const split=await edit(mortgageFlow,{op:'split',id:'(complete -> review)[0]',kind:'Process',label:'Verify identity'})
  const changed=await edit(split,{op:'update',id:'flow_process',kind:'Document',label:'Check "ID"'})
  const {edges,nodes,checks}=await graph(changed)
  assert.equal(nodes.get('flow_process').type,'document')
  assert.equal(edges.find(e=>e.dst==='flow_process').label,'Yes')
  assert.equal(edges.find(e=>e.src==='flow_process').label,'')
  assert.deepEqual(checks,[])
})
test('Parallel occurrence IDs, reversal, deletion and unrelated comments survive edits',async()=>{
  const src=mortgageFlow+'complete -> review: "Yes" # parallel\n'
  const {checks}=await graph(src)
  assert.equal(checks[0].id,'(complete -> review)[1]')
  const next=await edit(src,{op:'edge',id:checks[0].id,src:'review',dst:'submit',label:'Return'})
  assert.match(next,/review -> submit: "Return" # parallel/)
  assert.match(next,/complete -> review: "Yes"/)
  const result=await graph(await edit(next,{op:'delete',id:'review'}))
  assert.equal(result.nodes.size,5)
  assert.equal(result.edges.length,4)
  assert.deepEqual(result.checks.map(f=>f.id).sort(),['complete','finish'])
})
test('Generic ovals have no implicit Start role and reachability waits for a Start',async()=>{
  let text='a: A {shape: oval}\nb: B {shape: oval}\na -> b\n'
  assert.equal(flowRoles(text),null)
  assert.equal((await graph(text)).checks.length,2)
  for(const [id,kind] of [['a','End'],['b','Start']])text=await edit(text,{op:'update',id,kind,label:kind})
  const g=await graph(text)
  assert.deepEqual(g.checks.map(f=>f.message),['End has an outgoing connection','Start has an incoming connection','Unreachable from Start'])
  assert.match((await exportMermaid(text)).warnings.join(' '),/Start and End/)
})
test('Unsupported annotations, chained links, changed topology and stale metadata fail safely',async()=>{
  for(const text of ['a -> b -> c','a -> b: Test {style.stroke: red}','a -> b\n(a -> b)[0].style.stroke: red']){
    const g=await graph(text)
    assert.throws(()=>planFlow(text,g,{op:'split',id:g.edges[0].id,kind:'Process',label:'New'}),/Code/)
  }
  const plan=planFlow(blankFlow,await graph(blankFlow),{op:'add',kind:'Process',label:'Hello'})
  assert.throws(()=>plan.verify({shapes:[],edges:[]}),/differs/)
  assert.throws(()=>flowRoles('# @flowchart {"version":2,"roles":{}}'),/metadata/)
})
test('Converted Mermaid decisions stay editable and a missing outcome points at its connector',async()=>{
  const original='flowchart LR\nA[Submit] --> B{Ready?}\nB --> C[Review]'
  const {text}=await convertMermaid(original)
  const change=await edit(text,{op:'update',id:'B',kind:'Decision',label:'Complete?'})
  const g=await graph(change)
  assert.equal(g.nodes.get('B').label,'Complete?')
  assert.ok(g.checks.some(c=>c.id==='(B -> C)[0]'))
  const down=await edit(change,{op:'direction',value:'down'})
  assert.match(down,/direction: down/)
})

test('Disconnecting or retargeting an implicit D2 endpoint keeps its original step',async()=>{
  const src='a -> b: Yes\nc: Other\n'
  const changed=await edit(src,{op:'edge',id:'(a -> b)[0]',src:'a',dst:'c',label:'Yes'})
  assert.deepEqual([...(await graph(changed)).nodes.keys()].sort(),['a','b','c'])
  const result=await graph(await edit(src,{op:'unlink',id:'(a -> b)[0]'}))
  assert.equal(result.edges.length,0)
  assert.equal(result.nodes.size,3)
})

test('A reversed D2 arrow follows its arrowhead and undirected lines give no reachability',async()=>{
  const src=mortgageFlow.replace('begin -> submit','submit <- begin')
  assert.deepEqual((await graph(src)).checks,[])
  const broken=await graph(src.replace('review -> finish','review -- finish'))
  assert.deepEqual(broken.checks,[{id:'finish',message:'Unreachable from Start'}])
})

test('Role changes and pinned additions survive edits without changing unrelated comments',async()=>{
  const text=mortgageFlow+'# untouched\n'
  const added=await edit(text,{op:'add',kind:'Start',label:'Another start',point:[72,128]})
  assert.deepEqual((await graph(added)).nodes.get('flow_start').pos,{x:72,y:128})
  assert.equal(flowRoles(added).get('flow_start'),'Start')
  const changed=await edit(added,{op:'update',id:'flow_start',kind:'Process',label:'Check'})
  assert.ok(!flowRoles(changed).has('flow_start'))
  assert.match(changed,/# untouched\n/)
  const noPin=await edit(changed,{op:'delete',id:'flow_start'})
  assert.doesNotMatch(noPin,/flow_start/)
  const stale=text.replace('"begin":"Start"','"submit":"Start"')
  const g=await graph(stale)
  assert.throws(()=>planFlow(stale,g,{op:'direction',value:'down'}),/role for submit/)
})
test('Visual edits work on CRLF source and keep its line endings',async()=>{
  const crlf=mortgageFlow.replaceAll('\n','\r\n'),bareLf=/(?<!\r)\n/
  const actions=[
    {op:'update',id:'submit',kind:'Document',label:'Send form'},
    {op:'delete',id:'request'},
    {op:'direction',value:'right'},
    {op:'edge',id:'(complete -> review)[0]',src:'complete',dst:'review',label:'Approved'},
    {op:'split',id:'(review -> finish)[0]',kind:'Process',label:'Sign'},
    {op:'unlink',id:'(request -> submit)[0]'},
    {op:'add',kind:'Process',label:'Archive',src:'review',point:[40,40]}
  ]
  for(const action of actions){
    const code=await edit(crlf,action)
    assert.doesNotMatch(code,bareLf,action.op)
    assert.equal(code.replaceAll('\r\n','\n'),await edit(mortgageFlow,action),action.op)
  }
  const plain=await edit('a: A\r\nb: B\r\na -> b\r\n',{op:'add',kind:'End',label:'Done',src:'b'})
  assert.doesNotMatch(plain,bareLf)
  assert.match(plain,/^# @flowchart \{[^\r\n]*\}\r\na: A\r\n/)
})
