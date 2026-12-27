import test,{after} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {tmpdir} from 'node:os'
import {delimiter,join} from 'node:path'
import {entry,installArgs,mergeDesktop,install,setupInfo} from '../src/server/assistant-setup.mjs'

test('Claude Desktop setup preserves unrelated settings and keeps the first backup across access changes',t=>{
  const temp=fs.mkdtempSync(join(tmpdir(),'azweave-settings-'))
  t.after(()=>fs.rmSync(temp,{recursive:true,force:true}))
  const file=join(temp,'settings.json')
  const original=JSON.stringify({theme:'light',mcpServers:{existing:{command:'other'}}})
  fs.writeFileSync(file,original)
  mergeDesktop(file,entry(temp))
  const read=()=>JSON.parse(fs.readFileSync(file,'utf8'))
  assert.ok(read().mcpServers.azweave.args.includes('--read-only'))
  mergeDesktop(file,entry(temp,true))
  const settings=read()
  assert.equal(settings.theme,'light')
  assert.equal(settings.mcpServers.existing.command,'other')
  assert.ok(!settings.mcpServers.azweave.args.includes('--read-only'))
  assert.equal(fs.readFileSync(file+'.azweave.bak','utf8'),original)
  fs.writeFileSync(file,'{oops')
  assert.throws(()=>mergeDesktop(file,entry(temp)),/invalid JSON/)
  assert.equal(fs.readFileSync(file,'utf8'),'{oops')
})

test('local registration uses fixed client arguments and keeps the library path intact',async()=>{
  const dir='C:\\Research & Design\\Example diagrams'
  const config=entry(dir)
  for(const id of ['copilot','codex','claude']){
    const args=installArgs(id,config)
    assert.ok(args.includes('AZWEAVE_DIR='+dir))
    assert.deepEqual(args.slice(args.indexOf('--')+1),[process.execPath,...config.args])
  }
  await assert.rejects(install(dir,{client:'unknown',command:'other'}),/not found/)
})

// A stand-in for the Copilot CLI: Node under the client's name, with a preloaded
// script that answers like Copilot CLI 1.0.129. No real assistant settings are used.
const cliDir=fs.mkdtempSync(join(tmpdir(),'azweave-copilot-cli-'))
after(()=>fs.rmSync(cliDir,{recursive:true,force:true}))
const cliName=process.platform==='win32'?'copilot.exe':'copilot'
if(process.platform==='win32')fs.copyFileSync(process.execPath,join(cliDir,cliName))
else fs.symlinkSync(process.execPath,join(cliDir,cliName))

function fakeCopilot(t){
  const temp=fs.mkdtempSync(join(tmpdir(),'azweave-copilot-'))
  const home=join(temp,'home'),shim=join(temp,'copilot-shim'),vscode=join(temp,'github.copilot-chat','copilotCli')
  for(const dir of [home,shim,vscode])fs.mkdirSync(dir,{recursive:true})
  for(const dir of [shim,vscode])fs.writeFileSync(join(dir,cliName),'VS Code installer launcher',{mode:0o755})
  const stub=join(temp,'stub.cjs')
  fs.writeFileSync(stub,`
    const fs=require('node:fs'),file=require('node:path').join(process.env.COPILOT_HOME,'mcp-config.json')
    const [,action,id,...rest]=[process.argv[1].split(/[\\\\/]/).at(-1),...process.argv.slice(2)]
    const data=fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):{mcpServers:{}}
    if(data.mcpServers[id]){console.error('Error: Server "'+id+'" already exists. To update it, remove it first:');process.exit(1)}
    const [command,...args]=rest.slice(rest.indexOf('--')+1),[key,...value]=rest[1].split('=')
    data.mcpServers[id]={tools:['*'],type:'local',command,args,env:{[key]:value.join('=')}}
    fs.writeFileSync(file,JSON.stringify(data))
    process.exit(0)`)
  const saved={PATH:process.env.PATH,COPILOT_HOME:process.env.COPILOT_HOME,NODE_OPTIONS:process.env.NODE_OPTIONS}
  t.after(()=>{
    for(const [key,value] of Object.entries(saved)){
      if(value===undefined)delete process.env[key]
      else process.env[key]=value
    }
    fs.rmSync(temp,{recursive:true,force:true})
  })
  process.env.PATH=[shim,vscode].join(delimiter)
  process.env.COPILOT_HOME=home
  process.env.NODE_OPTIONS=`--require ${JSON.stringify(stub)}`
  return {
    library:join(temp,'Example diagrams'),
    file:join(home,'mcp-config.json'),
    addCli(){process.env.PATH+=delimiter+cliDir}
  }
}

test('Copilot setup needs the real CLI, not the launcher that VS Code adds to PATH',async t=>{
  const copilot=fakeCopilot(t)
  assert.ok(!setupInfo(copilot.library).clients.includes('copilot'))
  await assert.rejects(install(copilot.library,{client:'copilot'}),/not found.*manual setup/i)
  copilot.addCli()
  assert.ok(setupInfo(copilot.library).clients.includes('copilot'))
})

test('Copilot registration is read-only by default and keeps other servers',async t=>{
  const copilot=fakeCopilot(t)
  copilot.addCli()
  const other={type:'local',command:'other',args:[]}
  fs.writeFileSync(copilot.file,JSON.stringify({mcpServers:{other}}))
  const {message}=await install(copilot.library,{client:'copilot'})
  const {mcpServers}=JSON.parse(fs.readFileSync(copilot.file,'utf8'))
  assert.deepEqual(mcpServers.other,other)
  assert.deepEqual(mcpServers.azweave,{type:'local',...entry(copilot.library),tools:['*']})
  assert.ok(mcpServers.azweave.args.includes('--read-only'))
  assert.match(message,/VS Code.*terminal/)
})

test('an existing Copilot entry is kept and the message says how to replace it',async t=>{
  const copilot=fakeCopilot(t)
  copilot.addCli()
  const original=JSON.stringify({mcpServers:{azweave:{command:'older'}}})
  fs.writeFileSync(copilot.file,original)
  await assert.rejects(install(copilot.library,{client:'copilot',write:true}),/already.*copilot mcp remove azweave/)
  assert.equal(fs.readFileSync(copilot.file,'utf8'),original)
})

test('another Copilot failure does not claim that AzWeave is already registered',async t=>{
  const copilot=fakeCopilot(t)
  copilot.addCli()
  fs.writeFileSync(copilot.file,'{oops')
  await assert.rejects(install(copilot.library,{client:'copilot'}),error=>{
    assert.match(error.message,/mcp-config\.json/)
    assert.doesNotMatch(error.message,/already/)
    return true
  })
  assert.equal(fs.readFileSync(copilot.file,'utf8'),'{oops')
})
