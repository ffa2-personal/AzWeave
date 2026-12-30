import {inspectArchitecture} from './inspect.mjs'
import {readStory} from './story-source.mjs'
import {serviceFields,boundaryFields,fieldsFor,latestAzWeaveVersion} from './azweave.mjs'
import {targetLabel} from './records.mjs'
import {catalogEntry} from '../intelligence/services.mjs'
import {parseSpec} from './architecture-spec.mjs'
import {trace,impact,operationEdges,endpoints} from './traceability.mjs'
import {intentChanges} from './intent-impact.mjs'
import {resolvePolicies,policySections} from '../intelligence/policy-packs.mjs'
import {inferRenames} from './renames.mjs'

// What changed in the architecture between two sources, not in their text.
// Positions, ports, canvas and routing metadata never appear: only the
// compiled shapes, edges and model are compared. The result is deterministic,
// sorted by ID and free of timestamps, so callers can store and compare it.
// A side can carry `spec`, the content of its requirements companion; the
// result then names the requirements to review again (traceability.mjs).

// Compare the union of connection attributes across supported versions.
// Operation is already the identity used by numbered().
const edgeFields=fieldsFor(latestAzWeaveVersion).edgeFields.filter(field=>field!=='operation')
const order=(a,b)=>a<b?-1:a>b?1:0
// Key order and source line numbers are not architecture.
const stable=value=>JSON.stringify(value,(key,v)=>key==='line'?undefined:
  v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.entries(v).sort(([a],[b])=>order(a,b))):v)
const same=(a,b)=>stable(a)===stable(b)
const symbol={'->':'→','<-':'←','--':'—','<->':'↔'}
const arrowOf=e=>e.srcArrow==='none'?e.dstArrow==='none'?'--':'->':e.dstArrow==='none'?'<-':'<->'
const flow=({src,dst,arrow,operation})=>operation?`${operation} (${src} → ${dst})`:`${src} ${symbol[arrow]??'→'} ${dst}`
// A note is a list of facts, so say which ones changed. A line with the same
// words before its colon, or that differs only in its figures, is the same fact.
function noteChanges(id,from,to){
  const read=text=>String(text??'').split(/\r?\n/).map(s=>s.replace(/^\s*(?:[-*]|\d+\.)\s+/,'').trim()).filter(s=>s&&!s.startsWith('#'))
  if(![from,to].some(text=>/^\s*[-*]\s/m.test(text??'')))return
  const was=read(from),now=read(to),gone=was.filter(s=>!now.includes(s)),fresh=now.filter(s=>!was.includes(s))
  const topic=s=>s.includes(':')?s.slice(0,s.indexOf(':')):s.replace(/[\d.,]+/g,'#'),result=[]
  for(const s of gone){
    const i=fresh.findIndex(other=>topic(other)===topic(s))
    result.push(i<0?`${id}: removed "${s}"`:`${id}: "${s}" → "${fresh.splice(i,1)[0]}"`)
  }
  result.push(...fresh.map(s=>`${id}: added "${s}"`))
  return result.length?result:undefined
}
const title=key=>key.charAt(0).toUpperCase()+key.slice(1).replaceAll('-',' ')
const show=value=>typeof value==='string'?value:value&&typeof value==='object'&&('node' in value||'src' in value)?targetLabel(value):stable(value)
const quote=value=>typeof value==='string'?JSON.stringify(value):show(value)
const long=value=>{
  const text=show(value)
  return text.length>80||text.includes('\n')
}
function line(prefix,field,from,to,format=show){
  if(from!=null&&long(from)||to!=null&&long(to))return `${prefix}: ${field} changed`
  if(from==null)return `${prefix}: ${field} added (${format(to)})`
  if(to==null)return `${prefix}: ${field} removed (was ${format(from)})`
  return `${prefix}: ${field} ${format(from)} → ${format(to)}`
}

async function design({text,format}={},side){
  if(typeof text!=='string')throw Error(`Supply the ${side} design as text.`)
  if(!text.trim())return {shapes:[],edges:[],warnings:[],scenes:[]}
  format??=/^\s*#\s*azweave:/i.test(text)?'azweave':'d2'
  try{return {...await inspectArchitecture(text,{format}),scenes:readStory(text),format}}
  catch(e){throw Error(`Could not compile the ${side} design. ${e.message}`)}
}

