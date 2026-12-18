import snapshot from '../../knowledge/azure-types.json' with {type:'json'}
import catalog from '../../knowledge/catalog.json' with {type:'json'}

const {types,schemas,revision}=snapshot
const base=`https://github.com/Azure/bicep-types-az/blob/${revision}/generated/`
const mappings=new Map(catalog.services.filter(s=>s.resource).map(s=>[s.id,s.resource]))
const byType=new Map(types.map(row=>[row.type.toLowerCase(),row.type]))
export const resourceCount=types.length

// Indexed spelling of an Azure resource type, matched case-insensitively.
export const indexedType=value=>byType.get(value.toLowerCase())
export const servicesForType=type=>[...mappings].filter(([,r])=>r.type.toLowerCase()===type.toLowerCase()).map(([id])=>id)
// A kind or property discriminator means other products share the type.
export const sharedType=service=>Boolean(mappings.get(service)?.kind||mappings.get(service)?.properties)

function distance(a,b){
  let row=Array.from({length:b.length+1},(_,i)=>i)
  for(let i=1;i<=a.length;i++){
    const next=[i]
    for(let j=1;j<=b.length;j++)next[j]=Math.min(row[j]+1,next[j-1]+1,row[j-1]+(a[i-1]===b[j-1]?0:1))
    row=next
  }
  return row[b.length]
}
// Closest indexed type, preferring the same provider namespace.
export function similarType(value){
  const term=value.toLowerCase(),namespace=term.split('/')[0]+'/'
  const pool=[...byType.keys()].filter(t=>t.startsWith(namespace))
  let best,score=Math.max(3,Math.floor(term.length/4))+1
  for(const type of pool.length?pool:byType.keys()){
    if(Math.abs(type.length-term.length)>=score)continue
    const d=distance(term,type)
    if(d<score){best=type;score=d}
  }
  return best&&byType.get(best)
}

export function resourceFor(service){
  if(!mappings.has(service))return
  const {type,kind,properties}=mappings.get(service)
  const {version,ref,fields}=schemas[type]
  return {type,...(kind&&{kind}),...(properties&&{properties}),version,fields,source:base+ref.split('#')[0],ref}
}

export function searchResources(query,{offset=0,limit=20}={}){
  const term=query.trim().toLowerCase()
  const matches=types.filter(row=>row.type.toLowerCase().includes(term))
  const exact=matches.findIndex(row=>row.type.toLowerCase()===term)
  if(exact>0)matches.unshift(...matches.splice(exact,1))
  const items=matches.slice(offset,offset+limit).map(({type,versions})=>({
    type,versions,stable:versions.find(v=>v.length===10)??null,
    services:servicesForType(type)
  }))
  return {revision,source:base+'index.json',total:matches.length,items,
    nextOffset:offset+items.length<matches.length?offset+items.length:null}
}
