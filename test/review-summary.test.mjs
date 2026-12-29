import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js'
import {summarize} from '../src/intelligence/priorities.mjs'

const format='azweave'
const web=`# azweave: 0.2
direction: right
web: Front end {service: azure.app-service}
api: API {service: azure.app-service; identity: system-assigned}
db: Database {service: azure.sql-database}
web -> api: Request {authentication: entra-id; protocol: HTTPS}
api -> db: Query {authentication: managed-identity; protocol: TDS}
`
async function open(t){
  const dir=mkdtempSync(join(tmpdir(),'azweave-summary-')),client=new Client({name:'summary',version:'1'})
  t.after(async()=>{await client.close();rmSync(dir,{recursive:true,force:true})})
  await client.connect(new StdioClientTransport({command:process.execPath,args:['mcp.mjs','--read-only'],env:{...process.env,AZWEAVE_DIR:dir}}))
  return {client,call:async(name,args)=>{
    const r=await client.callTool({name,arguments:args});assert.ok(!r.isError,r.content[0].text);return r.structuredContent
  }}
}

test('a summary keeps every open item, a valid layout does not hide them, and it says what was not checked',async t=>{
  const {call}=await open(t),args={text:web,format}
  const [full,brief,layout]=[await call('review_design',args),await call('review_design',{...args,detail:'summary'}),await call('check_layout',args)]
  assert.equal(layout.issues.length,0)
  assert.equal(full.findings.length,6)
  assert.deepEqual(brief.items.map(i=>i.rule).sort(),full.findings.map(f=>f.id).sort())
  assert.deepEqual([brief.ask,brief.remaining],[full.priorities.ask,5])
  assert.equal(brief.endReplyWith,`Ask the customer first: ${brief.ask.question} ${brief.ask.why} ${brief.forCustomer.length-1} more questions for the customer and ${brief.forUs.length} topics for us.`)
  assert.match(brief.endReplyNote,/customer[\s\S]*no questions/)
  for(const item of brief.items)assert.match(item.question,/\?/)
  assert.match(brief.notChecked.join(' '),/check_layout[\s\S]*evaluate_architecture/)
  assert.match(brief.more,/detail.*full/)
  // Every finding is in one of the two lists.
  assert.deepEqual([...brief.forCustomer,...brief.forUs.flatMap(t=>t.checks)].map(i=>i.ref).sort(),full.findings.map(f=>f.id).sort())
  assert.ok(JSON.stringify(brief).length<=3800,JSON.stringify(brief).length+' characters')
  assert.ok(JSON.stringify(brief).length*4<JSON.stringify(full).length)
})

test('conflicts, compile warnings and services outside the dependency rules survive in the summary',async t=>{
  const {call}=await open(t)
  const text=web.replace('protocol: TDS','protocol: TDS; data: restricted; connectivity: public')+'api -> missing.queue: Send\nqueue: Queue {service: azure.service-bus}\n'
  const full=await call('review_design',{text,format}),brief=await call('review_design',{text,format,detail:'summary'})
  assert.deepEqual(brief.conflicts.map(c=>c.rule),['sensitive-public'])
  assert.deepEqual(brief.warnings,full.warnings)
  assert.deepEqual(brief.outsideDependencyRules,full.dependencies.unsupported)
})

test('one finding returns its evidence and sources, and full detail is unchanged by default',async t=>{
  const {client,call}=await open(t),args={text:web,format}
  const full=await call('review_design',args),one=await call('review_design',{...args,finding:'restore'})
  assert.deepEqual(one.findings,full.findings.filter(f=>f.id==='restore'))
  assert.ok(one.findings[0].sources.length&&one.findings[0].evidence)
  assert.equal(one.nodes,undefined)
  assert.deepEqual(await call('review_design',{...args,detail:'full'}),full)
  for(const key of ['nodes','flows','suggestions','findings','warnings','model','dependencies'])assert.ok(key in full,key)
  const none=await client.callTool({name:'review_design',arguments:{...args,finding:'nope'}})
  assert.equal(none.isError,true)
  assert.match(none.content[0].text,/restore/)
})

