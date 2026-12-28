// Architecture spec companion: requirements, their links, their checks and the
// questions that block approval, kept beside one .azweave source as
// <stem>.spec.json (docs/specs/SDA.md). Pure: callers supply the content, and
// no path, import or URL inside it is ever resolved.
import {regionNames,regionName} from '../intelligence/regions.mjs'

export const kinds=['objective','functional','quality','constraint','principle','assumption']
export const priorities=['mandatory','recommended','optional']
export const statuses=['proposed','agreed','retired']
// A link target has exactly one of these keys.
export const targetKinds=['node','decision','question','edge']
const sections=['schemaVersion','requirements','links','checks','blockingQuestions','policyBindings','exclusions']
const readable=sections.slice(1,-1).join(', ')+' and '+sections.at(-1)
export const verifications=['review','model','observation']
// The goals a measurement can be compared with (evidence.mjs). A requirement
// verified by observation names one of them in goalRef.
export const observedGoals=['recovery-time']
const enums={kind:kinds,priority:priorities,status:statuses,verification:verifications}
const fields=['id','statement','kind','priority','status','verification','owner','source','acceptance','goalRef']
const required=fields.slice(0,5)
const linkFields=['requirement','target'],edgeFields=['src','dst','index']
const targetForms='{"node": id}, {"decision": id}, {"question": id} or {"edge": {"src", "dst", "index"}}'
// A check compares one declared model field of a node or of a connection.
export const checkOps=['eq','in']
export const checkable={node:['region','identity'],edge:['connectivity','authentication','protocol']}
// The pinned vocabulary: the only values an enumerated field is compared on,
// case-sensitively. An expected value outside it is rejected here, and a model
// value outside it is never compared (fitness.mjs). region is the catalog of
// recognized regions. protocol has no list: it is one exact token, such as TDS.
export const vocabulary={
  region:regionNames,
  identity:['system-assigned','user-assigned','none'],
  connectivity:['private','private-endpoint','service-endpoint','vnet-integration','public','peering','vpn','expressroute'],
  authentication:['managed-identity','entra-id','key','sas','certificate','connection-string','anonymous']
}
const checkFields=['id','requirement','target','field','op','expected'],checkedFields=Object.values(checkable).flat()
// A prohibition states what the design must not hold (docs/specs/AW-52-gaps.md, G1).
//   absent  no connection runs from src to dst. The target is {"edge": {"src", "dst"}},
//           with an optional index, and there is no field and no expected value.
//   none    no connection declares the expected value of one connection field. The
//           target is {"connections": "all"}.
// Neither has a link to its target: a link to a connection that is rightly absent
// would be a broken reference. Policy packs keep the two comparisons above.
export const prohibitionOps=['absent','none']
export const everyConnection={connections:'all'}
const absentFields=['id','requirement','target','op']
const absentForm='{"edge": {"src", "dst"}}',everyForm=JSON.stringify(everyConnection).replace(':',': ')
export const idPattern=/^[a-z0-9]+(?:-[a-z0-9]+)*$/
export const policyVersion=/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/
export const maxSpecSource=4*1024*1024
const maxRecords=10_000

const isMap=value=>value!==null&&typeof value==='object'&&!Array.isArray(value)
const isText=value=>typeof value==='string'&&!!value.trim()
// RFC 6901 JSON pointer.
export const pointerOf=path=>path.map(part=>'/'+String(part).replaceAll('~','~0').replaceAll('/','~1')).join('')
// The problem with one expected value of a check on `field`, as [code, message].
function unexpected(field,value){
  if(!isText(value))return ['invalid-expected','use text that is not blank.']
  if(field==='protocol'&&/\s/.test(value))return ['invalid-expected',`"${value}" is not one token. Use the exact protocol name without spaces, e.g. TDS.`]
  const known=Object.hasOwn(vocabulary,field)?vocabulary[field]:null
  if(!known||known.includes(value))return
  const region=field==='region'&&regionName(value)
  return ['unknown-value',`"${value}" is not a recognized ${field}. `+(region?`Use ${region}.`:
    field==='region'?'Use the programmatic name of an Azure region, e.g. westeurope.':`Use one of ${known.join(', ')}.`)]
}

