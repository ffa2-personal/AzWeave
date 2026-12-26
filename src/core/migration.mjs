import {parseAzWeave,versionHeader,modelSignature,latestAzWeaveVersion} from './azweave.mjs'
import {inspectArchitecture} from './inspect.mjs'
import {compareDesigns} from './semantic-diff.mjs'

// A preview only proposes a header edit. Never rewrite a child, companion,
// operation reference or decision to make an incompatible upgrade succeed.
export async function previewMigration({text,spec,policies}){
  const {version:from,root,comments}=parseAzWeave(text)
  const to=latestAzWeaveVersion
  const headers=comments.filter(([start,end])=>start<(root[0]?.start??Infinity)&&versionHeader.test(text.slice(start,end).trimEnd()))
  if(headers.length>1)throw Error('Keep a single AzWeave version header before upgrading.')
  const [start,end]=headers[0]??[0,0]
  const header=text.slice(start,end)
  const replacement=header?header.replace(/(azweave:\s*)\S+/i,(_,prefix)=>prefix+to):
    '# azweave: '+to+(text.includes('\r\n')?'\r\n':'\n')
  const candidate=text.slice(0,start)+replacement+text.slice(end)
  const before={text,format:'azweave',spec,policies},after={text:candidate,format:'azweave'}
  const previous=await inspectArchitecture(text,before)
  const next=await inspectArchitecture(candidate,after)
  const comparison=await compareDesigns(before,after)
  const facts=({model})=>modelSignature({...model,version:to})
  const graph=({shapes,edges})=>({nodes:shapes.map(n=>n.id).sort(),edges:edges.map(e=>e.id).sort()})
  const topology={before:graph(previous),after:graph(next)}
  const diagnostics=diagram=>diagram.warnings.map(w=>typeof w==='string'?w:
    [w.code,w.id,w.message?.replace(/^Line \d+: /,'')])
  const blockers=[]
  if(facts(previous)!==facts(next))blockers.push('The header changes declared architecture facts.')
  if(JSON.stringify(topology.before)!==JSON.stringify(topology.after))blockers.push('The header changes diagram IDs.')
  if(JSON.stringify(diagnostics(previous))!==JSON.stringify(diagnostics(next)))blockers.push('Diagnostics changed. Review the affected declarations in Code.')
  if(comparison.diagnostics?.length||comparison.impact?.requirements.length)blockers.push('Review the selected requirements companion.')
  if(comparison.summary.length&&!blockers.length)blockers.push('The header changes the design.')
  return {from,to,changed:text!==candidate,headerEdit:text===candidate?null:{start,end,replacement},
    ...(!blockers.length&&{text:candidate}),topology,blockers,...comparison}
}
