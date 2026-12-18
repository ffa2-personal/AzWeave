import snapshot from '../../knowledge/azure-types.json' with {type:'json'}
import catalog from '../../knowledge/catalog.json' with {type:'json'}

const {types,schemas,revision}=snapshot
const base=`https://github.com/Azure/bicep-types-az/blob/${revision}/generated/`
const mappings=new Map(catalog.services.filter(s=>s.resource).map(s=>[s.id,s.resource]))
export const resourceCount=types.length

export function resourceFor(service){
  if(!mappings.has(service))return
  const {type,kind}=mappings.get(service)
  const {version,ref,fields}=schemas[type]
  return {type,...(kind&&{kind}),version,fields,source:base+ref.split('#')[0],ref}
}

export function searchResources(query,{offset=0,limit=20}={}){
  const term=query.trim().toLowerCase()
  const matches=types.filter(row=>row.type.toLowerCase().includes(term))
  const exact=matches.findIndex(row=>row.type.toLowerCase()===term)
  if(exact>0)matches.unshift(...matches.splice(exact,1))
  const items=matches.slice(offset,offset+limit).map(({type,versions})=>({
    type,versions,stable:versions.find(v=>v.length===10)??null,
    services:[...mappings].filter(([,r])=>r.type.toLowerCase()===type.toLowerCase()).map(([id])=>id)
  }))
  return {revision,source:base+'index.json',total:matches.length,items,
    nextOffset:offset+items.length<matches.length?offset+items.length:null}
}
