import {classifications,operationId,intentFields} from '../core/azweave.mjs'
import {describeIntent,editIntent} from '../core/intent.mjs'
import {$,add,button,input,link} from './studio-controls.js'

const names={asset:'asset',operation:'access',failure:'failure behavior',assumption:'assumption'}
const permissions=['principal','action','scope']

function invalid(field,message){
  throw Object.assign(Error(message),{field})
}

function select(parent,label,options,value,empty='Choose…'){
  const el=input(parent,label,'','select')
  el.add(new Option(empty,''))
  for(const option of options){
    const [id,text]=Array.isArray(option)?option:[option,option]
    el.add(new Option(text,id))
  }
  el.value=value??''
  return el
}

function editFields(form,fields,kind,item,model,report){
  const decisions=[]
  const services=model.services.map(s=>s.id)
  const assets=report.assets.map(a=>[a.id,a.title+' · '+a.id])
  if(kind==='asset'||kind==='assumption'){
    fields.id=input(form,kind==='asset'?'Asset ID':'Assumption ID',item?.id)
    fields.id.readOnly=!!item
    fields.id.maxLength=64
    fields.title=input(form,'Title',item?.title)
  }else add(form,'code','',item.id??item.operation)
  if(kind==='asset'){
    fields.classification=select(form,'Classification',classifications,item?.classification)
    fields.retention=input(form,'Retention (days)',item?.retention?.slice(0,-1))
    fields.retention.inputMode='numeric'
    fields.retention.placeholder='1–36500'
  }else if(kind==='operation'){
    fields.reads=select(form,'Reads',assets,item.reads,'Unknown')
    fields.writes=select(form,'Writes',assets,item.writes,'Unknown')
    add(form,'p','','Set all three permission fields or leave all three empty.')
    fields.principal=select(form,'Principal',services,item.principal,'Unknown')
    fields.action=input(form,'Action',item.action)
    fields.action.placeholder='insert'
    fields.scope=select(form,'Scope',services,item.scope,'Unknown')
  }else if(kind==='failure'){
    fields['failure-point']=select(form,'Failure point',[...new Set(item.steps)],item['failure-point'])
    const behavior=fields['on-failure']=select(form,'On failure',['stop','degrade'],item['on-failure'])
    const others=report.journeys.filter(j=>j.id!==item.id).map(j=>[j.id,j.title+' · '+j.id])
    const fallback=fields.fallback=select(form,'Fallback journey',others,item.fallback,'Unspecified')
    behavior.onchange=()=>{fallback.disabled=behavior.value!=='degrade'}
    behavior.onchange()
  }else{
    fields.owner=input(form,'Owner',item?.owner)
    fields.due=input(form,'Due date',item?.due)
    fields.due.type='date'
    fields.status=select(form,'Status',['pending','confirmed','rejected'],item?.status??'pending')
    if(model.decisions?.length){
      const group=add(form,'fieldset')
      add(group,'legend','','Dependent decisions')
      for(const decision of model.decisions){
        const label=add(group,'label','checkRow')
        const check=add(label,'input')
        check.type='checkbox'
        check.value=decision.id
        check.checked=item?.decisions.includes(decision.id)??false
        decisions.push(check)
        add(label,'span','',decision.title+' · '+decision.id)
      }
    }
  }
  return ()=>{
    const change={kind,id:item?.id??item?.operation}
    for(const [key,el] of Object.entries(fields))if(!el.disabled&&el.value.trim())change[key]=el.value.trim()
    if(fields.id){
      if(!operationId.test(change.id||'')||change.id==='null')invalid('id','Start with a lowercase letter. Use lowercase letters, digits and hyphens.')
      const items=kind==='asset'?report.assets:report.assumptions
      if(!item&&items.some(i=>i.id===change.id))invalid('id','That ID is already in use. Choose another or edit the existing '+kind+'.')
      if(!change.title)invalid('title','Enter a title.')
    }
    if(kind==='asset'){
      if(!change.classification)invalid('classification','Choose a classification.')
      if(change.retention){
        if(!/^[1-9]\d*$/.test(change.retention)||Number(change.retention)>36500)
          invalid('retention','Enter 1 to 36500 whole days or leave retention empty.')
        change.retention+='d'
      }
    }
    if(kind==='operation'&&permissions.some(k=>change[k])){
      for(const key of permissions)if(!change[key])invalid(key,'Complete the '+key+' or clear all three permission fields.')
      if(!operationId.test(change.action)||change.action==='null')invalid('action','Use a lowercase action such as insert.')
    }
    if(kind==='failure'){
      if(!change['failure-point'])invalid('failure-point','Choose an operation in this journey.')
      if(!change['on-failure'])invalid('on-failure','Choose stop or degrade.')
    }
    if(kind==='assumption'){
      if(!change.status)invalid('status','Choose a review status.')
      change.decisions=decisions.filter(box=>box.checked).map(box=>box.value)
    }
    return change
  }
}

