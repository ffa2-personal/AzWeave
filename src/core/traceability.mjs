// Requirement traceability: the explicit links of a companion, resolved against
// the base graph (docs/specs/SDA-02-traceability.md). Pure and deterministic.
// A link records where a requirement is addressed, never that it is met, and
// nothing is ever matched by label.
import {joins,targetLabel} from './records.mjs'
import {endpoints} from './visibility.mjs'
export {endpoints}

export const pairKey=(src,dst)=>JSON.stringify([src,dst])
const kindOf=target=>Object.entries(target)[0]
// One address per target. An edge without an index names every parallel edge.
export function targetKey(target){
  const [kind,value]=kindOf(target)
  return JSON.stringify(kind==='edge'?[kind,value.src,value.dst,value.index??null]:[kind,value])
}
export function describe(target){
  const [kind,value]=kindOf(target)
  // The scope of a prohibition by value (architecture-spec.mjs).
  if(kind==='connections')return 'any connection'
  return kind==='edge'?`connection ${value.src} → ${value.dst}${value.index==null?'':` [${value.index}]`}`:`${kind} ${value}`
}
const arrowOf=({srcArrow,dstArrow})=>dstArrow==='none'?(srcArrow&&srcArrow!=='none'?'<-':'--'):srcArrow&&srcArrow!=='none'?'<->':'->'
function group(items,key){
  const groups=new Map()
  for(const item of items??[]){
    const id=key(item)
    if(groups.has(id))groups.get(id).push(item)
    else groups.set(id,[item])
  }
  return groups
}
const sorted=values=>[...new Set(values)].sort()
const byKey=(a,b)=>a.key<b.key?-1:a.key>b.key?1:0
const byId=(a,b)=>a.id<b.id?-1:a.id>b.id?1:0

export const coverageText=({traced,eligible,fraction})=>eligible?`${traced}/${eligible} (${Math.round(fraction*100)}%)`:'N/A'

// Editing, diagnostics and traceability must agree on whether an index in
// the rendered graph can address a declaration in the source.
export function connectionPairs(edges,connections){
  const drawn=group(edges,edge=>pairKey(...endpoints(edge.srcMember||edge.dstMember?{
    ...edge,
    src:edge.srcMember?edge.src+'.'+edge.srcMember:edge.src,
    dst:edge.dstMember?edge.dst+'.'+edge.dstMember:edge.dst
  }:edge)))
  const declared=group(connections.map((connection,index)=>({connection,index})),({connection:{src,dst}})=>pairKey(src,dst))
  const pairs=new Map()
  // A wildcard can replace a deleted edge with another of the same direction,
  // so equal counts alone cannot establish which declaration survived. Only
  // consider unmatched patterns: a quoted literal "*" can be a real node.
  const sources=new Set(),destinations=new Set()
  let anyPair=false
  for(const [key,items] of declared){
    if(drawn.get(key)?.length===items.length)continue
    const {src,dst}=items[0].connection
    if(src.includes('*')&&dst.includes('*'))anyPair=true
    else if(src.includes('*'))destinations.add(dst)
    else if(dst.includes('*'))sources.add(src)
  }
  for(const key of new Set([...drawn.keys(),...declared.keys()])){
    const members=drawn.get(key)??[],found=declared.get(key)??[]
    const matched=found.length===members.length&&!anyPair&&!sources.has(found[0].connection.src)&&
      !destinations.has(found[0].connection.dst)&&members.every((edge,i)=>arrowOf(edge)===found[i].connection.arrow)
    pairs.set(key,{members,found,matched})
  }
  return pairs
}

// Operation names are scoped to the whole model. A duplicate or an
// unmatched declaration cannot safely be resolved by endpoints alone.
export function operationEdges(edges,connections){
  const result=new Map(),seen=new Set()
  for(const {members,found,matched} of connectionPairs(edges,connections).values()){
    found.forEach(({connection:{operation}},i)=>{
      if(!operation)return
      if(seen.has(operation))result.delete(operation)
      else if(matched)result.set(operation,members[i])
      seen.add(operation)
    })
  }
  return result
}
export function operationEdge(edges,connections,operation){
  return operationEdges(edges,connections).get(operation)
}

