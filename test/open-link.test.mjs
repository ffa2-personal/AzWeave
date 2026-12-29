import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js'
import {decodeLink} from '../src/core/studio-link.mjs'
import {readCopy,stampCopy} from '../src/core/studio-origin.mjs'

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
const note={id:'checks',kind:'code',language:'sql',title:'SQL checklist',content:'SELECT 1',target:{node:'db'}}
test('attached documentation is included only when asked, and listed',async t=>{
  const {client,dir,call}=await start(t)
  fs.writeFileSync(join(dir,'Orders.azweave.docs.json'),JSON.stringify({version:1,items:[note,{...note,id:'lost',target:{node:'gone'}}]})+'\n')
  const read=async args=>{
    const {structuredContent:result}=await call({name:'Orders.azweave',includeLink:true,...args})
    return {result,doc:await decodeLink(new URL(result.link).hash)}
  }
  const plain=await read()
  assert.equal(plain.doc.documentation,undefined)
  assert.equal(plain.result.documentation,undefined)
  const {result,doc}=await read({includeDocumentation:true})
  assert.deepEqual(doc.documentation,[note])
  assert.deepEqual(result.documentation,[{id:'checks',title:'SQL checklist',kind:'code',target:{node:'db'}}])
  assert.deepEqual(result.skippedDocumentation.map(item=>item.id),['lost'])
  assert.match(result.notice,/attached item listed here/)
  assert.equal((await call({text:'a',format:'d2',includeDocumentation:true,includeLink:true})).isError,true)
  assert.match((await client.listTools()).tools.find(({name})=>name==='open_in_studio').description,/compare_studio_copy/)
})
test('a copy returns through a comparison and never overwrites newer edits',async t=>{
  const {client,dir,call}=await start(t),name='Orders.azweave',path=join(dir,name)
  const tool=async(id,args)=>client.callTool({name:id,arguments:{name,...args}})
  const compare=async args=>(await tool('compare_studio_copy',args)).structuredContent
  const {revision}=(await call({name,includeLink:true})).structuredContent
  const edited=source.replace('Orders API','Checkout API')+'cache: Cache\napi -> cache: Look up\n',copy=stampCopy(edited,{name,revision})

  const noteOnly=await compare({text:stampCopy(source+'# internal draft note\n',{name,revision})})
  assert.equal(noteOnly.canSave,true)
  assert.ok(noteOnly.warnings.some(w=>w.message.includes('outside the summary')))
  assert.doesNotMatch(JSON.stringify(noteOnly),/internal draft note/)
  const found=await compare({text:copy})
  assert.deepEqual([found.state,found.canSave,found.revision],['studio-changed',true,revision])
  assert.deepEqual(found.overview.components,{added:['cache'],removed:[],changed:['api'],renamed:[]})
  assert.deepEqual(found.overview.connections.added,['api -> cache'])
  assert.deepEqual([(await compare({text:edited})).state,(await compare({text:edited,openedRevision:revision})).state],['unknown','studio-changed'])
  assert.equal((await compare({text:source})).state,'identical')
  assert.equal(fs.readFileSync(path,'utf8'),source,'comparing writes nothing')

  // Unknown origin, an old revision and edits on both sides all refuse.
  assert.match((await tool('save_studio_copy',{text:edited,revision})).content[0].text,/does not say which saved version/)
  const newer=source+'audit: Audit\n'
  fs.writeFileSync(path,newer)
  assert.match((await tool('save_studio_copy',{text:copy,revision})).content[0].text,/Revision conflict/)
  const both=await compare({text:copy})
  assert.deepEqual([both.state,both.canSave],['both-changed',false])
  assert.match((await tool('save_studio_copy',{text:copy,revision:both.revision})).content[0].text,/Both copies changed/)
  assert.equal((await compare({text:stampCopy(source,{name,revision})})).state,'saved-changed')
  assert.equal(fs.readFileSync(path,'utf8'),newer)

  // Saving leaves out the origin line, keeps line breaks and names lost targets.
  const crlf=source.replaceAll('\n','\r\n')
  fs.writeFileSync(path,crlf)
  fs.writeFileSync(path+'.docs.json',JSON.stringify({version:1,items:[note]})+'\n')
  const opened=(await call({name,includeLink:true})).structuredContent.revision
  const last=stampCopy('# azweave: 0.4\napi: "Orders API"\n',{name,revision:opened})
  const saved=await tool('save_studio_copy',{text:last,revision:opened})
  assert.equal(saved.isError,undefined,saved.content[0].text)
  assert.equal(fs.readFileSync(path,'utf8'),'# azweave: 0.4\r\napi: "Orders API"\r\n')
  assert.deepEqual(saved.structuredContent.unresolvedDocumentation.map(item=>item.id),['checks'])
})
test('a returned copy cannot replace a different file with an identical revision',async t=>{
  const {client,dir}=await start(t)
  for(const ext of ['d2','azweave']){
    const original='First.'+ext,name='Second.'+ext
    const input=ext==='d2'?'api -> db\n':source
    for(const file of [original,name])fs.writeFileSync(join(dir,file),input)
    const call=async(id,args)=>client.callTool({name:id,arguments:args})
    const {revision}=(await call('read_diagram',{name:original})).structuredContent
    assert.equal((await call('read_diagram',{name})).structuredContent.revision,revision)
    const text=stampCopy(input+'cache: Cache\n',{name:original,revision})
    const args={name,text,openedRevision:revision}
    const comparison=(await call('compare_studio_copy',args)).structuredContent
    assert.equal(comparison.canSave,false)
    assert.match(comparison.message,/First.*Second/)
    const save=await call('save_studio_copy',{...args,revision})
    assert.equal(save.isError,true)
    assert.match(save.content[0].text,/First.*Second/)
    for(const file of [original,name])assert.equal(fs.readFileSync(join(dir,file),'utf8'),input)
    assert.equal((await call('compare_studio_copy',{name:original,text})).structuredContent.canSave,true)
  }
})

