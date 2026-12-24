import {blockLiteral} from './block-literal.mjs'

// The ordered pair a connection was declared with: `b <- a` runs a → b, while
// <-> and -- keep the order they were written in, as model.connections does.
export function endpoints({src,dst,srcArrow,dstArrow}){
  return srcArrow&&srcArrow!=='none'&&dstArrow==='none'?[dst,src]:[src,dst]
}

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

// Search can reveal additional components and their parents in any preset.
export function resolveView(nodes,evidence,extra=[]){
  const direct=new Map(evidence.direct),context=new Map(evidence.context),reasons=new Map()
  let ancestors
  for(const id of extra){
    if(!nodes.has(id))continue
    ancestors??=hierarchy(nodes)
    for(const parent of ancestors.get(id))if(!context.has(parent))context.set(parent,`${parent} contains ${id}`)
    const reason=`${id} manually included`
    if(!direct.get(id)?.includes(reason))direct.set(id,[...(direct.get(id)??[]),reason])
  }
  for(const id of nodes.keys()){
    if(direct.has(id))reasons.set(id,direct.get(id))
    else if(context.has(id))reasons.set(id,[context.get(id)])
  }
  return {included:new Set(reasons.keys()),reasons,collapsed:new Set(evidence.collapsed),omitted:nodes.size-reasons.size,notice:evidence.notice}
}

export function visibleGraph({nodes,edges,content},collapsed=new Set(),included=new Set(nodes.keys())){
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
  // Explanations never join flow bundles or point to a collapsed substitute.
  const explanations=(content?.explanations||[]).filter(({from,to,broken})=>!broken&&visible.has(from)&&visible.has(to))
  return {visible,links,omitted,ancestors,representative,explanations}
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
export function projectionSource({visible,links,ancestors,explanations=[]}){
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
    // Preserve rich blocks as native D2, without turning them into flow nodes.
    // The offline viewer only has the sanitized drawing of a Markdown block.
    if(!node.group&&!node.icon){
      if(node.publicMarkdown){
        lines.push(key+': "" {width: '+node.width+'; height: '+node.height+'}')
        continue
      }
      if(node.language==='markdown'||node.type==='code'){
        const tag=node.language==='markdown'?'md':node.language
        if(tag&&/^[\w.+-]+$/.test(tag)){
          const width=node.language==='markdown'&&node.width?' {width: '+node.width+'}':''
          lines.push(key+': '+blockLiteral(tag,node.label)+width)
          continue
        }
      }
      if(node.type==='text')attrs.push('shape: text')
      if(node.type==='page'&&/(^|\.)sticky_note(?:_\w+)?$/.test(node.id))
        attrs.push('shape: page','style.fill: "#FFF1B7"','style.stroke: "#CEA33C"')
    }
    let label=attrs.includes('shape: text')||attrs.includes('shape: page')?node.label:caption(node.label||node.id)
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
  return {text:lines.join('\n'),byKey,
    explanations:explanations.map(({from,to})=>({from:keys.get(from),to:keys.get(to)}))}
}
