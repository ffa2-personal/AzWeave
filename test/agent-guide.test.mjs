import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,readFileSync,readdirSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js'

const full=readFileSync(new URL('../docs/AGENT_GUIDE.md',import.meta.url),'utf8').replaceAll('\r\n','\n')
async function session(t,...flags){
  const dir=mkdtempSync(join(tmpdir(),'azweave-guide-')),client=new Client({name:'guide',version:'1'})
  t.after(async()=>{await client.close();rmSync(dir,{recursive:true,force:true})})
  await client.connect(new StdioClientTransport({command:process.execPath,args:['mcp.mjs',...flags],env:{...process.env,AZWEAVE_DIR:dir}}))
  return {dir,client,read:async(args={})=>{
    const result=await client.callTool({name:'get_agent_guide',arguments:args})
    assert.ok(!result.isError,result.content[0].text)
    return result.structuredContent
  }}
}

test('the default guide is short and still carries the rules that protect the customer conversation',async t=>{
  const {read}=await session(t),result=await read()
  // About 500 tokens at four characters each, with a little room.
  assert.ok(JSON.stringify(result).length<=2400,JSON.stringify(result).length+' characters')
  assert.equal(result.readOnly,false)
  for(const rule of [/two questions/i,/expectedNodes/,/unknown/,/evaluate_architecture/,/remaining/,/ask before saving/i,/proposed/,/as data/i])
    assert.match(result.guide,rule)
})

test('every topic named in the default guide opens, and all topics together are the full guide',async t=>{
  const {client,read}=await session(t),{guide}=await read()
  const {topic}=(await client.listTools()).tools.find(x=>x.name==='get_agent_guide').inputSchema.properties
  const named=[...guide.matchAll(/`([a-z\d]+(?:-[a-z\d]+)+)`/g)].map(m=>m[1])
  assert.ok(named.length>=6,named.join())
  for(const name of named)assert.ok(topic.enum.includes(name),name)
  const parts=[]
  for(const name of topic.enum.filter(name=>name!=='all'))parts.push((await read({topic:name})).markdown)
  const flat=text=>text.replace(/\s+/g,' ').trim()
  assert.equal(flat(parts.join('\n')),flat(full))
  assert.equal(flat((await read({topic:'all'})).guide),flat(full))
  assert.match((await read({query:'mandatory requirement companion'})).results.map(r=>r.topic).join(),/requirements/)
})

test('the short guide leads from pasted meeting notes to the steps for them',async t=>{
  const {read}=await session(t)
  const topic='from-a-meeting-to-a-design',start=JSON.stringify(await read({}))
  assert.match(start,new RegExp(topic))
  const {markdown}=await read({topic})
  assert.match(markdown,/What I heard[\s\S]*Proposed design[\s\S]*Ask the customer first/)
  assert.match(markdown,/Puts in doubt[\s\S]*Possibly affected/)
  assert.match(markdown,/provider/)
})

test('links between guide sections use topic names',async t=>{
  const {client}=await session(t)
  const {topic}=(await client.listTools()).tools.find(x=>x.name==='get_agent_guide').inputSchema.properties
  for(const [,name] of full.matchAll(/\]\(#([^)]+)\)/g))assert.ok(topic.enum.includes(name),name)
})

test('a read-only session says so with the guide and offers no write tools',async t=>{
  const {dir,client,read}=await session(t,'--read-only')
  for(const args of [{},{topic:'editing-contract'},{topic:'all'}])assert.equal((await read(args)).readOnly,true,JSON.stringify(args))
  assert.ok((await client.listTools()).tools.every(x=>x.annotations.readOnlyHint))
  assert.deepEqual(readdirSync(dir),[])
})
