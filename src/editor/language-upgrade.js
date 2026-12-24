import {isolateHistory} from '@codemirror/commands'
import {$,add,button} from './studio-controls.js'

export async function previewUpgrade({source,editor,current,dialog,api,intelligence,conflicted}){
  const original=source(),file=current(),spec=intelligence.companion()
  const panel=dialog('Preview language upgrade')
  const result=add(panel,'div')
  const status=add(result,'p','','Comparing the two versions…')
  const popup=$('#studioDialog')
  try{
    const preview=await api('migration',{text:original,spec,policies:spec?intelligence.policies():undefined})
    if(!result.isConnected||!popup.open)return
    const {from,to,blockers,summary,topology,headerEdit,warnings,impact,diagnostics}=preview
    status.textContent=file+' · '+from+' → '+to
    if(!headerEdit){status.textContent='Already using AzWeave '+to+'.';button(panel,'Close',()=>popup.close());return}
    add(result,'pre','',headerEdit.replacement.trim())
    for(const message of blockers)add(result,'p','error',message)
    for(const message of summary)add(result,'p','',message)
    if(blockers.length){
      for(const warning of warnings)add(result,'p','',warning.side+': '+warning.message)
      for(const issue of diagnostics??[])add(result,'p','',issue.message)
      if(impact?.requirements.length)add(result,'p','','Affected requirements: '+impact.requirements.join(', '))
    }else{
      add(result,'p','',topology.after.nodes.length+' nodes and '+topology.after.edges.length+
        ' connections. IDs, architecture facts and diagnostics are unchanged.')
      add(result,'p','',spec?'Checked the selected companion.':'No companion selected.')
      add(result,'p','','Only the header changes. This will save the diagram and change its revision. You can undo the edit.')
      button(panel,'Upgrade to '+to,()=>{
        if(file!==current()||original!==source()||conflicted()||spec!==intelligence.companion()){
          status.textContent='The diagram or companion changed. Close and preview again.'
          return
        }
        editor.dispatch({changes:{from:headerEdit.start,to:headerEdit.end,insert:headerEdit.replacement},annotations:isolateHistory.of('full')})
        popup.close()
      },null,'primary')
    }
  }catch(e){status.textContent=e.message;status.className='error'}
  button(panel,'Cancel',()=>popup.close(),null,'outline')
}
