import {add,button,input,link} from './studio-controls.js'

const scope=on=>on.journey?'journey:'+on.journey:'service:'+on.service

export function reviewObjectives({model,list,top,dialog,openView,locate,selectedId,controls,companion}){
  const objectives=model.objectives||[]
  const invalid=companion?.diagnostics.length
  const links=new Map(invalid?[]:companion?.goals.map(goal=>[goal.key,goal.requirements]))
  const choices=new Map()
  for(const {id,title} of model.journeys||[])choices.set('journey:'+id,'Journey · '+title+' ('+id+')')
  for(const {id,service} of model.services)choices.set('service:'+id,'Service · '+id+' ('+service+')')
  const header=add(top,'div','surface')
  add(header,'h3','','Latency objectives')
  if(invalid)link(header,'Cannot check linked requirements','Review companion errors',()=>openView('requirements'),'CircleHelp')
  if(!choices.size){
    add(header,'p','','Declare a service in Design or create a journey to give your target a scope.')
    button(header,'Open Journeys',()=>openView('journeys'),'ArrowRight')
    return
  }
  button(header,'New objective',()=>edit(),'Plus')
  for(const objective of objectives){
    const {id,on,latency,percentile,window}=objective
    const card=add(list,'div','surface')
    card.dataset.objective=id
    add(card,'b','',id)
    add(card,'p','','Target · '+percentile+' latency ≤ '+latency+' over '+window)
    const linked=links.get('objective:'+id)
    if(linked?.length)link(card,'Linked requirements',linked.join(', '),()=>openView('requirements'),'ListChecks')
    const destination=link(card,choices.get(scope(on)),on.journey?'Review journey steps':'Inspect service on canvas',
      ()=>on.journey?openView('journeys',on.journey):locate({node:on.service}),on.journey?'ListChecks':'LocateFixed')
    button(card,'Edit objective',()=>edit(objective),'Pencil')
    button(card,'Remove objective',()=>edit(objective,true),'Trash2')
    if(id===selectedId)destination.focus()
  }

  function edit(objective,remove=false){
    const panel=dialog(remove?'Remove objective':objective?'Edit objective':'New objective')
    if(remove){
      add(panel,'p','','Remove “'+objective.id+'” from this design? Its scope and workload requirements stay in place.')
      const linked=links.get('objective:'+objective.id)
      if(linked?.length)add(panel,'p','error','Removing this target will break links in the selected companion. Update these requirements separately: '+linked.join(', ')+'.')
      if(invalid)add(panel,'p','error','The companion has errors. Removing this target may break requirement links.')
      return controls(panel,true,()=>({id:objective.id,remove:true}))
    }
    const id=input(panel,'Objective ID',objective?.id)
    id.placeholder='checkout-speed'
    id.maxLength=64
    id.readOnly=!!objective
    const target=input(panel,'Scope','','select')
    target.add(new Option('Choose a journey or service…',''))
    for(const [key,label] of choices)target.add(new Option(label,key))
    if(objective)target.value=scope(objective.on)
    const latency=input(panel,'Latency target',objective?.latency)
    latency.placeholder='250ms or 1s'
    const percentile=input(panel,'Percentile',objective?.percentile)
    percentile.placeholder='p95 or p99.9'
    const period=input(panel,'Observation window',objective?.window)
    period.placeholder='30d, 24h or 15m'
    controls(panel,false,()=>{
      const key=id.value.trim()
      if(!objective&&objectives.some(item=>item.id===key))throw Error('That objective ID is taken. Edit the existing target or choose a new ID.')
      if(!target.value)throw Error('Choose a journey or service for this objective.')
      return {id:key,on:target.value,latency:latency.value.trim(),percentile:percentile.value.trim(),window:period.value.trim()}
    })
    ;(objective?latency:id).focus()
  }
}
