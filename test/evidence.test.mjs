import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {build} from 'esbuild'
import {parseEvidence,evaluateObservations,reportEnvelope,architectureReport,observationsText,observationScope,evidenceStates,evidenceSchemaVersion,reportVersion,maxEvidenceSource} from '../src/intelligence/evidence.mjs'
import {verificationSummary,checkReport,outcomes} from '../src/intelligence/fitness.mjs'
import {parseSpec,observedGoals} from '../src/core/architecture-spec.mjs'
import {prepareBaseline,approve,verifyBaseline,readBaseline,baselineText,blockerCodes,scopes} from '../src/core/baseline.mjs'
import {designSummary} from '../src/core/summary.mjs'
import {canonicalJson,digest,designDigest,candidateDigest} from '../src/core/digest.mjs'
import {inspect} from '../src/core/inspect.mjs'
import {disposeD2} from '../src/core/d2-engine.mjs'
import {catalogRevision} from '../src/intelligence/services.mjs'
import evidenceSchema from '../schemas/architecture-evidence-v1.schema.json' with {type:'json'}
import reportSchema from '../schemas/architecture-report-v1.schema.json' with {type:'json'}
import baselineSchema from '../schemas/architecture-baseline-v1.schema.json' with {type:'json'}
import pkg from '../package.json' with {type:'json'}

test.after(disposeD2)
// The Orders example with a recovery-time goal: one requirement the model can
// check, and one that only a restore test can establish.
const orders=`# azweave: 0.2
requirements: {recovery-time: 30m}
api: "Orders API" {service: azure.app-service}
db: "Orders database" {service: azure.sql-database}
api -> db: "Insert order" {connectivity: private-endpoint}
`
const sqlPath={edge:{src:'api',dst:'db',index:0}}
const companion={schemaVersion:1,requirements:[
  {id:'sql-private',statement:'The Orders API must use a private endpoint for SQL.',kind:'constraint',priority:'mandatory',status:'agreed',
    acceptance:'The API to SQL connection declares private-endpoint.',verification:'model'},
  {id:'restore-time',statement:'Restore the Orders database within the agreed recovery time.',kind:'quality',priority:'mandatory',status:'agreed',
    acceptance:'A restore test finishes within the recovery-time goal.',verification:'observation',goalRef:'recovery-time'}
],links:[{requirement:'sql-private',target:sqlPath},{requirement:'restore-time',target:{node:'db'}}],
checks:[{id:'sql-path',requirement:'sql-private',target:sqlPath,field:'connectivity',op:'eq',expected:'private-endpoint'}]}
const edit=change=>{
  const spec=structuredClone(companion)
  change(spec)
  return spec
}
const asOf='2026-12-18T09:30:00Z',at='2026-12-18T09:30:00.000Z',approvedAt='2026-12-18T10:00:00Z'
const compiled=new Map()
// One source and companion as every consumer reads them, with the digest an evidence record must name.
async function design(source=orders,spec=companion){
  if(!compiled.has(source)){
    const {shapes,edges,model}=await inspect(source,{format:'azweave'})
    compiled.set(source,{source,model,inventory:{shapes,edges}})
  }
  const {model,inventory}=compiled.get(source),parsed=parseSpec(spec,model)
  return {source,model,inventory,parsed,text:JSON.stringify(spec),id:parsed.diagnostics.length?null:designDigest({model,inventory,companion:parsed})}
}
const bundle=(...records)=>({schemaVersion:1,records})
const drill=(designDigest,extra)=>({id:'drill-1',requirement:'restore-time',designDigest,method:'Restore drill',sourceRef:'OPS-1482',capturedAt:'2026-12-01T10:00:00Z',measuredMs:1_800_000,...extra})
// The record as it is read: one spelling for each time.
const stored=({capturedAt,expiresAt,...record})=>({...record,capturedAt:capturedAt.replace(/(:\d\d)Z$/,'$1.000Z'),...(expiresAt&&{expiresAt:expiresAt.replace(/(:\d\d)Z$/,'$1.000Z')})})
const observe=({parsed,model,inventory},evidence,time=asOf)=>architectureReport(parsed,model,inventory,{evidence,asOf:time})
const seen=({observations})=>observations.results.map(({id,outcome,expected,observed})=>[id,outcome,expected,observed])
const refs=({observations},index=0)=>observations.results[index].evidenceRefs.map(({id,state})=>[id,state])
const found=({diagnostics})=>diagnostics.map(({code,pointer})=>[code,pointer])
// What the editor and MCP hand to a baseline: the checks evaluated here and the evidence as supplied.
const inputs=({source,model,inventory,parsed,text},evidence,extra)=>({source,model,inventory,companion:text,parsed,checks:checkReport(parsed,model,inventory),evidence,evaluatedAt:asOf,...extra})
const blocked=result=>result.blockers.map(({code,id})=>[code,id])
const sign=(candidate,current,extra)=>approve(candidate,{reviewer:'A. Reviewer',action:'approve',approvedAt,acceptances:candidate.requirements.acceptance,inputs:current,...extra})
// Enough of JSON Schema 2020-12 for the published evidence, report and baseline schemas.
function invalid(value,rule,root=rule,path=''){
  if(rule===false)return [`${path}: not allowed`]
  const errors=rule.$ref?invalid(value,root.$defs[rule.$ref.split('/').at(-1)],root,path):[]
  const type=value===null?'null':Array.isArray(value)?'array':Number.isInteger(value)?'integer':typeof value
  const fail=what=>{errors.push(`${path}: ${what}`)}
  if(rule.type&&![rule.type].flat().some(name=>name===type||(name==='number'&&type==='integer')))fail(`expected ${rule.type}`)
  if(Object.hasOwn(rule,'const')&&value!==rule.const)fail('const')
  if(rule.enum&&!rule.enum.includes(value))fail('enum')
  if(rule.pattern&&typeof value==='string'&&!new RegExp(rule.pattern).test(value))fail('pattern')
  if(rule.minimum!==undefined&&typeof value==='number'&&value<rule.minimum)fail('minimum')
  if(rule.maximum!==undefined&&typeof value==='number'&&value>rule.maximum)fail('maximum')
  if(rule.maxItems!==undefined&&type==='array'&&value.length>rule.maxItems)fail('maxItems')
  if(type==='object'){
    for(const key of rule.required??[])if(!Object.hasOwn(value,key))errors.push(`${path}/${key}: required`)
    for(const [key,item] of Object.entries(value)){
      if(Object.hasOwn(rule.properties??{},key))errors.push(...invalid(item,rule.properties[key],root,`${path}/${key}`))
      else if(rule.additionalProperties===false)errors.push(`${path}/${key}: unknown`)
    }
  }
  if(type==='array'&&rule.items)value.forEach((item,i)=>errors.push(...invalid(item,rule.items,root,`${path}/${i}`)))
  const branch=rule.if&&(invalid(value,rule.if,root,path).length?rule.else:rule.then)
  if(branch!==undefined&&branch!==null&&rule.if)errors.push(...invalid(value,branch,root,path))
  return errors
}

