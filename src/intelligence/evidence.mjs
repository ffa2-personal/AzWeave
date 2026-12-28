// Evidence: measurements a user supplies for acceptance criteria that a
// declared design cannot establish, such as a tested recovery time, the dated
// records a user supplies for a requirement verified by review, such as a
// report that is valid until a date, and the report envelope that carries
// model and observation results side by side
// (docs/specs/SDA-05-evidence.md). Pure and deterministic: callers supply the
// bundle and the evaluation time, and nothing here reads the clock, a path or
// the network. method and sourceRef are text that is never opened, resolved or
// turned into a link. An observation says what someone reported for one design
// digest. AzWeave does not take the measurement and cannot attest it.
import pkg from '../../package.json' with {type:'json'}
import {canonicalJson,byCodePoint,digest,designDigest,utcTime} from '../core/digest.mjs'
import {observedGoals} from '../core/architecture-spec.mjs'
import {durationSeconds} from '../core/azweave.mjs'
import {evaluateChecks,outcomes,outcomeCounts,checksText} from './fitness.mjs'
import {resolvePolicies} from './policy-packs.mjs'

export const evidenceSchemaVersion=1,reportVersion=1
export const maxEvidenceSource=4*1024*1024
const maxRecords=10_000
const sections=['schemaVersion','records']
const fields=['id','requirement','designDigest','method','sourceRef','capturedAt','expiresAt','measuredMs']
const required=fields.filter(field=>field!=='expiresAt'),ids=['id','requirement'],times=['capturedAt','expiresAt']
// A record without measuredMs is dated evidence for a requirement verified by review. Its dates are optional.
const dated=required.filter(field=>field!=='capturedAt'&&field!=='measuredMs')
const reviewed=requirement=>(requirement.verification??'review')==='review'
// The field a result reads: the measurement of an observation, or the expiry of dated evidence for a review.
export const datedField='expiresAt'
// How an evidence record stands in a result. Only `selected` supplies the measurement.
export const evidenceStates=['selected','expired','tied','superseded','mismatched']
const idPattern=/^[a-z0-9]+(?:-[a-z0-9]+)*$/

const isMap=value=>value!==null&&typeof value==='object'&&!Array.isArray(value)
const isText=value=>typeof value==='string'&&!!value.trim()
const isDigest=value=>typeof value==='string'&&/^[0-9a-f]{64}$/.test(value)
const pointerOf=path=>path.map(part=>'/'+String(part).replaceAll('~','~0').replaceAll('/','~1')).join('')
const byId=(a,b)=>a.id<b.id?-1:a.id>b.id?1:0
const gates=record=>record?.status==='agreed'&&record.priority==='mandatory'
// No time is a value of its own: nothing is evaluated, and the clock is never read instead.
const timeOf=value=>value==null||value===''?null:utcTime(value,'asOf')

