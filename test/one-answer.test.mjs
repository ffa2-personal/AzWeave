import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js'
import {review} from '../src/intelligence/intelligence.mjs'
import {checks,modelChecks} from '../src/intelligence/guidance.mjs'
import {topics,ranking,summarize} from '../src/intelligence/priorities.mjs'
import {disposeD2} from '../src/core/d2-engine.mjs'

test.after(disposeD2)
const design=({goals='',records=''}={})=>`# azweave: 0.7
${goals&&`requirements: {${goals}}\n`}web: Shop {service: azure.app-service; region: uksouth}
db: Orders {service: azure.sql-database; region: uksouth}
files: Photos {service: azure.storage-account; region: uksouth}
bus: Queue {service: azure.service-bus; region: uksouth}
worker: Sender {service: azure.container-apps; identity: system-assigned; region: uksouth}
web -> db: Save
web -> files: Store
web -> bus: Queue {interaction: event; delivery: at-least-once}
bus -> worker: Next {interaction: event; delivery: at-least-once; authentication: managed-identity}
${records}`
const read=async options=>{const report=await review(design(options),{format:'azweave'});return {...report,...summarize(report)}}
const recovery='recovery-time: 1h; recovery-point: 5m'

test('every rule has a topic, and the customer is never asked how the design meets a need',async()=>{
  assert.deepEqual([...checks,...modelChecks].map(rule=>rule.id).filter(id=>!topics[id]),[])
  for(const id of ['backup-target','rpo-redundancy','availability-redundancy','residency-unplaced','observability'])assert.equal(ranking[id].audience,'team',id)
  for(const options of [{},{goals:recovery},{goals:recovery+'; availability: "99.95%"'}])
    for(const {question} of (await read(options)).forCustomer)assert.doesNotMatch(question,/restore|backup|redundancy|tested/i)
})

test('stated goals settle the customer question and leave one entry of design work',async()=>{
  const before=await read(),after=await read({goals:recovery})
  assert.ok(before.forCustomer.some(q=>q.ref==='restore'))
  assert.ok(!after.forCustomer.some(q=>q.topic==='recovery'))
  const work=after.forUs.filter(t=>t.topic==='recovery')
  assert.equal(work.length,1)
  assert.deepEqual(work[0].checks.map(c=>c.ref).sort(),['backup-target','restore','rpo-redundancy'])
  assert.deepEqual(work[0].checks.find(c=>c.ref==='backup-target').on.sort(),['db','files'])
  // Stating a need must not make the customer's list longer.
  assert.ok(after.forCustomer.length<before.forCustomer.length)
  assert.ok(!(await read({goals:'availability: "99.95%"'})).forCustomer.some(q=>q.ref==='web-baseline'))
  assert.ok(!(await read({goals:'throughput: 200/s; latency: 300ms'})).forCustomer.some(q=>q.ref==='capacity'))
  assert.ok((await read({goals:'latency: 300ms'})).forCustomer.some(q=>q.ref==='capacity'))
})

test('a question from the meeting is asked before a general check',async()=>{
  const {ask,endReplyWith,forCustomer}=await read({records:'questions: {switch: "Who may start the switch to the standby?"}\n'})
  assert.equal(ask.record,'switch')
  assert.match(endReplyWith,/^Ask the customer first: Who may start the switch/)
  assert.equal(forCustomer[0].ref,'question:switch')
})

test('the closing line counts customer questions and our topics apart',async()=>{
  const {endReplyWith,forCustomer,forUs}=await read()
  assert.match(endReplyWith,new RegExp(`${forCustomer.length-1} more questions? for the customer and ${forUs.length} topics? for us\\.$`))
})

test('a replica is not asked how it meets the recovery point, and a queue is not asked for an identity',async()=>{
  const {findings}=await read({goals:recovery,records:'copy: Standby {service: azure.sql-database; region: ukwest}\ndb -> copy: Copy\n'})
  assert.deepEqual(findings.filter(f=>['rpo-redundancy','backup-target'].includes(f.id)).flatMap(f=>f.ids).filter(id=>['db','copy'].includes(id)),[])
  assert.ok(!findings.some(f=>f.id==='auth-without-identity'))
})

async function library(t,...flags){
  const dir=mkdtempSync(join(tmpdir(),'azweave-answer-')),client=new Client({name:'answer',version:'1'})
  t.after(async()=>{await client.close();rmSync(dir,{recursive:true,force:true})})
  await client.connect(new StdioClientTransport({command:process.execPath,args:['mcp.mjs','--tools=core',...flags],env:{...process.env,AZWEAVE_DIR:dir}}))
  const raw=(name,args)=>client.callTool({name,arguments:args})
  return {raw,call:async(name,args)=>{const r=await raw(name,args);assert.ok(!r.isError,r.content[0].text);return r.structuredContent}}
}
const name='Shop.azweave'
const records=`questions: {
  downtime: "How long can ordering be down?" {on: web}
  loss: "How much order data can be lost?" {on: db}
  budget: "Who approves the cost of a second region?"
}
`

