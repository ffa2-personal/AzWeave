// Worker for the local CLI. All inputs arrive as content. Return only the
// fields suitable for a CI log, never compiler or parser messages.
import {parentPort,workerData} from 'node:worker_threads'
import {inspect} from '../src/core/inspect.mjs'
import {disposeD2} from '../src/core/d2-engine.mjs'
import {parseSpec} from '../src/core/architecture-spec.mjs'
import {trace} from '../src/core/traceability.mjs'
import {verifyBaseline} from '../src/core/baseline.mjs'
import {architectureReport} from '../src/intelligence/evidence.mjs'
import {exitDecisions,reviewReadiness} from '../src/intelligence/readiness.mjs'

// A self-consistent baseline can still contain arbitrary strings in ID fields.
function summarizeImpact({requirements,targets,edited}){
  if(!requirements.every(id=>typeof id==='string'&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)))return null
  const reasons=new Map(requirements.map(id=>[id,new Set()]))
  for(const id of edited)reasons.get(id).add('requirement-or-goal-edited')
  for(const {requirements,reason} of targets)for(const id of requirements)reasons.get(id).add(`target-${reason}`)
  return {requirements,reasons:requirements.map(id=>({id,reasons:[...reasons.get(id)]}))}
}

// Evaluator reasons can quote source fields, record IDs and measurements.
function resultSummary({id,requirement,basis,outcome,gating,field,observed,evidenceRefs}){
  let reason=null
  if(outcome==='violated')reason=basis==='model'?`${field}-mismatch`:'measurement-over-goal'
  if(outcome==='unknown'){
    if(basis==='model')reason=observed==null?`${field}-unavailable`:`${field}-unrecognized`
    else if(evidenceRefs.some(ref=>ref.state==='selected'))reason='goal-unavailable'
    else reason=['tied','expired','mismatched'].find(state=>evidenceRefs.some(ref=>ref.state===state))??'evidence-unavailable'
  }
  if(outcome==='not-applicable')reason='retired'
  return {id,requirement,basis,outcome,gating,reason}
}

async function check(inputs){
  const {source,companion,policies,evidence,asOf,baseline}=inputs
  let diagram
  try{diagram=await inspect(source,{format:'azweave'})}
  catch{return {readiness:exitDecisions([],[{input:'source',code:'compile-failed'}]),results:[],impact:null}}
  finally{await disposeD2()}
  const {model,shapes,edges,boards}=diagram,inventory={shapes,edges}
  const parsed=parseSpec(companion,model)
  const {resolution:{spec},report}=architectureReport(parsed,model,inventory,{evidence,asOf,policies})
  const index=trace(spec,inventory,model)
  const diagnostics=[]
  let impact=null
  if(baseline!==undefined&&!spec.diagnostics.length){
    const verified=verifyBaseline(baseline,{source,model,inventory,companion,parsed,policies,evaluate:true,evidence,evaluatedAt:asOf})
    if(verified.valid){
      impact=summarizeImpact(verified.impact)
      if(!impact)diagnostics.push({input:'baseline',code:'invalid-baseline'})
    }else for(const {code} of verified.problems)diagnostics.push({input:'baseline',code})
  }
  const readiness=reviewReadiness({spec,model,index,report,diagnostics})
  return {readiness,designDigest:report.designDigest,policyDigests:report.policyDigests,excludedBoards:boards.length,
    ...(report.packs&&{packs:report.packs.map(({id,version,digest})=>({id,version,digest})),
      exclusions:report.exclusions.map(({pack,rule})=>({pack,rule}))}),
    results:report.results.map(resultSummary),counts:report.counts,impact}
}

parentPort.postMessage(await check(workerData))
