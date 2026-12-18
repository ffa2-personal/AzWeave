import test,{after} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runD2,disposeD2} from '../src/core/d2-engine.mjs'
import {copyNodes,pasteNodes} from '../src/core/canvas-source.mjs'
import {review} from '../src/intelligence/intelligence.mjs'
import {services,serviceProperty} from '../src/intelligence/services.mjs'
import {byStatus,overdue,targetLabel} from '../src/core/records.mjs'

after(disposeD2)
const render=(text,options={})=>runD2({text,sourceFormat:'azweave',...options})
const orders=readFileSync(new URL('../examples/Orders API.azweave',import.meta.url),'utf8')

test('copying quoted nodes preserves author fields and their connection through real AST ranges',async()=>{
  const text=('# 🌍\n'+orders).replace('api: "',' "api": "').replace('api ->','"API" ->').replaceAll('\n','\r\n')
  const {fragments}=await render(text)
  const positions={api:[1,2],db:[200,2]}
  const clip=copyNodes(text,positions,new Set(['api','db']),fragments,true)
  const {code}=pasteNodes(text,positions,clip,50)
  const result=await render(code)
  assert.equal(result.model.services.find(s=>s.id==='api_copy').identity,'system-assigned')
  const link=result.model.connections.find(c=>c.src==='api_copy')
  assert.equal(link.dst,'db_copy')
  assert.equal(link.authentication,'managed-identity')
  assert.equal(result.edges.length,2)
})

test('moving a chained endpoint rewrites its shared range once and keeps metadata',async()=>{
  const text='g: {boundary: subscription; other}\nb: API {service: azure.app-service}\na -> b -> c: Request {protocol: HTTPS}'
  const moved=await render(text,{move:{ids:['b'],target:'g'}})
  const result=await render(moved.text)
  assert.equal(result.model.services[0].id,'g.b')
  assert.deepEqual(result.model.connections.map(c=>[c.src,c.dst,c.protocol]),[['a','g.b','HTTPS'],['g.b','c','HTTPS']])
})

test('the Model panel receives decisions with review data and groups them by status',async()=>{
  const text=readFileSync(new URL('../examples/Orders API decisions.azweave',import.meta.url),'utf8')
  const {model,warnings}=await review(text+'decisions: {old: "Use SQL logins" {status: superseded}; late: "Add a cache" {status: agreed; on: cache}; draft: "Unsure" {status: maybe}}',{format:'azweave'})
  assert.deepEqual(warnings.map(w=>[w.code,w.id]),[['invalid-field','draft'],['missing_decision_target','late']])
  const order=['agreed','proposed','rejected','superseded']
  assert.deepEqual(byStatus(model.decisions,order).map(([status,items])=>[status,items.map(d=>d.id)]),[
    ['agreed',['sql-auth','late']],['proposed',['sql-network']],['superseded',['old']],[undefined,['draft']]
  ])
  assert.deepEqual(model.decisions.map(d=>targetLabel(d.on)),['api → db','db','Whole diagram','cache','Whole diagram'])
  assert.deepEqual(byStatus([],order),[])
})

test('the Questions view lists open questions first and marks overdue ones from the local date',async()=>{
  const text=readFileSync(new URL('../examples/Orders API decisions.azweave',import.meta.url),'utf8')
  const {model,warnings}=await review(text+`questions: {
  gone: "Do we need a cache?" {status: dropped}
  restore: "When was restore last tested?" {due: 2026-12-10; on: db}
}`,{format:'azweave'})
  assert.deepEqual(warnings,[])
  assert.deepEqual(byStatus(model.questions,['open','answered','dropped']).map(([status,items])=>[status,items.map(q=>q.id)]),[
    ['open',['private-access','restore']],['answered',['sql-grants']],['dropped',['gone']]
  ])
  assert.equal(model.questions.filter(q=>q.status==='open').length,2)
  const restore=model.questions.find(q=>q.id==='restore')
  // Local calendar days: due today is not overdue, whatever the UTC date is.
  assert.equal(overdue(restore,new Date(2026,11,10,23,59)),false)
  assert.equal(overdue(restore,new Date(2026,11,11,0,1)),true)
  assert.equal(overdue({...restore,status:'answered'},new Date(2027,0,1)),false)
  assert.equal(overdue({status:'open'},new Date(2027,0,1)),false)
  assert.equal(JSON.stringify(model).includes('overdue'),false)
})

test('review uses declared decisions and objectives; all catalog insertions compile',async()=>{
  const {findings}=await review(orders,{format:'azweave'})
  assert.match(findings.find(f=>f.id==='managed-sql').question,/permissions/)
  assert.match(findings.find(f=>f.id==='restore').evidence,/recovery-point: 15m/)
  const text=services.map((s,i)=>`n${i}: {${serviceProperty(s.icon,true)}}`).join('\n')
  const {model,warnings,shapes}=await render(text,{check:true})
  assert.deepEqual(warnings,[])
  assert.equal(shapes.length,services.length)
  assert.deepEqual(model.services.map(s=>s.icon),services.map(s=>s.icon))
})
