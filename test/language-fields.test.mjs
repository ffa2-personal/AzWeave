import test from 'node:test'
import assert from 'node:assert/strict'
import {compileAzWeave} from '../src/core/azweave.mjs'
import {parseSpec} from '../src/core/architecture-spec.mjs'
import {designSummary} from '../src/core/summary.mjs'
import {compareDesigns} from '../src/core/semantic-diff.mjs'
import {inspect} from '../src/core/inspect.mjs'
import {disposeD2} from '../src/core/d2-engine.mjs'
import {prepareBaseline,approve,verifyBaseline} from '../src/core/baseline.mjs'
import {buildContract,verifyContract} from '../src/core/implementation-contract.mjs'
import {prepareSpecKitContext} from '../src/core/spec-kit-context.mjs'
import {canonicalJson,sha256} from '../src/core/digest.mjs'

test.after(disposeD2)

const source=`# azweave: 0.2
requirements: {latency: 200ms; throughput: "500 /s"}
zone: {boundary: vnet; owner: Platform}
api: API {service: azure.app-service; owner: "Apps | Operations"; environment: prod; sku: P1v3; tier: "Premium v3"}
db: Store {service: azure.sql-database}
api -> db: Read {data: internal}
db <- api: Write {data: confidential; encryption: "TLS 1.2"}
`
const requirement=(id,goalRef)=>({id,kind:'quality',priority:'mandatory',status:'agreed',statement:`Review ${id}`,
  acceptance:`Sign off ${id}`,...(goalRef&&{goalRef})})
const companion={schemaVersion:1,requirements:[
  requirement('response','latency'),requirement('capacity','throughput'),requirement('network')
],links:[
  {requirement:'response',target:{node:'api'}},
  {requirement:'capacity',target:{node:'zone'}},
  {requirement:'network',target:{edge:{src:'api',dst:'db',index:1}}}
]}
const format='azweave',evaluatedAt='2026-12-01T10:00:00Z',asOf='2026-12-01T11:00:00Z'
const draft={state:'draft',asOf},approved={state:'approved',asOf}
async function inputs(source){
  const {model,shapes,edges}=await inspect(source,{format})
  return {source,model,inventory:{shapes,edges},companion,evaluatedAt}
}

test('AW-08 summary separates SKU and tier, escapes owners and pairs classifications in flow order',async()=>{
  const {markdown,warnings}=await designSummary(source,{format,spec:companion})
  assert.deepEqual(warnings,[])
  assert.match(markdown,/latency: 200ms \| node api/)
  assert.match(markdown,/throughput: 500 \/s \| node zone/)
  assert.match(markdown,/\| latency \| 200ms \| Target response time \|/)
  assert.match(markdown,/\| throughput \| 500 \/s \| Target number of operations per unit of time \|/)
  assert.ok(markdown.includes('| SKU | Tier | Owner | Environment |'))
  assert.ok(markdown.includes('| P1v3 | Premium v3 | Apps \\| Operations | prod |'))
  assert.ok(markdown.includes('| zone | vnet | Platform |'))
  assert.ok(markdown.includes('| Operation | Data | Encryption |'))
  assert.ok(markdown.includes('| api | db | Read | internal |  |\n| api | db | Write | confidential | TLS 1.2 |'))
})

