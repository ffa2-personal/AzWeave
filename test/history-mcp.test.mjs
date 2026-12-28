import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {createHash} from 'node:crypto'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js'

// One isolated library, and one server process per session so each can carry its own label.
function library(t){
  const dir=fs.mkdtempSync(join(tmpdir(),'azweave-history-mcp-'))
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
  async function connect(contributor,...flags){
    const client=new Client({name:'history-test',version:'2'})
    const {AZWEAVE_CONTRIBUTOR,...env}=process.env
    await client.connect(new StdioClientTransport({command:process.execPath,args:[join(import.meta.dirname,'..','mcp.mjs'),...flags],
      env:{...env,AZWEAVE_DIR:dir,...(contributor&&{AZWEAVE_CONTRIBUTOR:contributor})}}))
    t.after(()=>client.close())
    const call=async(name,args)=>{
      const result=await client.callTool({name,arguments:args})
      return result.isError?{refused:result.content[0].text}:result.structuredContent
    }
    return {client,call}
  }
  return {dir,connect}
}
const sha=text=>createHash('sha256').update(text).digest('hex')
const name='Claims.azweave'
const source='# azweave: 0.7\n# Private presenter note: SECRET-NOTE\nportal: Portal {service: azure.static-web-apps}\napi: Claims API {service: azure.app-service}\ndb: Claims DB {service: azure.sql-database}\nportal -> api: HTTPS\napi -> db: SQL\n'

