// Reviewed baselines for the Spec-driven Architecture track
// (docs/specs/SDA-03-baselines.md), shared by the editor and MCP. A candidate
// binds one evaluation of a design to its digests and lists everything that
// blocks approval. An approved record is that candidate plus a named reviewer's
// approval, hashed on its own. Pure: callers supply the source, its compiled
// model and inventory, the companion and every time. Nothing here reads the
// clock, a path or the network, and nothing is stored: a record is returned for
// the user to keep. A baseline describes a declared design. It verifies no
// identity, carries no signature and says nothing about what is deployed.
//
// States: draft, in-review (submitted with no blockers), approved, and
// superseded, which is never written into a record. A successor names the
// baseline it replaces in `supersedes`; chain() reads that back.
import pkg from '../../package.json' with {type:'json'}
import {parseSpec} from './architecture-spec.mjs'
import {trace,impact,describe,operationEdges} from './traceability.mjs'
import {intentChanges} from './intent-impact.mjs'
import {canonicalJson,byCodePoint,digest,sourceDigest,utcTime,designInput,candidateDigest,baselineDigest,evaluatorVersion} from './digest.mjs'
import {evaluateObservations,reportEnvelope} from '../intelligence/evidence.mjs'
import {checkReport} from '../intelligence/fitness.mjs'
import {resolvePolicies,policySections} from '../intelligence/policy-packs.mjs'
import {inferRenames} from './renames.mjs'

export const baselineSchemaVersion=1
export const states=['draft','in-review','approved','superseded']
export const outcomes=['satisfied','violated','unknown','not-applicable']
// What an evaluation covered, by whether the companion declares checks and observation requirements.
export const scopes=['traceability only','traceability and checks','traceability and observations','traceability, checks and observations']
// What can block a candidate, and what approve() can add to that.
export const blockerCodes=['invalid-companion','broken-link','uncovered','invalid-check-report','check-diagnostic','unexpected-check','check-violated','check-unknown',
  'check-not-evaluated','check-required','invalid-evidence','evidence-required','evidence-unknown','evidence-violated','unsupported-verification','blocking-question',
  'no-mandatory-requirement','evaluation-time-required','invalid-predecessor','invalid-policy','policy-conflict']
export const approvalCodes=['stale-candidate','reviewer-required','approval-action-required','approval-time-required','acceptance-required','acceptance-mismatch','unexpected-acceptance']

const isMap=value=>value!==null&&typeof value==='object'&&!Array.isArray(value)
const isText=value=>typeof value==='string'&&!!value.trim()
const isDigest=value=>typeof value==='string'&&/^[0-9a-f]{64}$/.test(value)
const sorted=values=>[...new Set(values)].sort(byCodePoint)
const gates=requirement=>requirement?.status==='agreed'&&requirement.priority==='mandatory'
const unkeyed=items=>items.map(({key,...item})=>item)
// A broken link names its requirement. Trace pointers start with /links/<index>.
const broken=index=>index.diagnostics.map(({code,pointer,message})=>({code,pointer,requirement:index.links[pointer.split('/')[2]]?.requirement??null,message}))

