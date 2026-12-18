import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js'
import {buildPlugin,pluginArgs,pluginDir,pluginFiles,verifyPlugin} from '../src/server/plugin.mjs'
import {install} from '../src/server/assistant-setup.mjs'

function temporary(t){
  const dir=fs.mkdtempSync(join(tmpdir(),'azweave plugin & test-'))
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
  return dir
}

test('installation accepts only generated plugin content and a fixed local client command',async t=>{
  const temp=temporary(t),file=join(temp,'commands','review.md')
  buildPlugin(temp)
  verifyPlugin(temp)
  fs.appendFileSync(file,'Changed command')
  assert.throws(()=>verifyPlugin(temp),/Unexpected/)
  fs.rmSync(file)
  assert.throws(()=>verifyPlugin(temp),/missing/)
  buildPlugin(temp)
  fs.writeFileSync(join(temp,'.mcp.json'),'{}')
  assert.throws(()=>verifyPlugin(temp),/Unexpected/)
  assert.throws(()=>buildPlugin(temp),/Unexpected/)
  const linked=temporary(t),outside=temporary(t)
  fs.symlinkSync(outside,join(linked,'commands'),process.platform==='win32'?'junction':'dir')
  assert.throws(()=>buildPlugin(linked),/Unexpected/)
  assert.deepEqual(fs.readdirSync(outside),[])
  assert.deepEqual(pluginArgs(temp,'true'),['plugin','install','azweave','--marketplace',pluginDir,
    '--scope','user','--config',`library=${temp}`,'--config','access=read-only'])
  assert.equal(pluginArgs(temp,true).at(-1),'access=write')
  assert.throws(()=>pluginArgs('relative'),/absolute/)
  await assert.rejects(install(temp,{client:'codex',plugin:true}),/requires Claude Code/)
})

test('generated skills, commands and client variants use registered MCP capabilities with read-only defaults',async t=>{
  const library=temporary(t),files=pluginFiles()
  const manifest=JSON.parse(files.get('.claude-plugin/plugin.json'))
  const {command,args,env}=manifest.mcpServers.azweave
  assert.equal(manifest.userConfig.access.default,'read-only')
  assert.equal(env.AZWEAVE_DIR,'${user_config.library}')
  const connect=async access=>{
    const client=new Client({name:'plugin-test',version:'1'})
    await client.connect(new StdioClientTransport({command,env:{AZWEAVE_DIR:library},
      args:args.map(s=>s.replace('${user_config.access}',access))}))
    t.after(()=>client.close())
    return client
  }
  const viewer=await connect(manifest.userConfig.access.default),editor=await connect('write')
  const read=(await viewer.listTools()).tools
  assert.ok(read.every(t=>t.annotations.readOnlyHint))
  assert.equal((await viewer.callTool({name:'get_agent_guide',arguments:{}})).structuredContent.readOnly,true)
  const all=new Set([...(await editor.listTools()).tools,...(await editor.listPrompts()).prompts].map(t=>t.name))
  assert.ok(all.has('set_field'))
  const commands={review:'review_design',summary:'design_summary',workshop:'inspect_diagram',polish:'check_layout'}
  for(const [name,tool] of Object.entries(commands)){
    const body=files.get(`commands/${name}.md`)
    assert.ok(body.includes('`'+tool+'`')&&body.includes('$ARGUMENTS'))
    assert.ok(files.get(`clients/vscode/.github/prompts/azweave-${name}.prompt.md`).includes(tool))
  }
  for(const name of ['design','workshop']){
    const body=files.get(`skills/azweave-${name}/SKILL.md`).split('---\n\n')[1]
    if(name==='workshop')assert.ok(body.split('\n').length<300)
    for(const client of ['codex/AGENTS.md','vscode/.github/copilot-instructions.md'])
      assert.ok(files.get(`clients/${client}`).includes(body))
  }
  for(const [path,body] of files){
    if(!path.endsWith('.md'))continue
    const command=path.startsWith('commands/')||path.endsWith('.prompt.md')
    for(const id of body.match(/\b\w+_\w+\b/g)??[]){
      if(id==='unknown_icon')continue // D2 diagnostic
      assert.ok(command?read.some(t=>t.name===id):all.has(id),`${path}: ${id}`)
    }
  }
  const name='Orders API.azweave'
  fs.copyFileSync(join(import.meta.dirname,'../examples',name),join(library,name))
  const review=await viewer.callTool({name:commands.review,arguments:{name}})
  assert.ok(review.structuredContent.findings.length)
})