test('a D2 draft gets the same open items, and the summary says its dependencies were not checked',async t=>{
  const {call}=await open(t)
  const args={format:'d2',text:'web: Front end {icon: "azure:app-services"}\napi: API {icon: "azure:app-services"}\ndb: Azure SQL Database {icon: "azure:sql-database"}\nweb -> api: HTTPS\napi -> db: TLS\n'}
  const full=await call('review_design',args),brief=await call('review_design',{...args,detail:'summary'})
  assert.ok(full.findings.length)
  assert.deepEqual(brief.items.map(i=>i.rule).sort(),full.findings.map(f=>f.id).sort())
  for(const item of brief.items)assert.match(item.question,/\?/)
  assert.deepEqual(brief.warnings,full.warnings)
  assert.match(brief.endReplyWith,/^Ask the customer first: .*\?/)
  assert.equal(brief.outsideDependencyRules,null)
  assert.match(brief.notChecked.join(' '),/dependenc/i)
  const one=await call('review_design',{...args,finding:full.findings[0].id})
  assert.ok(one.findings.length)
})

test('the closing line counts one item correctly and is left out when nothing is open for the customer',()=>{
  const ask={question:'How long?',why:'It sets the design.',audience:'customer',ids:[]}
  const report=priorities=>({priorities:{conflicts:[],items:[],agreed:[],proposed:[],...priorities},findings:[],warnings:[]})
  const other={title:'Who?',question:'Who?',ids:[],record:'who',audience:'customer',rank:1}
  assert.equal(summarize(report({ask,remaining:1,items:[{...ask,record:'long',title:'How long?',rank:1},other]})).endReplyWith,'Ask the customer first: How long? It sets the design. 1 more question for the customer.')
  assert.equal(summarize(report({ask,remaining:0})).endReplyWith,'Ask the customer first: How long? It sets the design.')
  assert.ok(!('endReplyWith' in summarize(report({ask:null,remaining:2}))))
})

test('a question the source answers is returned as settled in every detail, never as an open item',async t=>{
  const {call,client}=await open(t)
  const answered=`# azweave: 0.7
net: {boundary: virtual-network; pe: {service: azure.private-endpoint}}
dns: {service: Microsoft.Network/privateDnsZones}
api: {service: azure.app-service; identity: system-assigned}
db: {service: azure.sql-database}
dns -> net: Link
net.pe -> db: Private Link
api -> db: Insert {operation: write; authentication: managed-identity; principal: api; action: insert; scope: db}
`
  const args={text:answered,format}
  const [full,brief,one]=[await call('review_design',args),await call('review_design',{...args,detail:'summary'}),await call('review_design',{...args,finding:'managed-sql'})]
  const facts=[['managed-sql',['api','db'],'Declared: permission insert for api on db (operation write).'],
    ['private-dns',['net.pe'],'Declared: private DNS zone dns linked to network net.']]
  assert.deepEqual(full.settled.map(s=>[s.id,s.ids,s.fact]),facts)
  assert.deepEqual(brief.settled.map(s=>[s.rule,s.ids,s.fact]),facts)
  assert.deepEqual([one.findings,one.settled.map(s=>s.fact)],[[],[facts[0][2]]])
  for(const id of ['managed-sql','private-dns']){
    assert.ok(!full.findings.some(f=>f.id===id)&&!full.warnings.some(w=>w.code===id),id)
    assert.ok(!brief.items.some(i=>i.rule===id)&&!full.priorities.items.some(i=>i.rule===id),id)
  }
  // Nothing settled: the full result says so, and the summary stays as short as before.
  const unsettled=await call('review_design',{text:web,format}),short=await call('review_design',{text:web,format,detail:'summary'})
  assert.deepEqual([unsettled.settled,'settled' in short],[[],false])
  const absent=await client.callTool({name:'review_design',arguments:{text:web,format,finding:'private-dns'}})
  assert.ok(absent.isError&&/No finding/.test(absent.content[0].text))
})
