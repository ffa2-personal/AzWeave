import {z} from 'zod'

// A tool call may only use arguments the tool defines. Zod drops an unknown
// key without a word, so a misspelt or invented argument would look accepted.
// This copies a tool's input schema with every fixed-shape object made strict,
// at any depth. Free-form maps, such as an inline companion, are left alone.
const inner={optional:'innerType',nullable:'innerType',default:'innerType',prefault:'innerType',readonly:'innerType',nonoptional:'innerType',array:'element'}
const never=z.never()
function unknown(keys,shape){
  const accepted=Object.keys(shape)
  return `Unknown argument${keys.length>1?'s':''} ${keys.map(key=>JSON.stringify(key)).join(', ')} (${
    accepted.length?'accepted: '+accepted.join(', '):'this takes no arguments'})`
}
// When every reading of a value fails, report the one that only has unknown arguments.
function closest(issue){
  const fits=issue.errors?.filter(issues=>issues.length&&issues.every(i=>i.code==='unrecognized_keys'))
    .sort((a,b)=>a[0].keys.length-b[0].keys.length)[0]
  return fits?.[0].message
}
export function strictArguments(schema){
  const {def}=schema
  const copy=changes=>schema.clone({...def,...changes},{parent:true})
  if(def.type==='object'){
    if(def.catchall&&def.catchall.def.type!=='never')return schema
    const shape=Object.fromEntries(Object.entries(def.shape).map(([key,value])=>[key,strictArguments(value)]))
    return copy({shape,catchall:never,error:issue=>issue.code==='unrecognized_keys'?unknown(issue.keys,shape):def.error?.(issue)})
  }
  if(def.type==='union')return copy({options:def.options.map(strictArguments),
    error:issue=>(issue.code==='invalid_union'?closest(issue):undefined)??def.error?.(issue)})
  if(inner[def.type])return copy({[inner[def.type]]:strictArguments(def[inner[def.type]])})
  return schema
}
