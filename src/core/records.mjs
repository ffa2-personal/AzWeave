// Decision and question records as inspect and the editor both read them.

// Does a rendered edge carry src -> dst? <-> and -- carry both directions.
export function joins(e,src,dst){
  return (e.src===src&&e.dst===dst&&(e.dstArrow!=='none'||e.srcArrow==='none'))||
    (e.src===dst&&e.dst===src&&(e.srcArrow!=='none'||e.dstArrow==='none'))
}

export const targetLabel=on=>on?on.node??`${on.src} → ${on.dst}`:'Whole diagram'

// Non-empty groups in the given order; records without a valid status come last.
export function byStatus(records,order){
  return [...order,undefined].map(status=>[status,records.filter(r=>r.status===status)]).filter(([,items])=>items.length)
}

// Compare against the viewer's local calendar day; never store the result.
export function overdue({status,due},now=new Date()){
  const today=[now.getFullYear(),now.getMonth()+1,now.getDate()].map(part=>String(part).padStart(2,'0')).join('-')
  return status==='open'&&!!due&&due<today
}
