import {setupDelivery} from './preview-delivery.js'
import {setupReviewPreview} from './preview-review.js'
import {isolateHistory} from '@codemirror/commands'
import {isAzWeave,stem} from '../core/formats.mjs'
import {fieldsFor,since} from '../core/azweave.mjs'
import {reviewJourneys} from './studio-journeys.js'
import {reviewObjectives} from './studio-objectives.js'
import {reviewIntent} from './studio-intent.js'
import {setField} from '../core/azweave-edit.mjs'
import {upsertRecord} from '../core/azweave-records.mjs'
import {endpoints} from '../core/traceability.mjs'
import {targetLabel} from '../core/records.mjs'
import {$,add,link,button,input} from './studio-controls.js'
import platformSpec from '../../examples/Orders platform.spec.json'

const labels={review:'Findings',questions:'Questions',decisions:'Decisions',journeys:'Journeys',objectives:'Objectives',changes:'Changes',
  intent:'Intent',suggest:'Suggestions',requirements:'Requirements',baseline:'Handoff',model:'Model',catalog:'Add a service',guidance:'Guidance'}
const reviewTabs=['questions','review','decisions','journeys','objectives','intent','suggest','changes']
const editableViews={journeys:{version:'0.4',kind:'journey',render:reviewJourneys},
  intent:{version:'0.7',render:reviewIntent},
  objectives:{version:'0.5',kind:'objective',render:reviewObjectives}}
const semantic=new Set(['questions','decisions','model','requirements','baseline'])
const quantity=(n,label)=>`${n} ${label}${n===1?'':'s'}`

