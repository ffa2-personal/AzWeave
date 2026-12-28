import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {buildContract,verifyContract} from '../src/core/implementation-contract.mjs'
import {prepareSpecKitContext} from '../src/core/spec-kit-context.mjs'
import {prepareBaseline,approve,readBaseline} from '../src/core/baseline.mjs'
import {baselineDigest,candidateDigest,canonicalJson,sha256} from '../src/core/digest.mjs'
import {parsePolicy} from '../src/intelligence/policy-packs.mjs'
import ordersPolicy from '../examples/policies/orders.json' with {type:'json'}
import {inspect} from '../src/core/inspect.mjs'
import {disposeD2} from '../src/core/d2-engine.mjs'
import {parseSpec} from '../src/core/architecture-spec.mjs'
import {checkReport} from '../src/intelligence/fitness.mjs'
import schema from '../schemas/architecture-contract-v1.schema.json' with {type:'json'}

test.after(disposeD2)
const source=`# azweave: 0.2
# PRIVATE_INTRO
# @ref {"title":"PRIVATE_REF","url":"https://example.invalid/PRIVATE_URL"}
# @story [{"mode":"all","title":"Title","caption":"","ids":[],"notes":"PRIVATE_NOTES"}]
requirements: {recovery-time: 30m}
api: "Orders API" {service: azure.app-service; region: westeurope; identity: system-assigned; link: https://example.invalid/PRIVATE_LINK}
db: "Orders database" {service: azure.sql-database}
aux: "Custom service" {service: custom.fictional}
api -> db: "Read" {connectivity: private-endpoint}
api -> db: "Write" {connectivity: private-endpoint}
api <- db: "Notify"
decisions: {audit-team: "Review the logs" {on: db; status: agreed; owner: Ops; rationale: "Reduce audit delays."}}
questions: {capacity: "Quelle capacité ?" {owner: Engineering; on: api}}
`
const target={edge:{src:'api',dst:'db',index:1}}
const requirement=(id,verification,extra={})=>({id,verification,status:'agreed',priority:'mandatory',kind:'quality',
  statement:`Meet ${id}`,acceptance:`Criterion for ${id}`,owner:'Operations',...extra})
const companion={schemaVersion:1,requirements:[
  requirement('sql-private','model',{source:'C:\\Users\\PRIVATE_SOURCE\\workshop.md'}),
  requirement('restore','observation',{goalRef:'recovery-time'}),
  requirement('audit','review')],
  links:[{requirement:'sql-private',target},{requirement:'restore',target:{node:'db'}},{requirement:'audit',target:{decision:'audit-team'}},
    {requirement:'audit',target:{question:'capacity'}}],
  checks:[{id:'sql-path',target,requirement:'sql-private',op:'eq',field:'connectivity',expected:'private-endpoint'}]}
const evaluatedAt='2026-12-01T10:00:00Z',approvedAt='2026-12-01T11:00:00Z',expiresAt='2026-12-02T00:00:00Z'
const approved={state:'approved',asOf:'2026-12-01T12:00:00Z'},draft={...approved,state:'draft'}
let snapshot
test.before(async()=>{
  const {shapes,edges,model}=await inspect(source,{format:'azweave'}),inventory={shapes,edges}
  const checks=checkReport(parseSpec(companion,model),model,inventory)
  const inputs={source,model,inventory,companion,checks,evaluatedAt}
  const {designDigest}=prepareBaseline(inputs)
  const evidence={schemaVersion:1,records:[{id:'private-record',requirement:'restore',designDigest,measuredMs:1738529,
    capturedAt:'2026-11-30T10:00:00Z',expiresAt,method:'PRIVATE_DRILL',sourceRef:'file:///PRIVATE_FILE'}]}
  inputs.evidence=evidence
  const candidate=prepareBaseline(inputs)
  const result=approve(candidate,{reviewer:'PRIVATE_REVIEWER',action:'approve',approvedAt,acceptances:candidate.requirements.acceptance,inputs})
  assert.deepEqual(result.blockers,[])
  snapshot={source,companion,evidence,baseline:result.record}
})

