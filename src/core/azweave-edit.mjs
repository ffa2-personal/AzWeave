import {compileAzWeave,fieldsFor,validateField} from './azweave.mjs'
import {connectionPairs,pairKey} from './traceability.mjs'
import {joins} from './records.mjs'

// 0.7 permissions are edited as a group in editIntent to avoid partial grants.
export const semanticFields=[...new Set(Object.values(fieldsFor('0.6')).flat())]
const bare=/^[A-Za-z0-9][\w.%/:+-]*$/
const same=(a,b)=>a.toLowerCase()===b.toLowerCase()
export const splice=(text,from,to,value)=>text.slice(0,from)+value+text.slice(to)
const literal=(value,previous)=>previous?.startsWith("'")?`'${value.replaceAll("'","''")}'`:
  previous?.startsWith('"')||!bare.test(value)?JSON.stringify(value):value
const active=(map,key)=>map.children.some(c=>c.key===key&&!c.children&&c.value!==null)

// Keep indentation, quote style, spaces before a comment/brace and the CR of CRLF.
export function valueEdit(text,entry,value,quote=literal,end=entry.end){
  const raw=text.slice(entry.start,end)
  const to=entry.start+raw.trimEnd().length
  if(entry.value===null)return {from:to,to,value:': '+quote(value)}
  const from=to-entry.value.length
  return {from,to,value:(entry.value===''?' ':'')+quote(value,entry.value)}
}

// Indexed addresses follow the same ordered pairs as companion links. For
// older callers without an index, an undirected edge can be named either way.
export function selectConnection({model,declarations},edge,inventory){
  // Resolve a stable address against the current source, never against a
  // previously rendered index. The normal inventory checks still apply.
  if(edge.operation!==undefined){
    if(Object.keys(edge).length!==1||!edge.operation)throw Error('Use edge.operation alone or specify the endpoints.')
    const connection=model.connections.find(c=>c.operation===edge.operation)
    if(!connection)throw Error('Unknown operation. Check the IDs in inspect_diagram.')
    const {src,dst}=connection
    const index=model.connections.filter(c=>c.src===src&&c.dst===dst).indexOf(connection)
    edge={src,dst,index}
  }
  const {src,dst,index}=edge
  if(index!==undefined&&(!Number.isSafeInteger(index)||index<0))throw Error('edge.index must be a non-negative integer.')
  const matches=({src:a,dst:b,arrow})=>same(a,src)&&same(b,dst)||
    index===undefined&&(arrow==='--'||arrow==='<->')&&same(a,dst)&&same(b,src)
  const indices=[]
  model.connections.forEach((c,i)=>{if(matches(c))indices.push(i)})
  if(!indices.length)throw Error(`No connection ${src} -> ${dst}. Check the dotted IDs and direction with inspect_diagram.`)
  if(index===undefined&&indices.length>1)
    throw Error(`Multiple connections between ${src} and ${dst}. Supply edge.index, counting from 0 in the declared direction.`)
  const connection=indices[index??0]
  if(connection===undefined)throw Error(`No connection ${src} -> ${dst} at edge.index ${index}. Check inspect_diagram.`)
  const declaration=declarations.edges.findLast(d=>d.connection<=connection)
  if(declaration.entry.wildcard)throw Error('Declare wildcard connections explicitly in Code before editing them.')
  if(declaration.arrows.length!==1)throw Error(`${src} -> ${dst} is part of a chain. Split it into separate connections in Code first.`)
  if(inventory){
    // Wildcards and overrides can change the rendered list. Never apply an
    // index from that list to source unless the two agree in both directions.
    const selected=model.connections[connection]
    const pair=connectionPairs(inventory.edges,model.connections).get(pairKey(selected.src,selected.dst))
    const reverse=!same(selected.src,src)
    const ambiguous=index===undefined&&inventory.edges.filter(e=>reverse?
      joins(e,selected.dst,selected.src):joins(e,selected.src,selected.dst)).length!==1
    if(!pair.matched||ambiguous)throw Error(`Cannot pair the drawn and declared connections between ${src} and ${dst}. Edit the source in Code.`)
  }
  return {connection,entry:declaration.entry}
}

