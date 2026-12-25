import {add,button,input,submitOnEnter,$} from './studio-controls.js'
import {upsertRecord} from '../core/azweave-records.mjs'
import {findingTarget} from '../core/records.mjs'
import {endpoints,trace,targetKey as linkKey} from '../core/traceability.mjs'
import {decisionDraft} from '../core/workshop.mjs'
import {parseSpec,kinds,priorities,statuses} from '../core/architecture-spec.mjs'
import {stem} from '../core/formats.mjs'

const options=(panel,name,values,initial)=>{
  const select=input(panel,name,'','select')
  for(const [value,label] of values)select.add(new Option(label,value))
  select.value=initial??''
  if(select.selectedIndex===-1)select.add(new Option(initial,initial,true,true))
  return select
}
const enumInput=(panel,name,values,initial)=>options(panel,name,values.map(v=>[v,v[0].toUpperCase()+v.slice(1)]),initial)
const targetKey=on=>on?.operation?'operation:'+on.operation:on?.node||(on?.src?on.src+' -> '+on.dst:'')
const clean=s=>s?.split('\n')[0].slice(0,70)
function connections(data){
  const labels=new Map(data.nodes.map(n=>[n.id,clean(n.label)||n.id]))
  const edges=new Map()
  return data.flows.map(flow=>{
    const [src,dst]=endpoints(flow)
    const value=src+' -> '+dst,index=edges.get(value)||0
    edges.set(value,index+1)
    return {src,dst,index,value,label:labels.get(src)+' → '+labels.get(dst)+(flow.label?' · '+flow.label:'')}
  })
}
function destinations(data){
  return [['','Whole diagram'],...data.nodes.map(n=>[n.id,(clean(n.label)||n.id)+' · '+n.id]),
    ...new Map(connections(data).map(e=>[e.value,e.value])),
    ...data.model.connections.filter(c=>c.operation).map(c=>['operation:'+c.operation,c.operation+' · '+c.src+' → '+c.dst])]
}
export function reviewForms({dialog,current,source,conflicted,save,intelligence,openView,notify,remember}){
  function form(title){
    const host=dialog(title),popup=$('#studioDialog')
    const panel=add(host,'div','reviewForm')
    const text=source(),name=current()
    const finish=(label,run)=>{
      const error=add(panel,'p','error')
      const actions=add(panel,'div','reviewActions')
      button(actions,'Cancel',()=>popup.close(),null,'outline')
      submitOnEnter(panel,button(actions,label,()=>{
        try{
          if(conflicted()||current()!==name||source()!==text)throw Error('The diagram changed. Reopen Review before editing.')
          const done=run(text)
          popup.close()
          done?.()
        }catch(e){error.textContent=e.message}
      },null,'primary'))
      panel.querySelector('input,textarea')?.focus()
    }
    return {panel,finish}
  }
  function record(data,kind,{existing,question,finding,scope}={}){
    const decision=kind==='decision'
    const draft=question&&decisionDraft(question,question.answer)
    const {panel,finish}=form((existing?'Edit ':finding&&!decision?'Track ':'Add ')+kind)
    const name=input(panel,decision?'Decision title':'Question',existing?.title||existing?.text||finding?.[decision?'title':'question']||draft?.title||'')
    const target=options(panel,'Linked to',destinations(data),finding?findingTarget(finding,data.flows)||'':targetKey(existing?.on||question?.on||scope))
    const defaultOwner=data.model.services.find(s=>s.id===target.value.split(' -> ')[0])?.owner
    const owner=input(panel,'Owner',existing?existing.owner||'':question?.owner??defaultOwner??'')
    const date=input(panel,decision?'Decision date':'Due date',existing?.[decision?'date':'due']||'')
    date.type='date'
    let state,why,confirm
    if(decision){
      state=enumInput(panel,'Status',['proposed','agreed','rejected','superseded'],existing?.status||'proposed')
      why=input(panel,'Rationale',existing?.rationale||draft?.rationale||'','textarea')
      const row=add(panel,'label','reviewConfirm')
      confirm=add(row,'input');confirm.type='checkbox'
      add(row,'span','','Participants explicitly agreed to this decision.')
      state.onchange=()=>{row.hidden=state.value!=='agreed';confirm.checked=false}
      state.onchange()
      if(question)add(panel,'p','','This creates a linked decision. The saved answer is kept separately.')
    }
    if(data.model.version==='0.1')add(panel,'p','','Saving a record upgrades this design to AzWeave 0.2.')
    finish(existing?'Save changes':decision?'Save decision':'Add question',text=>{
      if(state?.value==='agreed'&&!confirm.checked)throw Error('Confirm agreement or save this as a proposal.')
      const optional=v=>v.trim()||(existing?null:undefined)
      const fields={owner:optional(owner.value),on:optional(target.value),rule:finding?.id??question?.rule}
      if(decision)Object.assign(fields,{date:optional(date.value),status:state.value,rationale:optional(why.value)})
      else Object.assign(fields,{due:optional(date.value),status:existing?undefined:'open'})
      const made=upsertRecord(text,{kind,id:existing?.id,base:finding?.id||question?.id,label:name.value,fields})
      const next=question?upsertRecord(made.text,{kind:'question',id:question.id,fields:{decision:made.id}}).text:made.text
      save(text,next)
      return ()=>openView(kind+'s',made.id)
    })
  }
  function confirmAnswer(data,q,value){
    const answer=value.trim()
    if(!answer)return notify('Enter an answer first.')
    const {panel,finish}=form('Confirm a separate decision')
    add(panel,'p','',q.text)
    const draft=decisionDraft(q,answer)
    const title=input(panel,'Decision title',draft.title)
    const why=input(panel,'Rationale',draft.rationale,'textarea')
    const row=add(panel,'label','reviewConfirm')
    const agreed=add(row,'input');agreed.type='checkbox'
    add(row,'span','','Participants explicitly agreed to this decision.')
    finish('Confirm decision',text=>{
      if(!agreed.checked)throw Error('Confirm agreement or cancel and save only the answer.')
      const d=upsertRecord(text,{kind:'decision',label:title.value,base:q.id,fields:{
        status:'agreed',owner:q.owner,on:q.on,rule:q.rule,rationale:why.value.trim()||undefined}})
      const updated=upsertRecord(d.text,{kind:'question',id:q.id,fields:{status:'answered',answer,decision:d.id}})
      save(text,updated.text)
      intelligence.forgetDraft(q.id)
      return ()=>openView('decisions',d.id)
    })
  }
  function requirement(data,id,scope){
    const original=intelligence.companion()
    const spec=original?JSON.parse(original):{schemaVersion:1,requirements:[],links:[]}
    const previous=spec.requirements.find(r=>r.id===id)
    if(id&&!previous)return notify('This requirement comes from a policy pack. Edit the pack separately.')
    const {panel,finish}=form(previous?'Edit requirement':'Add requirement')
    const name=input(panel,'Statement',previous?.statement||'','textarea')
    const kind=enumInput(panel,'Kind',kinds,previous?.kind||'functional')
    const priority=enumInput(panel,'Priority',priorities,previous?.priority||'mandatory')
    const status=enumInput(panel,'Status',statuses,previous?.status||'proposed')
    const owner=input(panel,'Owner',previous?.owner||'')
    const acceptance=input(panel,'Acceptance criteria',previous?.acceptance||'','textarea')
    const choices=add(panel,'details','reviewChoices')
    add(choices,'summary','','Links to this design')
    const linked=new Map(),rows=[]
    for(const l of spec.links||[])if(id&&l.requirement===id)linked.set(linkKey(l.target),l.target)
    const choice=(label,target,selected=false)=>{
      const key=linkKey(target)
      const row=add(choices,'label','reviewConfirm')
      const check=add(row,'input');check.type='checkbox';check.checked=linked.has(key)||selected
      add(row,'span','',label);rows.push({target,check});linked.delete(key)
    }
    for(const n of data.nodes)choice((clean(n.label)||n.id)+' · '+n.id,{node:n.id},scope?.node===n.id)
    for(const {src,dst,index,label} of connections(data))choice(label+' ['+index+']',{edge:{src,dst,index}},scope?.src===src&&scope?.dst===dst&&scope?.index===index)
    for(const q of data.model.questions||[])choice('Question · '+q.text,{question:q.id})
    for(const d of data.model.decisions||[])choice('Decision · '+d.title,{decision:d.id})
    for(const target of [...linked.values()])choice(JSON.stringify(target),target)
    add(panel,'p','','This updates a working copy. Download the companion to keep it after switching diagrams or refreshing.')
    finish('Apply to companion',()=>{
      if(original!==intelligence.companion())throw Error('The companion changed. Reopen the form.')
      if(!name.value.trim())throw Error('Enter a requirement statement.')
      const base=name.value.toLowerCase().match(/[a-z0-9]+/g)?.join('-').slice(0,40).replace(/-$/,'')||'requirement'
      let key=id||base
      if(!id)for(let n=2;spec.requirements.some(r=>r.id===key);n++)key=base+'-'+n
      const item={...previous,id:key,statement:name.value.trim(),kind:kind.value,priority:priority.value,status:status.value}
      if(!previous)item.verification='review'
      for(const [k,el] of Object.entries({owner,acceptance})){
        if(el.value.trim())item[k]=el.value.trim()
        else delete item[k]
      }
      const draft={...spec,requirements:previous?spec.requirements.map(r=>r.id===key?item:r):[...spec.requirements,item],
        links:[...(spec.links||[]).filter(l=>l.requirement!==key),...rows.filter(r=>r.check.checked).map(({target})=>({requirement:key,target}))]}
      const text=JSON.stringify(draft,null,2)+'\n',parsed=parseSpec(text,data.model)
      const errors=parsed.diagnostics.length?parsed.diagnostics:trace(parsed,{shapes:data.nodes,edges:data.flows},data.model).diagnostics
      if(errors.length)throw Error(errors[0].message)
      remember(key)
      return ()=>intelligence.selectCompanion(stem(current())+'.spec.json',text,true)
    })
  }
  return {record,confirmAnswer,requirement}
}
