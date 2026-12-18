import {inspect} from '../core/inspect.mjs'
import {profile,serviceProperty} from './services.mjs'

import {checks,patterns} from './guidance.mjs'

function evaluate(nodes,flows,sequence){
  const findings=[],paths=[]
  const services=nodes.filter(n=>n.service&&!n.group)
  const connected=new Set(flows.flatMap(e=>[e.src,e.dst]))
  const byId=new Map(services.map(n=>[n.id,n.service]))
  const matches=(id,keys)=>keys.includes(byId.get(id)?.icon)||keys.includes(byId.get(id)?.role)
  for(const {match,...rule} of checks){
    const add=(ids,evidence)=>(match.src?paths:findings).push({...rule,ids,evidence})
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
    }else{
      const keys=[match].flat()
      const matched=services.filter(n=>matches(n.id,keys))
      if(matched.length)add(matched.map(n=>n.id),`Shown: ${[...new Set(matched.map(n=>n.service.title))].join(', ')}.`)
    }
  }
  // Lead with evidence from actual paths before general service questions.
  return [...paths,...findings]
}
export async function review(text,options={}){
  const {shapes,edges,sequence,references,warnings,boards,model}=await inspect(text,options)
  const declarations=new Map(model?.services.map(s=>[s.id,s]))
  const nodes=shapes.map(({id,label,group,icon})=>{
    const declared=declarations.get(id)
    const service=profile(declared?.icon||icon)
    return {id,label,group,icon,service,declared,linked:references.some(r=>r.node===id&&r.url===service?.learn)}
  })
  const suggestions=[]
  const ids=new Set(nodes.map(n=>n.id))
  const flows=edges.filter(e=>ids.has(e.src)&&ids.has(e.dst))
  const findings=evaluate(nodes,flows,sequence)
  if(model){
    const targets=Object.entries(model.requirements).filter(([key])=>['recovery-time','recovery-point','availability'].includes(key))
    for(const f of findings){
      if(f.id==='managed-sql'&&model.connections.some(c=>c.authentication==='managed-identity'&&c.arrow!=='--'&&
        ((c.src===f.ids[0]&&c.dst===f.ids[1])||(c.arrow==='<->'&&c.src===f.ids[1]&&c.dst===f.ids[0])))){
        f.evidence+=' Managed identity is specified.'
        f.question='Which database permissions does the managed identity need, and how will you verify them?'
      }
      if(f.id==='restore'&&targets.length){
        f.evidence+=' Declared targets: '+targets.map(([k,v])=>`${k}: ${v}`).join(', ')+'.'
        f.question='When was recovery tested against these targets?'
      }
    }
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
  return {nodes,flows,suggestions,findings,warnings,boards,model,scope:'Base diagram only. Questions describe design decisions to verify, not deployment failures.'}
}
