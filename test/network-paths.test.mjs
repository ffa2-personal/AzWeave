import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {review} from '../src/intelligence/intelligence.mjs'
import {summarize} from '../src/intelligence/priorities.mjs'
import {findingTarget} from '../src/core/records.mjs'
import {disposeD2} from '../src/core/d2-engine.mjs'

test.after(disposeD2)

const services=(identity='identity: system-assigned')=>`api: API {service: azure.app-service; ${identity}}
db: Orders DB {service: azure.sql-database}
`
const hops=`integration: VNet integration
pe: SQL private endpoint {service: azure.private-endpoint}
`
const split=(fields='authentication: managed-identity')=>`${services()}${hops}api -> integration: TDS {${fields}}
integration -> pe: TDS
pe -> db: Private Link
`
const run=(body,version='0.7')=>review(`# azweave: ${version}\n`+body,{format:'azweave'})
const of=(report,id)=>report.findings.filter(f=>f.id===id)

test('identity review follows a call through VNet integration and a private endpoint',async()=>{
  const direct=await run(services()+'api -> db: Query {authentication: managed-identity}\n')
  const routed=await run(split())
  const [expected]=of(direct,'managed-sql'),[found,...more]=of(routed,'managed-sql')
  assert.deepEqual(more,[])
  assert.deepEqual(found.ids,['api','db'])
  assert.deepEqual(found.via,['integration','pe'])
  assert.equal(found.question,expected.question)
  assert.match(found.evidence,/api → integration → pe → db/)
  assert.equal(expected.via,undefined)
})

test('a dependency on the caller identity survives the hops',async()=>{
  const states=async body=>(await run(body)).dependencies.results.map(r=>[r.id,r.ids.join(),r.state,r.via?.join()])
  assert.deepEqual(await states(split()),[['app-sql-identity','api,db','declared','integration,pe']])
  assert.deepEqual(await states(split('protocol: TDS')),[['app-sql-identity','api,db','unconfirmed','integration,pe']])
  assert.deepEqual(await states(split('authentication: connection-string')),[['app-sql-identity','api,db','inapplicable','integration,pe']])
  // A direct connection is reported once, even beside a routed one.
  assert.deepEqual(await states(split()+'api -> db: Query {authentication: managed-identity}\n'),[['app-sql-identity','api,db','declared',undefined]])
})

test('a permission on the routed call settles the question, and another method keeps it',async()=>{
  const call=(principal,scope)=>`${services()}${hops}api -> integration: Query {operation: query; authentication: managed-identity; principal: ${principal}; action: read; scope: ${scope}}\nintegration -> pe\npe -> db: Private Link\n`
  const granted=await run(call('api','db'))
  assert.deepEqual(of(granted,'managed-sql'),[])
  assert.match(granted.settled.find(s=>s.id==='managed-sql').fact,/api on db/)
  const mixed=await run(call('api','db')+'api -> pe: Legacy {authentication: connection-string}\n')
  assert.equal(of(mixed,'managed-sql').length,1)
})

const ends='{authentication: managed-identity}'
const chain=(identity,...auth)=>`${services(identity)}${hops}api -> integration: TDS ${auth[0]}\nintegration -> pe: TDS ${auth[1]}\npe -> db: TDS ${auth[2]}\n`
test('authentication on any hop belongs to the caller, never to the private endpoint',async()=>{
  for(const auth of [[ends,'',''],['',ends,''],['','',ends],[ends,ends,ends]]){
    const report=await run(chain('identity: system-assigned',...auth)),name=auth.join('|')
    assert.deepEqual(of(report,'identity-unused'),[],name)
    assert.deepEqual(of(report,'auth-without-identity'),[],name)
    assert.deepEqual(report.dependencies.results.map(r=>[r.ids.join(),r.state]),[['api,db','declared']],name)
    // Without an identity, the question names the API and its database.
    const missing=of(await run(chain('tier: web',...auth)),'auth-without-identity')
    assert.deepEqual(missing.map(f=>[f.ids.join(),f.via.join()]),[['api,db','integration,pe']],name)
    assert.doesNotMatch(missing[0].question,/integration|\bpe\b/)
  }
})

test('an identity with a SQL path gets the SQL question, not a claim that it is unused',async()=>{
  const report=await run(chain('identity: system-assigned','','',''))
  assert.deepEqual(of(report,'identity-unused'),[])
  assert.deepEqual(of(report,'app-sql-identity').map(f=>[f.ids.join(),f.state]),[['api,db','unconfirmed']])
  // An identity on a service with no SQL path is still questioned.
  const other=await run(chain('identity: system-assigned','','','')+'job: {service: azure.app-service; identity: system-assigned}\njob -> api: Refresh\n')
  assert.deepEqual(of(other,'identity-unused').map(f=>f.ids),[['job']])
})

