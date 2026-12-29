// A call drawn as separate network hops is still one call. These shapes carry
// traffic without becoming the caller: identity and authorization belong to the
// services at the two ends.
import {networkEvidence} from '../core/architecture-views.mjs'

const icons=new Set(['azure:private-endpoints','azure:virtual-networks','azure:subnet','azure:firewalls'])
const types=/^microsoft\.network\/(?:privateendpoints|virtualnetworks|virtualnetworks\/subnets|azurefirewalls)$/i
// Only for a plain shape. A declared service is what it says it is.
const names=/\b(?:private[ -]?(?:endpoint|link)|(?:vnet|virtual network)[ -]integration|subnet)\b/i

export function networkPaths(nodes,flows,model){
  const boundaries=new Set((model?.boundaries??[]).filter(networkEvidence).map(b=>b.id))
  const hop=n=>n.group?boundaries.has(n.id):icons.has(n.service?.icon)||types.test(n.declared?.resourceType)||
    !n.service&&!n.declared&&names.test(n.label||n.id)
  const hops=new Set(nodes.filter(hop).map(n=>n.id)),next=new Map()
  const link=(src,dst)=>next.set(src,[...next.get(src)??[],dst])
  if(hops.size){
    for(const e of flows){
      if(e.dstArrow!=='none')link(e.src,e.dst)
      if(e.srcArrow!=='none')link(e.dst,e.src)
    }
    // Entering a network reaches the hops drawn directly inside it.
    for(const id of hops)if(boundaries.has(id))for(const inner of hops)
      if(inner.startsWith(id+'.')&&!inner.slice(id.length+1).includes('.'))link(id,inner)
  }
  // Everything one caller reaches through at least one hop: the shortest path,
  // and every drawn pair that any such path can use.
  function from(src){
    const found=new Map()
    if(hops.has(src))return found
    const parent=new Map([[src,null]]),walked=[],queue=[src]
    for(const at of queue)for(const to of next.get(at)??[]){
      if(to===src||at===src&&!hops.has(to))continue
      walked.push([at,to])
      if(parent.has(to))continue
      parent.set(to,at)
      if(hops.has(to))queue.push(to)
    }
    for(const dst of parent.keys()){
      if(dst===src||hops.has(dst))continue
      const via=[],reaches=new Set([dst]),back=[dst]
      for(let at=parent.get(dst);at!==src;at=parent.get(at))via.unshift(at)
      for(const to of back)for(const [a,b] of walked)if(b===to&&!reaches.has(a)){reaches.add(a);back.push(a)}
      found.set(dst,{via,pairs:walked.filter(([a,b])=>reaches.has(a)&&reaches.has(b)&&(b===dst||hops.has(b)))})
    }
    return found
  }
  const known=new Map()
  const paths=src=>{
    if(!known.has(src))known.set(src,from(src))
    return known.get(src)
  }
  // Declared connections as calls between services. One that starts or ends at
  // a hop stands for each call it carries. A hop never signs in for itself.
  paths.calls=connections=>connections.flatMap(c=>{
    if(!hops.has(c.src)&&!hops.has(c.dst))return [c]
    const carried=[]
    for(const src of next.keys())for(const [dst,{via,pairs}] of paths(src))
      if((!c.scope||c.scope===dst)&&pairs.some(([a,b])=>a===c.src&&b===c.dst))carried.push({...c,src,dst,via})
    return carried.length?carried:hops.has(c.src)?[]:[c]
  })
  return paths
}
