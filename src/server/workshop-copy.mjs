import {api,fail} from './store.mjs'
import {previewWorkshopCopy} from '../core/workshop-copy.mjs'
import {isD2Name} from '../core/d2-source.mjs'
import {isAzWeave} from '../core/formats.mjs'

// Both Studio and MCP revalidate the source and derive the candidate server-side.
export async function workshopCopy({name,revision,to,text}){
  if(!isD2Name(name))fail('Choose a saved D2 diagram.')
  const doc=api('read',{name})
  if((to!==undefined||revision!==undefined)&&revision!==doc.revision)
    fail('The D2 file changed. Reopen the latest diagram and preview again.',409)
  const plan=await previewWorkshopCopy(doc.text)
  if(to===undefined)return {...plan,revision:doc.revision}
  if(!isAzWeave(to))fail('Choose a new .azweave file name.')
  if(plan.blockers.length)fail(plan.blockers.join(' '))
  if(text!==undefined&&text!==plan.text)fail('Use the unchanged candidate from the D2 preview.')
  const made=api('create',{name:to,text:plan.text,workshopFrom:{name,revision}})
  return {name:to,revision:made.revision,shapes:plan.topology.after.nodes.length,connections:plan.topology.after.edges.length,warnings:plan.warnings}
}
