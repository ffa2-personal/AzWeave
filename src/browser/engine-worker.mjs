import {config} from 'zod'
import {runD2,rememberPreview} from '../core/d2-engine.mjs'
import {visualEdit} from '../core/visual-schema.mjs'
import {previewVisual} from '../core/visual-edits.mjs'
import {designProposal} from '../core/design-proposal.mjs'
import {designSummary} from '../core/summary.mjs'
import {convertMermaid,exportMermaid} from '../core/interchange.mjs'
import {review} from '../intelligence/intelligence.mjs'
import {inspect} from '../core/inspect.mjs'
import {editJourney,editObjective} from '../core/azweave-records.mjs'
import {previewMigration} from '../core/migration.mjs'
import {compareDesigns} from '../core/semantic-diff.mjs'
import {compareAlternatives} from '../core/alternatives.mjs'
import {portableSvg} from '../core/layout-check.mjs'
import {buildContract} from '../core/implementation-contract.mjs'
import {createDocumentation} from '../core/documentation.mjs'
import {createVerifyMoves} from '../core/documentation-moves.mjs'
import {createWorkshopCopy} from '../core/workshop-copy.mjs'
import {fail} from '../core/library-rules.mjs'

// The work server.mjs does for the local edition, off the page's own thread.
// The page's security policy forbids generated code; don't let Zod try it.
config({jitless:true})
// The page owns the library, so there is one even when storage is blocked.
const asked=new Map()
let asks=0
const store={api:(action,data)=>new Promise((resolve,reject)=>{
  asked.set(++asks,{resolve,reject})
  postMessage({id:asks,ask:{action,data}})
})}
const actions={
  // Internal: src/browser/preview.mjs and actions.mjs call these four.
  layout:runD2,
  // Draws, and keeps the inventory for the reviews that follow.
  async draw({request,...options}){
    const result=await runD2({...request,...options})
    rememberPreview(request,result)
    return result
  },
  remember:({request,result})=>{rememberPreview(request,result);return {}},
  verifyMoves:createVerifyMoves(store),
  studioPreview({text,format,edit}){
    if(!['d2','azweave'].includes(format)||typeof text!=='string')fail('Invalid diagram',400)
    return previewVisual({text,format},visualEdit.parse(edit))
  },
  proposal:designProposal,
  async workshopSummary({text}){
    const {markdown}=await designSummary(text,{format:'azweave',workshop:true})
    return {markdown}
  },
  compareLayout:runD2,
  convertMermaid:({text})=>convertMermaid(text),
  exportMermaid:({text})=>exportMermaid(text),
  review:({text,sourceFormat:format})=>review(text,{format}),
  checkDraft:({text,sourceFormat:format})=>inspect(text,{format}),
  documentation:createDocumentation(store),
  journey:({text,...change})=>editJourney(text,change),
  objective:({text,...change})=>editObjective(text,change),
  workshopCopy:createWorkshopCopy(store),
  migration:previewMigration,
  compare:({before,after})=>compareDesigns(before,after),
  alternatives:({a,b})=>compareAlternatives(a,b),
  async thumbnail({text,sourceFormat}){
    const {svg}=await runD2({text,sourceFormat,baseOnly:true,previewLayout:'elk'})
    return portableSvg(svg,1,800)
  },
  summary:({text,sourceFormat:format,name,date,spec,policies,evidence,asOf})=>
    designSummary(text,{format,name,date,spec,policies,evidence,asOf}),
  buildContract:({snapshot,state,asOf})=>buildContract(snapshot,{state,asOf})
}

// Data and results travel as JSON text, so they have the same shape as the
// local edition's HTTP requests and responses.
self.onmessage=async({data:{id,action,data,answer,result,error}})=>{
  if(answer){
    const {resolve,reject}=asked.get(answer)
    asked.delete(answer)
    return error?reject(Object.assign(Error(error.message),{status:error.status})):resolve(result)
  }
  try{
    if(!Object.hasOwn(actions,action))fail('Unknown action.')
    postMessage({id,result:JSON.stringify(await actions[action](JSON.parse(data)))})
  }catch({message,status}){postMessage({id,error:{message,status}})}
}
