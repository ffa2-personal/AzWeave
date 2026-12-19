// A root sequence has an ordered list of declarations and an ordered timeline.
// Keep the actual source lines with each occurrence, including inline comments.
// An alternative is a contiguous run of edge groups with a shared numeric key.
const key='[A-Za-z_][\\w-]*'
const literal='"(?:[^"\\\\]|\\\\.)*"|[^"{}#;|\\n]*?'
const actorRE=new RegExp('^(\\s*)('+key+')(?:\\s*:\\s*('+literal+'))?(\\s*(?:\\{\\s*(?:shape|style\\.[\\w-]+):[^{}]*\\})?\\s*(?:#.*)?)$')
const messageRE=new RegExp('^(\\s*)('+key+')\\s*->\\s*('+key+')(?:\\s*:\\s*('+literal+'))?(\\s*\\{\\s*style\\.stroke-dash:\\s*[1-9]\\d*\\s*\\})?(\\s*(?:#.*)?)$')
const quote=s=>JSON.stringify(s).replaceAll('$','\\$')
const comment=s=>s.match(/\s*#.*$/)?.[0]||''
const label=s=>s.startsWith('"')?JSON.parse(s.replaceAll('\\$','$')):s.trim()
const requireText=s=>{
  if(!s?.trim()||/[\r\n]/.test(s))throw Error('Enter a single line of text.')
  return s
}
const unsupported=()=>{throw Error('Use Code for nested groups, special IDs or custom sequence syntax. The original source is intact.')}
const dashed=' {style.stroke-dash: 4}'
export const blankSequence=name=>'shape: sequence-diagram\nactor1: '+quote(requireText(name))+'\n'
export const loginSuccess='shape: sequence-diagram\nUser: "User"\nApp: "App"\nServer: "Server"\n'+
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
  let group,header,pre=[]
  const record=(raw,props)=>{
    const item={raw,pre,...props}
    pre=[]
    return item
  }
  if(lines.at(-1)==='')lines.pop()
  for(const raw of lines){
    if(/^\s*(?:#|$)/.test(raw)){pre.push(raw);continue}
    if(!header){
      if(!/^\s*shape:\s*sequence[-_]diagram\s*(?:#.*)?$/.test(raw))unsupported()
      header=record(raw)
      continue
    }
    if(group&&!group.shape){
      if(!/^\s*shape:\s*edge-group\s*$/.test(raw))unsupported()
      group.shape=record(raw)
      continue
    }
    if(group&&/^\s*}\s*$/.test(raw)){
      group.close=record(raw)
      if(messages.at(-1)?.group!==group.id)unsupported()
      group=null
      continue
    }
    const branch=/^\s*(az_alt_(\d+)_\d+):\s*(".*")\s*\{\s*$/.exec(raw)
    if(branch){
      if(group||seen.has(branch[1]))unsupported()
      const [name,guard,...extra]=label(branch[3]).split(' · ')
      if(!name||!guard||extra.length)unsupported()
      group=record(raw,{id:branch[1],family:branch[2],name,guard})
      groups.push(group)
      seen.add(group.id)
      continue
    }
    const m=messageRE.exec(raw)
    if(m){
      const [,indent,src,dst,value='',dash,tail]=m
      for(const id of [src,dst])if(!seen.has(id)){
        actors.push({id,name:id,implicit:true})
        seen.add(id)
      }
      messages.push(record(raw,{src,dst,label:label(value),reply:!!dash,indent,tail,group:group?.id||''}))
      continue
    }
    const a=actorRE.exec(raw)
    if(!a||messages.length||group||seen.has(a[2])||a[2]==='shape')unsupported()
    actors.push(record(raw,{id:a[2],name:label(a[3]??a[2]),indent:a[1],tail:a[4]}))
    seen.add(a[2])
  }
  if(group||!actors.length)unsupported()
  const model={actors,messages,groups,header,pre,eol:text.includes('\r\n')?'\r\n':'\n',final:text.endsWith('\n')}
  checkGroups(model)
  return model
}

export function blocks(messages){
  const parts=[]
  for(const [i,m] of messages.entries()){
    if(parts.at(-1)?.id!==m.group)parts.push({id:m.group,start:i,count:0})
    parts.at(-1).count++
  }
  return parts
}
function checkGroups({messages,groups}){
  const ordered=blocks(messages)
  const nonempty=ordered.filter(b=>b.id)
  if(nonempty.length!==groups.length||groups.some(g=>nonempty.filter(b=>b.id===g.id).length!==1))
    throw Error('Keep each branch together and leave at least one message in it.')
  const used=new Set()
  let last
  for(const part of ordered){
    const g=groups.find(x=>x.id===part.id)
    if(g){
      for(const text of [g.name,g.guard])if(requireText(text).includes(' · '))throw Error('Choose a name without the branch separator “ · ”.')
      if(last?.family!==g.family&&used.has(g.family))throw Error('Do not split an alternative across other messages.')
      if(last?.family===g.family&&last.name!==g.name)unsupported()
      used.add(g.family)
    }
    last=g
  }
}
function serialize(model){
  const {actors,messages,groups,header,pre,eol,final}=model
  const lines=[]
  const emit=item=>lines.push(...item.pre,item.raw)
  emit(header)
  for(const a of actors)if(!a.implicit)emit(a)
  for(const {id,start,count} of blocks(messages)){
    const group=groups.find(g=>g.id===id)
    if(group){emit(group);emit(group.shape)}
    for(const m of messages.slice(start,start+count))emit(m)
    if(group)emit(group.close)
  }
  lines.push(...pre)
  return lines.join(eol)+(final?eol:'')
}
const signature=model=>JSON.stringify([
  model.actors.map(a=>[a.id,a.name]),
  model.messages.map(m=>[m.src,m.dst,m.label,m.reply,m.group]),
  model.groups.map(g=>[g.id,g.name,g.guard]).sort()
])

export function verifySequence(model,result){
  const {actors,messages,groups}=model
  const nodes=result.shapes||[...result.nodes.values()]
  const edges=result.edges.filter(e=>e.dstArrow!=='none'||e.srcArrow!=='none')
  const expected=actors.concat(groups.map(g=>({id:g.id,name:g.name+' · '+g.guard})))
  if(!result.sequence||nodes.length!==expected.length||expected.some(a=>!nodes.some(n=>n.id===a.id&&n.label===a.name))||
    edges.length!==messages.length||messages.some((m,i)=>{
      const e=edges[i]
      return e.src!==m.src||e.dst!==m.dst||e.label!==m.label||!e.id.startsWith(m.group?m.group+'.(':'(')
    }))throw Error('The preview differs from the ordered sequence. Use Code to inspect it.')
}

export function editSequence(text,action){
  const model=parseSequence(text)
  const {actors,messages,groups}=model
  const {op,index:i,delta,fields}=action
  const actor=actors[i],m=messages[i],g=groups.find(g=>g.id===action.group)
  let selection={kind:'message',index:i}
  function keepNotes(item,next){
    const notes=[...item.pre]
    if(item.tail&&comment(item.tail))notes.push(comment(item.tail))
    const target=next||model
    target.pre=[...notes,...target.pre]
  }
  function putMessage(index,fields,old){
    if(!actors.some(a=>a.id===fields.src)||!actors.some(a=>a.id===fields.dst))unsupported()
    const {src,dst,reply,group=''}=fields
    const indent=old?.indent??(group?'  ':''),tail=old?.tail||''
    const raw=indent+src+' -> '+dst+': '+quote(requireText(fields.label))+(reply?dashed:'')+tail
    messages.splice(index,old?1:0,{...fields,group,indent,tail,raw,pre:old?.pre||[]})
    selection={kind:'message',index}
  }
  function move(list,index,to){
    if(to<0||to>=list.length)throw Error('Choose a position inside the list.')
    list.splice(to,0,...list.splice(index,1))
  }
  function branch(family,name,guard){
    let n=1
    while(groups.some(g=>g.id==='az_alt_'+family+'_'+n)||actors.some(a=>a.id==='az_alt_'+family+'_'+n))n++
    const id='az_alt_'+family+'_'+n
    groups.push({id,family,name,guard,pre:[],raw:id+': '+quote(name+' · '+guard)+' {',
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
      messages.splice(i,1)
      const to=messages.findLastIndex(x=>x.group===fields.group)
      putMessage(fields.group?to+1:messages.length,fields)
      messages[selection.index].pre=m.pre
      messages[selection.index].raw+=m.tail
      messages[selection.index].tail=m.tail
    }else putMessage(i,fields,m)
  }else if(op==='duplicate'){
    messages.splice(i+1,0,{...m,pre:[],tail:'',raw:m.tail?m.raw.slice(0,-m.tail.length):m.raw})
    selection.index=i+1
  }else if(op==='delete'){
    messages.splice(i,1);keepNotes(m,messages[i])
    selection.index=Math.min(i,messages.length-1)
  }else if(op==='move'){
    if(messages[i+delta]?.group!==m.group)throw Error('Use Edit to move across a branch boundary.')
    move(messages,i,i+delta);selection.index=i+delta
  }else if(op==='wrap'){
    if(i<0||i>action.end||action.end>=messages.length||messages.slice(i,action.end+1).some(x=>x.group))throw Error('Select a contiguous range of ungrouped messages.')
    const family=String(Math.max(0,...groups.map(g=>Number(g.family)))+1)
    const id=branch(family,action.name,action.guard)
    for(const item of messages.slice(i,action.end+1))item.group=id
  }else if(op==='addBranch'){
    const id=branch(g.family,g.name,action.guard)
    putMessage(messages.findLastIndex(x=>x.group===g.id)+1,{...fields,group:id})
  }else if(op==='renameBranch'){
    for(const item of groups.filter(x=>x.family===g.family)){
      if(item===g)item.guard=action.guard
      item.name=action.name
      item.raw=item.id+': '+quote(item.name+' · '+item.guard)+' {'
    }
  }else if(op==='moveBranch'){
    const parts=blocks(messages),index=parts.findIndex(p=>p.id===g.id)
    if(!groups.some(x=>x.id===parts[index+delta]?.id&&x.family===g.family))throw Error('Move within this alternative.')
    const {start,count}=parts[index]
    const slice=messages.splice(start,count)
    selection.index=start+delta*parts[index+delta].count
    messages.splice(selection.index,0,...slice)
  }else if(op==='removeBranch'){
    const block=blocks(messages).find(p=>p.id===g.id)
    groups.splice(groups.indexOf(g),1)
    const removed=messages.splice(block.start,block.count)
    const next=messages[block.start]
    for(const item of [g.close,...removed.reverse(),g.shape,g])keepNotes(item,next)
    selection.index=Math.min(block.start,messages.length-1)
  }else unsupported()
  checkGroups(model)
  const code=serialize(model)
  if(signature(parseSequence(code))!==signature(model))throw Error('This edit did not preserve the intended sequence.')
  return {code,selection,verify:result=>verifySequence(model,result)}
}