// `spec` is the result of parseSpec, `inventory` the rendered {shapes, edges} of
// the base view and `model` the compiled model, or nothing before the design.
// A node resolves by its full rendered ID, a decision or question by record ID
// and an edge by its ordered pair and zero-based index among the connections
// declared from src to dst, in compiled order. The reverse direction never
// matches. Returns each link with its resolution, the links of each requirement
// and the requirements of each target, coverage, decisions that no requirement
// links to, the graph facts impact() compares, and one diagnostic per bad link.
export function trace(spec,inventory,model){
  const diagnostics=[],links=[],firsts=new Map(),byTarget=new Map()
  const report=(code,pointer,message)=>{diagnostics.push({code,pointer,message})}
  const valid=!!spec&&!spec.diagnostics?.length
  if(!valid)report('invalid-spec','','Correct the companion before tracing it. No link was read.')
  const requirements=valid?spec.requirements??[]:[],entries=valid?spec.links??[]:[]
  const byRequirement=new Map(requirements.map(requirement=>[requirement.id,[]]))
  const edges=inventory?.edges??[],shapes=group(inventory?.shapes,shape=>shape.id)
  const operations=model?.connections?.some(c=>c.operation)?operationEdges(edges,model.connections):new Map()
  const records={decision:group(model?.decisions,record=>record.id),question:group(model?.questions,record=>record.id)}
  const pairs=new Map()
  // Pair a rendered edge with its model connection only when the two lists for
  // the pair agree; wildcards and implicit edges leave the mapping unknown.
  for(const [key,{members,found,matched}] of connectionPairs(edges,model?.connections??[])){
    if(!members.length)continue
    pairs.set(key,members.map((edge,i)=>{
      const {src,dst,arrow,...fields}=matched?found[i].connection:{}
      return {edge,connection:matched?found[i].index:null,
        print:JSON.stringify([edge.label??'',arrowOf(edge),matched?Object.entries(fields).sort():null])}
    }))
  }
  entries.forEach(({requirement,target},index)=>{
    const pointer=`/links/${index}`,key=targetKey(target),[kind,value]=kindOf(target),pair=requirement+'\n'+key
    const link={requirement,target,key,pointer,resolved:false,covers:false}
    const fail=(code,message,at='/target')=>{
      link.problem=code
      report(code,pointer+at,message)
    }
    links.push(link)
    if(!byRequirement.has(requirement))return fail('unknown-requirement',`No requirement "${requirement}" in the companion.`,'/requirement')
    if(firsts.has(pair))return fail('duplicate-link',`Requirement ${requirement} is already linked to ${describe(target)} at /links/${firsts.get(pair)}. Remove one.`,'')
    firsts.set(pair,index)
    byRequirement.get(requirement).push(index)
    if(byTarget.has(key))byTarget.get(key).push(index)
    else byTarget.set(key,[index])
    if(kind==='edge'){
      const members=pairs.get(pairKey(value.src,value.dst))??[],member=members[value.index]
      if(!member)return fail('missing-target',members.length?
        `${value.src} → ${value.dst} has ${members.length} ${members.length>1?'connections':'connection'}, so there is no index ${value.index}. Use ${members.length>1?`0 to ${members.length-1}`:'0'}.`:
        `No connection ${value.src} → ${value.dst} in the base diagram.${pairs.has(pairKey(value.dst,value.src))?` ${value.dst} → ${value.src} exists, but a link never matches the reverse direction.`:''} If an end was renamed, edit this link and review it.`)
      return Object.assign(link,{resolved:true,covers:true,edge:member.edge.id,connection:member.connection})
    }
    const found=(kind==='node'?shapes:records[kind]).get(value)??[]
    if(found.length>1)return fail('ambiguous-target',`${found.length} ${kind}s share the ID "${value}". Give each its own ID.`)
    if(!found.length)return fail('missing-target',kind==='node'?
      `No node "${value}" in the base diagram. Use its full dotted ID. If it was renamed, edit this link and review it; a link is never matched by label.`:
      `No ${kind} "${value}" in the architecture source. Record it there or remove this link.`)
    link.resolved=true
    if(kind==='node')return link.covers=true
    const [{status,on}]=found
    if(on?.operation&&!operations.has(on.operation)){
      link.resolved=false
      return fail('missing-target',`No unique base connection for operation "${on.operation}" on ${kind} "${value}".`)
    }
    if(status)link.status=status
    if(kind==='question')return
    // Only an agreed decision supplies coverage; any other is context.
    link.covers=status==='agreed'
    if(on)link.on=on
  })
  const rows=requirements.map(({id,status,priority})=>{
    const own=byRequirement.get(id)
    return {id,eligible:status==='agreed'&&priority==='mandatory',traced:own.some(index=>links[index].covers),links:own}
  })
  const eligible=rows.filter(row=>row.eligible),traced=eligible.filter(row=>row.traced).length
  const present=on=>on.operation?Number(operations.has(on.operation)):
    on.node!==undefined?shapes.get(on.node)?.length??0:edges.filter(edge=>joins(edge,on.src,on.dst)).length
  return {
    links,requirements:rows,
    targets:Array.from(byTarget,([key,own])=>({key,target:links[own[0]].target,resolved:links[own[0]].resolved,
      requirements:sorted(own.map(index=>links[index].requirement)),links:own})).sort(byKey),
    coverage:{traced,eligible:eligible.length,fraction:eligible.length?traced/eligible.length:null,untraced:eligible.filter(row=>!row.traced).map(row=>row.id)},
    orphanDecisions:[...records.decision.keys()].filter(id=>!byTarget.has(targetKey({decision:id}))).sort(),
    graph:{
      nodes:[...shapes.keys()].sort(),
      edges:Array.from(pairs,([key,members])=>({key,pair:JSON.parse(key),members:members.map(member=>member.print)})).sort(byKey),
      decisions:Array.from(records.decision,([id,[{status,on}]])=>({id,status,on,found:on?present(on):undefined})),
      questions:Array.from(records.question,([id,[{status}]])=>({id,status}))
    },
    diagnostics
  }
}

