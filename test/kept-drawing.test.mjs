import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js'
import {compareDesigns} from '../src/core/semantic-diff.mjs'
import {designSummary} from '../src/core/summary.mjs'
import {runD2,disposeD2} from '../src/core/d2-engine.mjs'
import {preview} from '../src/server/preview.mjs'

test.after(disposeD2)
const name='Shop.azweave',file=name+'.layout.json'
const text=`# azweave: 0.7
direction: right
shopper: Shopper {shape: person}
main: "UK South" {
  web: "Shop\\nApp Service" {service: azure.app-service}
  db: "Orders\\nAzure SQL Database" {service: azure.sql-database}
  bus: "Queue\\nService Bus" {service: azure.service-bus}
  web -> db: Save order
  web -> bus: Queue order
}
mail: Email provider
shopper -> main.web: Buy
main.bus -> mail: Send
`
const later=text.replace('Save order','Save the paid order').replace('mail: Email','spare: "UK West" {copy: "Standby\\nAzure SQL Database" {service: azure.sql-database; label.near: outside-bottom-center}}\nmain.db -> spare.copy: Copy\nmail: Email')
const facts=(...lines)=>`facts: |md\n  ### Customer facts\n${lines.map(line=>'  - '+line).join('\n')}\n| {\n  near: bottom-center\n}\n`

async function library(t,dir=fs.mkdtempSync(join(tmpdir(),'azweave-kept-')),...flags){
  const client=new Client({name:'kept',version:'1'})
  await client.connect(new StdioClientTransport({command:process.execPath,args:['mcp.mjs','--tools=core',...flags],env:{...process.env,AZWEAVE_DIR:dir}}))
  t.after(async()=>{await client.close();fs.rmSync(dir,{recursive:true,force:true,maxRetries:5})})
  return {dir,call:async(tool,args)=>{const r=await client.callTool({name:tool,arguments:args});assert.ok(!r.isError,r.content[0].text);return r.structuredContent}}
}
const at=({shapes},skip=[])=>Object.fromEntries(shapes.filter(s=>!s.group&&!skip.includes(s.id)).map(s=>[s.id,[s.pos.x,s.pos.y]]))

test('an update leaves every box that was there in its place, in the draft, the saved file and Studio',async t=>{
  const {dir,call}=await library(t)
  const {revision}=await call('create_diagram',{name,text}),first=at(await call('render_diagram',{name}))
  const draft=await call('render_diagram',{text:later,revises:name})
  assert.equal(draft.drawing,'kept')
  assert.deepEqual(at(draft,['spare.copy']),first)
  assert.ok((await call('check_draft',{text:later,revises:name})).layout)
  const saved=await call('update_diagram',{name,revision,text:later})
  assert.equal(saved.drawing,'kept')
  const picture=await call('render_diagram',{name})
  assert.deepEqual(at(picture),at(draft))
  // The source holds no trace of it, and the library does not list it.
  assert.equal((await call('read_diagram',{name})).text,later)
  assert.deepEqual((await call('list_diagrams',{})).items,[name])
  const beside=JSON.parse(fs.readFileSync(join(dir,file),'utf8')),dropped=[]
  const kept={read:()=>beside,drop:name=>dropped.push(name)}
  const request={text:later,sourceFormat:'azweave',name,wait:true}
  assert.deepEqual(at(await preview(request,{kept})),at(picture))
  // Reapply layout arranges again and forgets the kept picture.
  await preview({...request,fresh:true},{kept})
  assert.deepEqual(dropped,[name])
})

test('a change to the records alone does not touch the picture, and a different design is arranged again',async t=>{
  const {dir,call}=await library(t)
  let {revision}=await call('create_diagram',{name,text})
  const records=await call('update_diagram',{name,revision,text:text+'questions: {who: "Who pays?"}\n'})
  assert.equal(records.drawing,undefined)
  assert.ok(!fs.existsSync(join(dir,file)))
  ;({revision}=await call('update_diagram',{name,revision:records.revision,text:later}))
  assert.ok(fs.existsSync(join(dir,file)))
  const other=await call('update_diagram',{name,revision,text:'# azweave: 0.7\na: One\nb: Two\nc: Three\na -> b -> c\n'})
  assert.equal(other.drawing,'rearranged')
  assert.match(other.drawingNote,/every box may have moved/)
  assert.ok(!fs.existsSync(join(dir,file)))
})

test('a read-only session draws on the kept picture and writes nothing',async t=>{
  const dir=fs.mkdtempSync(join(tmpdir(),'azweave-kept-'))
  fs.writeFileSync(join(dir,name),text)
  const {call}=await library(t,dir,'--read-only')
  assert.equal((await call('render_diagram',{text:later,revises:name})).drawing,'kept')
  assert.deepEqual(fs.readdirSync(dir),[name])
})

test('a damaged or missing picture only means a new arrangement',async t=>{
  const {dir,call}=await library(t)
  await call('create_diagram',{name,text})
  for(const data of ['{oops','{"version":1}','[]']){
    fs.writeFileSync(join(dir,file),data)
    assert.ok((await call('render_diagram',{name})).shapes.length)
  }
})

test('customer facts at the bottom move nothing, reach the summary and compare fact by fact',async()=>{
  const draw=(text,candidates)=>runD2({text,sourceFormat:'azweave',baseOnly:true,arrangement:true,...(candidates&&{candidates})})
  const plain=await draw(text),noted=text+facts('80,000 shoppers in ten minutes','First sale: 7 October')
  assert.deepEqual(at(await draw(noted),['facts']),at(plain))
  const changed=later+facts('90,000 shoppers in ten minutes','First sale: 14 October','UK addresses only')
  const kept=await draw(changed,[(await draw(noted)).arrangement])
  assert.equal(kept.arrangement.reused,true)
  assert.deepEqual(at(kept,['facts','spare.copy']),at(plain))
  const note=kept.shapes.find(s=>s.id==='facts')
  assert.ok(kept.shapes.filter(s=>s.id!=='facts').every(s=>s.pos.y+s.height<=note.pos.y),'the note is below everything else')
  const {markdown}=await designSummary(noted,{format:'azweave'})
  assert.match(markdown,/## Notes on the drawing\n\n### Customer facts\n+\s*- 80,000 shoppers[\s\S]*- First sale: 7 October/)
  const {summary}=await compareDesigns({text:noted,format:'azweave'},{text:noted.replace('80,000','90,000').replace('7 October','14 October').replace('October\n','October\n  - UK addresses only\n'),format:'azweave'})
  assert.deepEqual(summary,['facts: "80,000 shoppers in ten minutes" → "90,000 shoppers in ten minutes"','facts: "First sale: 7 October" → "First sale: 14 October"','facts: added "UK addresses only"'])
})
