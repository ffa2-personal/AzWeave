// Browser-safe reader for SDA-09/10. Contract v1 has a closed set of paths.
// Never extract a file, interpret Markdown, resolve a reference or execute data.
import {canonicalJson,sha256,utcTime} from './digest.mjs'
import {fieldsFor,since,validateField,journeyIssue,objectiveValidator,interactionIssue,intentIssue,failureFields} from './azweave.mjs'
import {parseSpec,validateComparison,prohibitionOps} from './architecture-spec.mjs'
import {trace,targetKey,operationEdges,endpoints,connectionPairs} from './traceability.mjs'
import {evaluateChecks,outcomeCounts,outcomes} from '../intelligence/fitness.mjs'
import {evaluateObservations} from '../intelligence/evidence.mjs'
import {policyCheckId} from '../intelligence/policy-packs.mjs'

export const contractPaths=Object.freeze(['architecture-model.json','decisions.json','implementation-brief.md','requirements.json','traceability.json','validation-report.json'])
export const draftWarning='> **DRAFT — for exploration only. This design has no approval in this contract.**'
const hash=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value)
const text=value=>typeof value==='string'&&value.trim().length>0
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value)
const same=(a,b)=>canonicalJson(a)===canonicalJson(b)
const exact=(value,keys,optional=[])=>object(value)&&keys.every(key=>Object.hasOwn(value,key))&&
  Object.keys(value).every(key=>keys.includes(key)||optional.includes(key))
function requireThat(ok,reason){
  if(!ok)throw Error(`Invalid implementation contract: ${reason}.`)
}
function readJson(text,name){
  // Native parser errors can include excerpts of the private input.
  try{return JSON.parse(text)}catch{throw Error(`Invalid implementation contract: invalid JSON in ${name}.`)}
}

// The index counts all drawn connections in the ordered pair, even those
// without semantic fields. Keep the engine ID as well as the stable target.
export function mappings({nodes,edges}){
  const seen=new Map()
  const components=nodes.map(({id})=>({id,target:{node:id}}))
  const connections=edges.map(({id,src,dst,direction})=>{
    if(direction==='<-')[src,dst]=[dst,src]
    const pair=JSON.stringify([src,dst]),index=seen.get(pair)??0
    seen.set(pair,index+1)
    return {id,target:{edge:{src,dst,index}}}
  })
  return {components,connections}
}

// A result must correspond to exactly one check or observation obligation.
// The package carries no evidence, so only generation can replay observations.
function verifyResults(spec,report,model,inventory,approved){
  const requirements=new Map(spec.requirements.map(r=>[r.id,r]))
  // A rehashed package can still contradict its own model. Replay comparisons
  // using the public fields and independently derive the observation targets.
  const replay=evaluateChecks(spec,model,inventory)
  if(approved)requireThat(!replay.diagnostics.length,'invalid model checks')
  const checks=new Map(replay.results.map(c=>[c.id,c]))
  const observations=new Map(evaluateObservations(spec,model).results.map(r=>[r.id,r]))
  const linked=new Set(spec.links.map(link=>link.requirement+'\n'+targetKey(link.target)))
  const applicable=new Set(),dated=new Set()
  for(const result of report.results){
    const {basis,id,requirement,outcome,target,gating}=result,r=requirements.get(requirement)
    requireThat(r&&outcomes.includes(outcome)&&gating===(r.priority==='mandatory'&&r.status==='agreed'),'invalid result')
    if(basis==='model'){
      const check=checks.get(id)
      requireThat(check&&['requirement','target','field','op','expected','observed','outcome'].every(key=>same(check[key],result[key])),'check result mismatch')
      // A prohibition has no link: a connection that is rightly absent has nothing to link to.
      if(approved&&!prohibitionOps.includes(result.op))requireThat(linked.has(requirement+'\n'+targetKey(target)),'unlinked check')
      checks.delete(id)
      if(outcome!=='not-applicable')applicable.add(requirement)
    }else if(basis==='observation'&&(r.verification??'review')==='review'){
      // Dated evidence for a review. The package carries no evidence, so the
      // result is optional: at most one for a requirement, with nothing compared.
      requireThat(id===requirement&&!dated.has(id)&&result.field==='evidence-expiry'&&result.op===null&&result.expected===null&&result.observed===null&&
        outcome!=='violated'&&(outcome==='not-applicable')===(r.status==='retired'),'invalid evidence result')
      dated.add(id)
    }else{
      const goal=observations.get(id)
      requireThat(basis==='observation'&&id===requirement&&goal&&same(target,goal.target)&&result.observed===null&&
        result.op===goal.op&&result.field==='recovery-time-ms'&&result.expected===goal.expected&&
        (outcome==='not-applicable')===(r.status==='retired')&&
        (goal.expected!==null||!['satisfied','violated'].includes(outcome)),'invalid observation')
      observations.delete(id)
    }
    if(approved&&gating)requireThat(outcome==='satisfied','unsatisfied mandatory verification')
  }
  requireThat(!checks.size&&!observations.size,'missing results')
  for(const basis of ['model','observation'])
    requireThat(same(report.counts[basis],outcomeCounts(report.results.filter(result=>result.basis===basis))),'invalid counts')
  return applicable
}

