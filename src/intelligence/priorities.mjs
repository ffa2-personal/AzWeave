import {checks} from './guidance.mjs'

// What to raise first after a review. The order is fixed and explained here so
// that MCP and Studio always agree. The findings themselves are never shortened.
//   0  declared values contradict each other
//   1  the answer can change the design
//   2  access, sizing and prerequisites
//   3  general checks
// Customer items need someone's answer: a need, a limit, an owner or an approval.
// Team items are how the design meets it, which is ours to work out.
const customer=rank=>({rank,audience:'customer'}),team=rank=>({rank,audience:'team'})
export const ranking={
  'residency-region':customer(0),'sensitive-public':customer(0),'auth-without-identity':team(0),
  restore:customer(1),'rpo-redundancy':team(1),'availability-redundancy':team(1),
  'residency-unplaced':team(1),'backup-target':team(1),'web-baseline':customer(1),
  'least-privilege':customer(2),'agent-access':customer(2),capacity:customer(2),
  'managed-sql':team(2),'gateway-access':team(2),'front-door-origin':team(2),'content-safety':team(2),
  'private-dns':team(2),'network-ownership':customer(2),delivery:team(2),'repeat-delivery':team(2),
  observability:team(3),'landing-zone':customer(3),governance:customer(3),'analytics-cost':customer(3),
  'rag-evaluation':team(3),'identity-unused':team(3),'flow-labels':team(3),isolated:team(3)
}
// What an answer is about. One entry per topic keeps a repeated check from
// reading as many problems.
export const topics={
  restore:'recovery','rpo-redundancy':'recovery','backup-target':'recovery',
  'web-baseline':'availability','availability-redundancy':'availability',capacity:'load',
  'residency-region':'data location','residency-unplaced':'data location',
  'sensitive-public':'exposure','front-door-origin':'exposure','gateway-access':'exposure','private-dns':'exposure',
  'least-privilege':'access','agent-access':'access','managed-sql':'access','app-sql-identity':'access','auth-without-identity':'access','identity-unused':'access',
  delivery:'messages','repeat-delivery':'messages',observability:'operations',
  'network-ownership':'ownership','landing-zone':'ownership',governance:'ownership','analytics-cost':'cost',
  'content-safety':'AI quality and safety','rag-evaluation':'AI quality and safety','flow-labels':'drawing',isolated:'drawing'
}
// Checks that look at a whole kind of component raise one finding for all of
// them. The others raise one for each component or connection.
const whole=new Set(checks.filter(({match})=>!match.src&&!['unlabeled','isolated'].includes(match)).map(({id})=>id))
// A stable name for an open item, to say what an answer covers.
export const itemRef=({record,rule,ids,operation})=>record?'question:'+record:whole.has(rule)?rule:
  `${rule}@${operation?'operation:'+operation:ids.length===2?ids.join(' -> '):ids.join(', ')}`

// Two rules that ask about the same access. The first open one speaks for both.
const sameConcern={'app-sql-identity':'managed-sql'}
const closed={question:['answered','dropped'],decision:['agreed']}

export function prioritize(findings,model,settled=[]){
  const questions=model?.questions??[],decisions=model?.decisions??[],used=new Set(),items=[]
  for(const f of findings){
    const {tracked,likely}=f
    if(tracked&&closed[tracked.kind].includes(tracked.status))continue
    // Dependency rules name prerequisites that the delivery team confirms.
    const place=f.state==='contradicted'?team(0):{...ranking[f.id]??team(2),...(f.audience&&{audience:f.audience})}
    const guess=!tracked&&place.rank>0&&likely
    const record=(tracked?.kind==='question'||guess)&&questions.find(q=>q.id===(tracked??likely).id)
    const twin=place.rank>0&&items.find(i=>i.rule===sameConcern[f.id]&&i.ids.join()===f.ids.join())
    if(twin&&(!record||!twin.record||twin.record===record.id)){
      twin.also=[...twin.also??[],f.id]
      if(record&&!twin.record){
        used.add(record.id)
        Object.assign(twin,{question:record.text,record:record.id,...(guess&&{match:'likely'})})
      }
      continue
    }
    if(record){
      if(used.has(record.id))continue
      used.add(record.id)
    }
    items.push({rule:f.id,title:f.title,question:record?.text||f.question,why:f.rationale,ids:f.ids,
      ...(f.operation&&{operation:f.operation}),...(record&&{record:record.id}),...(record&&guess&&{match:'likely'}),...place})
  }
  // A question someone chose to record matters even if no rule asks it. When a
  // declared fact settled its rule, it keeps that rule's place until someone closes it.
  for(const q of questions)if(q.status==='open'&&!used.has(q.id)&&!items.some(i=>i.record===q.id)){
    const ids=q.on?.node?[q.on.node]:q.on?.src?[q.on.src,q.on.dst]:[]
    const answered=q.rule&&settled.some(s=>s.id===q.rule&&ids.every(id=>s.ids.includes(id)))
    items.push({title:q.text,question:q.text,why:'Recorded as an open question in this design.',
      ids,record:q.id,...(answered&&ranking[q.rule]||customer(1))})
  }
  // What someone recorded for the customer comes before a general check.
  const weight=i=>i.rank&&i.record&&i.audience==='customer'?.5:i.rank
  items.sort((a,b)=>weight(a)-weight(b))
  const ask=items.find(i=>i.audience==='customer')??null
  const titles=status=>decisions.filter(d=>d.status===status).map(({id,title})=>({id,title}))
  return {conflicts:items.filter(i=>i.rank===0),ask,remaining:items.length-(ask?1:0),items:items.map(({why,question,...item})=>item),
    agreed:titles('agreed'),proposed:titles('proposed')}
}

