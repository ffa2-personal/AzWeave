import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {disposeD2} from '../src/core/d2-engine.mjs'

const dir=fs.mkdtempSync(join(tmpdir(),'azweave-docs-'))
process.env.AZWEAVE_DIR=dir
const {documentation}=await import('../src/server/documentation.mjs')
test.after(async()=>{await disposeD2();fs.rmSync(dir,{recursive:true,force:true})})

const note={id:'about',kind:'markdown',title:'Overview',content:'**PRIVATE** [example](https://example.invalid)',target:{node:'db'}}
const code={id:'query',kind:'code',language:'sql',title:'Sample',content:'SELECT 1',target:{src:'api',dst:'db'}}
const tags=({revision,documentationRevision})=>({revision,documentationRevision})
function library(name,text){
  const path=join(dir,name)
  fs.writeFileSync(path,text)
  return {
    call:(action,args={})=>documentation({name,action,...args}),
    write:value=>fs.writeFileSync(path,value),
    read:()=>fs.readFileSync(path,'utf8')
  }
}

test('metadata is private by default, get and export include only selected content, updates require both revisions',async()=>{
  const source='# @layout elk\ndb <- api: Save\n'
  const {call,read,write}=library('Orders.d2',source)
  const none=await call('list')
  assert.deepEqual(none.items,[])
  const one=await call('set',{...tags(none),item:note})
  assert.doesNotMatch(JSON.stringify(one),/PRIVATE|content/)
  await assert.rejects(call('set',{...tags(none),item:code}),{status:409})
  const two=await call('set',{...tags(one),item:code})
  assert.deepEqual(two.items.map(item=>[item.id,item.resolved]),[['about',true],['query',true]])
  assert.deepEqual(await call('list'),two)
  assert.deepEqual((await call('get',{id:'about'})).items,[{...note,resolved:true}])
  assert.equal(read(),source)
  const preview=await call('export',{...tags(two),ids:['query']})
  assert.deepEqual(preview.items,[{...code,resolved:true}])
  assert.doesNotMatch(JSON.stringify(preview),/PRIVATE|about/)
  assert.deepEqual((await call('export',{...tags(two),ids:['query','about']})).items.map(i=>i.id),['query','about'])
  for(const ids of [undefined,[],['query','query'],['query','missing']])
    await assert.rejects(call('export',{...tags(two),ids}))
  await assert.rejects(call('export',{...tags(one),ids:['query']}),{status:409})
  await assert.rejects(call('remove',{id:'query',revision:two.revision}),{status:409})
  write(source+'# changed\n')
  await assert.rejects(call('remove',{...tags(two),id:'query'}),{status:409})
  await assert.rejects(call('export',{...tags(two),ids:['query']}),{status:409})
})

test('parallel calls require operation IDs and remain addressable after reordering',async()=>{
  const first='api -> db: Read {operation: read-order}'
  const second='db <- api: Write {operation: write-order}'
  const source=(...calls)=>['# azweave: 0.3','# @layout elk',...calls].join('\n')
  const {call,write}=library('Parallel.azweave',source(first,second))
  const start=tags(await call('list'))
  await assert.rejects(call('set',{...start,item:code}),/Parallel/)
  const named={...code,target:{operation:'write-order'}}
  await call('set',{...start,item:named})
  write(source(second,first))
  assert.deepEqual((await call('get',{id:'query'})).items,[{...named,resolved:true}])
  write(source(first))
  const broken=await call('list')
  assert.equal(broken.items[0].resolved,false)
  assert.match(broken.items[0].reason,/operation/)
  assert.equal((await call('get',{id:'query'})).items[0].content,code.content)
  await assert.rejects(call('export',{...tags(broken),ids:['query']}),/operation/)
  const fixed=await call('set',{...tags(broken),item:code})
  assert.equal(fixed.items[0].resolved,true)
  assert.equal(fixed.items.length,1)
  write(source(first,second))
  assert.equal((await call('list')).items[0].resolved,false)
})

test('broken diagrams and dangling notes can be inspected and removed without executing snippets',async()=>{
  const {write,call}=library('Invalid.d2','# @layout elk\napi -- db')
  const first=tags(await call('list'))
  await assert.rejects(call('set',{...first,item:code}),/Directed/)
  await assert.rejects(call('set',{...first,item:{...code,target:{operation:'missing'}}}),/operation/)
  await call('set',{...first,item:note})
  write('# @layout elk\napi')
  assert.match((await call('list')).items[0].reason,/Node/)
  write('db: {')
  const broken=await call('get',{id:'about'})
  assert.equal(broken.items[0].content,note.content)
  assert.match(broken.items[0].reason,/compiles/)
  assert.deepEqual((await call('remove',{...tags(broken),id:'about'})).items,[])
  await assert.rejects(call('get',{id:'about'}),{status:404})
})

test('closed item schema rejects invalid or surplus fields before persisting',async()=>{
  const {call}=library('Schema.d2','# @layout elk\napi -> db')
  const original=await call('list')
  for(const patch of [
    {id:'bad id'},{id:'null'},{kind:'html'},{title:'two\nlines'},{title:'x'.repeat(161)},
    {content:''},{content:'a'.repeat(32769)},{language:'sql script'},{language:undefined},
    {kind:'markdown',language:'sql'},{target:{node:'db',operation:'query'}},{target:{src:'api'}},
    {target:{node:'db',extra:true}},{target:{operation:'a.b'}},{resolved:true},{path:'private'}
  ])await assert.rejects(call('set',{...tags(original),item:{...code,...patch}}))
  assert.deepEqual(await call('list'),original)
})
