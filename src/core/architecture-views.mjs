import {hierarchy} from './visibility.mjs'
import {profile} from '../intelligence/services.mjs'

export function selectView({nodes,edges,model},view,extra=[]){
  const ancestors=hierarchy(nodes),reasons=new Map(),collapsed=new Set()
  function include(id,reason){
    if(!nodes.has(id))return
    for(const parent of ancestors.get(id))if(!reasons.has(parent))reasons.set(parent,'Containing group')
    reasons.set(id,reason)
  }
  const declared=new Map(model?.services.map(s=>[s.id,s]))
  const boundaries=new Map(model?.boundaries.map(s=>[s.id,s.boundary]))
  for(const node of nodes.values()){
    const {id,icon,group}=node
    const service=declared.get(id)
    const role=profile(service?.icon||icon)?.role
    if(view==='full'||view==='logical'||view==='executive'){
      include(id,group?'Group':'Component')
      if(view==='executive'&&group&&!ancestors.get(id).length)collapsed.add(id)
    }else if(view==='security'){
      if(service?.identity)include(id,`Identity: ${service.identity}`)
      else if(['Security','Identity'].includes(role))include(id,`Catalog: ${role}`)
    }else if(view==='network'){
      if(['vnet','subnet','network','virtual-network'].includes(boundaries.get(id)))include(id,`Boundary: ${boundaries.get(id)}`)
      else if(role==='Network')include(id,'Catalog: Network')
    }
  }
  for(const c of model?.connections||[]){
    const key=view==='network'?(c.connectivity?'connectivity':'protocol'):view==='security'?'authentication':null
    if(!key||!c[key])continue
    if(!edges.some(e=>e.src===c.src&&e.dst===c.dst||e.dst===c.src&&e.src===c.dst))continue
    for(const id of [c.src,c.dst])include(id,`${key}: ${c[key]}`)
  }
  for(const id of extra)include(id,'Manually included')
  return {included:new Set(reasons.keys()),reasons,collapsed}
}