// A workload value alone establishes neither customer agreement nor measured performance.
export function targetNotice(approved){
  return approved?'Baseline design targets. Verify actual performance and compliance separately.':
    'Provisional design targets. Confirm scope, load and test conditions with the customer unless already covered by an approved baseline.'
}

// Read all target values from the current model. A scoped latency target
// is a separate reference, never a replacement for workload-wide latency.
export function declaredGoals(model){
  const result=isMap(model?.requirements)?{...model.requirements}:{}
  for(const {id,on,latency,percentile,window} of model?.objectives??[]){
    const scope=on.journey?'journey:'+on.journey:'service:'+on.service
    result['objective:'+id]=scope+' / '+percentile+' latency <= '+latency+' over '+window+' (target only)'
  }
  return result
}

// `json` is the companion as text or as a parsed value. `model` is the compiled
// model of the paired source, or nothing while requirements precede the design.
// Returns the records, links, checks and blocking question IDs that passed
// validation, each goal of the model with the active requirements that reference
// it, and one diagnostic per problem. Any diagnostic means the companion must
// not be evaluated further. Links and checks are read for shape only:
// traceability.mjs resolves their targets and fitness.mjs compares the model.
// A blocking question must be a question of the model. A requirement verified
// by observation must reference a recovery-time goal; evidence.mjs compares the
// supplied measurements with it.
export function parseSpec(json,model){
  const diagnostics=[],requirements=[],links=[],checks=[],blockingQuestions=[],policyBindings=[],exclusions=[],declared=declaredGoals(model)
  const report=(code,path,message)=>{diagnostics.push({code,pointer:pointerOf(path),message})}
  function result(){
    const linked=new Map(Object.keys(declared).map(key=>[key,[]]))
    for(const {id,status,goalRef} of requirements)if(status!=='retired')linked.get(goalRef)?.push(id)
    return {requirements,links,checks,blockingQuestions,policyBindings,exclusions,goals:Array.from(linked,([key,ids])=>({key,value:declared[key],requirements:ids})),diagnostics}
  }
  let spec=json
  if(typeof json==='string'){
    if(json.length>maxSpecSource){
      report('too-large',[],'The companion is too large.')
      return result()
    }
    try{spec=JSON.parse(json.replace(/^\uFEFF/,''))}catch{
      report('invalid-json',[],'The companion is not valid JSON.')
      return result()
    }
  }
  if(!isMap(spec)){
    report('invalid-spec',[],'Use a JSON object with schemaVersion and requirements.')
    return result()
  }
  if(!Object.hasOwn(spec,'schemaVersion')||spec.schemaVersion!==1){
    report('unsupported-version',['schemaVersion'],'Use "schemaVersion": 1. No other version can be read.')
    return result()
  }
  for(const key of Object.keys(spec)){
    if(sections.includes(key))continue
    report('unknown-key',[key],`Unknown key "${key}". Use schemaVersion, ${readable}.`)
  }
  const records=Object.hasOwn(spec,'requirements')?spec.requirements:undefined
  if(!Array.isArray(records)||records.length>maxRecords){
    if(Array.isArray(records))report('too-large',['requirements'],`Keep at most ${maxRecords} requirements.`)
    else report(records===undefined?'missing-field':'invalid-field',['requirements'],'requirements: provide an array, even when it is empty.')
    return result()
  }
  const seen=new Map()
  records.forEach((item,index)=>{
    const at=['requirements',index],before=diagnostics.length
    const bad=(field,message,code='invalid-field')=>report(code,[...at,field],`${field}: ${message}`)
    if(!isMap(item))return report('invalid-record',at,`Use an object with ${required.join(', ')}.`)
    for(const key of Object.keys(item))
      if(!fields.includes(key))report('unknown-key',[...at,key],`Unknown key "${key}". Use ${fields.join(', ')}.`)
    const record={}
    for(const field of fields){
      if(!Object.hasOwn(item,field)){
        if(required.includes(field))bad(field,'required.','missing-field')
        else if(field==='verification')record[field]=verifications[0]
        continue
      }
      const value=record[field]=item[field]
      if(field==='id'){
        if(typeof value!=='string'||!idPattern.test(value))
          bad(field,'use lowercase letters and digits separated by single hyphens, e.g. sql-private.')
        else if(seen.has(value))bad(field,`"${value}" is already used at ${pointerOf(['requirements',seen.get(value)])}. Give each requirement its own ID.`,'duplicate-id')
        else seen.set(value,index)
      }else if(Object.hasOwn(enums,field)){
        if(!enums[field].includes(value))bad(field,`use ${enums[field].length>1?'one of ':''}${enums[field].join(', ')}.`)
      }else if(typeof value!=='string'||!value.trim())bad(field,'provide text that is not blank.')
    }
    if(record.status==='agreed'&&record.priority==='mandatory'&&!Object.hasOwn(record,'acceptance'))
      bad('acceptance','required once a mandatory requirement is agreed. Say what a reviewer would accept.','missing-acceptance')
    // An observation is a measurement compared with a goal of the source, so the requirement names that goal.
    if(record.verification==='observation'){
      if(!Object.hasOwn(record,'goalRef'))bad('goalRef',`required when verification is observation. Name the goal the measurement is compared with: ${observedGoals.join(', ')}.`,'missing-goal-ref')
      else if(isText(record.goalRef)&&!observedGoals.includes(record.goalRef))
        bad('goalRef',`a "${record.goalRef}" goal cannot be verified by observation. Use ${observedGoals.join(', ')}, or another verification method.`,'unsupported-observation')
    }
    if(diagnostics.length>before)return
    requirements.push(record)
    // Read the goal from the model each time; the companion never holds its value.
    if(Object.hasOwn(record,'goalRef')&&!Object.hasOwn(declared,record.goalRef))
      bad('goalRef',record.goalRef.startsWith('objective:')?'unresolved '+record.goalRef+'. Check the objective ID in the 0.5 architecture source.':`no "${record.goalRef}" goal in the architecture source. Declare it under requirements there, or remove goalRef.`,'broken-goal-ref')
  })
  const entries=Object.hasOwn(spec,'links')?spec.links:[]
  if(!Array.isArray(entries)||entries.length>maxRecords){
    if(Array.isArray(entries))report('too-large',['links'],`Keep at most ${maxRecords} links.`)
    else report('invalid-field',['links'],'links: provide an array, or leave the section out.')
    return result()
  }
  // One target of one kind, copied with a fixed key order.
  // `loose` reads the connection an absent check names: any index, or none for every connection of the pair.
  function readTarget(target,at,loose=false){
    const keys=isMap(target)?Object.keys(target):[],[kind]=keys
    if(keys.length!==1||!targetKinds.includes(kind))return report('invalid-target',at,`target: use exactly one of ${targetForms}.`)
    const value=target[kind],bad=(path,message,code='invalid-field')=>report(code,[...at,...path],`target.${path.join('.')}: ${message}`)
    if(kind==='node')return isText(value)?{node:value}:bad([kind],'use the full ID of a shape, e.g. cloud.db.')
    if(kind!=='edge')return typeof value==='string'&&/^[a-z0-9-]+$/.test(value)?{[kind]:value}:bad([kind],`use the ID of a ${kind} in the architecture source, e.g. sql-auth.`)
    if(!isMap(value))return bad([kind],'use an object with src, dst and index.')
    for(const key of Object.keys(value))
      if(!edgeFields.includes(key))report('unknown-key',[...at,kind,key],`Unknown key "${key}". Use ${edgeFields.join(', ')}.`)
    for(const field of edgeFields){
      if(!Object.hasOwn(value,field)){
        if(!loose||field!=='index')bad([kind,field],'required.','missing-field')
      }else if(field==='index'){
        if(!Number.isSafeInteger(value.index)||value.index<0)bad([kind,field],'use 0 for the first connection from src to dst, 1 for the second.')
      }else if(!isText(value[field]))bad([kind,field],'use the full ID of a shape, e.g. cloud.db.')
    }
    return {edge:{src:value.src,dst:value.dst,...((!loose||Object.hasOwn(value,'index'))&&{index:value.index})}}
  }
  // Each requirement and target a link names, whatever else is wrong with the link.
  const linked=new Set(),pairOf=(requirement,target)=>JSON.stringify([requirement,target])
  entries.forEach((item,index)=>{
    const at=['links',index],before=diagnostics.length
    if(!isMap(item))return report('invalid-record',at,`Use an object with ${linkFields.join(' and ')}.`)
    for(const key of Object.keys(item))
      if(!linkFields.includes(key))report('unknown-key',[...at,key],`Unknown key "${key}". Use ${linkFields.join(' and ')}.`)
    for(const field of linkFields)
      if(!Object.hasOwn(item,field))report('missing-field',[...at,field],`${field}: required.`)
    // Any requirement ID in this file can be named, including a retired one.
    if(Object.hasOwn(item,'requirement')&&!seen.has(item.requirement))
      report('unknown-requirement',[...at,'requirement'],`requirement: no requirement "${item.requirement}" in this file. Use the id of a record under requirements.`)
    const target=Object.hasOwn(item,'target')?readTarget(item.target,[...at,'target']):undefined
    if(target)linked.add(pairOf(item.requirement,target))
    if(diagnostics.length===before)links.push({requirement:item.requirement,target})
  })
  const tests=Object.hasOwn(spec,'checks')?spec.checks:[]
  if(!Array.isArray(tests)||tests.length>maxRecords){
    if(Array.isArray(tests))report('too-large',['checks'],`Keep at most ${maxRecords} checks.`)
    else report('invalid-field',['checks'],'checks: provide an array, or leave the section out.')
    return result()
  }
  const ids=new Map()
  tests.forEach((item,index)=>{
    const at=['checks',index],before=diagnostics.length
    const bad=(field,message,code='invalid-field')=>report(code,[...at,field],`${field}: ${message}`)
    if(!isMap(item))return report('invalid-record',at,`Use an object with ${checkFields.join(', ')}.`)
    // An absent check compares nothing, so it takes neither a field nor an expected value.
    const prohibition=prohibitionOps.includes(item.op)?item.op:null,known=prohibition==='absent'?absentFields:checkFields
    for(const key of Object.keys(item)){
      if(known.includes(key))continue
      if(checkFields.includes(key))report('unknown-key',[...at,key],`${key}: an absent check compares nothing. Leave ${key} out, or use ${checkOps.join(' or ')} to compare a field.`)
      else report('unknown-key',[...at,key],`Unknown key "${key}". Use ${checkFields.join(', ')}.`)
    }
    const check={}
    for(const field of known){
      if(Object.hasOwn(item,field))check[field]=item[field]
      else bad(field,'required.','missing-field')
    }
    const {id,requirement}=check,has=key=>Object.hasOwn(check,key)
    if(has('id')){
      if(typeof id!=='string'||!idPattern.test(id))bad('id','use lowercase letters and digits separated by single hyphens, e.g. sql-path.')
      else if(ids.has(id))bad('id',`"${id}" is already used at ${pointerOf(['checks',ids.get(id)])}. Give each check its own ID.`,'duplicate-id')
      else ids.set(id,index)
    }
    if(has('requirement')&&!seen.has(requirement))
      bad('requirement',`no requirement "${requirement}" in this file. Use the id of a record under requirements.`,'unknown-requirement')
    if(prohibition){
      if(prohibition==='absent'){
        const named=has('target')&&isMap(check.target)&&Object.keys(check.target).join()==='edge'
        if(has('target')&&!named)bad('target',`absent names one connection. Use ${absentForm}, with an index only to name one of several.`,'unsupported-target')
        check.target=named?readTarget(check.target,[...at,'target'],true):undefined
      }else{
        if(has('target')&&JSON.stringify(check.target)!==JSON.stringify(everyConnection))
          bad('target',`none reads every connection. Use ${everyForm}.`,'unsupported-target')
        else if(has('target'))check.target={...everyConnection}
        if(has('field')&&!checkable.edge.includes(check.field))
          bad('field',`none reads a field of a connection. Use ${checkable.edge.slice(0,-1).join(', ')} or ${checkable.edge.at(-1)}.`,'unsupported-field')
        else if(has('expected')){
          const [code,message]=typeof check.expected==='string'?unexpected(check.field,check.expected)??[]:
            ['invalid-expected','none prohibits one string, e.g. "public". Add a check for each further value.']
          if(code)report(code,[...at,'expected'],`expected: ${message}`)
        }
      }
      // No link is asked for: the requirement is traced through its own links.
      if(diagnostics.length===before)checks.push(check)
      return
    }
    const target=check.target=has('target')?readTarget(check.target,[...at,'target']):undefined
    // Only a node or a connection has model fields. A decision or question can be linked, not checked.
    const kind=target&&Object.keys(target)[0],allowed=kind&&Object.hasOwn(checkable,kind)?checkable[kind]:null
    if(target&&!allowed)bad('target',`a ${kind} has no model field to compare. Use {"node": id} or {"edge": {"src", "dst", "index"}}.`,'unsupported-target')
    validateComparison(check,kind,at,report)
    if(Array.isArray(check.expected))check.expected=[...check.expected]
    if(diagnostics.length>before)return
    // A check never stands alone: the same requirement must be traced to the same target.
    if(!linked.has(pairOf(requirement,target)))
      return report('missing-link',at,`Check ${id} has no link from requirement ${requirement} to its target. Add {"requirement": "${requirement}", "target": ${JSON.stringify(target)}} to links.`)
    checks.push(check)
  })
  const blocking=Object.hasOwn(spec,'blockingQuestions')?spec.blockingQuestions:[]
  if(!Array.isArray(blocking)||blocking.length>maxRecords){
    if(Array.isArray(blocking))report('too-large',['blockingQuestions'],`Keep at most ${maxRecords} blocking questions.`)
    else report('invalid-field',['blockingQuestions'],'blockingQuestions: provide an array of question IDs, or leave the section out.')
    return result()
  }
  const questions=new Set((Array.isArray(model?.questions)?model.questions:[]).map(question=>question.id))
  blocking.forEach((id,index)=>{
    const at=['blockingQuestions',index]
    if(typeof id!=='string'||!/^[a-z0-9-]+$/.test(id))return report('invalid-field',at,'Use the ID of a question in the architecture source, e.g. sql-network.')
    if(blockingQuestions.includes(id))return report('duplicate-id',at,`"${id}" is already listed at ${pointerOf(['blockingQuestions',blockingQuestions.indexOf(id)])}. List each question once.`)
    blockingQuestions.push(id)
    // Like a goal, the question is read from the model each time.
    if(!questions.has(id))report('unknown-question',at,`No question "${id}" in the architecture source. Record it under questions there, or remove it from blockingQuestions.`)
  })
  const pins=['pack','version','digest','rule'],bindingIds=new Set(),excluded=new Set()
  for(const [section,records,fields] of [
    ['policyBindings',policyBindings,['id',...pins,'requirement','target']],
    ['exclusions',exclusions,[...pins,'rationale']]
  ]){
    const rows=Object.hasOwn(spec,section)?spec[section]:[]
    if(!Array.isArray(rows)||rows.length>maxRecords){
      report('invalid-field',[section],`${section}: provide an array with at most ${maxRecords} entries.`)
      continue
    }
    rows.forEach((item,i)=>{
      const at=[section,i],before=diagnostics.length
      if(!isMap(item))return report('invalid-record',at,`Use an object with ${fields.join(', ')}.`)
      for(const key of Object.keys(item))if(!fields.includes(key))report('unknown-key',[...at,key],`Unknown key "${key}". Use ${fields.join(', ')}.`)
      const record={}
      for(const field of fields){
        const path=[...at,field],value=item[field]
        if(!Object.hasOwn(item,field)){report('missing-field',path,`${field}: required.`);continue}
        if(field==='target'){
          const target=record.target=readTarget(value,path)
          if(target&&!Object.hasOwn(checkable,Object.keys(target)[0]))report('unsupported-target',path,'Use a node or edge target.')
          continue
        }
        if(!isText(value)||(['id','pack','rule','requirement'].includes(field)&&!idPattern.test(value)))
          report('invalid-field',path,`${field}: provide ${field==='rationale'?'a nonblank rationale':'a valid nonblank value'}.`)
        else if(field==='version'&&!policyVersion.test(value))report('invalid-version',path,'Pin one exact version, e.g. 1.0.0.')
        else if(field==='digest'&&!/^[0-9a-f]{64}$/.test(value))report('invalid-digest',path,'Pin the lowercase SHA-256 hex digest of the policy pack.')
        else if(field==='requirement'&&!seen.has(value))report('unknown-requirement',path,`No requirement "${value}" in this companion.`)
        else if(field==='id'){
          if(bindingIds.has(value))report('duplicate-id',path,`Binding ID "${value}" is already used.`)
          bindingIds.add(value)
        }
        record[field]=value
      }
      if(diagnostics.length!==before)return
      if(section==='policyBindings'){
        if(!linked.has(pairOf(record.requirement,record.target)))return report('missing-link',at,`Add a link from requirement ${record.requirement} to the target of binding ${record.id}.`)
      }else{
        const key=`${record.pack}:${record.rule}`
        if(excluded.has(key))return report('duplicate-exclusion',at,`Rule ${key} is already excluded.`)
        excluded.add(key)
      }
      records.push(record)
    })
  }
  return result()
}

