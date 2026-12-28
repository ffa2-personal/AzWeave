// Readiness for review of the declared design. Approval, acceptance by a
// reviewer and the time of a baseline evaluation are separate from CI.
// Only IDs and controlled codes travel to CI: even a JSON pointer or the
// parser's error message can contain private input.
import {datedField} from './evidence.mjs'

export function exitDecisions(blockers,diagnostics){
  const invalid=diagnostics.length>0
  const failed=blockers.some(({code})=>['check-violated','evidence-violated','policy-conflict'].includes(code))
  const strict=blockers.some(({code})=>code!=='no-mandatory-requirement')
  return {status:invalid?'invalid':blockers.length?'incomplete':'ready',
    defaultExitCode:invalid?2:failed?1:0,strictExitCode:invalid?2:strict?1:0,blockers,diagnostics}
}

// Use the same effective spec, trace index and architectureReport.report.
export function reviewReadiness({spec,model,index,report,diagnostics=[]}){
  const errors=[],blockers=[]
  const problem=({input='companion',code,pointer})=>{
    if(/^\/policies(\/|$)/.test(pointer))input='policies'
    const at=/^\/(requirements|links|checks|blockingQuestions|records|policyBindings|exclusions|policies)\/(\d+)(?:\/|$)/.exec(pointer)
    errors.push({input,code,...(at&&{pointer:`/${at[1]}/${at[2]}`})})
  }
  diagnostics.forEach(problem)
  if(!model)errors.push({input:'source',code:'source-required'})
  if(spec.diagnostics.length){
    spec.diagnostics.forEach(problem)
    return exitDecisions(blockers,errors)
  }
  index.diagnostics.forEach(problem)
  report.diagnostics.forEach(problem)
  for(const {id} of report.conflicts??[])blockers.push({code:'policy-conflict',id})
  const checked=new Set()
  for(const {id,requirement,gating,outcome,basis,field,evidenceRefs} of report.results){
    if(!gating)continue
    const observation=basis==='observation'
    if(!observation&&outcome!=='not-applicable')checked.add(requirement)
    if(outcome==='satisfied')continue
    // Dated evidence for a review is optional, so one that does not stand is never a missing one.
    const code=observation?(outcome==='violated'?'evidence-violated':evidenceRefs.length||field===datedField?'evidence-unknown':'evidence-required'):
      outcome==='violated'?'check-violated':'check-unknown'
    blockers.push({code,id,requirement})
  }
  for(const id of index.coverage.untraced)blockers.push({code:'uncovered',id})
  const methods=new Map(spec.requirements.map(({id,verification})=>[id,verification]))
  for(const {id,eligible} of index.requirements)
    if(eligible&&methods.get(id)==='model'&&!checked.has(id))blockers.push({code:'check-required',id})
  const answered=new Set(model?.questions?.filter(q=>q.status==='answered').map(q=>q.id))
  for(const id of spec.blockingQuestions)if(!answered.has(id))blockers.push({code:'blocking-question',id})
  if(!index.coverage.eligible)blockers.push({code:'no-mandatory-requirement',id:'requirements'})
  return exitDecisions(blockers,errors)
}
