import {test,before,after} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {execFileSync,spawn} from 'node:child_process'
import {once} from 'node:events'
import {join,basename,dirname} from 'node:path'
import {tmpdir} from 'node:os'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js'
import {buildMcp} from '../scripts/build-mcp.mjs'
import {decodeLink} from '../src/core/studio-link.mjs'
import access from '../scripts/parity/tools.json' with {type:'json'}
import azure from '../generated/azure.json' with {type:'json'}
import microsoft from '../generated/microsoft.json' with {type:'json'}

const repo=join(import.meta.dirname,'..')
let root,installed,files
before(async()=>{
  root=fs.mkdtempSync(join(tmpdir(),'azweave-package-'))
  const archive=await buildMcp(join(root,'out'))
  execFileSync('tar',['-xzf',basename(archive)],{cwd:dirname(archive)})
  installed=join(dirname(archive),'package')
  files=fs.readdirSync(installed,{recursive:true}).map(String).filter(name=>fs.statSync(join(installed,name)).isFile()).map(name=>name.replaceAll('\\','/')).sort()
  // The dependency versions are checked below; reuse this checkout's copies.
  fs.symlinkSync(join(repo,'node_modules'),join(root,'node_modules'),'junction')
})
after(async()=>{
  fs.rmSync(join(root,'node_modules'))
  // Windows refuses while a background icon download still uses the folder.
  for(let tries=0;;tries++)try{fs.rmSync(root,{recursive:true,force:true});break}
  catch(e){
    if(tries===40)throw e
    await new Promise(resolve=>setTimeout(resolve,300))
  }
})
async function start(t,flags=[],env={}){
  const home=fs.mkdtempSync(join(root,'home-')),inherited={...process.env}
  delete inherited.AZWEAVE_DIR
  const client=new Client({name:'package-test',version:'1'})
  await client.connect(new StdioClientTransport({command:process.execPath,args:[join(installed,'start.mjs'),...flags],cwd:home,stderr:'pipe',
    env:{...inherited,HOME:home,USERPROFILE:home,AZWEAVE_ICON_ARCHIVES:join(home,'none'),...env}}))
  t.after(()=>client.close())
  return {home,client,call:async(name,args={})=>{
    const result=await client.callTool({name,arguments:args})
    assert.equal(result.isError,undefined,result.content[0].text)
    return result.structuredContent
  }}
}