test('1. a 30m goal and a measurement of 1,800,000 ms satisfy the criterion, and one millisecond more violates it',async()=>{
  const current=await design(),{id,parsed}=current
  assert.deepEqual(found(parsed),[])
  const met=observe(current,bundle(drill(id)))
  assert.deepEqual(met.observations.results,[{id:'restore-time',requirement:'restore-time',basis:'observation',outcome:'satisfied',gating:true,target:{goal:'recovery-time'},field:'measuredMs',op:'lte',
    expected:1_800_000,observed:1_800_000,pointer:'/requirements/recovery-time',reason:null,
    evidenceRefs:[{id:'drill-1',digest:digest(stored(drill(id))),capturedAt:'2026-12-01T10:00:00.000Z',expiresAt:null,measuredMs:1_800_000,state:'selected',reason:null}]}])
  assert.deepEqual([met.designDigest,met.observations.asOf,met.observations.diagnostics,met.observations.evidenceDigests],[id,at,[],[digest(stored(drill(id)))]])
  const over=observe(current,bundle(drill(id,{measuredMs:1_800_001})))
  assert.deepEqual(seen(over),[['restore-time','violated',1_800_000,1_800_001]])
  assert.equal(over.observations.results[0].reason,'Evidence drill-1 reports 1800001 ms, more than the recovery-time goal of 30m (1800000 ms).')
  assert.deepEqual(refs(over),[['drill-1','selected']])
  assert.deepEqual(seen(observe(current,bundle(drill(id,{measuredMs:0})))),[['restore-time','satisfied',1_800_000,0]])
  // The goal is read with the duration parser of the language, however it is spelled.
  for(const [goal,limit] of [['1800s',1_800_000],['0.5h',1_800_000],['PT30M',1_800_000],['1h 30m',5_400_000],['1.5s',1500]]){
    const spelled=await design(orders.replace('30m',`"${goal}"`))
    assert.deepEqual([seen(observe(spelled,bundle(drill(spelled.id,{measuredMs:limit})))),seen(observe(spelled,bundle(drill(spelled.id,{measuredMs:limit+1}))))],
      [[['restore-time','satisfied',limit,limit]],[['restore-time','violated',limit,limit+1]]],goal)
  }
  // A goal that is not a duration is not compared, whatever was measured.
  const vague=await design(orders.replace('30m','"soon"')),unread=observe(vague,bundle(drill(vague.id,{measuredMs:0})))
  assert.deepEqual(seen(unread),[['restore-time','unknown',null,null]])
  const latencyUnit=await design(orders.replace('30m','200ms'))
  assert.deepEqual(seen(observe(latencyUnit,bundle(drill(latencyUnit.id,{measuredMs:1})))),[['restore-time','unknown',null,null]])
  assert.equal(unread.observations.results[0].reason,'Goal recovery-time is "soon", which is not a duration in whole milliseconds, so the measurement is not compared.')
  // The requirement stands on the observation, and the summary says whose measurement it is.
  const rows=results=>verificationSummary(parsed,[...results.checks.results,...results.observations.results])
  assert.deepEqual(rows(met),[
    {requirement:'sql-private',method:'model',gating:true,status:'satisfied',blocking:false,checks:['sql-path'],reason:null},
    {requirement:'restore-time',method:'observation',gating:true,status:'satisfied',blocking:false,checks:[],
      reason:'User-supplied evidence drill-1 meets the goal. AzWeave did not take, fetch or attest the measurement.'}])
  assert.deepEqual(rows(over)[1],{requirement:'restore-time',method:'observation',gating:true,status:'violated',blocking:true,checks:[],reason:over.observations.results[0].reason})
  // Model and observation outcomes are counted apart in one envelope.
  const none={satisfied:0,violated:0,unknown:0,'not-applicable':0}
  assert.deepEqual(met.report,{reportVersion:1,designDigest:id,toolVersion:pkg.version,catalogRevision,policyDigests:[],asOf:at,
    results:[{...met.checks.results[0],evidenceRefs:[]},met.observations.results[0]],diagnostics:[],counts:{model:{...none,satisfied:1},observation:{...none,satisfied:1}}})
  assert.deepEqual(over.report.counts,{model:{...none,satisfied:1},observation:{...none,violated:1}})
  assert.deepEqual(met.report.results.map(result=>Object.keys(result).sort()),Array(2).fill(reportSchema.$defs.result.required.toSorted()))
  assert.deepEqual([observationsText(met.observations.results),observationsText(over.observations.results),observationsText([])],
    ['1 satisfied · 0 violated · 0 unknown','0 satisfied · 1 violated · 0 unknown','No observations'])
  assert.match(observationScope(met.observations.results,at),/^ Observations: 1 requirement is verified by observation, compared as of 2026-12-18T09:30:00\.000Z with measurements the user supplied\. AzWeave did not take, fetch or attest them: .+ unknown is not a pass\.$/)
  assert.equal(observationScope([]),'')
  assert.match(observationScope([{observed:0},{observed:null}],at),/1 of 2 requirements was compared/)
})

test('2. at expiresAt the observation is unknown, and so is a record for a different design digest',async()=>{
  const current=await design(),{id,parsed}=current
  const expiring=drill(id,{expiresAt:asOf}),expired=observe(current,bundle(expiring))
  assert.deepEqual([seen(expired),refs(expired)],[[['restore-time','unknown',1_800_000,null]],[['drill-1','expired']]])
  assert.equal(expired.observations.results[0].reason,`The newest evidence for requirement restore-time, drill-1, expired at ${at}. Expired evidence cannot establish that the goal is met.`)
  assert.equal(expired.observations.results[0].evidenceRefs[0].reason,`Expired at ${at}, which is not after the evaluation time ${at}.`)
  // One millisecond before it expires the same record still counts, and after it never does.
  assert.deepEqual([seen(observe(current,bundle(expiring),'2026-12-18T09:29:59.999Z')),refs(observe(current,bundle(expiring),'2026-12-18T09:29:59.999Z'))],
    [[['restore-time','satisfied',1_800_000,1_800_000]],[['drill-1','selected']]])
  assert.deepEqual(seen(observe(current,bundle(expiring),'2027-06-01T00:00:00Z')),[['restore-time','unknown',1_800_000,null]])
  assert.deepEqual(seen(observe(current,bundle(drill(id,{expiresAt:'2026-12-18T09:30:00.001Z'})))),[['restore-time','satisfied',1_800_000,1_800_000]])
  // An older record that has not expired does not stand in for the newest one.
  const older=drill(id,{id:'drill-0',capturedAt:'2026-11-01T10:00:00Z'}),lapsed=observe(current,bundle(older,expiring))
  assert.deepEqual([seen(lapsed),refs(lapsed)],[[['restore-time','unknown',1_800_000,null]],[['drill-1','expired'],['drill-0','superseded']]])
  // A measurement counts only for the design it was taken for.
  const other='0'.repeat(64),foreign=observe(current,bundle(drill(other)))
  assert.deepEqual([seen(foreign),refs(foreign)],[[['restore-time','unknown',1_800_000,null]],[['drill-1','mismatched']]])
  assert.equal(foreign.observations.results[0].reason,'No evidence for requirement restore-time was recorded for this design digest. Record drill-1 names another design, and a measurement counts only for the design it was taken for.')
  assert.equal(foreign.observations.results[0].evidenceRefs[0].reason,`Recorded for design digest ${other}, not for the design evaluated here, ${id}.`)
  // So evidence taken before a design change says nothing about the changed design, even a looser one.
  const changed=await design(orders.replace('30m','1h')),carried=observe(changed,bundle(drill(id)))
  assert.notEqual(changed.id,id)
  assert.deepEqual([seen(carried),refs(carried)],[[['restore-time','unknown',3_600_000,null]],[['drill-1','mismatched']]])
  assert.deepEqual(seen(observe(changed,bundle(drill(id),drill(changed.id,{id:'drill-2'})))),[['restore-time','satisfied',3_600_000,1_800_000]])
  // Neither is a pass: the requirement is unknown and blocks, and both records stay visible with the reason.
  for(const result of [expired,foreign]){
    const [,row]=verificationSummary(parsed,[...result.checks.results,...result.observations.results])
    assert.deepEqual([row.status,row.blocking,row.reason],['unknown',true,`${result.observations.results[0].reason} An unknown result is not a pass.`])
    assert.deepEqual(result.report.counts.observation,{satisfied:0,violated:0,unknown:1,'not-applicable':0})
    assert.equal(result.report.results[1].evidenceRefs.length,1)
  }
})