// Everything about the inputs that does not depend on a predecessor. `asOf` is
// the evaluation time, or null: only evidence is read against it. A companion
// that did not read cleanly is rejected before evaluation: it has no design
// digest, and its diagnostics are the only blockers.
function assess({source,model,inventory,companion,parsed,checks,evaluate=false,evidence,policies=[]}={},asOf=null){
  if(typeof source!=='string')throw new TypeError('source: provide the exact text of the architecture source.')
  if(!isMap(model))throw new TypeError('model: provide the compiled model of the .azweave source.')
  const raw=parsed??(companion==null?null:parseSpec(companion,model))
  const resolution=raw||!Array.isArray(policies)||policies.length?resolvePolicies(raw,policies):null
  const spec=resolution?.spec,policyDigests=resolution?.policyDigests??[]
  const blockers=[],block=(code,id,message,extra)=>{blockers.push({code,id,message,...extra})}
  const declared=spec?.checks??[],observing=(spec?.requirements??[]).some(requirement=>requirement.verification==='observation')
  const result={spec,blockers,design:null,index:null,report:null,evidenceDigests:[],
    sourceDigests:{architecture:sourceDigest(source),companion:typeof companion==='string'?sourceDigest(companion):null},
    versions:{tool:pkg.version,baselineSchema:baselineSchemaVersion,companionSchema:spec?1:null,language:model.version??null,catalog:model.catalog??null,evaluator:evaluatorVersion},
    scope:scopes[(declared.length?1:0)+(observing?2:0)],
    requirements:{mandatory:0,linked:[],acceptance:[]},coverage:null,questions:{open:[],blocking:[]}}
  if(spec?.diagnostics?.length){
    for(const {code,pointer,message} of spec.diagnostics)
      block(/^\/(policies|policyBindings|exclusions)(\/|$)/.test(pointer)||!raw?'invalid-policy':'invalid-companion',pointer||'companion',message,{problem:code})
    return result
  }
  const design=result.design=designInput({model,inventory,companion:spec,policyDigests})
  for(const {id,message} of resolution?.conflicts??[])block('policy-conflict',id,message)
  // Always recompute bound checks from the pinned inputs, including on approval.
  if(evaluate||policyDigests.length)checks=checkReport(spec,model,inventory)
  const index=result.index=trace({requirements:[],links:[],...spec},inventory,model)
  const requirements=spec?.requirements??[],byId=new Map(requirements.map(requirement=>[requirement.id,requirement]))
  const mandatory=requirements.filter(gates),questions=design.questions
  for(const {code,pointer,requirement,message} of broken(index))block('broken-link',requirement??pointer,message,{pointer,problem:code})
  for(const id of index.coverage.untraced)
    block('uncovered',id,`Requirement ${id} is agreed and mandatory, but no node, connection or agreed decision is linked to it. Add a link in the companion.`)
  // The check report speaks only for the checks this companion declares. A check
  // without a result was not evaluated, which is never a clean report.
  let report=null
  if(checks!=null){
    if(isMap(checks)&&Array.isArray(checks.results)&&checks.results.every(isMap)&&Array.isArray(checks.diagnostics)&&checks.diagnostics.every(isMap))
      report=JSON.parse(canonicalJson(checks))
    else block('invalid-check-report','checks','The check report was not read. Supply {results, diagnostics} as the check evaluation returns it.')
  }
  const results=new Set(),checked=new Set()
  for(const {code,pointer,message} of report?.diagnostics??[])block('check-diagnostic',pointer||'checks',message??'The check report has a diagnostic.',{problem:code})
  for(const {id,requirement,outcome,reason} of report?.results??[]){
    const check=declared.find(check=>check.id===id)
    if(!check||check.requirement!==requirement||results.has(id)){
      block('unexpected-check',String(id),`The check report has a result "${id}" that no check of this companion asks for${check?`, or names it twice or for another requirement`:''}. Evaluate the checks of this companion again.`)
      continue
    }
    results.add(id)
    if(outcome!=='not-applicable')checked.add(requirement)
    // An agreed decision never overrides a result: nothing but the outcome is read.
    if(!gates(byId.get(requirement))||outcome==='satisfied')continue
    if(outcome==='violated')block('check-violated',id,`Check ${id} of requirement ${requirement} is violated.${reason?` ${reason}`:''}`,{requirement})
    else block('check-unknown',id,`Check ${id} of requirement ${requirement} has no known result${outcomes.includes(outcome)?'':` ("${outcome}")`}.${reason?` ${reason}`:''}`,{requirement})
  }
  for(const {id,requirement} of declared)if(!results.has(id))
    block('check-not-evaluated',id,`Check ${id} of requirement ${requirement} was not evaluated${report?': the report has no result for it':': no check report was supplied'}. A missing evaluation is never a clean report.`,{requirement})
  // Evidence is evaluated here, against this design and at the evaluation time,
  // never taken as results from the caller. A bundle with a problem is rejected
  // whole, and each problem blocks.
  const designDigest=digest(design)
  const observed=observing||evidence!=null?evaluateObservations(spec??{requirements:[]},model,evidence,{designDigest,asOf}):null
  for(const {code,pointer,message} of observed?.diagnostics??[])block('invalid-evidence',pointer||'evidence',message,{problem:code})
  if(report||observed||policyDigests.length)result.report=reportEnvelope({designDigest,catalogRevision:design.catalogRevision,policyDigests:design.policyDigests,resolution,checks:report,observations:observed})
  result.evidenceDigests=observed?.evidenceDigests??[]
  // Dated evidence for a review is an evaluation of observations too.
  if(!observing&&observed?.results.length)result.scope=scopes[(declared.length?1:0)+2]
  for(const {id,verification='review',acceptance} of mandatory){
    if(verification==='review'){
      result.requirements.acceptance.push({requirement:id,criterion:acceptance})
      // The reviewer accepts the criterion. Evidence supplied for it must be current, and none is needed.
      const {outcome,reason}=observed?.results.find(found=>found.requirement===id)??{outcome:'satisfied'}
      if(outcome!=='satisfied')block('evidence-unknown',id,
        `Requirement ${id} is verified by review, and the evidence supplied for it does not stand. ${reason} It cannot be approved until that evidence is current for this design.`)
    }else if(verification==='model'){
      if(!checked.has(id))block('check-required',id,`Requirement ${id} is verified by the model, but no applicable check result names it. Declare a check for it in the companion.`)
    }else if(verification==='observation'){
      // Only current evidence that meets the goal clears it. A satisfied model check never does.
      const {outcome,reason,evidenceRefs}=observed.results.find(found=>found.requirement===id)??{evidenceRefs:[]}
      if(outcome==='violated')block('evidence-violated',id,`Requirement ${id} is verified by observation, and its evidence misses the goal. ${reason}`)
      else if(outcome!=='satisfied')block(evidenceRefs.length?'evidence-unknown':'evidence-required',id,
        `Requirement ${id} is verified by observation and ${evidenceRefs.length?'no current evidence establishes it':'has no evidence'}. ${reason??'No observation was evaluated for it.'} It cannot be approved without current evidence that meets the goal.`)
    }else block('unsupported-verification',id,`Requirement ${id} has the unsupported verification method "${verification}".`)
  }
  for(const id of spec?.blockingQuestions??[]){
    const question=questions.find(question=>question.id===id)
    if(question?.status!=='answered')block('blocking-question',id,question?
      `Question ${id} is listed in blockingQuestions and is ${question.status}. Record its answer in the architecture source.`:
      `Question ${id} is listed in blockingQuestions but is not in the architecture source.`)
  }
  if(!mandatory.length)block('no-mandatory-requirement','requirements','An approved baseline needs at least one agreed mandatory requirement. A draft can be kept without one.')
  result.requirements.mandatory=mandatory.length
  result.requirements.linked=sorted(index.links.filter(link=>link.resolved).map(link=>link.requirement))
  result.requirements.acceptance.sort((a,b)=>byCodePoint(a.requirement,b.requirement))
  result.coverage=index.coverage
  result.questions={open:sorted(questions.filter(question=>question.status==='open').map(question=>question.id)),blocking:sorted(spec?.blockingQuestions??[])}
  return result
}

