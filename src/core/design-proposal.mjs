import {parseSpec} from './architecture-spec.mjs'
import {inspect} from './inspect.mjs'
import {runD2} from './d2-engine.mjs'
import {layoutIssues} from './layout-check.mjs'
import {trace,describe} from './traceability.mjs'
import {upsertRecord} from './azweave-records.mjs'
import {setField} from './azweave-edit.mjs'
import {compileAzWeave} from './azweave.mjs'
import {architectureReport} from '../intelligence/evidence.mjs'
import {review} from '../intelligence/intelligence.mjs'
import {sources} from '../intelligence/guidance-sources.mjs'

// Expectations are independent of the proposed source, including user revisions.
const map={nodes:{api:'azure.app-service',db:'azure.sql-database'},
  edges:[{src:'api',dst:'db',index:0,purpose:'Insert an order before acknowledging it',classification:'required for this pilot'}]}
const seed='# azweave: 0.2\n# @layout elk\ndirection: right\napi: "Orders API" {service: azure.app-service}\ndb: "Orders database" {service: azure.sql-database}\napi -> db: "Insert order" {protocol: TDS}\n'

export async function designProposal({spec,text,clarifications=[],retainClarifications=[],goals={}}){
  let draft=text??seed
  if(text===undefined)for(const [field,value] of Object.entries(goals))
    draft=setField(draft,{field,value}).text
  const parsed=parseSpec(spec,compileAzWeave(draft).model)
  if(parsed.diagnostics.length)throw Error(parsed.diagnostics.map(d=>d.pointer+' '+d.message).join('\n'))
  if(!Array.isArray(clarifications)||clarifications.some(c=>typeof c!=='string'))throw Error('Supply clarification text as a list.')
  const choicesToKeep=new Set(clarifications.map(s=>s.trim()))
  if(!Array.isArray(retainClarifications)||retainClarifications.some(s=>typeof s!=='string'||!s.trim()||!choicesToKeep.has(s.trim())))
    throw Error('Choose questions from the supplied clarifications.')
  const selected=new Set(retainClarifications.map(s=>s.trim()))
  if(selected.size>50)throw Error('Select up to 50 questions per draft.')
  const companion=typeof spec==='string'?JSON.parse(spec.replace(/^\uFEFF/,'')):structuredClone(spec)
  const assumptions=['Proposed hosting and storage for the Orders pilot. Confirm the service choices and synchronous write path.',
    'Confirm identity, database grants, network access and DNS. A diagram cannot verify deployment.']
  const errors=[],options={format:'azweave',expectedNodes:Object.keys(map.nodes),expectedEdges:map.edges}
  if(text===undefined){
    text=draft
    const inventory=await inspect(text,options)
    // Only exact, explicit constraints can supply field values. No inference from prose.
    const choices=new Map()
    for(const {target,op,field,expected,requirement} of parsed.checks){
      if(op!=='eq'||!parsed.requirements.some(r=>r.id===requirement&&r.status!=='retired'))continue
      const key=describe(target)+' '+field
      if(choices.has(key)&&choices.get(key).expected!==expected)errors.push('Conflicting checks for '+key)
      choices.set(key,{target,field,expected})
    }
    for(const {target,field,expected} of choices.values()){
      try{text=setField(text,{...target,field,value:expected},inventory).text}
      catch(e){errors.push(describe(target)+' '+e.message)}
    }
    for(const r of parsed.requirements){
      if(r.status==='retired'||parsed.links.some(l=>l.requirement===r.id))continue
      const q=upsertRecord(text,{kind:'question',base:'resolve-'+r.id,label:'How should we address '+r.id+'? '+r.statement.replace(/\s+/g,' '),fields:{status:'open'}})
      text=q.text
      ;(companion.links??=[]).push({requirement:r.id,target:{question:q.id}})
    }
  }
  // The companion records only explicit requirement links. Clarifications are unassigned.
  const retained=[]
  if(selected.size){
    const existing=compileAzWeave(text).model.questions??[]
    for(const label of selected){
      const previous=existing.find(q=>q.text===label&&q.status==='open')
      if(previous){retained.push({id:previous.id,text:label});continue}
      if(existing.some(q=>q.text===label))throw Error('Already resolved. Review the existing question before reopening it.')
      const item=upsertRecord(text,{kind:'question',label,fields:{status:'open'}})
      text=item.text
      retained.push({id:item.id,text:label})
    }
  }
  const {shapes,edges,model,boards,warnings}=await inspect(text,options)
  if(model.version!=='0.2'||boards.length)errors.push('Use a base-view AzWeave v0.2 draft without boards.')
  for(const [id,service] of Object.entries(map.nodes))
    if(!model.services.some(s=>s.id===id&&s.catalogId===service))errors.push('Expected '+service+' at '+id)
  for(const w of warnings)if(/^(missing_|unmatched-|unsupported-scope)/.test(w.code))errors.push(w.id+' · '+w.message)
  const {findings,dependencies}=await review(text,options)
  const {issues}=layoutIssues(await runD2({text,sourceFormat:'azweave',baseOnly:true}),text)
  const {resolution,checks}=architectureReport(parseSpec(companion,model),model,{shapes,edges})
  const index=trace(resolution.spec,{shapes,edges},model)
  for(const d of [...resolution.diagnostics,...index.diagnostics])errors.push(d.pointer+' '+d.message)
  for(const c of checks?.results??[])if(c.reason?.startsWith('Broken reference'))errors.push(c.reason)
  const requirements=index.requirements.map(row=>{
    const targets=row.links.map(i=>describe(index.links[i].target))
    const r=resolution.spec.requirements.find(r=>r.id===row.id)
    return {id:row.id,statement:r.statement,traced:row.traced,targets,
      rationale:row.traced?'Review '+targets.join(', ')+' against '+(r.acceptance||r.statement):
        'Which design choice will address '+row.id+'?'}
  })
  return {text,companion,map,assumptions,clarifications,retained,source:sources.appSql,requirements,checks,findings,dependencies,
    issues,warnings,shapeIds:shapes.map(s=>s.id),edgeIds:edges.map(e=>e.id),errors:[...new Set(errors)],canCreate:!errors.length}
}
