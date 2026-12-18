// Offline comparison of one approved contract and one normalized inventory.
// Never consult the open diagram, a clock, a provider or a template evaluator.
import {verifyContract} from './contract-verification.mjs'
import {byCodePoint,digest,utcTime} from './digest.mjs'
import {vocabulary} from './architecture-spec.mjs'

const id=value=>typeof value==='string'&&/^\S(?:[^\r\n]*\S)?$/.test(value)
const hash=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value)
const byId=(a,b)=>byCodePoint(a.id,b.id)
const fields=['identity','region']
function check(ok,message){
  if(!ok)throw Error(`Invalid implementation comparison: ${message}.`)
}
function shape(value,keys,what,optional=false){
  check(value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).every(key=>keys.includes(key))&&
    (optional||keys.every(key=>Object.hasOwn(value,key))),`expected ${what} with ${optional?'only supported fields':'keys'} ${keys.join(', ')}`)
}

// The normalized source is the input available to both consumers. Include the
// provenance, scope and mappings in its checksum, leaving out only the hash.
export function snapshotDigest({sourceDigest,...snapshot}){
  return digest({...snapshot,resources:[...snapshot.resources].sort(byId),
    mappings:[...snapshot.mappings].sort((a,b)=>byCodePoint(a.modelId,b.modelId)||byCodePoint(a.resourceId,b.resourceId))})
}

function readSnapshot(value,services){
  let snapshot=value
  if(typeof value==='string'){
    try{snapshot=JSON.parse(value.replace(/^\uFEFF/,''))}catch{throw Error('Invalid implementation comparison: invalid snapshot JSON.')}
  }
  shape(snapshot,['schemaVersion','sourceKind','environment','capturedAt','sourceDigest','scope','resources','mappings'],'snapshot')
  const {schemaVersion,sourceKind,environment,capturedAt,sourceDigest,scope,resources,mappings}=snapshot
  check(schemaVersion===1&&['iac','observed'].includes(sourceKind),'expected a version 1 iac or observed snapshot')
  shape(scope,['id','complete'],'scope')
  check(id(environment)&&id(scope.id)&&typeof scope.complete==='boolean','supply environment, scope.id and a boolean scope.complete')
  check(Array.isArray(resources)&&Array.isArray(mappings),'supply resources and mappings arrays')
  const inventory=new Map(),byService=new Map(),byResource=new Map()
  for(const [i,resource] of resources.entries()){
    shape(resource,['id','type','fields'],`resources/${i}`)
    check(id(resource.id)&&typeof resource.type==='string'&&/^[A-Za-z0-9.-]+(\/[A-Za-z0-9._-]+)+$/.test(resource.type),`invalid resources/${i} ID or type`)
    check(!inventory.has(resource.id),`duplicate resource ID at resources/${i}`)
    shape(resource.fields,fields,`resources/${i}/fields`,true)
    check(Object.values(resource.fields).every(v=>v===null||typeof v==='string'),`expected text or null in resources/${i}/fields`)
    inventory.set(resource.id,resource)
  }
  for(const [i,mapping] of mappings.entries()){
    shape(mapping,['modelId','resourceId'],`mappings/${i}`)
    const {modelId,resourceId}=mapping
    check(id(modelId)&&services.has(modelId)&&id(resourceId),`expected a contract service ID and resource ID at mappings/${i}`)
    const type=services.get(modelId).resourceType,resource=inventory.get(resourceId)
    if(resource&&type!=null)check(typeof type==='string'&&type.toLowerCase()===resource.type.toLowerCase(),`incompatible resource type at mappings/${i}`)
    if(!byService.has(modelId))byService.set(modelId,new Set())
    const ids=byService.get(modelId)
    check(!ids.has(resourceId),`duplicate mapping at mappings/${i}`)
    ids.add(resourceId)
    byResource.set(resourceId,(byResource.get(resourceId)??0)+1)
  }
  check(hash(sourceDigest)&&snapshotDigest(snapshot)===sourceDigest,'snapshot sourceDigest mismatch')
  return {sourceKind,environment,capturedAt:utcTime(capturedAt,'capturedAt'),sourceDigest,scope:{...scope},inventory,byService,byResource}
}