test('MCP writes are logged per saved revision with the session label, and diagram_history reads them back',async t=>{
  const {dir,connect}=library(t)
  const avery=await connect('Avery Chen'),jordan=await connect('Jordan Okafor'),unnamed=await connect()
  const log=join(dir,name+'.history.jsonl')

  // An existing tool result is unchanged: the same keys, revision and file bytes as before the log existed.
  const created=await avery.call('create_diagram',{name,text:source})
  assert.deepEqual(Object.keys(created).sort(),['connections','coverage','coverageNote','name','path','revision','shapes','warnings'].filter(key=>key in created).sort())
  assert.ok(!('historyWarning' in created))
  assert.equal(created.revision,sha(source))
  assert.equal(fs.readFileSync(join(dir,name),'utf8'),source)

  const owned=await jordan.call('set_field',{name,revision:created.revision,node:'api',field:'owner',value:'Claims squad'})
  assert.ok(owned.revision&&!owned.refused)
  // A session that read before that edit is refused; the refusal is logged without its content.
  const stale=await avery.call('set_field',{name,revision:created.revision,node:'portal',field:'owner',value:'PENDING-VALUE'})
  assert.match(stale.refused,/Revision conflict/)
  // A tool that checks the revision itself leaves the same trace.
  const staleEdit=await avery.call('apply_visual_edit',{name,revision:created.revision,edit:{kind:'connectionLabel',id:'portal-api',label:'PENDING-LABEL'}})
  assert.match(staleEdit.refused,/Revision conflict|Stale/)
  const renamed=await unnamed.call('rename_node',{name,revision:owned.revision,id:'db',to:'claimsdb'})
  assert.ok(renamed.revision&&!renamed.refused,JSON.stringify(renamed))
  // Documentation is not the diagram: its saves and conflicts stay out of the log.
  const docs=await unnamed.call('list_documentation',{name})
  await unnamed.call('set_documentation',{name,revision:created.revision,documentationRevision:docs.documentationRevision,item:{id:'n',target:{node:'api'},kind:'markdown',title:'T',content:'PRIVATE-DOC'}})

  const bytes=fs.readFileSync(log)
  const before=fs.readdirSync(dir).sort()
  const viewer=await connect('Viewer','--read-only')
  const tools=(await viewer.client.listTools()).tools
  assert.ok(tools.every(tool=>tool.annotations.readOnlyHint))
  assert.equal(tools.find(tool=>tool.name==='diagram_history').annotations.readOnlyHint,true)
  const history=await viewer.call('diagram_history',{name})
  assert.equal(history.name,name)
  assert.equal(history.revision,renamed.revision)
  assert.deepEqual([history.total,history.returned],[5,5])
  assert.deepEqual(history.entries.map(({time,...entry})=>entry),[
    {event:'created',action:'create_diagram',previous:null,revision:created.revision,contributor:{label:'Avery Chen',verified:false},client:'history-test 2',summary:'create_diagram'},
    {event:'saved',action:'set_field',previous:created.revision,revision:owned.revision,contributor:{label:'Jordan Okafor',verified:false},client:'history-test 2',summary:'set_field, node api, field owner'},
    {event:'refused',action:'set_field',held:created.revision,current:owned.revision,contributor:{label:'Avery Chen',verified:false},client:'history-test 2',summary:'set_field, node portal, field owner'},
    {event:'refused',action:'apply_visual_edit',held:created.revision,current:owned.revision,contributor:{label:'Avery Chen',verified:false},client:'history-test 2',summary:'apply_visual_edit, edit connectionLabel'},
    {event:'saved',action:'rename_node',previous:owned.revision,revision:renamed.revision,contributor:null,client:'history-test 2',summary:'rename_node, id db, to claimsdb'}
  ])
  for(const {time} of history.entries)assert.match(time,/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/)
  assert.deepEqual(history.entries.map(e=>e.time),history.entries.map(e=>e.time).sort())
  // Neither the file nor the tool result holds source text, values or the refused content.
  for(const text of [bytes.toString(),JSON.stringify(history)])
    for(const secret of ['SECRET-NOTE','PENDING-VALUE','PENDING-LABEL','Claims squad','PRIVATE-DOC','Claims API'])assert.ok(!text.includes(secret),secret)

  const recent=await viewer.call('diagram_history',{name,limit:2})
  assert.deepEqual([recent.total,recent.returned,recent.entries.map(e=>e.event)],[5,2,['refused','saved']])
  // The log is private library content: it is not listed and not part of a Studio link, an export or the offline viewer.
  assert.deepEqual((await viewer.call('list_diagrams',{})).items,[name])
  assert.deepEqual((await viewer.client.listResources()).resources.map(r=>r.name).filter(n=>n.includes('history')),[])
  for(const [tool,args] of [['open_in_studio',{name,includeLink:true,includeDocumentation:true}],['export_mermaid',{name}],['export_offline_viewer',{name}],['design_summary',{name}]]){
    const result=await viewer.client.callTool({name:tool,arguments:args})
    assert.ok(!result.isError,tool)
    assert.ok(!JSON.stringify(result).includes('history-test'),tool)
  }
  assert.equal((await viewer.call('diagram_history',{name:'Missing.azweave'})).refused,'Diagram not found.')
  assert.ok((await viewer.call('diagram_history',{name:'../x.azweave'})).refused)
  // The read-only session wrote nothing.
  assert.deepEqual(fs.readdirSync(dir).sort(),before)
  assert.deepEqual(fs.readFileSync(log),bytes)
})

test('a diagram saved before logging began reads as an empty history and is not given a log by reading',async t=>{
  const {dir,connect}=library(t)
  fs.writeFileSync(join(dir,'Old.d2'),'a -> b')
  const viewer=await connect(undefined,'--read-only'),editor=await connect()
  for(const session of [viewer,editor]){
    const history=await session.call('diagram_history',{name:'Old.d2'})
    assert.deepEqual(history,{name:'Old.d2',revision:sha('a -> b'),total:0,returned:0,entries:[],message:'No history is recorded for this diagram yet. A log starts with its next save.'})
  }
  assert.deepEqual(fs.readdirSync(dir),['Old.d2'])
  const saved=await editor.call('update_diagram',{name:'Old.d2',text:'a -> c',revision:sha('a -> b')})
  assert.equal(saved.revision,sha('a -> c'))
  const history=await viewer.call('diagram_history',{name:'Old.d2'})
  assert.deepEqual(history.entries.map(e=>[e.event,e.action,e.previous,e.contributor]),[['saved','update_diagram',sha('a -> b'),null]])
  assert.equal(history.message,undefined)
})
