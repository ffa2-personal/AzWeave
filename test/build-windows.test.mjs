import {test,before,after} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import net from 'node:net'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {build} from 'esbuild'
import {stageWindows} from '../scripts/build-windows.mjs'
import {blankIcon} from '../src/core/blank-icon.mjs'
import azure from '../generated/azure.json' with {type:'json'}
import microsoft from '../generated/microsoft.json' with {type:'json'}

const repo=join(import.meta.dirname,'..')
let root,stage,files
before(async()=>{
  root=fs.mkdtempSync(join(tmpdir(),'azweave-windows-'))
  // Node.js and the packages are checked by scripts/check-windows-installer.mjs.
  stage=await stageWindows(root,{modules:false,runtime:false})
  files=fs.readdirSync(stage,{recursive:true}).map(String).filter(name=>fs.statSync(join(stage,name)).isFile()).map(name=>name.replaceAll('\\','/')).sort()
  fs.symlinkSync(join(repo,'node_modules'),join(stage,'node_modules'),'junction')
})
after(()=>{
  fs.rmSync(join(stage,'node_modules'))
  fs.rmSync(root,{recursive:true,force:true,maxRetries:20,retryDelay:300})
})

test('the installation holds Studio and nothing private',()=>{
  for(const name of ['start.mjs','server.mjs','mcp.mjs','azweave.ico','package.json','package-lock.json','LICENSE','THIRD_PARTY_NOTICES.md','public/index.html','scripts/build.mjs','scripts/icons.mjs','docs/AGENT_GUIDE.md'])
    assert.ok(files.includes(name),name)
  for(const name of files)
    assert.match(name,/^(?:(?:start|server|mcp)\.mjs|azweave\.ico|package(?:-lock)?\.json|LICENSE|THIRD_PARTY_NOTICES\.md|(?:bin|src|schemas|knowledge|examples|public|generated)\/.+|docs\/[^/]+\.md|scripts\/[\w-]+\.mjs)$/)
  // Built files hold the icons, so they are made on the user's computer.
  for(const name of ['public/app.js','public/offline.html'])assert.ok(!files.includes(name),name)
  const art=[...azure,...microsoft].map(icon=>icon.src.slice(-200)),paths=[repo,repo.replaceAll('\\','/'),repo.replaceAll('\\','\\\\')]
  for(const name of files){
    const text=fs.readFileSync(join(stage,name),'latin1')
    assert.ok(!paths.some(path=>text.includes(path)),`${name} holds a local path.`)
    assert.ok(!art.some(end=>text.includes(end)),`${name} holds Microsoft artwork.`)
  }
  for(const [name,catalog] of [['azure.json',azure],['microsoft.json',microsoft]]){
    const staged=JSON.parse(fs.readFileSync(join(stage,'generated',name),'utf8'))
    assert.deepEqual(staged.map(icon=>icon.code),catalog.map(icon=>icon.code))
    assert.ok(staged.every(icon=>icon.src===blankIcon))
  }
})
test('every file that Studio, the MCP server and the first build load is installed',async()=>{
  const {metafile}=await build({absWorkingDir:repo,entryPoints:['server.mjs','mcp.mjs','scripts/build.mjs','src/editor/app.js'],bundle:true,platform:'node',format:'esm',
    packages:'external',loader:{'.azweave':'text','.d2':'text'},write:false,metafile:true,outdir:'unused',logLevel:'error'})
  // A query on an import only loads the module a second time.
  for(const name of Object.keys(metafile.inputs))assert.ok(files.includes(name.split('?')[0]),name)
})
test('the icon is a Windows icon with four sizes',()=>{
  const icon=fs.readFileSync(join(stage,'azweave.ico'))
  assert.deepEqual([icon.readUInt16LE(0),icon.readUInt16LE(2),icon.readUInt16LE(4)],[0,1,4])
  assert.deepEqual([0,1,2,3].map(i=>icon[6+16*i]),[16,32,48,0])
  const last=6+16*3
  assert.equal(icon.readUInt32LE(last+12)+icon.readUInt32LE(last+8),icon.length)
  assert.equal(icon.subarray(icon.readUInt32LE(last+12)).subarray(1,4).toString(),'PNG')
})
// The first start gets the icons, builds Studio and serves it. Here the
// download fails, as it does behind a proxy, and Studio must still open.
test('a first start without icons prepares and serves Studio',{timeout:180_000},async t=>{
  const home=fs.mkdtempSync(join(root,'home-'))
  const port=await new Promise(resolve=>{
    const probe=net.createServer().listen(0,'127.0.0.1',()=>{
      const {port}=probe.address()
      probe.close(()=>resolve(port))
    })
  })
  const env={...process.env,HOME:home,USERPROFILE:home,AZWEAVE_PORT:String(port),AZWEAVE_ICON_ARCHIVES:join(home,'none')}
  delete env.AZWEAVE_DIR
  const child=spawn(process.execPath,[join(stage,'start.mjs')],{cwd:home,env,stdio:['ignore','pipe','pipe']})
  t.after(async()=>{
    child.kill()
    if(child.exitCode===null)await once(child,'exit')
  })
  let said=''
  for(const stream of [child.stdout,child.stderr])stream.setEncoding('utf8').on('data',text=>said+=text)
  while(!said.includes('AzWeave is running')){
    assert.equal(child.exitCode,null,said)
    await new Promise(resolve=>setTimeout(resolve,100))
  }
  assert.match(said,/tries again at the next start/)
  assert.ok(said.includes(`Files: ${join(home,'Documents','AzWeave')}`),said)
  for(const name of ['','app.js','offline.html','inter.woff2'])assert.equal((await fetch(`http://127.0.0.1:${port}/${name}`)).status,200,name)
  assert.ok(fs.readFileSync(join(stage,'generated','azure.json'),'utf8').includes(blankIcon))
  assert.ok(fs.existsSync(join(stage,'plugin','.claude-plugin','plugin.json')))
})
