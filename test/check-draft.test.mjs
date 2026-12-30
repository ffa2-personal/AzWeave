import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js'
import {stampCopy} from '../src/core/studio-origin.mjs'
import {sha256} from '../src/core/digest.mjs'

async function start(t,flags=[]){
  const dir=fs.mkdtempSync(join(tmpdir(),'azweave-draft-'))
  const client=new Client({name:'draft-test',version:'1'})
  await client.connect(new StdioClientTransport({command:process.execPath,args:[join(import.meta.dirname,'..','mcp.mjs'),...flags],env:{...process.env,AZWEAVE_DIR:dir}}))
  t.after(async()=>{await client.close();fs.rmSync(dir,{recursive:true,force:true,maxRetries:5})})
  const raw=(name,args)=>client.callTool({name,arguments:args})
  return {client,dir,raw,call:async(name,args)=>(await raw(name,args)).structuredContent}
}
const text=fs.readFileSync(new URL('../examples/Orders platform.azweave',import.meta.url),'utf8')
const map={expectedNodes:['platform.api','platform.db'],expectedEdges:[{src:'platform.api',dst:'platform.db'}]}

test('one read-only call gives what compile, review and layout give',async t=>{
  const {client,dir,call}=await start(t,['--read-only'])
  const tool=(await client.listTools()).tools.find(({name})=>name==='check_draft')
  assert.equal(tool.annotations.readOnlyHint,true)
  const all=await call('check_draft',{text,...map})
  const compiled=await call('compile_azweave',{text,...map}),review=await call('review_design',{text,detail:'summary'}),layout=await call('check_layout',{text})
  assert.equal(Object.keys(all)[0],'endReplyWith')
  for(const key of ['endReplyWith','forCustomer','forUs','agreed','proposed'])assert.deepEqual(all[key],review[key],key)
  assert.deepEqual([all.ask.question,all.ask.why],[review.ask.question,review.ask.why])
  assert.deepEqual([all.coverage,all.scope],['matched',compiled.scope])
  assert.equal(all.layout.total,layout.total)
  assert.deepEqual([all.saved,all.status,all.blockers],[false,'open-items',[]])
  assert.equal(all.notChecked.some(line=>/^Layout/.test(line)),false)
  assert.ok(all.notChecked.some(line=>/evaluate_architecture/.test(line)))
  const size=value=>JSON.stringify(value).length
  assert.ok(size(all)<(size(compiled)+size(review)+size(layout))/2,'The result is not short: '+size(all))
  assert.deepEqual(fs.readdirSync(dir),[])
})
test('blockers come first and are never called open items',async t=>{
  const {call}=await start(t)
  const missing=await call('check_draft',{text,expectedNodes:['cache'],expectedEdges:[{src:'platform.api',dst:'cache'}]})
  assert.deepEqual([missing.status,missing.coverage],['blocked','missing'])
  assert.deepEqual(missing.blockers.map(b=>[b.kind,b.id]),[['missing-component','cache'],['missing-connection','platform.api -> cache']])
  assert.match(missing.next,/Correct/)
  const conflict=await call('check_draft',{text:`# azweave: 0.7\napi: {service: azure.app-service; identity: none}\ndb: {service: azure.sql-database}\napi -> db: Read {authentication: managed-identity}\n`})
  assert.equal(conflict.status,'blocked')
  assert.ok(conflict.blockers.some(b=>b.kind==='conflict'&&b.id==='app-sql-identity'))
  // Without a map nothing vouches for the connections.
  assert.equal(conflict.coverage,'unknown')
  assert.match(conflict.next,/dependency map/)
})
test('saved files, plain D2 and broken source',async t=>{
  const {dir,call,raw}=await start(t)
  fs.writeFileSync(join(dir,'Flow.d2'),'client -> api: Request\n')
  const saved=await call('check_draft',{name:'Flow.d2',expectedNodes:['client','api'],expectedEdges:[{src:'client',dst:'api'}]})
  assert.deepEqual([saved.saved,saved.revision,saved.coverage],[true,sha256('client -> api: Request\n'),'matched'])
  assert.ok(saved.notChecked.some(line=>/Service dependencies/.test(line)))
  for(const args of [{text:'a -> {'},{},{name:'Flow.d2',text:'a'}])assert.equal((await raw('check_draft',args)).isError,true)
})
test('a returned Studio copy finds its original without being told',async t=>{
  const {dir,call}=await start(t),name='Orders.azweave',revision=sha256(text)
  fs.writeFileSync(join(dir,name),text)
  const copy=stampCopy(text+'cache: Cache\n',{name,revision})
  const found=await call('compare_studio_copy',{text:copy})
  assert.deepEqual([found.name,found.state,found.canSave,found.revision],[name,'studio-changed',true,revision])
  assert.match(found.next,/save_studio_copy/)
})
test('a copy of an unsaved draft is offered as a new design',async t=>{
  const {dir,call,raw}=await start(t)
  const copy=stampCopy('a -> b\n',{name:'Draft.d2',revision:sha256('a -> b\n')})
  const found=await call('compare_studio_copy',{text:copy})
  assert.deepEqual([found.name,found.state,found.canSave],['Draft.d2','not-saved',false])
  assert.match(found.next,/create_diagram/)
  assert.deepEqual(fs.readdirSync(dir),[])
  // Nothing says what to compare with, and a hostile name opens nothing.
  assert.match((await raw('compare_studio_copy',{text:'a -> b\n'})).content[0].text,/name/)
  assert.equal((await raw('compare_studio_copy',{text:stampCopy('a',{name:'../x.d2',revision:sha256('a')})})).isError,true)
})
