import {inspectArchitecture} from './inspect.mjs'
import {review} from '../intelligence/intelligence.mjs'
import {describeJourneys} from './journeys.mjs'
import {describeIntent} from './intent.mjs'
import {utcTime} from './digest.mjs'
import {outcome} from './workshop.mjs'
import {references} from './references.mjs'
import {stem} from './formats.mjs'
import {byStatus,targetLabel} from './records.mjs'
import {parseSpec,targetNotice} from './architecture-spec.mjs'
import {trace,coverageText,describe,connectionPairs,endpoints} from './traceability.mjs'
import {architectureReport,datedField} from '../intelligence/evidence.mjs'
import {verificationSummary} from '../intelligence/fitness.mjs'

// Meanings as documented in docs/AZWEAVE.md. A key without one still gets a row.
const meanings={
  availability:'Fraction of time the workload should be available',
  'recovery-time':'Maximum time to restore service after disruption (RTO)',
  'recovery-point':'Maximum tolerable data loss measured in time (RPO)',
  'data-residency':'Where the specified data may be stored',
  latency:'Target response time',
  throughput:'Target number of operations per unit of time'
}
const decisionGroups={agreed:'Agreed',proposed:'Proposed',rejected:'Rejected',superseded:'Superseded'}

const plain=value=>value==null?'':typeof value==='object'?JSON.stringify(value):String(value)
const inline=value=>plain(value).replace(/\s*\r?\n\s*/g,' ').trim()
const cell=value=>plain(value).trim().replace(/\\/g,'\\\\').replace(/\|/g,'\\|').replace(/\r?\n/g,'<br>')
const code=id=>'`'+inline(id).replaceAll('`',"'")+'`'
const link=({title,url})=>`[${inline(title).replace(/[\\[\]]/g,'\\$&')}](${url})`
// Optional columns appear only when some row has a value.
function table(columns,rows){
  const shown=columns.filter(([,key,optional])=>!optional||rows.some(row=>plain(row[key]).trim()))
  return [`| ${shown.map(([title])=>title).join(' | ')} |`,`| ${shown.map(()=>'---').join(' | ')} |`,
    ...rows.map(row=>`| ${shown.map(([,key])=>cell(row[key])).join(' | ')} |`)].join('\n')
}

// Comment lines above the first entry, without the header and # @ metadata.
function introduction(text){
  const lines=[]
  for(const line of text.split(/\r?\n/)){
    if(!line.trim())continue
    const comment=/^\s*#(.*)$/.exec(line)
    if(!comment)break
    if(/^\s*(?:@|azweave\b)/i.test(comment[1]))continue
    if(comment[1].trim())lines.push(comment[1].trim())
  }
  return lines.join(' ')
}

// The active requirements of a companion and where each is linked, as
// Intelligence → Requirements reads them. A link says where a requirement is
// addressed, so no line here says that one is met. `observations` is the
// evaluation of the supplied evidence (evidence.mjs), when a requirement is
// verified by observation or evidence was supplied: the table then names each
// verification method, and each observation is listed as user-supplied.
function traceability(spec,{links,requirements,coverage,diagnostics},observations,conflicts=[]){
  const goals=new Map(spec.goals.map(goal=>[goal.key,goal.value])),own=new Map(requirements.map(row=>[row.id,row.links]))
  // A question or a decision that is not agreed is context and supplies no coverage.
  const state=link=>link.resolved?link.covers?link.status:[link.status,'context only'].filter(Boolean).join(', '):'broken link'
  const linked=link=>`${describe(link.target)}${state(link)?` (${state(link)})`:''}`
  const rows=byStatus(spec.requirements.filter(r=>r.status!=='retired'),['agreed','proposed']).flatMap(([,items])=>items).map(r=>({...r,
    goal:r.goalRef&&`${r.goalRef}: ${goals.get(r.goalRef)}`,links:own.get(r.id).map(index=>linked(links[index])).join('\n')}))
  const reviewed=(observations?.results??[]).some(result=>result.field===datedField&&result.outcome!=='not-applicable')
  const measured=(observations?.results??[]).filter(result=>result.outcome!=='not-applicable').map(({id,outcome,field,target,expected,observed,reason,evidenceRefs})=>{
    const selected=evidenceRefs.filter(ref=>ref.state==='selected').map(ref=>code(ref.id)).join(', ')
    // Dated evidence for a review: current or not, and never a statement that the requirement is met.
    if(field===datedField)return `- ${code(id)}: dated evidence for a review, **${outcome==='satisfied'?'current':outcome}**. `+
      [reason&&inline(reason),selected&&`User-supplied evidence ${selected}.`,'The reviewer still accepts the criterion.'].filter(Boolean).join(' ')
    return `- ${code(id)}: **${outcome}**. `+[expected!==null&&`Expected at most ${expected} ms (${target.goal}: ${inline(goals.get(target.goal))})${observed===null?'':`, observed ${observed} ms`}.`,
      reason&&inline(reason),selected&&`User-supplied evidence ${selected}.`].filter(Boolean).join(' ')
  })
  return [rows.length&&table([['ID','id'],['Requirement','statement'],['Status','status'],['Priority','priority'],['Acceptance','acceptance'],
    ...(observations?[['Verification','verification']]:[]),['Goal','goal',true],['Linked to','links']],rows),
    `Traced: ${coverageText(coverage)}. ${coverage.eligible?'Agreed mandatory requirements linked to a node, a connection or an agreed decision. A link shows where a requirement is addressed, not that the design meets it.':
      'No agreed mandatory requirement to trace yet.'}`,
    coverage.untraced.length&&`Not traced: ${coverage.untraced.map(code).join(', ')}`,
    diagnostics.length&&`Broken links:\n\n${diagnostics.map(d=>`- ${code(d.pointer)}: ${inline(d.message)}`).join('\n')}`,
    conflicts.length&&`Conflicting checks:\n\n${conflicts.map(({message})=>`- **Blocks approval** · ${code(message)}`).join('\n')}`,
    measured.length&&`Observations (user-supplied)${observations.asOf?` as of ${observations.asOf}`:''}:\n\n${measured.join('\n')}\n\n`+
      'An observation is a measurement that someone supplied for one design digest. AzWeave did not take, fetch or attest it, and unknown is not a pass.'+
      (reviewed?' Dated evidence for a requirement verified by review is a record that someone supplied: current says that it has not expired for this design, not that the requirement is met.':'')]
}

