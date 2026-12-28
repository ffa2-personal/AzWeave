import {compileAzWeave,latestAzWeaveVersion,parseAzWeave,versionHeader} from './azweave.mjs'
import {inspectArchitecture} from './inspect.mjs'
import {routingOf,isD2Name} from './d2-source.mjs'
import {isAzWeave} from './formats.mjs'
import {fail} from './library-rules.mjs'

// Leave all original D2 declarations, diagram metadata and relative order intact.
// The two native formats have different default routing policies.
function inventory({shapes,edges,boards,scenes,references,views=[],sequence}){
  return {
    nodes:shapes.map(n=>n.id).sort(),
    edges:edges.map(e=>e.id).sort(),
    endpoints:edges.map(e=>[e.id,e.src,e.dst,e.srcArrow,e.dstArrow,e.label]),
    labels:shapes.map(n=>[n.id,n.label,n.icon,n.type,n.group,n.language]),
    boards,scenes,references,views,sequence:!!sequence
  }
}
const diagnostics=warnings=>warnings.map(w=>typeof w==='string'?w:[w.code,w.id,w.message?.replace(/^Line \d+: /,'')])

export async function previewWorkshopCopy(text){
  const original=await inspectArchitecture(text,{format:'d2'})
  const before=inventory(original)
  const to=latestAzWeaveVersion,eol=text.includes('\r\n')?'\r\n':'\n'
  const route=routingOf(text)
  const prefix='# azweave: '+to+eol+(/^# @routing (clear|engine)[ \t]*\r?$/m.test(text)?'':'# @routing '+route+eol)
  const candidate=prefix+text
  const blockers=[]
  const result={from:'d2',to,prefix,route,topology:{before},blockers,warnings:original.warnings}
  // Markdown headings and code samples may contain header-like text.
  try{
    const {comments}=parseAzWeave(text)
    if(comments.some(([start,end])=>versionHeader.test(text.slice(start,end).trimEnd())))
      blockers.push('This D2 already contains an AzWeave header. Review the source before copying.')
  }catch(e){blockers.push('Could not read the source as AzWeave. '+e.message)}
  const reserved=before.nodes.filter(id=>/^(questions|decisions|requirements)(\.|$)/.test(id))
  if(reserved.length)blockers.push('Rename these D2 shapes before enabling Workshop. Their names are reserved for workshop records: '+reserved.join(', '))
  if(blockers.length)return result
  try{
    const compiled=compileAzWeave(candidate)
    const converted=await inspectArchitecture(candidate,{format:'azweave'})
    result.topology.after=inventory(converted)
    if(compiled.text!==candidate)blockers.push('AzWeave would interpret existing D2 declarations as architecture fields. Review the source in Code.')
    if(JSON.stringify(before)!==JSON.stringify(result.topology.after))blockers.push('Shapes, connections or saved views would change.')
    // Imported child IDs such as fabric_platform.data are valid D2. The compiler
    // leaves them intact but reports that they do not declare a semantic field.
    const unchanged=compiled.text===candidate&&!blockers.length
    const advisory=w=>unchanged&&['unsupported-scope','unknown-field'].includes(w.code)
    if(JSON.stringify(diagnostics(original.warnings))!==JSON.stringify(diagnostics(converted.warnings.filter(w=>!advisory(w)))))
      blockers.push('The copy would change the diagram diagnostics.')
    result.warnings=converted.warnings
    if(!blockers.length)result.text=candidate
  }catch(e){blockers.push('Could not compile the AzWeave copy. '+e.message)}
  return result
}

// Studio and MCP both revalidate the source and derive the candidate here.
export function createWorkshopCopy({api}){
  return async function workshopCopy({name,revision,to,text}){
    if(!isD2Name(name))fail('Choose a saved D2 diagram.')
    const doc=await api('read',{name})
    if((to!==undefined||revision!==undefined)&&revision!==doc.revision)
      fail('The D2 file changed. Reopen the latest diagram and preview again.',409)
    const plan=await previewWorkshopCopy(doc.text)
    if(to===undefined)return {...plan,revision:doc.revision}
    if(!isAzWeave(to))fail('Choose a new .azweave file name.')
    if(plan.blockers.length)fail(plan.blockers.join(' '))
    if(text!==undefined&&text!==plan.text)fail('Use the unchanged candidate from the D2 preview.')
    const made=await api('create',{name:to,text:plan.text,workshopFrom:{name,revision}})
    return {name:to,revision:made.revision,shapes:plan.topology.after.nodes.length,connections:plan.topology.after.edges.length,warnings:plan.warnings,
      ...(made.historyWarning&&{historyWarning:made.historyWarning})}
  }
}
