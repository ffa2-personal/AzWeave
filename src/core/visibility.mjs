// Quoted IDs can contain dots. Only an actual group ID can be an ancestor.
export function hierarchy(nodes){
  const parents=new Map()
  for(const id of nodes.keys()){
    const path=[]
    for(let dot=id.indexOf('.');dot>=0;dot=id.indexOf('.',dot+1)){
      const prefix=id.slice(0,dot)
      if(nodes.get(prefix)?.group)path.push(prefix)
    }
    parents.set(id,path)
  }
  return parents
}

export function visibleGraph({nodes,edges},collapsed=new Set(),included=new Set(nodes.keys())){
  const ancestors=hierarchy(nodes),visible=new Map(),representative=new Map()
  for(const id of included){
    if(!nodes.has(id))continue
    const parent=ancestors.get(id).find(key=>collapsed.has(key)&&included.has(key))
    representative.set(id,parent??id)
    if(!parent)visible.set(id,{...nodes.get(id),folded:!!nodes.get(id).group&&collapsed.has(id),leaves:0,internal:[]})
  }
  for(const [id,key] of representative){
    if(id!==key&&!nodes.get(id).group)visible.get(key).leaves++
  }
  const bundles=new Map(),links=[]
  let omitted=0
  for(const e of edges){
    let src=representative.get(e.src),dst=representative.get(e.dst)
    if(!src||!dst){omitted++;continue}
    const projected=src!==e.src||dst!==e.dst
    if(projected&&src===dst){
      visible.get(src).internal.push(e)
      continue
    }
    const left=e.srcArrow!=='none',right=e.dstArrow!=='none'
    const arrow=left&&right?'<->':left||right?'->':'--'
    if((left&&!right)||(left===right&&src>dst))[src,dst]=[dst,src]
    const key=JSON.stringify([src,dst,arrow])
    let link=projected&&bundles.get(key)
    if(!link){
      link={src,dst,arrow,originals:[]}
      links.push(link)
      if(projected)bundles.set(key,link)
    }
    link.originals.push(e)
  }
  return {visible,links,omitted,ancestors,representative}
}

// Opaque keys keep source IDs out of the generated D2 syntax.
const literal=value=>JSON.stringify(value).replaceAll('$','\\$')
function caption(text){
  const lines=['']
  for(const word of text.trim().split(/\s+/)){
    const line=lines.at(-1)
    if(line&&line.length+word.length>27)lines.push(word)
    else lines[lines.length-1]=line?line+' '+word:word
  }
  return lines.join('\n')
}
export function projectionSource({visible,links,ancestors}){
  const keys=new Map(),byKey=new Map()
  const lines=['# @layout elk','direction: right']
  const ordered=[...visible.values()].sort((a,b)=>ancestors.get(a.id).length-ancestors.get(b.id).length)
  for(const node of ordered){
    const parent=keys.get(ancestors.get(node.id).at(-1))
    const key=(parent?parent+'.':'')+'item'+keys.size
    keys.set(node.id,key)
    byKey.set(key,node)
    const attrs=[]
    if(/^[\w-]+:[\w-]+$/.test(node.icon))attrs.push('icon: '+literal(node.icon))
    let label=caption(node.label||node.id)
    if(node.folded){
      label+=`\n${node.leaves} component${node.leaves===1?'':'s'} · ${node.internal.length} internal`
      attrs.push('style.fill: "#E0F5F3"','style.stroke: "#087B80"','style.border-radius: 12')
    }
    lines.push(`${key}: ${literal(label)}`+(attrs.length?` {${attrs.join('; ')}}`:''))
  }
  for(const link of links){
    const src=keys.get(link.src),dst=keys.get(link.dst)
    const label=link.originals.length>1?`${link.originals.length} flows`:caption(link.originals[0].label||'')
    lines.push(`${src} ${link.arrow} ${dst}`+(label?`: ${literal(label)}`:''))
  }
  return {text:lines.join('\n'),byKey}
}