// Set or remove one semantic field in .azweave source, editing only the lines
// involved. Target exactly one of {node}, {edge:{src,dst,index?}} or neither for a
// requirement. Returns {text,warnings}; throws if the field would not land in
// the model, so callers never save a silently ignored or invalid value.
export function setField(text,{node,edge,field,value=null},inventory){
  if(!semanticFields.includes(field))throw Error(`Unknown AzWeave field "${field}". Use one of ${semanticFields.join(', ')}.`)
  const before=compileAzWeave(text)
  const {declarations}=before
  const {serviceFields,boundaryFields,edgeFields,goals}=fieldsFor(before.model.version)
  if(['interaction','delivery'].includes(field)&&!edgeFields.includes(field))
    throw Error(`${field} requires # azweave: 0.6. Preview the language upgrade first.`)
  if(field==='operation'&&!edgeFields.includes(field))throw Error('operation requires # azweave: 0.3. Review the header in Code first.')
  if(![serviceFields,boundaryFields,edgeFields,goals].some(keys=>keys.includes(field)))
    throw Error(`${field} requires # azweave: 0.2. Review the existing D2 children before changing the header in Code.`)
  if(value!==null&&(typeof value!=='string'||!value.trim()||/[\r\n]/.test(value)))throw Error('Use a single-line value, or null to remove the field.')
  const issue=value===null?null:validateField(field,value)
  if(issue)throw Error(`${field}: ${issue}.`)
  const requirement=goals.includes(field)
  if(requirement===Boolean(node||edge)||(node&&edge))
    throw Error(requirement?'Requirements apply to the whole diagram; omit node and edge.':'Supply exactly one of node or edge.')
  if(node&&!serviceFields.includes(field)&&!boundaryFields.includes(field))throw Error(`${field} belongs on a connection.`)
  if(edge&&!edgeFields.includes(field))throw Error(`${field} belongs on a node.`)
  const eol=text.includes('\r\n')?'\r\n':'\n'
  let next,selected
  if(requirement){
    const map=declarations.requirements.at(-1)
    if(map)next=setInMap(text,map,field,value,eol)
    else if(value===null)next=text
    else{
      const at=preamble(text)
      const block=`requirements: {${eol}  ${field}: ${literal(value)}${eol}}${eol}`
      next=splice(text,at,at,(at&&text[at-1]!=='\n'?eol:'')+block+(at<text.length&&text[at]!=='\r'&&text[at]!=='\n'?eol:''))
    }
  }else if(node){
    const maps=declarations.maps.filter(m=>same(m.id,node)).map(m=>m.entry)
    const kinds={service:serviceFields,boundary:boundaryFields}
    const needs=Object.keys(kinds).filter(k=>k!==field&&kinds[k].includes(field))
    const map=needs.length?maps.findLast(m=>needs.some(k=>active(m,k))):maps.findLast(m=>active(m,field))??maps.at(-1)
    if(!map&&needs.length)throw Error(`${node} has no ${needs.join(' or ')} declaration. Set ${needs[0]} first.`)
    if(value===null&&(field==='service'||field==='boundary')&&map){
      const other=field==='service'?'boundary':'service'
      const dependent=kinds[field].filter(k=>k!==field&&!(kinds[other].includes(k)&&active(map,other)))
      const left=dependent.filter(k=>map.children.some(c=>c.key===k))
      if(left.length)throw Error(`Remove ${left.join(', ')} from ${node} before removing ${field}.`)
    }
    if(map)next=setInMap(text,map,field,value,eol)
    else if(value===null)next=text
    else next=text+(text.endsWith('\n')?'':eol)+`${node}: {${field}: ${literal(value)}}`+eol
  }else{
    selected=selectConnection(before,edge,inventory)
    const {entry}=selected
    if(entry.children)next=setInMap(text,entry,field,value,eol)
    else if(value===null)next=text
    else{
      let at=entry.end
      while(at>entry.start&&/[ \t\r]/.test(text[at-1]))at--
      next=splice(text,at,at,`${entry.value===null?':':''} {${field}: ${literal(value)}}`)
    }
  }
  const after=compileAzWeave(next)
  const {model}=after
  const actual=requirement?[model.requirements[field]]:node?
    [...model.services,...model.boundaries].filter(r=>same(r.id,node)&&Object.hasOwn(r,field)).map(r=>r[field]):
    [model.connections[selected.connection][field]]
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
    const edit=valueEdit(text,fields.at(-1),value,quote)
    return splice(text,edit.from,edit.to,edit.value)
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
  if(!text.slice(lineStart,s).trim()){
    const tail=text.slice(e,lineEnd).replace(/^;/,'').trimStart()
    if(!tail)return splice(text,lineStart,nl<0?lineEnd:lineEnd+1,'')
    // A trailing comment becomes a standalone comment at the field's indent.
    if(tail.startsWith('#')||tail.startsWith('"""'))return splice(text,s,lineEnd-tail.length,'')
  }
  if(text[e]===';'){
    e++
    while(/[ \t]/.test(text[e]))e++
  }else{
    // The parser ends at the delimiter, including any spaces or CR before it.
    while(e>s&&/[ \t\r]/.test(text[e-1]))e--
    while(s>0&&/[ \t]/.test(text[s-1]))s--
    if(text[s-1]===';')s--
  }
  return splice(text,s,e,'')
}