// `json` is the evidence bundle as text or as a parsed value:
//   {schemaVersion: 1, records: [{id, requirement, designDigest, method,
//     sourceRef, capturedAt, expiresAt?, measuredMs}]}
// A record without measuredMs is dated evidence for a requirement verified by
// review: {id, requirement, designDigest, method, sourceRef, capturedAt?,
// expiresAt?}. It carries no measurement, and a measurement is never read for
// a review. `asOf` is the UTC time of the evaluation: a record captured after
// it is rejected. `spec` is the parseSpec result the bundle is read against:
// a record with a measurement must name a requirement of it that is verified
// by observation, and one without must name a requirement verified by review.
// Both are optional, for reading a bundle before either is known. Returns the
// records that passed validation, times in one spelling, and one diagnostic per
// problem as {code, pointer, message} with an RFC 6901 pointer. Any diagnostic
// means the bundle must not be evaluated. A record repeated word for word is
// read once, as when two bundles are joined; the same ID with other content is
// a conflict.
export function parseEvidence(json,{asOf,spec}={}){
  const diagnostics=[],records=[],now=timeOf(asOf)
  const report=(code,path,message)=>{diagnostics.push({code,pointer:pointerOf(path),message})}
  const result=()=>({records,diagnostics})
  let bundle=json
  if(typeof json==='string'){
    if(json.length>maxEvidenceSource){
      report('too-large',[],'The evidence bundle is too large.')
      return result()
    }
    try{bundle=JSON.parse(json.replace(/^﻿/,''))}catch{
      // JSON.parse errors can quote private content from the input.
      report('invalid-json',[],'The evidence bundle is not valid JSON.')
      return result()
    }
  }
  if(!isMap(bundle)){
    report('invalid-evidence',[],'Use a JSON object with schemaVersion and records.')
    return result()
  }
  if(!Object.hasOwn(bundle,'schemaVersion')||bundle.schemaVersion!==evidenceSchemaVersion){
    report('unsupported-version',['schemaVersion'],`Use "schemaVersion": ${evidenceSchemaVersion}. No other version can be read.`)
    return result()
  }
  for(const key of Object.keys(bundle))
    if(!sections.includes(key))report('unknown-key',[key],`Unknown key "${key}". Use ${sections.join(' and ')}.`)
  const items=Object.hasOwn(bundle,'records')?bundle.records:undefined
  if(!Array.isArray(items)||items.length>maxRecords){
    if(Array.isArray(items))report('too-large',['records'],`Keep at most ${maxRecords} records.`)
    else report(items===undefined?'missing-field':'invalid-field',['records'],'records: provide an array, even when it is empty.')
    return result()
  }
  const known=spec&&!spec.diagnostics?.length?new Map((spec.requirements??[]).map(requirement=>[requirement.id,requirement])):null
  const seen=new Map()
  items.forEach((item,index)=>{
    const at=['records',index],before=diagnostics.length
    const bad=(field,message,code='invalid-field')=>report(code,[...at,field],`${field}: ${message}`)
    if(!isMap(item))return report('invalid-record',at,`Use an object with ${required.join(', ')}.`)
    for(const key of Object.keys(item))
      if(!fields.includes(key))report('unknown-key',[...at,key],`Unknown key "${key}". Use ${fields.join(', ')}.`)
    // Without a measurement the record is dated evidence for a review, unless
    // the companion says its requirement is verified another way.
    const named=typeof item.requirement==='string'&&idPattern.test(item.requirement)?known?.get(item.requirement):undefined
    const unmeasured=!Object.hasOwn(item,'measuredMs')&&(!known||(typeof item.requirement==='string'&&idPattern.test(item.requirement)&&(!named||reviewed(named))))
    const record={},needed=unmeasured?dated:required
    for(const field of fields){
      if(!Object.hasOwn(item,field)){
        if(needed.includes(field))bad(field,'required.','missing-field')
        continue
      }
      const value=record[field]=item[field]
      if(ids.includes(field)){
        if(typeof value!=='string'||!idPattern.test(value))bad(field,`use lowercase letters and digits separated by single hyphens, e.g. ${field==='id'?'restore-test-1':'restore-time'}.`)
      }else if(field==='designDigest'){
        if(!isDigest(value))bad(field,'use the design digest the measurement was taken for: 64 lowercase hexadecimal characters.')
      }else if(field==='measuredMs'){
        if(!Number.isSafeInteger(value)||value<0)bad(field,'use a whole number of milliseconds, 0 or more, e.g. 1800000 for 30 minutes.')
      }else if(times.includes(field)){
        try{record[field]=utcTime(value,field)}catch{bad(field,'use a UTC time such as 2026-12-18T09:30:00Z.')}
      }else if(!isText(value))bad(field,'provide text that is not blank.')
    }
    if(diagnostics.length>before)return
    const {id,requirement,capturedAt,expiresAt}=record
    if(expiresAt!==undefined&&capturedAt!==undefined&&expiresAt<=capturedAt)bad('expiresAt','use a time after capturedAt, or leave it out.')
    if(now!==null&&capturedAt!==undefined&&capturedAt>now)
      bad('capturedAt',`${capturedAt} is after the evaluation time ${now}. ${unmeasured?'A record':'A measurement'} cannot be newer than the evaluation that reads it.`,'future-timestamp')
    if(known&&!named)bad('requirement',`no requirement "${requirement}" in the companion. Use the id of a requirement that is verified by ${unmeasured?'review, or add measuredMs for one verified by observation':'observation'}.`,'unknown-requirement')
    else if(named&&!unmeasured&&named.verification!=='observation')
      bad('requirement',`requirement "${requirement}" is verified by ${named.verification??'review'}, so no measurement is read for it. Set its verification to observation in the companion, or remove this record.${
        reviewed(named)?' To record dated evidence for the review instead, leave measuredMs out.':''}`,'not-observed')
    const text=canonicalJson(record),first=seen.get(id)
    if(first&&first.text!==text)bad('id',`"${id}" is already used at ${pointerOf(['records',first.index])} with other content. Give each record its own ID.`,'duplicate-id')
    if(first||diagnostics.length>before)return
    seen.set(id,{index,text})
    records.push(record)
  })
  return result()
}

