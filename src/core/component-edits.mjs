import {parseAzWeave} from './azweave.mjs'
import {removeEntry} from './azweave-edit.mjs'
import {dropExplanations} from './content-blocks.mjs'
import {canvasState,setCanvasState} from './canvas-source.mjs'
import {pin,pins} from './d2-source.mjs'
import {groupKey,simplePath} from './group-source.mjs'
import {layoutSignature} from './layout-options.mjs'
import {readViews,writeViews} from './named-views.mjs'
import {references} from './references.mjs'
import {readPorts,setPorts} from './routing.mjs'
import {readStory,writeStory} from './story-source.mjs'

const drawn=new Set(['services','connections','boundaries'])
const list=names=>names.slice(0,3).join(', ')+(names.length>3?` and ${names.length-3} more`:'')
const quoted=text=>JSON.stringify(String(text).split('\n')[0].slice(0,80))

function resolve(raw,scope){
  const parts=simplePath(raw.trim()).split('.'),parent=scope.slice()
  while(parts[0]==='_'){parent.pop();parts.shift()}
  return [...parent,...parts]
}
// Every path that an entry declares or connects, in the scope that holds it.
function pathsOf(text,entry,scope){
  if(!entry.arrows.length)return [resolve(entry.key,scope)]
  let from=entry.start,to=entry.keyEnd,base=scope
  if(entry.indexed){
    const open=text.indexOf('(',entry.start),close=text.indexOf(')',entry.arrows.at(-1)[1])
    const prefix=text.slice(entry.start,open).trim().replace(/\.$/,'')
    if(prefix)base=resolve(prefix,scope)
    from=open+1;to=close
  }
  const ends=[]
  for(const [left,right] of entry.arrows){ends.push(text.slice(from,left));from=right}
  return [...ends,text.slice(from,to)].map(end=>resolve(end,base))
}

// Records, journeys, objectives and intent that would lose their target.
function refuseLinked(model,subject,linked,used){
  const records=[...(model.questions||[]).map(q=>({...q,name:'question '+quoted(q.text)})),
    ...(model.decisions||[]).map(d=>({...d,name:'decision '+quoted(d.title)}))].filter(r=>r.on&&linked(r.on))
  if(records.length)throw Error(`${subject} is linked to ${list(records.map(r=>r.name))}. Link ${records.length===1?'it':'them'} to something else in Review first.`)
  const uses=value=>typeof value==='string'?used.has(value):value&&typeof value==='object'&&Object.values(value).some(uses)
  const users=['journeys','objectives','assets','assumptions'].flatMap(kind=>(model[kind]||[]).filter(({id,...item})=>uses(item))
    .map(item=>kind.slice(0,-1)+' '+quoted(item.title||item.label||item.text||item.id)))
  if(users.length)throw Error(`${subject} is used by ${list(users)}. Change ${users.length===1?'it':'them'} in Review first.`)
}
// An endpoint can be declared only by its connection. Keep it.
function declareRest(code,shapes,kept){
  const eol=code.includes('\r\n')?'\r\n':'\n'
  for(const {id,label} of shapes){
    if(kept.some(path=>path.startsWith(id.toLowerCase()+'.')))continue
    code+=(code&&!code.endsWith('\n')?eol:'')+id+': '+JSON.stringify(label||id)+eol
    kept.push(id.toLowerCase()+'.')
  }
  return code
}