test('3. without evidence the mandatory observation blocks approval even when model checks pass',async()=>{
  const current=await design(),{id,parsed}=current
  const bare=prepareBaseline({...inputs(current),submit:true})
  assert.deepEqual([bare.state,bare.scope,blocked(bare),bare.evidenceDigests],['draft','traceability, checks and observations',[['evidence-required','restore-time']],[]])
  assert.equal(bare.blockers[0].message,'Requirement restore-time is verified by observation and has no evidence. No evidence was supplied for requirement restore-time. It cannot be approved without current evidence that meets the goal.')
  assert.deepEqual(bare.report.results.map(({id,basis,outcome})=>[id,basis,outcome]),[['sql-path','model','satisfied'],['restore-time','observation','unknown']])
  assert.deepEqual([bare.report.counts.model.satisfied,bare.report.counts.observation.unknown,bare.report.asOf],[1,1,at])
  const refused=sign(bare,inputs(current))
  assert.deepEqual([refused.approved,refused.record,blocked(refused)],[false,null,[['evidence-required','restore-time']]])
  // A satisfied check that names the observation requirement is still not evidence.
  const doubled=await design(orders,edit(spec=>{
    spec.links.push({requirement:'restore-time',target:sqlPath})
    spec.checks.push({id:'restore-path',requirement:'restore-time',target:sqlPath,field:'connectivity',op:'eq',expected:'private-endpoint'})
  }))
  const checked=prepareBaseline({...inputs(doubled),submit:true})
  assert.deepEqual([checked.report.results.map(({id,outcome})=>[id,outcome]),blocked(checked)],
    [[['restore-path','satisfied'],['sql-path','satisfied'],['restore-time','unknown']],[['evidence-required','restore-time']]])
  const [,row]=verificationSummary(doubled.parsed,checked.report.results)
  assert.deepEqual([row.status,row.blocking,row.checks],['missing-evidence',true,['restore-path']])
  assert.match(row.reason,/^No evidence was supplied for requirement restore-time\. It is verified by observation, which a check does not replace\.$/)
  // Evidence that is empty, for another requirement's design, expired, tied or failing does not clear it either.
  for(const [evidence,expected,reason] of [
    [bundle(),[['evidence-required','restore-time']],/has no evidence\. No evidence record names requirement restore-time\./],
    [bundle(drill('0'.repeat(64))),[['evidence-unknown','restore-time']],/no current evidence establishes it\. No evidence for requirement restore-time was recorded for this design digest\./],
    [bundle(drill(id,{expiresAt:asOf})),[['evidence-unknown','restore-time']],/drill-1, expired at 2026-12-18T09:30:00\.000Z\./],
    [bundle(drill(id),drill(id,{id:'drill-2',measuredMs:1})),[['evidence-unknown','restore-time']],/captured at the same time, 2026-12-01T10:00:00\.000Z, with different measurements/],
    [bundle(drill(id,{measuredMs:1_800_001})),[['evidence-violated','restore-time']],/its evidence misses the goal\. Evidence drill-1 reports 1800001 ms/]
  ]){
    const candidate=prepareBaseline({...inputs(current,evidence),submit:true})
    assert.deepEqual([candidate.state,blocked(candidate)],['draft',expected])
    assert.match(candidate.blockers[0].message,reason)
    assert.equal(sign(candidate,inputs(current,evidence)).approved,false)
  }
  // A bundle with a problem is rejected whole: each problem blocks, and nothing in it is taken.
  const broken=prepareBaseline({...inputs(current,bundle(drill(id),drill(id,{id:'drill-2',measuredMs:-1}))),submit:true})
  assert.deepEqual(broken.blockers.map(({code,id,problem})=>[code,id,problem]),[['invalid-evidence','/records/1/measuredMs','invalid-field'],['evidence-required','restore-time',undefined]])
  assert.deepEqual([broken.evidenceDigests,broken.report.diagnostics.map(({input,code,pointer})=>[input,code,pointer])],[[],[['evidence','invalid-field','/records/1/measuredMs']]])
  assert.deepEqual(blocked(prepareBaseline(inputs(current,'Orders API.evidence.json'))),[['invalid-evidence','evidence'],['evidence-required','restore-time']])
  // Without an evaluation time nothing is read from the evidence, and the clock is not asked.
  const untimed=prepareBaseline(inputs(current,bundle(drill(id)),{evaluatedAt:undefined}))
  assert.deepEqual([blocked(untimed),untimed.report.asOf,untimed.candidateDigest],[[['evidence-required','restore-time'],['evaluation-time-required','evaluatedAt']],null,null])
  // Current evidence that meets the goal clears it. The record is what the editor and MCP report for the same inputs.
  const evidence=bundle(drill(id,{expiresAt:'2027-06-01T00:00:00Z'})),candidate=prepareBaseline({...inputs(current,evidence),submit:true})
  assert.deepEqual([candidate.state,candidate.blockers,candidate.requirements.acceptance,candidate.evidenceDigests],['in-review',[],[],[digest(stored(evidence.records[0]))]])
  assert.deepEqual(candidate.report,observe(current,evidence).report)
  const {approved,record}=sign(candidate,inputs(current,evidence))
  assert.deepEqual([approved,record.state,record.report,readBaseline(baselineText(record)).problems],[true,'approved',candidate.report,[]])
  for(const value of [bare,checked,broken,untimed,candidate,record]){
    assert.deepEqual(invalid(JSON.parse(baselineText(value)),baselineSchema),[])
    if(value.report)assert.deepEqual(invalid(value.report,reportSchema),[])
    for(const {code} of value.blockers)assert.ok(blockerCodes.includes(code),code)
  }
  assert.deepEqual([baselineSchema.properties.scope.enum,baselineSchema.properties.report.required],[scopes,reportSchema.required])
  // The record keeps digests and measurements, never the text of the evidence.
  assert.doesNotMatch(baselineText(record),/OPS-1482|Restore drill|sourceRef|method/)
  // An observation that does not gate is reported and blocks nothing.
  const proposed=await design(orders,edit(spec=>{spec.requirements[1].status='proposed'})),open=prepareBaseline({...inputs(proposed),submit:true})
  assert.deepEqual([open.state,open.blockers,open.report.results[1].outcome,open.report.results[1].gating],['in-review',[],'unknown',false])
  // Evidence nobody asked for is a problem of the bundle, not a silent extra.
  const reviewed=await design(orders,edit(spec=>{spec.requirements[1].verification='review'}))
  const stray=prepareBaseline({...inputs(reviewed,evidence),submit:true})
  assert.deepEqual([stray.scope,stray.blockers.map(({code,id,problem})=>[code,id,problem])],['traceability and checks',[['invalid-evidence','/records/0/requirement','not-observed']]])
  assert.deepEqual(prepareBaseline({...inputs(reviewed,bundle()),submit:true}).blockers,[])
})

