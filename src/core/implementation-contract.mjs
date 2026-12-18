// A local, in-memory handoff for one base view. Recompile the source and run
// the checks here: caller-supplied models, inventories and reports are never
// evidence for an approval. Only the public projection below leaves this module.
import {inspect} from './inspect.mjs'
import {parseSpec} from './architecture-spec.mjs'
import {prepareBaseline,approve,readBaseline} from './baseline.mjs'
import {canonicalJson,sha256,utcTime,byCodePoint} from './digest.mjs'
import {trace} from './traceability.mjs'
import {checkReport} from '../intelligence/fitness.mjs'
import {reportEnvelope} from '../intelligence/evidence.mjs'
import {summarySections} from './summary.mjs'
import {contractPaths,draftWarning,mappings,verifyContract} from './contract-verification.mjs'
export {verifyContract}

const same=(a,b)=>canonicalJson(a)===canonicalJson(b)
const sorted=items=>[...items].sort((a,b)=>byCodePoint(a.id??'',b.id??'')||byCodePoint(canonicalJson(a),canonicalJson(b)))
const blockersText=items=>items.map(({code,id})=>`${code}: ${id}`).join('; ')

// The baseline digest protects the stored history. Replay the actual review
// without requiring the predecessor file (its diff is outside this handoff).
function replay(baseline,inputs,asOf){
  const {record,state,problems,baselineDigest}=readBaseline(baseline)
  if(problems.length||state!=='approved')throw Error('Supply an intact approved baseline.')
  if(asOf<record.approval.approvedAt)throw Error('Export time must be at or after approval.')
  const {reviewer,approvedAt,action,acceptances}=record.approval
  const {approved,record:repeated,blockers}=approve(record,{reviewer,approvedAt,action,acceptances,inputs:{...inputs,evaluatedAt:record.evaluatedAt}})
  if(!approved)throw Error(`Stale or invalid approval. ${blockersText(blockers)}`)
  // Baselines prepared from an object have no exact companion text hash;
  // their full parsed companion is still covered by the design digest.
  if(record.sourceDigests?.companion===null)repeated.sourceDigests.companion=null
  const {baselineDigest:unused,...review}=repeated
  const {predecessor,diff,supersedes}=record
  const history=predecessor===null?diff===null&&supersedes===null:
    predecessor&&Object.keys(predecessor).length===2&&predecessor.baselineDigest===supersedes&&
    [supersedes,predecessor.designDigest].every(value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value))&&
    Array.isArray(diff?.summary)&&diff.summary.every(item=>typeof item==='string')&&diff.changes&&typeof diff.changes==='object'&&!Array.isArray(diff.changes)
  if(!history||!same(record,{...review,predecessor,diff,supersedes}))
    throw Error('Stale baseline: source digests, coverage or approval details differ from the reviewed inputs.')
  return {baselineDigest,acceptances:repeated.approval.acceptances}
}

// The trusted SDA-06 adapter resolves supplied pack content, returning the
// normalized spec to hash, effective constraints and public policy metadata.
// Do not expose a callback or accept precomputed results through a transport.
function policies(parsed,packs,resolvePolicies){
  if(!resolvePolicies){
    if(packs!=null||parsed.policyBindings?.length||parsed.exclusions?.length)throw Error('Cannot verify policy packs without a policy resolver.')
    return {parsed,policyDigests:[],identities:[],bindings:[],exclusions:[],effectiveChecks:parsed.checks}
  }
  const policy=resolvePolicies(parsed,packs)
  const {identities,bindings,exclusions,effectiveChecks,policyDigests}=policy
  if(![identities,bindings,exclusions,effectiveChecks,policyDigests].every(Array.isArray)||!policy.parsed||policy.parsed.diagnostics?.length||
    !identities.every(item=>[item.id,item.version].every(value=>typeof value==='string'&&value.trim()))||
    !same(identities.map(item=>item.digest).sort(),[...policyDigests].sort()))
    throw Error('Incomplete policy evaluation.')
  return policy
}

