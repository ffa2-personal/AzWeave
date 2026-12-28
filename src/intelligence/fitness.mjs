// Fitness checks: the explicit field comparisons of a companion, evaluated
// against the compiled model (docs/specs/SDA-04-fitness-functions.md). Pure and
// deterministic. A result says what the design declares, never what is
// deployed, and decisions, questions and Review guidance never change one.
import {trace,targetKey,describe} from '../core/traceability.mjs'
import {checkOps,checkable,vocabulary} from '../core/architecture-spec.mjs'
import {regionName} from './regions.mjs'
import {policyCheckId} from './policy-packs.mjs'

export const outcomes=['satisfied','violated','unknown','not-applicable']
const byId=(a,b)=>a.id<b.id?-1:a.id>b.id?1:0
const gates=record=>record?.status==='agreed'&&record.priority==='mandatory'

// `spec` is the result of parseSpec, `model` the compiled model and `inventory`
// the rendered {shapes, edges} of the base view, as trace() takes them. An
// inventory of a layer, scenario or step names it in `board`, as text or as
// {kind, name}, and then no check can pass: the model describes the base view
// only. Targets resolve through trace() and the link each check shares with
// its requirement. Returns one result per check, sorted by ID, and one
// diagnostic per structural error, such as a target that is gone. `gating` is
// true for an agreed mandatory requirement; others are evaluated for
// information. `observed` is the declared value and `pointer` its place in the
// model, or the record that lacks it. unknown is never a pass: it means the
// model could not answer, with the reason.
export function evaluateChecks(spec,model,inventory){
  const diagnostics=[]
  const report=(code,pointer,message)=>{diagnostics.push({code,pointer,message})}
  if(!spec||spec.diagnostics?.length){
    report('invalid-spec','','Correct the companion before evaluating it. No check was evaluated.')
    return {results:[],diagnostics}
  }
  const index=trace(spec,inventory,model),links=new Map(),board=inventory?.board
  // The first link of a pair is the one trace() resolved; a repeat is a duplicate.
  for(const link of index.links){
    const pair=link.requirement+'\n'+link.key
    if(!links.has(pair))links.set(pair,link)
  }
  const messages=new Map(index.diagnostics.map(({pointer,message})=>[pointer,message]))
  const records=new Map((spec.requirements??[]).map(record=>[record.id,record]))
  const bindings=new Map((spec.policyBindings??[]).map((binding,index)=>[policyCheckId(binding),`/policyBindings/${index}`]))
  const results=(spec.checks??[]).map(({id,requirement,target,field,op,expected},position)=>{
    const at=bindings.get(id)??`/checks/${position}`
    const record=records.get(requirement),[kind,value]=Object.entries(target)[0]
    const result={id,requirement,basis:'model',outcome:'unknown',gating:gates(record),target,field,op,expected,observed:null,pointer:null,reason:null}
    const end=(outcome,reason=null)=>Object.assign(result,{outcome,reason})
    // Report a structural error at the check and keep it from passing.
    const broken=(code,pointer,message,reason=message)=>{
      report(code,at+pointer,message)
      return end('unknown',reason)
    }
    if(!record)return broken('unknown-requirement','/requirement',`No requirement "${requirement}" in the companion.`)
    if(record.status==='retired')return end('not-applicable',`Requirement ${requirement} is retired.`)
    // A hand-built check gets the validation parseSpec makes.
    if(!checkOps.includes(op)||!Object.hasOwn(checkable,kind)||!checkable[kind].includes(field))
      return broken('unsupported-check','',`Check ${id} is not supported. Compare ${checkable.node.join(', ')} on a node or ${checkable.edge.join(', ')} on a connection, with ${checkOps.join(' or ')}.`)
    const link=links.get(requirement+'\n'+targetKey(target)),what=describe(target)
    if(!link)return broken('missing-link','',`Check ${id} has no link from requirement ${requirement} to ${what}. Add one to links.`)
    if(!link.resolved){
      const message=messages.get(link.pointer+'/target')??`${what} could not be resolved.`
      return broken(link.problem,'/target',message,'Broken reference. '+message)
    }
    if(board!=null)return end('unknown',`Checks read the base diagram only. The board ${typeof board==='string'?board:[board.kind,board.name].filter(Boolean).join(' ')} has no model of its own and cannot inherit a base result.`)
    let holder
    if(kind==='edge'){
      // Never pick one of several parallel connections when the pairing is not settled.
      if(link.connection==null)
        return end('unknown',`The connections drawn from ${value.src} to ${value.dst} cannot be paired one to one with those declared in the model, so no ${field} is read. Declare each with its own -> statement.`)
      holder=`/connections/${link.connection}`
      result.observed=model?.connections?.[link.connection]?.[field]
    }else{
      const found=(model?.services??[]).findIndex(service=>service.id===value)
      if(found<0)return end('unknown',`${what} is not declared as a service in the model, so it has no ${field} to read.`)
      holder=`/services/${found}`
      result.observed=model.services[found][field]
    }
    const {observed}=result
    if(typeof observed!=='string'||!observed.trim()){
      Object.assign(result,{observed:null,pointer:holder})
      return end('unknown',`${what} declares no ${field}.`)
    }
    result.pointer=`${holder}/${field}`
    if(Object.hasOwn(vocabulary,field)&&!vocabulary[field].includes(observed)){
      const region=field==='region'&&regionName(observed)
      return end('unknown',`${what} declares ${field} "${observed}", which is not a recognized value, so it is not compared.${region?` Write it as ${region}.`:''}`)
    }
    const values=op==='eq'?[expected]:expected
    return values.includes(observed)?end('satisfied'):end('violated',`${what} declares ${field} ${observed}, not ${values.length>1?'one of ':''}${values.join(', ')}.`)
  })
  return {results:results.sort(byId),diagnostics}
}