test('1. identical packages, fixed manifest schema, hashes of UTF-8 bytes and strict re-import',async()=>{
  const value=await buildContract(snapshot,approved)
  assert.deepEqual(await buildContract(structuredClone(snapshot),approved),value)
  const {entries,manifest}=value,paths=manifest.files.map(f=>f.path)
  assert.deepEqual(paths,[...paths].sort())
  assert.deepEqual(entries.map(e=>e.path),[...paths,'manifest.json'])
  assert.deepEqual(schema.properties.files.prefixItems.map(item=>item.properties.path.const),paths)
  assert.deepEqual(Object.keys(manifest).sort(),[...schema.required].sort())
  assert.equal(manifest.contractVersion,schema.properties.contractVersion.const)
  assert.equal(manifest.baselineDigest,snapshot.baseline.baselineDigest)
  const hash=text=>createHash('sha256').update(text,'utf8').digest('hex')
  assert.deepEqual(manifest.files,entries.slice(0,-1).map(({path,text})=>({path,sha256:hash(text)})))
  const expectedDigest=hash(entries.at(-1).text)
  assert.equal(verifyContract(JSON.stringify(value),{expectedDigest,baselineDigest:manifest.baselineDigest}).contractDigest,expectedDigest)
  assert.throws(()=>verifyContract(value,{expectedDigest:'a'.repeat(64)}))
  assert.throws(()=>verifyContract(value,{baselineDigest:'b'.repeat(64)}))
  for(const change of [
    v=>{v.entries[2].text=v.entries[2].text.replace('Approved','approved')},v=>{v.entries.at(-1).text+=' '},
    v=>v.entries.reverse(),v=>v.entries.pop(),v=>v.entries.push(v.entries[0]),v=>{v.entries[1]=v.entries[0]},
    v=>{v.manifest.files[0].path=v.entries[0].path='../bad'},v=>{v.manifest.state='draft'},v=>{v.manifest.contractVersion=2},
    v=>{v.manifest.files[0].extra=true},v=>{v.manifest.baselineDigest='a'.repeat(64)},v=>{v.entries[0].extra=true}
  ]){
    const changed=structuredClone(value)
    change(changed)
    if(canonicalJson(changed.manifest)!==canonicalJson(manifest))changed.entries.at(-1).text=canonicalJson(changed.manifest)
    assert.throws(()=>verifyContract(changed))
  }
})

test('1. even rehashed entries must agree on state, mappings, results and coverage',async()=>{
  const contract=await buildContract(snapshot,approved)
  for(const [path,change] of [
    ['validation-report.json',report=>{report.state='draft'}],
    ['validation-report.json',report=>{report.results=[]}],
    ['validation-report.json',report=>{report.acceptances=[]}],
    ['validation-report.json',report=>{report.results[0].expected='public'}],
    ['validation-report.json',report=>{report.results[0].observed='public'}],
    ['architecture-model.json',model=>{model.connections[1].connectivity='public'}],
    ['architecture-model.json',model=>{model.goals['recovery-time']='15m'}],
    ['traceability.json',trace=>{trace.connections[1].target.edge.index=0}],
    ['traceability.json',trace=>{trace.links[0].target={node:'missing'}}],
    ['requirements.json',spec=>{spec.blockingQuestions=['capacity']}]
  ]){
    const changed=structuredClone(contract),entry=changed.entries.find(item=>item.path===path)
    const data=JSON.parse(entry.text)
    change(data)
    entry.text=canonicalJson(data)
    changed.manifest.files.find(item=>item.path===path).sha256=sha256(entry.text)
    changed.entries.at(-1).text=canonicalJson(changed.manifest)
    assert.throws(()=>verifyContract(changed),/Invalid implementation contract/)
  }
})

