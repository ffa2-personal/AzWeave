import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {build} from 'esbuild'
import {prepareBaseline,approve,verifyBaseline,readBaseline,chain,diffDesigns,baselineText,catalogChangeText,baselineSchemaVersion,states,outcomes,blockerCodes,approvalCodes} from '../src/core/baseline.mjs'
import {parseSpec} from '../src/core/architecture-spec.mjs'
import {checkReport} from '../src/intelligence/fitness.mjs'
import {reportEnvelope} from '../src/intelligence/evidence.mjs'
import {canonicalJson,digest,sourceDigest,candidateDigest,baselineDigest,evaluatorVersion} from '../src/core/digest.mjs'
import {inspect} from '../src/core/inspect.mjs'
import {disposeD2} from '../src/core/d2-engine.mjs'
import {pin} from '../src/core/d2-source.mjs'
import {catalogRevision} from '../src/intelligence/services.mjs'
import schema from '../schemas/architecture-baseline-v1.schema.json' with {type:'json'}
import pkg from '../package.json' with {type:'json'}

test.after(disposeD2)
// The worked example of docs/specs/SDA.md: two services and one private connection.
const orders=`# azweave: 0.2
requirements: {recovery-point: 15m}
api: "Orders API" {service: azure.app-service}
db: "Orders database" {service: azure.sql-database}
api -> db: "Insert order" {connectivity: private-endpoint}
`
const decided=orders+'decisions: {audit-team: "The operations team reviews audit logs weekly" {status: agreed}}\n'
const companion=readFileSync(new URL('../examples/Orders API.spec.json',import.meta.url),'utf8')
const sqlPath={edge:{src:'api',dst:'db',index:0}}
const edit=change=>{
  const spec=JSON.parse(companion)
  change(spec)
  return JSON.stringify(spec)
}
// Both requirements traced: audit-owner is linked to the agreed decision.
const linked=edit(spec=>{spec.links.push({requirement:'audit-owner',target:{decision:'audit-team'}})})
const evaluatedAt='2026-12-18T09:30:00Z',approvedAt='2026-12-18T10:00:00Z'
const compiled=new Map()
async function inputs(source,spec=linked,extra){
  if(!compiled.has(source)){
    const {shapes,edges,model}=await inspect(source,{format:'azweave'})
    compiled.set(source,{source,model,inventory:{shapes,edges}})
  }
  return {...compiled.get(source),companion:spec,evaluatedAt,...extra}
}
const sign=(candidate,current,extra)=>approve(candidate,{reviewer:'A. Reviewer',action:'approve',approvedAt,acceptances:candidate?.requirements?.acceptance,inputs:current,...extra})
const found=result=>result.blockers.map(({code,id})=>[code,id])
function freeze(value){
  if(value&&typeof value==='object')Object.values(Object.freeze(value)).forEach(freeze)
  return value
}
// The target fixture of SDA.md as the companion parser will return it once it
// reads checks: sql-private is verified by the model through sql-path.
function checked(model,change=()=>{}){
  const spec=parseSpec(linked,model)
  spec.requirements[0].verification='model'
  spec.checks=[{id:'sql-path',requirement:'sql-private',target:sqlPath,field:'connectivity',op:'eq',expected:'private-endpoint'}]
  change(spec)
  return spec
}
const outcome=(value,observed='private-endpoint',extra)=>({id:'sql-path',requirement:'sql-private',basis:'model',outcome:value,gating:true,target:sqlPath,field:'connectivity',op:'eq',
  expected:'private-endpoint',observed,pointer:'/connections/0/connectivity',reason:value==='satisfied'?null:`connectivity is ${observed??'not declared'}.`,...extra})
const report=(...results)=>({results,diagnostics:[]})
// The record keeps a check report inside the report envelope of its design.
const enveloped=({designDigest},checks,observations)=>reportEnvelope({designDigest,catalogRevision,checks,observations})
// Enough of JSON Schema 2020-12 for the published baseline schema.
function invalid(value,rule,path=''){
  if(rule===false)return [`${path}: not allowed`]
  const errors=rule.$ref?invalid(value,schema.$defs[rule.$ref.split('/').at(-1)],path):[]
  const type=value===null?'null':Array.isArray(value)?'array':Number.isInteger(value)?'integer':typeof value
  const fail=what=>{errors.push(`${path}: ${what}`)}
  if(rule.type&&![rule.type].flat().some(name=>name===type||(name==='number'&&type==='integer')))fail(`expected ${rule.type}`)
  if(Object.hasOwn(rule,'const')&&value!==rule.const)fail('const')
  if(rule.enum&&!rule.enum.includes(value))fail('enum')
  if(rule.pattern&&typeof value==='string'&&!new RegExp(rule.pattern).test(value))fail('pattern')
  if(rule.minimum!==undefined&&typeof value==='number'&&value<rule.minimum)fail('minimum')
  if(rule.maxItems!==undefined&&type==='array'&&value.length>rule.maxItems)fail('maxItems')
  if(type==='object'){
    for(const key of rule.required??[])if(!Object.hasOwn(value,key))errors.push(`${path}/${key}: required`)
    for(const [key,item] of Object.entries(value)){
      if(Object.hasOwn(rule.properties??{},key))errors.push(...invalid(item,rule.properties[key],`${path}/${key}`))
      else if(rule.additionalProperties===false)errors.push(`${path}/${key}: unknown`)
    }
  }
  if(type==='array'&&rule.items)value.forEach((item,i)=>errors.push(...invalid(item,rule.items,`${path}/${i}`)))
  if(rule.if)errors.push(...invalid(value,invalid(value,rule.if,path).length?rule.else:rule.then,path))
  return errors
}

