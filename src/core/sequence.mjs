import {sequenceHeader,sequenceLine} from './d2-source.mjs'

// A root sequence has an ordered list of declarations and an ordered timeline.
// Keep the actual source lines with each occurrence, including inline comments.
// An alternative is a contiguous run of edge groups with a shared numeric key.
const key='[A-Za-z_][\\w-]*'
const literal='"(?:[^"\\\\]|\\\\.)*"|[^"{}#;|\\n]*?'
const actorRE=new RegExp('^(\\s*)('+key+')(?:\\s*:\\s*('+literal+'))?(\\s*(?:\\{\\s*(?:shape|style\\.[\\w-]+):[^{}]*\\})?\\s*(?:#.*)?)$')
const endpoint=key+'(?:\\.az_span_\\d+)?'
const annotationRE=/^\s*([\w-]+)\.(az_(note|wait)_\d+):\s*(".*")\s*$/
const messageRE=new RegExp('^(\\s*)('+endpoint+')\\s*->\\s*('+endpoint+')(?:\\s*:\\s*('+literal+'))?(\\s*\\{\\s*style\\.stroke-dash:\\s*[1-9]\\d*\\s*\\})?(\\s*(?:#.*)?)$')
const quote=s=>JSON.stringify(s).replaceAll('$','\\$')
const comment=s=>s.match(/\s*#.*$/)?.[0]||''
const label=s=>s.startsWith('"')?JSON.parse(s.replaceAll('\\$','$')):s.trim()
const requireText=s=>{
  if(!s?.trim()||/[\r\n]/.test(s))throw Error('Enter a single line of text.')
  return s
}
const unsupported=()=>{throw Error('Use Code for custom groups, special IDs or custom sequence syntax. The original source is intact.')}
const dashed=' {style.stroke-dash: 4}'
export const blankSequence=name=>sequenceHeader+'\nactor1: '+quote(requireText(name))+'\n'
export const loginSuccess=sequenceHeader+'\nUser: "User"\nApp: "App"\nServer: "Server"\n'+
  'User -> App: "Sign in"\nApp -> Server: "Verify credentials"\n'+
  'Server -> App: "Session created"'+dashed+'\nApp -> User: "Show dashboard"'+dashed+'\n'
export const loginSequence=loginSuccess.split('Server -> App:')[0]+
  'az_alt_1_1: "Login · Valid credentials" {\n  shape: edge-group\n'+
  '  Server -> App: "Session created"'+dashed+'\n  App -> User: "Show dashboard"'+dashed+'\n}\n'+
  'az_alt_1_2: "Login · Invalid credentials" {\n  shape: edge-group\n'+
  '  Server -> App: "Access denied"'+dashed+'\n  App -> User: "Try again"'+dashed+'\n}\n'

export function parseSequence(text){
  const actors=[],messages=[],groups=[],lines=text.split(/\r?\n/)
  const seen=new Set()
  let group,header,pre=[],annotations=[]
  const record=(raw,props)=>{
    const item={raw,pre,...props}
    pre=[]
    return item
  }
  if(lines.at(-1)==='')lines.pop()
  for(const raw of lines){
    if(/^\s*(?:#|$)/.test(raw)){pre.push(raw);continue}
    if(!header){
      if(!sequenceLine.test(raw))unsupported()
      header=record(raw)
      continue
    }
    if(group&&!group.shape){
      if(!/^\s*shape:\s*edge-group\s*$/.test(raw))unsupported()
      group.shape=record(raw)
      continue
    }
    const note=annotationRE.exec(raw)
    if(note){
      const [,actor,id,kind,value]=note
      if(!actors.some(a=>a.id===actor)||annotations.some(a=>a.kind===kind))unsupported()
      annotations.push(record(raw,{actor,id,kind,text:label(value)}))
      continue
    }
    if(annotations.length&&!messageRE.test(raw))unsupported()
    if(group&&/^\s*}\s*$/.test(raw)){
      group.close=record(raw)
      group=groups.find(x=>x.id===group.parent)
      continue
    }
    const branch=/^\s*(az_alt_(\d+)_\d+):\s*(".*")\s*\{\s*$/.exec(raw)
    if(branch){
      if(seen.has(branch[1]))unsupported()
      const [name,guard,...extra]=label(branch[3]).split(' · ')
      if(!name||!guard||extra.length)unsupported()
      group=record(raw,{parent:group?.id||'',id:branch[1],family:branch[2],name,guard})
      groups.push(group)
      seen.add(group.id)
      continue
    }
    const m=messageRE.exec(raw)
    if(m){
      const [,indent,from,to,value='',dash,tail]=m
      const [src,srcSpan]=from.split('.'),[dst,dstSpan]=to.split('.')
      for(const id of [src,dst])if(!seen.has(id)){
        actors.push({id,name:id,implicit:true})
        seen.add(id)
      }
      messages.push(record(raw,{src,dst,srcSpan,dstSpan,annotations,label:label(value),reply:!!dash,dash,indent,tail,group:group?.id||''}))
      annotations=[]
      continue
    }
    const a=actorRE.exec(raw)
    if(!a||messages.length||group||seen.has(a[2])||a[2]==='shape')unsupported()
    actors.push(record(raw,{id:a[2],name:label(a[3]??a[2]),indent:a[1],tail:a[4]}))
    seen.add(a[2])
  }
  if(group||annotations.length||!actors.length)unsupported()
  const model={actors,messages,groups,header,pre,eol:text.includes('\r\n')?'\r\n':'\n',final:text.endsWith('\n')}
  checkGroups(model)
  model.spans=spansOf(model)
  return model
}

export function ancestry(groups,id){
  const path=[]
  while(id){
    const group=groups.find(g=>g.id===id)
    if(!group||path.includes(group))unsupported()
    path.unshift(group)
    id=group.parent
  }
  return path
}
export function branchRange({messages,groups},id){
  const indices=messages.flatMap((m,i)=>ancestry(groups,m.group).some(g=>g.id===id)?[i]:[])
  if(!indices.length||indices.at(-1)-indices[0]+1!==indices.length)
    throw Error('Keep each branch together and leave at least one message in it.')
  return {start:indices[0],count:indices.length}
}
export function timeline({messages,groups},open,emit,close){
  let previous=[]
  for(const m of [...messages,null]){
    const path=ancestry(groups,m?.group)
    let shared=0
    while(previous[shared]&&previous[shared]===path[shared])shared++
    for(const group of previous.slice(shared).reverse())close(group)
    for(const group of path.slice(shared))open(group)
    if(m)emit(m)
    previous=path
  }
}
function checkGroups(model){
  const ranges=new Map()
  model.messages.forEach((m,index)=>{
    for(const group of ancestry(model.groups,m.group)){
      const range=ranges.get(group)
      if(!range)ranges.set(group,{start:index,count:1})
      else if(range.start+range.count===index)range.count++
      else throw Error('Keep each branch together.')
    }
  })
  // Insertion order follows the timeline, with ancestors before their children.
  if(ranges.size!==model.groups.length)throw Error('Keep at least one message in each branch.')
  model.groups.splice(0,model.groups.length,...ranges.keys())
  const last=new Map()
  for(const g of model.groups){
    const {start,count}=ranges.get(g)
    for(const text of [g.name,g.guard])if(requireText(text).includes(' · '))throw Error('Choose a name without the branch separator “ · ”.')
    const prior=last.get(g.family)
    if(prior&&(prior.parent!==g.parent||prior.name!==g.name||prior.end!==start))
      throw Error('Do not split an alternative across other messages.')
    last.set(g.family,{...g,end:start+count})
  }
}
const endpointOf=(m,side)=>m[side]+(m[side+'Span']?'.'+m[side+'Span']:'')
function spansOf({messages,actors}){
  const spans=new Map(),notes=new Set()
  messages.forEach((m,i)=>{
    for(const note of m.annotations){
      if(!actors.some(a=>a.id===note.actor)||notes.has(note.actor+'.'+note.id))
        throw Error('Update the attached note or wait before removing this participant.')
      notes.add(note.actor+'.'+note.id)
    }
    for(const side of ['src','dst']){
      if(!m[side+'Span'])continue
      const key=endpointOf(m,side)
      if(!spans.has(key))spans.set(key,{key,actor:m[side],start:i,end:i})
      spans.get(key).end=i
    }
  })
  for(const span of spans.values()){
    for(const m of messages.slice(span.start,span.end+1)){
      if(m.group!==messages[span.start].group)throw Error('Keep each activation inside one branch.')
      for(const side of ['src','dst'])if(m[side]===span.actor&&endpointOf(m,side)!==span.key)
        throw Error('Activations on one participant cannot overlap or skip a message.')
    }
  }
  return [...spans.values()]
}
function serialize(model){
  const {actors,header,pre,eol,final}=model
  const lines=[]
  const emit=item=>lines.push(...item.pre,item.raw)
  emit(header)
  for(const a of actors)if(!a.implicit)emit(a)
  timeline(model,g=>{emit(g);emit(g.shape)},m=>{
    for(const note of m.annotations)emit(note)
    emit(m)
  },g=>emit(g.close))
  lines.push(...pre)
  return lines.join(eol)+(final?eol:'')
}
const signature=model=>JSON.stringify([
  model.actors.map(a=>[a.id,a.name]),
  model.messages.map(m=>[endpointOf(m,'src'),endpointOf(m,'dst'),m.label,m.reply,m.group,m.annotations.map(n=>[n.actor,n.id,n.text])]),
  model.groups.map(g=>[g.id,g.parent,g.name,g.guard]).sort()
])

export function verifySequence(model,result){
  const {actors,messages,groups}=model
  const nodes=result.shapes||[...result.nodes.values()]
  const edges=result.edges.filter(e=>e.dstArrow!=='none'||e.srcArrow!=='none')
  const path=id=>ancestry(groups,id).map(g=>g.id).join('.')
  const expected=actors.concat(groups.map(g=>({id:path(g.id),name:g.name+' · '+g.guard})),
    model.spans.map(s=>({id:s.key,name:''})),
    messages.flatMap(m=>m.annotations.map(n=>({id:n.actor+'.'+n.id,name:n.text}))))
  if(!result.sequence||nodes.length!==expected.length||expected.some(a=>!nodes.some(n=>n.id===a.id&&n.label===a.name))||
    edges.length!==messages.length||messages.some((m,i)=>{
      const e=edges[i]
      return e.src!==endpointOf(m,'src')||e.dst!==endpointOf(m,'dst')||e.label!==m.label||
        (m.group&&!e.id.startsWith(path(m.group)+'.'))
    }))throw Error('The preview differs from the ordered sequence. Use Code to inspect it.')
}

export function editSequence(text,action){
  const model=parseSequence(text)
  const {actors,messages,groups}=model
  const {op,index:i,delta,fields}=action
  const actor=actors[i],m=messages[i],g=groups.find(g=>g.id===action.group)
  let selection={kind:'message',index:i}
  function keepNotes(item,next){
    const notes=[...(item.annotations||[]).flatMap(n=>n.pre),...item.pre]
    if(item.tail&&comment(item.tail))notes.push(comment(item.tail))
    const target=next||model
    target.pre=[...notes,...target.pre]
  }
  function rewrite(item){
    item.raw=item.indent+endpointOf(item,'src')+' -> '+endpointOf(item,'dst')+': '+quote(item.label)+(item.dash||'')+item.tail
  }
  function putMessage(index,fields,old){
    if(!actors.some(a=>a.id===fields.src)||!actors.some(a=>a.id===fields.dst))unsupported()
    const {src,dst,reply,group=''}=fields
    const indent=old?.indent??(group?'  ':''),tail=old?.tail||''
    if(old&&(old.srcSpan||old.dstSpan)&&(src!==old.src||dst!==old.dst||group!==old.group))
      throw Error('Remove the activation before changing participants or branches.')
    const item={...old,...fields,reply:!!reply,group,indent,tail,pre:old?.pre||[],annotations:old?.annotations||[],dash:reply?dashed:''}
    requireText(item.label)
    rewrite(item)
    messages.splice(index,old?1:0,item)
    selection={kind:'message',index}
  }
  function move(list,index,to){
    if(to<0||to>=list.length)throw Error('Choose a position inside the list.')
    list.splice(to,0,...list.splice(index,1))
  }
  function branch(family,name,guard,parent){
    let n=1
    while(groups.some(g=>g.id==='az_alt_'+family+'_'+n)||actors.some(a=>a.id==='az_alt_'+family+'_'+n))n++
    const id='az_alt_'+family+'_'+n
    groups.push({id,parent,family,name,guard,pre:[],raw:id+': '+quote(name+' · '+guard)+' {',
      shape:{raw:'  shape: edge-group',pre:[]},close:{raw:'}',pre:[]}})
    return id
  }
  // Freeze implicit actor order before modifying the first mention of an actor.
  if(actors.some(a=>a.implicit))for(const a of actors)if(a.implicit)
    Object.assign(a,{implicit:false,raw:a.id+': '+quote(a.name),pre:[],tail:'',indent:''})
  if(op==='actor'){
    let id=actor?.id
    if(!id){
      let n=actors.length+1
      while(actors.some(a=>a.id.toLowerCase()==='actor'+n))n++
      id='actor'+n
    }
    const name=requireText(action.name)
    actors[i]={pre:[],...actor,id,name,raw:(actor?.indent||'')+id+': '+quote(name)+(actor?.tail||'')}
    selection={kind:'actor',index:i}
  }else if(op==='moveActor'){
    move(actors,i,action.to)
    selection={kind:'actor',index:action.to}
  }else if(op==='removeActor'){
    if(actors.length===1)throw Error('Keep at least one participant.')
    if(text.split('\n').some(l=>/^# @/.test(l)&&l.includes(actor.id)))throw Error('Update linked references in Code before removing this participant.')
    actors.splice(i,1)
    keepNotes(actor,actors[i]||messages[0])
    for(let j=messages.length-1;j>=0;j--)if([messages[j].src,messages[j].dst].includes(actor.id)){
      const [removed]=messages.splice(j,1)
      keepNotes(removed,messages[j])
    }
    selection={kind:'actor',index:Math.min(i,actors.length-1)}
  }else if(op==='add')putMessage(i,fields)
  else if(op==='edit'){
    if(m.group!==fields.group){
      if(m.srcSpan||m.dstSpan)throw Error('Remove the activation before changing branches.')
      messages.splice(i,1)
      const to=fields.group?branchRange(model,fields.group):null
      putMessage(to?to.start+to.count:messages.length,fields)
      messages[selection.index].annotations=m.annotations
      messages[selection.index].pre=m.pre
      messages[selection.index].raw+=m.tail
      messages[selection.index].tail=m.tail
    }else putMessage(i,fields,m)
  }else if(op==='duplicate'){
    messages.splice(i+1,0,{...m,annotations:[],pre:[],tail:'',raw:m.tail?m.raw.slice(0,-m.tail.length):m.raw})
    selection.index=i+1
  }else if(op==='delete'){
    messages.splice(i,1);keepNotes(m,messages[i])
    selection.index=Math.min(i,messages.length-1)
  }else if(op==='move'){
    if(messages[i+delta]?.group!==m.group)throw Error('Use Edit to move across a branch boundary.')
    move(messages,i,i+delta);selection.index=i+delta
  }else if(op==='annotation'){
    const {actor,kind,value}=action
    if(!actors.some(a=>a.id===actor)||!['note','wait'].includes(kind))unsupported()
    const prefix='az_'+kind+'_'
    let n=1
    while(text.includes(prefix+n))n++
    const old=m.annotations.find(a=>a.kind===kind)
    const id=old?.actor===actor?old.id:prefix+n
    const caption=(kind==='wait'?'Wait · ':'')+requireText(value)
    const item={actor,kind,id,text:caption,raw:m.indent+actor+'.'+id+': '+quote(caption),pre:old?.pre||[]}
    if(old)m.annotations[m.annotations.indexOf(old)]=item
    else m.annotations.push(item)
  }else if(op==='removeAnnotation'){
    const old=m.annotations.find(a=>a.kind===action.kind)
    if(!old)unsupported()
    m.annotations.splice(m.annotations.indexOf(old),1)
    keepNotes(old,m.annotations[0]||m)
  }else if(op==='span'){
    const {actor,end}=action
    const touches=x=>x&&(x.src===actor||x.dst===actor)
    if(!Number.isInteger(end)||end<i||!touches(m)||!touches(messages[end]))
      throw Error('Start and end the activation on messages involving the selected participant.')
    let n=1
    while(text.includes('az_span_'+n))n++
    for(const item of messages.slice(i,end+1)){
      if(item.group!==m.group)throw Error('Keep each activation inside one branch.')
      if(!touches(item))continue
      for(const side of ['src','dst'])if(item[side]===actor){
        if(item[side+'Span'])throw Error('Remove the existing activation first.')
        item[side+'Span']='az_span_'+n
      }
      rewrite(item)
    }
  }else if(op==='removeSpan'||op==='moveSpan'){
    const span=model.spans.find(s=>s.key===action.key)
    if(!span)unsupported()
    const {start,end}=span
    if(op==='removeSpan'){
      for(const item of messages.slice(start,end+1)){
        for(const side of ['src','dst'])if(endpointOf(item,side)===span.key)delete item[side+'Span']
        rewrite(item)
      }
    }else{
      if(![-1,1].includes(delta)||messages[delta<0?start-1:end+1]?.group!==messages[start].group)
        throw Error('Move inside the same branch.')
      const slice=messages.splice(start,end-start+1)
      messages.splice(start+delta,0,...slice)
      selection.index=i+delta
    }
  }else if(op==='wrap'){
    if(i<0||i>action.end||action.end>=messages.length||messages.slice(i,action.end+1).some(x=>x.group!==m.group))throw Error('Select consecutive ungrouped messages or messages inside one branch.')
    const family=String(Math.max(0,...groups.map(g=>Number(g.family)))+1)
    const id=branch(family,action.name,action.guard,m.group)
    for(const item of messages.slice(i,action.end+1))item.group=id
  }else if(op==='addBranch'){
    const id=branch(g.family,g.name,action.guard,g.parent)
    const {start,count}=branchRange(model,g.id)
    putMessage(start+count,{...fields,group:id})
  }else if(op==='renameBranch'){
    for(const item of groups.filter(x=>x.family===g.family)){
      if(item===g)item.guard=action.guard
      item.name=action.name
      item.raw=item.id+': '+quote(item.name+' · '+item.guard)+' {'
    }
  }else if(op==='moveBranch'){
    const parts=groups.filter(x=>x.family===g.family).map(x=>({id:x.id,...branchRange(model,x.id)})),index=parts.findIndex(p=>p.id===g.id)
    if(!groups.some(x=>x.id===parts[index+delta]?.id&&x.family===g.family))throw Error('Move within this alternative.')
    const {start,count}=parts[index]
    const slice=messages.splice(start,count)
    selection.index=start+delta*parts[index+delta].count
    messages.splice(selection.index,0,...slice)
  }else if(op==='removeBranch'){
    const block=branchRange(model,g.id)
    const removedGroups=groups.filter(x=>ancestry(groups,x.id).includes(g))
    for(const x of removedGroups)groups.splice(groups.indexOf(x),1)
    const removed=messages.splice(block.start,block.count)
    const next=messages[block.start]
    for(const item of [...removed.reverse(),...removedGroups.reverse().flatMap(x=>[x.close,x.shape,x])])keepNotes(item,next)
    selection.index=Math.min(block.start,messages.length-1)
  }else unsupported()
  checkGroups(model)
  model.spans=spansOf(model)
  const code=serialize(model)
  if(signature(parseSequence(code))!==signature(model))throw Error('This edit did not preserve the intended sequence.')
  return {code,selection,verify:result=>verifySequence(model,result)}
}