// The existing review controller owns all analysis, evidence, comparison and
// baseline state. Organize its live controls without copying form state.
export function setupReview(app){
  const {exportDiagram,current,editor,source,intelligence,dialog,notify,openView,page,graph,api,locate,conflicted}=app
  const ideas=$('#ideas'),list=$('#ideaList'),status=$('#ideaStatus')
  const heading=add(ideas.querySelector('.panelHead'),'div','stretch')
  heading.append($('#ideasTitle'))
  const description=add(heading,'p')
  const askButton=button(heading.parentElement,'Add question',()=>ask(),'Plus','primary')
  const close=ideas.querySelector('[data-close]')
  close.title='Back to Design';close.setAttribute('aria-label',close.title)
  heading.parentElement.append(close)
  const top=add($('#ideaBody'),'div','workSummary')
  list.before(top)
  const targets=add($('#ideaBody'),'div','workSummary')
  top.before(targets)
  const index=add($('#ideaBody'),'div','reviewIndex')
  list.before(index)
  const tools=add(ideas,'div','reviewTools')
  $('#ideaBody').before(tools)
  const delivery=setupDelivery({...app,tools,description,ideas,top,list,status,close})
  let selectedId,activeView
  const preview=setupReviewPreview({...app,ideas,list,index,top,targets,tools,description,close,askButton,labels,save,summary,targetName,
    remember:id=>selectedId=id})
  function targetName(on){
    if(!on||!graph())return targetLabel(on)
    const name=id=>graph().nodes.get(id)?.label||id
    if(on.node)return name(on.node)
    return [`${name(on.src)} → ${name(on.dst)}`,on.operation].filter(Boolean).join(' · ')
  }
  function trace(row,{target,status,edge:edgeId},text,open){
    if(preview.handles('requirements')&&(target.node||edgeId))open=()=>preview.inspect({node:target.node,edge:edgeId})
    const {node,edge,question,decision}=target,model=graph()?.model
    const record=question?model?.questions?.find(q=>q.id===question):model?.decisions?.find(d=>d.id===decision)
    const label=record?.text||record?.title||(node||edge?targetName(edge||{node}):text)
    const sub=question||decision?[question?'Question':'Decision',status].filter(Boolean).join(' · '):'Inspect on canvas'
    link(row,label,sub,open,question?'CircleHelp':decision?'ClipboardCheck':'LocateFixed').title=text
  }
  function showView(view){
    if(view!==activeView)ideas.scrollTop=0
    activeView=view
    const review=reviewTabs.includes(view),az=isAzWeave(current())
    const destination=preview.handles(view)?'review':review?'review':view==='baseline'?'handoff':view==='requirements'?'requirements':'design'
    page(destination)
    ideas.dataset.view=view
    $('#ideasTitle').textContent=review?'Review':labels[view]
    description.textContent=stem(current())
    askButton.hidden=!review||!az||!!editableViews[view]
    tools.hidden=!review
    const refocus=tools.contains(document.activeElement)
    tools.replaceChildren()
    if(review)for(const id of reviewTabs){
      if(!az&&semantic.has(id))continue
      if(editableViews[id]&&view!==id&&!since(graph()?.model?.version,editableViews[id].version))continue
      const tab=button(tools,labels[id],()=>{selectedId=null;intelligence.show(id)})
      tab.dataset.reviewTab=id
      tab.setAttribute('aria-pressed',String(view===id))
    }
    if(refocus)tools.querySelector('[aria-pressed=true]')?.focus()
    top.replaceChildren()
    targets.replaceChildren()
    index.replaceChildren()
    $('#ideaBody').classList.remove('masterDetail')
    preview.begin(view)
    delivery.begin(view)
    if(view==='catalog'||view==='guidance')queueMicrotask(()=>$(view==='catalog'?'#findService':'#findGuidance').focus())
  }
  function save(before,next){
    if(conflicted())throw Error('Resolve the save conflict before editing Review.')
    if(before!==source())throw Error('The design changed. Reopen this view to edit it.')
    if(next!==before)editor.dispatch({changes:{from:0,to:before.length,insert:next},annotations:isolateHistory.of('full')})
  }
  // A dialog edits the exact model that produced its choices. A canceled
  // dialog or a late response must never replace a newer editor buffer.
  function editControls(view){
    const before=source(),file=current(),{kind}=editableViews[view]
    const fresh=()=>file===current()&&source()===before&&!conflicted()
    return (panel,remove,read)=>{
      const popup=$('#studioDialog')
      const error=add(panel,'div','error')
      const submit=button(panel,remove?'Confirm removal':'Save '+kind,async()=>{
        const fields=[...panel.querySelectorAll('input,select,button')].filter(el=>el!==cancel&&!el.disabled)
        try{
          if(!fresh())throw Error('Resolve any save conflict and reopen '+labels[view]+' before editing.')
          const request=read()
          for(const field of fields)field.disabled=true
          const {text}=await api(kind,{text:before,...request})
          if(!popup.open||!submit.isConnected)return
          if(!fresh()||typeof text!=='string')throw Error('The design changed. Reopen '+labels[view]+' before editing.')
          save(before,text)
          popup.close()
          await openView(view,remove?null:request.id)
          if(remove)$('#ideaBody .workSummary button')?.focus()
        }catch(e){error.textContent=e.message}
        finally{for(const field of fields)field.disabled=false}
      },null,'primary')
      const cancel=button(panel,'Cancel',()=>popup.close(),null,'outline')
      if(remove)cancel.focus()
    }
  }
  function ask(n){
    const before=source(),{nodes,edges,model}=graph()||{}
    if(!model)return notify('Wait for a valid .azweave preview before adding a question.')
    const panel=dialog('Add question')
    const title=input(panel,'Question'),target=input(panel,'Linked to','','select'),owner=input(panel,'Owner')
    target.add(new Option('Whole diagram',''))
    for(const shape of nodes.values())target.add(new Option(`${shape.label} · ${shape.id}`,shape.id))
    const connection=e=>endpoints(e).join(' -> ')
    const names=new Set(edges.map(connection))
    for(const id of names)target.add(new Option(id,id))
    for(const e of edges)if(e.operation)
      target.add(new Option(`${e.operation} · ${connection(e)}`,`operation:${e.operation}`))
    if(n)target.value=n.operation?`operation:${n.operation}`:n.src?connection(n):n.id
    if(model.version==='0.1')add(panel,'p','','Adding a question upgrades this file to AzWeave 0.2.')
    const error=add(panel,'p','error')
    button(panel,'Add question',()=>{
      try{
        const next=upsertRecord(before,{kind:'question',label:title.value.trim(),
          fields:{on:target.value||undefined,owner:owner.value.trim()||undefined,status:'open'}})
        save(before,next.text)
        $('#studioDialog').close()
        openView('questions',next.id)
      }catch(e){error.textContent=e.message}
    },'Plus','primary')
    title.focus()
  }
  function editGoals(model){
    const before=source(),panel=dialog('Workload requirements')
    const edits=fieldsFor(model.version).goals.map(field=>[field,input(panel,field,model.requirements[field])])
    const error=add(panel,'p','error')
    button(panel,'Save requirements',()=>{
      try{
        let next=before
        for(const [field,el] of edits){
          const value=el.value.trim()||null
          if((model.requirements[field]??null)!==value)next=setField(next,{field,value}).text
        }
        save(before,next)
        $('#studioDialog').close()
        openView('requirements')
      }catch(e){error.textContent=e.message}
    },null,'primary')
  }
  async function summary(){
    const before=source(),file=current(),panel=dialog('Design summary')
    const text=add(panel,'pre','','Generating summary…')
    try{
      const now=new Date(),date=[now.getFullYear(),now.getMonth()+1,now.getDate()].map(n=>String(n).padStart(2,'0')).join('-')
      const result=await api('summary',{name:file,text:before,date,
        spec:intelligence.companion(),policies:intelligence.policies(),...intelligence.evidence()})
      if(!panel.contains(text)||current()!==file||source()!==before)return
      text.textContent=result.markdown
      for(const warning of result.warnings)add(panel,'p','error',warning.message)
      button(panel,'Download Markdown',()=>{
        const a=document.createElement('a')
        a.download=stem(file)+'-summary.md'
        a.href=URL.createObjectURL(new Blob([result.markdown],{type:'text/markdown'}))
        a.click()
        setTimeout(()=>URL.revokeObjectURL(a.href),30000)
        $('#studioDialog').close()
      },'Download','primary')
    }catch(error){text.textContent=error.message}
  }
  function handoff(model,{candidate,exportButton}){
    description.textContent+=` · Prepare a delivery review`
    const ready=add(top,'div','surface'),files=add(top,'div','surface')
    const heading=add(ready,'h3','','Readiness')
    add(heading,'span','stateLabel',candidate.state)
    const coverage=candidate.coverage
    if(coverage?.eligible){
      const bar=add(ready,'progress')
      bar.max=coverage.eligible;bar.value=coverage.traced
      bar.setAttribute('aria-label','Mandatory requirements traced')
      add(ready,'p','',`${coverage.traced} of ${coverage.eligible} agreed mandatory requirements traced. Verification is separate.`)
    }
    add(ready,'p','',status.textContent)
    link(ready,'Requirements & evidence',intelligence.companion()?'Review linked services and targets':'Select a requirements companion',()=>openView('requirements'),'ListChecks')
    link(ready,'Workshop questions',`${(model.questions||[]).filter(q=>q.status==='open').length} open`,()=>openView('questions'),'CircleHelp')
    link(ready,'Decision log',`${(model.decisions||[]).filter(q=>q.status==='agreed').length} agreed`,()=>openView('decisions'),'ClipboardCheck')
    link(ready,'Baseline','Review blockers, evidence and approval',()=>list.querySelector('[data-baseline]')?.scrollIntoView({block:'start'}),'PackageCheck')
    ready.append(exportButton)
    add(files,'h3','','Delivery files')
    add(files,'p','','Preview the customer summary or take a copy of the design.')
    link(files,'Design summary','Preview and download Markdown',summary,'FileText')
    link(files,'Architecture source','AzWeave · .azweave',()=>exportDiagram('azweave'),'FileCode')
    link(files,'Diagram','Vector image · .svg',()=>exportDiagram('svg'),'Network')
    add(files,'p','','Baseline details and implementation handoff tools are below.')
  }
  function requirements(model,result){
    const box=add(top,'div','surface')
    add(box,'h3','','Workload targets')
    const fields=Object.entries(model.requirements)
    for(const [field,value] of fields)add(box,'p','',`${field}: ${value}`)
    if(!fields.length)add(box,'p','','No targets declared in the source.')
    button(box,'Edit targets',()=>editGoals(model),'Pencil','textButton')
    if(since(model.version,'0.5'))link(box,'Latency objectives',quantity(model.objectives?.length||0,'scoped target'),()=>openView('objectives'),'ListChecks')
    const companion=list.firstElementChild
    if(!companion)return
    companion.classList.add('surface')
    top.append(companion)
    if(!intelligence.companion()&&platformSpec.blockingQuestions.every(id=>model.questions?.some(q=>q.id===id))&&
        model.connections.some(c=>c.src==='platform.api'&&c.dst==='platform.db')){
      button(companion,'Use Orders example',()=>intelligence.selectCompanion('Orders platform.spec.json',JSON.stringify(platformSpec)),'ListChecks')
    }
    if(!result||result.spec?.diagnostics.length||(!preview.handles('requirements')&&result.diagnostics.length))return
    const rows=[...list.querySelectorAll('[data-requirement]')]
    if(!rows.length)return
    description.textContent+=` · ${quantity(rows.length,'requirement')} · Review readiness: ${result.readiness.status}`
    for(const h of list.querySelectorAll(':scope > h3'))h.remove()
    const menu=add(targets,'div','reviewIndex'),detail=add(targets,'div','requirementDetail')
    const select=(card,scroll=true)=>{
      for(const [i,row] of rows.entries()){
        row.hidden=row!==card
        menu.children[i].setAttribute('aria-pressed',String(row===card))
      }
      if(scroll&&matchMedia('(max-width:959px)').matches)card.scrollIntoView({block:'nearest'})
    }
    for(const row of rows){
      const {status,verification}=row.dataset
      const state=verification==='not-checked'?'Review needed':verification.replaceAll('-',' ')
      const item=link(menu,row.querySelector('h3').textContent,`${status} · ${state}`,()=>select(row),verification==='satisfied'?'CheckCircle2':'CircleHelp')
      item.setAttribute('aria-pressed',String(row===rows[0]))
      item.dataset.requirementId=row.dataset.requirement
      const badge=add(row,'span','stateLabel',state)
      row.prepend(badge)
      row.hidden=row!==rows[0]
      row.classList.add('surface')
      detail.append(row)
    }
    if(preview.handles('requirements'))select(rows.find(row=>row.dataset.requirement===selectedId)||rows[0],!!selectedId)
  }
  function detail(view,model){
    const cards=[...list.children].filter(el=>el.tagName==='DIV')
    if(!cards.length)return
    $('#ideaBody').classList.add('masterDetail')
    for(const h of list.querySelectorAll(':scope > h3'))h.hidden=true
    // Tracking a finding refreshes Review. Keep the same operation selected
    // even when several calls on the same route triggered this rule.
    const key=({dataset:d})=>d.question||d.decision||(d.operation&&d.finding+'@'+d.operation)
    function select(card,scroll=false){
      for(const [i,el] of cards.entries()){
        el.hidden=el!==card
        index.children[i].setAttribute('aria-pressed',String(el===card))
      }
      selectedId=key(card)
      if(scroll&&matchMedia('(max-width:959px)').matches)card.scrollIntoView({block:'nearest'})
    }
    for(const card of cards){
      const q=model?.questions?.find(q=>q.id===card.dataset.question)
      const r=q||model?.decisions?.find(r=>r.id===card.dataset.decision)
      const title=card.querySelector('b')?.textContent||labels[view]
      const sub=r?[targetName(r.on),r.owner,r.status].filter(Boolean).join(' · '):card.querySelector('p')?.textContent
      link(index,title,sub,()=>select(card,true),q?.status==='open'?'CircleHelp':r?'CheckCircle2':'ClipboardCheck')
      if(!r)continue
      const badge=add(card,'span','stateLabel',q?.status==='open'?'Open question':r.status||'Recorded')
      card.prepend(badge)
      const target=card.querySelector('button')
      if(r.on&&target){
        const locate=link(card,targetName(r.on),'Inspect on canvas',target.onclick,'LocateFixed')
        locate.classList.add('locateTarget')
        locate.title=targetLabel(r.on)
        target.replaceWith(locate)
      }
      if(q?.decision)link(card,'Linked decision',q.decision,()=>openView('decisions',q.decision),'ClipboardCheck')
    }
    const selected=selectedId&&cards.find(c=>key(c)===selectedId)
    select(selected||cards[0])
    if(selected&&view==='decisions')index.querySelector('[aria-pressed=true]')?.focus()
  }
  function viewReady(view,data,result){
    const {model,findings}=data
    if(view!==activeView)return
    if(view==='baseline')return document.body.classList.contains('v2')?delivery.show(data,result):handoff(model,result)
    if(preview.handles(view)){
      if(view==='requirements')requirements(model,result)
      if(preview.ready(view,data,result,selectedId))return
    }
    if(view==='requirements')return requirements(model,result)
    if(editableViews[view])return editableViews[view].render({model,list,top,dialog,openView,locate,selectedId,companion:result,
      controls:editableViews[view].kind&&editControls(view),save,source,current,conflicted,graph})
    if(!reviewTabs.includes(view))return
    const questions=(model?.questions||[]).filter(q=>q.status==='open'),decisions=model?.decisions||[]
    if(model)description.textContent=`${stem(current())} · ${quantity(questions.length,'open question')} · ${quantity(decisions.filter(r=>r.status==='agreed').length,'agreed decision')}`
    for(const [id,n] of Object.entries({questions:questions.length,decisions:decisions.length,review:findings.length})){
      const tab=tools.querySelector(`[data-review-tab="${id}"]`)
      if(n&&tab)add(tab,'b','counter',n)
    }
    detail(view,model)
  }
  return {ask,showView,viewReady,summary,trace,snapshot:()=>({view:activeView,id:selectedId}),context:preview.context,open(view,id){
    selectedId=preview.enter(view,id)
    return intelligence.open(view)
  }}
}
