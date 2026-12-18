import {stem} from '../core/formats.mjs'
import {verifyContract} from '../core/contract-verification.mjs'

// A preview belongs to a single rendering of the Baseline tab, one export
// time and one mode. The download keeps precisely the bytes previewed.
export function contractControls({api,add,card,action,field,download,isCurrent,file,snapshot}){
  const box=card('Implementation contract','Select the export time to recheck evidence. Review owner names, rationale and file contents before sharing. The download is one JSON file.')
  const panel=add(box,'div','')
  panel.className='recordForm'
  const at=field(panel,'Export as of (UTC)','','Export as of (UTC), e.g. 2026-12-18T10:00:00Z')
  const preview=add(box,'div','')
  let version=0
  function reset(){
    preview.replaceChildren()
    return ++version
  }
  at.oninput=reset
  action(panel,'Use current export time',()=>{
    reset()
    at.value=new Date().toISOString()
  })
  async function show(state){
    const token=reset(),asOf=at.value.trim()
    const current=()=>token===version&&box.isConnected&&isCurrent()
    if(!asOf)throw Error('Enter the contract export time in UTC.')
    if(!current())throw Error('Diagram changed. Reopen Intelligence to refresh.')
    const result=await api('buildContract',{snapshot:{...snapshot,baseline:state==='approved'?snapshot.baseline:undefined},state,asOf})
    if(!current())return
    const {manifest,records,spec,brief,contractDigest}=verifyContract(result)
    add(preview,'b',`${state.toUpperCase()} · ${manifest.asOf}`).dataset.contract=state
    add(preview,'code',`Contract SHA-256: ${contractDigest}`)
    for(const {id,owner,rationale} of [...spec.requirements,...records.decisions,...records.questions]){
      if(owner||rationale)add(preview,'p',`${id}${owner?` · Owner: ${owner}`:''}${rationale?` · Rationale: ${rationale}`:''}`)
    }
    for(const {pack,rule,rationale} of spec.exclusions)add(preview,'p',`Excluded ${pack}:${rule} · Rationale: ${rationale}`)
    for(const {path,text} of result.entries){
      const detail=add(preview,'details','')
      add(detail,'summary',path)
      add(detail,'pre',text===brief?text:JSON.stringify(JSON.parse(text),null,2))
    }
    action(preview,'Download contract',()=>{
      if(!current())throw Error('Preview the current contract before downloading.')
      download(`${stem(file)}.${state}.contract-${contractDigest.slice(0,12)}.json`,JSON.stringify(result,null,2)+'\n')
    })
  }
  action(panel,'Preview draft contract',()=>show('draft'))
  if(snapshot.baseline)action(panel,'Preview approved contract',()=>show('approved'))
}