// Named calls keep their identity when reordered or written in reverse.
// Number only the remaining anonymous calls within each pair. Every item
// arrives in flow order, so `b <- a` is the connection a -> b.
function numbered(items,arrow){
  const seen=new Map()
  return items.map(item=>{
    if(item.operation)return {...item,arrow:'->',key:'operation:'+item.operation}
    const way=arrow(item)==='<-'?'->':arrow(item)
    const pair=`${item.src} ${way} ${item.dst}`,index=seen.get(pair)??0
    seen.set(pair,index+1)
    return {...item,arrow:way,index,key:index?`${pair} #${index+1}`:pair}
  })
}
// Requirements are a key-value map today. Accept a list of records as well.
function requirementMap(requirements){
  if(Array.isArray(requirements))return new Map(requirements.map((item,i)=>[String(item?.id??item?.key??i),item]))
  return new Map(requirements&&typeof requirements==='object'?Object.entries(requirements):[])
}
function normalize({shapes,edges,model={}},rename=id=>id){
  const ids=shapes.map(s=>s.id)
  const on=target=>target&&Object.fromEntries(Object.entries(target).map(([key,value])=>
    [key,['node','src','dst','service'].includes(key)&&typeof value==='string'?rename(value):value]))
  const named=new Map()
  if(model.connections?.some(c=>c.operation)){
    const matched=operationEdges(edges,model.connections)
    for(const connection of model.connections){
      const edge=matched.get(connection.operation)
      if(edge)named.set(edge,connection)
    }
  }
  const ends=item=>({...item,src:rename(item.src),dst:rename(item.dst),
    ...(item.principal&&{principal:rename(item.principal),scope:rename(item.scope)})})
  const drawn=edges.map(edge=>{
    const call=named.get(edge)
    if(call)return {...ends(call),label:edge.label}
    // A drawn `b <- a` runs a → b; the model has already turned it round.
    const [src,dst]=endpoints(edge)
    return ends(src===edge.src?edge:{...edge,src,dst,srcArrow:edge.dstArrow,dstArrow:edge.srcArrow})
  })
  const pick=(item,fields)=>Object.fromEntries([['id',rename(item.id)],...fields.filter(f=>item[f]!=null).map(f=>[f,item[f]])])
  const records=(items=[])=>new Map(items.map(({line,...item})=>[item.id,{...item,...(item.on&&{on:on(item.on)})}]))
  return {
    shapes:new Map(shapes.map((s,i)=>{
      // The parent is read before renaming, so a shape moved between groups keeps its old one.
      const id=rename(s.id),parent=ids.filter(p=>s.id.startsWith(p+'.')).sort((a,b)=>b.length-a.length)[0]
      return [id,{id,label:s.label,...(s.icon&&{icon:s.icon}),...(parent&&{parent:rename(parent)})}]
    })),
    edges:new Map(numbered(drawn,arrowOf).map(({key,src,dst,arrow,index,label,operation})=>
      [key,{id:key,src,dst,arrow,...(operation?{operation}:{index}),...(label&&{label})}])),
    services:new Map((model.services??[]).map(s=>[rename(s.id),{...pick(s,serviceFields),title:catalogEntry(s.catalogId??s.service)?.title}])),
    boundaries:new Map((model.boundaries??[]).map(b=>[rename(b.id),pick(b,boundaryFields)])),
    connections:new Map(numbered((model.connections??[]).map(ends),c=>c.arrow).map(({key,src,dst,arrow,index,...c})=>
      [key,{id:key,src,dst,arrow,...(c.operation&&{operation:c.operation}),...Object.fromEntries(edgeFields.filter(f=>c[f]!=null).map(f=>[f,c[f]]))}])),
    requirements:requirementMap(model.requirements),
    decisions:records(model.decisions),
    questions:records(model.questions),
    journeys:records(model.journeys),
    assets:records(model.assets),
    assumptions:records(model.assumptions),
    objectives:records(model.objectives)
  }
}

// One removed and one added shape with the same icon and label is a rename
// (renames.mjs), so the baseline comparison recognises one by the same rule.
const renames=(before,after)=>inferRenames(before.shapes,after.shapes,s=>stable([s.icon??null,s.label]))