export function reviewIntent({model,list,dialog,openView,locate,selectedId,save,source,current,conflicted,graph}){
  const before=source(),file=current()
  const report=describeIntent(model)
  const sections={}
  function section(kind,title,description){
    const panel=add(list,'section','surface intentReview')
    panel.dataset.intent=kind
    add(panel,'h3','',title)
    add(panel,'p','',description)
    if(kind==='asset'||kind==='assumption'){
      const create=button(panel,'New '+names[kind],()=>edit(kind),'Plus')
      if(selectedId?.kind===kind&&!selectedId.id)create.focus()
    }
    sections[kind]=add(panel,'div','intentRows')
    return panel
  }
  section('asset','Data assets','Use synthetic names and omit payloads. Only declared reads and writes appear here.')
  section('operation','Operation access','Choose assets and permissions for named calls. A permission describes requested access. It grants no roles.')
  const failures=section('failure','Journey failures','Explore a failed operation across journeys. A fallback still needs testing.')
  const failed=select(failures,'Failed operation',report.operations.map(o=>o.operation),selectedId?.failedOperation,'Each declared failure point')
  failures.append(sections.failure)
  const assumptions=section('assumption','Assumptions','Set a review date to check pending assumptions. Linked decisions keep their current status.')
  const date=input(assumptions,'Review date',selectedId?.asOf)
  date.type='date'
  date.max='9999-12-31'
  const dateError=add(assumptions,'p','error')
  dateError.id='reviewDateError'
  date.setAttribute('aria-describedby',dateError.id)
  assumptions.append(sections.assumption)

  function row(kind,item,canRemove=true){
    const id=item.id??item.operation
    const card=add(sections[kind],'article')
    card.dataset.id=id
    card.setAttribute('aria-label',id)
    if(item.title)add(card,'b','',item.title)
    add(card,'code','',id)
    const details=add(card,'div')
    const update=button(card,'Edit '+names[kind],()=>edit(kind,item),'Pencil')
    if(canRemove)button(card,'Remove '+names[kind],()=>edit(kind,item,true),'Trash2')
    if(selectedId?.kind===kind&&selectedId.id===id)update.focus()
    return details
  }
  for(const asset of report.assets){
    const details=row('asset',asset)
    add(details,'p','',asset.classification+' · Retention '+(asset.retention||'unspecified'))
    for(const key of ['reads','writes']){
      for(const operation of asset[key])link(details,operation,key==='reads'?'Reads this asset':'Writes this asset',()=>locate({operation}),'LocateFixed')
    }
    if(!asset.reads.length&&!asset.writes.length)add(details,'p','','No declared reads or writes.')
  }
  if(!report.operations.length)add(sections.operation,'p','','Set an Operation ID on a directed connection in Design first.')
  for(const call of report.operations){
    const details=row('operation',call,intentFields.some(key=>call[key]))
    link(details,call.src+' → '+call.dst,'Inspect on canvas',()=>locate({operation:call.operation}),'LocateFixed')
    add(details,'p','','Reads · '+(call.reads||'unknown')+' · Writes · '+(call.writes||'unknown'))
    add(details,'p','',call.principal?'Principal · '+call.principal+' · Action · '+call.action+' · Scope · '+call.scope:'Permission unknown')
  }
  function refresh(){
    const valid=date.validity.valid
    date.setAttribute('aria-invalid',String(!valid))
    dateError.hidden=valid
    dateError.textContent=valid?'':'Choose a valid review date with a four-digit year.'
    const result=describeIntent(model,{failedOperation:failed.value||undefined,asOf:valid&&date.value||undefined})
    sections.failure.replaceChildren()
    if(!result.journeys.length)link(sections.failure,'Add a journey','Define an ordered path first',()=>openView('journeys'),'ListChecks')
    for(const journey of result.journeys){
      const details=row('failure',journey,!!journey['failure-point'])
      const point=journey['failure-point']
      add(details,'p','',point?'If '+point+' fails · '+journey['on-failure']+(journey.fallback?' via '+journey.fallback:''):'No declared failure behavior.')
      if(failed.value)add(details,'p','',failed.value+' unavailable · '+journey.outcome+(journey.activeFallback?' via '+journey.activeFallback:''))
      link(details,'Review steps',journey.id,()=>openView('journeys',journey.id),'ListChecks')
      if(journey.fallback)link(details,'Review fallback',journey.fallback,()=>openView('journeys',journey.fallback),'ListChecks')
    }
    sections.assumption.replaceChildren()
    for(const assumption of result.assumptions){
      const details=row('assumption',assumption)
      add(details,'p','',[assumption.status,assumption.owner,assumption.due&&'Due '+assumption.due].filter(Boolean).join(' · '))
      if(assumption.overdue)add(details,'b','','Overdue on '+date.value)
      for(const {id,title,status} of assumption.affectedDecisions){
        link(details,title,['Affected decision',id,status].filter(Boolean).join(' · '),
          ()=>openView('decisions',id),'ClipboardCheck')
      }
    }
  }
  refresh()
  // The filters are a local scenario only. Never write them into the design.
  selectedId=null
  failed.onchange=date.onchange=refresh

  function edit(kind,item,remove=false){
    const title=names[kind],id=item?.id??item?.operation
    const panel=dialog((remove?'Remove ':item?'Edit ':'New ')+title)
    const form=add(panel,'form','intentForm')
    const fields={}
    let read
    if(remove){
      add(form,'p','','Remove '+title+' for “'+id+'” from the design?')
      read=()=>({kind,id,remove:true})
    }else{
      read=editFields(form,fields,kind,item,model,report)
    }
    const error=add(form,'div','error')
    error.id='intentError'
    const submit=button(form,remove?'Confirm removal':'Save '+title,null,null,'primary')
    submit.type='submit'
    const cancel=button(form,'Cancel',()=>$('#studioDialog').close(),null,'outline')
    form.onsubmit=e=>{
      e.preventDefault()
      for(const el of Object.values(fields)){
        el.removeAttribute('aria-invalid')
        el.removeAttribute('aria-describedby')
      }
      try{
        if(current()!==file||source()!==before||conflicted())throw Error('The design changed. Resolve any save conflict and reopen Intent.')
        const change=read()
        const {text}=editIntent(before,change,graph())
        save(before,text)
        $('#studioDialog').close()
        openView('intent',{kind,id:remove&&['asset','assumption'].includes(kind)?null:change.id,
          asOf:date.value,failedOperation:failed.value})
      }catch(err){
        error.textContent=err.message
        const words=err.message.toLowerCase().split(/[^a-z-]+/)
        const field=fields[err.field]??Object.entries(fields).find(([key])=>words.includes(key))?.[1]
        if(field&&!field.disabled&&!field.readOnly){
          field.parentElement.after(error)
          field.setAttribute('aria-invalid','true')
          field.setAttribute('aria-describedby',error.id)
          field.focus()
        }else{
          submit.before(error)
          error.scrollIntoView({block:'nearest'})
        }
      }
    }
    ;(remove?cancel:form.querySelector('input:not([readonly]),select')).focus()
  }
}