// Services that pass a request on. The caller to ask about is whoever is behind them.
const relays=new Set(['azure.front-door','azure.application-gateway','azure.api-management','azure.load-balancer','azure.firewall','azure.private-endpoint'])
// Who reaches what, with the relays in between: {src,dst,via}.
function routes({edges,review}){
  const relay=new Set(review.nodes.filter(n=>relays.has(n.service?.service)).map(n=>n.id))
  const calls=edges.filter(e=>(e.srcArrow==='none')!==(e.dstArrow==='none')).map(e=>e.dstArrow==='none'?[e.dst,e.src]:[e.src,e.dst])
  const found=[]
  const walk=(src,at,via)=>{
    for(const [from,to] of calls){
      if(from!==at||to===src||via.includes(to))continue
      if(relay.has(to))walk(src,to,[...via,to])
      else found.push({src,dst:to,via})
    }
  }
  // A relay that nothing calls is itself the caller.
  for(const src of new Set(calls.map(([from])=>from)))if(!relay.has(src)||!calls.some(([,to])=>to===src))walk(src,src,[])
  return {calls,found}
}

// What to ask the customer first because the design changed. The review itself
// ranks the whole design and cannot know which answer is new. In order: an item
// on a new connection, who confirms a new caller of an existing component, then
// a new item or one about an added component or replaced service.
export function raisedByChange({before,after,components,connections,services}){
  const {shapes,model}=after,{priorities,findings}=after.review
  const added=new Set(connections.added)
  const changed=new Set([...components.added,...services])
  const key=i=>i.record??[i.rule,i.operation].join(),known=new Set(before.review.priorities.items.map(key))
  const items=priorities.items.filter(i=>i.audience==='customer')
  const asked=item=>{
    if(!item)return
    const found=findings.find(f=>f.id===item.rule&&f.operation===item.operation&&f.ids.join()===item.ids.join())
    const record=model?.questions?.find(q=>q.id===item.record)
    return {...(item.rule&&{rule:item.rule}),...(item.record&&{record:item.record}),ids:item.ids,
      question:record?.text??found.question,why:found?.rationale??'Recorded as an open question on what changed.'}
  }
  // A question that was already open and only moved is not what the change raised.
  const direct=items.find(i=>i.ids.length===2&&added.has(i.ids.join(' -> '))&&!(i.record&&known.has(key(i))))
  if(direct)return asked(direct)
  // Only a question on the new route settles who approves it. A decision there
  // often just records the change, and an open question was returned above.
  const settled=new Set((model?.questions??[]).filter(q=>q.on?.src).map(q=>q.on.src+' -> '+q.on.dst))
  const name=id=>(shapes.find(n=>n.id===id)?.label||id).replace(/\s+/g,' ').trim()
  const now=routes(after),earlier=routes(before)
  // A component moved into or out of a boundary keeps its last key.
  const leaf=id=>id.slice(id.lastIndexOf('.')+1)
  const same=id=>before.shapes.find(n=>n.id===id)?.id??(moved=>moved.length===1?moved[0].id:undefined)(before.shapes.filter(n=>components.removed.includes(n.id)&&leaf(n.id)===leaf(id)))
  const person=(design,id)=>design.shapes.find(n=>n.id===id)?.type==='person'
  const callers=now.found.filter(({src,dst,via})=>{
    const was=same(dst),hops=[src,...via,dst].slice(1).map((to,i)=>[src,...via][i]+' -> '+to)
    if(!was||hops.some(hop=>added.has(hop)&&settled.has(hop)))return false
    const old=earlier.found.filter(route=>route.dst===was).map(route=>route.src)
    // The same caller after a move, or a person who only got a new name.
    return !old.includes(same(src))&&!(person(after,src)&&old.some(id=>components.removed.includes(id)&&person(before,id)))
  })
  // People first, then a component that passes requests on: both expose the most.
  const weight=({src,dst})=>(person(after,src)?2:0)+(now.calls.some(([from])=>from===dst)?1:0)
  const [found]=callers.sort((a,b)=>weight(b)-weight(a))
  if(found)return {ids:[found.src,found.dst],...(found.via.length&&{via:found.via}),
    question:`${name(found.src)} now ${found.via.length?`reaches ${name(found.dst)} through ${found.via.map(name).join(' and ')}`:`connects directly to ${name(found.dst)}`}. Who confirms that access, and how is the caller identified and limited?`,
    why:'This route is new, so earlier answers about access and exposure covered a different path.'}
  return asked(items.find(i=>!known.has(key(i))||i.ids.some(id=>changed.has(id))))
}

