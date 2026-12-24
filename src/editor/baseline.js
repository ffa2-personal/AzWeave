import {prepareBaseline,approve,verifyBaseline,baselineText,catalogChangeText} from '../core/baseline.mjs'
import {coverageText} from '../core/traceability.mjs'
import {checksText} from '../intelligence/fitness.mjs'
import {observationsText} from '../intelligence/evidence.mjs'
import {stem} from '../core/formats.mjs'
import {contractControls} from './implementation-contract.js'
import {implementationDiffControls} from './implementation-diff.js'
import {specKitControls} from './spec-kit.js'

const maxBaseline=8_000_000,sample='2026-12-18T09:30:00Z'
function download(name,text){
  const link=document.createElement('a')
  link.download=name
  link.href=URL.createObjectURL(new Blob([text],{type:name.endsWith('.md')?'text/markdown;charset=utf-8':'application/json'}))
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),30000)
}

// Intelligence → Baseline: prepare a review candidate from the open .azweave
// file and the companion and evidence selected under Requirements, compare it
// with a previous baseline file, record an approval and download the record.
// All of it is kept in memory for the open diagram. Nothing is saved or stored.
export function setupBaseline({picker,api,add,card,action,message,refresh,requirements:openRequirements,isOpen,isCurrent}){
  const list=document.querySelector('#ideaList')
  let session
  function table(box,rows){
    const items=add(box,'dl','')
    for(const [key,value] of rows){
      if(value==null)continue
      add(items,'dt',key)
      add(items,'dd',String(value))
    }
  }
  function field(box,label,value,placeholder=label){
    const input=add(box,'input','')
    input.setAttribute('aria-label',label)
    input.placeholder=placeholder
    input.value=value
    return input
  }
  // A time is typed, or filled from the device clock only when asked. It
  // applies when set, so the candidate on screen is the one that is exported.
  function evaluated(box){
    const panel=add(box,'div','')
    panel.className='recordForm'
    const input=field(panel,'Evaluated at (UTC)',session.evaluatedAt,`Evaluated at (UTC), e.g. ${sample}`)
    const set=value=>{
      session.evaluatedAt=value.trim()
      return refresh()
    }
    input.onkeydown=e=>{if(e.key==='Enter')set(input.value)}
    action(panel,'Set time',()=>set(input.value))
    action(panel,'Use current time',()=>set(new Date().toISOString()))
  }
  function blockers(items){
    for(const {code,id,message} of items){
      const box=card(id,message)
      box.dataset.blocker=code
      add(box,'p',code).className='fine'
    }
  }
  function previous(inputs){
    const {previous:file,approved}=session
    if(!file){
      const box=card('No previous baseline selected','To see what changed since an approved baseline and to supersede it, select its file. The file is read once and never changed.')
      return action(box,'Select previous baseline file',()=>picker.click())
    }
    const found=verifyBaseline(file.text,inputs,approved?[approved]:[])
    const box=card(found.valid?`Previous baseline · ${found.state}`:file.name,found.valid?`Approved by ${found.reviewer} · ${found.approvedAt}`:found.problems.map(problem=>problem.message).join(' '))
    box.dataset.previous=found.valid?found.state:'invalid'
    if(found.valid){
      table(box,[['Baseline digest',found.baselineDigest],['Design digest',found.designDigest.baseline]])
      const changes=found.diff?.summary??[]
      add(box,'p',found.designMatches?found.sourceMatches?'The design and its source are unchanged since this baseline.':'The design is unchanged since this baseline. The source text differs in formatting or layout only.':
        found.diff?`Design changes since this baseline: ${changes.length}`:'The current companion has problems, so it cannot be compared.')
      const catalog=found.diff?.changes.environment?.changed.find(change=>change.id==='catalogRevision')
      if(catalog)add(box,'p',catalogChangeText(catalog.from,catalog.to,found.state==='superseded')).dataset.catalogChange=''
      for(const line of changes)add(box,'p',line).dataset.change=''
      if(found.impact?.requirements.length)add(box,'p',`Review again: ${found.impact.requirements.join(', ')}`).dataset.impact=''
      for(const {requirement,message:text} of found.brokenReferences)add(box,'p',`Broken link${requirement?` of ${requirement}`:''}: ${text}`).dataset.broken=''
      // Evidence that baseline was approved on, looked at again as of the evaluation time above.
      for(const {requirement,id,expiresAt} of found.evidence?.expired??[])add(box,'p',`Evidence ${id} of ${requirement} (user-supplied) expired at ${expiresAt}.`).dataset.expired=''
    }
    action(box,'Select another',()=>picker.click())
    action(box,'Remove',()=>{
      session.previous=session.approved=null
      return refresh()
    })
  }
  function review(candidate,inputs){
    if(candidate.blockers.length)return
    if(candidate.state==='draft'){
      const box=card('Ready for review','No blockers. Submit this candidate for review to record the reviewer\'s acceptance and approval. Nothing is saved.')
      return action(box,'Submit for review',()=>{
        session.submitted=candidate.candidateDigest
        return refresh()
      })
    }
    const box=card('Approve','The reviewer accepts each criterion below, then approves. AzWeave records the name as typed: it verifies no identity and signs nothing.')
    box.dataset.review=''
    for(const {requirement,criterion} of candidate.requirements.acceptance){
      const label=add(box,'label',''),check=document.createElement('input')
      check.type='checkbox'
      check.dataset.accept=requirement
      check.checked=session.accepted.has(requirement)
      check.onchange=()=>session.accepted[check.checked?'add':'delete'](requirement)
      label.append(check,` ${requirement}: ${criterion}`)
    }
    const panel=add(box,'div','')
    panel.className='recordForm'
    const reviewer=field(panel,'Reviewer name',session.reviewer),at=field(panel,'Approved at (UTC)',session.approvedAt,`Approved at (UTC), e.g. ${sample}`)
    reviewer.oninput=()=>{session.reviewer=reviewer.value}
    at.oninput=()=>{session.approvedAt=at.value}
    add(panel,'button','Use current time').onclick=()=>{at.value=session.approvedAt=new Date().toISOString()}
    action(box,'Approve baseline',()=>{
      const result=approve(candidate,{reviewer:session.reviewer,action:'approve',approvedAt:session.approvedAt,inputs,previous:session.previous?.text,
        acceptances:candidate.requirements.acceptance.filter(({requirement})=>session.accepted.has(requirement))})
      session.approved=result.record
      session.refused=result.blockers
      return refresh()
    })
    blockers(session.refused??[])
  }
  function show({file,source,data,companion,policies,evidence}){
    if(session?.file!==file)session={file,evaluatedAt:'',reviewer:'',approvedAt:'',accepted:new Set()}
    // The checks of the companion are evaluated here, as MCP does, never read from a file.
    // The selected evidence is evaluated as of the evaluation time below, not the time entered under Requirements.
    const inventory={shapes:data.nodes,edges:data.flows}
    const inputs={source,model:data.model,inventory,companion:companion?.text,policies,evaluate:true,evidence:evidence?.text,evaluatedAt:session.evaluatedAt}
    let candidate=prepareBaseline(inputs,session.previous?.text)
    // Submission, acceptances and an approval belong to one candidate digest.
    if(!candidate.candidateDigest||session.submitted!==candidate.candidateDigest){
      session.submitted=session.approved=session.refused=null
      session.accepted.clear()
    }else candidate=session.approved??prepareBaseline({...inputs,submit:true},session.previous?.text)
    const {state,blockers:found,requirements,coverage}=candidate,approval=candidate.approval
    message(approval?`Approved by ${approval.reviewer} · ${approval.approvedAt}. Export the record to keep it.`:state==='in-review'?'In review · record the acceptances and the reviewer to approve.':
      found.length?`Draft · ${found.length} ${found.length>1?'blockers':'blocker'}`:'Draft · no blockers. Submit it for review.')
    if(!companion){
      const box=card('No companion selected','A baseline is reviewed against the requirements companion. Select the file under Requirements, then return here.')
      action(box,'Open Requirements',openRequirements)
    }
    const observing=candidate.scope.includes('observations'),results=basis=>candidate.report.results.filter(result=>result.basis===basis)
    const box=card(approval?'Approved baseline':`Candidate · ${state}`,`Scope: ${candidate.scope}. A baseline covers the declared design, not what is deployed.${observing?' Observations are measurements someone supplied: AzWeave did not take, fetch or verify them.':''}`)
    box.dataset.baseline=state
    table(box,[['Baseline digest',candidate.baselineDigest],['Supersedes',candidate.supersedes],['Design digest',candidate.designDigest],['Source digest',candidate.sourceDigests.architecture],
      ['Companion digest',candidate.sourceDigests.companion],['Candidate digest',candidate.candidateDigest],['Traced',coverage&&coverageText(coverage)],
      ['Checks',candidate.report&&candidate.scope.includes('checks')?checksText(results('model')):null],
      ['Observations',candidate.report&&observing?`${observationsText(results('observation'))} · user-supplied${evidence?` · ${evidence.name}`:''}`:null],
      ['Evidence records',candidate.evidenceDigests.length||null],['Mandatory requirements',requirements.mandatory],['Open questions',candidate.questions.open.join(', ')||null],
      ['Versions',`AzWeave ${candidate.versions.tool} · catalog ${candidate.versions.catalog} · evaluator ${candidate.versions.evaluator}`]])
    for(const {id,version,digest} of candidate.report?.packs??[])add(box,'p',`Policy pack ${id} ${version} · SHA-256 ${digest}`).dataset.pack=id
    for(const {pack,rule,rationale} of candidate.report?.exclusions??[])add(box,'p',`Excluded ${pack}:${rule} · ${rationale}`).dataset.excluded=rule
    for(const {basis,id,outcome} of candidate.report?.results??[])if(basis==='model'&&id.includes(':'))
      add(box,'p',`Check ${id}: ${outcome}`).dataset.check=outcome
    if(!approval)evaluated(box)
    const digest=candidate.baselineDigest??candidate.candidateDigest??candidate.designDigest
    const exportButton=action(box,approval?'Export approved baseline':'Export candidate',()=>
      download(`${stem(file)}.${approval?'baseline':'candidate'}${digest?'-'+digest.slice(0,12):''}.json`,baselineText(candidate)))
    if(found.length){
      add(list,'h3',`Blockers (${found.length})`)
      blockers(found)
    }
    if(!approval)review(candidate,inputs)
    // A time that could not be read is already a blocker of the candidate.
    previous({...inputs,evaluatedAt:candidate.evaluatedAt})
    list.lastElementChild.dataset.delivery='compare'
    if(companion)contractControls({api,add,card,action,field,download,isCurrent,file,
      snapshot:{source,companion:inputs.companion,policies,evidence:inputs.evidence,baseline:session.approved??session.previous?.text}})
    if(companion)list.lastElementChild.dataset.delivery='contract'
    specKitControls({add,card,action,field,download,isCurrent})
    list.lastElementChild.dataset.delivery='kit'
    implementationDiffControls({add,card,action,field,isCurrent})
    list.lastElementChild.dataset.delivery='implementation'
    return {candidate,exportButton,inputs,previous:session.previous?.text,companionName:companion?.name}
  }
  picker.onchange=async()=>{
    const [chosen]=picker.files
    picker.value=''
    if(!chosen||!isOpen()||!session)return
    try{
      if(chosen.size>maxBaseline)throw Error('The baseline file is too large.')
      const target=session,text=await chosen.text()
      if(target!==session||!isOpen())return
      session.previous={name:chosen.name,text}
      session.approved=session.refused=null
      await refresh()
    }catch(e){message(e.message,true)}
  }
  return {show}
}
