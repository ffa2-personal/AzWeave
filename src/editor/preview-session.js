import {decisionDraft} from '../core/workshop.mjs'
import {add,button,input,tool} from './studio-controls.js'
import {upsertRecord} from '../core/azweave-records.mjs'
import {stem} from '../core/formats.mjs'

export function sessionTools({current,dialog,top,stage,side,view,panel,next,nav,go,commit,active,get,route}){
  const name=add(top,'strong','studioControl sessionName')
  top.firstChild.after(name)
  const dock=add(stage,'div','studioControl sessionZoom')
  const note=add(dock,'span','','Select a component to inspect it')
  let zoom=1,step=0,origin,values=new Map()
  function scale(n){
    zoom=Math.min(3,Math.max(1,n))
    const svg=view.firstElementChild
    if(svg)svg.style.width=svg.style.height=zoom*100+'%'
    reset.querySelector('span').textContent=zoom===1?'Fit':Math.round(zoom*100)+'%'
    if(zoom===1)view.scrollTo(0,0)
  }
  tool(dock,'Zoom out',()=>scale(zoom-.25),'Minus')
  const reset=button(dock,'Fit',()=>scale(1))
  tool(dock,'Zoom in',()=>scale(zoom+.25),'Plus')
  const actions=add(top,'div','studioControl sessionLinks')
  const jump=(label,dest,icon)=>button(actions,label,()=>{
    if(!active()||!canLeave())return
    origin=current()
    dialog.close()
    route(dest)
  },icon,'outline')
  jump('Review','review','ClipboardCheck')
  jump('Present','present','Play')
  const titles=['Set the outcome','Explore the design','Discuss questions','Workshop recap']
  const steps=['Outcome','Design','Discussion','Recap']
  const nextLabels=['Explore design','Discuss questions','View recap']
  const canLeave=()=>!active()||!panel.querySelector('[data-dirty]')||confirm('Discard unapplied changes in this step?')
  panel.addEventListener('input',e=>{
    if(e.target.matches('input,textarea')&&!e.target.closest('.discussionReply'))e.target.dataset.dirty='true'
  })
  function render(i,heading){
    step=i
    name.textContent=stem(current())
    heading.textContent=titles[i]
    note.textContent=i===1?'Select a component or connection':'Select a component to inspect it'
    next.querySelector('span').textContent=nextLabels[i]||'Next'
    for(const [j,tab] of [...nav.children].entries()){
      tab.dataset.number=j+1
      tab.setAttribute('aria-label',steps[j])
      tab.querySelector('span').textContent=steps[j]
    }
    top.querySelector('.exitSession span').textContent='Back to Design'
    scale(zoom)
  }
  function resetDrafts(){
    origin=null
    values.clear()
  }
  function start(){
    const resume=origin===current()
    origin=null
    if(!resume){zoom=1;step=0}
    return {resume,step}
  }
  function remember(){origin=current()}
  function ask(model,ids){
    const area=add(panel,'details','sessionAsk')
    add(area,'summary','','+ Add a question')
    const text=input(area,'Question','','textarea')
    const owner=input(area,'Owner'),due=input(area,'Due date');due.type='date'
    const target=input(area,'Linked to','','select')
    target.add(new Option('Whole diagram',''))
    for(const n of view.querySelectorAll('g.node[data-id]'))target.add(new Option(n.dataset.id,n.dataset.id))
    for(const c of model.connections){
      const key=c.operation?'operation:'+c.operation:c.src+' -> '+c.dst
      if(![...target.options].some(o=>o.value===key))target.add(new Option(key,key))
    }
    if(ids?.length)target.value=ids.join(' -> ')
    if(target.selectedIndex<0)target.selectedIndex=0
    button(area,'Save question',()=>commit(()=>{
      const made=upsertRecord(get(),{kind:'question',label:text.value,fields:{status:'open',on:target.value||undefined,owner:owner.value.trim()||undefined,due:due.value||undefined}})
      focus('q-'+made.id)
      return made.text
    }),null,'primary')
  }
  let focus
  function discuss(model,cards,card,setFocus,topic){
    focus=setFocus
    const n=cards.filter(c=>c.q).length
    const row=add(panel,'div','agendaSwitch')
    for(const [title,question] of [['Open questions · '+n,true],['Findings · '+(cards.length-n),false]]){
      const subset=cards.filter(c=>!!c.q===question)
      const b=button(row,title,()=>{if(canLeave()){focus(subset[0].key);go(2,true)}})
      b.disabled=!subset.length
      b.setAttribute('aria-pressed',String(!!card&&!!card.q===question))
    }
    if(!card)add(panel,'p','','No remaining items in this discussion.')
    // Only “Ask about this” supplies an intentional target. A finding can be active by default.
    ask(model,topic)
    if(topic){const area=panel.querySelector('.sessionAsk');area.open=true;area.querySelector('textarea').focus()}
  }
  // Same tab and question only. Never put an unsubmitted answer in storage.
  function bindReply(card,field){
    const q=card.q
    const draft=values.get(card.key)
    if(draft?.question===q.text&&draft.previous===q.answer)field.value=draft.answer
    field.oninput=()=>values.set(card.key,{question:q.text,previous:q.answer,answer:field.value})
  }
  function reply(card,field,actions,save){
    const q=card.q
    field.parentElement.classList.add('discussionReply')
    const detail=add(panel,'p','sessionOwner',[q.owner,q.due&&'Due '+q.due].filter(Boolean).join(' · '))
    field.parentElement.before(detail)
    const submit=button(actions,'Save answer',()=>{if(canLeave())save(false)},null,'primary')
    if(!q.decision){
      const confirm=add(panel,'section','sessionAgreement')
      confirm.hidden=true
      const initiate=button(actions,'Record decision',()=>{
        confirm.hidden=false
        confirm.scrollIntoView({block:'nearest'})
        title.focus()
      },null,'outline')
      add(confirm,'strong','','Record an agreed decision')
      const title=input(confirm,'Decision title','')
      const why=input(confirm,'Rationale','','textarea')
      const check=add(confirm,'label')
      const box=add(check,'input');box.type='checkbox'
      add(check,'span','','Participants explicitly agreed.')
      const ok=button(confirm,'Confirm decision',()=>{if(box.checked)save(true,title.value,why.value)},null,'primary')
      ok.disabled=true
      box.onchange=()=>ok.disabled=!box.checked
      button(confirm,'Cancel',()=>{confirm.hidden=true;box.checked=false;ok.disabled=true;confirm.querySelectorAll('[data-dirty]').forEach(el=>delete el.dataset.dirty);initiate.focus()})
      const update=()=>{
        submit.disabled=initiate.disabled=!field.value.trim()
        const draft=decisionDraft(q,field.value)
        title.value=draft.title;why.value=draft.rationale
        box.checked=false;ok.disabled=true
      }
      update();field.addEventListener('input',update)
      for(const el of [title,why])el.oninput=()=>{box.checked=false;ok.disabled=true}
    }
    add(panel,'p','sessionHint','Saving an answer keeps agreement separate. Unsubmitted answers stay in this session.')
    return submit
  }
  function answer(card,value,decision,title,rationale){
    const q=card.q,answer=value.trim()
    if(!answer)throw Error('Enter an answer.')
    const fields={answer,status:'answered'}
    let text=get()
    if(decision){
      const made=upsertRecord(text,{kind:'decision',label:title,base:q.id,fields:{status:'agreed',owner:q.owner,on:q.on,rule:q.rule,rationale:rationale.trim()||undefined}})
      fields.decision=made.id;text=made.text
    }
    const updated=upsertRecord(text,{kind:'question',id:q.id,fields}).text
    values.delete(card.key)
    return updated
  }
  function recap({questions=[],decisions=[]}){
    // Designs can reach the end of discovery before either collection exists.
    const open=questions.filter(q=>q.status==='open')
    const counts=add(panel,'div','sessionCounts')
    for(const [label,items] of [['Answered',questions.filter(q=>q.status==='answered')],['Open',open],['Agreed',decisions.filter(d=>d.status==='agreed')]]){
      const b=button(counts,label,()=>{if(label==='Open')go(2);else{remember();dialog.close();route(label==='Agreed'?'decisions':'answered')}})
      b.prepend(add(b,'strong','',items.length))
    }
    for(const q of open)add(panel,'p','sessionPending',q.text+' · '+(q.owner||'Unassigned')+(q.due?' · '+q.due:''))
    add(panel,'h3','','Shareable summary')
  }
  return {start,reset:resetDrafts,render,discuss,bindReply,forget:card=>values.delete(card.key),reply,answer,recap,canLeave,remember}
}
