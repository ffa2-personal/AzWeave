import {dependencyRules,dependencyRevision} from './dependency-rules.mjs'
import {connectionPairs} from '../core/traceability.mjs'

function trigger(rule,edge,c){
  if(!c)return 'unknown'
  const label=(edge.label||'').trim()
  if(/^(depends on|dependson|deployment order|serverFarmId|subnet\.id)$/i.test(label))return 'no'
  if(rule.trigger==='certificate'){
    if(/^(tls|ssl|https|listener|server) cert(ificate)?$/i.test(label))return 'yes'
    return 'unknown'
  }
  if(c.authentication==='managed-identity')return 'yes'
  if(['key','connection-string','anonymous','certificate','sas'].includes(c.authentication))return 'no'
  return 'unknown'
}

// Only directed, compiled paths are candidates. Never join nodes by label or
// infer an integration from two unrelated service declarations.
export function dependencyReport(model,shapes,edges){
  const ids=new Set(shapes.map(s=>s.id))
  const nodes=new Map(model.services.filter(s=>ids.has(s.id)).map(s=>[s.id,s]))
  const supported=new Set(dependencyRules.flatMap(r=>[r.from,r.to]))
  const unsupported=[...nodes.values()].filter(n=>!supported.has(n.catalogId)).map(n=>n.id)
  const results=[]
  for(const {members,matched,found} of connectionPairs(edges,model.connections).values()){
    for(const [i,edge] of members.entries()){
      if(edge.srcArrow==='none'&&edge.dstArrow==='none')continue
      const [src,dst]=edge.dstArrow==='none'?[edge.dst,edge.src]:[edge.src,edge.dst]
      const caller=nodes.get(src),target=nodes.get(dst)
      const c=matched?found[i].connection:null
      for(const rule of dependencyRules){
        if(caller?.catalogId!==rule.from||target?.catalogId!==rule.to)continue
        const active=trigger(rule,edge,c),identity=caller.identity
        const state=active==='no'?'inapplicable':active==='unknown'?'unconfirmed':
          rule.alternatives.includes(identity)?'declared':rule.conflicts.includes(identity)?'contradicted':'unconfirmed'
        const question=active==='unknown'?(rule.trigger==='certificate'?
          'Does this path retrieve a TLS listener certificate from Key Vault?':
          'Does this app use managed identity for SQL access?'):rule.question
        results.push({...rule,ids:[src,dst],edge:edge.id,state,question,
          facts:{authentication:c?.authentication??null,identity:identity??null,label:edge.label??'',matched},
          evidence:edge.id+' · '+state+' · '+(rule.trigger==='certificate'?'purpose '+(edge.label||'unspecified'):'authentication '+(c?.authentication||'unspecified'))+' · caller identity '+(identity||'unspecified')})
      }
    }
  }
  return {revision:dependencyRevision,unsupported,results,
    gaps:results.filter(r=>r.classification!=='optional'&&['unconfirmed','contradicted'].includes(r.state)).length}
}