function section(before,after,fields){
  const added=[],removed=[],changed=[]
  for(const [id,item] of after)if(!before.has(id))added.push(item)
  for(const [id,item] of before){
    const now=after.get(id)
    if(!now){removed.push(item);continue}
    for(const field of fields??[...new Set([...Object.keys(item),...Object.keys(now)])].filter(f=>f!=='id').sort())
      if(!same(item[field],now[field]))changed.push({id,field,from:item[field],to:now[field]})
  }
  const byId=(a,b)=>order(a.id,b.id)
  return {added:added.sort(byId),removed:removed.sort(byId),changed:changed.sort((a,b)=>order(a.id,b.id)||order(a.field,b.field))}
}
const first=(changed,rank)=>changed.map((c,i)=>[rank(c),i,c]).sort((a,b)=>a[0]-b[0]||a[1]-b[1]).map(([,,c])=>c)

export async function compareDesigns(before,after){
  const [was,now]=await Promise.all([design(before,'before'),design(after,'after')])
  const {pairs,rename}=renames(was,now)
  const a=normalize(was,rename),b=normalize(now)
  const changes={
    shapes:{...section(a.shapes,b.shapes,['label','icon','parent']),renamed:pairs},
    edges:section(a.edges,b.edges,['label']),
    services:section(a.services,b.services,serviceFields),
    boundaries:section(a.boundaries,b.boundaries,boundaryFields),
    connections:section(a.connections,b.connections,['src','dst',...edgeFields])
  }
  const requirements={added:[],removed:[],changed:[]}
  for(const [key,value] of b.requirements)if(!a.requirements.has(key))requirements.added.push({key,value})
  for(const [key,value] of a.requirements){
    if(!b.requirements.has(key))requirements.removed.push({key,value})
    else if(!same(value,b.requirements.get(key)))requirements.changed.push({id:key,field:'value',from:value,to:b.requirements.get(key)})
  }
  for(const list of Object.values(requirements))list.sort((x,y)=>order(x.key??x.id,y.key??y.id))
  changes.requirements=requirements
  changes.decisions=section(a.decisions,b.decisions)
  changes.decisions.changed=first(changes.decisions.changed,c=>c.field==='status'?0:1)
  changes.questions=section(a.questions,b.questions)
  const answered=c=>c.field==='status'&&c.from==='open'&&c.to==='answered'
  changes.questions.changed=first(changes.questions.changed,c=>answered(c)?0:c.field==='status'?1:2)
  const storyChanged=!same(was.scenes,now.scenes)

  // Lines about a field or property of a node, a connection, a record or a goal,
  // kept by target for impact(). A label is never one of them, and what impact()
  // reads from the graph itself is left to it: anything added or removed whole,
  // a record's status and the target of a decision.
  const touched=new Map()
  function mark(target,text){
    const key=stable(target)
    if(touched.has(key))touched.get(key).lines.push(text)
    else touched.set(key,{target,lines:[text]})
    return text
  }
  const between=({src,dst,operation})=>({edge:{src,dst,...(operation&&{operation})}})

  const summary=[]
  if(a.journeys.size||b.journeys.size){
    const journeys=changes.journeys=section(a.journeys,b.journeys)
    for(const j of journeys.added)summary.push(`Added journey ${j.id}: ${quote(j.title)} (${j.steps.join(' → ')})`)
    for(const {id,field,from,to} of journeys.changed){
      if(field==='steps')summary.push(`Journey ${id}: steps changed from ${from.join(' → ')} to ${to.join(' → ')}`)
      else summary.push(line(`Journey ${id}`,field,from,to,quote))
    }
    for(const j of journeys.removed)summary.push(`Removed journey ${j.id}`)
  }
  for(const [name,word] of [['assets','asset'],['assumptions','assumption']]){
    if(!a[name].size&&!b[name].size)continue
    const delta=changes[name]=section(a[name],b[name])
    for(const item of delta.added)summary.push(`Added ${word} ${item.id}: ${quote(item.title)}`)
    for(const {id,field,from,to} of delta.changed)summary.push(line(`${title(word)} ${id}`,field,from,to,field==='title'?quote:show))
    for(const item of delta.removed)summary.push(`Removed ${word} ${item.id}`)
  }
  if(a.objectives.size||b.objectives.size){
    const objectives=changes.objectives=section(a.objectives,b.objectives,['on','latency','percentile','window'])
    const scope=on=>on.service?'service '+on.service:'journey '+on.journey
    const report=(id,text)=>summary.push(mark({goal:'objective:'+id},text))
    for(const o of objectives.added)report(o.id,`Added objective ${o.id}: ${scope(o.on)}, ${o.percentile} latency target ${o.latency} over ${o.window}`)
    for(const {id,field,from,to} of objectives.changed)
      report(id,line(`Objective ${id}`,field,from,to,field==='on'?scope:show))
    for(const o of objectives.removed)report(o.id,`Removed objective ${o.id}`)
  }
  for(const {key,value} of requirements.added)summary.push(`${title(key)} added: ${show(value)}`)
  for(const {id,from,to} of requirements.changed)summary.push(mark({goal:id},long(from)||long(to)?`${title(id)} changed`:`${title(id)}: ${show(from)} → ${show(to)}`))
  for(const {key,value} of requirements.removed)summary.push(`${title(key)} removed (was ${show(value)})`)

  for(const {id,field,from,to} of changes.decisions.changed){
    const text=field==='status'&&from!=null&&to!=null?`Decision ${id}: ${from} → ${to}`:line(`Decision ${id}`,field,from,to,quote)
    summary.push(field==='status'||field==='on'?text:mark({decision:id},text))
  }
  for(const d of changes.decisions.added)summary.push(`Added decision ${d.id}${d.title?`: ${quote(d.title)}`:''}${d.status?` (${d.status})`:''}`)
  for(const d of changes.decisions.removed)summary.push(`Removed decision ${d.id}`)

  const answers=new Set(changes.questions.changed.filter(answered).map(c=>c.id))
  for(const c of changes.questions.changed){
    const {id,field,from,to}=c
    if(answered(c)){
      const answer=b.questions.get(id).answer
      summary.push(`Question ${id} answered${answer?`: ${quote(answer)}`:''}`)
    }else if(field==='status')summary.push(from!=null&&to!=null?`Question ${id}: ${from} → ${to}`:line(`Question ${id}`,field,from,to,quote))
    else if(field!=='answer'||!answers.has(id))summary.push(mark({question:id},line(`Question ${id}`,field,from,to,quote)))
  }
  for(const q of changes.questions.added)summary.push(`Added question ${q.id}${q.text?`: ${quote(q.text)}`:''}${q.status&&q.status!=='open'?` (${q.status})`:''}`)
  for(const q of changes.questions.removed)summary.push(`Removed question ${q.id}`)

  // A connection is one line whether or not it carries semantic fields.
  for(const {id,field,from,to} of changes.connections.changed){
    const call=b.connections.get(id)
    const endpoint=field==='src'?'source':field==='dst'?'destination':null
    const message=line(flow(call),endpoint??field,from,to)
    if(endpoint)mark(between(a.connections.get(id)),message)
    summary.push(mark(between(call),message))
  }
  const linked=new Set()
  for(const e of changes.edges.added){
    const fields=edgeFields.filter(f=>b.connections.get(e.id)?.[f]!=null).map(f=>`${f}: ${b.connections.get(e.id)[f]}`)
    linked.add(e.id)
    summary.push(mark(between(e),`Added connection ${flow(e)}${fields.length?` (${fields.join(', ')})`:''}`))
  }
  for(const c of changes.connections.added)if(!linked.has(c.id))summary.push(mark(between(c),`Added connection ${flow(c)}`))
  for(const e of changes.edges.removed){
    linked.add(e.id)
    summary.push(mark(between(e),`Removed connection ${flow(e)}`))
  }
  for(const c of changes.connections.removed)if(!linked.has(c.id))summary.push(mark(between(c),`Removed connection ${flow(c)}`))

  const declared=new Set(),reidentified=new Set()
  const named=s=>`${s.id}${s.title??s.service?` (${s.title??s.service})`:''}`
  for(const s of changes.services.added)summary.push(mark({node:s.id},`Added service ${named(s)}`))
  for(const s of changes.services.removed)summary.push(mark({node:s.id},`Removed service ${named(s)}`))
  for(const {id,field,from,to} of changes.services.changed){
    if(field==='service')reidentified.add(id)
    summary.push(mark({node:id},line(id,field,from,to)))
  }
  for(const x of changes.boundaries.added)summary.push(mark({node:x.id},`Added boundary ${x.id}${x.boundary?` (${x.boundary})`:''}`))
  for(const x of changes.boundaries.removed)summary.push(mark({node:x.id},`Removed boundary ${x.id}${x.boundary?` (${x.boundary})`:''}`))
  for(const {id,field,from,to} of changes.boundaries.changed)summary.push(mark({node:id},line(id,field,from,to)))
  for(const kind of ['services','boundaries'])for(const list of [changes[kind].added,changes[kind].removed])for(const {id} of list)declared.add(id)

  // The same key under another parent is a move, reported below.
  const key=id=>id.slice(id.lastIndexOf('.')+1)
  for(const {from,to} of pairs)if(key(from)!==key(to))summary.push(`Renamed ${from} → ${to}`)
  const labelled=s=>`${s.id}${s.label&&s.label!==s.id?` (${s.label})`:''}`
  for(const s of changes.shapes.added)if(!declared.has(s.id))summary.push(`Added ${labelled(s)}`)
  for(const s of changes.shapes.removed)if(!declared.has(s.id))summary.push(`Removed ${labelled(s)}`)
  for(const {id,field,from,to} of changes.shapes.changed){
    if(field==='parent')summary.push(to?`Moved ${id} into ${to}`:`Moved ${id} out of ${from}`)
    // The icon follows the declared service, which already has its own line.
    else if(field!=='icon'||!reidentified.has(id)&&!declared.has(id)){
      const notes=field==='label'&&noteChanges(id,from,to)
      if(notes){
        summary.push(...notes)
        continue
      }
      const text=line(id,field,from,to,field==='label'?quote:show)
      summary.push(field==='icon'?mark({node:id},text):text)
    }
  }
  for(const {id,from,to} of changes.edges.changed)summary.push(line(flow(b.edges.get(id)),'label',from,to,quote))
  if(storyChanged)summary.push('Story changed')

  const warnings=[['before',was],['after',now]].flatMap(([side,{warnings}])=>
    warnings.map(w=>typeof w==='string'?{side,message:w}:{side,code:w.code,id:w.id,message:w.message}))
  const result={summary,changes,storyChanged,warnings},given=[before,after].map(side=>side?.spec)
  if(given.every(spec=>spec===undefined)){
    if(before.policies?.length||after.policies?.length)throw Error('Supply a requirements companion with the policy packs.')
    return result
  }
  for(const {target,message} of intentChanges(changes,was.model,now.model))mark(target,message)
  // A companion given for one side is read against both: only the design changed.
  const read=[was,now].map((side,i)=>{
    if(side.format&&side.format!=='azweave')throw Error('A companion is read against an .azweave source. A .d2 diagram has no model to trace requirements against.')
    const input=i?after:before,other=i?before:after
    const policies=input.spec===undefined&&input.policies===undefined?other.policies:input.policies
    const {spec}=resolvePolicies(parseSpec(input.spec??other.spec,side.model),policies)
    return {spec,index:trace(spec,side,side.model)}
  })
  // Nothing is compared from a companion that did not read cleanly.
  const diagnostics=read.flatMap(({spec},i)=>spec.diagnostics.map(d=>({side:i?'after':'before',...d})))
  if(!diagnostics.length){
    const sides=read.map(({spec})=>policySections(spec))
    for(const [name,label] of [['packs','policy pack'],['policyBindings','policy binding'],['exclusions','exclusion']]){
      const diff=section(...sides.map(side=>new Map(side[name].map(item=>[item.id,item]))))
      if(!diff.added.length&&!diff.removed.length&&!diff.changed.length)continue
      changes[name]=diff
      for(const {id} of diff.added)summary.push(`Added ${label} ${id}`)
      for(const {id} of diff.removed)summary.push(`Removed ${label} ${id}`)
      for(const {id,field,from,to} of diff.changed)summary.push(line(`${title(label)} ${id}`,field,from,to))
    }
  }
  return {...result,impact:diagnostics.length?null:impact(read[0].index,read[1].index,{
    changes:Array.from(touched.values(),({target,lines})=>({target,message:lines.join('; ')+'.'})),
    // The longest ID first, so a renamed child is not read as its renamed parent.
    renames:[...pairs].sort((x,y)=>y.from.length-x.from.length),specs:read.map(side=>side.spec)}),diagnostics}
}
