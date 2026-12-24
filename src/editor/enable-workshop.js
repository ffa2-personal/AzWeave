import {$,add,button,icon} from './studio-controls.js'
import {stem} from '../core/formats.mjs'

export function workshopAdoption(app){
  let pending
  const popup=$('#studioDialog')
  async function open(){
    const name=app.current(),original=app.source()
    try{await app.flush()}catch(e){app.notify(e.message);return}
    if(app.current()!==name||app.source()!==original||app.conflicted())return
    const revision=app.revision()
    const pane=add(app.dialog('Enable Workshop'),'div','workshopCopy')
    const live=()=>pane.isConnected&&popup.open
    const unchanged=()=>name===app.current()&&app.source()===original&&revision===app.revision()&&!app.conflicted()
    const file=add(pane,'div','copyFile')
    icon(file,'FileCode')
    add(file,'strong','',name)
    add(file,'small','','Original D2')
    add(pane,'p','','Create an editable AzWeave copy for questions, decisions and handoff. It includes source comments and speaker notes. The original D2 and its separate documentation stay in place.')
    const status=add(pane,'div','copyStatus','Checking the diagram and saved views…')
    status.setAttribute('role','status')
    const actions=add(pane,'div','copyActions')
    const cancel=button(actions,'Cancel',()=>popup.close(),null,'outline')
    const error=message=>{status.className='error';status.textContent=message}
    try{
      const plan=await app.api('workshopCopy',{name,revision})
      if(!live())return
      if(!unchanged())return error('The diagram changed. Close and preview the latest version.')
      if(plan.blockers.length){
        error(plan.blockers.join(' '))
        button(actions,'Review in Code',()=>{popup.close();app.mode('code')},'FileCode','primary')
        return
      }
      const {nodes,edges,scenes,references,views}=plan.topology.before
      status.textContent=''
      icon(status,'CheckCircle2')
      const copy=add(status,'div')
      add(copy,'strong','','Diagram matches')
      add(copy,'div','',[['shape',nodes],['connection',edges],['scene',scenes],['reference',references],['saved view',views]].map(([label,items])=>items.length+' '+label+(items.length===1?'':'s')).join(' · '))
      const review=add(pane,'details')
      add(review,'summary','','Review source changes')
      add(review,'p','','These lines go above the original D2. Existing routing and diagram metadata are preserved. No services or agreements are inferred.')
      add(review,'pre','',plan.prefix)
      for(const warning of plan.warnings)add(review,'p','',warning.message??warning)
      if(plan.warnings.length)add(copy,'div','',plan.warnings.length+' source warning'+(plan.warnings.length===1?'':'s')+' · Review source changes below')
      const label=add(pane,'label','copyName')
      add(label,'strong','','New design name')
      const line=add(label,'div')
      const input=add(line,'input')
      input.value=stem(name)+' workshop'
      input.maxLength=140
      input.setAttribute('aria-label','New design name')
      add(line,'span','','.azweave')
      const issue=add(pane,'div','error')
      pane.append(actions)
      const close=popup.querySelector('.panelHead button')
      const prevent=e=>e.preventDefault()
      const create=button(actions,'Create & start workshop',async()=>{
        const base=input.value.trim().replace(/\.azweave$/i,'').trim()
        if(!base||/\.d2$/i.test(base)){issue.textContent='Enter a new name without the D2 extension.';return}
        if(!unchanged())return error('The diagram changed. Close and preview the latest version.')
        const to=base+'.azweave'
        issue.textContent=''
        create.disabled=cancel.disabled=input.disabled=close.disabled=true
        popup.addEventListener('cancel',prevent)
        let result
        try{
          result=await app.api('workshopCopy',{name,revision,to})
        }catch(e){
          if(live())issue.textContent=e.message
          return
        }finally{
          create.disabled=cancel.disabled=input.disabled=close.disabled=false
          popup.removeEventListener('cancel',prevent)
        }
        if(!live()||!unchanged()){app.notify('Created '+to+'. Open it from My diagrams.');return}
        popup.close()
        pending=result
        try{await app.refreshLibrary(to)}
        catch(e){pending=null;app.notify('Created '+to+'. '+e.message)}
      },'Play','primary')
      input.oninput=()=>{issue.textContent=''}
      input.focus();input.select()
    }catch(e){if(live())error(e.message)}
  }
  function ready(){
    if(!pending||!app.graph()?.model||$('#startWorkshop').disabled)return
    const result=pending
    pending=null
    if(app.current()!==result.name||app.revision()!==result.revision||document.body.dataset.page!=='design'||popup.open)return
    app.mode('canvas')
    $('#startWorkshop').click()
  }
  return {open,ready}
}