// Which requirements to review again after a change. `before` and `after` are
// trace() results. `changes` lists targets a semantic diff found changed, as
// {target, reason?, message?}; an edge target without an index covers every
// parallel edge, and {goal: key} reaches the requirements whose goalRef names
// that goal. A supplied change reaches a linked target only when it is present
// on both sides: one that was removed or added says so already. `renames` is an
// explicit node ID mapping as {from, to}; it only words the suggested edit, and
// a dangling link is never rewritten or rematched. `specs` is the parseSpec
// result of each side; with it a requirement that was added, removed, reworded,
// given another priority, status or verification method, or linked or checked
// differently is listed under the target {requirement: id}. Returns sorted
// unique requirement IDs and the changed targets with a reason: removed, added,
// reconfirm (parallel edges changed order or membership), status, dependency
// (the `on` target of a linked decision), statement, acceptance, priority,
// links, verification, checks or one supplied.
export function impact(before,after,{changes=[],renames=[],specs}={}){
  const sides=[before,after].map(index=>({
    targets:new Map(index.targets.map(entry=>[entry.key,entry])),
    node:new Set(index.graph.nodes),
    pairs:new Map(index.graph.edges.map(({key,members})=>[key,members])),
    decision:new Map(index.graph.decisions.map(record=>[record.id,record])),
    question:new Map(index.graph.questions.map(record=>[record.id,record]))
  }))
  const [,now]=sides,hits=new Map()
  const keys=new Map(sides.flatMap(side=>Array.from(side.targets,([key,entry])=>[key,entry.target])))
  const linked=key=>sides.flatMap(side=>side.targets.get(key)?.requirements??[])
  function add(target,reason,message,extra){
    const key=targetKey(target),id=key+'\n'+reason
    if(!hits.has(id))hits.set(id,{key,target,reason,message,requirements:sorted(linked(key)),...extra})
  }
  const members=(side,{src,dst})=>side.pairs.get(pairKey(src,dst))??[]
  const exists=(side,target)=>{
    const [kind,value]=kindOf(target)
    return kind==='edge'?value.index<members(side,value).length:side[kind].has(value)
  }
  const renamed=id=>{
    const rename=renames.find(({from})=>id===from||id.startsWith(from+'.'))
    return rename?rename.to+id.slice(rename.from.length):id
  }
  function removed(target){
    const [kind,value]=kindOf(target)
    const next=kind==='node'?{node:renamed(value)}:kind==='edge'?{edge:{...value,src:renamed(value.src),dst:renamed(value.dst)}}:target
    const suggest=targetKey(next)!==targetKey(target)&&exists(now,next)?next:undefined
    const dangling=after.targets.find(entry=>entry.key===targetKey(target))?.links.map(index=>after.links[index].pointer)
    add(target,'removed',`${describe(target)} is no longer in the ${kind==='node'||kind==='edge'?'base diagram':'architecture source'}. `+(suggest?
      `A rename maps it to ${describe(suggest)}. Edit the link in the companion and review it.`:
      `If it was renamed, edit the link in the companion and review it; a link is never matched by label.`),{...(suggest&&{suggest}),...(dangling&&{dangling})})
  }
  for(const [key,target] of keys){
    const [kind,value]=kindOf(target),[was,is]=sides.map(side=>exists(side,target))
    if(was&&!is)removed(target)
    else if(is&&!was)add(target,'added',`${describe(target)} is now in the ${kind==='node'||kind==='edge'?'base diagram':'architecture source'}.`)
    else if(!is)continue
    else if(kind==='edge'){
      const [old,current]=sides.map(side=>members(side,value))
      // With one connection the index cannot name another; with several, any change might.
      if(old.length!==current.length||(current.length>1&&old.some((print,i)=>print!==current[i])))
        add(target,'reconfirm',`The connections ${value.src} → ${value.dst} changed order or membership. Confirm that index ${value.index} still names the intended one.`)
    }else if(kind!=='node'){
      const [old,current]=sides.map(side=>side[kind].get(value))
      if(old.status!==current.status)add(target,'status',`${describe(target)} changed from ${old.status??'no status'} to ${current.status??'no status'}.`)
      if(kind!=='decision'||JSON.stringify([old.on,old.found])===JSON.stringify([current.on,current.found]))continue
      const on=current.on??old.on,moved=JSON.stringify(old.on)!==JSON.stringify(current.on)
      add(target,'dependency',moved?`Decision ${value} is now recorded on ${targetLabel(current.on)}, not ${targetLabel(old.on)}.`:
        `${targetLabel(on)}, which decision ${value} is recorded on, ${current.found?'changed':'is no longer in the base diagram'}.`,{dependency:on})
    }
  }
  for(const {target:changed,reason='changed',message} of changes){
    const [kind,value]=kindOf(changed)
    if(kind==='goal'){
      add(changed,reason,message??`${describe(changed)} changed.`,{requirements:sorted((specs??[]).flatMap(spec=>spec.goals.find(goal=>goal.key===value)?.requirements??[]))})
      continue
    }
    const hit=target=>{
      const [other,found]=kindOf(target)
      if(kind==='edge'&&other==='edge'&&found.operation)return found.operation===value.operation
      return other===kind&&(kind==='edge'?found.src===value.src&&found.dst===value.dst&&(value.index==null||found.index==null||found.index===value.index):found===value)
    }
    for(const target of keys.values())if(hit(target)&&sides.every(side=>exists(side,target)))add(target,reason,message??`${describe(target)} changed.`)
    // A linked decision depends on the node or connection it is recorded on.
    for(const side of sides)for(const {id,on} of side.decision.values()){
      if(!on||!keys.has(targetKey({decision:id}))||!hit(on.node!==undefined?{node:on.node}:{edge:on}))continue
      add({decision:id},'dependency',`${targetLabel(on)}, which decision ${id} is recorded on, changed.`,{dependency:on})
    }
  }
  // The companion itself: a requirement that came, went, or changed what it asks or where it is addressed.
  if(specs){
    const [old,current]=specs.map(spec=>new Map(spec.requirements.map(record=>[record.id,record])))
    const own=specs.map(spec=>group(spec.links,link=>link.requirement))
    for(const id of new Set([...old.keys(),...current.keys()])){
      const was=old.get(id),is=current.get(id),target={requirement:id},name=describe(target)
      const note=(reason,message)=>add(target,reason,message,{requirements:[id]})
      if(!was||!is){
        note(is?'added':'removed',`${name} ${is?'was added to':'is no longer in'} the companion.`)
        continue
      }
      if(was.status!==is.status)note('status',`${name} changed from ${was.status} to ${is.status}.`)
      if(was.priority!==is.priority)note('priority',`${name} changed priority from ${was.priority} to ${is.priority}.`)
      for(const field of ['statement','acceptance'])if(was[field]!==is[field])
        note(field,`The ${field} of ${name} ${was[field]===undefined?'was added':is[field]===undefined?'was removed':'changed'}.`)
      const ends=own.map(links=>new Map((links.get(id)??[]).map(link=>[targetKey(link.target),link.target])))
      const [lost,gained]=ends.map((mine,i)=>[...mine].filter(([key])=>!ends[1-i].has(key)).map(([,linked])=>describe(linked)))
      if(lost.length||gained.length)note('links',`${name} ${[gained.length&&`is now linked to ${gained.join(', ')}`,
        lost.length&&`is no longer linked to ${lost.join(', ')}`].filter(Boolean).join(' and ')}.`)
      if(was.verification!==is.verification)note('verification',`${name} is now verified by ${is.verification}, not ${was.verification}.`)
      // A check that came, went or expects something else changes what the requirement is held to.
      const held=specs.map(spec=>JSON.stringify((spec.checks??[]).filter(check=>check.requirement===id).sort(byId)))
      if(held[0]!==held[1])note('checks',`The checks of ${name} changed.`)
      const pins=specs.map(spec=>JSON.stringify((spec.policyBindings??[]).filter(binding=>binding.requirement===id).sort(byId)))
      if(pins[0]!==pins[1])note('policyBindings',`The policy bindings of ${name} changed.`)
    }
  }
  const targets=[...hits.values()].filter(entry=>entry.requirements.length).sort((a,b)=>byKey(a,b)||(a.reason<b.reason?-1:a.reason>b.reason?1:0))
  return {requirements:sorted(targets.flatMap(entry=>entry.requirements)),targets}
}
