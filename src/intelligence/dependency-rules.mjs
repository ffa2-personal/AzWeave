import catalog from '../../knowledge/dependencies.json' with {type:'json'}
import {sources} from './guidance-sources.mjs'
import {catalogEntry} from './services.mjs'

export function validateRules({revision,rules}){
  if(!Number.isSafeInteger(revision)||revision<1)throw Error('Invalid dependency revision')
  const ids=new Set()
  return rules.map(rule=>{
    if(!rule.id||ids.has(rule.id)||!sources[rule.source]?.url||!/^\d{4}-\d{2}-\d{2}$/.test(rule.checked)||
      !catalogEntry(rule.from)||!catalogEntry(rule.to)||!rule.alternatives?.length||
      !['authentication','certificate'].includes(rule.trigger))throw Error('Invalid dependency rule '+rule.id)
    ids.add(rule.id)
    return {...rule,kind:'review',pillar:'Dependencies',sources:[sources[rule.source]]}
  })
}
export const dependencyRules=validateRules(catalog)
export const dependencyRevision=catalog.revision
