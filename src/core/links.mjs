import {webLink} from './references.mjs'

const kinds=['layers','scenarios','steps']
// The base drawing's key. Boards use their path, such as ["layers","network"].
export const basePage='[]'
const plain=link=>link.replace(/"/g,'').toLowerCase()
// The page a compiled D2 link opens. D2 writes board links from the root.
export function linkedPage(link,keys){
  if(typeof link!=='string')return
  if(link==='root')return basePage
  return keys.find(key=>plain('root.'+JSON.parse(key).join('.'))===plain(link))
}
const boardPath=/^(?:_\.)*(?:layers|scenarios|steps)\./i
const literal=value=>{
  const node=value&&Object.values(value).find(v=>v?.value!==undefined)
  if(typeof node?.value==='string')return node.value
  if(Array.isArray(node?.value)&&node.value.every(part=>typeof part.string==='string'))return node.value.map(part=>part.string).join('')
}
const parts=key=>(key?.path||[]).map(literal)
const idOf=path=>path.map(part=>part?.includes('.')?`"${part}"`:part).join('.').toLowerCase()

// D2 drops a link to a board that does not exist, so the diagram no longer has
// it. Read literal links from the source; values set by classes, variables or
// wildcards are not resolved here.
function droppedLinks(ast){
  const found=new Map()
  function visit(map,board,scope){
    const add=(id,link)=>{if(link&&boardPath.test(link))found.set(board+'\n'+id,link)}
    const resolve=path=>{
      const parent=scope.slice(),rest=path.slice()
      while(rest[0]==='_'){rest.shift();parent.pop()}
      return [...parent,...rest]
    }
    for(const {map_key:key} of map?.nodes||[]){
      if(!key)continue
      if(key.edges?.length){
        const link=key.value?.map?.nodes?.find(({map_key:k})=>k&&!k.edges?.length&&idOf(parts(k.key))==='link')
        for(const edge of key.edges)add(idOf(resolve(parts(edge.src)))+'\n'+idOf(resolve(parts(edge.dst))),literal(link?.map_key.value))
        continue
      }
      const path=parts(key.key),last=path.at(-1)?.toLowerCase()
      if(!path.length)continue
      if(!scope.length&&path.length===1&&kinds.includes(last)){
        for(const {map_key:child} of key.value?.map?.nodes||[])if(child?.value?.map)
          visit(child.value.map,JSON.stringify([...JSON.parse(board),last,parts(child.key)[0]]),[])
      }else if(last==='link')add(idOf(resolve(path.slice(0,-1))),literal(key.value))
      else if(key.value?.map)visit(key.value.map,board,resolve(path))
    }
  }
  visit(ast,'[]',[])
  return found
}

// Studio opens plain web addresses and boards that have content. Report each
// other link once, on the first board that shows it.
export function linkWarnings(diagram,ast){
  const warnings=[],dropped=droppedLinks(ast),pages=[]
  function collect(board,path){
    for(const kind of kinds)for(const child of board[kind]||[]){
      const keys=[...path,kind,child.name]
      if(child.shapes.length)pages.push(JSON.stringify(keys))
      collect(child,keys)
    }
  }
  collect(diagram,[])
  function visit(board,path,inherited){
    const key=JSON.stringify(path),seen=new Set(inherited)
    const labels=new Map(board.shapes.map(s=>[s.id,!s.language&&s.label?.replace(/\s+/g,' ').trim()||s.id]))
    const check=(id,name,value,source)=>{
      const link=value||dropped.get(key+'\n'+source.toLowerCase())
      if(!link||webLink(link)||linkedPage(value,pages)||seen.has(id+'\n'+link))return
      seen.add(id+'\n'+link)
      // D2 rewrites board links from the root of the file.
      const written=link==='root'?'_':link.replace(/^root\.(?=(?:layers|scenarios|steps)\.)/,'')
      const place=name+(path.length?` in the board ${path.filter((_,i)=>i%2).join(' / ')}`:'')
      let secret=false
      try{const url=new URL(link);secret=!!(url.username||url.password)}catch{/* Not an absolute address. */}
      const message=secret?`The link on ${place} does not work in Studio because it contains a user name or password. Remove them from the address.`:
        `The link "${written.length>100?written.slice(0,100)+'…':written}" on ${place} does not work in Studio. ${/^root\.|^_$/.test(link)||boardPath.test(link)?'The board is missing or empty.':'Only links to boards and http or https addresses work.'}`
      warnings.push({code:'unsupported-link',id,...(path.length?{board:key}:{}),message})
    }
    for(const shape of board.shapes)check(shape.id,labels.get(shape.id),shape.link,shape.id)
    for(const edge of board.connections)
      check(edge.id,`${labels.get(edge.src)??edge.src} -> ${labels.get(edge.dst)??edge.dst}`,edge.link,edge.src+'\n'+edge.dst)
    for(const kind of kinds){
      let before=kind==='layers'?new Set():seen
      for(const child of board[kind]||[]){
        const after=visit(child,[...path,kind,child.name],before)
        // Each step also starts from the one before it.
        if(kind==='steps')before=after
      }
    }
    return seen
  }
  visit(diagram,[],new Set())
  return warnings
}