// A requirement can name a service directly or a decision recorded on it.
// An edge link has its own target; it does not apply to either endpoint.
function linkedRecords({records,spec,traceability},services){
  const links=new Map([...services.keys()].map(id=>[id,{requirements:new Set(),decisions:[]}]))
  const on=new Map(records.decisions.map(d=>[d.id,d.on?.node]))
  const decisions=[],requirements=[],included=new Set()
  for(const {id,title,status} of records.decisions){
    const link=links.get(on.get(id))
    if(!link)continue
    link.decisions.push(id)
    decisions.push({id,title,status})
  }
  for(const {target,requirement} of traceability.links){
    const link=links.get(target.node??on.get(target.decision))
    if(!link)continue
    link.requirements.add(requirement)
    included.add(requirement)
  }
  for(const {id,statement,status} of spec.requirements)if(included.has(id))requirements.push({id,statement,status})
  return {links,records:{requirements:requirements.sort(byId),decisions:decisions.sort(byId)}}
}

function compareField(field,intended,observed){
  if(intended===null)return {status:'unknown',reason:'undeclared-intent'}
  if(observed===null)return {status:'unknown',reason:'missing-field'}
  if(!vocabulary[field].includes(intended)||!vocabulary[field].includes(observed)||field==='identity'&&intended!=='system-assigned')
    return {status:'unknown',reason:'unsupported-value'}
  return {status:intended===observed?'matched':'different',reason:null}
}

/** Both inputs are JSON values or inline JSON text. Supply the baseline digest
 * independently; expectedDigest optionally pins the exact exported contract. */
export function compareImplementation(contract,snapshot,{baselineDigest,expectedDigest,environment,asOf,maxAgeMs}={}){
  check(hash(baselineDigest),'supply an independent approved baselineDigest')
  check(id(environment),'supply the expected environment')
  check(Number.isSafeInteger(maxAgeMs)&&maxAgeMs>=0,'supply maxAgeMs as a non-negative integer')
  asOf=utcTime(asOf,'asOf')
  const verified=verifyContract(contract,{baselineDigest,expectedDigest})
  const {manifest,contractDigest,model}=verified
  check(manifest.state==='approved','only approved contracts are supported')
  check(asOf>=manifest.asOf,'asOf precedes contract export')
  const services=new Map(model.services.map(service=>[service.id,service]))
  const nodes=new Set(model.nodes.map(node=>node.id))
  check(model.services.every(service=>nodes.has(service.id)),'contract service has no component mapping')
  const input=readSnapshot(snapshot,services)
  const {sourceKind,capturedAt,sourceDigest,scope,inventory,byService,byResource}=input
  check(input.environment===environment,'environment mismatch')
  check(capturedAt<=asOf,'capturedAt is after asOf')
  const stale=Date.parse(asOf)-Date.parse(capturedAt)>maxAgeMs
  const {links,records}=linkedRecords(verified,services),items=[]
  for(const service of [...services.values()].sort(byId)){
    const {id,resourceType}=service,ids=byService.get(id)
    const resourceId=ids?.size===1?ids.values().next().value:null
    const resource=inventory.get(resourceId),link=links.get(id)
    const requirements=[...link.requirements].sort(byCodePoint),decisions=link.decisions.sort(byCodePoint)
    let reason=null
    if(stale)reason='stale-snapshot'
    else if(!ids)reason='unmapped'
    else if(resourceId===null||byResource.get(resourceId)!==1)reason='ambiguous-mapping'
    else if(!resourceType)reason='unknown-resource-type'
    else if(!resource)reason=scope.complete?'missing-resource':'partial-inventory'
    for(const field of fields){
      const intended=service[field]??null
      const observed=reason===null?resource.fields[field]??null:null
      const result=reason?{status:reason==='missing-resource'?'missing':'unknown',reason}:compareField(field,intended,observed)
      items.push({target:{node:id},resourceId,field,intended,observed,sourceKind,requirements,decisions,...result})
    }
  }
  const extras=[...inventory.values()].filter(resource=>!byResource.has(resource.id)).map(({id,type})=>({id,type})).sort(byId)
  return {contractDigest,baselineDigest,sourceDigest,sourceKind,environment,scope,capturedAt,asOf,maxAgeMs,stale,items,extras,records}
}
