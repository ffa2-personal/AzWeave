import test,{after} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,readdirSync} from 'node:fs'
import {D2} from '@d2lang/d2'
import {snippets,starters} from '../src/core/d2-source.mjs'
import {drawings,drawingSource} from '../src/core/diagram-templates.mjs'
import {blankSequence,loginSequence,loginSuccess,parseSequence} from '../src/core/sequence.mjs'
import {convertMermaid,exportMermaid} from '../src/core/interchange.mjs'
import {compileAzWeave} from '../src/core/azweave.mjs'
import {runD2,disposeD2} from '../src/core/d2-engine.mjs'
import {layoutIssues} from '../src/core/layout-check.mjs'

after(disposeD2)

// D2 0.12 warns about names it removes in 1.0. Nothing AzWeave writes, offers
// as a template or teaches in its guide may use one.
test('templates, snippets, conversions and guide examples use no deprecated D2 syntax',async t=>{
  const d2=new D2()
  t.after(()=>d2.dispose())
  const sources={'blank sequence':blankSequence('Customer'),'login':loginSuccess,'login branches':loginSequence}
  for(const [name,text] of Object.entries(snippets))sources['snippet '+name]=text.replaceAll('$id','item')
  for(const [name,text] of Object.entries(starters))sources['starter '+name]=text
  for(const key of Object.keys(drawings))for(const format of ['d2','azweave']){
    const text=drawingSource(key,format)
    sources[`drawing ${key} ${format}`]=format==='azweave'?compileAzWeave(text).text:text
  }
  sources['Mermaid sequence']=(await convertMermaid('sequenceDiagram\n  participant A\n  participant B\n  A->>B: Hello\n  B-->>A: Hi\n')).text
  for(const file of readdirSync('examples').filter(f=>f.endsWith('.azweave')))sources['example '+file]=compileAzWeave(readFileSync('examples/'+file,'utf8')).text
  let n=0
  for(const [,code] of readFileSync('docs/D2.md','utf8').matchAll(/```d2\n([\s\S]*?)```/g))sources['guide example '+(++n)]=code
  const found=[]
  for(const [name,text] of Object.entries(sources)){
    const {diagnostics}=await d2.validate(text)
    for(const {severity,message} of diagnostics)if(severity==='warning'&&/deprecated|legacy|removed in D2/.test(message))found.push(name+': '+message)
  }
  assert.deepEqual(found,[])
})

const forms=['layout: sequence','shape: sequence-diagram','shape: sequence_diagram']

test('a sequence is recognised however it is declared',async()=>{
  for(const head of forms){
    const text=head+'\nuser: Customer {shape: person}\napi: API\nuser -> api: Sign in\n'
    const result=await runD2({text,boardDetails:'inventory'})
    assert.equal(result.sequence,true,head)
    // A participant keeps the size the sequence gives it, and nothing is checked as an architecture.
    assert.notDeepEqual(result.shapes.filter(s=>s.type==='person').map(s=>[s.width,s.height]),[[58,66]],head)
    assert.deepEqual(layoutIssues(result,text).notes,['Sequence diagrams are not checked.'],head)
    // As a board, and as a shape inside a diagram whose messages the router leaves alone.
    const board=await runD2({text:`a -> b\nlayers: {talk: {${head}; p -> q: hi}}\n`,boardDetails:'inventory'})
    assert.equal(board.boards[0].sequence,true,head)
    const inside=await runD2({text:`# @layout elk\n# @routing clear\nq -> s\ns: {${head}; x -> y: msg}\n`})
    assert.deepEqual(inside.routing.boxes.map(b=>b.id),['q','s'],head)
    assert.deepEqual(inside.routing.unrouted,[],head)
  }
})

test('the sequence editor and conversions read both declarations and write the current one',async()=>{
  const body='\na: "A"\nb: "B"\na -> b: "Go"\n'
  for(const head of forms.slice(0,2)){
    const model=parseSequence(head+body)
    assert.deepEqual([model.actors.map(a=>a.id),model.messages.length],[['a','b'],1],head)
    assert.match(await exportMermaid(head+body).then(r=>r.text),/^sequenceDiagram/,head)
    // Messages in a phase belong to the participants, not to the phase.
    const {model:{connections}}=compileAzWeave(`# azweave: 0.2\n${head}\nuser: Customer\napi: API {service: azure.app-service}\ng: Phase {\n  shape: edge-group\n  api -> user: Done\n}\n`)
    assert.deepEqual(connections.map(c=>[c.src,c.dst]),[['api','user']],head)
  }
  assert.ok(blankSequence('Customer').startsWith('layout: sequence\n'))
  assert.ok((await convertMermaid('sequenceDiagram\n  A->>B: Hello\n')).text.startsWith('layout: sequence\n'))
  // A participant called layout is renamed, since D2 reserves the word.
  assert.doesNotMatch((await convertMermaid('flowchart LR\n  layout --> api\n')).text,/^layout\b/m)
})
