import catalog from '../../knowledge/catalog.json' with {type:'json'}
import {d2Icon,searchIcons} from '../core/azure.js'
import {learnUrl} from '../core/references.mjs'
import {resourceFor,indexedType,servicesForType,sharedType,similarType} from './azure-resources.mjs'

// Catalog IDs name the product, not its icon file. Aliases keep earlier IDs
// compiling. The role describes the service, not its configuration.
export const services=catalog.services.map(({id,icon,role,description,learn,aliases=[]})=>{
  const {title,family}=d2Icon(icon)
  return {icon,service:id,aliases,title,family,role,description,resource:resourceFor(id),
    learn:learn?'https://learn.microsoft.com/en-us/'+learn:learnUrl(title)}
})
const byId=new Map(services.flatMap(s=>[[s.service,s],...s.aliases.map(alias=>[alias,s])]))
export const catalogEntry=id=>byId.get(id)

// A service value is a catalog ID or alias, or an Azure resource type from the
// local Bicep index. A type maps to a profile only when exactly one entry uses
// it and needs no discriminator; shared types such as Microsoft.Web/sites, or
// Microsoft.Cdn/profiles for Front Door and classic CDN, are left for the
// author to pick.
export function resolveService(value){
  if(!value.includes('/')){
    const entry=catalogEntry(value)
    return entry?{entry,resourceType:entry.resource?.type??null}:{}
  }
  const resourceType=indexedType(value)
  if(!resourceType)return {suggestion:similarType(value)}
  const candidates=servicesForType(resourceType)
  return {resourceType,candidates,entry:candidates.length===1&&!sharedType(candidates[0])?catalogEntry(candidates[0]):undefined}
}

// FNV-1a over the catalog, so models record which catalog compiled them.
let hash=0x811c9dc5
for(const c of JSON.stringify(catalog.services))hash=Math.imul(hash^c.charCodeAt(0),0x01000193)
export const catalogRevision=(hash>>>0).toString(16).padStart(8,'0')

export function serviceProperty(icon,semantic){
  const service=semantic&&profile(icon)?.service
  return service?`service: ${service}`:`icon: "${icon}"`
}
export function profile(icon){
  const code=d2Icon(icon)?.code
  return services.find(s=>s.icon===code)
}
// Artwork for a product without a profile. It has an icon and no review rules.
export const findIcons=query=>searchIcons(query).slice(0,5).map(({code,title,family})=>({icon:code,service:null,title,family}))
export function findServices(query=''){
  const matches=new Set(searchIcons(query).map(i=>i.code))
  const term=query.toLowerCase()
  return services.filter(s=>matches.has(s.icon)||`${s.role} ${s.description} ${s.service} ${s.aliases.join(' ')} ${s.resource?.type??''}`.toLowerCase().includes(term))
    .sort((a,b)=>Number(b.icon===query)-Number(a.icon===query))
}
