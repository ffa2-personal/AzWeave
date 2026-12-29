// Decision and question records as inspect and the editor both read them.
import {checks,modelChecks} from '../intelligence/guidance.mjs'
import {dependencyRules} from '../intelligence/dependency-rules.mjs'

// Does a rendered edge carry src -> dst? <-> and -- carry both directions.
export function joins(e,src,dst){
  return (e.src===src&&e.dst===dst&&(e.dstArrow!=='none'||e.srcArrow==='none'))||
    (e.src===dst&&e.dst===src&&(e.srcArrow!=='none'||e.dstArrow==='none'))
}

export const targetLabel=on=>on?on.node??`${on.src} → ${on.dst}${on.operation?` (${on.operation})`:''}`:'Whole diagram'

// Is a record's target drawn on the path src -> via -> dst, in either direction?
function onPath(on,ids,via=[]){
  const path=ids.length===2?[ids[0],...via,ids[1]]:ids
  if(on.node)return path.includes(on.node)
  return ids.length===2?path.some((id,i)=>i&&(on.src===path[i-1]&&on.dst===id||on.dst===path[i-1]&&on.src===id)):
    path.includes(on.src)||path.includes(on.dst)
}

const words=text=>new Set(text.toLowerCase().match(/[a-z0-9]{3,}/g)?.map(w=>w.replace(/ies$/,'y').replace(/(?:ing|ed|s)$/,''))??[])
const common=words('about access against allow api and any app application are azure between can control could data database does each for from has have how into its may most must need not one our server service shall should sql that the their them there these they this through use user uses using was were what when where which who whom why will with would you your')
// How many distinctive words a question shares with a finding, or 0 when they
// are a small part of what it asks. Naming the same service does not make two
// questions the same, so words such as SQL and API do not count. A missed match
// only repeats a question; a wrong one hides that there are two.
function likeness(question,finding){
  const asked=[...words(question)].filter(w=>!common.has(w)),found=words(finding)
  const shared=asked.filter(w=>found.has(w)).length
  return shared/asked.length>=0.4?shared:0
}
// Open questions without a rule that seem to ask what a finding asks, about the
// same part of the diagram. This is a guess: callers say so and keep the finding.
export function likelyRecords(findings,model){
  const pairs=[]
  for(const q of model?.questions??[])if(q.status==='open'&&!q.rule)for(const f of findings){
    if(f.tracked||f.state==='contradicted'||q.on&&!onPath(q.on,f.ids,f.via)||q.on?.operation&&f.operation&&q.on.operation!==f.operation)continue
    const score=likeness(q.text,f.title+' '+f.question)
    if(score>=(q.on?2:3))pairs.push({q,f,score})
  }
  const taken=new Set(),matched=new Map()
  for(const {q,f} of pairs.sort((a,b)=>b.score-a.score))if(!taken.has(q)&&!matched.has(f)){
    taken.add(q)
    matched.set(f,{kind:'question',id:q.id,status:q.status})
  }
  return matched
}

// The record that already covers a Review finding: same rule, and either no
// target or one of the finding's nodes or its src -> dst pair. A live decision
// comes before a live question; superseded and dropped records come last.
export function trackedBy({id,ids,operation,via},model){
  const on=r=>!r.on||via&&onPath(r.on,ids,via)||(r.on.node?ids.includes(r.on.node):ids.length===2&&r.on.src===ids[0]&&r.on.dst===ids[1]&&
    (!r.on.operation||r.on.operation===operation||!operation&&model.connections?.filter(c=>c.src===ids[0]&&c.dst===ids[1]).length===1))
  const records=[['decision','superseded'],['question','dropped']].flatMap(([kind,closed],rank)=>
    (model?.[kind+'s']||[]).filter(r=>r.rule===id&&on(r)).map(r=>({rank:r.status===closed?2:rank,kind,id:r.id,status:r.status})))
  const [found]=records.sort((a,b)=>a.rank-b.rank)
  if(found)return {kind:found.kind,id:found.id,status:found.status}
}

// Rules whose findings name one src -> dst connection instead of a set of nodes.
const connectionRules=new Set([...checks.filter(({match})=>match==='unlabeled'||match?.src),...modelChecks.filter(rule=>rule.question.includes('{src}'))].map(rule=>rule.id))

// Where a record about a finding points, in `on` syntax: its only node, or the
// drawn src -> dst connection of a connection rule. Undefined means the whole diagram.
export function findingTarget({id,ids,operation,via},flows){
  if(operation)return 'operation:'+operation
  // No single connection is drawn for a path through network hops: use its caller.
  if(via)return ids[0]
  if(dependencyRules.some(r=>r.id===id)&&flows.some(e=>joins(e,ids[0],ids[1])))return `${ids[0]} -> ${ids[1]}`
  if(ids.length===1)return ids[0]
  if(connectionRules.has(id)&&flows.some(e=>joins(e,ids[0],ids[1])))return `${ids[0]} -> ${ids[1]}`
}

// Non-empty groups in the given order; records without a valid status come last.
export function byStatus(records,order){
  return [...order,undefined].map(status=>[status,records.filter(r=>r.status===status)]).filter(([,items])=>items.length)
}

// Compare against the viewer's local calendar day; never store the result.
export function overdue({status,due},now=new Date()){
  const today=[now.getFullYear(),now.getMonth()+1,now.getDate()].map(part=>String(part).padStart(2,'0')).join('-')
  return status==='open'&&!!due&&due<today
}