test('4. changing the evidence bundle changes the candidate digest and leaves the design digest unchanged',async()=>{
  const current=await design(),{id}=current
  const first=bundle(drill(id)),candidate=prepareBaseline({...inputs(current,first),submit:true})
  assert.equal(candidate.designDigest,id)
  assert.equal(candidate.candidateDigest,candidateDigest({designDigest:id,evidenceDigests:candidate.evidenceDigests,report:candidate.report,evaluatedAt:asOf}))
  const digests=new Set([candidate.candidateDigest])
  // Another measurement, another reference, another record, no record and no bundle are each another candidate.
  for(const evidence of [bundle(drill(id,{measuredMs:1_700_000})),bundle(drill(id,{sourceRef:'OPS-1483'})),bundle(drill(id,{method:'Failover exercise'})),
    bundle(drill(id),drill(id,{id:'drill-0',capturedAt:'2026-11-01T10:00:00Z'})),bundle(drill(id,{expiresAt:'2027-06-01T00:00:00Z'})),bundle(),undefined]){
    const next=prepareBaseline({...inputs(current,evidence),submit:true})
    assert.equal(next.designDigest,id)
    assert.deepEqual(next.design,candidate.design)
    assert.ok(!digests.has(next.candidateDigest),JSON.stringify(evidence))
    digests.add(next.candidateDigest)
    // The candidate that was reviewed is stale once the evidence is another.
    assert.ok(blocked(sign(candidate,inputs(current,evidence))).some(([code,digest])=>code==='stale-candidate'&&digest===candidate.candidateDigest))
  }
  // The same bundle as text, with other spacing and key order, is the same candidate.
  const respelled=JSON.stringify({records:[Object.fromEntries(Object.entries(drill(id,{capturedAt:'2026-12-01T10:00:00.000Z'})).reverse())],schemaVersion:1},null,2)
  assert.equal(prepareBaseline({...inputs(current,respelled),submit:true}).candidateDigest,candidate.candidateDigest)
  assert.equal(sign(candidate,inputs(current,respelled)).approved,true)
  // The evaluation time is the time the evidence is read as of: later, and the same bundle has expired.
  const expiring=bundle(drill(id,{expiresAt:'2027-01-01T00:00:00Z'}))
  const [before,after]=['2026-12-31T23:59:59.999Z','2027-01-01T00:00:00Z'].map(evaluatedAt=>prepareBaseline({...inputs(current,expiring,{evaluatedAt}),submit:true}))
  assert.deepEqual([before.state,before.report.asOf,after.state,after.report.asOf,blocked(after)],
    ['in-review','2026-12-31T23:59:59.999Z','draft','2027-01-01T00:00:00.000Z',[['evidence-unknown','restore-time']]])
  assert.deepEqual([before.designDigest,after.designDigest,before.evidenceDigests],[id,id,after.evidenceDigests])
  // A measurement cannot be newer than the evaluation that reads it.
  const early=prepareBaseline(inputs(current,first,{evaluatedAt:'2026-12-01T09:59:59Z'}))
  assert.deepEqual(early.blockers.map(({code,id,problem})=>[code,id,problem]),[['invalid-evidence','/records/0/capturedAt','future-timestamp'],['evidence-required','restore-time',undefined]])
})