// A candidate for review, or a draft while anything blocks it.
//   inputs.source       exact text of the .azweave source
//   inputs.model        compileAzWeave(source).model
//   inputs.inventory    {shapes, edges} of the base graph, as inspect returns them
//   inputs.companion    companion content as JSON text or a parsed value, or nothing
//   inputs.parsed       a parseSpec result to use instead of reading the companion
//   inputs.checks       the check report {results, diagnostics}, or nothing
//   inputs.evidence     the evidence bundle as JSON text or a parsed value, or nothing
//   inputs.evaluatedAt  the UTC time of this evaluation, supplied by the caller
//   inputs.submit       true once the user submits the draft for review
//   inputs.policies     selected policy JSON texts or objects, resolved here
//   inputs.evaluate     evaluate checks here (always true with policy packs)
// `previous` is the approved record this candidate would supersede, as text or
// a value. Returns the record with every blocker, each {code, id, message}. A
// draft is always returned; `state` is in-review only when submitted with no
// blockers. Without a time there is no candidate digest.
//
// The evidence is evaluated here as of evaluatedAt (evidence.mjs): an agreed
// mandatory requirement verified by observation needs a current record for
// this design whose measurement meets the goal. `report` is the report
// envelope of the check and observation results, or null when the companion
// asks for neither and no evidence was supplied. `evidenceDigests` are the
// digests of the evidence records read, so another bundle is another
// candidate of the same design. No text of the evidence is kept.
export function prepareBaseline(inputs={},previous){
  let evaluatedAt=null,untimed=null,predecessor=null,diff=null
  try{evaluatedAt=utcTime(inputs.evaluatedAt,'evaluatedAt')}
  catch(e){untimed={code:'evaluation-time-required',id:'evaluatedAt',message:e.message}}
  const {spec,index,blockers,design,...found}=assess(inputs,evaluatedAt)
  if(untimed)blockers.push(untimed)
  if(previous!=null){
    const {record,baselineDigest:id,state,problems}=readBaseline(previous)
    if(problems.length||state!=='approved')blockers.push({code:'invalid-predecessor',id:id??'previous',
      message:`The previous baseline cannot be superseded. ${problems.length?problems.map(problem=>problem.message).join(' '):`It is ${state}, not approved.`}`})
    else{
      predecessor={baselineDigest:id,designDigest:record.designDigest}
      if(design)diff=diffDesigns(record.design,design)
    }
  }
  const designDigest=design&&digest(design),{sourceDigests,versions,scope,report,evidenceDigests,requirements,coverage,questions}=found
  return {schemaVersion:baselineSchemaVersion,state:inputs.submit===true&&!blockers.length?'in-review':'draft',scope,
    candidateDigest:designDigest&&evaluatedAt?candidateDigest({designDigest,evidenceDigests,report,evaluatedAt}):null,designDigest,sourceDigests,versions,
    evaluatedAt,evidenceDigests,report,requirements,coverage,questions,blockers,predecessor,diff,design}
}