test('1. an uncovered mandatory requirement blocks approval by ID, and resolving it enables review',async()=>{
  // Initial fixture: 1/2 traced, and audit-owner blocks approval.
  const initial=await inputs(orders,companion),draft=prepareBaseline({...initial,submit:true})
  assert.deepEqual(found(draft),[['uncovered','audit-owner']])
  assert.match(draft.blockers[0].message,/^Requirement audit-owner is agreed and mandatory, but no node, connection or agreed decision is linked to it\./)
  assert.deepEqual([draft.state,draft.scope,draft.coverage,draft.requirements.mandatory,draft.requirements.linked],
    ['draft','traceability only',{traced:1,eligible:2,fraction:.5,untraced:['audit-owner']},2,['sql-private']])
  const refused=sign(draft,initial)
  assert.deepEqual([refused.approved,refused.state,refused.record,found(refused)],[false,'draft',null,[['uncovered','audit-owner']]])
  // The draft is still a record that can be kept.
  assert.deepEqual(readBaseline(baselineText(draft)),{record:draft,baselineDigest:null,state:'draft',problems:[]})
  // Linking audit-owner to an agreed decision gives 2/2. It becomes a candidate once submitted.
  const current=await inputs(decided),resolved=prepareBaseline(current),candidate=prepareBaseline({...current,submit:true})
  assert.deepEqual([resolved.state,resolved.blockers,candidate.state,candidate.blockers],['draft',[],'in-review',[]])
  assert.deepEqual([candidate.coverage,candidate.requirements.linked],[{traced:2,eligible:2,fraction:1,untraced:[]},['audit-owner','sql-private']])
  assert.deepEqual({...candidate,state:'draft'},resolved)
  // Reviewer acceptance is still required, for each review requirement against its criterion.
  assert.deepEqual(candidate.requirements.acceptance,[{requirement:'audit-owner',criterion:'Record an agreed decision naming the responsible team.'},
    {requirement:'sql-private',criterion:'The API to SQL connection declares private-endpoint.'}])
  for(const acceptances of [undefined,[],'all',[null,{requirement:'audit-ownr',criterion:'x'}]])
    assert.deepEqual(found(sign(candidate,current,{acceptances})).filter(([code])=>code==='acceptance-required'),[['acceptance-required','audit-owner'],['acceptance-required','sql-private']])
  const [audit,sql]=candidate.requirements.acceptance
  assert.deepEqual(found(sign(candidate,current,{acceptances:[audit]})),[['acceptance-required','sql-private']])
  assert.deepEqual(found(sign(candidate,current,{acceptances:[audit,{...sql,criterion:'Looks fine.'},{requirement:'order-loss',criterion:'x'}]})),
    [['acceptance-mismatch','sql-private'],['unexpected-acceptance','order-loss']])
  const {approved,state,record,blockers}=sign(candidate,current)
  assert.deepEqual([approved,state,blockers,record.state,record.blockers],[true,'approved',[],'approved',[]])
  assert.deepEqual(record.approval,{reviewer:'A. Reviewer',action:'approve',approvedAt:'2026-12-18T10:00:00.000Z',acceptances:[audit,sql]})
  assert.deepEqual([record.requirements.mandatory,record.supersedes,record.predecessor,record.diff],[2,null,null,null])
  // Every blocker is listed, not only the first.
  const asked=decided+'questions: {dns: "Who owns the private DNS zone?"; sku: "Which SKU covers the peak?"}\n'
  const many=prepareBaseline(await inputs(asked,edit(spec=>{
    spec.links.push({requirement:'audit-owner',target:{node:'audit'}},{requirement:'sql-private',target:{edge:{src:'db',dst:'api',index:0}}})
    spec.requirements.push({id:'cost-cap',statement:'Stay within the pilot budget.',kind:'constraint',priority:'mandatory',status:'agreed',acceptance:'The estimate is below the cap.'})
    spec.blockingQuestions=['dns']
  }),{evaluatedAt:undefined,submit:true}),'{"schemaVersion":1}')
  assert.deepEqual(found(many),[['broken-link','audit-owner'],['broken-link','sql-private'],['uncovered','audit-owner'],['uncovered','cost-cap'],['blocking-question','dns'],
    ['evaluation-time-required','evaluatedAt'],['invalid-predecessor','previous']])
  assert.deepEqual(many.blockers.slice(0,2).map(({pointer,problem})=>[pointer,problem]),[['/links/1/target','missing-target'],['/links/2/target','missing-target']])
  assert.deepEqual([many.state,many.candidateDigest,many.requirements.mandatory,many.questions],['draft',null,3,{open:['dns','sku'],blocking:['dns']}])
  assert.match(many.designDigest,/^[0-9a-f]{64}$/)
})

