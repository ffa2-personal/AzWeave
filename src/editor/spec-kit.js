import {prepareSpecKitContext} from '../core/spec-kit-context.mjs'

// No server API: only files picked for this rendering of the Baseline tab.
export function specKitControls({add,card,action,field,download,isCurrent}){
  const box=card('GitHub Spec Kit','Select a local implementation contract, independent of the open diagram. Compare the full digests with a trusted source. Review each file before sharing.')
  const panel=add(box,'div','')
  panel.className='recordForm'
  const picker=label=>{
    const input=add(add(panel,'label',label),'input','')
    input.type='file'
    input.accept='.json,application/json'
    return input
  }
  const contract=picker('Implementation contract JSON'),previous=picker('Previous mapping.json (optional)')
  const expected=field(panel,'Expected contract SHA-256 (optional)','')
  const baseline=field(panel,'Expected baseline SHA-256 (optional)','')
  const preview=add(box,'div','')
  let version=0
  function reset(){
    preview.replaceChildren()
    return ++version
  }
  panel.oninput=reset
  action(panel,'Clear previous mapping',()=>{
    previous.value=''
    reset()
  })
  action(panel,'Preview Spec Kit context',async()=>{
    const token=reset(),current=()=>token===version&&box.isConnected&&isCurrent()
    const [source]=contract.files,[mapping]=previous.files
    let result
    try{
      if(!source)throw Error('Select an implementation contract JSON file.')
      if(source.size>8000000||mapping?.size>8000000)throw Error('Select JSON files up to 8 MB each.')
      const [text,previousMapping]=await Promise.all([source.text(),mapping?.text()])
      if(!current())return
      result=prepareSpecKitContext(text,{previousMapping,expectedDigest:expected.value.trim()||undefined,baselineDigest:baseline.value.trim()||undefined})
    }catch(e){
      if(current())add(preview,'p',e.message).setAttribute('role','alert')
      return
    }
    add(preview,'b',result.state==='draft'?'DRAFT — for exploration only':'Approved contract').dataset.specKit=result.state
    add(preview,'code',`Contract SHA-256: ${result.contractDigest}`)
    if(result.baselineDigest)add(preview,'code',`Baseline SHA-256: ${result.baselineDigest}`)
    for(const entry of result.entries){
      const detail=add(preview,'details','')
      add(detail,'summary',entry.path)
      add(detail,'pre',entry.text)
      action(preview,`Download ${entry.path}`,()=>{
        if(!current())throw Error('Preview the current files before downloading.')
        download(entry.path,entry.text)
      })
    }
  })
}
