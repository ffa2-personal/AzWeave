// What to raise first after a review. The order is fixed and explained here so
// that MCP and Studio always agree. The findings themselves are never shortened.
//   0  declared values contradict each other
//   1  the answer can change the design
//   2  access, sizing and prerequisites
//   3  general checks
// Customer items need someone's answer. Team items are ours to verify.
const customer=rank=>({rank,audience:'customer'}),team=rank=>({rank,audience:'team'})
export const ranking={
  'residency-region':customer(0),'sensitive-public':customer(0),'auth-without-identity':team(0),
  restore:customer(1),'rpo-redundancy':customer(1),'availability-redundancy':customer(1),
  'residency-unplaced':customer(1),'backup-target':customer(1),'web-baseline':customer(1),
  'least-privilege':customer(2),'agent-access':customer(2),capacity:customer(2),
  'managed-sql':team(2),'gateway-access':team(2),'front-door-origin':team(2),'content-safety':team(2),
  'private-dns':team(2),'network-ownership':customer(2),delivery:team(2),'repeat-delivery':team(2),
  observability:customer(3),'landing-zone':customer(3),governance:customer(3),'analytics-cost':customer(3),
  'rag-evaluation':customer(3),'identity-unused':team(3),'flow-labels':team(3),isolated:team(3)
}
const closed={question:['answered','dropped'],decision:['agreed']}

export function prioritize(findings,model,settled=[]){
  const questions=model?.questions??[],decisions=model?.decisions??[],used=new Set(),items=[]
  for(const f of findings){
    const {tracked}=f
    if(tracked&&closed[tracked.kind].includes(tracked.status))continue
    // Dependency rules name prerequisites that the delivery team confirms.
    const place=f.state==='contradicted'?team(0):ranking[f.id]??team(2)
    const record=tracked?.kind==='question'&&questions.find(q=>q.id===tracked.id)
    if(record){
      if(used.has(record.id))continue
      used.add(record.id)
    }
    items.push({rule:f.id,title:f.title,question:record?.text||f.question,why:f.rationale,ids:f.ids,
      ...(f.operation&&{operation:f.operation}),...(record&&{record:record.id}),...place})
  }
  // A question someone chose to record matters even if no rule asks it. When a
  // declared fact settled its rule, it keeps that rule's place until someone closes it.
  for(const q of questions)if(q.status==='open'&&!used.has(q.id)&&!items.some(i=>i.record===q.id)){
    const ids=q.on?.node?[q.on.node]:q.on?.src?[q.on.src,q.on.dst]:[]
    const answered=q.rule&&settled.some(s=>s.id===q.rule&&ids.every(id=>s.ids.includes(id)))
    items.push({title:q.text,question:q.text,why:'Recorded as an open question in this design.',
      ids,record:q.id,...(answered&&ranking[q.rule]||customer(1))})
  }
  items.sort((a,b)=>a.rank-b.rank)
  const ask=items.find(i=>i.audience==='customer')??null
  const titles=status=>decisions.filter(d=>d.status===status).map(({id,title})=>({id,title}))
  return {conflicts:items.filter(i=>i.rank===0),ask,remaining:items.length-(ask?1:0),items:items.map(({why,question,...item})=>item),
    agreed:titles('agreed'),proposed:titles('proposed')}
}

// The same review without the inventory, evidence and sources. Every open item,
// warning and gap stays, and so does a note of what this review never checks.
export function summarize({priorities,findings,settled,warnings,dependencies,model}){
  const {conflicts,ask,remaining,items,agreed,proposed}=priorities
  const question=item=>model?.questions?.find(q=>q.id===item.record)?.text??
    findings.find(f=>f.id===item.rule&&f.operation===item.operation&&f.ids.join()===item.ids.join())?.question
  // Assistants told "no questions" dropped this one, although it is for the customer.
  const closing=ask&&{endReplyWith:`Ask the customer first: ${ask.question} ${ask.why}${remaining?` ${remaining} more open item${remaining===1?'':'s'}.`:''}`,
    endReplyNote:'For the user to ask their customer. Include it even in a quick sketch or when the user wants no questions.'}
  return {...closing,conflicts:conflicts.map(({rule,title,ids})=>({rule,title,ids})),ask,remaining,
    items:items.map(item=>({...(item.rule&&{rule:item.rule}),...(item.record&&{record:item.record}),...(item.operation&&{operation:item.operation}),
      question:question(item),ids:item.ids,audience:item.audience})),
    agreed,proposed,
    // Questions a declared fact already answers, for the reviewer to check. Not open items.
    ...(settled?.length&&{settled:settled.map(({id,ids,fact})=>({rule:id,ids,fact}))}),
    warnings,outsideDependencyRules:dependencies?.unsupported??null,
    notChecked:['Layout: check_layout.','Requirements in a companion: evaluate_architecture.',
      // Dependency rules read declared services, which only .azweave has.
      ...(dependencies?[]:['Service dependencies: only .azweave declares services. Use architecture_guidance.'])],
    more:'Evidence and sources: finding: "<rule>". Everything: detail: "full".'}
}

export function oneFinding({findings,settled=[]},id){
  const found=findings.filter(f=>f.id===id),answered=settled.filter(s=>s.id===id)
  if(answered.length)return {findings:found,settled:answered}
  if(!found.length)throw Error(`No finding ${JSON.stringify(id)}. Findings here: ${[...new Set(findings.map(f=>f.id))].join(', ')||'none'}.`)
  return {findings:found}
}
