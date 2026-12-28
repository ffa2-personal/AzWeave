import {isolateHistory,undo,redo,undoDepth} from '@codemirror/commands'
import {appendRef} from '../core/references.mjs'
import {findServices,serviceProperty} from '../intelligence/services.mjs'
import {d2Icon} from '../core/azure.js'
import {isAzWeave,sourceFormat} from '../core/formats.mjs'
import {guidance} from '../intelligence/guidance.mjs'
import {resourceCount,searchResources} from '../intelligence/azure-resources.mjs'
import {byStatus,overdue,targetLabel} from '../core/records.mjs'
import {upsertRecord} from '../core/azweave-records.mjs'
import {answerQuestion,reopenQuestion} from '../core/workshop.mjs'
import {parseSpec,maxSpecSource} from '../core/architecture-spec.mjs'
import {trace,coverageText,describe} from '../core/traceability.mjs'
import {verificationSummary,checksText,fitnessScope} from '../intelligence/fitness.mjs'
import {architectureReport,observationsText,observationScope,maxEvidenceSource,datedField} from '../intelligence/evidence.mjs'
import {reviewReadiness} from '../intelligence/readiness.mjs'
import {maxPolicySource} from '../intelligence/policy-packs.mjs'
import {utcTime} from '../core/digest.mjs'
import {button} from './studio-controls.js'
import {setupBaseline} from './baseline.js'
import {setupAlternatives} from './alternatives.js'