// Approve the candidate the reviewer looked at. Only its candidateDigest is
// read: everything else is prepared again from approval.inputs, the current
// inputs, so a candidate whose design, evidence, report or evaluation time has
// changed since is stale and refused. A formatting-only source edit keeps the digest
// and the record shows the new source hash.
//   approval.reviewer     the name of the person approving
//   approval.action       must be 'approve': approval is never implied
//   approval.approvedAt   UTC time supplied by the caller
//   approval.acceptances  [{requirement, criterion}], one for each requirement
//                         in candidate.requirements.acceptance, quoting its criterion
//   approval.inputs, approval.previous  as for prepareBaseline
// Returns {approved, state, record, blockers}. `record` is the approved record
// with its baselineDigest, or null with every blocker listed.
export function approve(candidate,{reviewer,action,approvedAt,acceptances,inputs,previous}={}){
  const current=prepareBaseline({...inputs,submit:true},previous),blockers=[...current.blockers]
  const block=(code,id,message)=>{blockers.push({code,id,message})}
  if(current.candidateDigest&&candidate?.candidateDigest!==current.candidateDigest)
    block('stale-candidate',isDigest(candidate?.candidateDigest)?candidate.candidateDigest:'candidateDigest',`The inputs now give candidate ${current.candidateDigest}, not the one that was reviewed. Review the current candidate before approving.`)
  if(!isText(reviewer)||reviewer.length>200)block('reviewer-required','reviewer','Name the person who approves this baseline.')
  if(action!=='approve')block('approval-action-required','action','Approval needs an explicit approve action. Nothing is approved by default.')
  let time=null
  try{time=utcTime(approvedAt,'approvedAt')}catch(e){block('approval-time-required','approvedAt',e.message)}
  if(time&&current.evaluatedAt&&time<current.evaluatedAt)
    block('approval-time-required','approvedAt','Approval must be at or after the evaluation time.')
  // A measurement, or dated evidence for a review, may expire while the candidate is under review.
  if(time)for(const result of current.report?.results??[]){
    if(result.basis!=='observation'||!result.gating||result.outcome!=='satisfied')continue
    if(!result.evidenceRefs.some(ref=>ref.state==='selected'&&(!ref.expiresAt||time<ref.expiresAt)))
      block('evidence-unknown',result.requirement,`Evidence for ${result.requirement} expired before or at approval. Review a new candidate with current evidence.`)
  }
  const given=Array.isArray(acceptances)?acceptances.filter(isMap):[],needed=current.requirements.acceptance
  for(const {requirement,criterion} of needed){
    const found=given.filter(acceptance=>acceptance.requirement===requirement)
    if(!found.length)block('acceptance-required',requirement,`Requirement ${requirement} is verified by review. Record the reviewer's acceptance of its criterion: ${criterion}`)
    else if(found.some(acceptance=>acceptance.criterion!==criterion))block('acceptance-mismatch',requirement,`The acceptance of requirement ${requirement} quotes another criterion. The current one is: ${criterion}`)
  }
  for(const requirement of sorted(given.map(acceptance=>String(acceptance.requirement))))if(!needed.some(entry=>entry.requirement===requirement))
    block('unexpected-acceptance',requirement,`No agreed mandatory requirement "${requirement}" is verified by review in this candidate.`)
  if(blockers.length)return {approved:false,state:current.state,record:null,blockers}
  const record={...current,state:'approved',approval:{reviewer:reviewer.trim(),action,approvedAt:time,acceptances:needed},supersedes:current.predecessor?.baselineDigest??null}
  return {approved:true,state:'approved',record:{...record,baselineDigest:baselineDigest(record)},blockers}
}