test('network boundaries and firewalls pass a call on, other services do not',async()=>{
  const boundary=await run(`${services()}net: {boundary: subnet; pe: {service: azure.private-endpoint}}\napi -> net: TDS\nnet.pe -> db: Private Link\n`)
  assert.deepEqual(of(boundary,'managed-sql').map(f=>f.via),[['net','net.pe']])
  const firewall=await run(`${services()}fw: {service: azure.firewall}\napi -> fw: TDS\nfw -> db: TDS\n`)
  assert.deepEqual(of(firewall,'managed-sql').map(f=>f.via),[['fw']])
  const queue=await run(`${services()}bus: {service: azure.service-bus}\napi -> bus: Order\nbus -> db: Order\n`)
  assert.deepEqual(of(queue,'managed-sql'),[])
  // Against the arrow there is no call.
  const reverse=await run(`${services()}pe: {service: azure.private-endpoint}\npe -> api: Reply\npe -> db: Private Link\n`)
  assert.deepEqual(of(reverse,'managed-sql'),[])
  // A loop between hops ends.
  const loop=await run(split()+'pe -> integration: Return\n')
  assert.equal(of(loop,'managed-sql').length,1)
})

test('an edge rule about direct access does not claim a private path is direct',async()=>{
  const report=await run('edge: {service: azure.application-gateway}\npe: {service: azure.private-endpoint}\napi: {service: azure.app-service}\nedge -> pe: HTTPS\npe -> api: HTTPS\n')
  assert.deepEqual(of(report,'front-door-origin'),[])
})

test('a record on any drawn part of the path tracks the finding',async()=>{
  for(const on of ['api','db','pe','api -> integration','pe -> db']){
    const report=await run(`questions: {grants: "Who grants access?" {rule: managed-sql; on: "${on}"}}\n`+split())
    assert.equal(of(report,'managed-sql')[0].tracked?.id,'grants',on)
  }
  const report=await run(split())
  assert.equal(findingTarget(of(report,'managed-sql')[0],report.flows),'api')
})

const asked='Which database permissions does the API identity need?'
test('an open question without a rule is matched to its finding and counted once',async()=>{
  const plain=await run(split())
  const report=await run(`questions: {grants: "${asked}" {on: api}}\n`+split())
  const {items}=report.priorities
  assert.equal(items.length,plain.priorities.items.length)
  const [item]=items.filter(i=>i.record==='grants')
  assert.equal(item.rule,'managed-sql')
  assert.equal(item.match,'likely')
  assert.equal(items.filter(i=>i.rule==='managed-sql').length,1)
  // The finding stays listed with its own question. A guess never marks it tracked.
  const [finding]=of(report,'managed-sql')
  assert.equal(finding.tracked,undefined)
  assert.equal(finding.likely.id,'grants')
  const short=summarize(report).items.find(i=>i.record==='grants')
  assert.equal(short.question,asked)
  assert.equal(short.match,'likely')
  assert.equal(short.reviewQuestion,finding.question)
})

test('an unrelated question, or one about another component, is not matched',async()=>{
  const count=async questions=>(await run(`questions: {q: ${questions}}\n`+split())).priorities.items.length
  const base=(await run(split())).priorities.items.length
  assert.equal(await count('"Which team pays for the environment?" {on: api}'),base+1)
  assert.equal(await count(`"${asked}" {on: integration; status: answered; answer: "Read"}`),base)
  // Shared filler words are not a shared concern.
  assert.equal(await count('"Does this use its access, and who will have this access?" {on: api}'),base+1)
  const other=await run(`questions: {q: "${asked}" {on: other}}\nother: Reporting tool\n`+split())
  assert.equal(other.findings.some(f=>f.likely),false)
})

test('the recorded permissions question from the trial counts once, in any wording',async()=>{
  const base=(await run(split())).priorities.items.length
  for(const text of [asked,'What SQL permissions will the managed identity receive?','Which managed identity permissions does SQL need?']){
    const report=await run(`questions: {q: "${text}" {on: db}}\n`+split())
    assert.equal(of(report,'managed-sql')[0].likely?.id,'q',text)
    assert.equal(report.priorities.items.length,base,text)
  }
})

test('naming the same service is not asking the same thing',async()=>{
  // Both name the API and SQL. One is about the network, the other about permissions.
  const network='"Will the API reach SQL over a private endpoint?" {on: "api -> integration"}'
  const base=(await run(split())).priorities.items.length
  const report=await run(`questions: {q: ${network}}\n`+split())
  assert.equal(report.findings.some(f=>f.likely),false)
  assert.equal(report.priorities.items.length,base+1)
  const example=readFileSync(new URL('../examples/Orders platform.azweave',import.meta.url),'utf8')
  const likely=(await review(example,{format:'azweave'})).findings.filter(f=>f.likely).map(f=>[f.id,f.likely.id])
  assert.deepEqual(likely,[['capacity','capacity']])
})

test('two rules about the same access are one open item',async()=>{
  const report=await run(split('protocol: TDS'))
  assert.equal(of(report,'managed-sql').length,1)
  assert.equal(of(report,'app-sql-identity').length,1)
  const items=report.priorities.items.filter(i=>['managed-sql','app-sql-identity'].includes(i.rule))
  assert.equal(items.length,1)
  assert.deepEqual(items[0].also,['app-sql-identity'])
  // A contradiction is never folded into a question.
  const conflict=await run(split().replace('identity: system-assigned','identity: none'))
  assert.ok(conflict.priorities.conflicts.some(c=>c.rule==='app-sql-identity'))
})

test('review says that it read the declared diagram, not deployed resources',async()=>{
  const report=await run(split())
  assert.match(report.scope,/declared/i)
  assert.match(report.scope,/deployed Azure resources/)
  assert.ok(summarize(report).notChecked.some(line=>line.startsWith('Deployed Azure resources')))
})