// Pack source text stays with the reviewer. Check the public pins and their
// correspondence to the exported constraints without reading external files.
function verifyPolicies(spec){
  const pins=new Map(spec.policies.map(pack=>[pack.id,pack]))
  const bound=new Map(spec.checks.filter(c=>c.id.includes(':')).map(c=>[c.id,c]))
  const used=new Set(),excluded=new Set()
  for(const item of [...spec.exclusions,...spec.policyBindings]){
    const pack=pins.get(item.pack),key=`${item.pack}:${item.rule}`
    requireThat(pack&&pack.digest===item.digest&&pack.version===item.version&&!excluded.has(key),'policy pin mismatch')
    used.add(item.pack)
    if(!Object.hasOwn(item,'target')){
      excluded.add(key)
      continue
    }
    const check=bound.get(policyCheckId(item))
    requireThat(check&&same(check.target,item.target)&&check.requirement===item.requirement,'policy binding mismatch')
    validateComparison(check,Object.keys(check.target)[0],[],()=>requireThat(false,'invalid policy constraint'))
    bound.delete(check.id)
  }
  requireThat(!bound.size&&used.size===spec.policies.length,'unbound policy')
}

// Imported packages have no source to compile. Keep the same versioned field
// sets as the compiler, including for goals a companion can reference. Invalid
// classifications and performance targets never enter the compiled model.
function verifyModelFields(model){
  requireThat(since(model.language,'0.1'),'unsupported model language')
  const {serviceFields,boundaryFields,edgeFields,goals}=fieldsFor(model.language)
  function check(items,fields,metadata=[]){
    for(const item of items)requireThat(object(item)&&Object.entries(item).every(([key,value])=>
      metadata.includes(key)||fields.includes(key)&&typeof value==='string'&&
      (!['data','latency','throughput','operation'].includes(key)||!validateField(key,value))),'invalid model field for language version')
  }
  check(model.services,serviceFields,['id','catalogId','resourceType'])
  check(model.boundaries,boundaryFields,['id'])
  check(model.connections,edgeFields,['src','dst','arrow'])
  for(const connection of model.connections)requireThat(!interactionIssue(connection),'invalid interaction or delivery')
  check([model.goals],goals)
}

// An imported decision or question must refer to the same directed call
// as the model, even when no requirement links to that record.
function verifyOperations(model,records,edges){
  if(model.connections.some(c=>c.interaction)){
    for(const {found,matched} of connectionPairs(edges,model.connections).values())
      requireThat(matched||!found.some(item=>item.connection.interaction),'unmatched interaction')
  }
  const named=model.connections.filter(c=>Object.hasOwn(c,'operation'))
  const calls=named.length?operationEdges(edges,model.connections):new Map()
  requireThat(calls.size===named.length&&named.every(c=>c.arrow==='->'||c.arrow==='<-'),
    'duplicate or unmatched operation')
  if(model.journeys!==undefined){
    const ids=new Set(),byOperation=new Map(named.map(c=>[c.operation,c]))
    const optional=since(model.language,'0.7')?failureFields:[]
    requireThat(since(model.language,'0.4')&&Array.isArray(model.journeys),'invalid journeys for language version')
    for(const journey of model.journeys){
      requireThat(exact(journey,['id','title','steps'],optional)&&!ids.has(journey.id)&&!journeyIssue(journey,byOperation),
        'invalid or duplicate journey')
      ids.add(journey.id)
    }
  }
  for(const {on} of [...records.decisions,...records.questions]){
    if(!object(on)||!Object.hasOwn(on,'operation'))continue
    const edge=calls.get(on.operation)
    requireThat(edge&&exact(on,['operation','src','dst'])&&same(endpoints(edge),[on.src,on.dst]),
      'invalid operation target')
  }
}