test('the package holds the server and nothing private',()=>{
  for(const name of ['start.mjs','mcp.mjs','package.json','npm-shrinkwrap.json','README.md','LICENSE','THIRD_PARTY_NOTICES.md','public/offline.html','docs/AGENT_GUIDE.md'])
    assert.ok(files.includes(name),name)
  for(const name of files)
    assert.match(name,/^(?:(?:start|mcp)\.mjs|package\.json|npm-shrinkwrap\.json|README\.md|LICENSE|THIRD_PARTY_NOTICES\.md|(?:src\/(?:core|server|intelligence)|schemas|knowledge|docs|generated|scripts)\/.+|examples\/Orders API\.azweave|public\/offline\.html)$/)
  const art=[...azure,...microsoft].map(icon=>icon.src.slice(-200)),paths=[repo,repo.replaceAll('\\','/'),repo.replaceAll('\\','\\\\')]
  for(const name of files){
    const text=fs.readFileSync(join(installed,name),'latin1')
    assert.ok(!paths.some(path=>text.includes(path)),`${name} holds a local path.`)
    assert.ok(!art.some(end=>text.includes(end)),`${name} holds Microsoft artwork.`)
  }
})
test('dependencies are locked to the tested versions',()=>{
  const read=path=>JSON.parse(fs.readFileSync(path,'utf8'))
  const pkg=read(join(installed,'package.json')),lock=read(join(repo,'package-lock.json')).packages,shrinkwrap=read(join(installed,'npm-shrinkwrap.json')).packages
  assert.equal(pkg.version,read(join(repo,'package.json')).version)
  assert.deepEqual(pkg.bin,{'azweave-mcp':'start.mjs'})
  assert.deepEqual([pkg.private,pkg.scripts,pkg.devDependencies],[undefined,undefined,undefined])
  // D2 is left to npm, which takes 0.5.1 or, from a feed without it, 0.5.0.
  assert.equal(pkg.dependencies['@d2lang/d2'],'^0.5.0')
  assert.ok(!('node_modules/@d2lang/d2' in shrinkwrap))
  for(const [name,version] of Object.entries(pkg.dependencies))
    if(name!=='@d2lang/d2')assert.equal(version,lock['node_modules/'+name].version)
  const entries=Object.entries(shrinkwrap).filter(([path])=>path)
  assert.ok(entries.length>Object.keys(pkg.dependencies).length)
  for(const [path,entry] of entries){
    assert.deepEqual([entry.version,entry.integrity],[lock[path].version,lock[path].integrity],path)
    assert.ok(!entry.dev,path)
  }
  assert.ok(!('node_modules/playwright-core' in shrinkwrap))
})
test('a first start without icons still drafts, saves and links',async t=>{
  const {home,client,call}=await start(t)
  assert.deepEqual((await client.listTools()).tools.map(({name})=>name).sort(),Object.values(access).flat().sort())
  assert.match(client.getServerVersion().version,/^\d/)
  const text='# azweave: 0.4\napi: "Orders API" {service: azure.app-service}\ndb: "Orders database" {service: azure.sql-database}\napi -> db: "Insert order"\n'
  await call('create_diagram',{name:'Orders.azweave',text})
  assert.equal(fs.readFileSync(join(home,'Documents','AzWeave','Orders.azweave'),'utf8'),text)
  const {link}=await call('open_in_studio',{name:'Orders.azweave',includeLink:true})
  assert.ok(link.startsWith('https://azweave.com/#open=1.'))
  assert.deepEqual(await decodeLink(new URL(link).hash),{name:'Orders.azweave',text})
  assert.equal((await call('render_diagram',{name:'Orders.azweave'})).shapes.length,2)
  const picture=await call('render_diagram',{name:'Orders.azweave',output:'png'})
  assert.equal(picture.format,'png')
  assert.match(picture.warnings.join(' '),/blank/)
  assert.ok(JSON.stringify(await call('search_icons',{query:'app service'})).includes('app-services'))
  assert.ok((await call('list_reference_architectures')).items.length)
  await call('export_offline_viewer',{name:'Orders.azweave'})
})
test('read-only and a chosen folder are respected',async t=>{
  const chosen=join(root,'chosen library')
  const {home,client,call}=await start(t,['--read-only'],{AZWEAVE_DIR:chosen})
  assert.deepEqual((await client.listTools()).tools.map(({name})=>name).sort(),[...access.read].sort())
  assert.deepEqual((await call('list_diagrams')).items,[])
  assert.equal(fs.existsSync(join(home,'Documents')),false)
})
// npx stands between the assistant and the server, so a closed connection is
// the only sign that the assistant has gone.
test('the server stops when its connection closes',{timeout:30_000},async t=>{
  const home=fs.mkdtempSync(join(root,'home-'))
  const child=spawn(process.execPath,[join(installed,'start.mjs')],{cwd:home,stdio:['pipe','pipe','ignore'],env:{...process.env,HOME:home,USERPROFILE:home,AZWEAVE_DIR:home,AZWEAVE_ICON_ARCHIVES:join(home,'none')}})
  t.after(()=>child.kill())
  const send=message=>child.stdin.write(JSON.stringify({jsonrpc:'2.0',...message})+'\n')
  send({id:1,method:'initialize',params:{protocolVersion:'2025-06-18',capabilities:{},clientInfo:{name:'t',version:'1'}}})
  await once(child.stdout,'data')
  send({method:'notifications/initialized'})
  // Drawing starts a worker, which would otherwise keep the server running.
  send({id:2,method:'tools/call',params:{name:'render_diagram',arguments:{text:'a -> b',format:'d2'}}})
  await once(child.stdout,'data')
  child.stdin.end()
  const stopped=await Promise.race([once(child,'exit').then(()=>true),new Promise(resolve=>setTimeout(resolve,5000,false))])
  assert.equal(stopped,true)
})
// Some networks drop the request without an answer. Clients allow as little as
// 10 seconds, so the server must not wait for artwork.
test('a stalled icon download does not hold up the server',{timeout:30_000},async t=>{
  const script=join(installed,'scripts','icons.mjs'),original=fs.readFileSync(script)
  fs.writeFileSync(script,'setTimeout(()=>{},7000)\n')
  t.after(()=>fs.writeFileSync(script,original))
  const began=Date.now(),{call}=await start(t)
  await call('list_diagrams')
  assert.ok(Date.now()-began<5000,`${Date.now()-began} ms`)
})

test('an update keeps the picture in the installed package too',async t=>{
  for(const path of files.filter(path=>path.endsWith('.mjs')))
    for(const [,worker] of fs.readFileSync(join(installed,path),'utf8').matchAll(/new Worker\(new URL\('([^']+)'/g))
      assert.ok(fs.existsSync(join(installed,path,'..',worker)),`${path} starts ${worker}, which is not in the package`)
  const {client}=await start(t,['--tools=core'])
  const call=async(name,args)=>{
    const result=await client.callTool({name,arguments:args})
    assert.ok(!result.isError,result.content[0].text)
    return result.structuredContent
  }
  const name='Kept.azweave',text='# azweave: 0.7\na: A\nb: B\nc: C\na -> b -> c\n'
  const {revision}=await call('create_diagram',{name,text})
  assert.equal((await call('update_diagram',{name,revision,text:text+'d: D\nc -> d\n'})).drawing,'kept')
})
