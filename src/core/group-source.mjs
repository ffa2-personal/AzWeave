import {append,pin,pins} from './d2-source.mjs'
import {references,refLine} from './references.mjs'
import {readPorts,setPorts} from './routing.mjs'
import {readStory,writeStory} from './story-source.mjs'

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
export function moveD2(code,ast,shapes,ids,target){
  const existing=new Set(shapes.map(s=>s.id)),changes=[],names=new Map()
  for(const id of ids){
    if(!existing.has(id)||!groupKey.test(id))throw Error('Select a simple named D2 node.')
    const dest=(target?target+'.':'')+id.split('.').at(-1)
    if(dest===id)continue
    if(existing.has(dest))throw Error(`${dest} already exists. Rename the key in Code first.`)
    existing.add(dest)
    names.set(id,dest)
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
  for(const ref of references(code)){
    if(names.has(ref.node))changes.push({...ref,value:refLine({...ref,node:names.get(ref.node)},true)})
  }
  for(const {from,to,value} of changes.sort((a,b)=>b.from-a.from))code=code.slice(0,from)+value+code.slice(to)
  const positions=pins(code)
  for(const [id,dest] of names){
    if(Object.hasOwn(positions,id)){positions[dest]=positions[id];delete positions[id]}
  }
  if(Object.keys(positions).length)code=pin(code,positions)
  const story=readStory(code)
  for(const scene of story)scene.ids=scene.ids.map(id=>names.get(id)||id)
  if(story.length)code=writeStory(code,true,story)
  return {code,names}
}
export function remapPorts(text,previous,current,names){
  const ports=readPorts(text)
  const used=new Set()
  for(const edge of previous){
    const src=names.get(edge.src)||edge.src,dst=names.get(edge.dst)||edge.dst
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
