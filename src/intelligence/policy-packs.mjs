// User-selected data only. A source is a citation; an ID is looked up only
// among the supplied values. The canonical digest includes every rule.
import {idPattern,policyVersion,pointerOf,validateComparison} from '../core/architecture-spec.mjs'
import {byCodePoint,canonicalJson,digest} from '../core/digest.mjs'
import {describe} from '../core/traceability.mjs'

export const maxPolicySource=4*1024*1024
const isMap=value=>value!==null&&typeof value==='object'&&!Array.isArray(value)
const text=value=>typeof value==='string'&&!!value.trim()
const byId=(a,b)=>byCodePoint(a.id,b.id)
const keyOf=({pack,rule})=>`${pack}:${rule}`
export const policyCheckId=binding=>`${keyOf(binding)}:${binding.id}`

// Parse one JSON text or value. Only a complete, valid document has a digest.
export function parsePolicy(json){
  const diagnostics=[],invalid={pack:null,digest:null,diagnostics}
  const report=(code,path,message)=>diagnostics.push({code,pointer:pointerOf(path),message})
  let pack=json
  if(typeof json==='string'){
    if(json.length>maxPolicySource){
      report('too-large',[],'The policy pack is too large.')
      return invalid
    }
    try{pack=JSON.parse(json.replace(/^\uFEFF/,''))}catch{
      report('invalid-json',[],'Supply the policy pack as inline JSON text or an object.')
      return invalid
    }
  }
  function fields(item,at,keys){
    if(!isMap(item)){
      report('invalid-record',at,`Use an object with ${keys.join(', ')}.`)
      return false
    }
    for(const key of Object.keys(item).sort(byCodePoint))if(!keys.includes(key))report('unknown-key',[...at,key],`Unknown policy key "${key}". Use ${keys.join(', ')}.`)
    for(const key of keys)if(!Object.hasOwn(item,key))report('missing-field',[...at,key],`${key}: required.`)
    if(Object.hasOwn(item,'id')&&(!text(item.id)||!idPattern.test(item.id)))report('invalid-field',[...at,'id'],'Use a lowercase kebab-case ID.')
    return true
  }
  if(!fields(pack,[],['schemaVersion','id','version','source','rules']))return invalid
  if(pack.schemaVersion!==1)report('unsupported-version',['schemaVersion'],'Use "schemaVersion": 1 for policy packs.')
  if(!text(pack.version)||!policyVersion.test(pack.version))report('invalid-version',['version'],'Use one exact version, e.g. 1.0.0.')
  if(!text(pack.source))report('invalid-field',['source'],'Give the source of the policy as nonblank text.')
  const ids=new Set()
  if(!Array.isArray(pack.rules)||!pack.rules.length||pack.rules.length>10000)report('invalid-field',['rules'],'Supply 1 to 10000 rules.')
  else pack.rules.forEach((rule,i)=>{
    const at=['rules',i]
    if(!fields(rule,at,['id','statement','targetKind','field','op','expected']))return
    if(ids.has(rule.id))report('duplicate-id',[...at,'id'],'Each rule in this pack needs its own ID.')
    ids.add(rule.id)
    if(!text(rule.statement))report('invalid-field',[...at,'statement'],'Give the rule statement as nonblank text.')
    if(!['node','edge'].includes(rule.targetKind))report('unsupported-target',[...at,'targetKind'],'Use node or edge.')
    validateComparison(rule,rule.targetKind,at,report)
  })
  if(diagnostics.length)return invalid
  const normalized={...pack,rules:[...pack.rules].sort(byId)}
  return {pack:normalized,digest:digest(normalized),diagnostics}
}