// A pack rule uses the same field vocabulary and comparison as a local check,
// including when the rule is excluded. Callers check required keys separately.
export function validateComparison(check,kind,at,report){
  const {field,op,expected}=check,has=key=>Object.hasOwn(check,key)
  const bad=(key,message,code)=>report(code,[...at,key],`${key}: ${message}`)
  const allowed=typeof kind==='string'&&Object.hasOwn(checkable,kind)?checkable[kind]:null
  const usable=has('field')&&(allowed??checkedFields).includes(field)
  if(has('field')&&!usable)
    bad('field',allowed&&typeof field==='string'?`"${field}" cannot be checked on a ${kind==='edge'?'connection':'node'}. Use ${allowed.slice(0,-1).join(', ')} or ${allowed.at(-1)}.`:`use one of ${checkedFields.join(', ')}.`,'unsupported-field')
  if(!has('op'))return
  if(!checkOps.includes(op))return bad('op',`use ${checkOps.join(' or ')}.`,'invalid-operator')
  if(!has('expected'))return
  const value=(entry,path)=>{
    const [code,message]=unexpected(usable?field:undefined,entry)??[]
    if(code)report(code,[...at,...path],`expected: ${message}`)
  }
  if(op==='eq'){
    if(typeof expected==='string')value(expected,['expected'])
    else bad('expected','eq compares with one string, e.g. "private-endpoint". Use in for a list.','invalid-expected')
  }else if(!Array.isArray(expected)||!expected.length)bad('expected','in takes an array with at least one string, e.g. ["private", "private-endpoint"].','invalid-expected')
  else{
    const listed=new Set()
    expected.forEach((entry,i)=>{
      if(listed.has(entry))report('invalid-expected',[...at,'expected',i],`expected: "${entry}" is listed twice. List each value once.`)
      else value(entry,['expected',i])
      listed.add(entry)
    })
  }
}