// The check report a baseline records (src/core/baseline.mjs), evaluated here
// so that the editor and MCP never take one from a caller. Nothing when the
// companion declares no checks or did not read cleanly: no checks, no claim.
export const checkReport=(spec,model,inventory)=>spec?.checks?.length&&!spec.diagnostics?.length?evaluateChecks(spec,model,inventory):undefined

// How each requirement stands, in companion order, from the results above:
//   not-applicable  the requirement is retired
//   missing-check   verification is model and no check names the requirement
//   not-checked     verification is review and no check names it
//   violated        at least one of its checks is violated
//   unknown         none is violated and at least one is unknown
//   satisfied       every check of it is satisfied
// `blocking` is true when an agreed mandatory requirement is violated, unknown
// or missing its check. A satisfied review requirement still needs a reviewer.
// `results` may also hold the observation results of evidence.mjs. A
// requirement verified by observation stands on its observation, and a check
// never replaces one:
//   missing-evidence  no evidence record was evaluated for the requirement
//   violated          the measurement misses the goal, or a check is violated
//   unknown           the evidence is expired, tied or for another design, or a check is unknown
//   satisfied         current evidence meets the goal and every check is satisfied
// Missing evidence blocks an agreed mandatory requirement too. `checks` lists
// model results only.
// A requirement verified by review may have dated evidence (evidence.mjs), and
// then it stands on that as well as on its checks:
//   unknown           the evidence is expired or for another design, or a check is unknown
//   satisfied         the evidence is current and every check, if any, is satisfied
// Current evidence never replaces the reviewer, and a review requirement that
// no evidence record names stands exactly as above.
export function verificationSummary(spec,results){
  if(!spec||spec.diagnostics?.length)return []
  return (spec.requirements??[]).map(record=>{
    const {id,verification='review'}=record,all=results.filter(result=>result.requirement===id),gating=gates(record)
    const own=all.filter(result=>result.basis!=='observation'),seen=verification==='observation'?all.find(result=>result.basis==='observation'):undefined
    // Dated evidence that a record supplies for a review.
    const dated=verification==='review'?all.find(result=>result.basis==='observation'):undefined
    const current=dated?.outcome==='satisfied'&&`User-supplied evidence ${dated.evidenceRefs.filter(ref=>ref.state==='selected').map(ref=>ref.id).join(', ')} is current for this design. AzWeave did not open or attest it.`
    const named=outcome=>own.filter(result=>result.outcome===outcome).map(result=>result.id)
    const violated=named('violated'),unknown=named('unknown'),refs=seen?.evidenceRefs??[]
    const [status,reason]=record.status==='retired'?['not-applicable',`Requirement ${id} is retired.`]:
      violated.length?['violated',`Violated: ${violated.join(', ')}.`]:
      verification==='observation'?
        seen?.outcome==='violated'?['violated',seen.reason]:
        !refs.length?['missing-evidence',`${seen?.reason??`No evidence was evaluated for requirement ${id}.`} It is verified by observation, which a check does not replace.`]:
        seen.outcome!=='satisfied'?['unknown',`${seen.reason} An unknown result is not a pass.`]:
        unknown.length?['unknown',`Unknown: ${unknown.join(', ')}. An unknown result is not a pass.`]:
        ['satisfied',`User-supplied evidence ${refs.filter(ref=>ref.state==='selected').map(ref=>ref.id).join(', ')} meets the goal. AzWeave did not take, fetch or attest the measurement.`]:
      dated&&!['satisfied','not-applicable'].includes(dated.outcome)?['unknown',`${dated.reason} An unknown result is not a pass.`]:
      !own.length?verification==='model'?['missing-check',`Requirement ${id} is verified by model and has no check. Add at least one check that names it.`]:
        current?['satisfied',`${current} Requirement ${id} is verified by review, which evidence does not replace.`]:
        ['not-checked',`Requirement ${id} has no check. It is verified by review.`]:
      unknown.length?['unknown',`Unknown: ${unknown.join(', ')}. An unknown result is not a pass.`]:
      ['satisfied',verification==='model'?null:current?`The declared design satisfies each check. ${current} Requirement ${id} is verified by review, which neither replaces.`:
        `The declared design satisfies each check. Requirement ${id} is verified by review, which a check does not replace.`]
    return {requirement:id,method:verification,gating,status,blocking:gating&&['violated','unknown','missing-check','missing-evidence'].includes(status),checks:own.map(result=>result.id),reason}
  })
}

