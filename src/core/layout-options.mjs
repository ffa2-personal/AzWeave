import {unpin} from './d2-source.mjs'
import {modelSignature} from './azweave.mjs'

// Only change simple literal captions. Keep properties, substitutions, code,
// metadata and author-specified line breaks byte-for-byte.
export function layoutOptions(text,ast,diagram,direction='down'){
  const captions=new Set([...diagram.shapes,...diagram.connections].map(s=>s.label))
  const changes=[]
  let rootDirection
  function span(item){
    const match=item?.range?.match(/:(\d+)-\d+:\d+:(\d+)$/)
    return match&&[+match[1],+match[2]]
  }
  function visit(map){
    for(const {map_key:k} of map.nodes||[]){
      if(!k)continue
      const range=span(k.key)
      const key=range?text.slice(...range):''
      if(!k.edges&&!/^[\w-]+(?:\.[\w-]+)*$/.test(key))continue
      if(/(?:^|\.)(?:vars|classes|style|layers|scenarios|steps|requirements|source-arrowhead|target-arrowhead)(?:\.|$)/.test(key))continue
      const value=k.value?.map?k.primary:k.value
      const bounds=span(value?.double_quoted_string||value?.unquoted_string)
      if(map===ast&&key==='direction')rootDirection=bounds
      if(bounds&&!k.edge_key&&!k.edge_index){
        const raw=text.slice(...bounds)
        const label=raw.startsWith('"')?raw.slice(1,-1):raw
        const width=k.edges?22:26
        if(label.length>width&&captions.has(label)&&!/[\\$"\r\n]/.test(label)&&
          !/\s{2}|^\s|\s$/.test(label)&&!/(?:^|\.)(?:tooltip|link|icon|shape|service|region|identity|boundary|protocol|connectivity|authentication|sku|redundancy|address-space)$/.test(key)){
          const lines=['']
          for(const word of label.split(' ')){
            const last=lines.at(-1)
            if(last&&last.length+word.length+1>width)lines.push(word)
            else lines[lines.length-1]=last?last+' '+word:word
          }
          if(lines.length>1)changes.push([...bounds,JSON.stringify(lines.join('\n'))])
        }
      }
      if(k.value?.map&&!k.edges&&!k.value.map.nodes?.some(({map_key:child})=>{
        const name=span(child?.key),value=span(child?.value?.unquoted_string||child?.value?.double_quoted_string)
        return name&&value&&(text.slice(...name)==='shape'&&/^(?:sql[_-]table|class|sequence[-_]diagram)$/.test(text.slice(...value))||
          text.slice(...name)==='layout'&&text.slice(...value)==='sequence')
      }))visit(k.value.map)
    }
  }
  visit(ast)
  const options=[]
  const alternate=['left','right'].includes(direction)?'down':'right'
  for(const flow of [direction,alternate]){
    const edits=changes.slice()
    if(flow!==direction){
      if(rootDirection)edits.push([...rootDirection,flow])
      else edits.push([text.length,text.length,`\ndirection: ${flow}\n`])
    }
    let code=text
    for(const [a,b,value] of edits.sort((a,b)=>b[0]-a[0]))code=code.slice(0,a)+value+code.slice(b)
    code=unpin(code).replace(/^# @layout (tala|elk|dagre)[ \t]*\r?\n?/m,'')
    for(const layout of ['tala','elk','dagre']){
      options.push({layout,flow,text:`# @layout ${layout}\n`+code})
    }
  }
  return {options,wrapped:changes.length}
}

export function layoutSignature({shapes,edges,model}){
  const normalize=s=>s?.replace(/\n/g,' ')
  const nodes=shapes.map(s=>JSON.stringify([s.id,s.type,s.icon,normalize(s.label)])).sort()
  const links=edges.map(e=>JSON.stringify([e.id,e.src,e.dst,e.srcArrow,e.dstArrow,normalize(e.label)])).sort()
  return JSON.stringify([nodes,links,model&&modelSignature(model)])
}
