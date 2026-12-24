// Decision and question records as inspect and the editor both read them.
import {checks,modelChecks} from '../intelligence/guidance.mjs'
import {dependencyRules} from '../intelligence/dependency-rules.mjs'

// Does a rendered edge carry src -> dst? <-> and -- carry both directions.
export function joins(e,src,dst){
  return (e.src===src&&e.dst===dst&&(e.dstArrow!=='none'||e.srcArrow==='none'))||
    (e.src===dst&&e.dst===src&&(e.srcArrow!=='none'||e.dstArrow==='none'))
}

export const targetLabel=on=>on?on.node??`${on.src} → ${on.dst}${on.operation?` (${on.operation})`:''}`:'Whole diagram'

// The record that already covers a Review finding: same rule, and either no
// target or one of the finding's nodes or its src -> dst pair. A live decision
// comes before a live question; superseded and dropped records come last.
export function trackedBy({id,ids,operation},model){
  const on=r=>!r.on||(r.on.node?ids.includes(r.on.node):ids.length===2&&r.on.src===ids[0]&&r.on.dst===ids[1]&&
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
export function findingTarget({id,ids,operation},flows){
  if(operation)return 'operation:'+operation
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