// The observations of a companion: one result for each requirement verified by
// observation, sorted by ID, in the shape of a check result (fitness.mjs) with
// `evidenceRefs`. `spec` is the result of parseSpec, `model` the compiled model
// and `evidence` the bundle as text or a value, or nothing when none was
// supplied. `designDigest` identifies the design being evaluated and `asOf` is
// the UTC time of the evaluation. Both come from the caller. Without `asOf`
// no record is evaluated.
//
// The measurement is compared with the recovery-time goal the requirement
// references: at most the goal is satisfied, one millisecond more is violated.
// Only records for this design digest apply, and the newest by capturedAt is
// selected. Records captured at the same time count as one observation when
// they agree on the measurement, and give unknown when they do not. At or after
// its expiresAt a record is expired, and an expired, tied or mismatched record
// never establishes satisfaction: the outcome is unknown, with the reason. Every
// record that names the requirement stays listed in `evidenceRefs` as
// {id, digest, capturedAt, expiresAt, measuredMs, state, reason}; method and
// sourceRef are left out, so a report holds no text of the evidence.
//
// A requirement verified by review has a result only when a record names it:
// dated evidence, with no measurement and nothing compared (`field` is
// expiresAt, and op, expected and observed are null). The same rules select
// the record: the newest for this design digest, by capturedAt, a record
// without one counting as the oldest. While that record has not expired the
// result is satisfied, which says the evidence is current and never that the
// requirement is met: the reviewer still accepts the criterion. Expired, or
// recorded for another design, it is unknown. A record without expiresAt never
// expires, and a review requirement that no record names has no result at all.
//
// Returns {asOf, results, diagnostics, records, evidenceDigests}. `diagnostics`
// are those of parseEvidence, with pointers into the bundle; with any, nothing
// in the bundle is evaluated. `evidenceDigests` are the digests of the records
// read. `asOf` is null when nothing was observed.
export function evaluateObservations(spec,model,evidence,{designDigest:design=null,asOf}={}){
  const now=timeOf(asOf)
  if(!spec||spec.diagnostics?.length)
    return {asOf:null,results:[],diagnostics:[{code:'invalid-spec',pointer:'',message:'Correct the companion before evaluating evidence. No observation was evaluated.'}],records:[],evidenceDigests:[]}
  const read=evidence==null?null:parseEvidence(evidence,{asOf:now,spec}),usable=!!read&&!read.diagnostics.length
  const records=usable?read.records:[],goals=isMap(model?.requirements)?model.requirements:{}
  const byRequirement=new Map(),hashes=new Map()
  for(const entry of records){
    if(!byRequirement.has(entry.requirement))byRequirement.set(entry.requirement,[])
    byRequirement.get(entry.requirement).push(entry)
    hashes.set(entry.id,digest(entry))
  }
  const names=entries=>entries.map(entry=>entry.id).join(', ')
  // How the records that name a requirement stand for this design at this time, newest first.
  const standing=(id,own)=>{
    own.sort((a,b)=>byCodePoint(b.capturedAt??'',a.capturedAt??'')||byCodePoint(a.id,b.id))
    const newest=own.filter(entry=>entry.designDigest===design).filter((entry,i,current)=>entry.capturedAt===current[0].capturedAt)
    const tied=new Set(newest.map(entry=>entry.measuredMs)).size>1,live=tied?[]:newest.filter(entry=>!entry.expiresAt||now<entry.expiresAt)
    // Keep each reason bounded even if thousands of records share one capture time.
    const latest=newest.length===1?newest[0].id:`${newest.length} records`
    const evidenceRefs=own.map(entry=>{
      const [state,reason]=entry.designDigest!==design?['mismatched',`The design changed since this evidence was recorded: it names design digest ${entry.designDigest}, and the design evaluated here is ${design}. Nothing says the evidence is wrong. Take or record it again for this design.`]:
        entry.capturedAt!==newest[0].capturedAt?['superseded',entry.capturedAt?`Superseded by ${latest}, captured later for this design.`:
          `Superseded by ${latest}, which gives a capture time for this design. A record without capturedAt counts as the oldest: add capturedAt if this one is newer.`]:
        tied?['tied','Measurements taken at this time disagree.']:
        !entry.expiresAt||now<entry.expiresAt?['selected',null]:['expired',`Expired at ${entry.expiresAt}, which is not after the evaluation time ${now}.`]
      return {id:entry.id,digest:hashes.get(entry.id),capturedAt:entry.capturedAt??null,expiresAt:entry.expiresAt??null,measuredMs:entry.measuredMs??null,state,reason}
    })
    const reason=!newest.length?`The design changed since the evidence for requirement ${id} was recorded: ${own.length>1?`${own.length} records name`:`record ${own[0].id} names`} another design digest. Nothing says the evidence is wrong, but it counts only for the design it names. Take or record it again for this design.`:
      tied?`Evidence ${names(newest)} was captured at the same time, ${newest[0].capturedAt}, with different measurements, so none is taken.`:null
    return {newest,live,evidenceRefs,reason}
  }
  const results=(spec.requirements??[]).filter(record=>record.verification==='observation'||(reviewed(record)&&byRequirement.has(record.id))).map(record=>{
    if(record.verification!=='observation'){
      // Dated evidence for a review: nothing is measured, and only its design and its expiry are read.
      const {id,goalRef}=record
      const result={id,requirement:id,basis:'observation',outcome:'unknown',gating:gates(record),target:{goal:goalRef??null},field:datedField,op:null,expected:null,observed:null,pointer:null,reason:null,evidenceRefs:[]}
      const end=(outcome,reason=null)=>Object.assign(result,{outcome,reason})
      if(record.status==='retired')return end('not-applicable',`Requirement ${id} is retired.`)
      if(now===null)return end('unknown','No evaluation time (asOf) was supplied, so the evidence was not evaluated. The clock is never read.')
      if(!design)return end('unknown','No design was evaluated, so there is no design digest for the evidence to match.')
      const {newest,live,evidenceRefs,reason}=standing(id,byRequirement.get(id))
      result.evidenceRefs=evidenceRefs
      if(reason)return end('unknown',reason)
      if(!live.length)return end('unknown',`The newest evidence for requirement ${id}, ${names(newest)}, expired at ${newest.map(entry=>entry.expiresAt).sort().at(-1)}. Expired evidence cannot support the review of this requirement.`)
      return end('satisfied')
    }
    const {id,goalRef}=record,value=observedGoals.includes(goalRef)&&Object.hasOwn(goals,goalRef)?goals[goalRef]:undefined
    // The goal as the source declares it, in milliseconds. One that is not a whole number of them is not compared.
    const seconds=durationSeconds(value,goalRef),limit=seconds===null?NaN:Math.round(seconds*1000)
    const expected=Number.isSafeInteger(limit)&&Math.abs(limit-seconds*1000)<1e-6?limit:null
    const result={id,requirement:id,basis:'observation',outcome:'unknown',gating:gates(record),target:{goal:goalRef??null},field:'measuredMs',op:'lte',expected,observed:null,
      pointer:value===undefined?null:pointerOf(['requirements',goalRef]),reason:null,evidenceRefs:[]}
    const end=(outcome,reason=null)=>Object.assign(result,{outcome,reason})
    if(record.status==='retired')return end('not-applicable',`Requirement ${id} is retired.`)
    if(value===undefined)return end('unknown',`Requirement ${id} references no ${observedGoals.join(' or ')} goal of the architecture source, so there is nothing to compare a measurement with.`)
    if(!read)return end('unknown',`No evidence was supplied for requirement ${id}.`)
    if(!usable)return end('unknown','The evidence bundle has problems, so no record in it was evaluated.')
    const own=byRequirement.get(id)??[]
    if(!own.length)return end('unknown',`No evidence record names requirement ${id}.`)
    if(now===null)return end('unknown','No evaluation time (asOf) was supplied, so the evidence was not evaluated. The clock is never read.')
    if(!design)return end('unknown','No design was evaluated, so there is no design digest for the evidence to match.')
    const {newest,live,evidenceRefs,reason}=standing(id,own)
    result.evidenceRefs=evidenceRefs
    if(reason)return end('unknown',reason)
    if(!live.length)return end('unknown',`The newest evidence for requirement ${id}, ${names(newest)}, expired at ${newest.map(entry=>entry.expiresAt).sort().at(-1)}. Expired evidence cannot establish that the goal is met.`)
    if(expected===null)return end('unknown',`Goal ${goalRef} is "${value}", which is not a duration in whole milliseconds, so the measurement is not compared.`)
    result.observed=live[0].measuredMs
    return result.observed<=expected?end('satisfied'):end('violated',`Evidence ${names(live)} reports ${result.observed} ms, more than the ${goalRef} goal of ${value} (${expected} ms).`)
  })
  const diagnostics=read?.diagnostics??[]
  return {asOf:results.length||diagnostics.length?now:null,results:results.sort(byId),diagnostics,records,evidenceDigests:[...new Set(hashes.values())].sort()}
}