test('2. require the reviewed inputs, reject earlier export, re-evaluate expiry, and never mutate history',async()=>{
  const original=JSON.stringify(snapshot)
  const changed={...snapshot.evidence.records[0],sourceRef:'new'}
  for(const change of [{baseline:null},{source:source+'# formatting\n'},{source:source.replace('westeurope','eastus')},
    {companion:{...companion,checks:[]}},{evidence:undefined},{evidence:{schemaVersion:1,records:[changed]}},
    {evidence:{schemaVersion:1,records:[...snapshot.evidence.records,{...changed,id:'extra'}]}}])
    await assert.rejects(buildContract({...snapshot,...change},approved),/approved baseline|[Ss]tale/)
  await assert.rejects(buildContract(snapshot,{state:'draft'}),/asOf/)
  await assert.rejects(buildContract(snapshot,{asOf:approvedAt}),/state/)
  await assert.rejects(buildContract(snapshot,{...approved,asOf:evaluatedAt}),/at or after approval/)
  await assert.rejects(buildContract(snapshot,{...approved,asOf:expiresAt}),/evidence-unknown: restore/)
  const expired=verifyContract(await buildContract(snapshot,{...draft,asOf:expiresAt}))
  assert.equal(expired.manifest.baselineDigest,null)
  assert.match(expired.brief,/^> \*\*DRAFT[\s\S]+restore · observation restore: unknown.*expired/)
  const missing=verifyContract(await buildContract({...snapshot,evidence:undefined},draft))
  assert.match(missing.brief,/evidence-required/)
  assert.equal(original,JSON.stringify(snapshot))
})

test('approved export explains a catalog change and keeps the evidence and stale candidate blockers',async()=>{
  const {model,shapes,edges}=await inspect(source,{format:'azweave'})
  const inputs={source,companion,model:{...model,catalog:'00000000'},inventory:{shapes,edges},evaluatedAt,evaluate:true}
  const evidence=structuredClone(snapshot.evidence)
  evidence.records[0].designDigest=prepareBaseline(inputs).designDigest
  inputs.evidence=evidence
  const candidate=prepareBaseline(inputs)
  const {record:baseline}=approve(candidate,{inputs,reviewer:'PRIVATE_REVIEWER',action:'approve',approvedAt,acceptances:candidate.requirements.acceptance})
  const original=JSON.stringify(baseline)
  await assert.rejects(buildContract({source,companion,evidence,baseline},approved),({message})=>{
    assert.ok(message.includes(`catalog changed (00000000 → ${model.catalog})`))
    assert.match(message,/design digest.*approval remains on record.*evidence for the current design.*new approval/)
    assert.match(message,/evidence-unknown: restore; stale-candidate:/)
    assert.doesNotMatch(message,/PRIVATE_|private-record|1738529/)
    return true
  })
  assert.equal(JSON.stringify(baseline),original)
  assert.deepEqual(readBaseline(baseline).problems,[])
  await assert.rejects(buildContract({...snapshot,evidence},approved),/^Error: Stale or invalid approval\. evidence-unknown:/)
  await assert.rejects(buildContract({source,companion,evidence,baseline:{...baseline,baselineDigest:null}},approved),/intact approved baseline/)
})

test('2. rehashed false claims about acceptance, coverage, approval time, evidence or checks fail replay',async()=>{
  for(const change of [r=>{r.approval.acceptances=[]},r=>{r.approval.acceptances[0].criterion='another'},
    r=>{r.approval.acceptances.push(r.approval.acceptances[0])},r=>{r.coverage.traced=0},r=>{r.requirements.mandatory=0},
    r=>{r.approval.approvedAt='2026-12-01T09:59:59.000Z'},r=>{r.approval.approvedAt='2026-12-02T00:00:00.000Z'},
    r=>{r.sourceDigests.architecture='a'.repeat(64)},r=>{r.evidenceDigests=[]},r=>{r.report.results=[]},
    r=>{r.report.results[0].observed='public'},r=>{r.report=null}]){
    const {baselineDigest:old,...record}=structuredClone(snapshot.baseline)
    change(record)
    record.candidateDigest=candidateDigest(record)
    const baseline={...record,baselineDigest:baselineDigest(record)}
    assert.deepEqual(readBaseline(baseline).problems,[])
    await assert.rejects(buildContract({...snapshot,baseline,checks:record.report},{...approved,asOf:expiresAt}),/Stale/)
  }
})

