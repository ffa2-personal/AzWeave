// Boxes that name a Microsoft service but never declare it. They render without
// an icon and Review asks nothing about them, so say how to declare them. The
// name is only a hint: the service is never set from a label.
import {services,catalogEntry,findServices,findIcons} from './services.mjs'

const plain=text=>text.toLowerCase().replace(/[^a-z0-9]+/g,' ').trim()
const brand=/^(?:azure|microsoft|fabric|power) /
// What people write when the catalog title or ID says something else.
const common={
  'azure.app-service':['app service'],
  'azure.functions':['function app','azure functions'],
  'azure.kubernetes-service':['aks','kubernetes service'],
  'azure.api-management':['api management','apim'],
  'azure.sql-database':['azure sql','sql database'],
  'azure.storage-account':['storage account','blob storage','azure storage'],
  'azure.postgresql-flexible-server':['azure database for postgresql','azure postgresql'],
  'azure.mysql-flexible-server':['azure database for mysql','azure mysql'],
  'azure.web-application-firewall-policy':['waf policy'],
  'azure.virtual-machine-scale-set':['vm scale set','virtual machine scale set'],
  'azure.vpn-gateway':['vpn gateway'],
  'azure.expressroute-circuit':['expressroute'],
  'azure.nat-gateway':['nat gateway'],
  'azure.dns':['azure dns','private dns zone'],
  'azure.databricks':['databricks'],
  'azure.ai-search':['ai search'],
  'azure.speech':['azure speech'],
  'entra.entra-id':['entra id','azure ad','azure active directory']
}
// Everyday words that are also product names count only with their brand.
const everyday=new Set(['policy','monitor','firewall','language','notebook','pipeline','warehouse','data warehouse','speech','automation','dns','nat',
  'bastion','virtual machine','load balancer','fabric','foundry','data agent','function','external id','backup vault','semantic model','sentinel','lakehouse','notebook','eventstream'])
// A subnet, zone or network named after a service is not that service.
const place=/ (?:subnet|network|zone|boundary|region|subscription|resource group)s? /

const names=new Map()
const add=(name,service)=>{if(![name,name.replace(/s$/,'')].some(n=>everyday.has(n))&&!names.has(name))names.set(name,service)}
for(const [id,list] of Object.entries(common))for(const name of list)add(name,catalogEntry(id))
for(const service of services){
  const words=plain(service.service.split('.')[1]),title=plain(service.title),family=service.service.split('.')[0]
  for(const name of [title,words,title.replace(/s$/,''),title.replace(/ies$/,'y'),title.replace(brand,'')])if(name.includes(' ')||name===title||name===words)add(name,service)
  if(['azure','fabric'].includes(family))add(family+' '+words.replace(brand,''),service)
}
const longest=[...names].sort((a,b)=>b[0].length-a[0].length)

export function namedService(label){
  const text=` ${plain(label)} `
  if(place.test(text)&&!/ private dns zones? /.test(text))return
  return longest.find(([name])=>text.includes(` ${name} `)||text.includes(` ${name}s `))?.[1]
}

// Search as people name a service: the one they mean first, then the rest of the
// catalog, then artwork for a product without a profile.
export function searchServices(query){
  if(!query)return findServices(query)
  const meant=namedService(query),found=findServices(query)
  const all=meant?[meant,...found.filter(service=>service!==meant)]:found
  if(all.length)return all
  const single=query.replace(/ies\b/g,'y').replace(/s\b/g,'')
  const again=single===query?[]:findServices(single)
  return again.length?again:findIcons(query)
}

const drawn=new Set(['rectangle','square','cylinder','queue','package','cloud','hexagon','stored-data','stored_data','oval','circle'])
export function undeclaredServices({shapes,model,sequence},format){
  if(sequence)return []
  const declared=new Set((model?.services??[]).map(service=>service.id)),semantic=format==='azweave'
  return shapes.flatMap(({id,label,icon,type,group})=>{
    if(icon||group||!label||!drawn.has(type)||declared.has(id))return []
    const service=namedService(label)
    return service?[{code:'undeclared_service',id,message:`${id} names a Microsoft service but does not declare it, so it has no icon and ${semantic?'review skips it':'review cannot ask about it'}. `+
      `If it is ${service.title}, add {${semantic?'service: '+service.service:'icon: '+service.icon}}.`}]:[]
  })
}
