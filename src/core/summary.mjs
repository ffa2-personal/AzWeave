import {review} from '../intelligence/intelligence.mjs'
import {references} from './references.mjs'
import {stem} from './formats.mjs'
import {byStatus,targetLabel} from './records.mjs'

// Meanings as documented in docs/AZWEAVE.md. A key without one still gets a row.
const meanings={
  availability:'Fraction of time the workload should be available',
  'recovery-time':'Maximum time to restore service after disruption (RTO)',
  'recovery-point':'Maximum tolerable data loss measured in time (RPO)',
  'data-residency':'Where the specified data may be stored'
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

// AW-04's link: a record names the finding's rule and targets one of its
// nodes, its src -> dst path, or the whole diagram.
function tracked(finding,records){
  if(finding.tracked!==undefined)return !!finding.tracked
  return records.some(({rule,on})=>rule===finding.id&&(!on||(on.node?finding.ids.includes(on.node):
    finding.ids.length===2&&finding.ids[0]===on.src&&finding.ids[1]===on.dst)))
}

function decision({id,title,on,owner,date,rationale}){
  const head=`- **${inline(title||id)}** (${[targetLabel(on),owner,date].filter(Boolean).map(inline).join(' · ')})`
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

export async function designSummary(text,{format,name,date}={}){
  const {nodes,flows,findings,warnings,model}=await review(text,{format})
  const sections=[]
  const add=(title,body)=>body&&sections.push(`## ${title}\n\n${body}`)
  const intro=introduction(text)
  sections.push([`# ${(name&&stem(name))||'Architecture summary'}`,date&&`Prepared ${inline(date)}`,intro].filter(Boolean).join('\n\n'))

  const requirements=Object.entries(model?.requirements??{})
  if(requirements.length)add('Requirements',table([['Requirement','key'],['Target','target'],['Meaning','meaning']],
    requirements.map(([key,target])=>({key,target,meaning:Object.hasOwn(meanings,key)?meanings[key]:''}))))

  const decisions=model?.decisions??[],questions=model?.questions??[]
  add('Decisions',byStatus(decisions,Object.keys(decisionGroups)).map(([status,items])=>
    `### ${decisionGroups[status]??'Other'}\n\n${items.map(decision).join('\n').trimEnd()}`).join('\n\n'))

  const [open,answered,dropped,other]=[...['open','answered','dropped'].map(status=>questions.filter(q=>q.status===status)),
    questions.filter(q=>!['open','answered','dropped'].includes(q.status))]
  add('Open questions',[[...open,...other].map(question).join('\n'),answered.length&&collapsed('Answered',answered),
    dropped.length&&collapsed('Dropped',dropped)].filter(Boolean).join('\n\n'))

  add('Questions to discuss',findings.filter(f=>!tracked(f,[...questions,...decisions])).map(f=>
    `- ${inline(f.question)} (${[f.ids.map(code).join(', '),f.pillar].filter(Boolean).join(' · ')})${f.sources?.[0]?' '+link(f.sources[0]):''}`).join('\n'))

  const services=nodes.filter(n=>n.declared||(n.service&&!n.group)).map(({id,label,service,declared={}})=>({...declared,id,label,
    service:service?.title??declared.resourceType??declared.service}))
  if(services.length)add('Services',table([['ID','id'],['Label','label'],['Service','service'],['Identity','identity',true],
    ['Region','region',true],['SKU','sku',true],['Redundancy','redundancy',true]],services))

  // Pair each drawn edge with its declared connection, in source order.
  const declared=new Map()
  for(const c of model?.connections??[]){
    const key=JSON.stringify([c.src,c.dst])
    declared.set(key,[...(declared.get(key)??[]),c])
  }
  const connections=flows.map(e=>{
    const [from,to]=e.dstArrow==='none'&&e.srcArrow!=='none'?[e.dst,e.src]:[e.src,e.dst]
    return {...declared.get(JSON.stringify([from,to]))?.shift(),from,to,label:e.label}
  })
  if(connections.length)add('Connections',table([['From','from'],['To','to'],['Operation','label'],['Authentication','authentication',true],
    ['Protocol','protocol',true],['Connectivity','connectivity',true]],connections))

  add('References',references(text).map(ref=>`- ${link(ref)}${ref.node?` (${code(ref.node)})`:''}`).join('\n'))

  sections.push(`Generated by AzWeave from ${name?inline(name):'a draft'}. Discussion prompts, not a deployment assessment.`)
  return {markdown:sections.join('\n\n')+'\n',warnings}
}