test('3. AW-05 tables, every criterion, owner and method, verifiable links and ordered connection mappings',async()=>{
  const {spec,model,records,traceability,brief,report}=verifyContract(await buildContract(snapshot,approved))
  for(const r of companion.requirements){
    assert.match(brief,new RegExp(`${r.id}.*${r.verification}.*${r.owner}`))
    assert.ok(brief.includes(r.acceptance))
  }
  assert.match(brief,/## Decisions[\s\S]+Reduce audit delays\.[\s\S]+## Open questions[\s\S]+Quelle capacité \?[\s\S]+## Services[\s\S]+## Connections/)
  assert.equal(records.questions[0].text,'Quelle capacité ?')
  assert.equal(model.services.find(item=>item.id==='api').identity,'system-assigned')
  assert.deepEqual(spec.checks,companion.checks)
  assert.deepEqual(report.acceptances,snapshot.baseline.approval.acceptances)
  assert.deepEqual(traceability.components.map(c=>c.id),model.nodes.map(n=>n.id))
  assert.deepEqual(traceability.connections.map(c=>c.target.edge),[{src:'api',dst:'db',index:0},target.edge,{src:'db',dst:'api',index:0}])
  assert.equal(traceability.links.length,companion.links.length)
  assert.deepEqual(traceability.unresolved,[])
  const broken=verifyContract(await buildContract({...snapshot,source:source.replace(/^api -> db: "Write".*\n/m,'')},draft))
  assert.equal(broken.traceability.links.length,companion.links.length-1)
  assert.deepEqual(broken.traceability.unresolved,[{requirement:'sql-private',problem:'missing-target'}])
  assert.match(broken.brief,/sql-private: broken-link/)
})

test('4. source, intro, links, notes, paths and raw evidence are absent even from the brief and failure reasons',async()=>{
  const clean=value=>assert.doesNotMatch(JSON.stringify(value),/PRIVATE_|private-record|1738529|example\.invalid|# azweave:|sourceRef|measuredMs/)
  clean(await buildContract(snapshot,approved))
  clean(parseSpec('PRIVATE_COMPANION'))
  clean(readBaseline('PRIVATE_BASELINE'))
  assert.throws(()=>verifyContract('PRIVATE_CONTRACT'),{message:'Invalid implementation contract: invalid JSON in package.'})
  const edited=structuredClone(snapshot)
  edited.evidence.records[0].measuredMs=9999999
  clean(await buildContract(edited,draft))
  edited.companion.requirements[0].owner='See /home/PRIVATE_OWNER/team'
  edited.companion.requirements[1].statement='Check \\\\server\\PRIVATE_PATH'
  edited.companion.requirements[2].acceptance='Open C:\\Users\\PRIVATE_ACCOUNT\\notes'
  clean(await buildContract(edited,draft))
  await assert.rejects(buildContract({...snapshot,evidence:'PRIVATE_BAD_JSON'},draft),/Invalid evidence bundle/)
  await assert.rejects(buildContract({...snapshot,companion:'Orders.spec.json'},draft),/Invalid companion/)
})

test('5. unknown service with no Bicep mapping is still scoped; no checks and no evidence are needed for exploration',async()=>{
  const value=await buildContract({source,companion:{schemaVersion:1,requirements:[]}},draft)
  const {model,traceability,report}=verifyContract(value)
  assert.equal(model.services.find(s=>s.id==='aux').resourceType,null)
  assert.ok(traceability.components.some(c=>c.id==='aux'))
  assert.deepEqual(report.results,[])
})

test('contracts replay pinned policy checks and retain exclusions without exporting pack sources',async()=>{
  const pack={...ordersPolicy,source:'PRIVATE_POLICY'},identity={id:pack.id,version:pack.version,digest:parsePolicy(pack).digest}
  const pin={pack:pack.id,version:pack.version,digest:identity.digest}
  const binding={...pin,rule:'sql-private',id:'private',requirement:'sql-private',target}
  const exclusion={...pin,rule:'api-identity',rationale:'Not applicable here.'}
  const effectiveChecks=[{...companion.checks[0],id:'orders:sql-private:private'}]
  const input={source,companion:{...companion,checks:[],policyBindings:[binding],exclusions:[exclusion]},policies:[pack]}
  await assert.rejects(buildContract({...input,policies:[]},draft),/missing-pack/)
  const value=await buildContract(input,draft)
  const {spec,report,manifest,brief}=verifyContract(value)
  assert.doesNotMatch(JSON.stringify(value),/PRIVATE_POLICY/)
  assert.match(brief,/Excluded orders:api-identity/)
  assert.deepEqual([spec.policies,spec.policyBindings,spec.exclusions,spec.checks],[[identity],[binding],[exclusion],effectiveChecks])
  assert.deepEqual(report.policyDigests,[identity.digest])
  assert.equal(report.results[0].id,effectiveChecks[0].id)
  assert.equal(report.results[0].outcome,'satisfied')
  assert.notEqual(manifest.designDigest,snapshot.baseline.designDigest)
  await assert.rejects(buildContract({...snapshot,policies:[pack]},approved),/Stale/)
  const changed=value.entries.find(entry=>entry.path==='requirements.json')
  const edited=JSON.parse(changed.text)
  edited.policyBindings[0].digest='0'.repeat(64)
  changed.text=canonicalJson(edited)
  value.manifest.files.find(file=>file.path===changed.path).sha256=sha256(changed.text)
  value.entries.at(-1).text=canonicalJson(value.manifest)
  assert.throws(()=>verifyContract(value),/policy pin mismatch/)
})

test('G5. dated evidence for a review requirement travels as current or not, and nothing else of it is exported',async()=>{
  const {shapes,edges,model}=await inspect(source,{format:'azweave'}),inventory={shapes,edges}
  const {designDigest}=snapshot.baseline,drill=snapshot.evidence.records[0]
  const audit={id:'audit-record',requirement:'audit',designDigest,method:'PRIVATE_AUDIT',sourceRef:'file:///PRIVATE_AUDIT_FILE',capturedAt:'2026-11-30T10:00:00Z',expiresAt:'2026-12-01T18:00:00Z'}
  const evidence={schemaVersion:1,records:[drill,audit]}
  const inputs={source,model,inventory,companion,checks:checkReport(parseSpec(companion,model),model,inventory),evidence,evaluatedAt}
  const candidate=prepareBaseline(inputs)
  const {record:baseline,blockers}=approve(candidate,{reviewer:'PRIVATE_REVIEWER',action:'approve',approvedAt,acceptances:candidate.requirements.acceptance,inputs})
  assert.deepEqual(blockers,[])
  const dated={...snapshot,evidence,baseline},result=entries=>JSON.parse(entries.find(entry=>entry.path==='validation-report.json').text).results.find(found=>found.id==='audit')
  // While the record is current the approved contract carries a satisfied result with nothing compared.
  const built=await buildContract(dated,approved)
  assert.deepEqual(result(verifyContract(built).entries??built.entries),{id:'audit',requirement:'audit',basis:'observation',outcome:'satisfied',gating:true,target:{goal:null},op:null,expected:null,
    field:'evidence-expiry',observed:null,reason:null})
  assert.doesNotMatch(JSON.stringify(built),/PRIVATE_AUDIT|audit-record|2026-12-01T18:00:00/)
  // A receiver's planning context says current, not satisfied, for it.
  assert.match(JSON.stringify(prepareSpecKitContext(built)),/User-supplied dated evidence for the review at export: current/)
  // Once it has expired an approved export is refused, and a draft says why without the record.
  await assert.rejects(buildContract(dated,{...approved,asOf:'2026-12-01T18:00:00Z'}),/evidence-unknown: audit/)
  const draftBuilt=await buildContract(dated,{...draft,asOf:'2026-12-01T18:00:00Z'})
  assert.deepEqual([result(draftBuilt.entries).outcome,result(draftBuilt.entries).reason],['unknown','User-supplied evidence: expired.'])
  assert.match(verifyContract(draftBuilt).brief,/audit · observation audit: unknown/)
  // Without a dated record the package has no result for the review requirement, as before.
  assert.equal(result((await buildContract(snapshot,approved)).entries),undefined)
})
