import {hierarchy,resolveView} from './visibility.mjs'
import {d2Icon} from './azure.js'
import {services,catalogEntry} from '../intelligence/services.mjs'

export const views=['full','executive','logical','network','security']
// `boundary` is free text. These values, or a declared address space, mark a network boundary.
export const networkBoundaries=['vnet','virtual-network','subnet','network']
const roles={network:['Network','Gateway'],security:['Security','Identity']}
const edgeFields={network:['connectivity','protocol'],security:['authentication','data','encryption']}
const normal=value=>value.trim().toLowerCase().replace(/[\s_]+/g,'-')
// The declaration that makes a boundary a network, or undefined. Shared with Review.
export const networkEvidence=boundary=>typeof boundary?.boundary==='string'&&networkBoundaries.includes(normal(boundary.boundary))?
  `boundary: ${boundary.boundary}`:boundary?.['address-space']?`address-space: ${boundary['address-space']}`:undefined

// An icon is evidence only when every catalog entry using it has the same role.
const byIcon=new Map()
for(const s of services){
  const seen=byIcon.get(s.icon)
  byIcon.set(s.icon,seen===undefined||seen?.role===s.role?seen||s:null)
}
const arrowOf=e=>{
  const left=e.srcArrow!=='none',right=e.dstArrow!=='none'
  return left&&right?'<->':left?'<-':right?'->':'--'
}

// Every reason starts with the ID of the node or edge that supplied the evidence.
export function selectView(graph,view,extra=[]){
  return resolveView(graph.nodes,viewEvidence(graph,view),extra)
}

// Capture just the inclusion reasons needed by a reader, without the full
// semantic model, service catalog or editor state.
export function viewEvidence({nodes,edges,model},view){
  const ancestors=hierarchy(nodes),direct=new Map(),context=new Map(),collapsed=new Set()
  function include(id,reason){
    if(!nodes.has(id))return
    for(const parent of ancestors.get(id))if(!context.has(parent))context.set(parent,`${parent} contains ${id}`)
    if(!direct.has(id))direct.set(id,[])
    if(!direct.get(id).includes(reason))direct.get(id).push(reason)
  }
  const declared=new Map(model?.services.map(s=>[s.id,s]))
  const boundaries=new Map(model?.boundaries.map(s=>[s.id,s]))
  const connected=new Set(edges.flatMap(e=>[e.src,e.dst]))
  // A declared service is matched by its catalog ID alone, anything else by its icon. Labels are never read.
  function catalog(node){
    const service=declared.get(node.id)
    const entry=service?service.catalogId&&catalogEntry(service.catalogId):byIcon.get(d2Icon(node.icon)?.code)
    if(roles[view].includes(entry?.role))
      include(node.id,`${node.id} ${service?'service: '+service.service:'icon: '+node.icon} (catalog ${entry.service}, ${entry.role})`)
  }
  for(const node of nodes.values()){
    const {id,group}=node
    if(view==='full')include(id,`${id} full diagram`)
    else if(view==='logical'||view==='executive'){
      // Unconnected text is an annotation, not a component.
      if(group||(node.type==='text'||node.language)&&!connected.has(id))continue
      const top=ancestors.get(id)[0]
      include(id,view==='logical'?`${id} component`:top?`${id} inside top-level group ${top}`:`${id} ungrouped component`)
    }else if(view==='security'){
      const identity=declared.get(id)?.identity
      if(identity)include(id,`${id} identity: ${identity}`)
      catalog(node)
    }else if(view==='network'){
      const boundary=boundaries.get(id)
      const network=networkEvidence(boundary)
      if(network)include(id,`${id} ${network}`)
      catalog(node)
    }
  }
  if(view==='executive')for(const id of context.keys())if(!ancestors.get(id).length){
    include(id,`${id} top-level group, collapsed`)
    collapsed.add(id)
  }
  const fields=edgeFields[view]
  if(fields&&model){
    // The model lists connections in source order, as D2 numbers its edges.
    const pending=new Map()
    for(const e of edges){
      const key=JSON.stringify([e.src,e.dst,arrowOf(e)])
      if(!pending.has(key))pending.set(key,[])
      pending.get(key).push(e)
    }
    for(const c of model.connections){
      const ends=c.arrow==='<-'?[c.dst,c.src]:[c.src,c.dst]
      const edge=pending.get(JSON.stringify([...ends,c.arrow]))?.shift()
      if(!edge)continue
      for(const field of fields)if(c[field])for(const id of ends)include(id,`${edge.id} ${field}: ${c[field]}`)
    }
  }
  const notice=fields&&!model?'D2 has no declared semantic fields; only catalog evidence is available.':''
  return {direct:[...direct],context:[...context],collapsed:[...collapsed],notice}
}
