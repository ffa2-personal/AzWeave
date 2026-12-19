import {describeJourneys} from '../core/journeys.mjs'
import {$,add,button,input,link,section} from './studio-controls.js'

function pathLinks(parent,journey,locate,selected){
  parent.dataset.journey=journey.id
  for(const [i,{operation,src,dst,owner}] of journey.steps.entries()){
    const active=operation===selected
    const btn=link(parent,(i+1)+'. '+operation,[src+' → '+dst,owner].filter(Boolean).join(' · '),
      ()=>locate({operation}),active?'CheckCircle2':'LocateFixed')
    btn.dataset.step=i+1
    if(active)btn.setAttribute('aria-current','true')
  }
}

// Keep every occurrence in a loop. A single operation can appear in several journeys.
export function journeysForOperation(parent,model,operation,locate){
  for(const journey of describeJourneys(model)){
    if(journey.steps.some(step=>step.operation===operation))
      pathLinks(section(parent,journey.title),journey,locate,operation)
  }
}

export function reviewJourneys({model,list,top,api,dialog,save,source,current,openView,locate,conflicted}){
  const before=source(),file=current(),journeys=describeJourneys(model)
  const operations=model.connections.filter(c=>c.operation)
  const header=add(top,'div','surface')
  add(header,'h3','','Journeys')
  if(!operations.length){
    add(header,'p','','Select each connection in Design and give it an Operation ID in Properties first.')
    return
  }
  button(header,'New journey',()=>edit(),'Plus')
  for(const journey of journeys){
    const card=add(list,'div','surface')
    add(card,'b','',journey.title)
    add(card,'p','fine',journey.id)
    pathLinks(card,journey,locate)
    button(card,'Edit journey',()=>edit(journey),'Pencil')
    button(card,'Remove journey',()=>edit(journey,true),'Trash2')
  }

  function edit(journey,remove=false){
    const popup=$('#studioDialog')
    const panel=dialog(remove?'Remove journey':journey?'Edit journey':'New journey')
    let id,title
    const steps=journey?.steps.map(s=>s.operation)??['']
    if(remove){
      add(panel,'p','','Remove “'+journey.title+'” from this design? The operations and connections stay in place.')
    }else{
      id=input(panel,'Journey ID',journey?.id)
      id.placeholder='checkout'
      id.maxLength=64
      id.readOnly=!!journey
      title=input(panel,'Title',journey?.title)
      title.maxLength=500
      title.placeholder='Place order'
      add(panel,'p','','Choose operations in order. Each step must start where the previous step ends.')
      const rows=add(panel,'div')
      const more=button(panel,'Add step',()=>{steps.push('');renderSteps(steps.length-1)},'Plus','outline')
      function renderSteps(focus){
        rows.replaceChildren()
        more.disabled=steps.length>=128
        less.disabled=steps.length<=1
        for(const [index,step] of steps.entries()){
          const select=input(rows,'Step '+(index+1),'','select')
          select.add(new Option('Choose operation…',''))
          for(const c of operations)select.add(new Option(c.operation+' · '+c.src+' → '+c.dst,c.operation))
          select.value=step
          select.onchange=()=>{steps[index]=select.value}
          if(index===focus)select.focus()
        }
      }
      const less=button(panel,'Remove last step',()=>{
        steps.pop()
        renderSteps(steps.length-1)
      },'Minus','outline')
      renderSteps()
    }
    const error=add(panel,'div','error')
    const submit=button(panel,remove?'Confirm removal':'Save journey',async()=>{
      const fields=[...panel.querySelectorAll('input,select,button')].filter(el=>el!==cancel&&!el.disabled)
      const request=remove?{id:journey.id,remove:true}:{id:id.value.trim(),title:title.value.trim(),steps}
      const fresh=()=>file===current()&&source()===before&&!conflicted()
      try{
        if(!journey&&journeys.some(j=>j.id===request.id))throw Error('That journey ID is taken. Edit the existing journey or choose a new ID.')
        if(!remove&&steps.includes(''))throw Error('Choose an operation for each step.')
        if(!fresh())throw Error('Resolve any save conflict and reopen Journeys before editing.')
        for(const field of fields)field.disabled=true
        const {text}=await api('journey',{text:before,...request})
        if(!popup.open||!submit.isConnected)return
        if(!fresh()||typeof text!=='string')throw Error('The design changed. Reopen Journeys before editing.')
        save(before,text)
        popup.close()
        await openView('journeys')
        const target=remove?'.workSummary button':'#ideaBody [data-journey="'+request.id+'"] button'
        $(target)?.focus()
      }catch(e){error.textContent=e.message}
      finally{for(const field of fields)field.disabled=false}
    },null,'primary')
    const cancel=button(panel,'Cancel',()=>popup.close(),null,'outline')
    ;(remove?cancel:journey?title:id).focus()
  }
}