function policySummary(spec,{packs,exclusions,conflicts,results,designDigest}){
  const lines=['User-supplied organization rules. These checks compare declared fields only.',`Design digest: ${code(designDigest)}`]
  for(const {id,version,digest,source} of packs)lines.push(`- ${code(id)} ${version} · SHA-256 ${code(digest)} · Source: ${code(source)}`)
  for(const {pack,rule,rationale} of exclusions)lines.push(`- Excluded ${code(pack+':'+rule)}: ${code(rationale)}. An exclusion supplies no verification.`)
  for(const {message} of conflicts)lines.push(`- **Blocks approval** · ${code(message)}`)
  for(const row of verificationSummary(spec,results))if(row.blocking&&row.status==='missing-check')
    lines.push(`- **Blocks approval** · ${row.reason}`)
  for(const {id,basis,requirement,target,field,expected,observed,outcome,gating} of results){
    if(basis!=='model'||!id.includes(':'))continue
    const blocks=gating&&outcome!=='satisfied'?' · **Blocks approval**':''
    lines.push(`- ${code(id)} (${code(requirement)}): **${outcome}** · ${code(describe(target))} ${field} expected ${code(expected)}, observed ${code(observed??'unknown')}${blocks}`)
  }
  return lines.join('\n\n')
}

function decision({id,title,on,owner,date,rationale},showId){
  const label=title&&showId?`${title} (${id})`:title||id
  const head=`- **${inline(label)}** (${[targetLabel(on),owner,date].filter(Boolean).map(inline).join(' · ')})`
  const reason=plain(rationale).trim()
  if(!reason)return head
  if(!reason.includes('\n'))return `${head}: ${reason}`
  return `${head}\n\n${reason.split(/\r?\n/).map(line=>('  > '+line).trimEnd()).join('\n')}\n`
}

function question({id,text,on,owner,due,answer}){
  const head=`- **${inline(text||id)}** (${[targetLabel(on),owner,due&&`due ${due}`].filter(Boolean).map(inline).join(' · ')})`
  return answer?`${head}: ${inline(answer)}`:head
}
const collapsed=(title,items)=>`<details>\n<summary>${title} (${items.length})</summary>\n\n${items.map(question).join('\n')}\n\n</details>`

