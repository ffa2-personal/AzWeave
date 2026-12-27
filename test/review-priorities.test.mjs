import {test} from 'node:test'
import assert from 'node:assert/strict'
import {review} from '../src/intelligence/intelligence.mjs'
import {checks,modelChecks} from '../src/intelligence/guidance.mjs'
import {ranking} from '../src/intelligence/priorities.mjs'
import {disposeD2} from '../src/core/d2-engine.mjs'

test.after(disposeD2)

const design=`web: Front end {service: azure.app-service}
api: API {service: azure.app-service; identity: system-assigned}
db: Database {service: azure.sql-database}
web -> api: Request
api -> db: Query {authentication: managed-identity}
`
const priorities=async(records='',body=design)=>(await review('# azweave: 0.2\n'+records+body,{format:'azweave'})).priorities

test('every review rule has a rank, so a new rule cannot be left out silently',()=>{
  assert.deepEqual([...checks,...modelChecks].map(r=>r.id).filter(id=>!ranking[id]),[])
})

test('the first question is one the customer can answer and that could change the design',async()=>{
  const report=await review('# azweave: 0.2\n'+design,{format:'azweave'})
  const {ask,remaining,items,conflicts}=report.priorities
  assert.equal(ask.rule,'restore')
  assert.equal(ask.audience,'customer')
  assert.match(ask.question,/\?$/)
  assert.ok(ask.why.length>20)
  assert.deepEqual(ask.ids,['db'])
  assert.deepEqual(conflicts,[])
  // Nothing is dropped from the findings to make the summary short.
  assert.equal(items.length,report.findings.length)
  assert.equal(remaining,items.length-1)
  assert.ok(items.some(i=>i.audience==='team'))
})

test('a contradiction in the design comes before every open question',async()=>{
  const body=design.replace('authentication: managed-identity','authentication: managed-identity; data: restricted; connectivity: public')
  const {conflicts,items}=await priorities('',body)
  assert.deepEqual(conflicts.map(c=>c.rule),['sensitive-public'])
  assert.equal(items[0].rule,'sensitive-public')
})

test('answered questions and agreed decisions close an item, proposals and rejections do not',async()=>{
  const question=status=>`questions: {recovery: "How much data loss is acceptable?" {rule: restore; on: db; status: ${status}${status==='answered'?'; answer: "One hour"':''}}}\n`
  const decision=status=>`decisions: {recovery: "Restore within one hour" {rule: restore; on: db; status: ${status}}}\n`
  const open=async records=>(await priorities(records)).items.some(i=>i.rule==='restore')
  assert.equal(await open(question('answered')),false)
  assert.equal(await open(question('dropped')),false)
  assert.equal(await open(question('open')),true)
  assert.equal(await open(decision('agreed')),false)
  for(const status of ['proposed','rejected','superseded'])assert.equal(await open(decision(status)),true,status)
})

test('a recorded question replaces its finding and keeps the reason',async()=>{
  const {ask,items}=await priorities('questions: {recovery: "How much data loss is acceptable?" {rule: restore; on: db}}\n')
  assert.equal(ask.record,'recovery')
  assert.equal(ask.question,'How much data loss is acceptable?')
  assert.match(ask.why,/recovery/i)
  assert.equal(items.filter(i=>i.rule==='restore').length,1)
})

test('a question the presenter added is included and an answer removes it',async()=>{
  const {items}=await priorities('questions: {audience: "Who signs in?" {on: web}}\n')
  assert.ok(items.some(i=>i.record==='audience'&&i.audience==='customer'))
  const later=await priorities('questions: {audience: "Who signs in?" {on: web; status: answered; answer: Staff}}\n')
  assert.ok(!later.items.some(i=>i.record==='audience'))
})

test('agreed and proposed decisions stay apart',async()=>{
  const {agreed,proposed}=await priorities(`decisions: {
  caller: "Only the web server calls the API" {status: agreed}
  hosting: "Two App Services" {status: proposed}
  old: "Virtual machines" {status: rejected}
}
`)
  assert.deepEqual(agreed,[{id:'caller',title:'Only the web server calls the API'}])
  assert.deepEqual(proposed,[{id:'hosting',title:'Two App Services'}])
})

test('D2 drawings get priorities without records and an empty design asks nothing',async()=>{
  const {priorities:found}=await review('api: API {icon: azure:app-services}\ndb: Data {icon: azure:azure-sql}\napi -> db: Query\n')
  assert.ok(found.ask)
  assert.deepEqual([found.agreed,found.proposed],[[],[]])
  const {priorities:none}=await review('a -> b: Next\n')
  assert.deepEqual([none.ask,none.remaining],[null,none.items.length])
})