const $=s=>document.querySelector(s)
function add(parent,tag,text){
  const el=document.createElement(tag)
  el.textContent=text
  parent.append(el)
  return el
}
const decisionOrder=['agreed','proposed','rejected','superseded'],questionOrder=['open','answered','dropped']
const requirementOrder=['agreed','proposed','retired']
export function setupIntelligence({editor,api,source,notify,conflicted,cards,current,locate,baseline,workspace}){
  const dialog=$('#ideas'),list=$('#ideaList'),status=$('#ideaStatus'),search=$('#findService')
  const lookup=$('#findGuidance'),picker=$('#specFile'),proofs=$('#evidenceFile'),packs=$('#policyFiles')
  // The companion as last selected for one diagram, and the evidence file and
  // evaluation time selected with it. Kept in memory only.
  let original,file,report,companion,evidence,selection,version=0,opened,changes,shown,depth=0
  const drafts=new Map()
  const companionDraft=()=>companion?.file===current()&&!!companion.draft
  const companionPending=()=>companionDraft()&&!companion.requested
  const companionNotice=()=>companionPending()?
    'Requirements are in memory only. Download the companion before switching diagrams or reloading.':
    'Download requested. Check your downloads and select the latest JSON when you reopen this diagram.'
  const policies=()=>selection?.file===current()?selection.texts:undefined
  function message(text,error=false){
    status.classList.toggle('error',error)
    status.textContent=text
    if(error)status.scrollIntoView({block:'nearest'})
  }
  function card(title,body){
    const box=add(list,'div','')
    add(box,'b',title)
    if(body)add(box,'p',body)
    return box
  }
  function action(box,title,fn){
    const button=add(box,'button',title)
    button.onclick=async()=>{
      const token=version
      button.disabled=true
      try{await fn(token)}catch(e){if(version===token)message(e.message,true)}
      finally{button.disabled=false}
    }
    return button
  }
  function learn(box,service){
    const link=add(box,'a','Microsoft Learn ↗')
    link.href=service.learn
    link.target='_blank'
    link.rel='noopener noreferrer'
  }
  function apply(next,token){
    if(token!==version||!dialog.open)return
    if(!file||current()!==file||original!==source())throw Error('Diagram changed. Reopen Intelligence to refresh.')
    editor.dispatch({changes:{from:0,to:original.length,insert:next},annotations:isolateHistory.of('full')})
    dialog.close()
  }
  // Record edits keep the dialog open: one undo step in Code, then the view reads the new source.
  async function edit(next,token,view){
    if(token!==version||!dialog.open)return
    if(!file||current()!==file||original!==source())throw Error('Diagram changed. Reopen Intelligence to refresh.')
    let from=0,to=original.length,end=next.length
    while(from<to&&from<end&&original[from]===next[from])from++
    while(to>from&&end>from&&original[to-1]===next[end-1]){to--;end--}
    editor.dispatch({changes:{from,to,insert:next.slice(from,end)},annotations:isolateHistory.of('full')})
    original=next
    report=changes=null
    const top=$('#ideaBody').scrollTop
    const operation=view==='review'&&list.querySelector('[data-finding]:not([hidden])')?.dataset.operation
    await show(view)
    $('#ideaBody').scrollTop=top
    if(operation&&document.activeElement===document.body){
      const card=list.querySelector('[data-finding]:not([hidden])')
      if(card?.dataset.operation===operation)card.querySelector('.inspectOperation')?.focus()
    }
  }
  // Undo and redo in Review cover the edits made since it opened. Earlier canvas
  // edits stay out of reach here, because their effect would not be visible.
  async function step(run){
    if(conflicted())return notify('Resolve the save conflict first.')
    if(!file||current()!==file)return
    if(run===undo&&undoDepth(editor.state)<=depth)return notify('Nothing to undo in Review. Earlier edits are under Undo in Design.')
    if(!run(editor))return
    original=source()
    report=changes=null
    const top=$('#ideaBody').scrollTop
    await show(shown)
    $('#ideaBody').scrollTop=top
  }
  document.addEventListener('keydown',e=>{
    if(e.defaultPrevented||!dialog.open||dialog.dataset.reviewing!=='true'||!(e.ctrlKey||e.metaKey)||e.altKey||
      document.querySelector('dialog:modal')||e.target.closest('input,textarea,select,[contenteditable=true]'))return
    const key=e.key.toLowerCase()
    if(key!=='z'&&key!=='y')return
    e.preventDefault()
    step(e.shiftKey||key==='y'?redo:undo)
  })
  // An inline form opened by its own button; build returns what Save runs.
  function field(panel,tag,label,value=''){
    const el=add(panel,tag,'')
    el.setAttribute('aria-label',label)
    el.placeholder=label
    el.value=value
    return el
  }
  function resolve(box,q,decisions){
    const set=(fields,token,text=original)=>{
      const next=upsertRecord(text,{kind:'question',id:q.id,fields}).text
      drafts.delete(q.id)
      return edit(next,token,'questions')
    }
    if(q.status==='open'){
      const panel=add(box,'div','')
      panel.className='recordForm'
      add(panel,'b','Your answer')
      const draft=drafts.get(q.id)
      const reply=field(panel,'textarea','Answer',draft?.text===q.text?draft.value:q.answer)
      reply.oninput=()=>drafts.set(q.id,{text:q.text,value:reply.value})
      reply.placeholder='Capture the response…'
      const submit=token=>{
        const next=answerQuestion(original,q,reply.value,false)
        drafts.delete(q.id)
        return edit(next,token,'questions')
      }
      const save=action(panel,'Save answer',submit)
      save.className='saveAnswer'
      save.title='Save answer · Ctrl+Enter'
      reply.addEventListener('keydown',e=>{
        if(e.key!=='Enter'||!(e.ctrlKey||e.metaKey)||e.isComposing)return
        e.preventDefault()
        save.click()
      })
      action(panel,'Drop',async token=>{
        const before=source()
        await set({status:'dropped'},token)
        const after=source()
        if(after===before)return
        notify('Question dropped.',{label:'Undo',run(){
          if(source()!==after||!dialog.open)return notify('The design changed. Use Reopen question instead.')
          step(undo)
        }})
      })
      return
    }
    action(box,'Reopen question',async token=>{
      const {text,decision}=reopenQuestion(original,q,decisions)
      // The answer leaves the record and stays in the form to revise.
      if(q.answer)drafts.set(q.id,{text:q.text,value:q.answer})
      else drafts.delete(q.id)
      const before=source()
      await edit(text,token,'questions')
      const after=source()
      if(!decision||after===before)return
      notify('Question reopened. Its decision is back to proposed.',{label:'Undo',run(){
        if(source()!==after||!dialog.open)return notify('The design changed. Edit the question and its decision instead.')
        step(undo)
      }})
    })
  }
  function showCatalog(){
    list.replaceChildren()
    const query=search.value.trim(),items=findServices(query)
    message(`Service profiles: ${items.length} · Azure resource types indexed: ${resourceCount}`)
    for(const s of items){
      const box=card(`${s.title} · ${s.role}`,s.description)
      box.dataset.icon=s.icon
      const image=new Image()
      image.alt=''
      image.src=d2Icon(s.icon).src
      box.prepend(image)
      if(isAzWeave(file))add(box,'code',`service: ${s.service}`)
      learn(box,s)
      if(s.resource){
        const {type,version,fields,source}=s.resource
        const details=add(box,'details','')
        add(details,'summary',`Bicep · ${type}`)
        add(details,'p',`Stable API in snapshot: ${version}\nTop-level fields (including read-only): ${fields.join(', ')}`)
        const link=add(details,'a','Microsoft type definition ↗')
        link.href=source
        link.target='_blank'
        link.rel='noopener noreferrer'
      }
      if(!file)continue
      const key=s.icon.split(':')[1].replaceAll('-','_')
      let id=key,i=1
      while(original.toLowerCase().includes(id))id=key+'_'+(++i)
      action(box,'Add to diagram',async token=>{
        const declaration=`${id}: ${JSON.stringify(s.title)} {${serviceProperty(s.icon,isAzWeave(file))}}`
        const next=workspace.insert(original,id,declaration)
        const result=await api('checkDraft',{text:next})
        if(!result.shapes.some(n=>n.id===id&&n.icon===s.icon))throw Error('Could not add this service at the root.')
        if(token===version&&dialog.open&&original===source())workspace.added(id)
        apply(next,token)
      })
    }
    if(query){
      const results=searchResources(query)
      if(results.total){
        add(list,'h3',`Bicep resource types · ${results.items.length} of ${results.total}`)
        for(const {type,stable,versions} of results.items){
          const box=card(type,stable?`Latest stable API in snapshot: ${stable}`:'No stable API in snapshot')
          const details=add(box,'details','')
          add(details,'summary','All indexed API versions')
          add(details,'p',versions.join(', '))
        }
      }
    }
  }
  search.oninput=showCatalog
  function explain(box,rule,expanded=false){
    const details=add(box,'details','')
    add(details,'summary','Why this matters · Microsoft sources')
    details.open=expanded
    const note=add(details,'div','')
    note.className='guidanceNote'
    add(note,'p',rule.rationale)
    for(const s of rule.sources){
      const a=add(note,'a',`${s.collection} · ${s.title} ↗`)
      a.href=s.url
      a.target='_blank'
      a.rel='noopener noreferrer'
    }
  }
  function showGuidance(){
    list.replaceChildren()
    const matches=guidance(lookup.value)
    message(matches.length?`${matches.length} guidance entries`:'No matches. Try a service, pattern or framework name.')
    for(const rule of matches){
      const box=card(rule.title,`Applies when: ${rule.appliesWhen}`)
      if(rule.question)add(box,'p',rule.question)
      explain(box,rule,true)
    }
  }
  lookup.oninput=showGuidance
  function record(title,on,facts){
    const box=card(title)
    facts=[!on&&targetLabel(),...facts].filter(Boolean)
    if(facts.length)add(box,'p',facts.join(' · ')).className='fine'
    if(on)add(box,'button',targetLabel(on)).onclick=()=>{
      dialog.close()
      locate(on)
    }
    return box
  }
  function showQuestions({model}){
    const questions=model.questions||[],open=questions.filter(q=>q.status==='open').length
    message(`Open questions: ${open} · Answered or dropped: ${questions.length-open}`)
    for(const [status,items] of byStatus(questions,questionOrder)){
      add(list,'h3',`${status} (${items.length})`)
      for(const q of items){
        const box=record(q.text||q.id,q.on,[q.owner,q.due&&`Due ${q.due}`,q.rule&&`Guidance: ${q.rule}`,q.decision&&`Decision: ${q.decision}`])
        box.dataset.question=q.id
        if(overdue(q)){
          const late=add(box.querySelector('.fine'),'span','Overdue')
          late.className='overdue'
          late.title='The due date has passed on this device.'
        }
        if(q.answer)add(box,'p',q.answer)
        resolve(box,q,model.decisions)
      }
    }
    if(!questions.length)card('No questions recorded','Use Track question on a Review finding, or add them in Code to a # azweave: 0.2 file: questions: { sql-network: "Will the API reach SQL privately?" {on: db} }')
  }
  const again=async()=>{
    const top=$('#ideaBody').scrollTop
    await show('requirements')
    $('#ideaBody').scrollTop=top
  }
  // The evidence file and the time its measurements are read as of. The time is
  // typed, or filled from the device clock only when asked.
  // `observing` is false when no requirement is verified by observation: the
  // file then holds dated evidence for requirements verified by review, which is optional.
  function observe(proof,designDigest,observing){
    const box=card(proof.name??'No evidence selected',proof.name?
      observing?'Measurements that someone supplied, read once from this file. AzWeave did not take, fetch or verify them. After editing the file, select it again.':
        'Dated evidence that someone supplied, read once from this file. AzWeave did not open or verify it. After editing the file, select it again.':
      observing?'A requirement verified by observation needs a measurement, such as a tested recovery time. Select the evidence JSON file that records it. The file stays on this device and is never changed.':
        'A requirement verified by review can have dated evidence, such as a report that is valid until a date. This is optional. Select the evidence JSON file that records it: past its expiry the requirement is unknown. The file stays on this device and is never changed.')
    box.dataset.evidence=proof.name?'selected':'none'
    if(designDigest)add(box,'p',`An evidence record names the design it was measured for. Design digest: ${designDigest}`).className='fine'
    action(box,proof.name?'Select again':'Select evidence file',()=>proofs.click())
    if(proof.name)action(box,'Remove',()=>{
      evidence={file,asOf:proof.asOf}
      return again()
    })
    const panel=add(box,'div','')
    panel.className='recordForm'
    const input=field(panel,'input','As of (UTC)',proof.asOf)
    input.placeholder='As of (UTC), e.g. 2026-12-18T09:30:00Z'
    const set=async value=>{
      evidence={...proof,file,asOf:value.trim()&&utcTime(value.trim(),'As of')}
      await again()
    }
    input.onkeydown=e=>{if(e.key==='Enter')set(input.value).catch(error=>message(error.message,true))}
    action(panel,'Set time',()=>set(input.value))
    action(panel,'Use current time',()=>set(new Date().toISOString()))
  }
  // Read-only. The review is absent while requirements precede the design.
  function showRequirements(data){
    const model=data?.model,loaded=companion?.file===file?companion:null
    const companionCard=card(loaded?.name??'No companion selected',loaded?'After editing the file, select it again to read the new version.':
      'Requirements live in a JSON file kept beside the diagram, such as Orders API.spec.json. Select it to list them here. The file stays on this device and is never changed.')
    if(loaded?.draft)companionCard.querySelector('p').textContent=companionNotice()
    action(companionCard,loaded?'Select again':'Select companion file',()=>picker.click())
    if(!loaded)return message('')
    const policy=card('Policy packs','Select all organization policy JSON files together. Each selection replaces the previous set. Bind or document an exclusion for every rule.')
    action(policy,'Select policy packs',()=>packs.click())
    if(selection){
      add(policy,'p',selection.names.join(', '))
      action(policy,'Remove packs',()=>{selection=null;show('requirements')})
    }
    const inventory={shapes:data?.nodes,edges:data?.flows},proof=evidence?.file===file?evidence:{asOf:''}
    const evaluation=architectureReport(parseSpec(loaded.text,model),model,inventory,{policies:policies(),evidence:proof.text,asOf:proof.asOf})
    const {spec,packs:identities,conflicts,exclusions}=evaluation.resolution,{requirements,goals}=spec
    for(const {id,version,digest,source} of identities)
      add(policy,'p',`${id} ${version} · SHA-256 ${digest} · User-supplied source: ${source}`).dataset.pack=id
    for(const {pack,rule,rationale} of exclusions)
      add(policy,'p',`Excluded ${pack}:${rule} · ${rationale}. An exclusion supplies no verification.`).dataset.excluded=rule
    for(const {message} of conflicts)card('Approval blocked',message).dataset.conflict=''
    // Links are resolved against the base diagram once the whole companion reads cleanly.
    const index=spec.diagnostics.length?null:trace(spec,inventory,model)
    // Checks compare fields the model declares, through the same links. A check whose target is gone is listed with the broken links.
    // Observations compare the measurements of the selected evidence file with a goal, as of the time entered.
    const {checks:fitness,observations}=evaluation
    const verified=new Map(fitness&&verificationSummary(spec,[...fitness.results,...observations.results]).map(row=>[row.requirement,row]))
    const diagnostics=index?.diagnostics??spec.diagnostics
    const count=value=>requirements.filter(r=>r.status===value).length
    // A conflict between the companion's own checks names its requirements; one with a policy rule does not.
    const fromPacks=conflicts.filter(conflict=>!conflict.requirements).length
    if(conflicts.length)message(`Approval blocked · ${fromPacks===conflicts.length?'Policy conflicts':fromPacks?'Conflicts between checks and policies':'Conflicting checks'}: ${conflicts.length}`,true)
    else if(!diagnostics.length)message(`Requirements: ${requirements.length} · Agreed: ${count('agreed')} · Proposed: ${count('proposed')} · Retired: ${count('retired')}`)
    else if(index)message(`${diagnostics.length} broken ${diagnostics.length>1?'links':'link'} in ${loaded.name}. Correct the link or the diagram, then select the file again.`,true)
    else message(`${diagnostics.length} ${diagnostics.length>1?'problems':'problem'} in ${loaded.name}${selection?' or selected policies':''}. Correct the file, then select it again.`,true)
    const readiness=reviewReadiness({spec,model,index,report:evaluation?.report,
      diagnostics:proof.name&&!proof.asOf?[{input:'evidence',code:'as-of-required'}]:[]})
    const ci=card(`Review readiness: ${readiness.status}`,`CI exit codes · Default: ${readiness.defaultExitCode} · Strict: ${readiness.strictExitCode}. Approval requires a separate review.`)
    ci.dataset.readiness=readiness.status
    for(const {input,code} of readiness.diagnostics)add(ci,'p',`${input}: ${code}`)
    for(const {id,code} of readiness.blockers)add(ci,'p',`${id}: ${code}`)
    if(evaluation?.report.results.length){
      const details=add(ci,'details','')
      add(details,'summary','CI results in report order')
      for(const {basis,id,outcome} of evaluation.report.results)add(details,'p',`${basis} ${id}: ${outcome}`)
    }
    for(const d of [...diagnostics,...fitness?.diagnostics??[]])card(d.pointer||loaded.name,d.message).dataset.diagnostic=d.code
    const observing=requirements.some(r=>r.verification==='observation')
    // Dated evidence can be supplied for a requirement verified by review as well.
    const reviewing=requirements.some(r=>r.status!=='retired'&&(r.verification??'review')==='review')
    if(index&&(observing||reviewing||proof.name))observe(proof,evaluation.designDigest,observing)
    for(const d of observations?.diagnostics??[])card(`${proof.name}${d.pointer&&' · '+d.pointer}`,d.message).dataset.evidenceDiagnostic=d.code
    if(index&&requirements.length){
      const {coverage}=index
      const box=card(`Traced: ${coverageText(coverage)}`,coverage.eligible?'Agreed mandatory requirements linked to a node, a connection or an agreed decision. A link shows where a requirement is addressed, not that the design meets it.':
        'No agreed mandatory requirement to trace yet.')
      box.dataset.coverage=coverage.eligible?`${coverage.traced}/${coverage.eligible}`:'N/A'
      if(coverage.untraced.length)add(box,'p',`Not traced: ${coverage.untraced.join(', ')}`)
    }
    // No card without a check or a requirement that needs one: an empty list claims nothing.
    // A review requirement held back by its dated evidence is listed with the observations.
    const lapsed=new Set(observations?.results.filter(result=>result.field===datedField&&!['satisfied','not-applicable'].includes(result.outcome)).map(result=>result.requirement))
    const unverified=observed=>[...verified.values()].filter(row=>row.blocking&&(row.method==='observation'||lapsed.has(row.requirement))===observed).map(row=>row.requirement)
    const blocking=unverified(false),unobserved=unverified(true)
    if(fitness?.results.length||blocking.length){
      const box=card(`Checks: ${checksText(fitness.results)}`,fitnessScope(fitness.results,data?.boards?.length))
      box.dataset.checks=fitness.results.length
      if(blocking.length)add(box,'p',`Not verified: ${blocking.join(', ')}`)
    }
    // Observations are counted apart from checks: a measurement someone supplied is not a declared field.
    if(observations?.results.length){
      const box=card(`${observations.results.every(result=>result.field===datedField)?'Dated evidence':'Observations'}: ${observationsText(observations.results)} · user-supplied`,observationScope(observations.results,observations.asOf).trim())
      box.dataset.observations=observations.results.length
      if(unobserved.length)add(box,'p',`Not verified: ${unobserved.join(', ')}`)
    }
    const results=new Map(fitness?.results.map(result=>[result.id,result])),sources=new Map(observations?.records.map(record=>[record.id,record]))
    // A measurement compared with the goal. Its reference is shown as text and never opened.
    // Dated evidence for a review has no measurement: its dates are shown instead, and current evidence never replaces the reviewer.
    function measure(box,{outcome,field,expected,observed,gating,reason,evidenceRefs}){
      const dated=field===datedField,information=gating||outcome==='not-applicable'?'':' · for information'
      const line=add(box,'p',dated?`Dated evidence (user-supplied): ${outcome==='satisfied'?'current · the reviewer still accepts the criterion':outcome}${information}`:
        `Observation (user-supplied): ${outcome} · expected at most ${expected===null?'no value':expected+' ms'} · observed ${observed===null?'no value':observed+' ms'}${information}`)
      line.dataset.observation=outcome
      if(reason)add(box,'p',reason).className='fine'
      for(const {id,state,measuredMs,capturedAt,expiresAt,reason} of evidenceRefs){
        const {method,sourceRef}=sources.get(id)
        add(box,'p',`Evidence ${id} (user-supplied): ${state} · ${measuredMs==null?'':`${measuredMs} ms · `}${capturedAt?`captured ${capturedAt}`:'no capture time'}${expiresAt?` · expires ${expiresAt}`:dated?' · no expiry':''} · method: ${method} · reference: ${sourceRef}`).dataset.evidenceRef=state
        if(reason)add(box,'p',reason).className='fine'
      }
    }
    // A check on a requirement that is not agreed and mandatory is shown for information.
    function verify(box,{checks,status,reason}){
      for(const {id,outcome,target,field,op,expected,observed,gating,reason,matches} of checks.map(id=>results.get(id))){
        // A prohibition expects a connection, or a value on any connection, not to be there.
        const found=matches?.length?matches.map(match=>match.id??`${match.src} → ${match.dst} [${match.index}]`).join(', '):'none'
        const said=op==='absent'?`expected no ${describe(target)} · found ${found}`:op==='none'?`expected no connection with ${field} ${expected} · found ${found}`:
          `expected ${field} ${op==='eq'?expected:`one of ${expected.join(', ')}`} · observed ${observed??'no value'}`
        const line=add(box,'p',`Check ${id}: ${outcome} · ${said}${gating||outcome==='not-applicable'?'':' · for information'}`)
        line.dataset.check=outcome
        if(reason)add(box,'p',reason).className='fine'
      }
      if(status==='missing-check')add(box,'p',reason).dataset.check=status
    }
    const traced=new Map(index?.requirements.map(row=>[row.id,row.links.map(i=>index.links[i])]))
    const values=new Map(goals.map(goal=>[goal.key,goal.value]))
    for(const [status,items] of byStatus(requirements,requirementOrder)){
      add(list,'h3',`${status} (${items.length})`)
      for(const r of items){
        const box=add(list,'div','')
        add(box,'h3',r.statement)
        box.dataset.requirement=r.id
        box.dataset.status=r.status
        box.dataset.verification=verified.get(r.id)?.status||'not-checked'
        add(box,'p',[r.id,r.kind,r.priority,r.owner].filter(Boolean).join(' · ')).className='fine'
        if(r.acceptance){
          add(box,'h4','Acceptance criteria')
          add(box,'p',r.acceptance)
        }
        if(r.goalRef)add(box,'p',values.has(r.goalRef)?`Goal ${r.goalRef}: ${values.get(r.goalRef)}`:`Goal ${r.goalRef} is not declared in this file.`)
        if(r.source)add(box,'p',`Source: ${r.source}`).className='fine'
        // A question or a decision that is not agreed is context and supplies no coverage.
        if(traced.get(r.id)?.length)add(box,'h4','Traceability')
        for(const link of traced.get(r.id)??[]){
          const state=link.resolved?link.covers?'Linked':'Context':'Broken link'
          const text=`${state}: ${describe(link.target)}${link.status?` (${link.status})`:''}`
          const row=add(box,'p',text)
          row.dataset.link=state
          if(link.resolved){
            row.replaceChildren()
            const {node,question,decision}=link.target
            workspace.trace(row,link,text,()=>{
              if(question||decision)return workspace.record(question?'questions':'decisions',question||decision)
              dialog.close()
              locate({node,edge:link.edge})
            })
          }
        }
        if(verified.has(r.id))verify(box,verified.get(r.id))
        const seen=observations?.results.find(result=>result.requirement===r.id)
        if(seen)measure(box,seen)
      }
    }
    if(index?.orphanDecisions.length){
      const box=card('Decisions without a requirement','No requirement links to these decisions. Name one in a link as {"decision": id}.')
      box.dataset.orphans=index.orphanDecisions.length
      const table=add(box,'dl','')
      for(const id of index.orphanDecisions){
        const {title,status}=model.decisions.find(d=>d.id===id)
        add(table,'dt',id)
        add(table,'dd',[title,status].filter(Boolean).join(' · '))
      }
    }
    const unlinked=goals.filter(goal=>!goal.requirements.length)
    if(unlinked.length){
      const box=card('Unlinked goals','No requirement references these goals. Name one in a requirement as goalRef.')
      box.dataset.unlinked=unlinked.length
      const table=add(box,'dl','')
      for(const {key,value} of unlinked){
        add(table,'dt',key)
        add(table,'dd',value)
      }
    }
    if(!requirements.length&&!diagnostics.length)card('No requirements yet','Add records to "requirements" in the companion: an id, statement, kind, priority and status each.')
    return {readiness,diagnostics,spec,index,verified}
  }
  function selectCompanion(name,text,draft=false){
    if(!draft&&companionPending()&&companion.text!==text&&
       !confirm('Replace the edited companion? Download it first if you want to keep your changes.'))return
    companion={file,name,text,draft}
    workspace.companionChanged()
    return show('requirements')
  }
  picker.onchange=async()=>{
    const [chosen]=picker.files,token=version
    picker.value=''
    if(!chosen||!dialog.open)return
    try{
      if(chosen.size>maxSpecSource)throw Error('The companion is too large.')
      const text=await chosen.text()
      if(token!==version)return
      selectCompanion(chosen.name,text)
    }catch(e){if(token===version)message(e.message,true)}
  }
  packs.onchange=async()=>{
    const chosen=[...packs.files],token=version
    packs.value=''
    if(!chosen.length||!dialog.open)return
    try{
      if(chosen.some(item=>item.size>maxPolicySource))throw Error('A policy pack is too large.')
      const texts=await Promise.all(chosen.map(item=>item.text()))
      if(token!==version)return
      selection={file,names:chosen.map(item=>item.name),texts}
      show('requirements')
    }catch(e){if(token===version)message(e.message,true)}
  }
  proofs.onchange=async()=>{
    const [chosen]=proofs.files,token=version
    proofs.value=''
    if(!chosen||!dialog.open)return
    try{
      if(chosen.size>maxEvidenceSource)throw Error('The evidence file is too large.')
      const text=await chosen.text()
      if(token!==version)return
      evidence={asOf:evidence?.file===file?evidence.asOf:'',file,name:chosen.name,text}
      show('requirements')
    }catch(e){if(token===version)message(e.message,true)}
  }
  function showModel({model,warnings}){
    const {services,boundaries,connections,requirements}=model
    message(`AzWeave ${model.version} · Services: ${services.length} · Boundaries: ${boundaries.length} · Connections: ${connections.length}`)
    for(const w of warnings)card(w.id||w.code,w.message)
    function properties(title,fields){
      const pairs=Object.entries(fields).filter(([,v])=>v!=null)
      const box=card(title)
      if(!pairs.length)add(box,'p','No additional properties.').className='fine'
      else{
        const table=add(box,'dl','')
        for(const [key,value] of pairs){
          add(table,'dt',key)
          add(table,'dd',String(value))
        }
      }
    }
    if(Object.keys(requirements).length)properties('Workload requirements',requirements)
    for(const {id,...fields} of boundaries)properties(`Boundary · ${id}`,fields)
    for(const {id,...fields} of services)properties(`Service · ${id}`,fields)
    for(const {src,dst,arrow,...fields} of connections){
      const symbol=arrow==='--'?'—':arrow==='<->'?'↔':'→'
      properties(`Connection · ${src} ${symbol} ${dst}`,fields)
    }
    showDecisions(model)
    if(!list.children.length)card('Start with a service','Use Services to add a component, or declare one in Code: api: API {service: azure.app-service}')
  }
  function showDecisions(model){
    for(const [status,items] of byStatus(model.decisions||[],decisionOrder)){
      add(list,'h3',`Decisions · ${status||'no status'} (${items.length})`)
      for(const {id,title,on,owner,date,rationale,rule,supersedes} of items){
        const box=record(title||id,on,[owner,date,rule&&`Guidance: ${rule}`,supersedes&&`Supersedes ${supersedes}`])
        box.dataset.decision=id
        if(rationale){
          const details=add(box,'details','')
          add(details,'summary','Rationale')
          add(details,'p',rationale)
        }
      }
    }
  }
  // The Baseline tab reads the companion and the evidence selected under Requirements.
  const baselines=setupBaseline({picker:$('#baselineFile'),api,add,card,action,message,isOpen:()=>dialog.open,
    isCurrent:()=>dialog.open&&file===current()&&original===source(),requirements:()=>show('requirements'),async refresh(){
    const top=$('#ideaBody').scrollTop
    await show('baseline')
    $('#ideaBody').scrollTop=top
  }})
  function showReview(data,view){
    if(view==='intent')return message('')
    if(view==='journeys')return message('Choose a numbered step to inspect that operation on the canvas.')
    if(view==='objectives'){
      message('Choose the scope to inspect its journey or service.')
      if(companion?.file===file)return parseSpec(companion.text,data.model)
      return
    }
    if(view==='baseline'&&!isAzWeave(file))return {}
    if(view==='baseline')return baselines.show({file,source:original,data,companion:companion?.file===file?companion:null,policies:policies(),evidence:evidence?.file===file&&evidence.name?evidence:null})
    if(view==='model')return showModel(data)
    if(view==='decisions'){
      message(`${data.model.decisions?.length||0} decisions`)
      showDecisions(data.model)
      if(!list.children.length)card('No decisions yet','Record a decision on a finding or promote an open question.')
      return
    }
    if(view==='questions')return showQuestions(data)
    if(view==='requirements')return showRequirements(data)
    const {nodes,flows,findings,warnings,suggestions}=data
    const known=nodes.filter(n=>n.service)
    message(`${nodes.length} shapes · ${flows.length} connections · ${known.length} recognized services`)
    if(view==='dependencies'){
      for(const r of data.dependencies?.results||[]){
        const box=card(r.title,r.question)
        box.dataset.finding=r.id
        box.dataset.path=r.edge
        add(box,'p',r.appliesWhen)
        explain(box,r)
      }
      return
    }
    if(view==='review'){
      for(const w of warnings)card(w.id||w.code,w.message)
      for(const f of findings){
        const box=card(`${f.pillar} · ${f.title}`,f.question)
        box.dataset.finding=f.id
        box.dataset.ordinal=String(findings.indexOf(f))
        add(box,'p',`${f.evidence} ${f.ids.join(', ')}`).className='fine'
        add(box,'p',`Applies when: ${f.appliesWhen}`)
        if(f.operation){
          box.dataset.operation=f.operation
          const inspect=button(box,'Inspect operation',()=>{
            dialog.close()
            locate({operation:f.operation})
            // Keep the inspector's close button focused when opening the mobile overlay.
            if(!$('#inspector').contains(document.activeElement)&&$('#drawing .located'))
              $('#inspectorBody [data-field=interaction]')?.focus()
          },'LocateFixed','inspectOperation')
          add(inspect.querySelector('span'),'code',f.operation)
        }
        explain(box,f)
      }
      if(!findings.length&&!warnings.length)card('No matching review rules','Add service icons for targeted questions. This is not a deployment assessment.')
      return
    }
    for(const s of suggestions){
      const box=card(`${s.create?'Add':'Connect'} ${s.target.title}`,`${s.evidence} ${s.title}.`)
      add(box,'p',`Applies when: ${s.appliesWhen}`)
      explain(box,s)
      add(box,'pre',s.d2)
      learn(box,s.target)
      action(box,'Apply suggestion',async token=>{
        const next=original+'\n'+s.d2+'\n'
        const result=await api('checkDraft',{text:next})
        if(!result.edges.some(e=>e.src===s.src&&e.dst===s.dst))throw Error('The expected connection was not created.')
        apply(next,token)
      })
    }
    for(const n of known.filter(n=>!n.linked)){
      const box=card(`Document ${n.id}`,n.service.title)
      learn(box,n.service)
      action(box,'Attach Learn link',token=>apply(appendRef(original,{node:n.id,title:n.service.title+' · Microsoft Learn',url:n.service.learn},true),token))
    }
    if(!list.children.length)card('No matching additions','Use Services to add a component to this diagram.')
  }
  // Compiled on the local server; pins, ports and other layout metadata never count.
  async function showChanges(token){
    const none='No architecture changes since this file was opened.'
    if(opened===original)return message(none)
    message('Comparing with the opened file…')
    const format=sourceFormat(file),loaded=companion?.file===file?companion:null
    // The selected companion is read against both texts, so the result names the requirements to review again.
    if(!changes||changes.companion!==loaded||changes.selection!==selection||changes.opened!==opened){
      const pending=api('compare',{before:{text:opened,format,spec:loaded?.text,policies:policies()},after:{text:original,format}})
      changes={pending,companion:loaded,selection,opened}
      pending.catch(()=>{if(changes?.pending===pending)changes=null})
    }
    const data=await changes.pending
    if(token!==version)return
    message(data.summary.length?`Architecture changes since this file was opened: ${data.summary.length}`:none)
    for(const line of data.summary)card(line).dataset.change=''
    if(!loaded)return
    if(!data.impact)return card(`${loaded.name} was not read`,'Correct the companion, then select it again in Requirements. No requirement was compared.').dataset.impact='unread'
    const {requirements,targets}=data.impact
    if(!targets.length){
      if(data.summary.length)card('No requirement to review again',`Nothing that ${loaded.name} links to changed.`).dataset.impact='none'
      return
    }
    add(list,'h3',`Requirements to review again (${requirements.length})`)
    for(const hit of targets){
      const box=card(hit.requirements.join(', '),hit.message)
      box.dataset.impact=hit.reason
      add(box,'p',`${describe(hit.target)} · ${hit.reason}`).className='fine'
    }
  }
  const showAlternatives=setupAlternatives({api,cards,list,add,card,action,explain,message})
  async function show(view){
    const token=++version
    shown=view
    workspace.show(view)
    $('#ideaBody').scrollTop=0
    list.replaceChildren()
    search.hidden=view!=='catalog'
    lookup.hidden=view!=='guidance'
    $('#ideaContext').textContent=({review:'Base diagram · Discovery questions, not deployment failures.',
      model:'Declared architecture intent from this .azweave file. Edit in Code or export the model as JSON.',
      decisions:'Decisions recorded in the design.',
      journeys:'Declared paths through named operations.',
      objectives:'Declared latency targets. AzWeave does not measure performance.',
      intent:'Review declared data flows, access, failure behavior and assumptions. These declarations describe the design only.',
      questions:'What is still undecided, as recorded in this .azweave file. Answering, dropping or promoting a question edits Code; Undo reverts it.',
      requirements:'Requirements and their links from a companion JSON file you select, read against this .azweave file. Download the companion after editing. Select the latest JSON again after reopening. Evidence for a requirement verified by observation, and optional dated evidence for one verified by review, comes from a second file you select.',
      suggest:'Optional additions based on service icons. Check the proposed data flow before applying.',
      changes:'What changed in the architecture since this file was opened here. Moving shapes and other layout edits are left out.',
      compare:'Two designs for the same workload, side by side: what differs and which review questions only one of them raises.',
      catalog:'Search services or Bicep resource types, e.g. Microsoft.Web/sites. Versions come from a local snapshot, not your subscription.',
      baseline:'Review this design against its requirements, approve it under a reviewer\'s name and export the record. AzWeave keeps no copy and never changes a baseline file.',
      guidance:'AzWeave design guidance based on Microsoft documentation. Open a source to read the full article online.'})[view]
    message('')
    try{
      if(view==='catalog')return showCatalog()
      if(view==='guidance')return showGuidance()
      // Requirements can precede the design, so an empty file still lists them.
      if(view==='requirements'&&!original.trim())return showRequirements()
      if(!original.trim())return message('Open or create a diagram to see reviews and suggestions.')
      if(view==='changes'){
        await showChanges(token)
        if(token===version)workspace.ready(view,{},null)
        return
      }
      if(view==='compare')return await showAlternatives({file,source:original,companion:companion?.file===file?companion:null,isCurrent:()=>token===version&&dialog.open})
      message('Checking the diagram locally…')
      // Switching tabs or reopening the dialog can happen before a review
      // finishes. Only the active tab draws the shared result. A failed request
      // can be retried and must never clear a newer source's review.
      if(!report){
        const pending=api('review',{text:original})
        report=pending
        pending.catch(()=>{if(report===pending)report=null})
      }
      const data=await report
      if(token!==version)return
      if(['journeys','objectives','intent'].includes(view)&&(file!==current()||original!==source()))
        return message('The design changed. Reopen Review before editing.',true)
      const result=showReview(data,view)
      workspace.ready(view,data,result)
    }catch(e){if(token===version)message(e.message,true)}
  }
  dialog.onclose=()=>{if(!dialog.open)version++}
  function open(view){
    const text=source()
    if(file!==current())drafts.clear()
    if(file!==current()||original!==text)report=changes=null
    original=text
    file=current()
    if(companion?.file!==file)companion=null
    if(evidence?.file!==file)evidence=null
    if(selection?.file!==file)selection=null
    opened=baseline()
    lookup.value=search.value=''
    if(!dialog.open){
      depth=undoDepth(editor.state)
      if(view!=='catalog')dialog.show()
      else dialog.showModal()
    }
    return show(view||(original.trim()?'review':'catalog'))
  }
  return {open,show,selectCompanion,forgetDraft:id=>drafts.delete(id),attachCompanion(name,text){companion={file:current(),name,text}},
  // The companion selected for the open diagram, for an export that lists its requirements.
  companion:()=>companion?.file===current()?companion.text:undefined,
  companionDraft,companionPending,companionNotice,
  clearCompanion(){companion=null},
  companionRequested(text){
    if(companionPending()&&companion.text===text){
      companion.requested=true
      workspace.companionChanged()
      return show('requirements')
    }
  },
  policies,
  // The evidence and the time selected with that companion, for the same export.
  evidence:()=>companion?.file===current()&&evidence?.file===current()&&evidence.name?{evidence:evidence.text,asOf:evidence.asOf||undefined}:{}}
}