test('2. a goal changed after review makes the candidate stale; a formatting-only change keeps its identity and shows the new source hash',async()=>{
  const current=await inputs(decided),candidate=prepareBaseline({...current,submit:true})
  const stale=sign(candidate,await inputs(decided.replace('recovery-point: 15m','recovery-point: 5m')))
  assert.deepEqual([stale.approved,stale.record,found(stale)],[false,null,[['stale-candidate',candidate.candidateDigest]]])
  assert.match(stale.blockers[0].message,/^The inputs now give candidate [0-9a-f]{64}, not the one that was reviewed\./)
  // So do a companion edit, another evaluation time, and a candidate that is not named at all.
  assert.deepEqual(found(sign(candidate,await inputs(decided,linked.replace('must use','should use')))),[['stale-candidate',candidate.candidateDigest]])
  assert.deepEqual(found(sign(candidate,await inputs(decided,linked,{evaluatedAt:'2026-12-18T09:30:01Z'}))),[['stale-candidate',candidate.candidateDigest]])
  for(const reviewed of [undefined,{},{candidateDigest:candidate.designDigest}])
    assert.deepEqual(found(sign(reviewed,current,{acceptances:candidate.requirements.acceptance})).map(([code])=>code),['stale-candidate'])
  // Comments, line endings and a moved node are not a design change.
  const formatted=pin('# Reviewed with the customer.\n'+decided,{api:[400,40]}).replaceAll('\n','\r\n')
  const moved=await inputs(formatted),{approved,record}=sign(candidate,moved)
  assert.notDeepEqual(moved.inventory,current.inventory)
  assert.equal(approved,true)
  assert.deepEqual([record.designDigest,record.candidateDigest,record.design],[candidate.designDigest,candidate.candidateDigest,candidate.design])
  assert.deepEqual(record.sourceDigests,{architecture:sourceDigest(formatted),companion:sourceDigest(linked)})
  assert.notEqual(record.sourceDigests.architecture,candidate.sourceDigests.architecture)
  assert.deepEqual(candidate.sourceDigests,{architecture:sourceDigest(decided),companion:sourceDigest(linked)})
  // The companion as a parsed value has no exact text to hash, and is the same design.
  const parsed=prepareBaseline(await inputs(decided,JSON.parse(linked)))
  assert.deepEqual([parsed.designDigest,parsed.candidateDigest,parsed.sourceDigests.companion],[candidate.designDigest,candidate.candidateDigest,null])
  // The digests are the ones digest.mjs defines, and the record carries what it was made with.
  assert.equal(candidate.designDigest,digest(candidate.design))
  assert.equal(candidate.candidateDigest,candidateDigest({designDigest:candidate.designDigest,evidenceDigests:[],report:null,evaluatedAt}))
  assert.deepEqual(candidate.versions,{tool:pkg.version,baselineSchema:1,companionSchema:1,language:'0.2',catalog:catalogRevision,evaluator:evaluatorVersion})
  assert.deepEqual([candidate.evaluatedAt,candidate.evidenceDigests,candidate.report],['2026-12-18T09:30:00.000Z',[],null])
  // No raw source, comment or position is kept.
  assert.doesNotMatch(baselineText(record),/Reviewed with the customer|"pos"|azweave:|# @/)
})

test('3. an approved snapshot stays byte-identical after a successor is approved',async()=>{
  const current=await inputs(decided),first=sign(prepareBaseline(current),current).record
  const text=baselineText(first),bytes=canonicalJson(first)
  freeze(first)
  // A semantic edit is a new draft; the old approval is history.
  const next=decided.replace('private-endpoint','public'),later=await inputs(next,linked,{evaluatedAt:'2027-01-08T09:00:00Z'})
  const draft=prepareBaseline(later,first)
  assert.deepEqual([draft.state,draft.blockers,draft.predecessor],['draft',[],{baselineDigest:first.baselineDigest,designDigest:first.designDigest}])
  assert.deepEqual(draft.diff,{summary:['Connection api -> db: connectivity private-endpoint → public'],
    changes:{connections:{added:[],removed:[],changed:[{id:'api -> db',field:'connectivity',from:'private-endpoint',to:'public'}]}}})
  assert.deepEqual(prepareBaseline(later,text),draft)
  const second=sign(draft,later,{previous:text,reviewer:'B. Reviewer',approvedAt:'2027-01-08T10:00:00Z'}).record
  assert.equal(second.supersedes,first.baselineDigest)
  assert.notEqual(second.baselineDigest,first.baselineDigest)
  assert.deepEqual([baselineText(first),canonicalJson(first)],[text,bytes])
  assert.deepEqual(readBaseline(text),{record:(({baselineDigest,...rest})=>rest)(first),baselineDigest:first.baselineDigest,state:'approved',problems:[]})
  assert.equal(baselineDigest(readBaseline(text).record),first.baselineDigest)
  assert.doesNotMatch(text,/superseded/)
  // Superseded is read from the successor's forward reference, in any order.
  for(const records of [[first,second],[baselineText(second),text,text]])
    assert.deepEqual(chain(records).map(({baselineDigest,state,supersedes,supersededBy,reviewer,approvedAt})=>[baselineDigest,state,supersedes,supersededBy,reviewer,approvedAt]),[
      [first.baselineDigest,'superseded',null,[second.baselineDigest],'A. Reviewer','2026-12-18T10:00:00.000Z'],
      [second.baselineDigest,'approved',first.baselineDigest,[],'B. Reviewer','2027-01-08T10:00:00.000Z']])
  assert.deepEqual(chain([first]).map(entry=>entry.state),['approved'])
  const read=verifyBaseline(text,later,[second])
  assert.deepEqual([read.valid,read.state,read.supersededBy,read.designMatches],[true,'superseded',[second.baselineDigest],false])
  assert.deepEqual([verifyBaseline(second,later,[first]).state,verifyBaseline(second,later).designMatches],['approved',true])
  // Identical inputs and times give identical bytes, from a fresh compile too.
  compiled.clear()
  const again=await inputs(decided)
  assert.equal(baselineText(sign(prepareBaseline(again),again).record),text)
  assert.equal(baselineText(sign({candidateDigest:first.candidateDigest},again,{acceptances:first.requirements.acceptance.toReversed()}).record),text)
  assert.equal(JSON.stringify(prepareBaseline(again)),JSON.stringify(prepareBaseline(current)))
  // A record that was edited after approval no longer verifies and can supersede nothing.
  const edited=JSON.parse(text)
  edited.approval.reviewer='C. Reviewer'
  assert.deepEqual(readBaseline(edited).problems.map(problem=>problem.code),['baseline-mismatch'])
  const {baselineDigest:removed,...unsigned}=JSON.parse(text)
  for(const [record,code] of [[edited,'baseline-mismatch'],[unsigned,'baseline-mismatch'],[{...JSON.parse(text),designDigest:second.designDigest},'design-mismatch'],
    [{...JSON.parse(text),evaluatedAt:'2026-12-18T09:31:00.000Z'},'candidate-mismatch'],[{...JSON.parse(text),approval:{...first.approval,approvedAt:'today'}},'invalid-baseline'],
    [{...JSON.parse(text),blockers:[{code:'uncovered',id:'x',message:''}]},'incomplete-baseline'],[draft,null],['{','invalid-json'],[{schemaVersion:2},'unsupported-baseline'],[[],'unsupported-baseline']]){
    const blocked=prepareBaseline(later,record)
    assert.deepEqual([found(blocked).map(([name])=>name),blocked.predecessor,blocked.diff],[['invalid-predecessor'],null,null],code)
    if(code)assert.deepEqual(readBaseline(record).problems.map(problem=>problem.code),[code])
    assert.deepEqual([verifyBaseline(record,later).valid,chain([record,first]).length],[false,1])
  }
  assert.match(prepareBaseline(later,draft).blockers[0].message,/It is draft, not approved\.$/)
  assert.deepEqual(verifyBaseline(draft,later).problems.map(problem=>problem.code),['not-approved'])
  assert.deepEqual(readBaseline({...draft,baselineDigest:first.baselineDigest}).problems.map(problem=>problem.code),['not-approved'])
})

test('a catalog update leaves the earlier approval intact and requires a fresh review for identical sources',async()=>{
  const current=await inputs(decided),earlier={...current,model:{...current.model,catalog:'00000000'}}
  const first=freeze(sign(prepareBaseline(earlier),earlier).record),text=baselineText(first)
  const comparison=verifyBaseline(first,current)
  assert.deepEqual([comparison.valid,comparison.state,comparison.sourceMatches,comparison.companionMatches,comparison.designMatches],
    [true,'approved',true,true,false])
  const [change]=comparison.diff.changes.environment.changed
  assert.deepEqual(change,{id:'catalogRevision',field:'value',from:'00000000',to:catalogRevision})
  const explanation=catalogChangeText(change.from,change.to)
  assert.ok(explanation.includes(`00000000 → ${catalogRevision}`))
  assert.match(explanation,/design digest.*source is unchanged.*approval remains on record.*new approval/)
  assert.equal(catalogChangeText(catalogRevision,catalogRevision),'')
  assert.doesNotMatch(catalogChangeText('file:///PRIVATE',catalogRevision),/PRIVATE/)
  assert.deepEqual(found(sign(first,current)),[['stale-candidate',first.candidateDigest]])
  const candidate=prepareBaseline(current,first)
  assert.deepEqual(candidate.diff,comparison.diff)
  assert.deepEqual(found(sign(candidate,current,{previous:first,acceptances:[]})).map(([code])=>code),['acceptance-required','acceptance-required'])
  const second=sign(candidate,current,{previous:first}).record
  assert.equal(second.supersedes,first.baselineDigest)
  assert.equal(verifyBaseline(first,current,[second]).state,'superseded')
  assert.doesNotMatch(catalogChangeText(change.from,change.to,true),/new approval/)
  assert.equal(baselineText(first),text)
})

test('4. a missing reviewer, approval action or timestamp prevents approval',async()=>{
  const current=await inputs(decided),candidate=prepareBaseline({...current,submit:true})
  const codes=extra=>{
    const result=sign(candidate,current,extra)
    assert.deepEqual([result.approved,result.record],[false,null])
    return result.blockers.map(blocker=>blocker.code)
  }
  for(const reviewer of [undefined,null,'','  \n',7,'x'.repeat(201)])assert.deepEqual(codes({reviewer}),['reviewer-required'],String(reviewer))
  for(const time of [undefined,null,'','2026-12-18','2026-12-18T10:00:00','2026-12-18T11:00:00+01:00','now',Date.UTC(2026,11,18),new Date(0)])
    assert.deepEqual(codes({approvedAt:time}),['approval-time-required'],String(time))
  for(const action of [undefined,true,'Approve','submit'])assert.deepEqual(codes({action}),['approval-action-required'],String(action))
  assert.deepEqual(found(approve(candidate,{inputs:current})),[['reviewer-required','reviewer'],['approval-action-required','action'],['approval-time-required','approvedAt'],
    ['acceptance-required','audit-owner'],['acceptance-required','sql-private']])
  assert.match(approve(candidate,{inputs:current}).blockers[2].message,/^approvedAt: provide a UTC time such as 2026-12-18T09:30:00Z\. The clock is never read\./)
  // Without current inputs there is nothing to approve.
  assert.throws(()=>approve(candidate,{reviewer:'A. Reviewer',action:'approve',approvedAt}),/source: provide the exact text/)
  assert.throws(()=>prepareBaseline({source:decided,evaluatedAt}),/model: provide the compiled model/)
  // The name is recorded as typed, trimmed. The time is normalized, never read from the clock.
  const {record}=sign(candidate,current,{reviewer:'  Ana Souza (Contoso)  ',approvedAt:'2026-12-18T10:00:00.5Z'})
  assert.deepEqual([record.approval.reviewer,record.approval.approvedAt],['Ana Souza (Contoso)','2026-12-18T10:00:00.500Z'])
  // A candidate needs its evaluation time too.
  for(const time of [undefined,'','2026-12-18T09:30:00+00:00',Date.now()]){
    const untimed=await inputs(decided,linked,{evaluatedAt:time,submit:true}),draft=prepareBaseline(untimed)
    assert.deepEqual([draft.state,draft.candidateDigest,draft.evaluatedAt,found(draft)],['draft',null,null,[['evaluation-time-required','evaluatedAt']]])
    assert.deepEqual(found(sign(draft,untimed)),[['evaluation-time-required','evaluatedAt']])
    assert.deepEqual(readBaseline(draft).problems,[])
  }
  const text=readFileSync(new URL('../src/core/baseline.mjs',import.meta.url),'utf8')
  assert.doesNotMatch(text,/\bprocess\b|\bBuffer\b|Date\.now|new Date\(|\bfetch\(|\bimport\(|'node:/)
})

test('5. a missing required evaluation is never a clean report',async()=>{
  const current=await inputs(decided),{model}=current
  const prepare=(change,checks)=>prepareBaseline({...current,parsed:checked(model,change),checks,submit:true})
  // Declared checks with no report, or a report without their result, block by check ID.
  const missing=prepare()
  assert.deepEqual([missing.state,missing.scope,missing.report,found(missing)],['draft','traceability and checks',null,[['check-not-evaluated','sql-path'],['check-required','sql-private']]])
  assert.match(missing.blockers[0].message,/no check report was supplied\. A missing evaluation is never a clean report\.$/)
  assert.equal(missing.blockers[0].requirement,'sql-private')
  const empty=prepare(undefined,report())
  assert.deepEqual([empty.report,found(empty)],[enveloped(empty,report()),[['check-not-evaluated','sql-path'],['check-required','sql-private']]])
  assert.deepEqual([empty.report.results,empty.report.diagnostics,empty.report.asOf,empty.report.counts.model],[[],[],null,{satisfied:0,violated:0,unknown:0,'not-applicable':0}])
  assert.match(empty.blockers[0].message,/the report has no result for it\./)
  // No report (null) and an empty report are different candidates of one design.
  assert.equal(empty.designDigest,missing.designDigest)
  assert.notEqual(empty.candidateDigest,missing.candidateDigest)
  assert.equal(sign(missing,{...current,parsed:checked(model)}).approved,false)
  // sql-path satisfied: only the review requirement still needs acceptance.
  const clean=report(outcome('satisfied')),satisfied=prepare(undefined,clean)
  assert.deepEqual([satisfied.state,satisfied.blockers,satisfied.report,satisfied.requirements.acceptance.map(entry=>entry.requirement)],['in-review',[],enveloped(satisfied,clean),['audit-owner']])
  // The envelope names the design and the tool, and keeps each result with every key of the common shape.
  assert.deepEqual([satisfied.report.results,satisfied.report.counts.model.satisfied,satisfied.report.designDigest,satisfied.report.toolVersion,satisfied.report.catalogRevision],
    [[{...outcome('satisfied'),evidenceRefs:[]}],1,satisfied.designDigest,pkg.version,catalogRevision])
  assert.equal(satisfied.candidateDigest,candidateDigest({designDigest:satisfied.designDigest,report:enveloped(satisfied,clean),evaluatedAt}))
  const checkedInputs={...current,parsed:checked(model),checks:clean},{record}=sign(satisfied,checkedInputs)
  assert.deepEqual([record.state,record.report,record.scope,record.design.companion.checks.map(check=>check.id)],['approved',enveloped(satisfied,clean),'traceability and checks',['sql-path']])
  assert.deepEqual(readBaseline(record).problems,[])
  // The same candidate with another report, or none, is stale.
  assert.deepEqual(found(sign(satisfied,{...checkedInputs,checks:report(outcome('violated','public'))})).map(([code])=>code),['check-violated','stale-candidate'])
  assert.deepEqual(found(sign(satisfied,{...checkedInputs,checks:undefined})).map(([code])=>code),['check-not-evaluated','check-required','stale-candidate'])
  // Violated and unknown block; an agreed decision linked to the requirement overrides neither.
  const overridden=spec=>{spec.links.push({requirement:'sql-private',target:{decision:'audit-team'}})}
  for(const change of [undefined,overridden]){
    const violated=prepare(change,report(outcome('violated','public')))
    assert.deepEqual([violated.state,violated.coverage.traced,found(violated)],['draft',2,[['check-violated','sql-path']]])
    assert.equal(violated.blockers[0].message,'Check sql-path of requirement sql-private is violated. connectivity is public.')
    assert.deepEqual(found(prepare(change,report(outcome('unknown',null)))),[['check-unknown','sql-path']])
  }
  assert.deepEqual(found(prepare(undefined,report(outcome('passed')))),[['check-unknown','sql-path']])
  // Not applicable is not an applicable check, and a gating requirement cannot be skipped by it.
  assert.deepEqual(found(prepare(undefined,report(outcome('not-applicable')))),[['check-unknown','sql-path'],['check-required','sql-private']])
  // A report with diagnostics, with results nobody asked for, or of another shape is not clean either.
  const noisy={results:[outcome('satisfied'),outcome('satisfied'),outcome('satisfied',undefined,{id:'sql-tls'}),outcome('satisfied',undefined,{requirement:'audit-owner'})],
    diagnostics:[{code:'missing-target',pointer:'/checks/0/target',message:'No connection api → db in the base diagram.'}]}
  assert.deepEqual(found(prepare(undefined,noisy)),[['check-diagnostic','/checks/0/target'],['unexpected-check','sql-path'],['unexpected-check','sql-tls'],['unexpected-check','sql-path']])
  for(const checks of [[],'satisfied',{results:[]},{results:{},diagnostics:[]},{results:['sql-path'],diagnostics:[]}])
    assert.deepEqual(found(prepare(undefined,checks)),[['invalid-check-report','checks'],['check-not-evaluated','sql-path'],['check-required','sql-private']])
  // A model requirement needs a check of its own; an observation needs evidence (test/evidence.test.mjs).
  assert.deepEqual(found(prepare(spec=>{spec.requirements[1].verification='model'},clean)),[['check-required','audit-owner']])
  const unobserved=prepare(spec=>{spec.requirements[1].verification='observation'},clean)
  assert.deepEqual([found(unobserved),unobserved.scope,unobserved.report.results.map(({id,basis,outcome})=>[id,basis,outcome])],
    [[['evidence-required','audit-owner']],'traceability, checks and observations',[['sql-path','model','satisfied'],['audit-owner','observation','unknown']]])
  assert.deepEqual(found(prepare(spec=>{spec.requirements[1].verification='inspection'},clean)),[['unsupported-verification','audit-owner']])
  // A result is informative for a requirement that does not gate, but its check must still be evaluated.
  const proposed=spec=>{spec.requirements[0].status='proposed'}
  assert.deepEqual([found(prepare(proposed,report(outcome('violated','public',{gating:false})))),found(prepare(proposed))],[[],[['check-not-evaluated','sql-path']]])
  // Without checks the scope is traceability only, and a stray report is not accepted.
  const plain=prepareBaseline({...current,submit:true})
  assert.deepEqual([plain.state,plain.scope,plain.report],['in-review','traceability only',null])
  assert.deepEqual(found(prepareBaseline({...current,checks:clean})),[['unexpected-check','sql-path']])
  assert.deepEqual(prepareBaseline({...current,checks:report()}).blockers,[])
})

// The published pair, read and evaluated as the editor and MCP do: the report is computed, never supplied.
test('Orders review, end to end: the checks of the published companion decide what blocks',async()=>{
  const example=name=>readFileSync(new URL('../examples/'+name,import.meta.url),'utf8')
  const source=example('Orders API private.azweave'),fixture=example('Orders API private.spec.json')
  const current=async(text,spec)=>{
    const {shapes,edges,model}=await inspect(text,{format:'azweave'}),inventory={shapes,edges},parsed=parseSpec(spec,model)
    return {source:text,model,inventory,companion:spec,parsed,checks:checkReport(parsed,model,inventory),evaluatedAt}
  }
  const review=async(text,spec)=>prepareBaseline({...await current(text,spec),submit:true})
  const brief=candidate=>[candidate.state,`${candidate.coverage.traced}/${candidate.coverage.eligible}`,candidate.report.results.map(({id,outcome})=>[id,outcome]),found(candidate)]
  // Initial fixture: 1/2 traced, sql-path satisfied, audit-owner blocks approval.
  const initial=await review(source,fixture)
  assert.deepEqual(brief(initial),['draft','1/2',[['sql-path','satisfied']],[['uncovered','audit-owner']]])
  assert.equal(initial.scope,'traceability and checks')
  // Linked to an agreed decision naming the team: 2/2 traced, and the reviewer's acceptance is still required.
  const decision=source+'decisions: {audit-team: "The operations team reviews audit logs weekly" {status: agreed}}\n'
  const spec=JSON.stringify({...JSON.parse(fixture),links:[...JSON.parse(fixture).links,{requirement:'audit-owner',target:{decision:'audit-team'}}]})
  const ready=await review(decision,spec)
  assert.deepEqual([brief(ready),ready.requirements.acceptance.map(entry=>entry.requirement)],[['in-review','2/2',[['sql-path','satisfied']],[]],['audit-owner']])
  assert.deepEqual(found(sign(ready,await current(decision,spec),{acceptances:[]})),[['acceptance-required','audit-owner']])
  // Public is violated and no connectivity is unknown: both block, whatever the agreed decision says.
  const open=decision.replace('connectivity: private-endpoint','connectivity: public'),silent=decision.replace('  connectivity: private-endpoint\n','')
  assert.deepEqual(brief(await review(open,spec)),['draft','2/2',[['sql-path','violated']],[['check-violated','sql-path']]])
  assert.deepEqual(brief(await review(silent,spec)),['draft','2/2',[['sql-path','unknown']],[['check-unknown','sql-path']]])
  assert.deepEqual(found(sign(ready,await current(open,spec))).map(([code])=>code),['check-violated','stale-candidate'])
  // Restored and accepted: approved, and the record carries the report it was approved on.
  const {approved,record}=sign(ready,await current(decision,spec))
  assert.deepEqual([approved,record.report,readBaseline(record).problems],[true,ready.report,[]])
  // After approval the connection is removed: a broken reference, and the historical record is unchanged.
  const text=baselineText(record),cut=decision.replace(/\napi -> db: [\s\S]+?\n}\n/,'\n')
  const gone=await review(cut,spec)
  assert.deepEqual([gone.state,gone.report.results.map(({id,outcome})=>[id,outcome]),found(gone)],
    ['draft',[['sql-path','unknown']],[['broken-link','sql-private'],['uncovered','sql-private'],['check-diagnostic','/checks/0/target'],['check-unknown','sql-path']]])
  const since=verifyBaseline(text,await current(cut,spec))
  assert.deepEqual([since.valid,since.designMatches,since.impact.requirements,since.brokenReferences.map(({code,requirement})=>[code,requirement])],[true,false,['sql-private'],[['missing-target','sql-private']]])
  assert.equal(baselineText(record),text)
  // The same inputs give the same record, byte for byte.
  assert.equal(baselineText(sign(await review(decision,spec),await current(decision,spec)).record),text)
})

test('Orders review: each edit of the worked example gives the expected state',async()=>{
  const step=async(source,spec,checks,change)=>{
    const current=await inputs(source,spec)
    return {current:{...current,parsed:checked(current.model,change),checks},candidate:prepareBaseline({...current,parsed:checked(current.model,change),checks,submit:true})}
  }
  // The companion links only sql-private at first.
  const unlinked=spec=>{spec.links.pop()}
  const initial=await step(orders,linked,report(outcome('satisfied')),unlinked)
  assert.deepEqual([initial.candidate.coverage.traced,initial.candidate.coverage.eligible,initial.candidate.report.results[0].outcome,found(initial.candidate)],
    [1,2,'satisfied',[['uncovered','audit-owner']]])
  const agreed=await step(decided,linked,report(outcome('satisfied')))
  assert.deepEqual([agreed.candidate.coverage.traced,agreed.candidate.blockers,agreed.candidate.requirements.acceptance.map(entry=>entry.requirement)],[2,[],['audit-owner']])
  assert.deepEqual(found(sign(agreed.candidate,agreed.current,{acceptances:[]})),[['acceptance-required','audit-owner']])
  const open=await step(decided.replace('private-endpoint','public'),linked,report(outcome('violated','public')))
  assert.deepEqual([open.candidate.state,found(open.candidate)],['draft',[['check-violated','sql-path']]])
  assert.equal(sign(open.candidate,open.current).approved,false)
  const bare=await step(decided.replace(' {connectivity: private-endpoint}',''),linked,report(outcome('unknown',null)))
  assert.deepEqual([bare.candidate.state,found(bare.candidate)],['draft',[['check-unknown','sql-path']]])
  assert.equal(sign(bare.candidate,bare.current).approved,false)
  // Restored, with the acceptance recorded: eligible for explicit approval.
  assert.equal(agreed.candidate.state,'in-review')
  const {approved,record}=sign(agreed.candidate,agreed.current)
  assert.equal(approved,true)
  const text=baselineText(record)
  // Moving a node after approval is no semantic change.
  const moved=pin(decided,{api:[400,40]}),same=verifyBaseline(record,await inputs(moved))
  assert.notDeepEqual((await inputs(moved)).inventory,agreed.current.inventory)
  assert.deepEqual([same.valid,same.state,same.designMatches,same.sourceMatches,same.companionMatches,same.diff,same.impact,same.brokenReferences],
    [true,'approved',false,false,true,same.diff,same.impact,[]])
  // The record was approved with checks; the same design read with them matches.
  const kept=verifyBaseline(record,{...await inputs(moved),parsed:checked(agreed.current.model)})
  assert.deepEqual([kept.designMatches,kept.sourceMatches,kept.diff,kept.impact,kept.brokenReferences,kept.diagnostics],[true,false,{summary:[],changes:{}},{requirements:[],targets:[],edited:[]},[],[]])
  assert.deepEqual(kept.designDigest,{baseline:record.designDigest,current:record.designDigest})
  assert.deepEqual([kept.sourceDigests.baseline.architecture,kept.sourceDigests.current.architecture],[sourceDigest(decided),sourceDigest(moved)])
  // Without the checks section the companion itself changed, which names the requirement.
  assert.deepEqual([same.diff.summary,same.impact.requirements,same.impact.edited],[['Requirement sql-private: verification model → review','Removed check sql-path'],['sql-private'],['sql-private']])
  // Removing the connection breaks the reference and impacts sql-private. The historical baseline is unchanged.
  const cut=decided.replace(/^api -> db.*\n/m,''),removed=await inputs(cut)
  const broken=verifyBaseline(text,{...removed,parsed:checked(removed.model)})
  assert.deepEqual([broken.valid,broken.designMatches,broken.diff.summary],[true,false,['Removed connection api -> db']])
  assert.deepEqual(broken.brokenReferences.map(({code,pointer,requirement})=>[code,pointer,requirement]),[['missing-target','/links/0/target','sql-private']])
  assert.deepEqual(broken.impact.requirements,['sql-private'])
  assert.deepEqual(broken.impact.targets.map(({target,reason,requirements,dangling})=>[target,reason,requirements,dangling]),[[sqlPath,'removed',['sql-private'],['/links/0']]])
  assert.ok(!broken.impact.targets.some(target=>Object.hasOwn(target,'key')))
  assert.deepEqual([baselineText(record),readBaseline(text).problems],[text,[]])
  // The cut design cannot be approved in its place.
  assert.deepEqual(found(prepareBaseline({...removed,parsed:checked(removed.model),checks:report(outcome('unknown',null)),submit:true},text)),
    [['broken-link','sql-private'],['uncovered','sql-private'],['check-unknown','sql-path']])
  // A changed connection, a changed decision and a changed goal each name the requirements that depend on them.
  const affected=async(source,spec=linked)=>{
    const now=await inputs(source,spec),result=verifyBaseline(text,{...now,parsed:checked(now.model,parsed=>{parsed.requirements[1].goalRef='recovery-point'})})
    return [result.diff.summary,result.impact.requirements,result.impact.targets.map(target=>target.reason)]
  }
  const goal='Requirement audit-owner: goalRef added (recovery-point)'
  assert.deepEqual(await affected(decided.replace('private-endpoint','public')),[[goal,'Connection api -> db: connectivity private-endpoint → public'],['audit-owner','sql-private'],['changed']])
  assert.deepEqual(await affected(decided.replace('status: agreed','status: proposed')),[[goal,'Decision audit-team: status agreed → proposed'],['audit-owner'],['status']])
  assert.deepEqual(await affected(decided.replace('15m','5m')),[['Goal recovery-point: 15m → 5m',goal],['audit-owner'],[]])
  assert.deepEqual(await affected(decided.replace('Insert order','Write order')),[[goal,'Connection api -> db: label Insert order → Write order'],['audit-owner','sql-private'],['changed']])
  // A companion that no longer reads cleanly cannot be compared, and says why.
  const unread=verifyBaseline(text,await inputs(decided,linked.replace('"mandatory"','"urgent"')))
  assert.deepEqual([unread.valid,unread.designMatches,unread.designDigest.current,unread.diff,unread.impact,unread.diagnostics.map(d=>d.pointer)],[true,false,null,null,null,['/requirements/0/priority']])
})

test('questions block only when the companion lists them, until they are answered',async()=>{
  const asked=answer=>decided+`questions: {
  dns: "Who owns the private DNS zone?" {on: db${answer}}
  sku: "Which SKU covers the peak?"
}
`
  const blocking=edit(spec=>{
    spec.links.push({requirement:'audit-owner',target:{decision:'audit-team'}})
    spec.blockingQuestions=['dns']
  })
  const prepare=async(source,spec=blocking)=>prepareBaseline(await inputs(source,spec,{submit:true}))
  const open=await prepare(asked(''))
  assert.deepEqual([open.state,found(open),open.questions],['draft',[['blocking-question','dns']],{open:['dns','sku'],blocking:['dns']}])
  assert.equal(open.blockers[0].message,'Question dns is listed in blockingQuestions and is open. Record its answer in the architecture source.')
  // Another open question stays visible without blocking.
  const answered=await prepare(asked('; status: answered; answer: "The platform team."'))
  assert.deepEqual([answered.state,answered.blockers,answered.questions],['in-review',[],{open:['sku'],blocking:['dns']}])
  assert.deepEqual(answered.design.companion.blockingQuestions,['dns'])
  const unlisted=await prepare(asked(''),linked)
  assert.deepEqual([unlisted.state,unlisted.questions],['in-review',{open:['dns','sku'],blocking:[]}])
  assert.notEqual(unlisted.designDigest,open.designDigest)
  // Dropping a question does not answer it. A question that is gone is a companion problem.
  assert.deepEqual(found(await prepare(asked('; status: dropped'))),[['blocking-question','dns']])
  const gone=await prepare(decided)
  assert.deepEqual([found(gone),gone.blockers[0].problem,gone.designDigest,gone.candidateDigest],[[['invalid-companion','/blockingQuestions/0']],'unknown-question',null,null])
  const {model}=await inputs(decided),unresolved=prepareBaseline({...await inputs(decided),parsed:{...parseSpec(linked,model),blockingQuestions:['dns']}})
  assert.deepEqual(found(unresolved),[['blocking-question','dns']])
  assert.match(unresolved.blockers[0].message,/is not in the architecture source\.$/)
})

test('malformed input is rejected before evaluation; a draft without a mandatory requirement is kept but never approved',async()=>{
  const broken=await inputs(decided,edit(spec=>{
    spec.requirements[0].priority='urgent'
    spec.imports=[]
  })),rejected=prepareBaseline({...broken,submit:true})
  assert.deepEqual(rejected.blockers.map(({code,id,problem})=>[code,id,problem]),[['invalid-companion','/imports','unknown-key'],['invalid-companion','/requirements/0/priority','invalid-field']])
  assert.deepEqual([rejected.state,rejected.designDigest,rejected.candidateDigest,rejected.design,rejected.coverage,rejected.requirements],
    ['draft',null,null,null,null,{mandatory:0,linked:[],acceptance:[]}])
  assert.match(rejected.sourceDigests.companion,/^[0-9a-f]{64}$/)
  assert.deepEqual(found(prepareBaseline(await inputs(decided,'{'))),[['invalid-companion','companion']])
  const refused=sign(rejected,broken)
  assert.deepEqual([refused.approved,refused.record,refused.blockers.length],[false,null,2])
  assert.deepEqual(readBaseline(rejected).problems,[])
  // Exploratory designs: no companion, no requirement, or nothing agreed and mandatory yet.
  const exploratory=[null,'{"schemaVersion":1,"requirements":[]}',edit(spec=>{
    spec.requirements[0].status='proposed'
    spec.requirements[1].priority='recommended'
    spec.links=[]
  })]
  const drafts=[]
  for(const spec of exploratory){
    const current=await inputs(decided,spec),draft=prepareBaseline({...current,submit:true})
    assert.deepEqual([draft.state,found(draft),draft.requirements.mandatory],['draft',[['no-mandatory-requirement','requirements']],0])
    assert.match(draft.candidateDigest,/^[0-9a-f]{64}$/)
    assert.deepEqual([sign(draft,current).approved,readBaseline(baselineText(draft)).problems],[false,[]])
    drafts.push(draft)
  }
  assert.deepEqual([drafts[0].design.companion,drafts[0].versions.companionSchema,drafts[0].sourceDigests.companion,drafts[0].coverage.eligible],[null,null,null,0])
  assert.equal(new Set(drafts.map(draft=>draft.designDigest)).size,3)
})

test('the published schema describes every record the module returns',async()=>{
  const current=await inputs(decided),candidate=prepareBaseline({...current,submit:true}),first=sign(candidate,current).record
  const later=await inputs(decided.replace('private-endpoint','public'),linked,{evaluatedAt:'2027-01-08T09:00:00Z'})
  const second=sign(prepareBaseline(later,first),later,{previous:first,approvedAt:'2027-01-08T10:00:00Z'}).record
  const checks=report(outcome('satisfied')),withChecks={...current,parsed:checked(current.model),checks}
  const records=[candidate,first,second,sign(prepareBaseline(withChecks),withChecks).record,prepareBaseline({...current,evaluatedAt:undefined}),prepareBaseline(await inputs(orders,companion)),
    prepareBaseline(await inputs(decided,'{')),prepareBaseline(await inputs(decided,null)),prepareBaseline({...current,parsed:checked(current.model)},'{}')]
  for(const record of records){
    assert.deepEqual(invalid(record,schema),[],record.state)
    assert.deepEqual(invalid(JSON.parse(baselineText(record)),schema),[])
    assert.deepEqual(readBaseline(record).problems,[])
    assert.deepEqual(Object.keys(record).slice(0,17),schema.required)
    for(const blocker of record.blockers)assert.ok(blockerCodes.includes(blocker.code),blocker.code)
  }
  assert.deepEqual(Object.keys(first),[...schema.required,'approval','supersedes','baselineDigest'])
  assert.deepEqual(Object.keys(schema.properties),Object.keys(first))
  assert.deepEqual([schema.properties.schemaVersion.const,schema.properties.state.enum,schema.properties.blockers.items.properties.code.enum],[baselineSchemaVersion,states.slice(0,3),blockerCodes])
  assert.deepEqual([states,outcomes],[['draft','in-review','approved','superseded'],['satisfied','violated','unknown','not-applicable']])
  assert.equal(schema.properties.scope.enum.includes(candidate.scope),true)
  assert.equal(new Set([...blockerCodes,...approvalCodes]).size,blockerCodes.length+approvalCodes.length)
  // A record that is not what the module would return fails the schema.
  const {approval,supersedes,baselineDigest:id,...unapproved}=first
  for(const [record,error] of [[{...first,state:'superseded'},'/state: enum'],[{...first,state:'draft'},'/approval: not allowed'],[{...candidate,approval},'/approval: not allowed'],
    [unapproved,'/approval: required'],[{...first,blockers:candidate.blockers.concat({code:'uncovered',id:'x',message:'m'})},'/blockers: maxItems'],
    [{...first,requirements:{...first.requirements,mandatory:0}},'/requirements/mandatory: minimum'],[{...first,approval:{...approval,reviewer:' '}},'/approval/reviewer: pattern'],
    [{...first,approval:{...approval,approvedAt:'2026-12-18T10:00:00Z'}},'/approval/approvedAt: pattern'],[{...first,candidateDigest:null},'/candidateDigest: expected string'],
    [{...candidate,note:'x'},'/note: unknown'],[{...candidate,designDigest:'abc'},'/designDigest: pattern'],[{...candidate,blockers:[{code:'looks-fine',id:'x',message:'m'}]},'/blockers/0/code: enum'],
    [{...candidate,schemaVersion:2},'/schemaVersion: const'],[{...candidate,sourceDigests:{architecture:null,companion:null}},'/sourceDigests/architecture: expected string']])
    assert.ok(invalid(record,schema).includes(error),`${error} in ${invalid(record,schema)}`)
})

test('the diff of two designs has a line for everything the design digest covers',async()=>{
  const {design}=prepareBaseline(await inputs(decided))
  const changed=async(source,spec=linked)=>{
    const next=prepareBaseline(await inputs(source,spec)).design,result=diffDesigns(design,next)
    assert.equal(result.summary.length>0,digest(next)!==digest(design),source)
    assert.deepEqual(diffDesigns(design,next),result)
    return result.summary
  }
  assert.deepEqual(diffDesigns(design,design),{summary:[],changes:{}})
  assert.deepEqual(await changed(pin(decided,{db:[10,400]})+'# note\n'),[])
  assert.deepEqual(await changed(decided.replace('15m','5m')),['Goal recovery-point: 15m → 5m'])
  assert.deepEqual(await changed(decided.replace('requirements: {recovery-point: 15m}\n','')),['Removed goal recovery-point'])
  assert.deepEqual(await changed(decided.replace('{service: azure.sql-database}','{service: azure.sql-database; sku: S1}')),['Service db: sku added (S1)'])
  assert.deepEqual(await changed(decided.replace('Orders database','Orders store')),['Shape db: label Orders database → Orders store'])
  assert.deepEqual(await changed(decided+'cache: Cache {service: azure.cache-redis}\napi -> cache: Read\n'),
    ['Added connection api -> cache','Added service cache'])
  // The same flow written from the other end is drawn from the other end, which the digest covers.
  assert.deepEqual(await changed(decided.replace('api -> db:','db <- api:')),['Connection api -> db: direction -> → <-','Connection api -> db: dst db → api','Connection api -> db: src api → db',
    'Connection api -> db: arrow -> → <-'])
  assert.deepEqual(await changed(decided.replace('api -> db:','db -> api:')),['Added connection db -> api','Removed connection api -> db'])
  assert.deepEqual(await changed(decided+'api -> db: "Read order"\n'),['Added connection api -> db #2'])
  assert.deepEqual(await changed(decided.replace('status: agreed','status: agreed; owner: Operations')),['Decision audit-team: owner added (Operations)'])
  assert.deepEqual(await changed(decided+'questions: {dns: "Who owns the zone?"}\n'),['Added question dns'])
  assert.deepEqual(await changed(decided,linked.replace('must use','should use')),
    ['Requirement sql-private: statement The Orders API must use a private endpoint for SQL. → The Orders API should use a private endpoint for SQL.'])
  assert.deepEqual(await changed(decided,linked.replace('must use','must, for every environment the customer operates, always use')),['Requirement sql-private: statement changed'])
  assert.deepEqual(await changed(decided,companion),['Removed link audit-owner → decision audit-team'])
  assert.deepEqual(await changed(decided,edit(spec=>{
    spec.links.push({requirement:'audit-owner',target:{decision:'audit-team'}},{requirement:'audit-owner',target:{node:'db'}})
    spec.requirements.push({id:'cost-cap',statement:'Stay within the pilot budget.',kind:'constraint',priority:'recommended',status:'proposed'})
  })),['Added requirement cost-cap','Added link audit-owner → node db'])
  assert.deepEqual(await changed(decided,null),['Removed requirement audit-owner','Removed requirement sql-private','Removed link audit-owner → decision audit-team',
    'Removed link sql-private → connection api → db [0]','Setting companion: supplied → none'])
  // Connections keep their declared order, so a reorder alone is a change.
  const two=decided+'api -> cache: Read\n',swapped=two.replace('api -> db: "Insert order" {connectivity: private-endpoint}\n','')+'api -> db: "Insert order" {connectivity: private-endpoint}\n'
  const [before,after]=[prepareBaseline(await inputs(two)).design,prepareBaseline(await inputs(swapped)).design]
  assert.notEqual(digest(before),digest(after))
  const reordered=diffDesigns(before,after)
  assert.deepEqual([reordered.summary,Object.keys(reordered.changes),reordered.changes.connections.order],
    [['Connections changed order'],['edges','connections'],{from:['api -> db','api -> cache'],to:['api -> cache','api -> db']}])
  // Settings outside the source count too.
  assert.deepEqual(diffDesigns(design,{...design,catalogRevision:'00000000',evaluatorVersion:evaluatorVersion+1}).summary,
    [`Setting catalogRevision: ${catalogRevision} → 00000000`,`Setting evaluatorVersion: ${evaluatorVersion} → ${evaluatorVersion+1}`])
})

test('a renamed component is reported as a probable rename, marked as inferred, and nothing else is',async()=>{
  const {record}=sign(prepareBaseline(await inputs(decided)),await inputs(decided))
  const renamed=decided.replace('db: "Orders database"','orders_db: "Orders database"').replace('api -> db:','api -> orders_db:')
  const follow=spec=>spec.replaceAll('"dst":"db"','"dst":"orders_db"').replaceAll('"dst": "db"','"dst": "orders_db"')
  const pair={from:'db',to:'orders_db',inferred:true,basis:'One removed and one added component have the same service and label, and no other component on either side does.'}
  const line='Probably renamed service db → orders_db (inferred from the same service and label, not recorded)'
  // The rename alone: one line, and the service and its connection are neither removed nor added.
  const alone=verifyBaseline(record,await inputs(renamed,follow(linked)))
  assert.equal(alone.designMatches,false)
  assert.deepEqual(alone.diff.renamed,[pair])
  assert.deepEqual(alone.diff.summary,[line,'Added link sql-private → connection api → orders_db [0]','Removed link sql-private → connection api → db [0]'])
  assert.deepEqual(Object.keys(alone.diff.changes),['links'])
  // Later edits to the renamed component do not hide it: a new field and a changed connection.
  const later=renamed.replace('{service: azure.sql-database}','{service: azure.sql-database; redundancy: zone-redundant}').replace('private-endpoint','public')
  const edited=verifyBaseline(record,await inputs(later,follow(linked)))
  assert.deepEqual(edited.diff.renamed,[pair])
  assert.deepEqual(edited.diff.summary.filter(text=>!/link/.test(text)),[line,'Connection api -> orders_db: connectivity private-endpoint → public',
    'Service orders_db: redundancy added (zone-redundant)'])
  assert.ok(!edited.diff.summary.some(text=>/^(Removed|Added) (service|shape|connection)/.test(text)))
  assert.deepEqual(edited.diff.changes.services,{added:[],removed:[],changed:[{id:'orders_db',field:'redundancy',to:'zone-redundant'}]})
  // The companion as the user still holds it: its links are named with the new ID to edit.
  const stale=verifyBaseline(record,await inputs(renamed))
  assert.deepEqual(stale.diff.summary,[line])
  assert.deepEqual(stale.brokenReferences.map(found=>found.requirement),['sql-private'])
  assert.deepEqual(stale.impact.targets.filter(found=>found.reason==='removed').map(found=>found.suggest),[{edge:{src:'api',dst:'orders_db',index:0}}])
  // A successor's candidate words the change the same way and keeps the record's schema.
  const successor=prepareBaseline(await inputs(renamed,follow(linked)),record)
  assert.deepEqual(successor.diff,{summary:alone.diff.summary,changes:alone.diff.changes})
  assert.deepEqual(invalid(successor,schema),[])

  // Another service or another label is a removal and an addition.
  for(const replaced of [renamed.replace('azure.sql-database','azure.cosmos-db'),renamed.replace('orders_db: "Orders database"','orders_db: "Order store"')]){
    const {diff}=verifyBaseline(record,await inputs(replaced,follow(linked)))
    assert.equal('renamed' in diff,false,replaced)
    assert.ok(diff.summary.includes('Removed service db')&&diff.summary.includes('Added service orders_db'),replaced)
    assert.ok(!diff.summary.some(text=>/renamed/i.test(text)),replaced)
  }
  // Two candidates on either side are never guessed between.
  const twin='replica: "Orders database" {service: azure.sql-database}\n'
  const two=verifyBaseline(record,await inputs(renamed+twin,follow(linked)))
  assert.equal('renamed' in two.diff,false)
  assert.ok(['Removed service db','Added service orders_db','Added service replica'].every(text=>two.diff.summary.includes(text)))
  const pairRecord=sign(prepareBaseline(await inputs(decided+twin)),await inputs(decided+twin)).record
  const one=verifyBaseline(pairRecord,await inputs(renamed,follow(linked)))
  assert.equal('renamed' in one.diff,false)
  assert.ok(['Removed service db','Removed service replica','Added service orders_db'].every(text=>one.diff.summary.includes(text)))

  // A renamed group carries its children.
  const grouped=`# azweave: 0.2
net: "Network" {boundary: virtual-network
  api: "Orders API" {service: azure.app-service}
}
db: "Orders database" {service: azure.sql-database}
net.api -> db: "Insert order"
`
  const moved=grouped.replace('net: "Network"','vnet: "Network"').replace('net.api -> db','vnet.api -> db')
  const [was,now]=[prepareBaseline(await inputs(grouped,null)).design,prepareBaseline(await inputs(moved,null)).design]
  assert.deepEqual(diffDesigns(was,now),{summary:['Probably renamed boundary net → vnet (inferred from the same boundary and label, not recorded)'],changes:{}})
})

test('a comparison without a rename is exactly what it was',async()=>{
  const {record}=sign(prepareBaseline(await inputs(decided)),await inputs(decided))
  const same=verifyBaseline(record,await inputs(decided))
  assert.deepEqual(same.diff,{summary:[],changes:{}})
  assert.deepEqual(same.impact,{requirements:[],targets:[],edited:[]})
  const replaced=decided.replace('db: "Orders database"','store: "Order store"').replace('api -> db:','api -> store:')
  const {diff,impact}=verifyBaseline(record,await inputs(replaced))
  assert.deepEqual(Object.keys(diff),['summary','changes'])
  assert.deepEqual(diff.summary,['Added connection api -> store','Removed connection api -> db','Added service store','Removed service db'])
  assert.deepEqual(diff.changes.services,{added:[{catalogId:'azure.sql-database',id:'store',resourceType:'Microsoft.Sql/servers/databases',service:'azure.sql-database'}],
    removed:[{catalogId:'azure.sql-database',id:'db',resourceType:'Microsoft.Sql/servers/databases',service:'azure.sql-database'}],changed:[]})
  assert.deepEqual(diff.changes.nodes,{added:[{id:'store',label:'Order store',parent:null}],removed:[{id:'db',label:'Orders database',parent:null}],changed:[]})
  assert.deepEqual(impact.targets.map(({reason,suggest})=>[reason,suggest]),[['removed',undefined]])
})

test('G5. dated evidence for a review requirement: expired it blocks approval, current or absent it does not',async()=>{
  // No evidence: the candidate and the approval are what they were before evidence could name a review requirement.
  const bare=await inputs(decided,linked,{evaluate:true}),plain=prepareBaseline({...bare,submit:true}),id=plain.designDigest
  assert.deepEqual([plain.state,plain.scope,plain.blockers,plain.evidenceDigests,plain.report,plain.requirements.acceptance.map(entry=>entry.requirement)],
    ['in-review','traceability only',[],[],null,['audit-owner','sql-private']])
  assert.equal(sign(plain,bare).approved,true)
  const report=extra=>({schemaVersion:1,records:[{id:'audit-report',requirement:'audit-owner',designDigest:id,method:'Internal audit of log review ownership',sourceRef:'AUD-2026-07',...extra}]})
  const prepared=async evidence=>{
    const current=await inputs(decided,linked,{evaluate:true,evidence})
    return [current,prepareBaseline({...current,submit:true})]
  }
  // An expired report: the requirement is unknown and nothing approves it, whatever the reviewer accepts.
  const [stale,draft]=await prepared(report({capturedAt:'2025-07-01T09:00:00Z',expiresAt:'2026-06-30T00:00:00Z'}))
  assert.deepEqual([draft.state,found(draft),draft.designDigest,draft.report.results.map(({id,basis,outcome})=>[id,basis,outcome])],
    ['draft',[['evidence-unknown','audit-owner']],id,[['audit-owner','observation','unknown']]])
  assert.match(draft.blockers[0].message,/^Requirement audit-owner is verified by review, and the evidence supplied for it does not stand\. The newest evidence for requirement audit-owner, audit-report, expired at 2026-06-30T00:00:00\.000Z\./)
  assert.ok(blockerCodes.includes(draft.blockers[0].code))
  const refused=sign(draft,stale)
  assert.deepEqual([refused.approved,refused.record,found(refused)],[false,null,[['evidence-unknown','audit-owner']]])
  // A current report, and one with no dates at all: approved, on the reviewer's acceptance as before.
  for(const dates of [{capturedAt:'2026-07-01T09:00:00Z',expiresAt:'2027-06-30T00:00:00Z'},{}]){
    const [current,candidate]=await prepared(report(dates))
    assert.deepEqual([candidate.state,candidate.scope,candidate.blockers,candidate.designDigest,candidate.evidenceDigests.length,candidate.report.results.map(({id,outcome})=>[id,outcome])],
      ['in-review','traceability and observations',[],id,1,[['audit-owner','satisfied']]])
    assert.notEqual(candidate.candidateDigest,plain.candidateDigest)
    assert.deepEqual(found(sign(candidate,current,{acceptances:[]})),[['acceptance-required','audit-owner'],['acceptance-required','sql-private']])
    const signed=sign(candidate,current)
    assert.deepEqual([signed.approved,invalid(signed.record,schema),readBaseline(baselineText(signed.record)).problems],[true,[],[]])
    // It may expire while the candidate is under review, and later the approved record shows it as expired.
    if(!dates.expiresAt)continue
    assert.deepEqual(found(sign(candidate,current,{approvedAt:'2027-06-30T00:00:00Z'})),[['evidence-unknown','audit-owner']])
    const later=verifyBaseline(signed.record,{...current,evaluatedAt:'2027-07-01T00:00:00Z'})
    assert.deepEqual([later.valid,later.designMatches,later.evidence.expired],[true,true,[{requirement:'audit-owner',id:'audit-report',expiresAt:'2027-06-30T00:00:00.000Z'}]])
  }
})

test('the module bundles for the browser',async()=>{
  const {outputFiles:[bundle],warnings}=await build({entryPoints:[fileURLToPath(new URL('../src/core/baseline.mjs',import.meta.url))],bundle:true,minify:true,platform:'browser',format:'esm',write:false,logLevel:'silent'})
  assert.deepEqual(warnings,[])
  assert.doesNotMatch(bundle.text,/from"node:|\brequire\(|\bimport\(/)
  const bundled=await import('data:text/javascript;base64,'+Buffer.from(bundle.text).toString('base64'))
  const current=await inputs(decided)
  assert.equal(bundled.baselineText(bundled.approve({candidateDigest:prepareBaseline(current).candidateDigest},{reviewer:'A. Reviewer',action:'approve',approvedAt,inputs:current,
    acceptances:prepareBaseline(current).requirements.acceptance}).record),baselineText(sign(prepareBaseline(current),current).record))
})