// Remove leaf components with their connections. Records, scenarios and steps
// that depend on one are the user's decisions, so name them and stop.
export function planRemoval(text,before,{ids}){
  const nodes=new Map(before.shapes.map(n=>[n.id,n])),gone=new Set(ids)
  const title=id=>nodes.get(id).label?.split('\n')[0]||id
  for(const id of gone){
    const node=nodes.get(id)
    if(!node)throw Error('Unknown component: '+id)
    if(!groupKey.test(id))throw Error('Remove this quoted component in Code.')
    if(node.group)throw Error(`Remove the components inside ${quoted(title(id))} first.`)
  }
  const {sizes,locks}=canvasState(text)
  const fixed=ids.filter(id=>locks.has(id))
  if(fixed.length)throw Error(`Unlock ${list(fixed.map(title))} before removing it.`)

  const hit=path=>{
    const key=path.join('.').toLowerCase()
    return ids.some(id=>key===id.toLowerCase()||key.startsWith(id.toLowerCase()+'.'))
  }
  const edges=before.edges.filter(e=>[e.src,e.dst].some(id=>gone.has(id)))
  const names=ids.map(id=>quoted(title(id)))
  const model=before.model
  if(model){
    // Journeys, objectives and intent refer to components or named operations.
    const used=new Set([...ids,...model.connections.filter(c=>c.operation&&[c.src,c.dst].some(id=>gone.has(id))).map(c=>c.operation)])
    refuseLinked(model,list(names),on=>[on.node,on.src,on.dst].some(id=>gone.has(id)),used)
  }

  const {root}=parseAzWeave(text),drop=[],kept=[]
  const boards=root.filter(e=>['scenarios','steps'].includes(e.key.toLowerCase()))
  const layers=root.filter(e=>e.key.toLowerCase()==='layers')
  const mentioned=(items,scope)=>items.some(e=>pathsOf(text,e,scope).some(hit)||
    !e.arrows.length&&e.children&&mentioned(e.children,resolve(e.key,scope)))
  for(const board of boards)for(const item of board.children||[])
    if(mentioned(item.children||[],[]))throw Error(`Remove ${list(names)} from ${board.key.toLowerCase().slice(0,-1)} ${quoted(item.key)} first.`)
  function visit(items,scope){
    for(const entry of items){
      const paths=pathsOf(text,entry,scope)
      if(paths.some(hit)){
        if(entry.arrows.length>1)throw Error('Split the chained connection through this component in Code first.')
        drop.push(entry)
        continue
      }
      for(const path of paths)kept.push(path.join('.').toLowerCase()+'.')
      if(!entry.arrows.length&&entry.children)visit(entry.children,paths[0])
    }
  }
  visit(root.filter(e=>!boards.includes(e)&&!layers.includes(e)),[])
  let code=text
  for(const entry of drop.sort((a,b)=>b.start-a.start))code=removeEntry(code,entry)
  code=declareRest(code,before.shapes.filter(n=>!gone.has(n.id)),kept)

  // Metadata comments that point at a removed component.
  for(const ref of references(code).filter(r=>gone.has(r.node)).reverse()){
    const end=code.indexOf('\n',ref.to)
    code=code.slice(0,ref.from)+(end<0?'':code.slice(end+1))
  }
  const affected=[]
  code=dropExplanations(code,gone)
  const views=readViews(code)
  let changed=false
  for(const view of views)for(const key of ['include','exclude','collapsed']){
    const next=view[key].filter(id=>!gone.has(id))
    if(next.length===view[key].length)continue
    if(key==='include'&&!next.length&&view.preset==='selection')throw Error(`Saved view ${quoted(view.name)} would be empty. Edit or delete it first.`)
    view[key]=next
    changed=true
    if(!affected.includes('View '+view.name))affected.push('View '+view.name)
  }
  if(changed)code=writeViews(code,views)
  const story=readStory(code)
  changed=false
  for(const scene of story){
    const next=scene.ids.filter(id=>!gone.has(id))
    if(next.length===scene.ids.length)continue
    if(scene.mode!=='all'&&!next.length)throw Error(`Story scene ${quoted(scene.title)} would be empty. Edit or delete it first.`)
    scene.ids=next
    changed=true
    affected.push('Scene '+scene.title)
  }
  if(changed)code=writeStory(code,true,story)
  const ports=readPorts(code)
  for(const {id} of edges)if(ports.has(id))code=setPorts(code,true,id,['auto','auto'])
  if(ids.some(id=>sizes.has(id))){
    for(const id of ids)sizes.delete(id)
    code=setCanvasState(code,true,{sizes,locks})
  }
  const positions=pins(code)
  if(ids.some(id=>Object.hasOwn(positions,id)))
    code=pin(code,Object.fromEntries(Object.entries(positions).filter(([id])=>!gone.has(id))))

  return {code,removed:ids,removedConnections:edges.map(e=>e.id),affected,verify(after){
    const rest={shapes:before.shapes.filter(n=>!gone.has(n.id)),edges:before.edges.filter(e=>!edges.includes(e))}
    // Everything else in the model must survive. Line numbers move.
    const others=m=>JSON.stringify(m&&[Object.entries(m).filter(([key])=>!drawn.has(key)),
      m.services.filter(s=>!gone.has(s.id)),m.boundaries,m.connections.filter(c=>!gone.has(c.src)&&!gone.has(c.dst))],
    (key,value)=>key==='line'?undefined:value)
    if(layoutSignature(rest)!==layoutSignature({shapes:after.shapes,edges:after.edges})||others(before.model)!==others(after.model))
      throw Error('Removing this would change other components. Remove it in Code.')
  }}
}

const arrowOf=id=>id.match(/ (->|--|<-|<->) /)?.[1]
const indexOf=id=>+id.match(/\[(\d+)\]$/)?.[1]
const slot=(a,b,arrow)=>JSON.stringify([a.toLowerCase(),b.toLowerCase(),arrow])
const slotOf=edge=>slot(edge.src,edge.dst,arrowOf(edge.id))

