import test,{after} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {blankSequence,loginSuccess,loginSequence,parseSequence,editSequence,verifySequence} from '../src/core/sequence.mjs'
import {drawingSource} from '../src/core/diagram-templates.mjs'
import {runD2,disposeD2} from '../src/core/d2-engine.mjs'
import {convertMermaid,exportMermaid} from '../src/core/interchange.mjs'

after(disposeD2)
test('AW-38: native sequences resolve grouped messages to participants and exclude lifelines',async()=>{
  for(const key of ['blankSequence','loginSuccess','loginSequence']){
    const text=drawingSource(key)
    const result=await runD2({text,sourceFormat:'azweave',check:true})
    assert.deepEqual(result.warnings,[])
    const pairs=items=>items.map(({src,dst})=>[src,dst])
    assert.deepEqual(pairs(result.model.connections),pairs(parseSequence(text).messages))
    verifySequence(parseSequence(text),result)
  }
})
async function edit(text,action){
  const change=editSequence(text,action)
  change.verify(await runD2({text:change.code,check:true}))
  return change.code
}
const login=fs.readFileSync(new URL('../examples/User login.mmd',import.meta.url),'utf8')
const messages=s=>parseSequence(s).messages.map(({src,dst,label,reply,group})=>[src,dst,label,reply,group])
test('AW-22: ordered declarations, quoted text, comments and repeated occurrences stay distinct',async()=>{
  const base='shape: sequence-diagram\n# actor detail\na: "A" {shape: person} # keep\nb: "B"\na -> b: "Go #1" # original\n'
  const copied=await edit(base,{op:'duplicate',index:0})
  const literal='Review: "✓" {x} $'+'{a} • a -> b'
  const change=await edit(copied,{op:'edit',index:1,fields:{src:'b',dst:'a',label:literal,reply:true,group:''}})
  assert.deepEqual(messages(change),[['a','b','Go #1',false,''],['b','a',literal,true,'']])
  const moved=await edit(change,{op:'moveActor',index:0,to:1})
  assert.deepEqual(messages(moved),messages(change))
  assert.ok(moved.includes('# actor detail\na: "A" {shape: person} # keep'))
  const renamed=await edit(moved,{op:'actor',index:1,name:'B'})
  assert.deepEqual(parseSequence(renamed).actors.map(a=>a.name),['B','B'])
  assert.ok(renamed.includes('a: "B" {shape: person} # keep'))
  assert.equal(renamed.match(/# original/g).length,1)
  assert.throws(()=>blankSequence('bad\nactor'),/single line/)
})
test('AW-22: single-level alternatives survive import, local rendering and Mermaid export',async()=>{
  const {text,warnings}=await convertMermaid(login)
  assert.deepEqual(warnings,[])
  assert.deepEqual(messages(text),messages(loginSequence))
  const result=await runD2({text})
  verifySequence(parseSequence(text),result)
  for(const guard of ['Valid credentials','Invalid credentials'])assert.ok(result.svg.includes(guard))
  const out=await exportMermaid(text)
  assert.match(out.text,/alt Valid credentials[\s\S]*else Invalid credentials/)
  assert.ok(!out.text.includes('participant az_alt_'))
  assert.deepEqual(messages((await convertMermaid(out.text)).text),messages(text))
})
test('AW-22: create guarded paths visually, move with messages, rename, remove and prevent empty branches',async()=>{
  const wrapped=await edit(loginSuccess,{op:'wrap',index:2,end:3,name:'Login',guard:'Valid credentials'})
  const fields={src:'Server',dst:'App',label:'Access denied',reply:true}
  const branch=await edit(wrapped,{op:'addBranch',group:'az_alt_1_1',guard:'Invalid credentials',fields})
  assert.throws(()=>editSequence(branch,{op:'delete',index:4}),/at least one/)
  const full=await edit(branch,{op:'add',index:5,fields:{...fields,src:'App',dst:'User',label:'Try again',group:'az_alt_1_2'}})
  assert.deepEqual(messages(full),messages(loginSequence))
  assert.throws(()=>editSequence(full,{op:'wrap',index:0,end:2,name:'X',guard:'Y'}),/ungrouped/)
  assert.throws(()=>editSequence(full,{op:'move',index:3,delta:1}),/boundary/)
  const moved=await edit(full,{op:'moveBranch',group:'az_alt_1_2',delta:-1})
  assert.deepEqual(messages(moved).map(m=>m[2]),['Sign in','Verify credentials','Access denied','Try again','Session created','Show dashboard'])
  const renamed=await edit(moved,{op:'renameBranch',group:'az_alt_1_2',name:'Test',guard:'Expired'})
  assert.equal(parseSequence(renamed).groups[0].guard,'Expired')
  const cut=await edit(renamed,{op:'removeBranch',group:'az_alt_1_2'})
  assert.deepEqual(messages(cut),messages(wrapped))
})
test('AW-22: explicit guard moves, unsupported nesting and ordinary groups',async()=>{
  const moved=await edit(loginSequence,{op:'edit',index:5,fields:{src:'App',dst:'User',reply:true,label:'Try again',group:'az_alt_1_1'}})
  assert.deepEqual(messages(moved).slice(3,5).map(m=>m[2]),['Show dashboard','Try again'])
  const nested=login.replace('Server-->>App: Session created','alt Nested\nServer-->>App: Session created\nend')
  const flat=await convertMermaid(nested)
  assert.match(flat.warnings.join(' '),/flattened/)
  assert.equal(parseSequence(flat.text).groups.length,0)
  assert.throws(()=>parseSequence(loginSequence.replace('az_alt_1_2','unrelated')),/Code/)
  assert.throws(()=>parseSequence(loginSequence.replace('  shape: edge-group','  shape: edge-group\n  nested: {')),/Code/)
  assert.throws(()=>parseSequence('x: {shape: diamond}'),/Code/)
})

test('AW-40: annotations follow the exact occurrence and activation in both formats',async()=>{
  for(const sourceFormat of ['azweave','d2']){
    let text=drawingSource('loginSuccess',sourceFormat)
    const apply=async action=>{
      const change=editSequence(text,action)
      const result=await runD2({text:change.code,sourceFormat})
      change.verify(result)
      if(result.model)assert.deepEqual(result.warnings,[])
      text=change.code
    }
    await apply({op:'duplicate',index:1})
    await apply({op:'annotation',index:2,actor:'App',kind:'note',value:'Second attempt'})
    await apply({op:'span',index:1,end:3,actor:'Server'})
    assert.throws(()=>editSequence(text,{op:'span',index:0,end:2,actor:'User'}),/participant/)
    assert.throws(()=>editSequence(text,{op:'span',index:2,end:3,actor:'Server'}),/existing activation/)
    const key=parseSequence(text).spans[0].key
    await apply({op:'moveSpan',key,index:2,delta:-1})
    const {messages,spans}=parseSequence(text)
    assert.deepEqual(messages.map(m=>m.annotations.length),[0,1,0,0,0])
    assert.equal(messages[1].annotations[0].text,'Second attempt')
    assert.equal(spans[0].start,0)
    await apply({op:'removeSpan',key,index:1})
    await apply({op:'removeAnnotation',kind:'note',index:1})
    assert.doesNotMatch(text,/az_note|az_span/)
  }
})

test('AW-40: nested retry, wait and parent moves preserve ancestry and order',async()=>{
  let text=await edit(loginSequence,{op:'wrap',index:5,end:5,name:'Retry',guard:'Allowed'})
  text=await edit(text,{op:'annotation',index:5,actor:'App',kind:'wait',value:'30 seconds'})
  text=await edit(text,{op:'addBranch',group:'az_alt_2_1',guard:'Locked',fields:{src:'App',dst:'User',label:'Stop'}})
  text=await edit(text,{op:'moveBranch',group:'az_alt_1_2',delta:-1})
  const model=parseSequence(text)
  assert.deepEqual(model.messages.map(m=>m.label),['Sign in','Verify credentials','Access denied','Try again','Stop','Session created','Show dashboard'])
  assert.equal(model.groups[1].parent,'az_alt_1_2')
  assert.equal(model.messages[3].annotations[0].text,'Wait · 30 seconds')
  const result=await runD2({text:'# azweave: 0.7\n'+text,sourceFormat:'azweave'})
  verifySequence(model,result)
  assert.deepEqual(result.warnings,[])
  const out=await exportMermaid(text)
  assert.match(out.text,/alt Invalid credentials[\s\S]*alt Allowed[\s\S]*Note over App: Wait · 30 seconds[\s\S]*else Locked[\s\S]*end\s+else Valid credentials/)
  const cut=await edit(text,{op:'removeBranch',group:'az_alt_1_2'})
  assert.equal(parseSequence(cut).groups.length,1)
})
