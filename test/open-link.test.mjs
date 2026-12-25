import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js'
import {decodeLink} from '../src/core/studio-link.mjs'

const source='# azweave: 0.4\napi: "Orders API"\ndb: "Orders database"\napi -> db: "Insert órder"\n'
// The stub opener keeps the page it was asked to open. No browser starts.
async function start(t,flags=[],env={}){
  const root=fs.mkdtempSync(join(tmpdir(),'azweave-open-')),dir=join(root,'library'),temp=join(root,'temp'),opened=join(root,'opened.html')
  fs.mkdirSync(dir)
  fs.mkdirSync(temp)
  const stub=join(root,'open.mjs')
  fs.writeFileSync(stub,`import fs from 'node:fs'\nfs.copyFileSync(process.argv[2],${JSON.stringify(opened)}+'.part')\nfs.renameSync(${JSON.stringify(opened)}+'.part',${JSON.stringify(opened)})\n`)
  fs.writeFileSync(join(dir,'Orders.azweave'),source)
  const client=new Client({name:'open-test',version:'1'})
  await client.connect(new StdioClientTransport({command:process.execPath,args:[join(import.meta.dirname,'..','mcp.mjs'),...flags],
    env:{...process.env,AZWEAVE_DIR:dir,TMP:temp,TEMP:temp,TMPDIR:temp,HOME:temp,AZWEAVE_STUDIO_URL:'http://127.0.0.1:9/',AZWEAVE_OPENER:JSON.stringify([process.execPath,stub]),...env}}))
  t.after(async()=>{await client.close();fs.rmSync(root,{recursive:true,force:true,maxRetries:5})})
  const link=async()=>{
    for(let n=0;n<100&&!fs.existsSync(opened);n++)await new Promise(resolve=>setTimeout(resolve,50))
    const html=fs.readFileSync(opened,'utf8')
    return JSON.parse(/location\.replace\((".*?")\)/.exec(html)[1])
  }
  return {client,dir,temp,opened,link,call:args=>client.callTool({name:'open_in_studio',arguments:args})}
}

test('a saved design opens through a private page, in read-only sessions too',async t=>{
  const {client,dir,temp,link,call}=await start(t,['--read-only'])
  const tool=(await client.listTools()).tools.find(({name})=>name==='open_in_studio')
  assert.deepEqual([tool.annotations.readOnlyHint,tool.annotations.destructiveHint,tool.annotations.openWorldHint],[true,false,true])
  const before=fs.readdirSync(dir),result=await call({name:'Orders.azweave'})
  assert.equal(result.isError,undefined,result.content[0].text)
  const {name,opened,characters,notice,link:shown}=result.structuredContent,url=await link()
  assert.deepEqual([name,opened,characters,shown],['Orders.azweave',true,url.length,undefined])
  assert.match(notice,/did not appear[\s\S]*includeLink/)
  assert.match(notice,/Anyone with the link can read[\s\S]*speaker notes[\s\S]*Attached documentation is not included/)
  assert.ok(url.startsWith('http://127.0.0.1:9/#open=1.'))
  assert.deepEqual(await decodeLink(new URL(url).hash),{name:'Orders.azweave',text:source})
  assert.deepEqual(fs.readdirSync(dir),before)
  const [folder]=fs.readdirSync(temp)
  assert.match(folder,/^azweave-link-/)
  if(process.platform!=='win32')assert.equal(fs.statSync(join(temp,folder)).mode&0o777,0o700)
})
test('inline source needs no library, and a bad design opens nothing',async t=>{
  const {opened,link,call}=await start(t)
  for(const args of [{text:'a -> {',format:'d2'},{},{name:'Orders.azweave',text:source},{name:'Missing.d2'},{text:'a',format:'d2',title:'../up'}])
    assert.equal((await call(args)).isError,true,JSON.stringify(args))
  assert.equal(fs.existsSync(opened),false)
  assert.equal((await call({text:'api -> db\n',format:'d2',title:'Orders flow'})).structuredContent.name,'Orders flow.d2')
  assert.deepEqual(await decodeLink(new URL(await link()).hash),{name:'Orders flow.d2',text:'api -> db\n'})
})
test('without a browser the link is offered, and asking for it opens nothing',async t=>{
  const {opened,call}=await start(t,[],{AZWEAVE_OPENER:JSON.stringify(['azweave-no-such-program'])})
  const failed=await call({name:'Orders.azweave'})
  assert.equal(failed.isError,true)
  assert.match(failed.content[0].text,/includeLink/)
  const {structuredContent:{link,opened:did}}=await call({name:'Orders.azweave',includeLink:true})
  assert.equal(did,false)
  assert.equal((await decodeLink(new URL(link).hash)).text,source)
  assert.equal(fs.existsSync(opened),false)
})
test('pages left by an earlier server are removed',async t=>{
  const {temp,link,call}=await start(t),old=join(temp,'azweave-link-old'),recent=join(temp,'azweave-link-new')
  for(const folder of [old,recent]){fs.mkdirSync(folder);fs.writeFileSync(join(folder,'open.html'),'x')}
  fs.utimesSync(old,new Date(0),new Date(0))
  await call({name:'Orders.azweave'})
  await link()
  assert.deepEqual([fs.existsSync(old),fs.existsSync(recent)],[false,true])
})
