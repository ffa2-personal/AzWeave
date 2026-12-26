import {append,eolOf} from './d2-source.mjs'
import {references,refLine} from './references.mjs'
import {simplePath} from './group-source.mjs'

const meta=/^(?:#|%%) @canvas (\{[^\n]*\})[ \t]*\r?$/m
export function canvasState(code){
  const sizes=new Map(),locks=new Set()
  try{
    const data=JSON.parse(code.match(meta)?.[1]||'{}')
    for(const [id,p] of Object.entries(data.sizes||{})){
      if(Array.isArray(p)&&p.length===2&&p.every(n=>Number.isInteger(n)&&n>=0&&n<=10000))sizes.set(id,p)
    }
    if(Array.isArray(data.locks))for(const id of data.locks)if(typeof id==='string')locks.add(id)
  }catch{}
  return {sizes,locks}
}
export function setCanvasState(code,d2,{sizes,locks}){
  // Remove the whole line so repeated edits don't leave blank lines behind.
  const removed=code.replace(/^(?:#|%%) @canvas \{[^\n]*\}[ \t]*(?:\r?\n|$)/m,'')
  // Nothing to write and nothing to remove: leave the source as it is.
  if(!sizes.size&&!locks.size&&removed===code)return code
  const clean=removed.trimEnd()+eolOf(code)
  if(!sizes.size&&!locks.size)return clean
  return append(clean,`${d2?'#':'%%'} @canvas `+JSON.stringify({sizes:Object.fromEntries(sizes),locks:[...locks]}))
}

// Capture declaration suffixes, never substitute identifiers inside labels or code blocks.
export function d2Fragments(text,ast,shapes){
  const declarations=new Map(shapes.map(s=>[s.id,[]])),links=[]
  const spelling=new Map(shapes.map(s=>[s.id.toLowerCase(),s.id]))
  function range(item){
    const match=item?.range?.match(/:(\d+)-\d+:\d+:(\d+)$/)
    return match?[+match[1],+match[2]]:[]
  }
  function resolve(key,scope){
    if(!key)return
    const parts=simplePath(text.slice(...range(key))).split('.'),parent=scope.slice()
    while(parts[0]==='_'){parts.shift();parent.pop()}
    const id=[...parent,...parts].join('.')
    return spelling.get(id.toLowerCase())??id
  }
  function walk(map,scope){
    for(const {map_key:k} of map.nodes||[]){
      if(!k)continue
      const end=range(k)[1]
      if(k.edges?.length){
        if(k.edge_index||k.edge_key)continue
        for(const e of k.edges){
          links.push({src:resolve(e.src,scope),dst:resolve(e.dst,scope),
            arrow:text.slice(range(e.src)[1],range(e.dst)[0]).trim(),
            suffix:text.slice(range(k.edges.at(-1).dst)[1],end)})
        }
        continue
      }
      const id=resolve(k.key,scope)
      if(!id)continue
      if(declarations.has(id)){
        declarations.get(id).push(text.slice(range(k.key)[1],end))
        if(k.value?.map&&shapes.some(s=>s.id.startsWith(id+'.')))walk(k.value.map,id.split('.'))
      }else{
        let base=id
        while(base.includes('.')){
          base=base.slice(0,base.lastIndexOf('.'))
          if(!declarations.has(base))continue
          declarations.get(base).push(id.slice(base.length)+text.slice(range(k.key)[1],end))
          break
        }
      }
    }
  }
  walk(ast,[])
  // Only root statements can be edited without resolving a new scope.
  const statements=(ast.nodes||[]).flatMap(({map_key:k})=>k?[range(k)]:[])
  return {declarations:Object.fromEntries(declarations),links,statements}
}

export function pasteNodes(code,positions,clip,offset){
  const names=new Map()
  for(const {id,parts,pos} of clip.nodes){
    const base=id.split('.').at(-1)+'_copy'
    let key=base
    for(let i=2;code.includes(key)||Object.hasOwn(positions,key);i++)key=base+i
    names.set(id,key)
    positions[key]=pos.map(n=>Math.round(n+offset))
    for(const part of parts)code=append(code,(clip.d2?'':'  ')+key+part)
  }
  for(const {src,dst,arrow,suffix=''} of clip.links){
    if(names.has(src)&&names.has(dst))code=append(code,`${names.get(src)} ${arrow} ${names.get(dst)}${suffix}`)
  }
  for(const ref of clip.refs)code=append(code,refLine({...ref,node:names.get(ref.node)},clip.d2))
  return {code,ids:[...names.values()]}
}

export function copyNodes(code,positions,ids,fragments,d2){
  const nodes=[]
  for(const id of ids){
    if(!/^[a-z_][\w.-]*$/i.test(id)||!Object.hasOwn(positions,id))throw Error('Copy this node in Code.')
    const parts=fragments.declarations[id]?.filter(Boolean)||[]
    const label=id.split('.').at(-1)
    if(d2&&!parts.some(p=>/^\s*:/.test(p)))parts.unshift(': '+JSON.stringify(label))
    if(!parts.length)parts.push(`["${label}"]`)
    nodes.push({id,parts,pos:positions[id]})
  }
  return {nodes,d2,links:fragments.links.filter(e=>ids.has(e.src)&&ids.has(e.dst)),
    refs:references(code).filter(r=>ids.has(r.node))}
}
