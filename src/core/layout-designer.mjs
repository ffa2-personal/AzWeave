import {parseAzWeave,readScalar} from './azweave.mjs'
import {append,pins} from './d2-source.mjs'
import {groupKey} from './group-source.mjs'

const token=/^[a-zA-Z_][\w-]*$/
const color=/^#[a-f\d]{6}$/i
const gridProps=['grid-columns','grid-rows','grid-gap']
export const styleProps=['fill','stroke','font-color']
const linkKey=/^(?:[\w-]+\.)*\([\w.-]+ (?:--|->|<-|<->) [\w.-]+\)\[\d+\]$/

// Keep exact offsets for targeted edits. Bind inline connector maps to
// occurrences, not to labels (parallel arrows can have identical text).
export function inspectLayout(text,edges=[]){
  const entries=new Map(),styles=new Set(),seen=new Map(),links=new Map()
  for(const edge of edges){
    const arrow=edge.id.match(/ (->|--|<-|<->) /)?.[1]
    const key=JSON.stringify([edge.src,edge.dst,arrow])
    if(!links.has(key))links.set(key,[])
    links.get(key).push(edge)
  }
  const declare=(items,scope='')=>{
    for(const entry of items){
      let path=scope+entry.key
      if(entry.arrows.length&&!entry.indexed){
        if(entry.arrows.length!==1)continue
        const [left,right,arrow]=entry.arrows[0]
        const a=scope+text.slice(entry.start,left).trim(),b=scope+text.slice(right,entry.keyEnd).trim()
        const key=JSON.stringify([a,b,arrow])
        const index=seen.get(key)||0
        seen.set(key,index+1)
        const edge=links.get(key)?.[index]
        if(!edge)continue
        path=edge.id
      }
      if(!entries.has(path))entries.set(path,[])
      entries.get(path).push(entry)
      if(entry.children)declare(entry.children,path+'.')
      const name=path.match(/^classes\.([\w-]+)(?:\.|$)/)?.[1]
      if(name&&token.test(name))styles.add(name)
    }
  }
  declare(parseAzWeave(text).root)
  const get=key=>{
    const raw=entries.get(key)?.at(-1)?.value
    return raw==='null'?'' :readScalar(raw)
  }
  return {get,entries,styles}
}

function change(text,entries,updates){
  const edits=[]
  for(const [path,value] of updates){
    const existing=entries.get(path)?.at(-1)
    if(existing&&!existing.children&&existing.value){
      if(existing.value!==value)edits.push([existing.keyEnd+1,existing.end,' '+value])
    }else text=append(text,path+': '+value)
  }
  for(const [from,to,value] of edits.sort((a,b)=>b[0]-a[0]))text=text.slice(0,from)+value+text.slice(to)
  return text
}

export function styleDraft(text,layout,{name,properties,targets}){
  if(!token.test(name)||name.length>60)throw Error('Use a short style name starting with a letter. Use underscores or hyphens for spaces.')
  if(!targets.length)throw Error('Choose at least one node or connector.')
  const updates=new Map()
  for(const field of styleProps){
    const value=properties[field]
    if(!value)continue
    if(!color.test(value))throw Error('Enter six-digit hex colors such as #225588.')
    updates.set('classes.'+name+'.style.'+field,JSON.stringify(value))
  }
  if(!updates.size)throw Error('Enter a fill, line or text color.')
  for(const id of targets){
    if(!groupKey.test(id)&&!linkKey.test(id))throw Error('Edit this quoted or complex key in Code.')
    const key=id+'.class',old=layout.get(key)
    if(old&&old!==name)throw Error(id+' already uses '+old+'. Edit that style or deselect this item.')
    if(!old)updates.set(key,name)
  }
  return change(text,layout.entries,updates)
}

export function contrast(a,b){
  if(!color.test(a)||!color.test(b))return null
  const light=hex=>hex.slice(1).match(/../g).reduce((sum,pair,i)=>{
    const c=parseInt(pair,16)/255
    return sum+[0.2126,0.7152,0.0722][i]*(c<=0.04045?c/12.92:((c+0.055)/1.055)**2.4)
  },0.05)
  const ratio=light(a)/light(b)
  return Math.max(ratio,1/ratio)
}

export function gridPins(text,group){
  return Object.keys(pins(text)).filter(id=>id===group||id.startsWith(group+'.'))
}

export function gridDraft(text,{group,axis,count,gap,order,remove=false}){
  if(!groupKey.test(group))throw Error('Choose a simple named group.')
  if(!remove){
    if(!['grid-columns','grid-rows'].includes(axis)||!Number.isInteger(count)||count<1||count>order.length)
      throw Error('Choose between 1 and '+order.length+' rows or columns.')
    if(!Number.isInteger(gap)||gap<0||gap>500)throw Error('Choose a gap between 0 and 500 pixels.')
  }
  const {entries,get}=inspectLayout(text)
  const updates=new Map()
  for(const field of gridProps){
    const path=group+'.'+field
    if(!remove&&field===axis)updates.set(path,String(count))
    else if(!remove&&field==='grid-gap')updates.set(path,String(gap))
    else if(get(path))updates.set(path,'null')
  }
  const code=change(text,entries,updates)
  if(remove)return code

  // Reorder complete declarations within one map. Leave edges, comments,
  // semantic fields and any surrounding custom syntax in place.
  const {entries:edited}=inspectLayout(code)
  if(!order.length||order.some(id=>!id.startsWith(group+'.')||!token.test(id.slice(group.length+1)))||
    new Set(order).size!==order.length)throw Error('Choose distinct, simple keys from this group.')
  const slots=order.map(id=>edited.get(id)?.[0])
  if(slots.some(e=>!e))throw Error('Declare each item explicitly before changing the order.')
  const prefix=e=>e.key.slice(0,e.key.lastIndexOf('.')+1)
  if(new Set(slots.map(prefix)).size!==1)throw Error('Keep the group items in one scope before reordering.')
  const ranges=slots.map(e=>[e.start+code.slice(e.start,e.end).search(/\S/),e.end])
  const sorted=[...ranges].sort((a,b)=>a[0]-b[0])
  let next=code
  for(let i=sorted.length-1;i>=0;i--){
    const [a,b]=sorted[i]
    next=next.slice(0,a)+code.slice(...ranges[i])+next.slice(b)
  }
  return next
}
