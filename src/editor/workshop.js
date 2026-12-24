import {sessionTools,previewSession} from './preview-session.js'
import {isolateHistory,undo,redo} from '@codemirror/commands'
import {goals,since} from '../core/azweave.mjs'
import {outcome,editOutcome,editFields,trackFinding,answerQuestion,edgeSelection} from '../core/workshop.mjs'
import {services} from '../intelligence/services.mjs'
import {d2Icon} from '../core/azure.js'
import {$,add,button,input} from './studio-controls.js'

const hints=['Uptime, e.g. 99.9%','Time to restore, e.g. 1h','Tolerable loss, e.g. 15m','Where data may reside','Response time, e.g. 200ms','Operations, e.g. 500/s']
const names=['Outcome','Services','Questions','Summary']
export function setupWorkshop({editor,source,api,conflicted,current},showCode,route){
  const start=$('#startWorkshop'),dialog=add(document.body,'dialog')
  dialog.id='workshop'
  dialog.setAttribute('aria-label','Architecture workshop')
  const top=add(dialog,'div','sessionBar')
  add(top,'b','','Workshop')
  const state=add(top,'span')
  const nav=add(top,'div','sessionSteps')
  const tabs=names.map((title,i)=>button(nav,title,()=>go(i)))
  const warnings=button(top,'',()=>{dialog.close();showCode()})
  const back=button(top,'Undo',()=>{if(!previewSession()||session.canLeave())undo(editor)})
  button(top,'Exit',()=>{if(!previewSession()||session.canLeave())dialog.close()},null,'outline exitSession')
  const stage=add(dialog,'div','sessionStage'),view=add(stage,'div','sessionCanvas')
  const side=add(stage,'div','sessionSide'),heading=add(side,'h2')
  const notice=add(side,'p','sessionNotice'),panel=add(side,'div','sessionPanel')
  notice.setAttribute('role','status')
  const footer=add(side,'div','sessionBar')
  const previous=button(footer,'Previous',()=>go(step-1),null,'outline')
  const next=button(footer,'Next',()=>go(step+1),null,'primary')
  let questionTarget,fromStage=false,root,code,step=0,selected,version=0,submit,report,focusedQuestion
  const skipped=new Set()
  const active=()=>dialog.open&&root&&code===source()&&!conflicted()
  const session=sessionTools({current,dialog,top,stage,side,view,panel,next,nav,go,commit,active,get:()=>code,route})
  dialog.oncancel=e=>{if(previewSession()&&!session.canLeave())e.preventDefault()}
  function status(){
    if(!dialog.open)return
    const stop=conflicted()
    state.textContent=stop?'Save conflict · exit to resolve':$('#status span').textContent
    back.disabled=stop||$('#undo').disabled
    panel.inert=!active()
    footer.inert=nav.inert=stop
    top.querySelector('.sessionLinks').inert=!active()
    if(stop)notice.textContent='Editing paused. Exit to resolve the conflict in Design.'
  }
  const monitor=new MutationObserver(status)
  monitor.observe($('#status'),{subtree:true,childList:true,characterData:true})
  function commit(fn){
    if(!active())return
    try{
      const text=fn()
      if(text!==code)editor.dispatch({changes:{from:0,to:code.length,insert:text},annotations:isolateHistory.of('full')})
      else notice.textContent='No changes.'
    }catch{notice.textContent='Check the values or edit this selection in Code. No changes applied.'}
  }
  function primary(parent,title,run){
    const b=button(parent,title,run,null,'primary')
    submit=()=>b.click()
    return b
  }
  function highlight(ids){
    for(const g of view.querySelectorAll('[data-id],[data-path]'))
      g.classList.toggle('sessionFocus',ids.includes(g.dataset.id??g.dataset.path))
  }
  function picture(){
    const svg=root.cloneNode(true)
    svg.setAttribute('preserveAspectRatio','xMidYMid meet')
    const groups=[...root.querySelectorAll('g')],copies=svg.querySelectorAll('g')
    for(const edge of root.d2.edges){
      const g=copies[groups.indexOf(edge.group)]
      if(g)g.dataset.path=edge.id
    }
    svg.querySelectorAll('title,desc,.questionFlag,[class*="az-edit"]').forEach(el=>el.remove())
    svg.querySelectorAll('a').forEach(el=>el.replaceWith(...el.childNodes))
    svg.querySelectorAll('.selected,.located,.inspected').forEach(el=>el.classList.remove('selected','located','inspected'))
    view.replaceChildren(svg)
  }
  view.onclick=e=>{
    if(!active()||step!==1&&!previewSession())return
    const g=e.target.closest('[data-id],[data-path]')
    if(g&&previewSession()&&!session.canLeave())return
    if(g){selected=g.dataset.path??g.dataset.id;go(1,true)}
  }
  function outcomeStep(model){
    const area=input(panel,'Customer outcome',outcome(code),'textarea')
    area.placeholder='What should this design achieve?'
    const inputs=goals.map((field,i)=>{
      const el=input(panel,field,model.requirements[field])
      el.placeholder=hints[i]
      return el
    })
    primary(panel,'Apply outcome',()=>commit(()=>editOutcome(code,area.value,model.requirements,
      Object.fromEntries(goals.map((key,i)=>[key,inputs[i].value])))))
  }
  function servicesStep(model){
    const {nodes,edges}=root.d2
    const picker=input(panel,'Service or connection','','select')
    for(const node of nodes.values())if(!node.group)picker.add(new Option(node.label+' · '+node.id,node.id))
    for(const e of edges)picker.add(new Option([e.label,e.operation,e.id].filter(Boolean).join(' · '),e.id))
    if(selected)picker.value=selected
    if(picker.selectedIndex<0)picker.selectedIndex=0
    selected=picker.value
    picker.onchange=()=>{
      if(previewSession()&&!session.canLeave()){picker.value=selected;return}
      selected=picker.value
      go(1,true)
      panel.querySelector('select')?.focus()
    }
    highlight([selected])
    const edge=edges.find(e=>e.id===selected)
    const selection=edge?edgeSelection(root.d2,edge):nodes.has(selected)?
      {target:{node:selected},fields:model.services.find(s=>s.id===selected)||{}}:null
    if(!selection)return add(panel,'p','','Select a service or edit this connection in Code.')
    const {target,fields}=selection
    const keys=edge?['authentication','protocol','connectivity']:['service','identity','region','sku','redundancy']
    const entries=keys.map(key=>[key,input(panel,key,fields[key])])
    if(!edge){
      const catalog=add(panel,'datalist')
      catalog.id='workshopServices'
      for(const s of services)catalog.append(new Option(s.title,s.service))
      const service=entries[0][1]
      service.setAttribute('list',catalog.id)
      service.placeholder='Search service name or catalog ID'
      const icon=add(service.parentElement,'img')
      icon.alt=''
      service.oninput=()=>{
        const item=services.find(s=>s.service===service.value)
        icon.hidden=!item
        if(item)icon.src=d2Icon(item.icon).src
      }
      service.oninput()
    }
    primary(panel,'Apply properties',()=>commit(()=>editFields(code,fields,
      Object.fromEntries(entries.map(([k,el])=>[k,el.value])),target,root.d2)))
    if(previewSession())button(panel,'Ask about this',()=>{
      if(!session.canLeave())return
      questionTarget=edge?(edge.operation?['operation:'+edge.operation]:[target.edge.src,target.edge.dst]):[selected]
      go(2,true)
    },'CircleHelp','textButton')
  }
  async function questionsStep(model,token){
    notice.textContent='Reviewing the design…'
    report??=api('review',{text:code,sourceFormat:'azweave'})
    const {flows,findings}=await report
    if(token!==version||!active())return
    notice.textContent=''
    const cards=[]
    for(const q of (model.questions||[]).filter(q=>q.status==='open')){
      const ids=q.on?.node?[q.on.node]:q.on?[q.on.src,q.on.dst]:[]
      cards.push({key:'q-'+q.id,title:q.text,ids,q})
    }
    for(const f of findings.filter(f=>!f.tracked))
      cards.push({key:JSON.stringify([f.id,f.ids,f.edge,f.operation]),title:f.question,ids:f.ids,f})
    const visible=cards.filter(c=>!skipped.has(c.key))
    const card=visible.find(c=>c.key===focusedQuestion)||visible[0]
    const tracked=findings.filter(f=>f.tracked)
    if(previewSession()){
      session.discuss(model,visible,card,key=>focusedQuestion=key,questionTarget)
      questionTarget=null
    }
    else add(panel,'p','',visible.length+' to discuss · '+tracked.length+' tracked')
    if(card){
      const select=input(panel,'Discussion item','','select')
      for(const c of visible)if(!previewSession()||!!c.q===!!card.q)select.add(new Option((c.q?'Open · ':'Review · ')+c.title,c.key))
      select.value=card.key
      select.onchange=()=>{if(previewSession()&&!session.canLeave()){select.value=card.key;return}focusedQuestion=select.value;go(2,true)}
      const operation=card.q?.on?.operation||card.f?.operation
      const edge=operation&&root.d2.edges.find(e=>e.operation===operation)
      highlight(operation?(edge?[edge.id]:[]):card.ids)
      add(panel,'h3','',card.title)
      add(panel,'p','',[card.ids.join(' → '),operation].filter(Boolean).join(' · ')||'Whole diagram')
      const actions=add(panel,'div','sessionActions')
      if(card.q){
        const reply=input(panel,'Answer',card.q.answer,'textarea')
        panel.append(actions)
        session.bindReply(card,reply)
        if(previewSession()){
          const save=(decide,title,why)=>commit(()=>session.answer(card,reply.value,decide,title,why))
          const answer=session.reply(card,reply,actions,save)
          submit=()=>answer.click()
        }else{
          const save=decide=>commit(()=>{
            const text=answerQuestion(code,card.q,reply.value,decide)
            session.forget(card)
            return text
          })
          primary(actions,'Answer',()=>save(false))
          if(!card.q.decision)button(actions,'Decide',()=>save(true),null,'outline')
          add(panel,'p','','Decide records the answer as an agreed decision.')
        }
      }else primary(actions,'Track',()=>commit(()=>{
        const result=trackFinding(code,card.f,flows)
        focusedQuestion='q-'+result.id
        return result.text
      }))
      button(actions,'Skip',()=>{if(!previewSession()||session.canLeave()){skipped.add(card.key);go(2,true)}},null,'outline')
    }
    if(skipped.size)button(panel,'Show skipped items',()=>{skipped.clear();go(2)})
    if(tracked.length){
      const list=add(panel,'details')
      add(list,'summary','','Tracked ('+tracked.length+')')
      for(const f of tracked)add(list,'p','',f.question)
    }
  }
  async function summaryStep(token){
    notice.textContent='Preparing the summary…'
    const {markdown}=await api('workshopSummary',{text:code})
    if(token!==version||!active())return
    notice.textContent='Review this exact text before sharing.'
    if(previewSession())session.recap(root.d2.model)
    add(panel,'pre','',markdown)
    const actions=add(panel,'div','sessionActions')
    primary(actions,'Export .md',()=>{
      const a=document.createElement('a')
      a.href=URL.createObjectURL(new Blob([markdown],{type:'text/markdown'}))
      a.download='Workshop-summary.md'
      a.click()
      setTimeout(()=>URL.revokeObjectURL(a.href),1000)
    })
    if(previewSession())panel.querySelector('pre').before(actions)
    button(actions,'Copy',async()=>{
      try{await navigator.clipboard.writeText(markdown);notice.textContent='Copied.'}
      catch{notice.textContent='Select the preview text to copy it manually.'}
    },null,'outline')
  }
  async function go(i,force=false){
    if(!active()||!names[i])return
    if(!force&&previewSession()&&!session.canLeave())return
    const token=++version
    if(i!==2)questionTarget=null
    step=i
    submit=null
    panel.replaceChildren()
    panel.scrollTop=0
    notice.textContent=''
    heading.textContent=names[i]
    previous.disabled=!step
    next.hidden=step===3
    tabs.forEach((tab,j)=>tab.setAttribute('aria-pressed',String(i===j)))
    const model=root.d2.model
    tabs[2].querySelector('span').textContent='Questions · '+(model.questions||[]).filter(q=>q.status==='open').length
    if(previewSession())session.render(i,heading)
    else{
      tabs.forEach((tab,j)=>{tab.removeAttribute('aria-label');if(j!==2)tab.querySelector('span').textContent=names[j]})
      top.querySelector('.exitSession span').textContent='Exit'
      next.querySelector('span').textContent='Next'
    }
    highlight([])
    try{
      if(i===0)outcomeStep(model)
      if(i===1)servicesStep(model)
      if(i===2)await questionsStep(model,token)
      if(i===3)await summaryStep(token)
    }catch{if(token===version){report=null;notice.textContent='Unable to prepare this step. Return to Design to review the source.'}}
  }
  start.onclick=()=>{
    if(!root||code!==source())return
    questionTarget=null
    const state=previewSession()?session.start():{step:0}
    if(!state.resume){
      selected=focusedQuestion=null
      skipped.clear()
    }
    dialog.showModal()
    picture()
    status()
    go(fromStage?2:state.step,true)
    fromStage=false
  }
  dialog.onclose=()=>{
    version++
    view.replaceChildren()
    panel.replaceChildren()
    if(conflicted())$('#conflictDialog').showModal()
  }
  // Rebuilding the current panel can temporarily leave focus on the document.
  document.addEventListener('keydown',e=>{
    if(!dialog.open)return
    if(e.altKey&&['ArrowLeft','ArrowRight'].includes(e.key)){
      e.preventDefault();go(step+(e.key==='ArrowRight'?1:-1))
    }else if(e.ctrlKey&&e.key==='Enter'&&active()){e.preventDefault();submit?.()}
    else if(e.ctrlKey&&['z','y'].includes(e.key)&&!e.target.closest('input,textarea')&&active()){
      e.preventDefault();(e.key==='z'?undo:redo)(editor)
    }
  },true)
  return {
    discuss(){if(!start.disabled){fromStage=true;start.click()}},
    invalidate(reset){
      if(reset)session.reset()
      if(reset&&dialog.open)dialog.close()
      root=null
      version++
      report=null
      start.disabled=true
      status()
    },
    invalid(){if(dialog.open)notice.textContent='Preview unavailable. Undo or exit to review in Design.'},
    render(svg,text,count){
      const eligible=since(svg.d2.model?.version,'0.2')
      start.disabled=!eligible
      start.title=eligible?'Start workshop':'Workshop requires AzWeave v0.2 or later'
      if(!eligible){if(dialog.open)dialog.close();return}
      const changed=code!==text
      root=svg
      code=text
      warnings.hidden=!count
      warnings.textContent=count+' source warnings'
      if(dialog.open){picture();status();if(changed||panel.inert||previewSession()&&!panel.childElementCount)go(step,true)}
    }
  }
}