export function outcomeCounts(results){
  const counts=Object.fromEntries(outcomes.map(outcome=>[outcome,0]))
  for(const {outcome} of results)counts[outcome]++
  return counts
}
// No checks means no claim, so it is never worded as a clean result.
export function checksText(results){
  const counts=outcomeCounts(results)
  return results.length?[`${counts.satisfied} satisfied`,`${counts.violated} violated`,`${counts.unknown} unknown`,
    counts['not-applicable']&&`${counts['not-applicable']} not applicable`].filter(Boolean).join(' · '):'No checks'
}
// What an evaluation did and did not cover. `boards` counts the layers,
// scenarios and steps of the source, which are never evaluated.
export function fitnessScope(results,boards=0){
  const skipped=boards?` ${boards} ${boards>1?'boards (layers, scenarios or steps) were':'board (layer, scenario or step) was'} not evaluated.`:''
  return (results.length?`Declared model fields only: ${results.length} ${results.length>1?'checks were':'check was'} compared with the fields the .azweave source declares on the base diagram, and links were resolved against it. `+
    'A satisfied check describes the declared design, not the deployed system, and unknown is not a pass. Nothing was deployed, measured or certified as compliant.':
    'Traceability only: links were resolved against the base diagram. The companion defines no checks, so nothing was compared and no assurance is claimed. '+
    'A link shows where a requirement is addressed, not that the design meets it.')+skipped
}