// Markdown written on the drawing, such as the customer's facts, where the
// reader of the summary would otherwise miss it.
async function notesOnDrawing(text,format){
  const {shapes}=await inspectArchitecture(text,{format})
  const notes=shapes.filter(s=>s.type==='text'&&s.language==='markdown'&&s.label?.trim())
  if(!notes.length)return []
  // Its headings sit below the headings of the summary.
  return ['## Notes on the drawing\n\n'+notes.map(s=>plain(s.label).trim().replace(/^#{1,6}\s+(.*)$/gm,(_,title)=>'### '+title)).join('\n\n')]
}

// `spec` is the content of the requirements companion, as text or a parsed
// value. One with a problem is reported as a warning and nothing is listed from it.
// `evidence` is the content of an evidence bundle, read against the companion
// as of `asOf`, a UTC time the caller supplies. The summary is the same as
// without them unless evidence is supplied or a requirement is verified by
// observation.
export async function designSummary(text,{format,name,date,spec,evidence,asOf,policies=[],workshop=false}={}){
  const {nodes,flows,findings,warnings,model}=await review(text,{format})
  let traced,policy
  if(spec!==undefined){
    if(!model)throw Error('A companion is read against an .azweave source. A .d2 diagram has no model to trace requirements against.')
    const inventory={shapes:nodes,edges:flows}
    const evaluation=architectureReport(parseSpec(spec,model),model,inventory,{evidence,asOf,policies})
    const {spec:parsed}=evaluation.resolution,{length}=parsed.diagnostics
    if(length)warnings.push({code:'invalid-companion',message:`The companion has ${length} ${length>1?'problems':'problem'}, so the summary lists no requirement from it. Correct each one and try again.`,diagnostics:parsed.diagnostics})
    else{
      const observing=evidence!==undefined||parsed.requirements.some(r=>r.verification==='observation')
      const observations=observing?evaluation.observations:undefined,unread=observations?.diagnostics??[]
      if(evaluation.report.packs)policy=policySummary(parsed,evaluation.report)
      if(unread.length)warnings.push({code:'invalid-evidence',message:`The evidence has ${unread.length} ${unread.length>1?'problems':'problem'}, so the summary takes no measurement from it. Correct each one and try again.`,diagnostics:unread})
      // With a pack the policy section lists every conflict. Without one, those between the companion's own checks are listed here.
      traced=traceability(parsed,trace(parsed,inventory,model),observations,policy?[]:evaluation.report.conflicts)
    }
  }else if(evidence!==undefined)throw Error('Evidence is read against a requirements companion. Supply the companion as well.')
  else if(!Array.isArray(policies)||policies.length)throw Error('Supply a requirements companion with the policy packs.')
  const intro=workshop?outcome(text).split('\n').filter(Boolean).map(s=>'Workshop outcome: '+s).join(' '):introduction(text)
  const sections=[[`# ${(name&&stem(name))||'Architecture summary'}`,date&&`Prepared ${inline(date)}`,intro].filter(Boolean).join('\n\n'),
    ...await notesOnDrawing(text,format),...summarySections({nodes,flows,findings,model,traced,policy,asOf})]
  const refs=references(text).map(ref=>`- ${link(ref)}${ref.node?` (${code(ref.node)})`:''}`).join('\n')
  if(refs&&!workshop)sections.push(`## References\n\n${refs}`)
  sections.push(`Generated by AzWeave from ${name?inline(name):'a draft'}. Discussion prompts, not a deployment assessment.`)
  return {markdown:sections.join('\n\n')+'\n',warnings}
}

// The contract reuses the tables with a public model. Source text, intro
// comments and references stay in the full design summary above.
export function summarySections({nodes,flows,findings=[],model,traced,policy,asOf,approved=false}){
  const sections=[]
  const add=(title,body)=>body&&sections.push(`## ${title}\n\n${body}`)

  // With a companion the section lists its requirements, and the goals of the source follow.
  const requirements=Object.entries(model?.requirements??{})
  const goals=requirements.length&&targetNotice(approved)+'\n\n'+table([[traced?'Goal':'Requirement','key'],[approved?'Baseline target':'Provisional target','target'],['Meaning','meaning']],
    requirements.map(([key,target])=>({key,target,meaning:Object.hasOwn(meanings,key)?meanings[key]:''})))
  add('Requirements',traced?[...traced,goals&&`### Goals\n\n${goals}`].filter(Boolean).join('\n\n'):goals)
  add('Policy packs',policy)

  const decisions=model?.decisions??[],questions=model?.questions??[]
  const dependent=new Set(model?.assumptions?.flatMap(item=>item.decisions))
  add('Decisions',byStatus(decisions,Object.keys(decisionGroups)).map(([status,items])=>
    `### ${decisionGroups[status]??'Other'}\n\n${items.map(d=>decision(d,dependent.has(d.id))).join('\n').trimEnd()}`).join('\n\n'))

  if(model?.assumptions?.length){
    const day=typeof asOf==='string'&&asOf.includes('T')?utcTime(asOf,'asOf').slice(0,10):asOf
    const {assumptions}=describeIntent(model,{asOf:day})
    const rows=assumptions.map(a=>({...a,review:a.overdue?'Overdue':'',dependencies:a.decisions.join(', ')}))
    add('Assumptions',(day?'Review date '+day+'\n\n':'')+
      table([['ID','id'],['Assumption','title'],['Status','status'],['Owner','owner',true],['Due','due',true],
        ['Review','review',true],['Dependent decisions','dependencies']],rows))
  }

  const [open,answered,dropped,other]=[...['open','answered','dropped'].map(status=>questions.filter(q=>q.status===status)),
    questions.filter(q=>!['open','answered','dropped'].includes(q.status))]
  add('Open questions',[[...open,...other].map(question).join('\n'),answered.length&&collapsed('Answered',answered),
    dropped.length&&collapsed('Dropped',dropped)].filter(Boolean).join('\n\n'))

  // review() marks a finding that a record already covers (trackedBy in records.mjs).
  add('Questions to discuss',findings.filter(f=>!f.tracked).map(f=>
    `- ${inline(f.question)} (${[f.ids.map(code).join(', '),f.pillar].filter(Boolean).join(' · ')})${f.sources?.[0]?' '+link(f.sources[0]):''}`).join('\n'))

  const services=nodes.filter(n=>n.declared||(n.service&&!n.group)).map(({id,label,service,declared={}})=>({...declared,id,label,
    service:service?.title??declared.resourceType??declared.service}))
  if(services.length)add('Services',table([['ID','id'],['Label','label'],['Service','service'],['Identity','identity',true],
    ['Region','region',true],['SKU','sku',true],['Tier','tier',true],['Redundancy','redundancy',true],
    ['Owner','owner',true],['Environment','environment',true]],services))

  const boundaries=model?.boundaries??[]
  if(boundaries.some(b=>b.owner))add('Boundaries',table([['ID','id'],['Boundary','boundary'],['Owner','owner']],boundaries))

  add('Journeys',describeJourneys(model).map(({id,title,steps})=>{
    const rows=steps.map((step,i)=>({...step,number:i+1}))
    const columns=[['Step','number'],['Operation ID','operation'],['From','src'],['To','dst'],['Caller owner','owner',true]]
    return `### ${inline(title)} (${code(id)})\n\n${table(columns,rows)}`
  }).join('\n\n'))
  if(model?.journeys?.some(j=>j['failure-point'])){
    const scenarios=model.journeys.map(j=>({'on-failure':'unspecified',...j}))
    add('Failure scenarios','These are design choices. Recovery requires separate testing.\n\n'+
      table([['Journey','id'],['Failed operation','failure-point'],['On failure','on-failure'],['Fallback journey','fallback']],scenarios))
  }

  if(model?.objectives?.length){
    const rows=model.objectives.map(o=>({...o,scope:o.on.service?'Service '+o.on.service:'Journey '+o.on.journey}))
    add('Latency objectives','These design targets include no measured results.\n\n'+
      table([['ID','id'],['Scope','scope'],['Latency limit','latency'],['Percentile','percentile'],['Window','window']],rows))
  }

  if(model?.assets?.length)add('Data assets',table([['ID','id'],['Asset','title'],['Classification','classification'],['Retention target','retention']],model.assets))
  const uses=model?.connections?.filter(c=>c.reads||c.writes)??[]
  if(uses.length)add('Declared data use',table([['Operation','operation'],['From','src'],['To','dst'],['Reads','reads'],['Writes','writes']],uses))
  const permissions=model?.connections?.filter(c=>c.principal)??[]
  if(permissions.length)add('Requested permissions','Actual access requires separate verification.\n\n'+
    table([['Operation','operation'],['Principal','principal'],['Action','action'],['Scope','scope']],permissions))

  // Keep anonymous pairs in source order. A named call must have a
  // verifiable position before attaching its ID or properties to a label.
  const declared=new Map()
  for(const {members,found,matched} of connectionPairs(flows,model?.connections??[]).values()){
    if(!matched&&found.some(item=>item.connection.operation||item.connection.interaction))continue
    members.forEach((edge,i)=>declared.set(edge,found[i]?.connection))
  }
  const connections=flows.map(e=>{
    const [from,to]=endpoints(e)
    return {...declared.get(e),from,to,label:e.label}
  })
  if(connections.length)add('Connections',table([['From','from'],['To','to'],['Operation ID','operation',true],['Operation','label'],['Authentication','authentication',true],
    ['Protocol','protocol',true],['Interaction','interaction',true],['Delivery target','delivery',true],
    ['Connectivity','connectivity',true],['Data','data',true],['Encryption','encryption',true]],connections))

  return sections
}