// The open items as two short lists: what only the customer can answer, and our
// own work by topic. Every item is in one of them, under a ref that a record
// tool accepts in settles.
export function openLists({priorities:{items},findings,model}){
  const text=item=>model?.questions?.find(q=>q.id===item.record)?.text??findings.find(f=>f.id===item.rule&&f.operation===item.operation&&f.ids.join()===item.ids.join())?.question??item.title
  const group=list=>{
    const groups=new Map()
    for(const item of list){
      const ref=item.record?itemRef(item):item.rule
      groups.set(ref,[...groups.get(ref)??[],item])
    }
    return [...groups].map(([ref,all])=>({ref,...(topics[all[0].rule]&&{topic:topics[all[0].rule]}),question:all.length>1?all[0].title+'.':text(all[0]),
      ...(!all[0].record&&{on:[...new Set(all.map(item=>itemRef(item).split('@')[1]??item.ids).flat())]})}))
  }
  const us=new Map()
  for(const {topic='dependencies',...check} of group(items.filter(i=>i.audience==='team')))us.set(topic,[...us.get(topic)??[],check])
  return {forCustomer:group(items.filter(i=>i.audience==='customer')),forUs:[...us].map(([topic,checks])=>({topic,checks}))}
}

// What a change closed, changed and opened, with what to ask next.
export function progress(before,after){
  const read=report=>new Map(report.priorities.items.map(item=>[itemRef(item),item]))
  const [was,now]=[read(before),read(after)],open=rule=>[...now.values()].some(item=>!item.record&&item.rule===rule)
  // A rule that is gone everywhere is named once.
  const names=(list,all)=>[...new Set(list.map(([ref,item])=>item.record||!all(item.rule)?ref:item.rule))]
  const {forCustomer,forUs}=openLists(after),{ask}=after.priorities
  const questions=report=>new Map((report.model?.questions??[]).map(q=>[q.id,q.text])),[old,current]=[questions(before),questions(after)]
  return {closed:names([...was].filter(([ref])=>!now.has(ref)),rule=>!open(rule)),
    changed:[...now].filter(([ref,item])=>item.record&&was.has(ref)&&old.get(item.record)!==current.get(item.record)).map(([ref])=>ref),
    added:names([...now].filter(([ref])=>!was.has(ref)),rule=>![...was.values()].some(item=>!item.record&&item.rule===rule)),
    stillOpen:{customer:forCustomer.length,topicsForUs:forUs.length},...(ask&&{ask:{ref:itemRef(ask),question:ask.question}})}
}

// The same review without the inventory, evidence and sources. Every open item,
// warning and gap stays, and so does a note of what this review never checks.
export function summarize({priorities,findings,settled,warnings,dependencies,model}){
  const {forCustomer,forUs}=openLists({priorities,findings,model}),count=(n,one,many)=>n+' '+(n===1?one:many)
  const {conflicts,ask,remaining,items,agreed,proposed}=priorities
  const finding=item=>findings.find(f=>f.id===item.rule&&f.operation===item.operation&&f.ids.join()===item.ids.join())
  const question=item=>model?.questions?.find(q=>q.id===item.record)?.text??finding(item)?.question
  // Assistants told "no questions" dropped this one, although it is for the customer.
  const more=[forCustomer.length>1&&count(forCustomer.length-1,'more question','more questions')+' for the customer',forUs.length&&count(forUs.length,'topic','topics')+' for us'].filter(Boolean).join(' and ')
  const closing=ask&&{endReplyWith:`Ask the customer first: ${ask.question}${ask.record&&!ask.rule?'':' '+ask.why}${more&&` ${more[0].toUpperCase()+more.slice(1)}.`}`,
    endReplyNote:'For the user to ask their customer. Include it even in a quick sketch or when the user wants no questions.'}
  return {...closing,conflicts:conflicts.map(({rule,title,ids})=>({rule,title,ids})),ask,remaining,forCustomer,forUs,
    items:items.map(item=>({...(item.rule&&{rule:item.rule}),...(item.record&&{record:item.record}),...(item.operation&&{operation:item.operation}),
      ...(item.also&&{also:item.also}),question:question(item),...(item.match&&{match:item.match,reviewQuestion:finding(item)?.question}),
      ids:item.ids,...(finding(item)?.via&&{via:finding(item).via}),audience:item.audience})),
    agreed,proposed,
    // Questions a declared fact already answers, for the reviewer to check. Not open items.
    ...(settled?.length&&{settled:settled.map(({id,ids,fact})=>({rule:id,ids,fact}))}),
    warnings,outsideDependencyRules:dependencies?.unsupported??null,
    notChecked:['Deployed Azure resources: this reads the declared diagram only.','Layout: check_layout.','Requirements in a companion: evaluate_architecture.',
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
