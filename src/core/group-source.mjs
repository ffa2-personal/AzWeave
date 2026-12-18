import {append,pin,pins} from './d2-source.mjs'
import {references,refLine} from './references.mjs'
import {readPorts,setPorts} from './routing.mjs'
import {readStory,writeStory} from './story-source.mjs'
import {canvasState,setCanvasState} from './canvas-source.mjs'

export const groupKey=/^[A-Za-z_][\w-]*(?:\.[A-Za-z_][\w-]*)*$/
export function simplePath(path){
  return path.split('.').map(part=>part.trim().replace(/^(["'])([A-Za-z_][\w-]*)\1$/,'$2')).join('.')
}
export function groupTitle(code,id,label,fill,create=false){
  if(!groupKey.test(id))throw Error('Edit this quoted group key in Code.')
  if(!label.trim())throw Error('Enter a group name.')
  code=append(code,`${id}${create?'':'.label'}: ${JSON.stringify(label.trim())}`)
  return fill?append(code,`${id}.style.fill: "${fill}"`):code
}
export function groupIcon(code,id,icon){
  return append(code,`${id}.icon: ${icon?JSON.stringify(icon):'null'}`)
}

// D2 AST ranges use UTF-16 indices. Rewrite keys only, leaving text blocks,
// labels, styles and comments intact. `_` refers to the enclosing scope.
// Move ids into target, or rename a single id's last segment to `rename`.
export function moveD2(code,ast,shapes,ids,target,rename,extraEdits){
  const existing=new Set(shapes.map(s=>s.id.toLowerCase())),changes=[],names=new Map()
  if(rename!==undefined&&(ids.length!==1||!/^[A-Za-z_][\w-]*$/.test(rename)))
    throw Error('Rename one node to a simple key: letters, digits, _ or -.')
  for(const id of ids){
    if(!existing.has(id.toLowerCase())||!groupKey.test(id))throw Error('Select a simple named D2 node.')
    const parent=id.slice(0,Math.max(0,id.lastIndexOf('.')))
    const dest=rename===undefined?(target?target+'.':'')+id.split('.').at(-1):(parent?parent+'.':'')+rename
    if(dest===id)continue
    if(dest.toLowerCase()!==id.toLowerCase()&&existing.has(dest.toLowerCase()))throw Error(`${dest} already exists. Rename the key in Code first.`)
    existing.add(dest.toLowerCase())
    names.set(id,dest)
  }
  // Children follow their group.
  const to=id=>{
    for(const [from,dest] of names)if(id===from||id.startsWith(from+'.'))return dest+id.slice(from.length)
    return id
  }
  const visited=new Set()
  function visit(path,scope){
    if(!path?.range)return
    // Chained edges share the middle endpoint's range.
    if(visited.has(path.range))return
    visited.add(path.range)
    const [,a,b]=path.range.match(/:(\d+)-\d+:\d+:(\d+)$/)||[]
    if(!a||!b)return
    const raw=simplePath(code.slice(+a,+b))
    if(!groupKey.test(raw))return
    const parts=raw.split('.'),absolute=scope.slice()
    while(parts[0]==='_'){absolute.pop();parts.shift()}
    absolute.push(...parts)
    for(const [id,dest] of names){
      const key=absolute.join('.')
      if(key!==id&&!key.startsWith(id+'.'))continue
      const next=(dest+key.slice(id.length)).split('.')
      let i=0
      while(i<scope.length&&scope[i]===next[i])i++
      changes.push({from:+a,to:+b,value:'_.'.repeat(scope.length-i)+next.slice(i).join('.')})
    }
    return absolute
  }
  function walk(map,scope){
    for(const {map_key:k} of map.nodes||[]){
      if(!k)continue
      const child=visit(k.key,scope)
      for(const edge of k.edges||[]){
        visit(edge.src,scope)
        visit(edge.dst,scope)
      }
      if(k.value?.map&&child&&existing.has(child.join('.'))&&!ids.includes(child.join('.')))walk(k.value.map,child)
    }
  }
  walk(ast,[])
  // Semantic records disappear during D2 compilation. Merge their source
  // ranges with the AST edits before any change shifts the original offsets.
  if(names.size&&extraEdits)for(const edit of extraEdits(to))changes.push(edit)
  for(const ref of references(code)){
    if(ref.node&&to(ref.node)!==ref.node)changes.push({...ref,value:refLine({...ref,node:to(ref.node)},true)})
  }
  for(const {from,to,value} of changes.sort((a,b)=>b.from-a.from))code=code.slice(0,from)+value+code.slice(to)
  if(!names.size)return {code,names,to}
  const positions=pins(code)
  if(Object.keys(positions).length)code=pin(code,Object.fromEntries(Object.entries(positions).map(([id,p])=>[to(id),p])))
  const {sizes,locks}=canvasState(code)
  if(sizes.size||locks.size)code=setCanvasState(code,true,{sizes:new Map([...sizes].map(([id,s])=>[to(id),s])),locks:new Set([...locks].map(to))})
  const story=readStory(code)
  for(const scene of story)scene.ids=scene.ids.map(to)
  if(story.length)code=writeStory(code,true,story)
  return {code,names,to}
}
export function remapPorts(text,previous,current,to){
  const ports=readPorts(text)
  const used=new Set()
  for(const edge of previous){
    const src=to(edge.src),dst=to(edge.dst)
    const next=current.find(e=>!used.has(e.id)&&e.src===src&&e.dst===dst)
    if(!next)throw Error('This move would change a connection. Edit the group in Code.')
    used.add(next.id)
    if(ports.has(edge.id)&&edge.id!==next.id){
      text=setPorts(text,true,edge.id,['auto','auto'])
      text=setPorts(text,true,next.id,ports.get(edge.id))
    }
  }
  return text
}
