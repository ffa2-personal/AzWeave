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

test('a fully pinned edit offers the arrangements shown last, which the page never receives',async()=>{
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
  assert.deepEqual(await moved,layout)
  assert.deepEqual(requests[1].candidates,[arrangement])
})