// The report envelope the editor, MCP and baselines share:
//   {reportVersion, designDigest, toolVersion, catalogRevision, policyDigests,
//    asOf, results, diagnostics, counts}
// `checks` is an evaluateChecks result and `observations` an
// evaluateObservations result; either may be absent. `results` holds the model
// results, then the observation results, each sorted by ID and each with every
// key of the common shape: {id, requirement, basis, outcome, gating, target,
// field, op, expected, observed, pointer, reason, evidenceRefs}, a missing
// value being null. `counts` keeps the two bases apart, {model, observation},
// because a satisfied check and a satisfied observation establish different
// things and are never added together. Each diagnostic names the `input` its
// pointer is in: companion or evidence. `diagnostics` are those of a companion
// that could not be evaluated at all. `asOf` is the time the observations were
// evaluated at, or null without one. The result is canonical: the same inputs
// give the same bytes, whatever order the evidence records were in.
export function reportEnvelope({designDigest:design=null,catalogRevision=null,policyDigests=[],resolution,checks,observations,diagnostics=[]}={}){
  const from=(input,items)=>(items??[]).map(({code,pointer,message})=>({input:input==='companion'&&/^\/policies(\/|$)/.test(pointer)?'policies':input,code,pointer,message}))
  const {packs,conflicts,exclusions}=resolution??{}
  const model=(checks?.results??[]).map(result=>({...result,evidenceRefs:[]})),observed=observations?.results??[]
  return JSON.parse(canonicalJson({reportVersion,designDigest:design,toolVersion:pkg.version,catalogRevision,policyDigests:[...new Set(policyDigests)].sort(),asOf:observations?.asOf??null,
    // Without a pack the report gains `conflicts` only when the companion's own checks disagree.
    ...(!diagnostics.length&&(packs?.length?{packs,conflicts,exclusions}:conflicts?.length?{conflicts}:null)),
    results:[...model,...observed],diagnostics:[...from('companion',diagnostics),...from('companion',checks?.diagnostics),...from('evidence',observations?.diagnostics)],
    counts:{model:counted(model),observation:counted(observed)}}))
}
// A supplied result with an outcome outside the four is counted as unknown, never as a pass.
const counted=results=>outcomeCounts(results.map(({outcome})=>({outcome:outcomes.includes(outcome)?outcome:'unknown'})))