test('read-only sessions compare a copy but cannot save it',async t=>{
  const {client}=await start(t,['--read-only']),names=(await client.listTools()).tools.map(({name})=>name)
  assert.deepEqual([names.includes('compare_studio_copy'),names.includes('save_studio_copy')],[true,false])
})
test('the origin line comes off without a trace',()=>{
  const origin={name:'Orders é.d2',revision:'a'.repeat(64)}
  for(const text of ['','a','a\n','a\r\n','a\n\n','\n']){
    assert.deepEqual(readCopy(stampCopy(text,origin)),{text,origin},JSON.stringify(text))
    assert.equal(stampCopy(stampCopy(text,origin),origin),stampCopy(text,origin))
  }
  assert.deepEqual(readCopy(stampCopy('a\n',origin)+'b\n'),{text:'a\nb\n',origin})
  assert.deepEqual(readCopy('a\n# @origin {"name":1}\n'),{text:'a\n'})
})
test('pages left by an earlier server are removed',async t=>{
  const {temp,link,call}=await start(t),old=join(temp,'azweave-link-old'),recent=join(temp,'azweave-link-new')
  for(const folder of [old,recent]){fs.mkdirSync(folder);fs.writeFileSync(join(folder,'open.html'),'x')}
  fs.utimesSync(old,new Date(0),new Date(0))
  await call({name:'Orders.azweave'})
  await link()
  assert.deepEqual([fs.existsSync(old),fs.existsSync(recent)],[false,true])
})

test('opening a design says where each copy is and how edits return',async t=>{
  const states=async flags=>{
    const {call}=await start(t,flags)
    return Promise.all([{name:'Orders.azweave'},{text:'a -> b\n',format:'d2'}].map(async args=>(await call({...args,includeLink:true})).structuredContent.state))
  }
  const [saved,draft]=await states([])
  assert.deepEqual([saved.library,saved.studio,draft.library],['saved','separate-copy','not-saved'])
  assert.match(saved.bringBack,/compare_studio_copy[\s\S]*save_studio_copy/)
  assert.match(draft.bringBack,/create_diagram/)
  // A read-only session has no tool that saves, so it names none.
  for(const state of await states(['--read-only']))assert.doesNotMatch(JSON.stringify(state),/save_studio_copy|create_diagram/)
})
test('previews say that nothing is saved and what was checked',async t=>{
  const {client}=await start(t)
  const {structuredContent:result}=await client.callTool({name:'compile_azweave',arguments:{text:source}})
  assert.equal(result.saved,false)
  assert.match(result.scope,/Declared diagram only[\s\S]*deployed Azure resources/)
})