// Read a record as text or a value and check it against its own digests.
// Returns {record, baselineDigest, state, problems}; `record` is the document
// without its baselineDigest. No problems means the record is intact, not that
// it is authentic: anyone can compute a digest.
export function readBaseline(value){
  const problems=[],fail=(code,message)=>{problems.push({code,message})}
  let document=value
  if(typeof value==='string'){
    try{document=JSON.parse(value.replace(/^\uFEFF/,''))}catch{fail('invalid-json','The baseline is not valid JSON.')}
  }
  if(!problems.length&&(!isMap(document)||document.schemaVersion!==baselineSchemaVersion||!states.slice(0,3).includes(document.state)))
    fail('unsupported-baseline',`Use a baseline record with "schemaVersion": ${baselineSchemaVersion}, as AzWeave exported it.`)
  if(problems.length)return {record:null,baselineDigest:null,state:null,problems}
  const {baselineDigest:claimed=null,...record}=document,{state,design,approval}=record,approved=state==='approved'
  try{
    // A record that was rejected or has no evaluation time has no digest to match.
    const expected=isMap(design)?digest(design):null
    if((design??null)!==null&&!expected||expected!==(record.designDigest??null))fail('design-mismatch','The design in the record does not match its designDigest.')
    else if((expected&&record.evaluatedAt!=null?candidateDigest({...record,report:record.report??null}):null)!==(record.candidateDigest??null))
      fail('candidate-mismatch','The report, evidence or evaluation time in the record does not match its candidateDigest.')
    if(!approved){
      if(claimed!==null||approval!==undefined)fail('not-approved',`A ${state} record cannot carry an approval or a baselineDigest.`)
    }else if(!problems.length){
      if(!design||!isDigest(record.candidateDigest))fail('incomplete-baseline','An approved record needs its design and candidateDigest.')
      else if(!isMap(approval)||!isText(approval.reviewer)||approval.action!=='approve'||utcTime(approval.approvedAt,'approvedAt')!==approval.approvedAt||!Array.isArray(approval.acceptances)||record.blockers?.length!==0)
        fail('incomplete-baseline','An approved record needs a reviewer, an approve action, a UTC approval time, its acceptances and no blockers.')
      else if(baselineDigest(record)!==claimed)fail('baseline-mismatch','The record does not match its baselineDigest. It was changed after approval, or the digest is missing.')
    }
  }catch(e){fail('invalid-baseline',`The baseline could not be checked. ${e.message}`)}
  return {record,baselineDigest:approved&&!problems.length?claimed:null,state,problems}
}

// The approved records among `baselines`, oldest first, each with what it
// supersedes and what supersedes it. `state` is superseded once a successor in
// the list names the record; the record itself is never rewritten. A record
// that fails its own digests is left out, so it can supersede nothing.
export function chain(baselines=[]){
  const entries=new Map()
  for(const value of baselines){
    const {record,baselineDigest:id,state,problems}=readBaseline(value)
    if(problems.length||state!=='approved'||entries.has(id))continue
    entries.set(id,{baselineDigest:id,state,supersedes:record.supersedes??null,supersededBy:[],designDigest:record.designDigest,reviewer:record.approval.reviewer,approvedAt:record.approval.approvedAt})
  }
  for(const {baselineDigest:id,supersedes} of entries.values())entries.get(supersedes)?.supersededBy.push(id)
  const depth=entry=>{
    let steps=0
    for(const seen=new Set();entry&&!seen.has(entry);entry=entries.get(entry.supersedes))seen.add(entry),steps++
    return steps
  }
  return [...entries.values()].map(entry=>({...entry,state:entry.supersededBy.length?'superseded':'approved',supersededBy:entry.supersededBy.sort()}))
    .sort((a,b)=>depth(a)-depth(b)||byCodePoint(a.approvedAt,b.approvedAt)||byCodePoint(a.baselineDigest,b.baselineDigest))
}