// Checks that cannot all hold, whatever the design declares. An empty
// intersection can require three or more rules. A conflict that involves a
// bound policy rule keeps the shape it always had. One between the checks of a
// companion alone (docs/specs/AW-52-gaps.md, G1) also names each requirement
// with its owner, so a reviewer sees whose constraints disagree:
//   two or more comparisons of one field on one target allow no common value
//   a none check prohibits every value the comparisons on a connection allow
//   an absent check prohibits a connection that a comparison reads a field of
// Checks of a retired requirement take no part. Between the checks of a
// companion only those of agreed requirements do, whatever their priority: a
// proposed requirement is not yet asked for, so its check stays information,
// as it was before conflicts were reported without a pack.
function conflictsOf(spec){
  const records=new Map(spec.requirements.map(record=>[record.id,record]))
  const live=spec.checks.filter(check=>records.get(check.requirement)?.status!=='retired')
  const agreed=check=>records.get(check.requirement)?.status==='agreed'
  const groups=new Map(),prohibited=[],absent=[]
  for(const check of live){
    if(check.op==='none'||check.op==='absent'){
      if(agreed(check))(check.op==='none'?prohibited:absent).push(check)
      continue
    }
    const key=canonicalJson([check.target,check.field])
    if(!groups.has(key))groups.set(key,[])
    groups.get(key).push(check)
  }
  const conflicts=[]
  // Whose constraints disagree, in ID order. An owner is text the companion gives, or null.
  function plain(members,target,field,said){
    const checks=members.map(check=>check.id).sort(byCodePoint)
    const requirements=[...new Set(members.map(check=>check.requirement))].sort(byCodePoint).map(id=>({id,owner:records.get(id)?.owner??null}))
    const names=requirements.map(({id,owner})=>`${id} (${owner??'no owner recorded'})`)
    conflicts.push({id:checks.join(', '),target,field,checks,requirements,
      message:`Conflict: ${said(checks)} ${requirements.length>1?`Requirements ${names.slice(0,-1).join(', ')} and ${names.at(-1)} cannot both hold`:`Requirement ${names[0]} cannot hold`}. Review the constraints with ${requirements.length>1?'their owners':'its owner'}.`})
  }
  for(const all of groups.values()){
    // A group with a bound policy rule is read whole, as it always was.
    const bound=all.some(check=>check.id.includes(':')),group=bound?all:all.filter(agreed)
    if(!group.length)continue
    const {target,field}=group[0]
    let common
    for(const {op,expected} of group){
      const allowed=new Set(op==='eq'?[expected]:expected)
      common=common?common.filter(value=>allowed.has(value)):[...allowed]
      if(!common.length)break
    }
    if(!common.length){
      if(group.length<2)continue
      const checks=group.map(check=>check.id).sort(byCodePoint)
      if(bound)
        conflicts.push({id:checks.join(', '),target,field,checks,message:`Policy conflict: ${checks.join(', ')} allow no common ${field} on ${describe(target)}.`})
      else plain(group,target,field,checks=>`${checks.join(', ')} allow no common ${field} on ${describe(target)}.`)
      continue
    }
    // Every value the comparisons still allow is prohibited on any connection.
    const barred=Object.hasOwn(target,'edge')?prohibited.filter(check=>check.field===field&&common.includes(check.expected)):[]
    if(barred.length&&common.every(value=>barred.some(check=>check.expected===value)))
      plain([...group,...barred],target,field,checks=>`${checks.join(', ')} allow no ${field} on ${describe(target)}: ${barred.map(check=>check.id).sort(byCodePoint).join(', ')} ${barred.length>1?'prohibit':'prohibits'} ${common.join(', ')} on any connection.`)
  }
  for(const check of absent){
    const {src,dst,index}=check.target.edge
    const reading=live.filter(other=>agreed(other)).filter(({op,target})=>op!=='absent'&&target.edge&&target.edge.src===src&&target.edge.dst===dst&&(index==null||target.edge.index===index))
    if(reading.length)plain([check,...reading],check.target,null,()=>`${check.id} prohibits ${describe(check.target)}, and ${reading.map(other=>other.id).sort(byCodePoint).join(', ')} ${reading.length>1?'read':'reads'} a field of it, which needs the connection to exist.`)
  }
  return conflicts.sort(byId)
}