function verifyContents({manifest,model,records,spec,traceability,report,brief}){
  const approved=manifest.state==='approved'
  for(const key of ['state','asOf','designDigest','baselineDigest','toolVersion','catalogRevision'])
    requireThat(report[key]===manifest[key],`report disagrees with manifest ${key}`)
  requireThat(approved?brief.startsWith('# Approved implementation contract\n'):brief.startsWith(draftWarning+'\n'),'missing state in brief')
  for(const items of [model.nodes,model.edges,model.services,model.boundaries,records.decisions,records.questions,spec.requirements,spec.checks])
    requireThat(Array.isArray(items)&&items.every(item=>text(item?.id))&&new Set(items.map(item=>item.id)).size===items.length,'missing or duplicate IDs')
  for(const items of [model.connections,spec.policies,spec.policyBindings,spec.exclusions,spec.policyDigests,spec.blockingQuestions,
    traceability.links,traceability.unresolved,report.results,report.blockers,report.acceptances])
    requireThat(Array.isArray(items),'missing collection')
  requireThat(object(model.goals)&&same(spec.policyDigests,report.policyDigests)&&spec.policyDigests.every(hash)&&
    spec.policies.every(p=>text(p.id)&&text(p.version))&&same(spec.policyDigests,spec.policies.map(p=>p.digest).sort()),'invalid goals or policy digests')
  verifyModelFields(model)
  const ids=new Set(model.nodes.map(node=>node.id))
  requireThat(model.edges.every(e=>ids.has(e.src)&&ids.has(e.dst)&&['->','<-','<->','--'].includes(e.direction)),'invalid edge')
  const mapped=mappings(model)
  requireThat(same(mapped.components,traceability.components)&&same(mapped.connections,traceability.connections),'ID mapping mismatch')
  const edges=model.edges.map(edge=>({...edge,srcArrow:edge.direction.includes('<')?'triangle':'none',dstArrow:edge.direction.includes('>')?'triangle':'none'}))
  verifyOperations(model,records,edges)
  for(const [key,required,optional] of [
    ['assets',['id','title','classification'],['retention']],
    ['assumptions',['id','title','status','decisions'],['owner','due']]
  ]){
    if(model[key]!==undefined)requireThat(since(model.language,'0.7')&&Array.isArray(model[key])&&
      model[key].every(item=>exact(item,required,optional)),`invalid ${key} for language version`)
  }
  if(since(model.language,'0.7')){
    const issue=intentIssue({...model,decisions:records.decisions})
    requireThat(!issue,'invalid asset, permission, failure or assumption')
    for(const {principal,scope} of model.connections)
      if(principal)requireThat(ids.has(principal)&&ids.has(scope),'unmatched permission target')
  }
  if(model.objectives!==undefined){
    requireThat(since(model.language,'0.5')&&Array.isArray(model.objectives),'invalid objectives for language version')
    const issue=objectiveValidator(model)
    for(const objective of model.objectives){
      requireThat(exact(objective,['id','on','latency','percentile','window'])&&!issue(objective)&&
        (!objective.on.service||ids.has(objective.on.service)),'invalid or duplicate objective')
    }
  }
  const declared={...records,connections:model.connections,services:model.services,requirements:model.goals,objectives:model.objectives}
  const parsed=parseSpec({schemaVersion:1,requirements:spec.requirements,links:traceability.links,blockingQuestions:spec.blockingQuestions,
    checks:spec.checks.filter(c=>!c.id.includes(':')),policyBindings:spec.policyBindings,exclusions:spec.exclusions},declared)
  // A draft lists broken references apart from the resolved links.
  if(!approved&&traceability.unresolved.length)parsed.diagnostics=parsed.diagnostics.filter(d=>d.code!=='missing-link')
  requireThat(!parsed.diagnostics.length&&same(parsed.requirements,spec.requirements),'invalid requirements')
  verifyPolicies(spec)
  const inventory={shapes:model.nodes,edges}
  const index=trace(parsed,inventory,declared)
  requireThat(!index.diagnostics.length&&same(index.coverage,traceability.coverage),'invalid links or coverage')
  const applicable=verifyResults({...parsed,checks:spec.checks},report,declared,inventory,approved)
  if(!approved)return requireThat(!report.acceptances.length,'draft with review acceptances')
  const answered=new Set(records.questions.filter(q=>q.status==='answered').map(q=>q.id))
  requireThat(spec.blockingQuestions.every(id=>answered.has(id)),'unanswered blocking question')
  const mandatory=spec.requirements.filter(r=>r.priority==='mandatory'&&r.status==='agreed')
  requireThat(mandatory.length&&!index.coverage.untraced.length&&!traceability.unresolved.length&&!report.blockers.length,'blocked approval')
  const needed=mandatory.filter(r=>r.verification==='review').map(r=>({requirement:r.id,criterion:r.acceptance}))
  requireThat(same(needed,report.acceptances),'missing or unexpected acceptances')
  requireThat(mandatory.every(r=>r.verification!=='model'||applicable.has(r.id)),'missing mandatory model check')
}