// Compare an approved record with the current inputs (as for prepareBaseline;
// no time is needed). The record is only read. Returns whether it is intact,
// whether the design and the exact sources still match, what changed in the
// design, the linked requirements to review again and the links that no
// longer resolve. `others` are further records of the chain: a successor
// among them shows this one as superseded.
//
// With inputs.evaluatedAt, a time to look at the evidence as of, `evidence` is
// {asOf, expired, results, diagnostics}: the evidence the baseline was approved
// on that has expired by then, as {requirement, id, expiresAt}, and the
// observations of inputs.evidence for the current design at that time.
// Otherwise it is null. Expiry is reported; the record is never rewritten.
export function verifyBaseline(baseline,inputs={},others=[]){
  const {record,baselineDigest:id,state,problems}=readBaseline(baseline)
  if(!problems.length&&state!=='approved')problems.push({code:'not-approved',message:`This record is ${state}. Only an approved baseline can be verified.`})
  if(problems.length)return {valid:false,problems,state,baselineDigest:null}
  const asOf=inputs.evaluatedAt==null||inputs.evaluatedAt===''?null:utcTime(inputs.evaluatedAt,'asOf')
  const now=assess(inputs,asOf),{design,sourceDigests}=now,designDigest=design&&digest(design)
  const expired=(record.report?.results??[]).flatMap(({requirement,evidenceRefs=[]})=>evidenceRefs.filter(ref=>ref.state==='selected'&&ref.expiresAt&&ref.expiresAt<=asOf)
    .map(({id,expiresAt})=>({requirement,id,expiresAt})))
  const evidence=asOf===null?null:{asOf,expired,results:(now.report?.results??[]).filter(found=>found.basis==='observation'),
    diagnostics:(now.report?.diagnostics??[]).filter(found=>found.input==='evidence').map(({input,...found})=>found)}
  const [entry]=chain([baseline,...others]).filter(entry=>entry.baselineDigest===id)
  const matches=(before,after)=>before===null||after===null?null:before===after
  const result={valid:true,problems,state:entry.state,baselineDigest:id,supersedes:entry.supersedes,supersededBy:entry.supersededBy,
    reviewer:entry.reviewer,approvedAt:entry.approvedAt,
    designMatches:designDigest===record.designDigest,sourceMatches:sourceDigests.architecture===record.sourceDigests.architecture,
    companionMatches:matches(record.sourceDigests.companion,sourceDigests.companion),
    designDigest:{baseline:record.designDigest,current:designDigest},sourceDigests:{baseline:record.sourceDigests,current:sourceDigests},
    diff:null,impact:null,brokenReferences:[],diagnostics:now.spec?.diagnostics??[],evidence,
    ...(now.report?.packs?{packs:now.report.packs,exclusions:now.report.exclusions,conflicts:now.report.conflicts}:now.report?.conflicts&&{conflicts:now.report.conflicts})}
  if(!design)return result
  const {summary,changes,targets,edited,renamed}=compare(record.design,design)
  // A child renamed inside a renamed group is looked up before its group.
  const renames=[...renamed].sort((a,b)=>b.from.length-a.from.length)
  const affected=impact(indexOf(record.design),indexOf(design,now.spec),{changes:targets,renames})
  return {...result,diff:{summary,changes,...(renamed.length&&{renamed})},impact:{requirements:sorted([...affected.requirements,...edited]),targets:unkeyed(affected.targets),edited},brokenReferences:broken(now.index)}
}

const arrows={'->':['none','triangle'],'<-':['triangle','none'],'<->':['triangle','triangle'],'--':['none','none']}
const drawn=graph=>graph.edges.map(({src,dst,direction,label})=>({src,dst,label,srcArrow:arrows[direction][0],dstArrow:arrows[direction][1]}))
// The trace index of a design input, so a stored design and the current one
// are compared in the same normalized form.
function indexOf(design,spec=design.companion){
  const edges=drawn(design.graph)
  return trace({requirements:[],links:[],...spec},{shapes:design.graph.nodes,edges},{connections:design.graph.connections,decisions:design.decisions,questions:design.questions})
}

const same=(a,b)=>a===undefined||b===undefined?a===b:canonicalJson(a)===canonicalJson(b)
const show=value=>typeof value==='string'?value:canonicalJson(value)
const long=value=>value!==undefined&&(show(value).length>80||show(value).includes('\n'))
// Section order of the summary and the word for one record of each.
const names={goals:'goal',requirements:'requirement',links:'link',checks:'check',blockingQuestions:'blocking question',decisions:'decision',questions:'question',
  packs:'policy pack',policyBindings:'policy binding',exclusions:'exclusion',
  journeys:'journey',objectives:'objective',assets:'asset',assumptions:'assumption',
  edges:'connection',connections:'connection',services:'service',boundaries:'boundary',nodes:'shape',environment:'setting'}
// The pair a connection was declared with: a rendered `b <- a` runs a -> b.
const written=({src,dst,direction})=>direction==='<-'?{src:dst,dst:src,arrow:'->'}:{src,dst,arrow:direction}
// Records by ID. Records that share an ID, such as parallel connections, are
// numbered in their declared order, as in semantic-diff.mjs.
function keyed(items){
  const seen=new Map()
  return new Map(items.map(item=>{
    const count=(seen.get(item.id)??0)+1
    seen.set(item.id,count)
    return [count>1?`${item.id} #${count}`:item.id,item]
  }))
}
// Every part of a design input as records with an ID, so nothing the design
// digest covers can change without a line in the diff.
function sectionsOf(design,matchOperations){
  const {graph,companion}=design,flow=({src,dst,arrow})=>`${src} ${arrow==='<-'?'->':arrow} ${dst}`
  const edges=matchOperations?drawn(graph):[],names=new Map()
  if(matchOperations)for(const [operation,edge] of operationEdges(edges,graph.connections))names.set(edge,'operation:'+operation)
  const sections={goals:Object.entries(design.goals).map(([id,value])=>({id,value})),requirements:companion?.requirements??[]}
  for(const [name,value] of Object.entries(companion??{})){
    if(name==='requirements')continue
    sections[name]=!Array.isArray(value)?[{id:name,value}]:value.map(item=>isMap(item)&&typeof item.id==='string'?item:
      name==='links'?{id:`${item.requirement} → ${describe(item.target)}`,...item}:{id:show(item)})
  }
  return {...sections,...policySections(companion),decisions:design.decisions,questions:design.questions,
    edges:graph.edges.map((edge,i)=>({id:names.get(edges[i])??flow(written(edge)),...edge})),
    connections:graph.connections.map(c=>({id:matchOperations&&c.operation?'operation:'+c.operation:flow(c),...c})),
    journeys:graph.journeys,objectives:graph.objectives,assets:graph.assets,assumptions:graph.assumptions,
    services:graph.services,boundaries:graph.boundaries,nodes:graph.nodes,
    environment:[['language',graph.language],['catalogRevision',design.catalogRevision],['evaluatorVersion',design.evaluatorVersion],['policyDigests',design.policyDigests],
      ['companion',companion?'supplied':'none']].map(([id,value])=>({id,value}))}
}

