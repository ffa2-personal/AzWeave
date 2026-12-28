import {z} from 'zod'
import {parseSpec} from './architecture-spec.mjs'
import {inspect} from './inspect.mjs'
import {runD2} from './d2-engine.mjs'
import {layoutIssues} from './layout-check.mjs'
import {trace,describe} from './traceability.mjs'
import {joins} from './records.mjs'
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


const label=z.string().trim().min(1).max(1024)
const edge=z.strictObject({src:label,dst:label})
// retiredEdges are connections a person said must no longer exist (AW-52 G1).
// Their ends need not be expected nodes, and an edge the map does not list is
// never taken as retired.
export const proposalInput=z.strictObject({
  map:z.strictObject({
    nodes:z.array(label).min(1).max(500),
    edges:z.array(edge).max(1000),
    retiredEdges:z.array(edge).max(1000).optional().describe('Connections that must no longer exist, as the user stated them. A draft that still has one is not ready to create. Never derive this from an edge the map omits.')
  }).optional(),
  assumptions:z.array(label).max(100).optional(),
  choices:z.array(z.strictObject({
    question:label,impact:label,priority:z.enum(['high','medium','low']),answer:label.optional()
  })).max(100).optional(),
  mode:z.enum(['guided','quick']).optional()
})

export async function designProposal(args){
  if(args.proposal===undefined)return ordersProposal(args)
  const {spec,text,proposal,...extra}=args
  if(Object.keys(extra).length)throw Error('Use only spec, proposal and optional text for a general review.')
  const {map,assumptions=[],choices=[],mode='guided'}=proposalInput.parse(proposal)
  if(map){
    const ids=new Set(map.nodes)
    if(ids.size!==map.nodes.length)throw Error('Supply each expected node ID once.')
    if(map.edges.some(e=>!ids.has(e.src)||!ids.has(e.dst)))throw Error('Include both endpoints in map.nodes.')
    if(new Set(map.edges.map(e=>JSON.stringify(e))).size!==map.edges.length)
      throw Error('Supply each required connection once. Parallel connection counts are not supported.')
    const retired=(map.retiredEdges??[]).map(e=>JSON.stringify(e)),required=new Set(map.edges.map(e=>JSON.stringify(e)))
    if(new Set(retired).size!==retired.length)throw Error('Supply each retired connection once.')
    if(retired.some(e=>required.has(e)))throw Error('A connection cannot be both required and retired. List it in map.edges or in map.retiredEdges.')
  }
  const rank={high:0,medium:1,low:2}
  const unresolved=choices.filter(c=>!c.answer).sort((a,b)=>rank[a.priority]-rank[b.priority])
  const questions=mode==='quick'?[]:unresolved.slice(0,2)
  const parsed=parseSpec(spec,text===undefined?undefined:compileAzWeave(text).model)
  const deferred=new Set(['broken-goal-ref','unknown-question'])
  const invalid=parsed.diagnostics.filter(d=>text!==undefined||!deferred.has(d.code))
  if(invalid.length)throw Error(invalid.map(d=>d.pointer+' '+d.message).join('\n'))
  const companion=typeof spec==='string'?JSON.parse(spec.replace(/^\uFEFF/,'')):structuredClone(spec)
  const gaps=[]
  if(!map)gaps.push('No independent dependency map. Topology coverage is unknown.')
  const context={assumptions,choices,questions,unresolved,mode,map:map??null,gaps,
    limits:['Topology checks required IDs and connections only. Identity, network access and deployment remain unverified.']}
  if(map?.retiredEdges)context.limits=['Topology checks required IDs and connections, and the retired connections the map lists. A connection the map does not list is neither required nor retired. Identity, network access and deployment remain unverified.']
  if(text===undefined){
    gaps.push('Supply a candidate to check topology and requirement links.')
    return {...context,coverage:'unknown',canCreate:false,companion,requirements:parsed.requirements,
      errors:[],checks:null}
  }
  const options={format:'azweave',expectedNodes:map?.nodes??[],expectedEdges:map?.edges??[]}
  const result=await checkCandidate({text,companion,options,errors:[],retired:map?.retiredEdges})
  // A retired connection that is still drawn is its own finding, apart from a missing required one.
  const coverage=!map||result.boards?'unknown':result.warnings.some(w=>
    ['missing_expected_node','missing_expected_edge'].includes(w.code))?'missing':
    result.warnings.some(w=>w.code==='retired_edge_present')?'retired-present':'matched'
  const {boards,...report}=result
  return {...context,...report,coverage,canCreate:report.canCreate&&coverage==='matched'}
}

async function ordersProposal({spec,text,clarifications=[],retainClarifications=[],goals={}}){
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
  const {boards,...result}=await checkCandidate({text,companion,options,errors,orders:true})
  return {...result,map,assumptions,clarifications,retained,source:sources.appSql}
}

async function checkCandidate({text,companion,options,errors,orders=false,retired=[]}){
  const {shapes,edges,model,boards,warnings}=await inspect(text,options)
  for(const {src,dst} of retired){
    const drawn=edges.filter(e=>joins(e,src,dst)).map(e=>e.id)
    if(drawn.length)warnings.push({code:'retired_edge_present',id:`${src} -> ${dst}`,message:`Retired connection is still in the draft: ${drawn.join(', ')}. Remove it, or take it off map.retiredEdges if it is wanted after all.`})
  }
  if(orders&&(model.version!=='0.2'||boards.length))errors.push('Use a base-view AzWeave v0.2 draft without boards.')
  if(!orders&&boards.length)errors.push('Only base designs without boards are supported.')
  if(orders)for(const [id,service] of Object.entries(map.nodes))
    if(!model.services.some(s=>s.id===id&&s.catalogId===service))errors.push('Expected '+service+' at '+id)
  for(const w of warnings)if(/^(missing_|unmatched-|unsupported-scope|retired_edge_present$)/.test(w.code))errors.push(w.id+' · '+w.message)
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
  return {text,companion,boards:boards.length,requirements,checks,findings,dependencies,
    issues,warnings,shapeIds:shapes.map(s=>s.id),edgeIds:edges.map(e=>e.id),errors:[...new Set(errors)],canCreate:!errors.length}
}
