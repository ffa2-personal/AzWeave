import {after,describe,it} from 'node:test'
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import fs from 'node:fs'
import {tmpdir,availableParallelism} from 'node:os'
import {join} from 'node:path'
import {parseSpec} from '../src/core/architecture-spec.mjs'
import {approve,prepareBaseline} from '../src/core/baseline.mjs'
import {disposeD2} from '../src/core/d2-engine.mjs'
import {inspect} from '../src/core/inspect.mjs'
import {architectureReport} from '../src/intelligence/evidence.mjs'
import {parsePolicy} from '../src/intelligence/policy-packs.mjs'
import ordersPolicy from '../examples/policies/orders.json' with {type:'json'}

after(disposeD2)
// Each test works in its own folder and mostly waits on CLI processes, so the
// tests are queued here and run side by side at the end of the file.
const queued=[]
const test=(name,fn)=>queued.push([name,fn])
const root=join(import.meta.dirname,'..'),cli=join(root,'bin','azweave.mjs')
const example=name=>fs.readFileSync(join(root,'examples',name),'utf8')
const asOf='2026-12-18T09:30:00Z'
const orders=`# azweave: 0.2
requirements: {recovery-time: 30m}
api: "SensitiveMarker API" {service: azure.app-service}
db: "SensitiveMarker SQL" {service: azure.sql-database}
api -> db: "SensitiveMarker operation" {connectivity: private-endpoint}
`
const open=orders.replace('private-endpoint','public')
function companion(){
  const spec=JSON.parse(example('Orders API private.spec.json'))
  spec.requirements.pop()
  spec.requirements[0].source='file:///SensitiveMarker/missing'
  return spec
}
const args=['check','Orders.azweave','--spec','selected.json']
const snapshot=dir=>fs.readdirSync(dir,{recursive:true}).map(name=>{
  const file=join(dir,name),stat=fs.statSync(file)
  return [name,stat.mtimeMs,stat.isFile()?fs.readFileSync(file):null]
})
// Asynchronous, so the tests below can run their CLI processes side by side.
function spawnCli(argv,options){
  return new Promise((resolve,reject)=>{
    const child=spawn(process.execPath,[cli,...argv],{...options,timeout:30000})
    let stdout='',stderr=''
    child.stdout.setEncoding('utf8').on('data',chunk=>stdout+=chunk)
    child.stderr.setEncoding('utf8').on('data',chunk=>stderr+=chunk)
    child.on('error',reject)
    child.on('close',status=>resolve({stdout,stderr,status}))
  })
}
function fixture(t,source=orders,spec=companion()){
  const base=fs.mkdtempSync(join(tmpdir(),'SensitiveMarker-')),cwd=join(base,'inputs'),library=join(base,'library')
  t.after(()=>fs.rmSync(base,{recursive:true,force:true}))
  fs.mkdirSync(cwd)
  fs.mkdirSync(library)
  function write(file,value){
    fs.writeFileSync(join(cwd,file),typeof value==='string'?value:JSON.stringify(value))
  }
  write('Orders.azweave',source)
  write('selected.json',spec)
  // Decoys: no discovery, even with a matching stem and an isolated library.
  for(const name of ['Orders.spec.json','Orders.evidence.json','Orders.baseline.json'])write(name,'SensitiveMarker')
  async function run(status,argv){
    const before=snapshot(base)
    const child=await spawnCli(argv,{cwd,env:{...process.env,AZWEAVE_DIR:library}})
    const {stdout,stderr}=child
    assert.doesNotMatch(stdout+stderr,/SensitiveMarker|private-endpoint|Orders\.azweave|selected\.json|sourceRef|measuredMs|drill-1|1800001|file:\/\//i)
    assert.equal(child.status,status,stdout+stderr)
    if(status===2)assert.ok(stderr.trim())
    else assert.equal(stderr,'')
    assert.deepEqual(snapshot(base),before)
    return stdout
  }
  async function json(status,extra=[],command=args){
    const stdout=await run(status,[...command,...extra,'--format','json'])
    const output=JSON.parse(stdout)
    assert.equal(stdout,JSON.stringify(output)+'\n')
    assert.equal(output.exitCode,status)
    assert.equal(output.strict?output.readiness.strictExitCode:output.readiness.defaultExitCode,status)
    return output
  }
  return {write,run,json}
}

test('SDA-07.1 and .4: strict workflow matches MCP and Requirements order, with one clean report and no writes',async t=>{
  const source=example('Orders API decisions.azweave'),spec=example('ci/Orders API decisions.spec.json')
  const {json,run}=fixture(t,source,spec)
  const output=await json(0,['--strict'])
  assert.deepEqual(output.results.map(({basis,id,outcome})=>`${basis} ${id}: ${outcome}`),['model api-identity: satisfied','model sql-auth: satisfied'])
  assert.deepEqual(output.readiness,{status:'ready',defaultExitCode:0,strictExitCode:0,blockers:[],diagnostics:[]})
  assert.equal(output.impact,null)
  assert.match(await run(0,[...args,'--strict']),/Review readiness: ready.*strict exit 0[\s\S]+api-identity \(sql-access\): satisfied[\s\S]+sql-auth \(sql-access\): satisfied/)
})

test('the published Orders policy pins pass strict checks and identify their exclusion',async t=>{
  const {write,json}=fixture(t,example('Orders API private.azweave'),example('policies/orders.spec.json'))
  write('policy.json',example('policies/orders.json'))
  const result=await json(0,['--strict','--policy','policy.json'])
  assert.deepEqual(result.results.map(r=>[r.id,r.outcome]),[['orders:sql-private:orders-db','satisfied']])
  assert.deepEqual(result.exclusions,[{pack:'orders',rule:'api-identity'}])
})

test('SDA-07.2: mandatory violation fails both modes; unknown fails only strict and is always incomplete',async t=>{
  const {json,write,run}=fixture(t,open)
  const failed=await json(1)
  assert.deepEqual([failed.readiness.strictExitCode,failed.results[0].outcome],[1,'violated'])
  write('Orders.azweave',orders.replace(' {connectivity: private-endpoint}',''))
  const unknown=await json(0)
  assert.equal(unknown.results[0].outcome,'unknown')
  assert.deepEqual(unknown.readiness,{status:'incomplete',defaultExitCode:0,strictExitCode:1,
    blockers:[{code:'check-unknown',id:'sql-path',requirement:'sql-private'}],diagnostics:[]})
  assert.deepEqual((await json(1,['--strict'])).readiness,unknown.readiness)
  write('Orders.azweave',orders.replace('private-endpoint','SensitiveMarker'))
  assert.match(await run(1,[...args,'--format','text','--strict']),/unknown · connectivity-unrecognized/)
})

test('SDA-07.3: invalid JSON, compilation and stale pins take precedence without exposing input',async t=>{
  const {write,json}=fixture(t,open)
  write('bad.json','SensitiveMarker {')
  for(const extra of [['--baseline','bad.json'],['--evidence','bad.json','--as-of',asOf]]){
    const output=await json(2,extra)
    assert.equal(output.readiness.diagnostics[0].code,'invalid-json')
    assert.equal(output.results[0].outcome,'violated')
  }
  write('selected.json','SensitiveMarker {')
  assert.deepEqual((await json(2)).readiness.diagnostics,[{input:'companion',code:'invalid-json'}])
  write('selected.json',{...companion(),SensitiveMarker:'SensitiveMarker'})
  assert.deepEqual((await json(2)).readiness.diagnostics,[{input:'companion',code:'unknown-key'}])
  write('selected.json',pinned([ordersPolicy]))
  write('changed.json',{...ordersPolicy,source:'SensitiveMarker'})
  const stale=await json(2,['--policy','changed.json'])
  assert.deepEqual(stale.results,[])
  assert.equal(stale.readiness.diagnostics[0].code,'digest-mismatch')
  assert.deepEqual((await json(2,['--policy','bad.json'])).readiness.diagnostics,[{input:'policies',code:'invalid-json',pointer:'/policies/0'}])
  assert.equal((await json(2)).readiness.diagnostics[0].code,'missing-pack')
  write('Orders.azweave','# azweave: 0.2\nSensitiveMarker: {')
  assert.equal((await json(2)).readiness.diagnostics[0].code,'compile-failed')
})

test('SDA-07.4: only explicit local files and supported options are accepted',async t=>{
  const {json}=fixture(t)
  for(const argv of [[],['check','Orders.azweave'],['check','Orders.d2','--spec','selected.json'],
    [...args,'--spec','Orders.spec.json'],[...args,'--strict','--strict'],[...args,'--unknown'],[...args,'extra'],
    [...args,'--evidence','SensitiveMarker.json'],[...args,'--as-of','now'],[...args,'--baseline','https://example.invalid/SensitiveMarker'],
    ['check','Orders.azweave','--spec','SensitiveMarker.json']])
    assert.equal((await json(2,[],argv)).readiness.status,'invalid')
})

test('engine warnings cannot mix with the CLI report or escape to stderr',async t=>{
  const {json}=fixture(t,'# azweave: 0.2\nshape: sequence_diagram\na -> b: SensitiveMarker\n',{schemaVersion:1,requirements:[]})
  assert.deepEqual((await json(0)).results,[])
})

test('SDA-07.5: layout preserves approval and has no impact; a semantic change names affected IDs and reasons',async t=>{
  const spec=companion(),{write,json,run}=fixture(t,orders,spec)
  const {model,shapes,edges}=await inspect(orders,{format:'azweave'}),inventory={shapes,edges},parsed=parseSpec(spec,model)
  const {checks}=architectureReport(parsed,model,inventory)
  const inputs={source:orders,model,inventory,parsed,checks,evaluatedAt:asOf,submit:true}
  const {record}=approve(prepareBaseline(inputs),{action:'approve',reviewer:'SensitiveMarker',approvedAt:asOf,inputs})
  assert.ok(record)
  write('review.json',record)
  const baseline=['--baseline','review.json']
  write('Orders.azweave',orders+'# @azweave {"version":1,"positions":{"api":[400,40]}}\n')
  const moved=await json(0,baseline)
  assert.equal(moved.designDigest,record.designDigest)
  assert.deepEqual(moved.impact,{requirements:[],reasons:[]})
  write('Orders.azweave',open)
  assert.deepEqual((await json(1,baseline)).impact,{requirements:['sql-private'],reasons:[{id:'sql-private',reasons:['target-changed']}]})
  assert.match(await run(1,[...args,...baseline]),/Affected requirements: 1\nsql-private: target-changed/)
  write('review.json',{...record,baselineDigest:'0'.repeat(64)})
  assert.equal((await json(2,baseline)).readiness.diagnostics[0].code,'baseline-mismatch')
})

test('strict review lists coverage, missing checks and blocking questions; proposed violations stay informational',async t=>{
  const spec=companion()
  spec.requirements.push({...spec.requirements[0],id:'region'})
  spec.requirements[0].status='proposed'
  spec.blockingQuestions=['network','grants']
  const source=open+'questions: {network: "SensitiveMarker?"; grants: "Who?" {status: answered; answer: "DBA"}}\n'
  const {write,json}=fixture(t,source,spec)
  const draft=await json(1,['--strict'])
  assert.deepEqual([draft.results[0].outcome,draft.results[0].gating,draft.readiness.defaultExitCode],['violated',false,0])
  assert.deepEqual(draft.readiness.blockers,[{code:'uncovered',id:'region'},{code:'check-required',id:'region'},{code:'blocking-question',id:'network'}])
  write('selected.json',{schemaVersion:1,requirements:[]})
  assert.equal((await json(0,['--strict'])).readiness.status,'incomplete')
  write('selected.json',{...companion(),links:[...companion().links,{requirement:'sql-private',target:{node:'SensitiveMarker'}}]})
  assert.equal((await json(2)).readiness.diagnostics[0].code,'missing-target')
})

test('observations require explicit UTC; missing or expired evidence is incomplete, a violation fails both modes',async t=>{
  const spec=companion()
  spec.requirements.push({...spec.requirements[0],id:'restore-time',verification:'observation',goalRef:'recovery-time'})
  spec.links.push({requirement:'restore-time',target:{node:'db'}})
  const {write,json,run}=fixture(t,orders,spec),extra=['--evidence','proof.json','--as-of',asOf]
  const missing=await json(1,['--strict'])
  assert.equal(missing.readiness.blockers[0].code,'evidence-required')
  const record={id:'drill-1',requirement:'restore-time',designDigest:missing.designDigest,method:'SensitiveMarker',
    sourceRef:'https://example.invalid/SensitiveMarker',capturedAt:'2026-12-01T10:00:00Z',measuredMs:1800001}
  const supply=changes=>write('proof.json',{schemaVersion:1,records:[{...record,...changes}]})
  supply({})
  assert.equal((await json(2,extra.slice(0,2))).readiness.diagnostics[0].code,'as-of-required')
  assert.deepEqual((await json(1,extra)).results.map(({id,outcome})=>[id,outcome]),[['sql-path','satisfied'],['restore-time','violated']])
  assert.match(await run(1,[...args,...extra]),/User-supplied observation restore-time .*violated · measurement-over-goal/)
  supply({measuredMs:1800000,expiresAt:asOf})
  const expired=await json(0,extra)
  assert.deepEqual([expired.results[1].reason,expired.readiness.strictExitCode],['expired',1])
  supply({measuredMs:1800000})
  assert.equal((await json(0,[...extra,'--strict'])).readiness.status,'ready')
})

function pinned(packs){
  const spec=companion(),pin=p=>({pack:p.id,version:p.version,digest:parsePolicy(p).digest})
  spec.policyBindings=packs.map(p=>({...pin(p),rule:'sql-private',id:p.id,...spec.links[0]}))
  spec.exclusions=[{...pin(packs[0]),rule:'api-identity',rationale:'SensitiveMarker'}]
  return spec
}

test('policy results and design digests agree with the editor; conflicts fail even for advisory checks',async t=>{
  const pack={...ordersPolicy,source:'SensitiveMarker'},spec=pinned([pack])
  const {model,shapes,edges}=await inspect(orders,{format:'azweave'}),inventory={shapes,edges}
  const {report}=architectureReport(parseSpec(spec,model),model,inventory,{policies:[pack]})
  const {json,write}=fixture(t,orders,spec)
  write('one.json',pack)
  const one=['--policy','one.json'],two=['--policy','two.json']
  const clean=await json(0,[...one,'--strict'])
  assert.equal(clean.designDigest,report.designDigest)
  assert.deepEqual(clean.policyDigests,report.policyDigests)
  assert.deepEqual(clean.exclusions,[{pack:'orders',rule:'api-identity'}])
  const results=items=>items.map(({id,outcome})=>[id,outcome])
  assert.deepEqual(results(clean.results),results(report.results))
  const contrary={...pack,id:'public',rules:[{...pack.rules[1],expected:'public'}]}
  const advisory=pinned([pack,contrary])
  advisory.requirements[0].priority='recommended'
  write('two.json',contrary)
  write('selected.json',advisory)
  const conflict=await json(1,[...one,...two])
  assert.deepEqual(conflict,await json(1,[...two,...one]))
  assert.equal(conflict.readiness.blockers[0].code,'policy-conflict')
  assert.equal(conflict.readiness.strictExitCode,1)
  assert.ok(conflict.results.every(r=>!r.gating))
})

describe('architecture check command',{concurrency:Math.max(1,Math.min(8,availableParallelism()-1))},()=>{
  for(const [name,fn] of queued)it(name,fn)
})
