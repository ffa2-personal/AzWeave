import {nativeName,stem} from './formats.mjs'
import {validateItems} from './documentation-validation.mjs'

// Rules every diagram library applies, whether it keeps files or browser records.
export const fail=(message,status=400)=>{throw Object.assign(new Error(message),{status})}

export function checkName(name){
  if(typeof name!=='string'||!name.trim()||name!==name.trim()||
    /[<>:"/\\|?*\x00-\x1f]|[.]$|^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(name))
    fail('Choose a valid file name without a path.')
  if(!nativeName(name)&&!/\.(mmd|mermaid)$/i.test(name))fail('Include a .d2 or .azweave filename.')
  if(!stem(name).trim())fail('Enter a diagram name before the extension.')
}
export function checkText(text){
  if(typeof text!=='string'||text.length>8000000)fail('Invalid or oversized diagram.')
}

export const documentationLimit=2*1024*1024
export function checkSize(size){
  if(size>documentationLimit)fail('Documentation exceeds 2 MiB.',413)
}
export function encodeDocumentation(items){
  try{validateItems(items)}catch(e){fail(e.message)}
  const data=JSON.stringify({version:1,items})+'\n'
  checkSize(new TextEncoder().encode(data).length)
  return data
}

export function moveMap(moves){
  if(!Array.isArray(moves))fail('Expected a list of node moves.')
  const targets=new Map(),used=new Set()
  for(const move of moves){
    if(![move?.from,move?.to].every(id=>typeof id==='string'&&id.trim())||targets.has(move.from)||used.has(move.to))
      fail('Each node move must have a unique source and destination.')
    targets.set(move.from,move.to)
    used.add(move.to)
  }
  return targets
}
// The items with their targets moved, or undefined when none is affected.
export function remapDocumentation(items,moves){
  const targets=moveMap(moves)
  let changed=false,expanded=0
  const next=items.map(item=>{
    const target={...item.target}
    for(const key of ['node','src','dst']){
      const to=targets.get(target[key])
      if(to&&to!==target[key]){
        // Bound repeated expansions before serializing the remapped file.
        expanded+=to.length
        checkSize(expanded)
        target[key]=to
        changed=true
      }
    }
    return {...item,target}
  })
  if(changed)return next
}