test('one answer closes exactly what it covers, in one save',async t=>{
  const {call}=await library(t)
  const text=design({records}),{revision}=await call('create_diagram',{name,text})
  const open=await call('check_draft',{name})
  assert.ok(['question:downtime','question:loss','restore'].every(ref=>open.forCustomer.some(q=>q.ref===ref)))
  const saved=await call('record_decision',{name,revision,id:'recovery',title:'Back within one hour, losing at most five minutes',status:'agreed',settles:[
    {item:'question:downtime',answer:'One hour.'},{item:'question:loss',answer:'Five minutes.'},{item:'restore'}]})
  assert.deepEqual(saved.progress.closed.sort(),['question:downtime','question:loss','restore'])
  assert.deepEqual([saved.progress.added,saved.progress.changed],[[],[]])
  assert.ok(saved.progress.ask.question)
  const {model}=await call('inspect_diagram',{name}),after=await call('check_draft',{name})
  assert.ok(!after.forCustomer.some(q=>['question:downtime','question:loss','restore'].includes(q.ref)))
  assert.ok(after.forCustomer.some(q=>q.ref==='question:budget'))
  const by=Object.fromEntries(model.questions.map(q=>[q.id,q]))
  assert.deepEqual([by.downtime.status,by.downtime.answer,by.downtime.decision],['answered','One hour.','recovery'])
  assert.equal(by.loss.answer,'Five minutes.')
  assert.equal(by.budget.status,'open')
  const rule=model.questions.find(q=>q.rule==='restore')
  assert.deepEqual([rule.status,rule.decision,rule.on],['answered','recovery',undefined])
  // Works in every language version, and the drawing is untouched.
  const {text:next}=await call('read_diagram',{name})
  assert.ok(next.startsWith('# azweave: 0.7\n'))
  assert.equal(next.slice(next.indexOf('web: Shop'),next.indexOf('questions:')),text.slice(text.indexOf('web: Shop'),text.indexOf('questions:')))
})

test('one component of a repeated finding can be settled alone',async t=>{
  const {call}=await library(t)
  const {revision}=await call('create_diagram',{name,text:design({goals:recovery})})
  const {progress}=await call('record_decision',{name,revision,title:'Long-term retention backups for orders',status:'agreed',settles:[{item:'backup-target@db'}]})
  assert.deepEqual(progress.closed,['backup-target@db'])
  const work=(await call('check_draft',{name})).forUs.find(t=>t.topic==='recovery').checks.find(c=>c.ref==='backup-target')
  assert.deepEqual(work.on,['files'])
})

test('nothing closes for a proposal, an unknown or closed item, or a contradiction',async t=>{
  const {call,raw}=await library(t)
  const text=design({records}).replace('web -> db: Save','web -> db: Save {authentication: managed-identity}')
  const {revision}=await call('create_diagram',{name,text}),before=(await call('read_diagram',{name})).text
  const refuse=async(args,message)=>{
    const result=await raw('record_decision',{name,revision,title:'T',status:'agreed',...args})
    assert.ok(result.isError);assert.match(result.content[0].text,message)
    assert.equal((await call('read_diagram',{name})).text,before)
  }
  await refuse({status:'proposed',settles:[{item:'question:loss'}]},/proposed decision settles nothing/i)
  await refuse({settles:[{item:'question:loss'},{item:'question:nope'}]},/question:nope.*not open/i)
  await refuse({settles:[{item:'auth-without-identity'}]},/contradict/i)
  await refuse({settles:[{item:'question:loss'},{item:'question:loss'}]},/once/i)
  const answered=await call('record_question',{name,revision,id:'loss',text:'How much order data can be lost?',status:'answered',answer:'Five minutes.',settles:[{item:'question:downtime',answer:'An hour.'}]})
  assert.deepEqual(answered.progress.closed.sort(),['question:downtime','question:loss'])
  const again=await raw('record_question',{name,revision:answered.revision,id:'loss',text:'How much order data can be lost?',status:'answered',answer:'Five.',settles:[{item:'question:downtime'}]})
  assert.match(again.content[0].text,/question:downtime.*not open/i)
})

test('an update with everything in it reports the same progress',async t=>{
  const {call}=await library(t)
  const text=design({records}),{revision}=await call('create_diagram',{name,text})
  const next=text.replace('"How long can ordering be down?" {on: web}','"How long can ordering be down?" {on: web; status: answered; answer: "One hour."}')
    .replace('How much order data can be lost?','How much order data can be lost on a sale day?').replace('  budget:','  hours: "Who covers nights?"\n  budget:')
  const {progress}=await call('update_diagram',{name,revision,text:next})
  assert.deepEqual([progress.closed,progress.changed,progress.added],[['question:downtime'],['question:loss'],['question:hours']])
  const diff=await call('compare_designs',{before:{text,format:'azweave'},after:{text:next,format:'azweave'}})
  assert.deepEqual(diff.progress.closed,['question:downtime'])
})