// One removed and one added component with the same service or boundary kind
// and the same label is a probable rename, by the rule of semantic-diff.mjs,
// where the icon stands for the kind. Fields and connections may differ: a
// renamed component is often edited later. Nothing records a rename, so each
// pair says it is inferred. Returns the pairs and the earlier design with the
// IDs the source carries moved to the current ones, as rename_node moves them:
// shapes, services, boundaries, connection ends, permission principals and
// scopes, and the `on` of decisions, questions and objectives. The companion is
// a separate file and is compared as it was written.
function carried(before,after){
  const signs=new Map(),kinds=new Map()
  for(const {graph} of [before,after]){
    const declared=new Map([...graph.boundaries.map(b=>[b.id,['boundary',b.boundary??null]]),...graph.services.map(s=>[s.id,['service',s.service??null]])])
    for(const node of graph.nodes){
      const kind=declared.get(node.id)??['shape',null]
      signs.set(node,canonicalJson([kind,node.label]))
      kinds.set(node.id,kind[0])
    }
  }
  const {pairs,rename}=inferRenames(before.graph.nodes,after.graph.nodes,node=>signs.get(node))
  if(!pairs.length)return {design:before,renamed:[]}
  const ends=item=>({...item,src:rename(item.src),dst:rename(item.dst),
    ...(typeof item.principal==='string'&&{principal:rename(item.principal)}),...(typeof item.scope==='string'&&{scope:rename(item.scope)})})
  const keyed=item=>({...item,id:rename(item.id)})
  const on=item=>!isMap(item.on)?item:{...item,on:Object.fromEntries(Object.entries(item.on).map(([key,value])=>
    [key,['node','src','dst','service'].includes(key)&&typeof value==='string'?rename(value):value]))}
  const {graph}=before
  const design={...before,decisions:before.decisions.map(on),questions:before.questions.map(on),
    graph:{...graph,nodes:graph.nodes.map(node=>({...node,id:rename(node.id),parent:node.parent&&rename(node.parent)})),
      edges:graph.edges.map(ends),connections:graph.connections.map(ends),services:graph.services.map(keyed),boundaries:graph.boundaries.map(keyed),
      ...(graph.objectives&&{objectives:graph.objectives.map(on)})}}
  return {design,renamed:pairs.map(({from,to})=>{
    const kind=kinds.get(to),what=kind==='shape'?'label':kind+' and label'
    return {from,to,inferred:true,kind,basis:`One removed and one added component have the same ${what}, and no other component on either side does.`}
  })}
}

