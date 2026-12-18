// Architecture spec companion: requirements, their links and the questions that
// block approval, kept beside one .azweave source as <stem>.spec.json
// (docs/specs/SDA.md). Pure: callers supply the content, and no path, import or
// URL inside it is ever resolved.

export const kinds=['objective','functional','quality','constraint','principle','assumption']
export const priorities=['mandatory','recommended','optional']
export const statuses=['proposed','agreed','retired']
// A link target has exactly one of these keys.
export const targetKinds=['node','decision','question','edge']
const sections=['schemaVersion','requirements','links','blockingQuestions']
const readable=sections.slice(1,-1).join(', ')+' and '+sections.at(-1)
// Sections and verification methods that arrive with later SDA specs. Reject
// them by name so a companion is never accepted with part of it unread.
const laterSections=['checks','policyBindings','exclusions']
const verifications=['review'],laterVerifications=['model','observation']
const enums={kind:kinds,priority:priorities,status:statuses,verification:verifications}
const fields=['id','statement','kind','priority','status','verification','owner','source','acceptance','goalRef']
const required=fields.slice(0,5)
const linkFields=['requirement','target'],edgeFields=['src','dst','index']
const targetForms='{"node": id}, {"decision": id}, {"question": id} or {"edge": {"src", "dst", "index"}}'
export const maxSpecSource=4*1024*1024
const maxRecords=10_000

const isMap=value=>value!==null&&typeof value==='object'&&!Array.isArray(value)
const isText=value=>typeof value==='string'&&!!value.trim()
// RFC 6901 JSON pointer.
const pointerOf=path=>path.map(part=>'/'+String(part).replaceAll('~','~0').replaceAll('/','~1')).join('')

// `json` is the companion as text or as a parsed value. `model` is the compiled
// model of the paired source, or nothing while requirements precede the design.
// Returns the records, links and blocking question IDs that passed every check,
// each goal of the model with the active requirements that reference it, and
// one diagnostic per problem. Any diagnostic means the companion must not be
// evaluated further. Links are checked for shape only; traceability.mjs
// resolves their targets. A blocking question must be a question of the model.
export function parseSpec(json,model){
  const diagnostics=[],requirements=[],links=[],blockingQuestions=[],declared=isMap(model?.requirements)?model.requirements:{}
  const report=(code,path,message)=>{diagnostics.push({code,pointer:pointerOf(path),message})}
  function result(){
    const linked=new Map(Object.keys(declared).map(key=>[key,[]]))
    for(const {id,status,goalRef} of requirements)if(status!=='retired')linked.get(goalRef)?.push(id)
    return {requirements,links,blockingQuestions,goals:Array.from(linked,([key,ids])=>({key,value:declared[key],requirements:ids})),diagnostics}
  }
  let spec=json
  if(typeof json==='string'){
    if(json.length>maxSpecSource){
      report('too-large',[],'The companion is too large.')
      return result()
    }
    try{spec=JSON.parse(json.replace(/^﻿/,''))}catch(e){
      report('invalid-json',[],`The companion is not valid JSON. ${e.message}`)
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
    if(laterSections.includes(key))report('unsupported-section',[key],`"${key}" is not supported yet. Only ${readable} are read; remove this section.`)
    else report('unknown-key',[key],`Unknown key "${key}". Use schemaVersion, ${readable}.`)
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
        if(typeof value!=='string'||!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value))
          bad(field,'use lowercase letters and digits separated by single hyphens, e.g. sql-private.')
        else if(seen.has(value))bad(field,`"${value}" is already used at ${pointerOf(['requirements',seen.get(value)])}. Give each requirement its own ID.`,'duplicate-id')
        else seen.set(value,index)
      }else if(field==='verification'&&laterVerifications.includes(value))
        bad(field,`"${value}" is not supported yet. Use review or leave it out.`,'unsupported-verification')
      else if(Object.hasOwn(enums,field)){
        if(!enums[field].includes(value))bad(field,`use ${enums[field].length>1?'one of ':''}${enums[field].join(', ')}.`)
      }else if(typeof value!=='string'||!value.trim())bad(field,'provide text that is not blank.')
    }
    if(record.status==='agreed'&&record.priority==='mandatory'&&!Object.hasOwn(record,'acceptance'))
      bad('acceptance','required once a mandatory requirement is agreed. Say what a reviewer would accept.','missing-acceptance')
    if(diagnostics.length>before)return
    requirements.push(record)
    // Read the goal from the model each time; the companion never holds its value.
    if(Object.hasOwn(record,'goalRef')&&!Object.hasOwn(declared,record.goalRef))
      bad('goalRef',`no "${record.goalRef}" goal in the architecture source. Declare it under requirements there, or remove goalRef.`,'broken-goal-ref')
  })
  const entries=Object.hasOwn(spec,'links')?spec.links:[]
  if(!Array.isArray(entries)||entries.length>maxRecords){
    if(Array.isArray(entries))report('too-large',['links'],`Keep at most ${maxRecords} links.`)
    else report('invalid-field',['links'],'links: provide an array, or leave the section out.')
    return result()
  }
  // One target of one kind, copied with a fixed key order.
  function readTarget(target,at){
    const keys=isMap(target)?Object.keys(target):[],[kind]=keys
    if(keys.length!==1||!targetKinds.includes(kind))return report('invalid-target',at,`target: use exactly one of ${targetForms}.`)
    const value=target[kind],bad=(path,message,code='invalid-field')=>report(code,[...at,...path],`target.${path.join('.')}: ${message}`)
    if(kind==='node')return isText(value)?{node:value}:bad([kind],'use the full ID of a shape, e.g. cloud.db.')
    if(kind!=='edge')return typeof value==='string'&&/^[a-z0-9-]+$/.test(value)?{[kind]:value}:bad([kind],`use the ID of a ${kind} in the architecture source, e.g. sql-auth.`)
    if(!isMap(value))return bad([kind],'use an object with src, dst and index.')
    for(const key of Object.keys(value))
      if(!edgeFields.includes(key))report('unknown-key',[...at,kind,key],`Unknown key "${key}". Use ${edgeFields.join(', ')}.`)
    for(const field of edgeFields){
      if(!Object.hasOwn(value,field))bad([kind,field],'required.','missing-field')
      else if(field==='index'){
        if(!Number.isSafeInteger(value.index)||value.index<0)bad([kind,field],'use 0 for the first connection from src to dst, 1 for the second.')
      }else if(!isText(value[field]))bad([kind,field],'use the full ID of a shape, e.g. cloud.db.')
    }
    return {edge:{src:value.src,dst:value.dst,index:value.index}}
  }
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
    if(diagnostics.length===before)links.push({requirement:item.requirement,target})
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
  return result()
}
