import {inspectD2} from './d2-engine.mjs'
import {references} from './references.mjs'
import {readStory} from './story-source.mjs'
import {readViews} from './named-views.mjs'
import {pins} from './d2-source.mjs'
import {readPorts} from './routing.mjs'
import {canvasState} from './canvas-source.mjs'
import {d2Icon} from './azure.js'
import {joins,targetLabel} from './records.mjs'
import {undeclaredServices} from '../intelligence/named-services.mjs'

export const inspect=(text,options)=>inspectSource(text,options,false)
// For callers that consume the graph and diagnostics, never its coordinates.
export const inspectArchitecture=(text,options)=>inspectSource(text,options,true)
// For Studio's checks that a draft adds the expected shapes and connections.
// Positions are never read, so even a pinned diagram is not laid out by TALA.
export const inspectTopology=(text,options)=>inspectSource(text,options,'topology')

// A draft checked against nothing has not passed. Connections must be listed,
// even as an empty list, because components alone don't say who calls whom.
export const declaredScope='Declared diagram only. Coverage compares the drawn nodes and connections with the expected ones. It does not check live Azure configuration or connectivity, or inspect deployed Azure resources.'
export function withCoverage({expectationsMet,...result},{expectedNodes,expectedEdges}){
  const supplied=!!(expectedNodes?.length||expectedEdges?.length)
  const coverage=supplied&&!expectationsMet?'missing':supplied&&expectedEdges?'matched':'unknown'
  return {...result,expectationsMet:supplied?expectationsMet:null,coverage,scope:declaredScope,
    ...(coverage==='unknown'&&{coverageNote:'Topology is unchecked. Supply expectedNodes and expectedEdges from a dependency map prepared independently of this draft, or tell the user that coverage is unknown.'})}
}

async function inspectSource(text,{expectedNodes=[],expectedEdges=[],format='d2',includeD2=false}={},architecture){
  if(!text.trim()||/^\s*```/.test(text))throw Error('Provide raw D2 without Markdown fences.')
  const start=text.trim().replace(/^---\r?\n[\s\S]*?\r?\n---\s*/,'').replace(/^(?:%%[^\n]*\n\s*)*/,'')
  if(/^(?:flowchart(?:-elk)?|graph\s+(?:LR|RL|BT|TD|TB)|sequenceDiagram|architecture-beta|gantt)\b/i.test(start))
    throw Error('Mermaid input detected. Use convert_mermaid, then validate the returned D2.')
  const diagram=await inspectD2(text,format,architecture)
  if(!includeD2)delete diagram.compiledD2
  const {shapes,edges,boards}=diagram,ids=new Set(shapes.map(n=>n.id)),edgeIds=new Set(edges.map(e=>e.id))
  const warnings=diagram.warnings||[]
  const warn=(code,id,message)=>warnings.push({code,id,message})
  for(const id of expectedNodes)if(!ids.has(id))warn('missing_expected_node',id,'Expected shape not found. Check the scope and dotted path.')
  for(const {src,dst} of expectedEdges){
    if(!edges.some(e=>joins(e,src,dst)))warn('missing_expected_edge',`${src} -> ${dst}`,'Expected connection not found. Check endpoint IDs and direction.')
  }
  // The compiler cannot see wildcards or implicit shapes; only rendered topology settles a target.
  for(const kind of ['decision','question'])for(const {id,on} of diagram.model?.[kind+'s']||[]){
    if(on&&!(on.node?ids.has(on.node):edges.some(e=>joins(e,on.src,on.dst))))
      warn(`missing_${kind}_target`,id,`Target ${targetLabel(on)} of this ${kind} not found. Use a full dotted node ID or one "src -> dst" connection.`)
  }
  const refs=references(text),scenes=readStory(text)
  if(refs.length!==(text.match(/^[ \t]*# @ref /gm)||[]).length)warn('invalid_reference',null,'Use # @ref with valid title and HTTP(S) URL.')
  for(const {node} of refs)if(node&&!ids.has(node))warn('missing_reference_node',node,'Reference target not found. Use the full dotted ID.')
  for(const {id,icon} of shapes)if(icon&&icon!=='embedded'&&!d2Icon(icon))
    warn('unknown_icon',id,`No bundled artwork for ${icon}. Use search_icons.`)
  warnings.push(...undeclaredServices(diagram,format))
  const {locks,sizes}=canvasState(text)
  for(const id of new Set([...Object.keys(pins(text)),...locks,...sizes.keys()]))
    if(!ids.has(id))warn('stale_canvas_id',id,'Canvas metadata points to a missing shape.')
  for(const id of readPorts(text).keys())if(!edgeIds.has(id))warn('stale_port',id,'Connection not found.')
  const views=readViews(text)
  if(views.length)diagram.views=views
  for(const view of views){
    for(const id of new Set([...view.include,...view.exclude,...view.collapsed]))
      if(!ids.has(id))warn('missing_view_node',id,'Missing component in “'+view.name+'”.')
  }
  for(const [i,s] of scenes.entries()){
    if(s.view&&!views.some(v=>v.id===s.view))warn('missing_view',s.view,`Missing saved view in scene ${i+1}.`)
    for(const id of s.ids)if(!ids.has(id))warn('missing_scene_node',id,`Missing node in scene ${i+1}.`)
    if(s.board){
      const [kind,name]=JSON.parse(s.board)
      if(!boards.some(b=>b.kind===kind&&b.name===name))warn('missing_board',s.board,`Missing D2 board in scene ${i+1}.`)
    }
  }
  const leaves=shapes.filter(n=>!n.group)
  if(Object.keys(pins(text)).length&&!diagram.sequence){
    for(const [i,a] of leaves.entries())for(const b of leaves.slice(i+1)){
      if(a.pos.x<b.pos.x+b.width&&a.pos.x+a.width>b.pos.x&&a.pos.y<b.pos.y+b.height&&a.pos.y+a.height>b.pos.y)
        warn('overlap',a.id,`Bounding box overlaps ${b.id}.`)
    }
  }
  return {...diagram,warnings,expectationsMet:!warnings.some(w=>w.code.startsWith('missing_expected_')),
    scenes:scenes.map(({title,mode,ids,board,view,flow,openQuestions})=>({title,mode,ids,board,flow,...(view?{view}:{}),...(openQuestions===true?{openQuestions:true}:{})})),
    references:refs.map(({title,url,node})=>({title,url,node}))}
}
