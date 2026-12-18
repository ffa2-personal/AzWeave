import {compareImplementation} from '../core/implementation-diff.mjs'

// Everything here belongs to the two selected files. Even record links stay
// inside the verified contract; the open diagram may be unrelated.
export function implementationDiffControls({add,card,action,field,isCurrent}){
  const box=card('Compare implementation','Choose an approved contract and one local snapshot. This comparison uses only these files and your inputs. No cloud access or changes.')
  const panel=add(box,'div','')
  panel.className='recordForm'
  function picker(label){
    const input=add(add(panel,'label',label),'input','')
    input.type='file'
    input.accept='.json,application/json'
    return input
  }
  const contract=picker('Approved contract JSON'),snapshot=picker('Implementation snapshot JSON')
  const baseline=field(panel,'Approved baseline digest','','SHA-256 from the separate approved baseline')
  const pin=field(panel,'Expected contract digest','','Trusted manifest SHA-256 (optional)')
  const environment=field(panel,'Expected environment','')
  const at=field(panel,'Compare as of (UTC)','','Compare as of (UTC), e.g. 2026-12-18T10:30:00Z')
  const age=field(panel,'Maximum snapshot age (ms)','')
  age.type='number'
  age.min='0'
  const output=add(box,'div','')
  output.setAttribute('aria-live','polite')
  let version=0
  function reset(){
    output.replaceChildren()
    return ++version
  }
  panel.oninput=panel.onchange=reset
  action(panel,'Compare implementation',async()=>{
    const token=reset(),files=[contract.files[0],snapshot.files[0]]
    try{
      if(files.some(file=>!file))throw Error('Choose both the approved contract and the snapshot.')
      if(files.some(file=>file.size>8_000_000))throw Error('Choose JSON files of at most 8 MB each.')
      const [approved,inventory]=await Promise.all(files.map(file=>file.text()))
      if(token!==version||!box.isConnected||!isCurrent())return
      const report=compareImplementation(approved,inventory,{baselineDigest:baseline.value.trim(),expectedDigest:pin.value.trim()||undefined,
        environment:environment.value.trim(),asOf:at.value.trim(),maxAgeMs:age.valueAsNumber})
      showReport(report,output,add)
    }catch(error){
      if(token===version&&box.isConnected&&isCurrent())add(output,'p',error.message).setAttribute('role','alert')
    }
  })
}

function showReport(report,output,add){
  const {sourceKind,environment,scope,capturedAt,asOf,stale,items,extras,records}=report
  const kind=sourceKind==='iac'?'Declared IaC':'User-supplied observation'
  add(output,'b',`${kind} · ${environment} · ${scope.id} · ${scope.complete?'complete':'partial'} inventory`).dataset.implementation=sourceKind
  add(output,'p',`Captured ${capturedAt} · as of ${asOf}${stale?' · Stale snapshot':''}`)
  add(output,'p','These fields describe the supplied snapshot. AzWeave cannot verify a deployment.')
  const hashes=add(output,'details','')
  add(hashes,'summary','Input digests')
  for(const key of ['baselineDigest','contractDigest','sourceDigest'])add(hashes,'code',`${key}: ${report[key]}`)
  if(!items.length)add(output,'p','No services in the approved contract.')
  const rows=add(output,'div',''),anchors=new Map()
  if(records.requirements.length||records.decisions.length)add(output,'h3','Linked contract records')
  for(const kind of ['requirements','decisions'])for(const record of records[kind]){
    const key=`${kind}:${record.id}`,entry=add(output,'p',`${record.id} · ${record.status} · ${record.statement??record.title}`)
    entry.id=`drift-record-${anchors.size}`
    entry.tabIndex=-1
    anchors.set(key,entry)
  }
  for(const item of items){
    const {target,field,intended,observed,resourceId,status,reason}=item
    const row=add(rows,'div','')
    row.dataset.comparison=status
    add(row,'p',`${target.node} · ${field}${resourceId?` · ${resourceId}`:''}: ${status}${reason?` (${reason.replaceAll('-',' ')})`:''}`)
    add(row,'code',`Intended: ${intended??'—'} · ${sourceKind==='iac'?'Declared':'Observed'}: ${observed??'—'}`)
    for(const kind of ['requirements','decisions'])for(const id of item[kind]){
      const entry=anchors.get(`${kind}:${id}`),link=add(row,'a',`${kind==='requirements'?'Requirement':'Decision'} ${id}`)
      link.href='#'+entry.id
      link.onclick=event=>{
        event.preventDefault()
        entry.focus()
      }
    }
  }
  if(extras.length)add(output,'h3','Extra resources · unmapped')
  for(const {id,type} of extras)add(output,'p',`${id} · ${type}`)
}