// Model and companion records came through their own closed parsers. Exclude
// source metadata entirely, and withhold free text containing links or local
// paths (including UNC, drive, POSIX and file URLs). Never rewrite a target.
const privateText=/(?:[a-z]:[\\/]|\\\\|(?:^|[\s("'`=:[<])[/\\]\S|\b(?:https?|file|mailto|data):|]\s*\(|<\s*(?:img|a|script)\b)/i
function publicData(value,key=''){
  if(Array.isArray(value))return value.map(item=>publicData(item,key))
  if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value)
    .filter(([name])=>!['source','sourceRef','notes','link','url'].includes(name))
    .map(([name,item])=>[name,publicData(item,name)]))
  if(typeof value==='string'&&privateText.test(value)){
    if(['id','node','src','dst','parent'].includes(key))throw Error('Remove paths or links from diagram IDs before export.')
    return '[withheld]'
  }
  return value
}

// A result can explain a gap without publishing the supplied measurement,
// evidence identifiers, timestamps, method, references or free-text reasons.
function resultForExport({id,requirement,basis,outcome,gating,target,expected,field,op,observed,reason,evidenceRefs}){
  const base={id,requirement,basis,outcome,gating,target,op,expected}
  if(basis==='model')return {...base,field,observed,reason}
  const states=[...new Set(evidenceRefs.map(ref=>ref.state))].sort()
  return {...base,field:'recovery-time-ms',observed:null,reason:outcome==='satisfied'?null:`User-supplied evidence: ${states.join(', ')||'missing'}.`}
}

function briefFor({model,records,spec,report}){
  const {state,asOf,baselineDigest,results,blockers}=report
  const declared=new Map(model.services.map(service=>[service.id,service]))
  const nodes=model.nodes.map(node=>({...node,declared:declared.get(node.id)}))
  const flows=model.edges.map(e=>({...e,srcArrow:e.direction.includes('<')?'triangle':'none',dstArrow:e.direction.includes('>')?'triangle':'none'}))
  const summary=summarySections({nodes,flows,model:{...records,requirements:model.goals,connections:model.connections}})
  const sections=[state==='draft'?draftWarning+'\n\n# Draft implementation contract':'# Approved implementation contract',
    `Base diagram · ${asOf}${baselineDigest?`\n\nBaseline: \`${baselineDigest}\``:''}`,
    '## Requirements and verification']
  const line=value=>value?.replace(/\s+/g,' ').trim()
  for(const r of spec.requirements)sections.push(`- **${r.id}** · ${r.priority} · ${r.status} · ${r.verification} · Owner: ${line(r.owner)||'unassigned'}\n`+
    `  ${line(r.statement)}\n  Acceptance: ${line(r.acceptance)||'to be agreed'}`)
  const open=records.questions.filter(q=>q.status==='open').map(q=>`- Question \`${q.id}\`: ${line(q.text)||'unanswered'}`)
  const gaps=results.filter(r=>r.outcome==='violated'||r.outcome==='unknown')
    .map(r=>`- ${r.requirement} · ${r.basis} ${r.id}: ${r.outcome}. ${line(r.reason)||''}`)
  const pending=state==='draft'?spec.requirements.filter(r=>r.verification==='review'&&r.priority==='mandatory'&&r.status==='agreed')
    .map(r=>`- ${r.id}: review acceptance pending.`):[]
  sections.push('## Unresolved items and evidence gaps',
    [...open,...pending,...blockers.map(({id,code})=>`- ${id}: ${code}`),...gaps].join('\n')||'None recorded.',
    'Observations are user-supplied. AzWeave has not verified the measurements or the deployment.',...summary)
  return sections.join('\n\n').toWellFormed()+'\n'
}

function project(current,inventory,policy,stamp,acceptances){
  const {graph,goals,questions,decisions,companion,policyDigests}=current.design
  const model={...graph,goals,edges:graph.edges.map((e,i)=>({...e,id:inventory.edges[i].id}))}
  const records={questions,decisions}
  const index=trace(companion,inventory,{...records,connections:graph.connections})
  const links=index.links.filter(link=>link.resolved).map(({requirement,target})=>({requirement,target}))
  const unresolved=index.links.filter(link=>!link.resolved).map(({requirement,problem})=>({requirement,problem}))
  const traceability={...mappings(model),links,unresolved,coverage:index.coverage}
  const spec={requirements:companion.requirements,blockingQuestions:companion.blockingQuestions??[],checks:sorted(policy.effectiveChecks),
    policyDigests,policies:sorted(policy.identities).map(({id,version,digest})=>({id,version,digest})),
    policyBindings:sorted(policy.bindings),exclusions:sorted(policy.exclusions)}
  const evaluation=current.report??reportEnvelope()
  const blockers=current.blockers.map(({code,id,requirement})=>{
    // Check diagnostics use a JSON pointer into the original companion. Its
    // ordering is private to that input; identify the check in the export.
    const at=/^\/checks\/(\d+)/.exec(id)
    return {code,id:at?policy.effectiveChecks[Number(at[1])]?.id??'checks':id,requirement}
  })
  const report={...stamp,policyDigests,acceptances,results:evaluation.results.map(resultForExport),counts:evaluation.counts,blockers}
  return publicData({model,records,spec,traceability,report})
}

/** Build from inline .azweave source and JSON text or values. Both state and
 * asOf are explicit. A failed approved export never falls back to a draft. */
export async function buildContract({source,companion,evidence,baseline,packs}={}, {state,asOf,resolvePolicies}={}){
  if(!['draft','approved'].includes(state))throw Error('Choose state draft or approved.')
  asOf=utcTime(asOf,'asOf')
  if(typeof source!=='string'||!source.trim())throw Error('Supply the .azweave source text.')
  const {model,shapes,edges}=await inspect(source,{format:'azweave'}),inventory={shapes,edges}
  const parsed=parseSpec(companion,model)
  if(parsed.diagnostics.length)throw Error(`Invalid companion. Correct ${parsed.diagnostics.map(d=>d.code).join(', ')} before export.`)
  const policy=policies(parsed,packs,resolvePolicies)
  const inputs={source,model,inventory,companion,parsed:policy.parsed,policyDigests:policy.policyDigests,evidence,
    checks:checkReport({...policy.parsed,checks:policy.effectiveChecks},model,inventory)}
  const {baselineDigest,acceptances}=state==='approved'?replay(baseline,inputs,asOf):{baselineDigest:null,acceptances:[]}
  const current=prepareBaseline({...inputs,evaluatedAt:asOf})
  if(current.blockers.some(b=>b.code==='invalid-evidence'))throw Error('Invalid evidence bundle. Correct it before export.')
  if(state==='approved'&&current.blockers.length)throw Error(`Approval no longer current at export. ${blockersText(current.blockers)}`)
  const stamp={state,asOf,designDigest:current.designDigest,baselineDigest,toolVersion:current.versions.tool,catalogRevision:current.versions.catalog}
  const data=project(current,inventory,policy,stamp,acceptances)
  const files={'architecture-model.json':data.model,'decisions.json':data.records,'implementation-brief.md':briefFor(data),
    'requirements.json':data.spec,'traceability.json':data.traceability,'validation-report.json':data.report}
  const entries=contractPaths.map(path=>({path,text:typeof files[path]==='string'?files[path]:canonicalJson(files[path])}))
  const manifest={contractVersion:1,...stamp,files:entries.map(({path,text})=>({path,sha256:sha256(text)}))}
  entries.push({path:'manifest.json',text:canonicalJson(manifest)})
  const contract={manifest,entries}
  verifyContract(contract)
  return contract
}