function compare(earlier,after){
  const {design:before,renamed}=carried(earlier,after)
  // Match by operation when comparing interaction, data or permission intent.
  // Keep the existing IDs for designs without these declarations.
  const matchOperations=[before,after].some(side=>side.graph.connections.some(c=>c.interaction||c.reads||c.writes||c.principal))
  const was=sectionsOf(before,matchOperations),now=sectionsOf(after,matchOperations),changes={},targets=[],edited=new Set()
  // The rename comes first: the lines after it name the component by its current ID.
  const summary=renamed.map(({from,to,kind,basis})=>`Probably renamed ${kind} ${from} → ${to} (inferred from the same ${kind==='shape'?'label':kind+' and label'}, not recorded)`)
  const order=[...new Set([...Object.keys(names),...Object.keys(was),...Object.keys(now)])]
  const ids=(...sections)=>new Set(sections.flatMap(name=>[...changes[name]?.added??[],...changes[name]?.removed??[]].map(item=>item.id)))
  const stays=id=>[before,after].every(side=>side.graph.nodes.some(node=>node.id===id))
  const changedGoals=new Set()
  for(const name of order){
    const a=keyed(was[name]??[]),b=keyed(now[name]??[]),added=[],removed=[],changed=[]
    for(const [id,item] of b)if(!a.has(id))added.push({...item,id})
    for(const [id,item] of a){
      const next=b.get(id)
      if(!next){removed.push({...item,id});continue}
      for(const field of sorted([...Object.keys(item),...Object.keys(next)]))if(field!=='id'&&!same(item[field],next[field]))
        changed.push({id,field,...(item[field]!==undefined&&{from:item[field]}),...(next[field]!==undefined&&{to:next[field]})})
    }
    // Connections keep their declared order, which the design digest covers.
    const flows=name==='edges'||name==='connections',[old,next]=[a,b].map(side=>[...side.keys()])
    const moved=flows&&!added.length&&!removed.length&&old.some((id,i)=>id!==next[i])
    const byId=(x,y)=>byCodePoint(x.id,y.id)
    if(!added.length&&!removed.length&&!changed.length&&!moved)continue
    changes[name]={added:added.sort(byId),removed:removed.sort(byId),changed:changed.sort((x,y)=>byId(x,y)||byCodePoint(x.field,y.field)),...(moved&&{order:{from:old,to:next}})}
    const word=names[name]??name,title=word.charAt(0).toUpperCase()+word.slice(1),item=id=>b.get(id)??a.get(id)
    // A drawn connection or a declared service already has its own line.
    const listed=name==='connections'?ids('edges'):name==='nodes'?ids('services','boundaries'):new Set()
    for(const {id} of added)if(!listed.has(id))summary.push(`Added ${word} ${id}`)
    for(const {id} of removed)if(!listed.has(id))summary.push(`Removed ${word} ${id}`)
    for(const {id,field,from,to} of changed)
      summary.push(long(from)||long(to)?`${title} ${id}: ${field} changed`:from===undefined?`${title} ${id}: ${field} added (${show(to)})`:
        to===undefined?`${title} ${id}: ${field} removed (was ${show(from)})`:`${title} ${id}: ${field==='value'?'':field+' '}${show(from)} → ${show(to)}`)
    if(moved&&!(name==='connections'&&changes.edges?.order))summary.push('Connections changed order')
    // The requirements edited directly, and what impact() should look at
    // again. It sees what was added or removed, and a status change, itself.
    for(const {id,field} of [...added,...removed,...changed]){
      if(name==='requirements')edited.add(id)
      else if(name==='links'||name==='checks'||name==='policyBindings'){
        edited.add(a.get(id)?.requirement)
        edited.add(b.get(id)?.requirement)
      }
      else if(name==='goals')changedGoals.add(id)
      else if(name==='objectives')changedGoals.add('objective:'+id)
      else if(flows&&field){
        const {src,dst,operation}=name==='edges'?written(item(id)):item(id)
        targets.push({target:{edge:{src,dst,...(matchOperations&&operation&&{operation})}}})
      }else if(((name==='services'||name==='boundaries')&&stays(id))||(name==='nodes'&&field))targets.push({target:{node:id}})
      else if((name==='decisions'||name==='questions')&&field&&field!=='status')targets.push({target:{[word]:id}})
    }
  }
  for(const item of intentChanges(changes,before.graph,after.graph)){
    if(item.target.goal)changedGoals.add(item.target.goal)
    else targets.push({...item,message:item.message+'.'})
  }
  for(const side of [before,after])for(const r of side.companion?.requirements??[])
    if(changedGoals.has(r.goalRef))edited.add(r.id)
  return {summary,changes,targets,edited:[...edited].filter(id=>typeof id==='string').sort(byCodePoint),renamed:renamed.map(({kind,...pair})=>pair)}
}

// What changed between two design inputs, such as the design stored in a
// baseline and the current one, without compiling either. Returns summary
// lines and, for each section that changed, added, removed and changed
// {id, field, from, to}, as semantic-diff.mjs does for two sources. The
// companion is compared too, and connections that only changed order add
// `order`. An empty summary means the two designs have the same design digest.
export function diffDesigns(before,after){
  const {summary,changes}=compare(before,after)
  return {summary,changes}
}

// Explain a change without adding anything to the recorded diff. Only echo
// catalog hashes in export errors: the previous record is user-supplied.
export function catalogChangeText(from,to,superseded=false){
  if(!isText(from)||!isText(to)||from===to)return ''
  const revisions=[from,to].every(value=>/^[a-f0-9]{8}$/.test(value))?` (${from} → ${to})`:''
  const reason=`The service catalog changed${revisions}. Its revision changes the design digest even when the source is unchanged. The earlier approval remains on record.`
  return superseded?reason:reason+' Review the changes, supply any required evidence for the current design and obtain a new approval before exporting an approved contract.'
}

// The text of a record for a file the user chooses to keep.
export const baselineText=record=>JSON.stringify(record,null,2)+'\n'
