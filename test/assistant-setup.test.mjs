import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {entry,installArgs,mergeDesktop,install} from '../src/server/assistant-setup.mjs'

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
  const [flag,json]=installArgs('vscode',config)
  assert.equal(flag,'--add-mcp')
  assert.equal(JSON.parse(json).env.AZWEAVE_DIR,dir)
  for(const id of ['codex','claude']){
    const args=installArgs(id,config)
    assert.ok(args.includes('AZWEAVE_DIR='+dir))
    assert.deepEqual(args.slice(args.indexOf('--')+1),[process.execPath,...config.args])
  }
  await assert.rejects(install(dir,{client:'unknown',command:'other'}),/not found/)
})