// One evaluation of a companion for the editor and MCP: its checks against the
// model, its observations against the supplied evidence, and the envelope of
// both. `spec`, `model` and `inventory` are as for evaluateChecks. Returns
// {resolution, designDigest, checks, observations, report}. A companion that did not read
// cleanly has no design digest and no results; its diagnostics are the report's.
// Before anything is drawn there is no design digest either, and no evidence
// can match.
export function architectureReport(parsed,model,inventory,{evidence,asOf,policies=[]}={}){
  const catalogRevision=model?.catalog??null
  const resolution=resolvePolicies(parsed,policies),{spec,policyDigests,diagnostics}=resolution
  if(diagnostics.length)
    return {resolution,designDigest:null,checks:null,observations:null,report:reportEnvelope({catalogRevision,diagnostics})}
  const design=model?designDigest({model,inventory,companion:spec,policyDigests}):null
  const checks=evaluateChecks(spec,model,inventory),observations=evaluateObservations(spec,model,evidence,{designDigest:design,asOf})
  return {resolution,designDigest:design,checks,observations,report:reportEnvelope({designDigest:design,catalogRevision,policyDigests,resolution,checks,observations})}
}

// No observations means no claim, like no checks.
export const observationsText=results=>results.length?checksText(results):'No observations'
// What the observations of an evaluation do and do not establish, to follow fitnessScope.
// Dated evidence for a review is described apart: nothing was measured for it.
export function observationScope(results,asOf){
  const measured=(results??[]).filter(result=>result.field!==datedField),records=(results??[]).length-measured.length
  const count=measured.length,compared=measured.filter(result=>result.observed!=null).length
  const reviews=records?` Dated evidence: ${records} ${records>1?'requirements':'requirement'} verified by review ${records>1?'were':'was'} read against ${records>1?'records':'a record'} the user supplied${asOf?` as of ${asOf}`:''}. `+
    'AzWeave did not open or attest a record: it counts only for the design digest it names and until it expires, current evidence never replaces the reviewer\'s acceptance, and unknown is not a pass.':''
  if(!count)return reviews
  if(!compared)
    return ' Observations: no user-supplied measurement could be compared. See each outcome and reason. Unknown is not a pass.'+reviews
  const description=compared<count?`${compared} of ${count} requirements ${compared===1?'was':'were'} compared`:
    `${count} ${count>1?'requirements are':'requirement is'} verified by observation, compared`
  return ` Observations: ${description} ${asOf?`as of ${asOf} `:''}with measurements the user supplied. `+
    'AzWeave did not take, fetch or attest them: a reference is text that was never opened, a measurement counts only for the design digest it names and until it expires, and unknown is not a pass.'+reviews
}
