import test from 'node:test'
import assert from 'node:assert/strict'
import {disposeD2} from '../src/core/d2-engine.mjs'
import {checkName,checkText,documentationLimit,encodeDocumentation,remapDocumentation} from '../src/core/library-rules.mjs'
import {createDocumentation} from '../src/core/documentation.mjs'

test.after(disposeD2)
const note=target=>({id:'about',title:'Notes',kind:'markdown',content:'Private **note**',target})

test('names stay plain diagram filenames',()=>{
  for(const name of ['',' a.d2','con.d2','a/b.d2','a\\b.d2','a.d2.',undefined])
    assert.throws(()=>checkName(name),{message:'Choose a valid file name without a path.',status:400})
  assert.throws(()=>checkName('a.txt'),{message:'Include a .d2 or .azweave filename.'})
  assert.throws(()=>checkName('.d2'),{message:'Enter a diagram name before the extension.'})
  for(const name of ['Orders.azweave','Zürich plan.d2','Old.mmd'])assert.doesNotThrow(()=>checkName(name))
})

test('diagram text and documentation have size limits',()=>{
  assert.doesNotThrow(()=>checkText('a'.repeat(8000000)))
  for(const text of ['a'.repeat(8000001),undefined])
    assert.throws(()=>checkText(text),{message:'Invalid or oversized diagram.'})
  const many=Array.from({length:70},(_,i)=>({...note({node:'api'}),id:`n${i}`,content:'é'.repeat(32000)}))
  assert.ok(JSON.stringify(many).length>documentationLimit)
  assert.throws(()=>encodeDocumentation(many),{message:'Documentation exceeds 2 MiB.',status:413})
  // The limit counts bytes, not characters.
  assert.throws(()=>encodeDocumentation(many.slice(0,40)),{status:413})
  assert.equal(encodeDocumentation([]),'{"version":1,"items":[]}\n')
})

test('node moves remap documentation targets once',()=>{
  const items=[note({node:'api'}),{...note({src:'api',dst:'db'}),id:'link'}]
  assert.equal(remapDocumentation(items,[]),undefined)
  assert.equal(remapDocumentation(items,[{from:'other',to:'azure.other'}]),undefined)
  const moved=remapDocumentation(items,[{from:'api',to:'azure.api'},{from:'db',to:'api'}])
  assert.deepEqual(moved.map(item=>item.target),[{node:'azure.api'},{src:'azure.api',dst:'api'}])
  assert.deepEqual(items[0].target,{node:'api'})
  assert.throws(()=>remapDocumentation(items,[{from:'a',to:'c'},{from:'b',to:'c'}]),/unique source and destination/)
})

test('documentation works with an asynchronous store',async()=>{
  let items=[]
  const documentation=createDocumentation({api:async(action,data)=>{
    if(action==='read')return {text:'api -> db',revision:'r'}
    if(action==='saveDocumentation')items=data.items
    return {revision:'r',documentationRevision:String(items.length),items}
  }})
  const at={name:'Docs.d2',revision:'r',documentationRevision:'0'}
  const saved=await documentation({action:'set',...at,item:note({node:'api'})})
  assert.deepEqual(saved.items.map(({id,resolved})=>[id,resolved]),[['about',true]])
  await assert.rejects(documentation({action:'set',...at,item:note({node:'gone'})}),{status:409})
  await assert.rejects(documentation({action:'set',...at,documentationRevision:'1',item:note({node:'gone'})}),/Node missing/)
})
