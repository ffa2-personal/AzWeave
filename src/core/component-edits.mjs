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
    const linked=on=>on&&[on.node,on.src,on.dst].some(id=>gone.has(id))
    const records=[...(model.questions||[]).map(q=>({...q,name:'question '+quoted(q.text)})),
      ...(model.decisions||[]).map(d=>({...d,name:'decision '+quoted(d.title)}))].filter(r=>linked(r.on))
    if(records.length)throw Error(`${list(names)} is linked to ${list(records.map(r=>r.name))}. Link ${records.length===1?'it':'them'} to something else in Review first.`)
    // Journeys, objectives and intent refer to components or named operations.
    const used=new Set([...ids,...model.connections.filter(c=>c.operation&&[c.src,c.dst].some(id=>gone.has(id))).map(c=>c.operation)])
    const uses=value=>typeof value==='string'?used.has(value):value&&typeof value==='object'&&Object.values(value).some(uses)
    const users=['journeys','objectives','assets','assumptions'].flatMap(kind=>(model[kind]||[]).filter(({id,...item})=>uses(item))
      .map(item=>kind.slice(0,-1)+' '+quoted(item.title||item.label||item.text||item.id)))
    if(users.length)throw Error(`${list(names)} is used by ${list(users)}. Change ${users.length===1?'it':'them'} in Review first.`)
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
  // An endpoint can be declared only by its connection. Keep it.
  const eol=text.includes('\r\n')?'\r\n':'\n'
  for(const {id} of before.shapes){
    if(gone.has(id)||kept.some(path=>path.startsWith(id.toLowerCase()+'.')))continue
    const line=id+': '+JSON.stringify(nodes.get(id).label||id)
    code+=(code&&!code.endsWith('\n')?eol:'')+line+eol
    kept.push(id.toLowerCase()+'.')
  }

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
