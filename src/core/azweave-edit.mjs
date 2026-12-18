import {compileAzWeave,serviceFields,boundaryFields,edgeFields,goals} from './azweave.mjs'

export const semanticFields=[...new Set([...serviceFields,...boundaryFields,...edgeFields,...goals])]
const bare=/^[A-Za-z0-9][\w.%/:+-]*$/
const same=(a,b)=>a.toLowerCase()===b.toLowerCase()
export const splice=(text,from,to,value)=>text.slice(0,from)+value+text.slice(to)
const literal=(value,previous)=>previous?.startsWith('"')||!bare.test(value)?JSON.stringify(value):value
const active=(map,key)=>map.children.some(c=>c.key===key&&!c.children&&c.value!==null)

// Set or remove one semantic field in .azweave source, editing only the lines
// involved. Target exactly one of {node}, {edge:{src,dst}} or neither for a
// requirement. Returns {text,warnings}; throws if the field would not land in
// the model, so callers never save a silently ignored or invalid value.
export function setField(text,{node,edge,field,value=null}){
  if(!semanticFields.includes(field))throw Error(`Unknown AzWeave field "${field}". Use one of ${semanticFields.join(', ')}.`)
  if(value!==null&&(typeof value!=='string'||!value.trim()||/[\r\n]/.test(value)))throw Error('Use a single-line value, or null to remove the field.')
  const requirement=goals.includes(field)
  if(requirement===Boolean(node||edge)||(node&&edge))
    throw Error(requirement?'Requirements apply to the whole diagram; omit node and edge.':'Supply exactly one of node or edge.')
  if(node&&!serviceFields.includes(field)&&!boundaryFields.includes(field))throw Error(`${field} belongs on a connection.`)
  if(edge&&!edgeFields.includes(field))throw Error(`${field} belongs on a node.`)
  const before=compileAzWeave(text)
  const {declarations}=before
  const eol=text.includes('\r\n')?'\r\n':'\n'
  let next
  if(requirement){
    const map=declarations.requirements.at(-1)
    if(map)next=setInMap(text,map,field,value,eol)
    else if(value===null)next=text
    else{
      const at=preamble(text)
      const block=`requirements: {${eol}  ${field}: ${literal(value)}${eol}}${eol}`
      next=splice(text,at,at,block+(at<text.length&&text[at]!=='\r'&&text[at]!=='\n'?eol:''))
    }
  }else if(node){
    const maps=declarations.maps.filter(m=>same(m.id,node)).map(m=>m.entry)
    const needs=field==='region'?['service','boundary']:serviceFields.includes(field)&&field!=='service'?['service']:
      boundaryFields.includes(field)&&field!=='boundary'?['boundary']:[]
    const map=needs.length?maps.findLast(m=>needs.some(k=>active(m,k))):maps.findLast(m=>active(m,field))??maps.at(-1)
    if(!map&&needs.length)throw Error(`${node} has no ${needs.join(' or ')} declaration. Set ${needs[0]} first.`)
    if(value===null&&(field==='service'||field==='boundary')&&map){
      const dependent=(field==='service'?serviceFields:boundaryFields).filter(k=>k!==field&&!(k==='region'&&active(map,field==='service'?'boundary':'service')))
      const left=dependent.filter(k=>map.children.some(c=>c.key===k))
      if(left.length)throw Error(`Remove ${left.join(', ')} from ${node} before removing ${field}.`)
    }
    if(map)next=setInMap(text,map,field,value,eol)
    else if(value===null)next=text
    else next=text.replace(/\s*$/,'')+eol+`${node}: {${field}: ${literal(value)}}`+eol
  }else{
    const matches=declarations.edges.filter(({endpoints,arrows})=>arrows.some((arrow,i)=>{
      const [a,b]=[endpoints[i],endpoints[i+1]]
      if(arrow==='->')return same(a,edge.src)&&same(b,edge.dst)
      if(arrow==='<-')return same(b,edge.src)&&same(a,edge.dst)
      return (same(a,edge.src)&&same(b,edge.dst))||(same(b,edge.src)&&same(a,edge.dst))
    }))
    const single=matches.filter(m=>m.arrows.length===1)
    if(!single.length)throw Error(matches.length?`${edge.src} -> ${edge.dst} is part of a chain. Split it into separate connections in Code first.`:
      `No connection ${edge.src} -> ${edge.dst}. Check the dotted IDs and direction with inspect_diagram.`)
    if(value===null)next=single.reduceRight((t,{entry})=>entry.children?setInMap(t,entry,field,null,eol):t,text)
    else{
      const {entry}=single[0]
      if(entry.children)next=setInMap(text,entry,field,value,eol)
      else{
        let at=entry.end
        while(at>entry.start&&/[ \t\r]/.test(text[at-1]))at--
        next=splice(text,at,at,`${entry.value===null?':':''} {${field}: ${literal(value)}}`)
      }
    }
  }
  const after=compileAzWeave(next)
  const invalid=after.warnings.filter(w=>w.code==='invalid-field'&&w.message.includes(` ${field}: `))
  if(invalid.length>before.warnings.filter(w=>w.code==='invalid-field'&&w.message.includes(` ${field}: `)).length)
    throw Error(invalid.at(-1).message.replace(/^Line \d+: /,''))
  const {model}=after
  const actual=requirement?[model.requirements[field]]:node?
    [...model.services,...model.boundaries].filter(r=>same(r.id,node)&&Object.hasOwn(r,field)).map(r=>r[field]):
    model.connections.filter(c=>(same(c.src,edge.src)&&same(c.dst,edge.dst))||(c.arrow!=='->'&&c.arrow!=='<-'&&same(c.src,edge.dst)&&same(c.dst,edge.src))).map(c=>c[field])
  const present=actual.filter(v=>v!==undefined)
  if(value===null&&present.length)throw Error(`Another declaration still sets ${field}. Edit the remaining declarations in Code.`)
  if(value!==null&&!present.includes(value))throw Error(`Could not set ${field}. Edit this declaration in Code.`)
  return {text:next,warnings:after.warnings}
}