// parseSpec result + array of JSON texts/objects -> effective spec and
// separate review metadata. Any diagnostic invalidates the entire evaluation.
// Checks follow bindings in companion order, so diagnostics can point back
// into the original file. The evaluator and design digest sort checks by ID.
export function resolvePolicies(parsed,policies=[]){
  const diagnostics=[...parsed?.diagnostics??[]],packs=[],conflicts=[],policyDigests=[],exclusions=[]
  const report=(code,pointer,message)=>diagnostics.push({code,pointer,message})
  const rejected=()=>({spec:{...parsed,diagnostics},diagnostics,packs,policyDigests,conflicts,exclusions})
  if(!parsed)report('invalid-spec','','Supply the companion to evaluate.')
  if(!Array.isArray(policies))report('invalid-policies','/policies','Supply an array of inline JSON policy packs.')
  if(diagnostics.length)return rejected()
  const selected=new Map(),rules=new Map()
  policies.forEach((json,i)=>{
    const {pack,digest,diagnostics:errors}=parsePolicy(json)
    for(const {code,pointer,message} of errors)report(code,`/policies/${i}${pointer}`,message)
    if(!pack)return
    const {id,version,source}=pack
    if(selected.has(id))return report('duplicate-pack',`/policies/${i}/id`,`Select only one revision of policy pack ${id}.`)
    selected.set(id,{id,version,source,digest})
    for(const rule of pack.rules)rules.set(`${id}:${rule.id}`,rule)
  })
  if(diagnostics.length)return rejected()
  packs.push(...selected.values())
  packs.sort(byId)
  const accounted=new Set(),checks=[...parsed.checks??[]]
  for(const section of ['policyBindings','exclusions']){
    for(const [index,item] of (parsed[section]??[]).entries()){
      const at=`/${section}/${index}`,pack=selected.get(item.pack),key=keyOf(item),rule=rules.get(key)
      if(!pack){report('missing-pack',at+'/pack',`Supply policy pack ${item.pack} ${item.version} inline.`);continue}
      if(pack.version!==item.version)report('version-mismatch',at+'/version',`Expected ${item.pack} ${item.version}, received ${pack.version}.`)
      if(pack.digest!==item.digest)report('digest-mismatch',at+'/digest',`Policy ${item.pack} ${pack.version} has SHA-256 ${pack.digest}, which differs from the pin. Review the change before repinning.`)
      if(!rule){report('unknown-rule',at+'/rule',`No rule ${item.rule} in pack ${item.pack}.`);continue}
      if(section==='exclusions'){
        if(accounted.has(key))report('bound-exclusion',at,`Rule ${key} cannot be both bound and excluded.`)
        exclusions.push(item)
      }else{
        const {requirement,target}=item,{targetKind,field,op,expected}=rule
        if(!Object.hasOwn(target,targetKind))report('target-mismatch',at+'/target',`Rule ${key} requires a ${targetKind} target.`)
        checks.push({id:policyCheckId(item),requirement,target,field,op,expected})
      }
      accounted.add(key)
    }
  }
  for(const key of [...rules.keys()].sort(byCodePoint))if(!accounted.has(key))
    report('unbound-rule','/policyBindings',`Bind rule ${key} or exclude it with a rationale.`)
  exclusions.sort((a,b)=>byCodePoint(keyOf(a),keyOf(b)))
  if(diagnostics.length)return rejected()
  const spec={...parsed,checks}
  return {spec,diagnostics,packs,policyDigests:packs.map(pack=>pack.digest).sort(),conflicts:conflictsOf(spec),exclusions}
}

// The pins also identify packs when comparing stored designs without access
// to the original files. Every selected pack has at least one pin.
export function policySections(companion){
  const policyBindings=companion?.policyBindings??[]
  const exclusions=(companion?.exclusions??[]).map(item=>({id:keyOf(item),...item}))
  const pins=new Map()
  for(const {pack:id,version,digest} of [...policyBindings,...exclusions])pins.set(id,{id,version,digest})
  return {packs:[...pins.values()].sort(byId),policyBindings,exclusions}
}
