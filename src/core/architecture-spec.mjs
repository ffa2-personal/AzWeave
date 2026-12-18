// Architecture spec companion: requirements kept beside one .azweave source as
// <stem>.spec.json (docs/specs/SDA.md). Pure: callers supply the content, and
// no path, import or URL inside it is ever resolved.

export const kinds=['objective','functional','quality','constraint','principle','assumption']
export const priorities=['mandatory','recommended','optional']
export const statuses=['proposed','agreed','retired']
// Sections and verification methods that arrive with later SDA specs. Reject
// them by name so a companion is never accepted with part of it unread.
const laterSections=['links','blockingQuestions','checks','policyBindings','exclusions']
const verifications=['review'],laterVerifications=['model','observation']
const enums={kind:kinds,priority:priorities,status:statuses,verification:verifications}
const fields=['id','statement','kind','priority','status','verification','owner','source','acceptance','goalRef']
const required=fields.slice(0,5)
export const maxSpecSource=4*1024*1024
const maxRecords=10_000

const isMap=value=>value!==null&&typeof value==='object'&&!Array.isArray(value)
// RFC 6901 JSON pointer.
const pointerOf=path=>path.map(part=>'/'+String(part).replaceAll('~','~0').replaceAll('/','~1')).join('')

// `json` is the companion as text or as a parsed value. `model` is the compiled
// model of the paired source, or nothing while requirements precede the design.
// Returns the records that passed every check, each goal of the model with the
// active requirements that reference it, and one diagnostic per problem. Any
// diagnostic means the companion must not be evaluated further.
export function parseSpec(json,model){
  const diagnostics=[],requirements=[],declared=isMap(model?.requirements)?model.requirements:{}
  const report=(code,path,message)=>{diagnostics.push({code,pointer:pointerOf(path),message})}
  function result(){
    const linked=new Map(Object.keys(declared).map(key=>[key,[]]))
    for(const {id,status,goalRef} of requirements)if(status!=='retired')linked.get(goalRef)?.push(id)
    return {requirements,goals:Array.from(linked,([key,ids])=>({key,value:declared[key],requirements:ids})),diagnostics}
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
    if(key==='schemaVersion'||key==='requirements')continue
    if(laterSections.includes(key))report('unsupported-section',[key],`"${key}" is not supported yet. Only requirements are read; remove this section.`)
    else report('unknown-key',[key],`Unknown key "${key}". Use schemaVersion and requirements.`)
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
  return result()
}
