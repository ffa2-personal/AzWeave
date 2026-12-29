import {inspectArchitecture} from '../core/inspect.mjs'
import {profile,serviceProperty} from './services.mjs'

import {checks,patterns,modelChecks,recoveryServices} from './guidance.mjs'
import {geographyOf,residencyCode,regionName} from './regions.mjs'
import {durationSeconds,validateField,since} from '../core/azweave.mjs'
import {trackedBy,likelyRecords} from '../core/records.mjs'
import {networkPaths} from './network-paths.mjs'
import {networkEvidence} from '../core/architecture-views.mjs'
import {dependencyReport} from './dependencies.mjs'
import {prioritize} from './priorities.mjs'

function evaluate(nodes,flows,sequence,paths){
  const findings=[],calls=[]
  const services=nodes.filter(n=>n.service&&!n.group)
  const connected=new Set(flows.flatMap(e=>[e.src,e.dst]))
  const byId=new Map(services.map(n=>[n.id,n.service]))
  const matches=(id,keys)=>keys.includes(byId.get(id)?.icon)||keys.includes(byId.get(id)?.role)
  for(const {match,...rule} of checks){
    const add=(ids,evidence,via)=>(match.src?calls:findings).push({...rule,ids,...(via&&{via}),evidence})
    if(match==='unlabeled'){
      for(const e of flows)if(!e.label)add([e.src,e.dst],'Unlabeled connection.')
    }else if(match==='isolated'){
      if(!sequence)for(const n of services)if(!connected.has(n.id))add([n.id],'No visible connections.')
    }else if(match==='azure-boundary'){
      const groups=nodes.filter(g=>g.group&&services.some(n=>n.id.startsWith(g.id+'.')&&n.service.family==='azure'))
      if(groups.length)add(groups.map(g=>g.id),'Azure services appear inside a diagram boundary.')
    }else if(match.src){
      const from=[match.src].flat(),to=[match.dst].flat()
      const seen=new Set()
      for(const e of flows){
        const [src,dst,arrow]=matches(e.src,from)?[e.src,e.dst,e.dstArrow]:[e.dst,e.src,e.srcArrow]
        if(!matches(src,from)||!matches(dst,to)||arrow==='none')continue
        const pair=JSON.stringify([src,dst])
        if(seen.has(pair))continue
        seen.add(pair)
        add([src,dst],`Direct connection: ${src} → ${dst}.`)
      }
      // Restricting direct access is about the direct connection alone.
      if(!sequence&&rule.id!=='front-door-origin')for(const {id} of services)if(matches(id,from))for(const [dst,{via}] of paths(id)){
        if(!matches(dst,to)||seen.has(JSON.stringify([id,dst])))continue
        add([id,dst],`Through the network: ${[id,...via,dst].join(' → ')}.`,via)
      }
    }else{
      const keys=[match].flat()
      const matched=services.filter(n=>matches(n.id,keys))
      if(matched.length)add(matched.map(n=>n.id),`Shown: ${[...new Set(matched.map(n=>n.service.title))].join(', ')}.`)
    }
  }
  // Lead with evidence from actual paths before general service questions.
  return [...calls,...findings]
}
// A declared fact that answers a rule's question. These are listed apart from
// the findings, so that a reviewer can check the fact without being asked again.
const settledBy=({id,title},ids,fact)=>({id,title,ids,fact})
// Compare declared requirements with declared fields. An invalid target or an
// unknown region or residency value yields no finding.
function compare({services,connections,requirements},shielded,settled,logical){
  const {availability,'recovery-point':rpo,'data-residency':residency}=requirements
  const geography=residencyCode(residency),seconds=durationSeconds(rpo,'recovery-point')
  const recovery=['recovery-time','recovery-point'].filter(key=>durationSeconds(requirements[key],key)!==null).map(key=>`${key} ${requirements[key]}`).join(', ')
  const percent=/^\d+(?:\.\d+)?%?$/.test(availability)?parseFloat(availability):NaN
  const identities=new Map(services.map(s=>[s.id,s.identity]))
  const messaging=new Set(services.filter(s=>profile(s.icon)?.role==='Messaging').map(s=>s.id))
  const calls=(c,id)=>c.arrow!=='--'&&(c.src===id||(c.arrow==='<->'&&c.dst===id))
  // An arrow can also follow the data, so the service that signs in may be its
  // destination. "managed-identity" does not say whose: count it for the
  // destination only when the source declares no identity of its own.
  const receives=(c,{id,identity})=>c.arrow!=='--'&&c.dst===id&&(c.authentication===identity||
    c.authentication==='managed-identity'&&['system-assigned','user-assigned'].includes(identity)&&!identities.get(c.src))
  // Stating that there is no redundancy does not answer what supports the target.
  const unprotected=s=>!s.redundancy||String(s.redundancy).trim().toLowerCase()==='none'
  // The same service in another region, connected to this one: a declared replica.
  // A region the catalog does not recognize proves nothing, however it is spelt.
  const replica=s=>regionName(s.region)&&services.find(o=>o.id!==s.id&&o.icon===s.icon&&regionName(o.region)&&regionName(o.region)!==regionName(s.region)&&
    connections.some(c=>(c.src===s.id&&c.dst===o.id)||(c.src===o.id&&c.dst===s.id)))
  const evidence={
    'residency-region':s=>geography&&(geographyOf(s.region)??geography)!==geography&&`Declared: region ${s.region}, data-residency ${residency}.`,
    'residency-unplaced':s=>geography&&!s.region&&`Declared: data-residency ${residency}, no region.`,
    'availability-redundancy':s=>percent>=99.9&&percent<=100&&unprotected(s)&&`Declared: availability ${availability}, ${s.redundancy?'redundancy '+s.redundancy:'no redundancy'}.`,
    'rpo-redundancy':s=>seconds!==null&&seconds<=3600&&!s.redundancy&&`Declared: recovery-point ${rpo}, no redundancy.`,
    'identity-unused':s=>s.identity&&!logical.some(c=>c.authentication&&(calls(c,s.id)||receives(c,s)))&&`Declared: identity ${s.identity}, no connection shown using it.`,
    'backup-target':()=>recovery&&!shielded&&`Declared: ${recovery}, no backup or recovery service shown.`
  }
  const findings=[]
  for(const {match,...rule} of modelChecks){
    const add=(ids,found,values,operation,via)=>findings.push({...rule,ids,...(via&&{via}),...(operation&&{operation}),evidence:found,question:rule.question.replace(/\{(\w+)\}/g,(_,key)=>values[key])})
    if(rule.id==='auth-without-identity'){
      const seen=new Set()
      for(const {src,dst,arrow,authentication,via} of logical){
        // Either end of a bidirectional connection can be the caller.
        const callers=arrow==='<->'?[src,dst]:[src],pair=JSON.stringify([src,dst])
        if(authentication!=='managed-identity'||arrow==='--'||seen.has(pair)||!callers.every(id=>identities.has(id)&&!identities.get(id)))continue
        // Messages follow the arrow, but the consumer signs in to the queue.
        if(messaging.has(src)&&identities.get(dst))continue
        seen.add(pair)
        add([src,dst],`Declared: managed-identity authentication from ${src} to ${dst}, no identity.`,{src,dst},undefined,via)
      }
    }else if(rule.id==='repeat-delivery'){
      const seen=new Set()
      for(const {src,dst,interaction,delivery,operation} of connections){
        if(delivery!=='at-least-once')continue
        const key=JSON.stringify([src,dst,interaction,operation])
        if(seen.has(key))continue
        seen.add(key)
        const call=operation?' ('+operation+')':''
        add([src,dst],`Declared: ${interaction} from ${src} to ${dst}${call}, delivery ${delivery}.`,
          {src:src+call,dst},operation)
      }
    }else if(rule.id==='sensitive-public'){
      const seen=new Set()
      for(const {src,dst,data,connectivity} of connections){
        if(connectivity!=='public'||!['confidential','restricted'].includes(data))continue
        const key=JSON.stringify([src,dst,data])
        if(seen.has(key))continue
        seen.add(key)
        add([src,dst],`Declared: data ${data}, connectivity ${connectivity}.`,{src,dst,data})
      }
    }else for(const s of services){
      if(match&&![match].flat().includes(profile(s.icon)?.role))continue
      const found=evidence[rule.id](s)
      const copy=found&&['backup-target','rpo-redundancy'].includes(rule.id)&&replica(s)
      if(copy)settled.push(settledBy(rule,[s.id],`Declared: ${copy.id} (region ${copy.region}) is connected to ${s.id} (region ${s.region}) and is the same service.`))
      else if(found)add([s.id],found,{...s,availability,rpo,residency})
    }
  }
  return findings
}
export async function review(text,options={}){
  const {shapes,edges,sequence,references,warnings,boards,model}=await inspectArchitecture(text,options)
  const declarations=new Map(model?.services.map(s=>[s.id,s]))
  const nodes=shapes.map(({id,label,group,icon})=>{
    const declared=declarations.get(id)
    const service=profile(declared?.icon||icon)
    return {id,label,group,icon,service,declared,linked:references.some(r=>r.node===id&&r.url===service?.learn)}
  })
  const suggestions=[]
  const ids=new Set(nodes.map(n=>n.id))
  const flows=edges.filter(e=>ids.has(e.src)&&ids.has(e.dst))
  const paths=networkPaths(nodes,flows,model)
  const findings=evaluate(nodes,flows,sequence,paths),settled=[]
  const dependencies=model?dependencyReport(model,shapes,flows,sequence?undefined:paths):undefined
  if(model){
    const goals=Object.entries(model.requirements)
    const recovery=goals.filter(([key])=>['recovery-time','recovery-point','availability'].includes(key))
    const performance=goals.filter(([key,value])=>['latency','throughput'].includes(key)&&!validateField(key,value))
    const declared=targets=>' Declared targets: '+targets.map(([k,v])=>`${k}: ${v}`).join(', ')+'.'
    const zones=new Set(model.services.filter(s=>s.resourceType?.toLowerCase()==='microsoft.network/privatednszones').map(s=>s.id))
    // Innermost first, so an endpoint is settled by the closest linked network.
    const networks=model.boundaries.filter(networkEvidence).sort((a,b)=>b.id.length-a.id.length)
    const zoneOf=network=>model.connections.map(c=>zones.has(c.src)&&c.dst===network.id?c.src:zones.has(c.dst)&&c.src===network.id?c.dst:null).find(Boolean)
    for(const f of [...findings]){
      const drop=()=>findings.splice(findings.indexOf(f),1)
      if(f.id==='managed-sql'){
        const [caller,database]=f.ids
        const routed=paths(caller).get(database)?.pairs??[]
        const on=(c,[src,dst])=>c.src===src&&c.dst===dst||c.src===dst&&c.dst===src
        // A shared hop also carries calls that name another service as their scope.
        const between=model.connections.filter(c=>c.authentication&&(on(c,f.ids)||(!c.scope||c.scope===database)&&routed.some(pair=>on(c,pair))))
        const managed=between.filter(c=>c.authentication==='managed-identity'&&c.arrow!=='--'&&(c.src===caller||c.arrow==='<->'||c.dst!==caller&&routed.some(([src,dst])=>c.src===src&&c.dst===dst)))
        // Every authenticated connection between the two, in either direction, must be the caller's own grant on this database.
        if(managed.length&&between.every(c=>c.authentication==='managed-identity'&&c.principal===caller&&c.scope===database)){
          settled.push(settledBy(f,f.ids,'Declared: '+managed.map(c=>`permission ${c.action} for ${caller} on ${database} (operation ${c.operation})`).join(', ')+'.'))
          drop()
        }else if(managed.length){
          f.evidence+=' Managed identity is specified.'
          f.question='Which database permissions does the managed identity need, and how will you verify them?'
        }
      }
      if(f.id==='private-dns'&&zones.size){
        const linked=new Map()
        for(const id of f.ids)for(const network of networks){
          const zone=id.startsWith(network.id+'.')&&zoneOf(network)
          if(!zone)continue
          const key=JSON.stringify([zone,network.id])
          linked.set(key,[...linked.get(key)??[],id])
          break
        }
        for(const [key,ids] of linked){
          const [zone,network]=JSON.parse(key)
          settled.push(settledBy(f,ids,`Declared: private DNS zone ${zone} linked to network ${network}.`))
        }
        const answered=new Set([...linked.values()].flat())
        f.ids=f.ids.filter(id=>!answered.has(id))
        if(!f.ids.length)drop()
      }
      // A messaging icon alone says nothing about delivery semantics.
      if(f.id==='delivery'&&since(model.version,'0.6')){
        f.question='Which failures are transient, and what happens when retries are exhausted?'
        f.rationale='Define a retry limit and how operators can investigate unsuccessful processing.'
      }
      if(f.id==='landing-zone'){
        const owners=model.boundaries.filter(b=>b.owner&&!validateField('owner',b.owner)&&f.ids.includes(b.id))
        if(owners.length)f.evidence+=' Declared boundary owners: '+owners.map(b=>`${b.id}: ${b.owner}`).join(', ')+'.'
      }
      if(f.id==='web-baseline'&&model.requirements.availability&&!validateField('availability',model.requirements.availability))f.audience='team'
      if(f.id==='restore'&&recovery.length){
        f.evidence+=declared(recovery)
        // With both targets stated, how to meet them is our work.
        const stated=key=>recovery.some(([k])=>k===key)
        if(stated('recovery-time')&&stated('recovery-point')){
          f.audience='team'
          f.question='How does each data store meet these targets, and who will test a restore?'
        }else if(stated('recovery-time'))f.question='How much data can the business lose?'
        else if(stated('recovery-point'))f.question='How long can the business be without this system?'
      }
      if(f.id==='capacity'&&performance.length){
        const {throughput,latency}=Object.fromEntries(performance)
        const target=throughput&&latency?`${throughput} at ${latency}`:throughput?`throughput of ${throughput}`:`latency of ${latency}`
        f.evidence+=declared(performance)
        f.question=`How was ${target} validated?`
        if(throughput&&latency)f.audience='team'
      }
    }
    findings.push(...compare(model,nodes.some(n=>recoveryServices.includes(n.service?.icon)),settled,paths.calls(model.connections)))
    // A caller that reaches SQL without saying how is asked about that path, so
    // do not also say that its identity has no use.
    const asked=new Set(dependencies.results.filter(r=>r.trigger==='authentication'&&r.state==='unconfirmed'&&r.facts.identity).map(r=>r.ids[0]))
    for(const f of findings.filter(f=>f.id==='identity-unused'&&asked.has(f.ids[0])))findings.splice(findings.indexOf(f),1)
    findings.push(...dependencies.results.filter(r=>r.state==='unconfirmed'||r.state==='contradicted'))
    // Findings a decision or question already covers stay listed, marked for dimming or filtering.
    for(const f of findings){
      const tracked=trackedBy(f,model)
      if(tracked)f.tracked=tracked
    }
    for(const [f,likely] of likelyRecords(findings,model))f.likely=likely
  }
  for(const {id,service,group} of nodes){
    if(!service||group)continue
    if(sequence||!/^[\w.-]+$/.test(id))continue
    for(const rule of patterns){
      const {from,to:icon,label}=rule
      if(from!==service.role&&from!==service.icon)continue
      const targets=nodes.filter(n=>n.service?.icon===icon)
      const target=profile(icon)
      if(!target||targets.length>1)continue
      const prefix=id.slice(0,id.lastIndexOf('.')+1)
      const dst=targets[0]?.id??prefix+icon.split(':')[1].replaceAll('-','_')
      if(!/^[\w.-]+$/.test(dst)||(!targets.length&&nodes.some(n=>n.id.toLowerCase()===dst.toLowerCase())))continue
      if(flows.some(e=>e.src===id&&e.dst===dst||e.src===dst&&e.dst===id))continue
      const declaration=targets.length?'':`${dst}: ${JSON.stringify(target.title)} {${serviceProperty(icon,model)}}\n`
      suggestions.push({...rule,src:id,dst,target,evidence:`${id} uses ${service.title}.`,create:!targets.length,d2:`${declaration}${id} -> ${dst}: "${label}"`})
    }
  }
  return {priorities:prioritize(findings,model,settled),nodes,flows,suggestions,findings,settled,warnings,boards,model,dependencies,scope:'Base diagram only, as declared in the source. Questions describe design decisions to verify, not deployment failures. Nothing was compared with deployed Azure resources.'}
}
