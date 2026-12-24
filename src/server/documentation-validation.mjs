import {operationId} from '../core/azweave.mjs'

const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value)
const exact=(value,keys)=>object(value)&&Object.keys(value).length===keys.length&&keys.every(key=>Object.hasOwn(value,key))
const text=value=>typeof value==='string'&&value.isWellFormed()&&!!value.trim()&&!value.includes('\0')
const line=value=>text(value)&&!/[\r\n\u2028\u2029]/.test(value)
export const validId=value=>typeof value==='string'&&operationId.test(value)&&value!=='null'

function validTarget(target){
  if(exact(target,['node']))return line(target.node)
  if(exact(target,['operation']))return validId(target.operation)
  return exact(target,['src','dst'])&&line(target.src)&&line(target.dst)
}

// The service and the store both accept only these fields. Never echo private
// file contents when reporting a malformed item.
export function validateItem(item){
  const fields=['id','kind','title','content','target']
  if(item?.kind==='code')fields.push('language')
  if(!exact(item,fields)||!['markdown','code'].includes(item.kind))
    throw Error('Provide id, kind (markdown or code), title, content and target. Only code requires a language.')
  if(!validId(item.id))throw Error('Use a documentation ID of 1–64 lowercase letters, digits and hyphens starting with a letter.')
  if(!line(item.title)||item.title.length>160)throw Error('Provide a single-line title of 1–160 characters.')
  if(!text(item.content)||item.content.length>32768)throw Error('Provide 1–32768 characters of nonblank documentation.')
  if(item.kind==='code'&&(typeof item.language!=='string'||!/^[A-Za-z][A-Za-z0-9#+._-]{0,31}$/.test(item.language)))
    throw Error('Provide a code language tag of up to 32 characters, e.g. sql.')
  if(!validTarget(item.target))throw Error('Target one node, named operation or directed src and dst pair.')
}

export function validateItems(items){
  if(!Array.isArray(items))throw Error('Expected a list of documentation items.')
  const ids=new Set()
  for(const item of items){
    validateItem(item)
    if(ids.has(item.id))throw Error('Duplicate documentation ID.')
    ids.add(item.id)
  }
}