test('AW-08 goal references need matching declarations and supply no recovery-time observations',async()=>{
  const {model}=compileAzWeave(source)
  assert.deepEqual(parseSpec(companion,model).goals,[
    {key:'latency',value:'200ms',requirements:['response']},{key:'throughput',value:'500 /s',requirements:['capacity']}])
  const old='# azweave: 0.1\nrequirements: {latency: 200ms; throughput: 500/s}\nzone: {boundary: vnet}\napi: {service: azure.app-service; owner: Operations}'
  const parsed=parseSpec(companion,compileAzWeave(old).model)
  assert.deepEqual(parsed.diagnostics.map(d=>d.code),['broken-goal-ref','broken-goal-ref'])
  const spec=structuredClone(companion)
  for(const r of spec.requirements)if(r.goalRef)r.verification='observation'
  assert.deepEqual(parseSpec(spec,model).diagnostics.map(d=>d.code),['unsupported-observation','unsupported-observation'])
  const {brief,model:legacy}=verifyContract(await buildContract({source:old,companion:{schemaVersion:1,requirements:[]}},draft))
  assert.ok(legacy.nodes.some(n=>n.id==='api.owner'))
  assert.doesNotMatch(brief,/## Boundaries|\| Owner \||\| Environment \||\| Tier \||latency|throughput/)
})

test('AW-08 changes use semantic sections and reach both linked targets and goal references',async()=>{
  const text=source.replace('Apps | Operations','Service team').replace('prod','staging').replace('Premium v3','Premium')
    .replace('Platform','Networking').replace('confidential','restricted').replace('TLS 1.2','TLS 1.3')
    .replace('200ms','150ms').replace('500 /s','750/s')
  const {changes,diagnostics,impact,summary}=await compareDesigns({text:source,spec:companion},{text})
  assert.deepEqual(diagnostics,[])
  assert.deepEqual(changes.services.changed.map(item=>item.field),['environment','owner','tier'])
  assert.deepEqual(changes.boundaries.changed,[{id:'zone',field:'owner',from:'Platform',to:'Networking'}])
  assert.deepEqual(changes.connections.changed.map(item=>item.field),['data','encryption'])
  assert.deepEqual(changes.requirements.changed.map(item=>item.id),['latency','throughput'])
  assert.deepEqual(summary.slice(0,2),['Latency: 200ms → 150ms','Throughput: 500 /s → 750/s'])
  assert.deepEqual(impact.requirements,['capacity','network','response'])
  assert.deepEqual(impact.targets.filter(row=>row.target.goal).map(row=>[row.target.goal,row.requirements]),
    [['latency',['response']],['throughput',['capacity']]])
})

test('AW-08 approval replay, contract verification and Spec Kit retain the reviewed fields and flag changes',async()=>{
  const current=await inputs(source),candidate=prepareBaseline(current)
  const {record:baseline,blockers}=approve(candidate,{inputs:current,action:'approve',reviewer:'Example reviewer',
    approvedAt:asOf,acceptances:candidate.requirements.acceptance})
  assert.deepEqual(blockers,[])
  const history=canonicalJson(baseline)
  const contract=await buildContract({source,companion,baseline},approved)
  const {model,brief}=verifyContract(contract,{baselineDigest:baseline.baselineDigest})
  assert.deepEqual(model.goals,{latency:'200ms',throughput:'500 /s'})
  assert.equal(model.services.find(s=>s.id==='api').environment,'prod')
  assert.equal(model.boundaries[0].owner,'Platform')
  assert.equal(model.connections[1].encryption,'TLS 1.2')
  assert.match(brief,/Goal: throughput = 500 \/s/)
  assert.ok(brief.includes('| zone | vnet | Platform |'))
  const [{text:context},{text:list},{text:previousMapping}]=prepareSpecKitContext(contract).entries
  assert.match(context,/"data":"confidential".*"encryption":"TLS 1.2"/)
  assert.match(context,/"owner":"Apps \| Operations".*"tier":"Premium v3"/)
  assert.match(list,/Goal: latency = 200ms/)
  assert.match(list,/Goal: throughput = 500 \/s/)
  const edited=source.replace('500 /s','550/s').replace('TLS 1.2','TLS 1.3')
  const check=verifyBaseline(baseline,await inputs(edited))
  assert.equal(check.designMatches,false)
  assert.deepEqual(check.impact.requirements,['capacity','network'])
  await assert.rejects(buildContract({source:edited,companion,baseline},approved),/Stale/)
  assert.equal(canonicalJson(baseline),history)
  const next=prepareSpecKitContext(await buildContract({source:edited,companion},draft),{previousMapping})
  const {requirements}=JSON.parse(next.entries[2].text)
  assert.deepEqual(requirements.filter(r=>r.review).map(r=>r.id),['capacity','network'])
  for(const change of [m=>{m.language='0.1'},m=>{m.services[0].owner={}},m=>{delete m.goals.latency},
    m=>{m.goals.throughput='fast'},m=>{m.connections[0].data='secret'},m=>{m.goals.latency='200'}]){
    const changed=structuredClone(contract),entry=changed.entries[0],data=JSON.parse(entry.text)
    change(data)
    entry.text=canonicalJson(data)
    changed.manifest.files[0].sha256=sha256(entry.text)
    changed.entries.at(-1).text=canonicalJson(changed.manifest)
    assert.throws(()=>prepareSpecKitContext(changed),/Invalid implementation contract/)
  }
})

test('AW-08 contract and Spec Kit redact links and paths, including malformed rates',async()=>{
  const privateSource=source.replace('Platform','"/home/PRIVATE_ZONE"').replace('Apps | Operations','https://example.invalid/PRIVATE_OWNER')
    .replace('Premium v3','file:///PRIVATE_TIER').replace('prod','"/home/PRIVATE_ENV"').replace('TLS 1.2','/home/PRIVATE_TLS')
  const contract=await buildContract({source:privateSource,companion},draft)
  assert.doesNotMatch(JSON.stringify([contract,prepareSpecKitContext(contract)]),/PRIVATE_|example\.invalid/)
  assert.equal(verifyContract(contract).model.services[0].owner,'[withheld]')
  await assert.rejects(buildContract({source:privateSource.replace('500 /s','500 /s/PRIVATE_RATE'),companion},draft),
    {message:'Invalid companion. Correct broken-goal-ref before export.'})
})

test('contract and Spec Kit keep API routes and still withhold local paths',async()=>{
  const kept=['GET /orders/{id}?page=2','Edge (v2 /orders).','Calling GET /orders returns 200 within 200ms','POST /orders/{id}/items is idempotent; /health stays up.',
    'PATCH /v1/users/:id, then (GET /v1/orders). Is /ready up?','POST /v1/jobs/{id}:cancel?force=true&api-version=2026-01-01']
  const routes=source.replace('api -> db: Read',`api -> db: ${JSON.stringify(kept[0])}`).replace('Platform',JSON.stringify(kept[1]))
  const requirements=companion.requirements.map((item,i)=>i>1?item:{...item,acceptance:kept[2+2*i],statement:kept[3+2*i]})
  const contract=await buildContract({source:routes,companion:{...companion,requirements}},draft)
  const text=JSON.stringify([contract,prepareSpecKitContext(contract)])
  assert.doesNotMatch(text,/\[withheld\]/)
  for(const route of kept)assert.ok(text.includes(route),route)
  for(const path of ['GET //PRIVATE_SHARE/x','GET /a then /home/PRIVATE_HOME','see /PRIVATE_DIR/notes','open /PRIVATE_FILE.txt',
    'run \\PRIVATE_ROOT','D:/PRIVATE_DRIVE','get /PRIVATE_LOWER/x','GET /ok\\PRIVATE_BACK','GET /a https://example.invalid/PRIVATE_URL',
    'GET /c:/PRIVATE_DRIVE/x','GET /a?next=https://example.invalid/PRIVATE_URL','GET /a,https://example.invalid/PRIVATE_URL',
    'GET /a(https://example.invalid/PRIVATE_URL)','GET /a;mailto:PRIVATE_NAME@example.invalid','GET /a=file:///PRIVATE_FILE',
    'GET /a//PRIVATE_SHARE/x','GET /a,/home/PRIVATE_HOME','GET /a:/home/PRIVATE_HOME','GET /a=/home/PRIVATE_HOME','GET /a)/home/PRIVATE_HOME',
    'GET /a?next=/home/PRIVATE_HOME','/a,/home/PRIVATE_HOME','(/a)/home/PRIVATE_HOME','/PRIVATE_NAME@example']){
    const hidden=await buildContract({source:source.replace('Platform',JSON.stringify(path)),companion},draft)
    assert.doesNotMatch(JSON.stringify(hidden),/PRIVATE_/,path)
    assert.equal(verifyContract(hidden).model.boundaries[0].owner,'[withheld]',path)
  }
})
