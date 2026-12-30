import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,readFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js'

const example=readFileSync(new URL('../docs/AZWEAVE.md',import.meta.url),'utf8').replaceAll('\r\n','\n')
  .match(/```d2\n(# azweave: [\d.]+\n(?:(?!```)[\s\S])*?boundary: region[\s\S]*?)```/)?.[1]

async function session(t){
  const dir=mkdtempSync(join(tmpdir(),'azweave-regions-')),client=new Client({name:'regions',version:'1'})
  t.after(async()=>{await client.close();rmSync(dir,{recursive:true,force:true,maxRetries:5})})
  await client.connect(new StdioClientTransport({command:process.execPath,args:['mcp.mjs','--read-only'],env:{...process.env,AZWEAVE_DIR:dir}}))
  return async(name,args)=>{
    const result=await client.callTool({name,arguments:args})
    assert.ok(!result.isError,result.content[0].text)
    return result.structuredContent
  }
}

test('the meeting steps group a second region and never invent its name',async t=>{
  const call=await session(t)
  const {markdown}=await call('get_agent_guide',{topic:'from-a-meeting-to-a-design'})
  const step=markdown.split('\n').find(line=>/second region or a standby/.test(line))
  assert.match(step,/container per region/)
  assert.match(step,/"Primary region" and "Recovery region"/)
  assert.match(step,/Front Door[^.]*outside/)
  assert.match(step,/Never invent a region name/)
  // A design that did not start from a meeting reads this topic instead.
  assert.match((await call('get_agent_guide',{topic:'draft-and-check-an-azweave-preview-file'})).markdown,/second region or a standby/)
})

test('the documented two-region example compiles, keeps the global service outside and has a clean layout',async t=>{
  assert.ok(example,'docs/AZWEAVE.md has no two-region example')
  const call=await session(t),{shapes,warnings,model}=await call('compile_azweave',{text:example})
  assert.deepEqual(warnings,[])
  assert.deepEqual(model.boundaries.map(b=>[b.id,b.boundary]),[['primary','region'],['recovery','region']])
  const outside=model.services.filter(s=>!/^(primary|recovery)\./.test(s.id))
  assert.deepEqual(outside.map(s=>s.catalogId),['azure.front-door'])
  for(const id of ['primary.shop','primary.orders','recovery.shop','recovery.orders'])assert.ok(shapes.some(s=>s.id===id),id)
  // Nobody named a region, so none is declared.
  assert.ok([...model.services,...model.boundaries].every(item=>!item.region))
  assert.deepEqual((await call('check_layout',{text:example})).issues,[])
})