// Remove connections by exact ID. Both ends stay, and later connections between
// the same two components move up one index, so their style and sides follow.
export function planConnectionRemoval(text,before,{ids}){
  const byId=new Map(before.edges.map(e=>[e.id,e])),nodes=new Map(before.shapes.map(n=>[n.id,n]))
  const title=id=>nodes.get(id)?.label?.split('\n')[0]||id
  const targets=ids.map(id=>byId.get(id)||(()=>{throw Error('Unknown connection: '+id)})())
  const groups=new Map(),gone=new Map(),inCode=()=>Error('Remove this connection in Code.')
  for(const edge of before.edges)groups.set(slotOf(edge),(groups.get(slotOf(edge))||0)+1)
  for(const edge of targets){
    if(!arrowOf(edge.id)||!Number.isInteger(indexOf(edge.id)))throw inCode()
    if(!gone.has(slotOf(edge)))gone.set(slotOf(edge),new Set())
    gone.get(slotOf(edge)).add(indexOf(edge.id))
  }
  const shifted=(key,index)=>index-[...gone.get(key)||[]].filter(i=>i<index).length
  const names=targets.map(e=>quoted(`${title(e.src)} ${{'<-':'←','--':'—','<->':'↔'}[arrowOf(e.id)]||'→'} ${title(e.dst)}`))

  const {root}=parseAzWeave(text),boards=root.filter(e=>['scenarios','steps'].includes(e.key.toLowerCase()))
  const layers=root.filter(e=>e.key.toLowerCase()==='layers')
  const slots=(entry,scope)=>{
    const paths=pathsOf(text,entry,scope).map(path=>path.join('.'))
    return entry.arrows.map(([,,arrow],i)=>slot(paths[i],paths[i+1],arrow))
  }
  const mentioned=(items,scope)=>items.some(e=>e.arrows.length?e.indexed&&slots(e,scope).some(key=>gone.has(key)):
    e.children&&mentioned(e.children,resolve(e.key,scope)))
  for(const board of boards)for(const item of board.children||[])
    if(mentioned(item.children||[],[]))throw Error(`Remove ${list(names)} from ${board.key.toLowerCase().slice(0,-1)} ${quoted(item.key)} first.`)

  const edits=[],kept=[],seen=new Map(),connections=[]
  function visit(items,scope){
    for(const entry of items){
      const paths=pathsOf(text,entry,scope)
      if(entry.arrows.length&&entry.indexed){
        const key=slots(entry,scope)[0]
        if(!gone.has(key))continue
        const at=text.indexOf('[',text.indexOf(')',entry.arrows.at(-1)[1])),end=text.indexOf(']',at)
        const raw=text.slice(at+1,end).trim()
        // [*] still means every connection that is left.
        if(raw==='*'&&gone.get(key).size<groups.get(key))continue
        if(raw==='*'||gone.get(key).has(+raw))edits.push({entry})
        else if(!/^\d+$/.test(raw))throw inCode()
        else if(shifted(key,+raw)!==+raw)edits.push({from:at+1,to:end,value:String(shifted(key,+raw))})
        continue
      }
      if(entry.arrows.length){
        const removed=slots(entry,scope).map(key=>{
          const index=seen.get(key)||0
          seen.set(key,index+1)
          const hit=!!gone.get(key)?.has(index)
          connections.push(hit)
          return hit
        })
        if(removed.some(Boolean)){
          if(removed.length>1)throw Error('Split the chained connection in Code first.')
          edits.push({entry})
          continue
        }
      }
      for(const path of paths)kept.push(path.join('.').toLowerCase()+'.')
      if(!entry.arrows.length&&entry.children)visit(entry.children,paths[0])
    }
  }
  visit(root.filter(e=>!boards.includes(e)&&!layers.includes(e)),[])
  // Wildcards and shared declarations create connections that no line names.
  for(const key of gone.keys())if(seen.get(key)!==groups.get(key))throw inCode()

  const model=before.model
  if(model){
    if(model.connections.length!==connections.length)throw inCode()
    const lost=model.connections.filter((c,i)=>connections[i]),rest=model.connections.filter((c,i)=>!connections[i])
    const operations=new Set(lost.map(c=>c.operation).filter(Boolean))
    refuseLinked(model,list(names),on=>on.operation?operations.has(on.operation):
      on.src&&lost.some(c=>c.src===on.src&&c.dst===on.dst)&&!rest.some(c=>c.src===on.src&&c.dst===on.dst),operations)
  }

  let code=text
  for(const {entry,from,to,value} of edits.sort((a,b)=>(b.entry?.start??b.from)-(a.entry?.start??a.from)))
    code=entry?removeEntry(code,entry):code.slice(0,from)+value+code.slice(to)
  code=declareRest(code,before.shapes,kept)
  const renamed=new Map(before.edges.filter(e=>!targets.includes(e))
    .map(e=>[e.id,e.id.replace(/\[\d+\]$/,`[${shifted(slotOf(e),indexOf(e.id))}]`)]))
  const ports=readPorts(code)
  if([...ports.keys()].some(id=>gone.has(byId.has(id)?slotOf(byId.get(id)):''))){
    for(const id of ports.keys())code=setPorts(code,true,id,['auto','auto'])
    for(const [id,pair] of ports)if(renamed.has(id))code=setPorts(code,true,renamed.get(id),pair)
  }
  return {code,removed:[],removedConnections:ids,affected:[],verify(after){
    const rest={shapes:before.shapes,edges:before.edges.filter(e=>renamed.has(e.id)).map(e=>({...e,id:renamed.get(e.id)}))}
    const others=(m,skip)=>JSON.stringify(m&&{...m,connections:m.connections.filter((c,i)=>!skip?.[i])},
      (key,value)=>key==='line'?undefined:value)
    if(layoutSignature(rest)!==layoutSignature({shapes:after.shapes,edges:after.edges})||
      others(before.model,connections)!==others(after.model))
      throw Error('Removing this would change other parts of the diagram. Remove it in Code.')
  }}
}
