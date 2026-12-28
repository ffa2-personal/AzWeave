// Architecture validation and negative testing (evaluation only).
//
// Runs every existing check on deliberately defective .azweave fixtures and
// on their controls, and reports what the checks said. Nothing here adds a
// check of its own: a signal is a warning, finding, failed check or blocker
// that the product returned. test/fixtures/evaluation/negative/cases.json says
// which signals are about each seeded defect. Outcomes are computed on every
// run and never stored in this file.
//
//   detected        a signal about the seeded defect was returned
//   missed          none was: a false negative
//   clean           the control raised no signal about that defect
//   false-positive  the control raised one
//
// `compiles` is reported separately for every row. A successful compilation
// says nothing about correctness.
//
// Pure and local: the shared core functions that the MCP tools compile_azweave,
// review_design, check_layout, evaluate_architecture, prepare_baseline,
// approve_baseline and propose_design wrap. No library, network or clock.
import {readFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {compileAzWeave} from '../../src/core/azweave.mjs'
import {inspectArchitecture} from '../../src/core/inspect.mjs'
import {runD2,disposeD2} from '../../src/core/d2-engine.mjs'
import {layoutIssues} from '../../src/core/layout-check.mjs'
import {parseSpec} from '../../src/core/architecture-spec.mjs'
import {trace} from '../../src/core/traceability.mjs'
import {prepareBaseline,approve} from '../../src/core/baseline.mjs'
import {designProposal} from '../../src/core/design-proposal.mjs'
import {review} from '../../src/intelligence/intelligence.mjs'
import {architectureReport} from '../../src/intelligence/evidence.mjs'
import {reviewReadiness} from '../../src/intelligence/readiness.mjs'

const root=new URL('../../test/fixtures/evaluation/negative/',import.meta.url)
const read=name=>readFileSync(new URL(name,root),'utf8')
const json=name=>JSON.parse(read(name))
const list=value=>value===undefined?[]:[value].flat()
const options={format:'azweave'}
const emptySpec={schemaVersion:1,requirements:[]}

// One signal per thing a check returned. `ids` are the nodes it names and
// `requirement` the companion record. `text` is what the check said, without
// the general rationale that every finding of a rule shares.
const signal=(check,id,{ids=[],requirement=null,text=''}={})=>({check,id,ids:ids.filter(Boolean),requirement,text:String(text??'')})
const key=({check,id,ids,requirement})=>`${check}:${id}${ids.length?`[${ids.join(', ')}]`:''}${requirement?`(${requirement})`:''}`

async function sourceSignals(text){
  const signals=[]
  const {shapes,edges,model,warnings}=await inspectArchitecture(text,options)
  for(const w of warnings)signals.push(signal('compile',w.code,{ids:[w.id],text:w.message}))
  const report=await review(text,options)
  for(const f of report.findings)
    signals.push(signal('review',f.id,{ids:f.ids,text:[f.title,f.question,f.evidence].join(' ')}))
  for(const s of report.suggestions)
    signals.push(signal('review-suggestion',s.id,{ids:[s.src,s.dst],text:[s.title,s.label,s.target?.icon,s.evidence].join(' ')}))
  const {issues}=layoutIssues(await runD2({text,sourceFormat:'azweave',baseOnly:true}),text)
  for(const i of issues)signals.push(signal('layout',i.kind,{ids:i.shapes,text:i.message}))
  return {signals,shapes,edges,model}
}

// As evaluate_architecture reads a companion (mcp.mjs `traced`), then as
// prepare_baseline and approve_baseline do when the case asks for an approval.
function companionSignals({text,shapes,edges,model},fixture,{asOf,reviewer}){
  const signals=[],facts=[],inventory={shapes,edges},spec=json(fixture.spec)
  let evidence
  if(fixture.evidence){
    // A record names the design it was taken for. The digest moves with the
    // catalog, so the fixture holds a placeholder for the current one.
    const current=architectureReport(parseSpec(spec,model),model,inventory).designDigest??'0'.repeat(64)
    evidence=JSON.parse(read(fixture.evidence).replaceAll('CURRENT_DESIGN_DIGEST',current))
  }
  const evaluation=architectureReport(parseSpec(spec,model),model,inventory,{evidence,asOf})
  const parsed=evaluation.resolution.spec,index=trace(parsed,inventory,model)
  for(const d of parsed.diagnostics)signals.push(signal('evaluate',d.code,{text:d.pointer+' '+d.message}))
  if(!parsed.diagnostics.length)for(const d of index.diagnostics)signals.push(signal('evaluate',d.code,{text:d.pointer+' '+d.message}))
  for(const d of evaluation.report.diagnostics)
    if(!parsed.diagnostics.some(p=>p.code===d.code&&p.pointer===d.pointer))signals.push(signal('evaluate',d.code,{text:d.pointer+' '+d.message}))
  for(const r of evaluation.report.results){
    if(!['satisfied','not-applicable'].includes(r.outcome))
      signals.push(signal('evaluate',(r.basis==='observation'?'observation-':'check-')+r.outcome,{requirement:r.requirement,text:r.reason}))
    for(const ref of r.evidenceRefs??[])if(!['selected','superseded'].includes(ref.state))
      signals.push(signal('evaluate','evidence-'+ref.state,{requirement:r.requirement,text:ref.reason}))
  }
  const readiness=reviewReadiness({spec:parsed,model,index,report:evaluation.report})
  for(const b of readiness.blockers)signals.push(signal('readiness',b.code,{requirement:b.requirement??b.id}))
  for(const d of readiness.diagnostics)signals.push(signal('readiness',d.code,{text:d.pointer}))
  const counts=evaluation.report.counts
  facts.push(`Readiness ${readiness.status}, traced ${index.coverage.traced}/${index.coverage.eligible}, checks satisfied ${counts.model.satisfied}, observations satisfied ${counts.observation.satisfied}.`)
  if(fixture.approve){
    const inputs={source:text,model,inventory,companion:spec,evaluate:true,evidence,evaluatedAt:asOf}
    const candidate=prepareBaseline({...inputs,submit:true})
    // The reviewer in this simulation accepts every criterion offered.
    const result=approve({candidateDigest:candidate.candidateDigest},
      {reviewer,action:'approve',approvedAt:asOf,acceptances:candidate.requirements.acceptance,inputs})
    for(const b of result.blockers)signals.push(signal('baseline',b.code,{requirement:b.id,text:b.message}))
    facts.push(result.approved?'Baseline approval was granted.':`Baseline approval was refused (${[...new Set(result.blockers.map(b=>b.code))].join(', ')}).`)
  }
  return {signals,facts}
}

// As propose_design checks a candidate against a dependency map.
async function mapSignals({text},fixture){
  const signals=[]
  const {coverage,canCreate,warnings,errors}=await designProposal({spec:fixture.spec?json(fixture.spec):emptySpec,text,proposal:{map:json(fixture.map)}})
  for(const w of warnings)if(w.code.startsWith('missing_expected_')||w.code==='retired_edge_present')signals.push(signal('proposal',w.code,{text:w.id+' '+w.message}))
  for(const e of errors)if(!warnings.some(w=>e===w.id+' · '+w.message))signals.push(signal('proposal','error',{text:e}))
  if(coverage!=='matched')signals.push(signal('proposal','coverage-'+coverage))
  return {signals,facts:[`Map coverage ${coverage}, canCreate ${canCreate}.`]}
}

function matches(s,rule){
  if(rule.check&&!list(rule.check).includes(s.check))return false
  if(rule.id&&!list(rule.id).includes(s.id))return false
  if(rule.ids&&!rule.ids.every(id=>s.ids.includes(id)))return false
  if(rule.requirement&&!list(rule.requirement).includes(s.requirement))return false
  if(rule.text&&!new RegExp(rule.text,'i').test(s.text))return false
  return true
}

// Every variant a fixture supports. Each later variant adds optional input to
// the source-only checks, so a defect that only a companion or a map exposes
// shows up as missed in one row and detected in another.
async function run(fixture,settings){
  const text=read(fixture.source),variants=[]
  let compiled
  try{
    compileAzWeave(text)
    compiled=await sourceSignals(text)
  }catch(e){
    return [{variant:'source',compiles:false,signals:[],facts:['Did not compile: '+e.message.split('\n')[0]]}]
  }
  const base={...compiled,text}
  variants.push({variant:'source',compiles:true,signals:compiled.signals,facts:[]})
  for(const [variant,extra] of [['spec',fixture.spec&&(()=>companionSignals(base,fixture,settings))],['map',fixture.map&&(()=>mapSignals(base,fixture))]]){
    if(!extra)continue
    const {signals,facts}=await extra()
    variants.push({variant,compiles:true,signals:[...compiled.signals,...signals],facts})
  }
  return variants
}

export async function observe(){
  const {cases,asOf,reviewer}=json('cases.json'),rows=[]
  for(const {id,title,defect,control,concerns,notes={}} of cases){
    const [defects,controls]=[await run(defect,{asOf,reviewer}),await run(control,{asOf,reviewer})]
    const hits=v=>[...new Set(v.signals.filter(s=>concerns.some(rule=>matches(s,rule))).map(key))].sort()
    for(const [kind,found,other] of [['defect',defects,controls],['control',controls,defects]]){
      for(const v of found){
        const matched=hits(v),pair=other.find(o=>o.variant===v.variant)
        const observed=kind==='defect'?(matched.length?'detected':'missed'):(matched.length?'false-positive':'clean')
        const note=[notes[`${observed}+${v.variant}`]??notes[observed]??'',...v.facts]
        if(kind==='defect'&&pair){
          // The control may hold more services, so a finding that lists them all
          // names more there. It is the same signal when the control's names include these.
          const shared=s=>pair.signals.some(o=>o.check===s.check&&o.id===s.id&&o.requirement===s.requirement&&s.ids.every(id=>o.ids.includes(id)))
          const mine=v.signals.filter(s=>concerns.some(rule=>matches(s,rule)))
          if(mine.length&&mine.every(shared))note.push('Not discriminating: the control raises the same signal.')
          const only=[...new Set(v.signals.filter(s=>!shared(s)).map(key))].sort()
          note.push(only.length?`Signals only on the defect: ${only.join('; ')}.`:'No signal differs from the control.')
        }
        rows.push({suite:'negative',id:`${id}-${kind}${v.variant==='source'?'':'+'+v.variant}`,title:`${title} (${kind}, ${
          {source:'source only',spec:'with companion',map:'with dependency map'}[v.variant]})`,kind,compiles:v.compiles,
          observed,detectedBy:matched.length?matched.join('; '):null,note:note.filter(Boolean).join(' ')})
      }
    }
  }
  return rows
}

// Every signal of every fixture, for reading what a check actually said.
export async function signals(){
  const {cases,asOf,reviewer}=json('cases.json'),out={}
  for(const {id,defect,control} of cases)for(const [kind,fixture] of [['defect',defect],['control',control]])
    for(const v of await run(fixture,{asOf,reviewer}))out[`${id}-${kind}${v.variant==='source'?'':'+'+v.variant}`]=v.signals.map(s=>({key:key(s),text:s.text}))
  return out
}

export const dispose=disposeD2

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  console.log(JSON.stringify(process.argv.includes('--signals')?await signals():await observe(),null,2))
  await dispose()
}
