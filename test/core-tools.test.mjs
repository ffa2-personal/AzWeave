import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,readdirSync,rmSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js'
import {coreTools} from '../src/server/core-tools.mjs'
import {entry,testLocal} from '../src/server/assistant-setup.mjs'

// Raise this only by a decision recorded in docs/specs/AW-54-mcp-core.md. A new
// capability first tries the guide, a prompt or a tool that exists.
const limit=25

async function session(t,...flags){
  const dir=mkdtempSync(join(tmpdir(),'azweave-core-')),client=new Client({name:'core',version:'1'})
  t.after(async()=>{await client.close();rmSync(dir,{recursive:true,force:true})})
  await client.connect(new StdioClientTransport({command:process.execPath,args:['mcp.mjs',...flags],env:{...process.env,AZWEAVE_DIR:dir}}))
  const {tools}=await client.listTools()
  return {dir,client,tools,names:tools.map(tool=>tool.name),call:async(name,args={})=>{
    const result=await client.callTool({name,arguments:args})
    assert.ok(!result.isError,result.content[0].text)
    return result.structuredContent
  }}
}

test('the core has at most 25 tools, and no option still offers every tool',async t=>{
  assert.ok(coreTools.length<=limit,`${coreTools.length} core tools. Replace one instead of adding one.`)
  const all=await session(t),core=await session(t,'--tools=core'),read=await session(t,'--tools=core','--read-only'),full=await session(t,'--tools=all')
  assert.deepEqual(core.names.toSorted(),coreTools.toSorted())
  assert.ok(coreTools.every(name=>all.names.includes(name)))
  assert.ok(all.names.length>60)
  assert.deepEqual(full.names,all.names)
  assert.ok(read.tools.every(tool=>tool.annotations.readOnlyHint))
  assert.equal(read.names.length,17)
})

test('an unknown tool set stops the server with the choices',()=>{
  const {status,stderr}=spawnSync(process.execPath,['mcp.mjs','--tools=lite'],{encoding:'utf8',input:'',timeout:20000})
  assert.notEqual(status,0)
  assert.match(stderr,/--tools=core or --tools=all/)
})

test('a core session is never sent to a tool it does not have',async t=>{
  const {names:every}=await session(t)
  for(const flags of [[],['--read-only']]){
    const {client,names,call}=await session(t,'--tools=core',...flags)
    const missing=every.filter(name=>!coreTools.includes(name)),check=(label,text)=>
      assert.deepEqual(missing.filter(name=>new RegExp(`\\b${name}\\b`).test(text)),[],label)
    const instructions=client.getInstructions()
    check('instructions',instructions)
    assert.ok(instructions.length<=2000,'length '+instructions.length)
    const {tools,toolNote,guide}=await call('get_agent_guide')
    check('short guide',guide)
    assert.equal(tools,'core')
    assert.match(toolNote,/check_draft/)
    assert.match(toolNote,/never replace a file/i)
    assert.match(toolNote,/--tools=all/)
    const args={brief:'Orders on Azure',name:'Orders.azweave',audience:'CIO',notes:'Orders must be back in 15 minutes.'}
    const {prompts}=await client.listPrompts()
    assert.ok(['design_architecture','notes_to_azweave','prepare_customer_meeting'].every(id=>prompts.some(p=>p.name===id)))
    for(const {name,arguments:list} of prompts)for(const format of name==='design_architecture'?['d2','azweave']:[undefined]){
      const {messages}=await client.getPrompt({name,arguments:{...Object.fromEntries(list.filter(a=>args[a.name]).map(a=>[a.name,args[a.name]])),...(format&&{format})}})
      check(name,messages[0].content.text)
    }
    assert.ok(names.length<=limit)
  }
  assert.equal((await (await session(t)).call('get_agent_guide')).toolNote,undefined)
})

test('service_catalog gives the icon of a Microsoft product that has no profile',async t=>{
  const {call}=await session(t,'--tools=core')
  const {items:[found]}=await call('service_catalog',{query:'firewall manager'})
  assert.equal(found.icon,'azure:azure-firewall-manager')
  assert.equal(found.service,null)
  const drawn=await call('check_draft',{text:`a: Manager {icon: "${found.icon}"}`,format:'d2'})
  assert.deepEqual(drawn.warnings,[])
  assert.deepEqual((await call('service_catalog',{query:'zzzz'})).items,[])
})

test('new connections start with the core and can include every tool',async t=>{
  assert.ok(entry('x').args.includes('--tools=core'))
  assert.ok(entry('x').args.includes('--read-only'))
  assert.ok(entry('x',true).args.includes('--tools=core'))
  assert.ok(!entry('x',true,true).args.some(arg=>arg.startsWith('--tools')))
  const dir=mkdtempSync(join(tmpdir(),'azweave-setup-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  assert.match((await testLocal(dir,false)).message,/17 tools/)
  assert.match((await testLocal(dir,true)).message,/25 tools/)
  assert.match((await testLocal(dir,true,true)).message,/70 tools/)
  assert.deepEqual(readdirSync(dir),[])
})

test('visual edits have a short input that still names every edit, and the server checks the details',async t=>{
  const {tools,client,call}=await session(t)
  const pair=['preview_visual_edit','apply_visual_edit'].map(name=>tools.find(tool=>tool.name===name))
  assert.ok(JSON.stringify(pair).length<9000,'size '+JSON.stringify(pair).length)
  const described=JSON.stringify(pair[0])
  for(const word of ['connectionLabel','explanation','relationship','grid-columns','moveSpan','position','constraint','detach'])assert.match(described,new RegExp(word))
  const preview=edit=>client.callTool({name:'preview_visual_edit',arguments:{text:'a -> b',format:'d2',edit}})
  assert.ok((await call('preview_visual_edit',{text:'a -> b',format:'d2',edit:{kind:'size',id:'a',action:{op:'set',width:240}}})).text)
  for(const [edit,message] of [
    [{kind:'size',id:'a',action:{op:'set',width:1.5}},/expected int.*edit\.action\.width/],
    [{kind:'size',id:'a',action:{op:'set',width:200,colour:1}},/Unknown argument "colour" \(accepted: op, width, height, position\)/],
    [{kind:'size',id:'a',tint:'red',action:{op:'reset'}},/Unknown argument "tint"/],
    [{kind:'paint',id:'a'},/kind/]
  ]){
    const result=await preview(edit)
    assert.equal(result.isError,true)
    assert.match(result.content[0].text,message)
  }
})