// Throws on any mismatch. An independently supplied digest pins the package;
// without it, integrity checks alone cannot authenticate a publisher.
export function verifyContract(value,{expectedDigest,baselineDigest}={}){
  const envelope=typeof value==='string'?readJson(value.replace(/^\uFEFF/,''),'package'):value
  requireThat(exact(envelope,['manifest','entries']),'expected manifest and entries')
  const {manifest,entries}=envelope
  requireThat(exact(manifest,['contractVersion','state','designDigest','baselineDigest','toolVersion','catalogRevision','asOf','files'])&&
    manifest.contractVersion===1&&hash(manifest.designDigest)&&text(manifest.toolVersion)&&text(manifest.catalogRevision)&&
    (manifest.state==='draft'?manifest.baselineDigest===null:manifest.state==='approved'&&hash(manifest.baselineDigest))&&
    utcTime(manifest.asOf,'asOf')===manifest.asOf,'invalid manifest')
  requireThat(Array.isArray(entries)&&entries.length===contractPaths.length+1&&Array.isArray(manifest.files)&&manifest.files.length===contractPaths.length,'unexpected files')
  const last=entries.at(-1)
  requireThat(exact(last,['path','text'])&&last.path==='manifest.json'&&last.text===canonicalJson(manifest),'manifest entry mismatch')
  const contractDigest=sha256(last.text)
  if(expectedDigest!==undefined)requireThat(expectedDigest===contractDigest,'contract digest mismatch')
  if(baselineDigest!==undefined)requireThat(hash(baselineDigest)&&baselineDigest===manifest.baselineDigest,'baseline digest mismatch')
  for(const [i,path] of contractPaths.entries()){
    const entry=entries[i],file=manifest.files[i]
    requireThat(exact(entry,['path','text'])&&exact(file,['path','sha256'])&&entry.path===path&&file.path===path&&
      text(entry.text)&&entry.text.isWellFormed()&&file.sha256===sha256(entry.text),`entry or hash mismatch for ${path}`)
  }
  const [model,records,brief,spec,traceability,report]=contractPaths.map((path,i)=>{
    const {text}=entries[i]
    if(path.endsWith('.md'))return text
    const data=readJson(text,path)
    requireThat(object(data)&&canonicalJson(data)===text,`invalid JSON entry ${path}`)
    return data
  })
  const result={contractDigest,manifest:JSON.parse(last.text),model,records,brief,spec,traceability,report}
  verifyContents(result)
  return result
}