// Offset after the header and leading comments, before the first statement.
export function preamble(text){
  let at=0
  for(const {0:line,index} of text.matchAll(/[^\n]*\n|[^\n]+$/g)){
    if(!/^\s*(?:#(?! @).*)?\s*$/.test(line))break
    at=index+line.length
  }
  return at
}

export function setInMap(text,map,field,value,eol,quote=literal){
  const fields=map.children.filter(c=>c.key===field&&!c.children)
  if(value===null)return fields.reduceRight((t,f)=>removeEntry(t,f),text)
  if(fields.length){
    const f=fields.at(-1)
    return splice(text,f.keyEnd+1,f.end,' '+quote(value,f.value))
  }
  const close=map.end-1
  if(text[close]!=='}')throw Error('Could not find the end of this map. Edit it in Code.')
  const line=`${field}: ${quote(value)}`
  if(!text.slice(map.open+1,close).includes('\n')){
    if(!text.slice(map.open+1,close).trim())return splice(text,map.open+1,close,line)
    let at=close
    while(at>map.open+1&&/[ \t]/.test(text[at-1]))at--
    return splice(text,at,at,(text[at-1]===';'?' ':'; ')+line)
  }
  const lineStart=text.lastIndexOf('\n',close-1)+1
  if(text.slice(lineStart,close).trim()){
    let at=close
    while(/[ \t]/.test(text[at-1]))at--
    return splice(text,at,at,(text[at-1]===';'?' ':'; ')+line)
  }
  const last=map.children.findLast(c=>c.key)
  const from=last?text.slice(last.start).search(/\S/)+last.start:-1
  const indent=last?text.slice(text.lastIndexOf('\n',from-1)+1,from).replace(/\S.*/,''):text.slice(lineStart,close)+'  '
  return splice(text,lineStart,lineStart,indent+line+eol)
}

export function removeEntry(text,f){
  let s=f.start
  while(s<f.end&&/\s/.test(text[s]))s++
  let e=f.end
  const lineStart=text.lastIndexOf('\n',s-1)+1
  const nl=text.indexOf('\n',e)
  const lineEnd=nl<0?text.length:nl
  if(!text.slice(lineStart,s).trim()&&!text.slice(e,lineEnd).replace(/^;/,'').trim())
    return splice(text,lineStart,nl<0?lineEnd:lineEnd+1,'')
  if(text[e]===';'){
    e++
    while(/[ \t]/.test(text[e]))e++
  }else{
    while(s>0&&/[ \t]/.test(text[s-1]))s--
    if(text[s-1]===';')s--
  }
  return splice(text,s,e,'')
}