test('5. reordering records yields identical results, and no external reference is fetched',async t=>{
  const fetched=[],original=globalThis.fetch
  globalThis.fetch=(...args)=>{
    fetched.push(args)
    throw Error('The network is never read.')
  }
  t.after(()=>{globalThis.fetch=original})
  const current=await design(),{id}=current
  // References that look like addresses are text like any other.
  const records=[drill(id,{sourceRef:'https://example.com/drills/1482',method:'file:///etc/restore.log'}),
    drill(id,{id:'drill-0',capturedAt:'2026-11-01T10:00:00Z',measuredMs:2_400_000,sourceRef:'\\\\files\\drills\\0'}),
    drill(id,{id:'drill-2',sourceRef:'javascript:alert(1)'}),drill('f'.repeat(64),{id:'drill-9',capturedAt:'2026-12-10T10:00:00Z',sourceRef:'../other.json'})]
  const orders=[[0,1,2,3],[3,2,1,0],[2,0,3,1],[1,3,0,2]].map(order=>order.map(index=>records[index]))
  const [first,...rest]=orders.map(order=>observe(current,bundle(...order)))
  assert.deepEqual([seen(first),refs(first)],[[['restore-time','satisfied',1_800_000,1_800_000]],[['drill-9','mismatched'],['drill-1','selected'],['drill-2','selected'],['drill-0','superseded']]])
  const candidates=orders.map(order=>prepareBaseline({...inputs(current,bundle(...order)),submit:true}))
  for(const [index,next] of rest.entries()){
    assert.equal(canonicalJson(next.report),canonicalJson(first.report))
    assert.equal(JSON.stringify(next.observations.results),JSON.stringify(first.observations.results))
    assert.deepEqual(next.observations.evidenceDigests,first.observations.evidenceDigests)
    assert.equal(baselineText(candidates[index+1]),baselineText(candidates[0]))
  }
  // A record repeated word for word, as when two bundles are joined, is read once.
  const joined=observe(current,bundle(...records,...records.toReversed()))
  assert.equal(canonicalJson(joined.report),canonicalJson(first.report))
  // The same call twice gives the same bytes, and the inputs are left as they were.
  const frozen=JSON.stringify(orders[0])
  assert.equal(JSON.stringify(observe(current,bundle(...orders[0]))),JSON.stringify(first))
  assert.equal(JSON.stringify(orders[0]),frozen)
  // Nothing was fetched, and the report, the baseline and the summary hold no reference text.
  const {markdown}=await designSummary(current.source,{format:'azweave',spec:companion,evidence:bundle(...records),asOf})
  for(const text of [JSON.stringify(first.report),baselineText(candidates[0]),markdown])assert.doesNotMatch(text,/example\.com|restore\.log|alert\(|other\.json|files\\|sourceRef/)
  assert.deepEqual(fetched,[])
  // The parsed records keep the reference as the text it was, for the editor to show.
  assert.deepEqual(first.observations.records.map(({id,sourceRef})=>[id,sourceRef]),records.map(({id,sourceRef})=>[id,sourceRef]))
  const text=readFileSync(new URL('../src/intelligence/evidence.mjs',import.meta.url),'utf8')
  assert.doesNotMatch(text,/\bprocess\b|\bBuffer\b|Date\.now|new Date\(|\bfetch\(|\bimport\(|'node:|XMLHttpRequest|new URL\(/)
})

test('the newest applicable record is selected, and a tie with different measurements is unknown',async()=>{
  const current=await design(),{id}=current
  const old=drill(id,{id:'drill-0',capturedAt:'2026-11-01T10:00:00Z',measuredMs:2_400_000}),recent=drill(id)
  // A later passing test supersedes an earlier failing one, and a later failing one an earlier pass.
  const improved=observe(current,bundle(old,recent))
  assert.deepEqual([seen(improved),refs(improved)],[[['restore-time','satisfied',1_800_000,1_800_000]],[['drill-1','selected'],['drill-0','superseded']]])
  assert.equal(improved.observations.results[0].evidenceRefs[1].reason,'Superseded by drill-1, captured later for this design.')
  const regressed=observe(current,bundle(drill(id,{id:'drill-0',capturedAt:'2026-11-01T10:00:00Z'}),drill(id,{measuredMs:2_400_000})))
  assert.deepEqual([seen(regressed),refs(regressed)],[[['restore-time','violated',1_800_000,2_400_000]],[['drill-1','selected'],['drill-0','superseded']]])
  // A newer record for another design does not supersede the one for this design.
  const foreign=drill('a'.repeat(64),{id:'drill-9',capturedAt:'2026-12-10T10:00:00Z',measuredMs:9_000_000})
  assert.deepEqual(refs(observe(current,bundle(recent,foreign))),[['drill-9','mismatched'],['drill-1','selected']])
  assert.deepEqual(seen(observe(current,bundle(recent,foreign))),[['restore-time','satisfied',1_800_000,1_800_000]])
  // The same instant in another spelling is a tie. Different measurements: none is taken.
  const tied=observe(current,bundle(recent,drill(id,{id:'drill-2',capturedAt:'2026-12-01T10:00:00.000Z',measuredMs:1_200_000}),old))
  assert.deepEqual([seen(tied),refs(tied)],[[['restore-time','unknown',1_800_000,null]],[['drill-1','tied'],['drill-2','tied'],['drill-0','superseded']]])
  assert.equal(tied.observations.results[0].reason,'Evidence drill-1, drill-2 was captured at the same time, 2026-12-01T10:00:00.000Z, with different measurements, so none is taken.')
  assert.equal(tied.observations.results[0].evidenceRefs[0].reason,'Measurements taken at this time disagree.')
  // The same measurement twice is one observation, current while either record is.
  const agreed=observe(current,bundle(drill(id,{expiresAt:asOf}),drill(id,{id:'drill-2'})))
  assert.deepEqual([seen(agreed),refs(agreed)],[[['restore-time','satisfied',1_800_000,1_800_000]],[['drill-1','expired'],['drill-2','selected']]])
  // Each requirement verified by observation has its own result, sorted by ID, from its own records.
  const two=await design(orders,edit(spec=>{
    spec.requirements.push({...spec.requirements[1],id:'failover-time',statement:'Fail over within the agreed recovery time.',priority:'recommended'},
      {...spec.requirements[1],id:'archive-time',statement:'Restore the archive within the agreed recovery time.',status:'retired'})
  }))
  const both=observe(two,bundle(drill(two.id),drill(two.id,{id:'failover-1',requirement:'failover-time',measuredMs:2_000_000}),drill(two.id,{id:'archive-1',requirement:'archive-time'})))
  assert.deepEqual(both.observations.results.map(({id,outcome,gating,observed,evidenceRefs})=>[id,outcome,gating,observed,evidenceRefs.map(ref=>ref.id)]),
    [['archive-time','not-applicable',false,null,[]],['failover-time','violated',false,2_000_000,['failover-1']],['restore-time','satisfied',true,1_800_000,['drill-1']]])
  assert.deepEqual([both.report.counts.observation,observationsText(both.observations.results)],
    [{satisfied:1,violated:1,unknown:0,'not-applicable':1},'1 satisfied · 1 violated · 0 unknown · 1 not applicable'])
  assert.deepEqual(verificationSummary(two.parsed,both.report.results).slice(2).map(({requirement,status,blocking})=>[requirement,status,blocking]),
    [['failover-time','violated',false],['archive-time','not-applicable',false]])
  assert.match(observationScope(both.observations.results),/^ Observations: 2 of 3 requirements were compared with measurements the user supplied\./)
  assert.deepEqual(evidenceStates,['selected','expired','tied','superseded','mismatched'])
})

test('a bundle with a problem is rejected whole, with a pointer to each problem',async()=>{
  const current=await design(),{id,parsed,model}=current
  const read=(evidence,options)=>parseEvidence(evidence,{asOf,spec:parsed,...options})
  assert.doesNotMatch(JSON.stringify(read('PRIVATE_SENTINEL')),/PRIVATE_SENTINEL/)
  const clean=read(bundle(drill(id,{expiresAt:'2027-06-01T00:00:00.5Z'})))
  assert.deepEqual(clean,{records:[{...stored(drill(id)),expiresAt:'2027-06-01T00:00:00.500Z'}],diagnostics:[]})
  assert.deepEqual(Object.keys(clean.records[0]),['id','requirement','designDigest','method','sourceRef','capturedAt','expiresAt','measuredMs'])
  assert.deepEqual([read(bundle()),read(JSON.stringify(bundle())),read('﻿'+JSON.stringify(bundle(drill(id)))).records.length],[{records:[],diagnostics:[]},{records:[],diagnostics:[]},1])
  for(const [input,code,pointer] of [
    ['{"schemaVersion":1,','invalid-json',''],
    ['Orders API.evidence.json','invalid-json',''],
    ['https://example.com/evidence.json','invalid-json',''],
    ['[]','invalid-evidence',''],
    [[drill(id)],'invalid-evidence',''],
    [7,'invalid-evidence',''],
    [{records:[]},'unsupported-version','/schemaVersion'],
    [{schemaVersion:2,records:[]},'unsupported-version','/schemaVersion'],
    [{schemaVersion:'1',records:[]},'unsupported-version','/schemaVersion'],
    [{schemaVersion:1},'missing-field','/records'],
    [{schemaVersion:1,records:{}},'invalid-field','/records'],
    [{schemaVersion:1,records:Array(10_001).fill(drill(id))},'too-large','/records'],
    [' '.repeat(maxEvidenceSource+1),'too-large',''],
    [{...bundle(drill(id)),results:[]},'unknown-key','/results']
  ]){
    const result=read(input)
    assert.deepEqual(found(result),[[code,pointer]],String(input).slice(0,40))
    if(code!=='unknown-key')assert.deepEqual(result.records,[])
  }
  // One diagnostic per problem, and a record with a problem is not read.
  const change=(extra,...omit)=>Object.fromEntries(Object.entries(drill(id,extra)).filter(([key])=>!omit.includes(key)))
  for(const [record,expected] of [
    ['drill-1',[['invalid-record','/records/0']]],
    [change({},'id','sourceRef'),[['missing-field','/records/0/id'],['missing-field','/records/0/sourceRef']]],
    [change({},'requirement','designDigest','method','capturedAt','measuredMs'),['requirement','designDigest','method','capturedAt','measuredMs'].map(key=>['missing-field','/records/0/'+key])],
    [change({id:'Drill 1'}),[['invalid-field','/records/0/id']]],
    [change({requirement:'Restore_Time'}),[['invalid-field','/records/0/requirement']]],
    [change({designDigest:id.toUpperCase()}),[['invalid-field','/records/0/designDigest']]],
    [change({designDigest:id.slice(1)}),[['invalid-field','/records/0/designDigest']]],
    [change({method:'  '}),[['invalid-field','/records/0/method']]],
    [change({sourceRef:7}),[['invalid-field','/records/0/sourceRef']]],
    [change({comparator:'lte',note:'x'}),[['unknown-key','/records/0/comparator'],['unknown-key','/records/0/note']]],
    [change({requirement:'restore-tme'}),[['unknown-requirement','/records/0/requirement']]],
    [change({requirement:'sql-private'}),[['not-observed','/records/0/requirement']]]
  ])assert.deepEqual([found(read(bundle(record))),read(bundle(record)).records],[expected,[]],JSON.stringify(record).slice(0,60))
  // Milliseconds are a nonnegative safe integer, and never text.
  for(const measuredMs of [-1,1.5,'1800000',2**53,NaN,null,true])assert.deepEqual(found(read(bundle(drill(id,{measuredMs})))),[['invalid-field','/records/0/measuredMs']],String(measuredMs))
  for(const measuredMs of [0,Number.MAX_SAFE_INTEGER])assert.deepEqual(found(read(bundle(drill(id,{measuredMs})))),[])
  // Times are UTC. An offset, a local time, a date alone or an impossible date is not.
  for(const time of ['2026-12-01T11:00:00+01:00','2026-12-01T10:00:00','2026-12-01','2026-02-30T10:00:00Z','yesterday',1764583200000,null]){
    assert.deepEqual(found(read(bundle(drill(id,{capturedAt:time})))),[['invalid-field','/records/0/capturedAt']],String(time))
    assert.deepEqual(found(read(bundle(drill(id,{expiresAt:time})))),[['invalid-field','/records/0/expiresAt']],String(time))
  }
  assert.match(read(bundle(drill(id,{capturedAt:'2026-12-01'}))).diagnostics[0].message,/^capturedAt: use a UTC time such as 2026-12-18T09:30:00Z\.$/)
  // A record cannot expire before it was captured, or be captured after the evaluation that reads it.
  for(const expiresAt of ['2026-12-01T10:00:00Z','2026-11-30T10:00:00Z'])assert.deepEqual(found(read(bundle(drill(id,{expiresAt})))),[['invalid-field','/records/0/expiresAt']])
  const future=read(bundle(drill(id,{capturedAt:'2026-12-18T09:30:00.001Z'})))
  assert.deepEqual(found(future),[['future-timestamp','/records/0/capturedAt']])
  assert.equal(future.diagnostics[0].message,`capturedAt: 2026-12-18T09:30:00.001Z is after the evaluation time ${at}. A measurement cannot be newer than the evaluation that reads it.`)
  assert.deepEqual(found(read(bundle(drill(id,{capturedAt:asOf})))),[])
  // The same ID with other content is a conflict. Which record is right is not guessed.
  const conflict=read(bundle(drill(id),drill(id,{measuredMs:1}),drill(id,{id:'drill-2'}),drill(id)))
  assert.deepEqual([found(conflict),conflict.records.map(record=>record.id)],[[['duplicate-id','/records/1/id']],['drill-1','drill-2']])
  assert.equal(conflict.diagnostics[0].message,'id: "drill-1" is already used at /records/0 with other content. Give each record its own ID.')
  // Before a companion or a time is known the bundle is read for shape alone.
  assert.deepEqual(found(parseEvidence(bundle(drill(id,{requirement:'any-other',capturedAt:'2031-01-01T00:00:00Z'})))),[])
  assert.deepEqual([evidenceSchemaVersion,reportVersion,observedGoals],[1,1,['recovery-time']])
  // Any problem leaves every observation unknown, with the diagnostics beside it and nothing counted as evidence.
  const mixed=observe(current,bundle(drill(id),drill(id,{id:'drill-2',measuredMs:-1})))
  assert.deepEqual([seen(mixed),refs(mixed),found(mixed.observations),mixed.observations.records,mixed.observations.evidenceDigests],
    [[['restore-time','unknown',1_800_000,null]],[],[['invalid-field','/records/1/measuredMs']],[],[]])
  assert.equal(mixed.observations.results[0].reason,'The evidence bundle has problems, so no record in it was evaluated.')
  assert.deepEqual(mixed.report.diagnostics,[{input:'evidence',...mixed.observations.diagnostics[0]}])
  // Without a time nothing is evaluated, and a time that cannot be read is an error, never the clock.
  const untimed=observe(current,bundle(drill(id)),null)
  assert.deepEqual([seen(untimed),refs(untimed),untimed.observations.asOf,untimed.report.asOf],[[['restore-time','unknown',1_800_000,null]],[],null,null])
  assert.equal(untimed.observations.results[0].reason,'No evaluation time (asOf) was supplied, so the evidence was not evaluated. The clock is never read.')
  for(const time of ['today','2026-12-18','2026-12-18T10:30:00+01:00',Date.UTC(2026,11,18)])
    assert.throws(()=>observe(current,bundle(drill(id)),time),/^TypeError: asOf: provide a UTC time such as 2026-12-18T09:30:00Z\. The clock is never read\.$/)
  // No companion, or one that did not read cleanly, has no design digest for evidence to match.
  const rejected=architectureReport(parseSpec({...companion,imports:[]},model),model,current.inventory,{evidence:bundle(drill(id)),asOf})
  assert.deepEqual([rejected.designDigest,rejected.checks,rejected.observations,rejected.report.results,rejected.report.diagnostics.map(({input,code,pointer})=>[input,code,pointer])],
    [null,null,null,[],[['companion','unknown-key','/imports']]])
  assert.deepEqual(found(evaluateObservations(parseSpec('{'),model,bundle(),{asOf})),[['invalid-spec','']])
  // Requirements can come before the design: with nothing drawn there is no digest, and nothing passes.
  const early=architectureReport(parseSpec(edit(spec=>{
    spec.links=[]
    spec.checks=[]
    delete spec.requirements[1].goalRef
    spec.requirements[1].verification='review'
  })),undefined,undefined,{evidence:bundle(),asOf})
  assert.deepEqual([early.designDigest,early.report.designDigest,early.report.catalogRevision,early.report.results],[null,null,null,[]])
})

test('the published schemas, the parser and the envelope agree',async()=>{
  const current=await design(),{id}=current
  assert.deepEqual([evidenceSchema.properties.schemaVersion.const,reportSchema.properties.reportVersion.const],[evidenceSchemaVersion,reportVersion])
  const item=evidenceSchema.properties.records.items
  assert.deepEqual([item.required,Object.keys(item.properties)],[['id','requirement','designDigest','method','sourceRef','capturedAt','measuredMs'],
    ['id','requirement','designDigest','method','sourceRef','capturedAt','expiresAt','measuredMs']])
  assert.deepEqual([reportSchema.$defs.evidenceRef.properties.state.enum,reportSchema.$defs.result.properties.outcome.enum,reportSchema.$defs.result.properties.basis.enum],
    [evidenceStates,outcomes,['model','observation']])
  assert.match(evidenceSchema.description+reportSchema.description,/does not take, fetch or attest[\s\S]+never opened or resolved[\s\S]+Unknown is never a pass/)
  // What the parser reads the schema accepts, and what the schema can express the parser rejects too.
  const valid=[bundle(),bundle(drill(id)),bundle(drill(id,{expiresAt:'2027-06-01T00:00:00.5Z',measuredMs:0})),bundle(drill(id),drill(id,{id:'drill-2',capturedAt:'2026-12-01T10:00:00.000Z'}))]
  for(const evidence of valid)assert.deepEqual([invalid(evidence,evidenceSchema),parseEvidence(evidence,{asOf,spec:current.parsed}).diagnostics],[[],[]])
  const {sourceRef,...unsourced}=drill(id)
  for(const evidence of [[],{schemaVersion:2,records:[]},{schemaVersion:1},{schemaVersion:1,records:{}},{...bundle(),results:[]},bundle('drill-1'),bundle(unsourced),bundle(drill(id,{note:'x'})),
    bundle(drill(id,{id:'Drill 1'})),bundle(drill(id,{requirement:'restore time'})),bundle(drill(id,{designDigest:'abc'})),bundle(drill(id,{method:' '})),bundle(drill(id,{sourceRef:''})),
    bundle(drill(id,{capturedAt:'2026-12-01T11:00:00+01:00'})),bundle(drill(id,{expiresAt:null})),bundle(drill(id,{measuredMs:-1})),bundle(drill(id,{measuredMs:1.5})),
    bundle(drill(id,{measuredMs:'1800000'})),bundle(drill(id,{measuredMs:2**53}))]){
    assert.notDeepEqual(invalid(evidence,evidenceSchema),[],JSON.stringify(evidence).slice(0,80))
    assert.notDeepEqual(parseEvidence(evidence).diagnostics,[],JSON.stringify(evidence).slice(0,80))
  }
  // Every envelope the module returns is one the report schema describes.
  const reports=[observe(current,undefined,null),observe(current,bundle(drill(id))),observe(current,bundle(drill(id,{measuredMs:1_800_001,expiresAt:'2027-06-01T00:00:00Z'}))),
    observe(current,bundle(drill(id,{expiresAt:asOf}),drill('0'.repeat(64),{id:'drill-9'}),drill(id,{id:'drill-0',capturedAt:'2026-11-01T10:00:00Z'}))),
    observe(current,bundle(drill(id),drill(id,{id:'drill-2',measuredMs:1}))),observe(current,'{'),observe(await design(orders,{...companion,imports:[]}),bundle()),
    observe(await design(orders.replace(' {connectivity: private-endpoint}','')),bundle()),observe(await design(orders,edit(spec=>{spec.requirements[0].status='retired'})),bundle())].map(result=>result.report)
  reports.push(reportEnvelope(),reportEnvelope({designDigest:id,catalogRevision,policyDigests:['b'.repeat(64),'a'.repeat(64),'b'.repeat(64)]}))
  for(const report of reports){
    assert.deepEqual(invalid(report,reportSchema),[])
    assert.deepEqual(Object.keys(report).sort(),reportSchema.required.toSorted())
    assert.equal(canonicalJson(report),JSON.stringify(report))
  }
  assert.deepEqual([reports.at(-2),reports.at(-1).policyDigests],[{reportVersion:1,designDigest:null,toolVersion:pkg.version,catalogRevision:null,policyDigests:[],asOf:null,results:[],diagnostics:[],
    counts:{model:{satisfied:0,violated:0,unknown:0,'not-applicable':0},observation:{satisfied:0,violated:0,unknown:0,'not-applicable':0}}},['a'.repeat(64),'b'.repeat(64)]])
  // A report that is not what the module would return fails the schema.
  const [,report]=reports,[check,observation]=report.results
  for(const [edited,error] of [[{...report,reportVersion:2},'/reportVersion: const'],[{...report,note:'x'},'/note: unknown'],[{...report,asOf:'2026-12-18T09:30:00Z'},'/asOf: pattern'],
    [{...report,results:[{...check,evidenceRefs:observation.evidenceRefs}]},'/results/0/evidenceRefs: maxItems'],[{...report,results:[{...observation,basis:'attested'}]},'/results/0/basis: enum'],
    [{...report,results:[{...observation,outcome:'passed'}]},'/results/0/outcome: enum'],[{...report,results:[(({reason,...rest})=>rest)(observation)]},'/results/0/reason: required'],
    [{...report,results:[{...observation,evidenceRefs:[{...observation.evidenceRefs[0],sourceRef:'OPS-1482'}]}]},'/results/0/evidenceRefs/0/sourceRef: unknown'],
    [{...report,results:[{...observation,evidenceRefs:[{...observation.evidenceRefs[0],state:'verified'}]}]},'/results/0/evidenceRefs/0/state: enum'],
    [{...report,counts:{model:report.counts.model}},'/counts/observation: required'],[{...report,counts:{...report.counts,total:2}},'/counts/total: unknown'],
    [{...report,diagnostics:[{code:'invalid-field',pointer:'/records/0/id',message:'m'}]},'/diagnostics/0/input: required']])
    assert.ok(invalid(edited,reportSchema).includes(error),`${error} in ${invalid(edited,reportSchema)}`)
})

test('a baseline approved on evidence reports that evidence as expired later, and is never rewritten',async()=>{
  const current=await design(),{id}=current
  const evidence=bundle(drill(id,{expiresAt:'2027-06-01T00:00:00Z'})),reviewed=inputs(current,evidence)
  const candidate=prepareBaseline(reviewed)
  assert.deepEqual(blocked(sign(candidate,reviewed,{approvedAt:'2027-06-01T00:00:00Z'})),[['evidence-unknown','restore-time']])
  assert.deepEqual(blocked(sign(candidate,reviewed,{approvedAt:'2026-11-01T00:00:00Z'})),[['approval-time-required','approvedAt']])
  const {record}=sign(prepareBaseline({...reviewed,submit:true}),reviewed),text=baselineText(record)
  // Without a time the evidence is not looked at.
  const plain=verifyBaseline(text,inputs(current,evidence,{evaluatedAt:undefined}))
  assert.deepEqual([plain.valid,plain.designMatches,plain.evidence],[true,true,null])
  const during=verifyBaseline(text,inputs(current,evidence,{evaluatedAt:'2027-05-31T23:59:59Z'}))
  assert.deepEqual([during.designMatches,during.evidence.asOf,during.evidence.expired,during.evidence.diagnostics,during.evidence.results.map(({id,outcome})=>[id,outcome])],
    [true,'2027-05-31T23:59:59.000Z',[],[],[['restore-time','satisfied']]])
  const after=verifyBaseline(text,inputs(current,evidence,{evaluatedAt:'2027-06-01T00:00:00Z'}))
  assert.deepEqual([after.valid,after.state,after.designMatches,after.evidence.expired,after.evidence.results.map(({id,outcome})=>[id,outcome])],
    [true,'approved',true,[{requirement:'restore-time',id:'drill-1',expiresAt:'2027-06-01T00:00:00.000Z'}],[['restore-time','unknown']]])
  // The expiry is read from the record itself, with or without the bundle.
  const alone=verifyBaseline(text,inputs(current,undefined,{evaluatedAt:'2028-01-01T00:00:00Z'}))
  assert.deepEqual([alone.evidence.expired.map(entry=>entry.id),alone.evidence.results[0].reason],[['drill-1'],'No evidence was supplied for requirement restore-time.'])
  assert.deepEqual(found(verifyBaseline(text,inputs(current,'{',{evaluatedAt:'2027-01-01T00:00:00Z'})).evidence),[['invalid-json','']])
  assert.throws(()=>verifyBaseline(text,inputs(current,evidence,{evaluatedAt:'tomorrow'})),/^TypeError: asOf: provide a UTC time/)
  assert.equal(baselineText(record),text)
  // A successor needs evidence for its own design: the old measurement does not carry over.
  const next=await design(orders.replace('30m','20m')),later={evaluatedAt:'2027-01-08T09:00:00Z'}
  const draft=prepareBaseline({...inputs(next,evidence,later),submit:true},text)
  assert.deepEqual([draft.state,blocked(draft),draft.diff.summary],['draft',[['evidence-unknown','restore-time']],['Goal recovery-time: 30m → 20m']])
  const retested=bundle(...evidence.records,drill(next.id,{id:'drill-2',capturedAt:'2027-01-07T10:00:00Z',measuredMs:1_100_000}))
  const successor=prepareBaseline({...inputs(next,retested,later),submit:true},text)
  assert.deepEqual([successor.state,successor.blockers,successor.report.results[1].evidenceRefs.map(({id,state})=>[id,state])],['in-review',[],[['drill-2','selected'],['drill-1','mismatched']]])
})

test('a summary names each verification method and labels an observation as user-supplied',async()=>{
  const current=await design(),{id}=current,options={format:'azweave',name:'Orders.azweave',spec:companion}
  const section=markdown=>markdown.split(/^## /m).find(part=>part.startsWith('Requirements\n')).split('### Goals')[0]
  const {markdown,warnings}=await designSummary(orders,{...options,evidence:bundle(drill(id,{sourceRef:'https://example.com/drills/1482'})),asOf})
  assert.deepEqual(warnings,[])
  assert.equal(section(markdown),`Requirements

| ID | Requirement | Status | Priority | Acceptance | Verification | Goal | Linked to |
| --- | --- | --- | --- | --- | --- | --- | --- |
| sql-private | The Orders API must use a private endpoint for SQL. | agreed | mandatory | The API to SQL connection declares private-endpoint. | model |  | connection api → db [0] |
| restore-time | Restore the Orders database within the agreed recovery time. | agreed | mandatory | A restore test finishes within the recovery-time goal. | observation | recovery-time: 30m | node db |

Traced: 2/2 (100%). Agreed mandatory requirements linked to a node, a connection or an agreed decision. A link shows where a requirement is addressed, not that the design meets it.

Observations (user-supplied) as of ${at}:

- \`restore-time\`: **satisfied**. Expected at most 1800000 ms (recovery-time: 30m), observed 1800000 ms. User-supplied evidence \`drill-1\`.

An observation is a measurement that someone supplied for one design digest. AzWeave did not take, fetch or attest it, and unknown is not a pass.

`)
  assert.doesNotMatch(markdown,/example\.com|Restore drill/)
  assert.deepEqual(await designSummary(orders,{...options,spec:JSON.stringify(companion),evidence:JSON.stringify(bundle(drill(id,{sourceRef:'https://example.com/drills/1482'}))),asOf}),{markdown,warnings})
  // Without evidence the requirement is still named as one that needs it.
  const bare=await designSummary(orders,options)
  assert.match(section(bare.markdown),/\nObservations \(user-supplied\):\n\n- `restore-time`: \*\*unknown\*\*\. Expected at most 1800000 ms \(recovery-time: 30m\)\. No evidence was supplied for requirement restore-time\.\n/)
  const late=await designSummary(orders,{...options,evidence:bundle(drill(id,{expiresAt:asOf})),asOf})
  assert.match(section(late.markdown),/- `restore-time`: \*\*unknown\*\*\. Expected at most 1800000 ms \(recovery-time: 30m\)\. The newest evidence for requirement restore-time, drill-1, expired at /)
  assert.doesNotMatch(section(late.markdown),/User-supplied evidence `/)
  // Evidence with a problem is reported and nothing is taken from it; a filename is content that does not parse.
  for(const evidence of ['Orders.evidence.json',bundle(drill(id,{measuredMs:-1}))]){
    const unread=await designSummary(orders,{...options,evidence,asOf})
    assert.deepEqual(unread.warnings.map(({code,diagnostics})=>[code,diagnostics.length]),[['invalid-evidence',1]])
    assert.match(unread.warnings[0].message,/^The evidence has 1 problem, so the summary takes no measurement from it\./)
    assert.match(section(unread.markdown),/\*\*unknown\*\*\. Expected at most 1800000 ms \(recovery-time: 30m\)\. The evidence bundle has problems, so no record in it was evaluated\./)
  }
  // A companion without an observation requirement and without evidence reads exactly as before.
  const reviewed=edit(spec=>{
    spec.requirements[1].verification='review'
  })
  const before=await designSummary(orders,{...options,spec:reviewed})
  assert.match(section(before.markdown),/^Requirements\n\n\| ID \| Requirement \| Status \| Priority \| Acceptance \| Goal \| Linked to \|\n/)
  assert.doesNotMatch(before.markdown,/Observations|Verification|user-supplied/)
  await assert.rejects(designSummary(orders,{format:'azweave',evidence:bundle(),asOf}),/Evidence is read against a requirements companion/)
})

test('the module bundles for the browser',async()=>{
  const {outputFiles:[file],warnings}=await build({entryPoints:[fileURLToPath(new URL('../src/intelligence/evidence.mjs',import.meta.url))],bundle:true,minify:true,platform:'browser',format:'esm',write:false,logLevel:'silent'})
  assert.deepEqual(warnings,[])
  assert.doesNotMatch(file.text,/from"node:|\brequire\(|\bimport\(/)
  const bundled=await import('data:text/javascript;base64,'+Buffer.from(file.text).toString('base64'))
  const current=await design(),evidence=bundle(drill(current.id))
  assert.equal(JSON.stringify(bundled.architectureReport(current.parsed,current.model,current.inventory,{evidence,asOf})),JSON.stringify(observe(current,evidence)))
})
