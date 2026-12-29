import test from 'node:test'
import assert from 'node:assert/strict'
import {createPreview} from '../src/browser/preview.mjs'

// Stand-ins for the two browser workers. The test decides when TALA answers.
function setup(){
  const calls=[]
  let settle
  const tala={
    call(action,request){
      calls.push('tala '+request.text)
      return new Promise((resolve,reject)=>{settle={resolve,reject}})
    },
    stop(){settle?.reject(Object.assign(Error('stopped'),{stopped:true}))}
  }
  let draw=async()=>({layout:'elk',warnings:[]})
  const engine={call:async(action,data)=>action==='draw'?draw(data):undefined}
  const preview=createPreview({engine,tala,timeout:1,budget:5000})
  return {preview,calls,finish:result=>settle.resolve(result),whileDrawing(act){draw=async()=>{await act();return {layout:'elk'}}}}
}
const text='# @layout tala\na -> b',layout={layout:'tala',svg:'<svg/>'}

test('a slow TALA layout shows ELK, and asking again joins it',async()=>{
  const {preview,calls,finish}=setup()
  const interim=await preview({text})
  assert.equal(interim.pending,true)
  assert.match(interim.warnings.at(-1).message,/TALA is still arranging/)
  const waiting=preview({text,wait:true})
  finish(layout)
  assert.deepEqual(await waiting,layout)
  assert.deepEqual(await preview({text}),layout)
  assert.deepEqual(calls,['tala '+text])
})

test('a TALA layout that finishes while ELK is drawn is the answer',async()=>{
  const {preview,finish,whileDrawing}=setup()
  whileDrawing(async()=>{
    finish(layout)
    await new Promise(setImmediate)
  })
  assert.deepEqual(await preview({text}),layout)
})

test('a TALA layout stopped while ELK is drawn is not reported as pending',async()=>{
  const {preview,calls,finish,whileDrawing}=setup()
  const newer='# @layout tala\nc -> d'
  let other
  whileDrawing(async()=>{
    whileDrawing(async()=>{})
    other=preview({text:newer,wait:true})
    await new Promise(setImmediate)
  })
  const interrupted=await preview({text})
  assert.equal(interrupted.layout,'elk')
  assert.equal(interrupted.pending,undefined)
  assert.match(interrupted.warnings.at(-1).message,/interrupted or took too long/)
  finish(layout)
  assert.deepEqual(await other,layout)
  assert.deepEqual(calls,['tala '+text,'tala '+newer])
})

test('an edit offers the arrangements shown last, which the page never receives',async()=>{
  const requests=[]
  let settle
  const tala={call:(action,request)=>{requests.push(request);return new Promise(resolve=>settle=resolve)},stop(){}}
  const preview=createPreview({engine:{call:async()=>({layout:'elk',warnings:[]})},tala,timeout:1000,budget:5000})
  const arrangement={shapes:{a:{}},edges:{},groups:{}}
  const first=preview({text})
  settle({...layout,arrangement})
  assert.deepEqual(await first,layout)
  assert.equal(requests[0].arrangement,true)
  assert.equal(requests[0].candidates,undefined)
  // The stored layout answers again without its arrangement, and keeps it for the next edit.
  assert.deepEqual(await preview({text}),layout)
  const pinned=text+'\n# @azweave {"version":1,"positions":{"a":[0,0],"b":[0,200]}}'
  const moved=preview({text:pinned})
  settle({...layout,arrangement:{...arrangement,reused:true}})
  // The page hears only that the drawing was kept.
  assert.deepEqual(await moved,{...layout,kept:true})
  assert.deepEqual(requests[1].candidates,[arrangement])
  // An edit without positions is offered them too.
  const edited=preview({text:text+'\nb -> c'})
  settle({...layout,arrangement:{...arrangement,reused:true}})
  assert.deepEqual(await edited,{...layout,kept:true})
  assert.equal(requests[2].candidates.length,2)
  // Reapply layout asks for TALA: no arrangement is offered, and the kept drawing is not the answer.
  const again=preview({text:text+'\nb -> c',fresh:true})
  settle({...layout,arrangement})
  assert.deepEqual(await again,layout)
  assert.equal(requests[3].candidates,undefined)
  assert.equal(requests[3].fresh,undefined)
  assert.deepEqual(await preview({text:text+'\nb -> c'}),layout)
  assert.equal(requests.length,4)
  // Another file is arranged by TALA the first time it is shown.
  const other=preview({text:text+'\nb -> c',name:'Other.d2'})
  settle({...layout,arrangement})
  await other
  assert.equal(requests[4].candidates,undefined)
})

test('Reapply layout on a slow diagram shows a stand-in, never the drawing kept before',async()=>{
  const {preview,calls,finish}=setup()
  assert.equal((await preview({text})).pending,true)
  finish({...layout,arrangement:{shapes:{},edges:{},groups:{},reused:true}})
  await new Promise(setImmediate)
  assert.equal((await preview({text})).kept,true)
  const again=await preview({text,fresh:true})
  assert.equal(again.pending,true)
  assert.equal(again.kept,undefined)
  assert.deepEqual(calls,['tala '+text,'tala '+text])
})
