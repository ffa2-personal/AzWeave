import {isolateHistory} from '@codemirror/commands'
import {laneBlocker} from '../core/swimlanes.mjs'
import {flowLanes,flowRoles,flowChecks,kinds,role,planFlow} from '../core/flowchart.mjs'
import {nativeName} from '../core/formats.mjs'
import {$,add,button,nodeNames} from './studio-controls.js'

function field(parent,title,value,options){
  const label=add(parent,'label','',title)
  const input=add(label,options?'select':'input')
  if(options)for(const [id,text] of options)input.add(new Option(text,id))
  input.setAttribute('aria-label',title)
  input.value=value
  return input
}
const choices=Object.keys(kinds).map(k=>[k,k])
const dragType='application/x-azweave-flow'
export function setupFlowchart({editor,source,current,api,notify,visual,showPanel,conflicted,locate,mode}){
  const panel=add($('#inspector'),'section','flowPanel')
  panel.id='flowPanel'
  panel.hidden=true
  const toggle=button($('#floatBar'),'Flowchart',()=>open(!enabled||$('#inspector').hidden),'Network')
  toggle.hidden=true
  toggle.setAttribute('aria-label','Flowchart')
  toggle.title='Flowchart tools'
  const canvas=$('#canvas')
  const live=add($('#inspector'),'div','flowStatus')
  live.setAttribute('role','status')
  let enabled=false,graph,code,roles,selected,pending,focusNext,busy=false,initial=true,lanes=[],managing=false
  function open(value){
    enabled=value
    managing=false
    toggle.setAttribute('aria-pressed',String(value))
    panel.hidden=!value
    $('#inspectorBody').hidden=value
    if(value){selected=visual.selected;showPanel(true);draw()}
    else live.textContent=''
  }
  function select(id){
    if(!enabled||!graph||selected===id)return
    selected=id
    managing=false
    draw()
  }
  function pick(id){
    if(id)locate(graph.nodes.has(id)?{node:id}:{edge:id})
    else visual.select(null)
    selected=id
    draw()
    panel.querySelector('[data-selection]')?.focus()
  }
  async function apply(action){
    if(busy)return
    const original=code,file=current(),snapshot=graph
    const stale=()=>!snapshot||snapshot!==graph||source()!==original||file!==current()||conflicted()
    busy=true
    panel.inert=true
    try{
      if(stale())throw Error('Wait for the preview or resolve the save conflict first.')
      const change=planFlow(original,snapshot,action)
      const result=await api('d2',{text:change.code})
      if(stale())throw Error('The diagram changed. Select the step again.')
      change.verify(result)
      if(change.code===original){draw();return}
      managing=['laneRename','laneOrder','laneRemove'].includes(action.op)
      pending=change.select
      focusNext=true
      editor.dispatch({changes:{from:0,to:original.length,insert:change.code},annotations:isolateHistory.of('full')})
    }catch(error){
      panel.querySelector('.flowError')?.remove()
      const warning=add(panel,'div','flowError',error.message)
      warning.setAttribute('role','alert')
      button(warning,'Open Code',()=>mode('code'),'FileCode','outline')
      warning.scrollIntoView({block:'nearest'})
    }
    finally{busy=false;panel.inert=!graph}
  }
  function outcome(src){
    if(role(graph.nodes.get(src)||{},roles)!=='Decision')return ''
    const used=graph.edges.filter(e=>e.src===src).map(e=>e.label.toLowerCase())
    return ['Yes','No'].find(v=>!used.includes(v.toLowerCase()))||''
  }
  function form(title){
    managing=false
    panel.replaceChildren()
    add(panel,'strong','',title)
    const area=add(panel,'div','flowForm')
    const cancel=()=>{draw();panel.querySelector('button')?.focus()}
    area.onkeydown=e=>{
      if(e.key==='Escape'){e.preventDefault();e.stopPropagation();cancel()}
      if(e.key==='Enter'&&e.target.tagName==='INPUT')area.querySelector('.primary')?.click()
    }
    return {area,finish(label,run){
      const actions=add(area,'div','flowActions')
      button(actions,'Cancel',cancel,null,'outline')
      button(actions,label,run,null,'primary')
    }}
  }
  function create(kind,src,edge,point,target){
    const {area,finish}=form(edge?'Insert a step':src?'Add next step':'Add a shape')
    const type=field(area,'Shape',kind,choices)
    const label=field(area,'Step label',kind)
    const condition=src?field(area,'Outcome',outcome(src)):null
    type.onchange=()=>{if(Object.hasOwn(kinds,label.value))label.value=type.value}
    const lane=lanes.length?field(area,'Lane',target??owner(src)?.id??'',laneOptions()):null
    finish(edge?'Insert':'Add',()=>apply({op:edge?'split':'add',id:edge,src,point,kind:type.value,label:label.value,outcome:condition?.value,target:lane?.value}))
    label.select()
  }
  function options(){
    const name=nodeNames(graph.nodes)
    return [...graph.nodes.values()].filter(n=>!n.group).map(n=>[n.id,name(n.id)])
  }
  function connection(src,dst,edge){
    const list=options()
    const {area,finish}=form(edge?'Edit connector':'Connect steps')
    const from=field(area,'From',src||list[0][0],list)
    const to=field(area,'To',dst||list.find(([id])=>id!==from.value)?.[0]||from.value,list)
    const label=field(area,'Outcome',edge?edge.label:outcome(from.value))
    if(!edge)from.onchange=()=>{label.value=outcome(from.value)}
    button(area,'Reverse',()=>{const a=from.value;from.value=to.value;to.value=a},'ArrowLeftRight','outline')
    finish(edge?'Save connector':'Connect',()=>apply({op:edge?'edge':'connect',id:edge?.id,src:from.value,dst:to.value,label:label.value}))
    label.select()
  }
  function remove(n){
    const {area,finish}=form('Delete '+n.label+'?')
    const links=graph.edges.filter(e=>e.src===n.id||e.dst===n.id)
    add(area,'small','',links.length+' connections will also be removed.')
    for(const e of links)add(area,'div','',edgeText(e))
    finish('Delete step',()=>apply({op:'delete',id:n.id}))
    area.querySelector('button').focus()
  }
  function edgeText(e,name=nodeNames(graph.nodes)){
    const arrow=e.srcArrow==='none'?(e.dstArrow==='none'?' — ':' → '):(e.dstArrow==='none'?' ← ':' ↔ ')
    return name(e.src)+arrow+name(e.dst)+(e.label?' · '+e.label:'')+' '+(e.id.match(/\[\d+\]$/)?.[0]||'')
  }
  const owner=id=>lanes.find(l=>l.steps.includes(id))
  const laneOptions=()=>[['','Unassigned'],...lanes.map(l=>[l.id,l.name])]
  function affected(area,ids){
    const steps=new Set(ids)
    const links=graph.edges.filter(e=>steps.has(e.src)||steps.has(e.dst))
    add(area,'small','',ids.length+' step'+(ids.length===1?'':'s')+' · '+links.length+' affected connections')
    const names=nodeNames(graph.nodes)
    for(const e of links)add(area,'div','flowHandoff',edgeText(e,names))
  }
  function laneName(lane){
    const {area,finish}=form(lane?'Rename lane':'Add lane')
    const name=field(area,'Lane name',lane?.name||'')
    name.maxLength=48
    finish(lane?'Save name':'Create lane',()=>apply({op:lane?'laneRename':'laneAdd',id:selected,lane:lane?.id,name:name.value}))
    name.select()
  }
  function moveToLane(id,target){
    const {area,finish}=form('Move to lane')
    const from=owner(id)?.name||'Unassigned'
    add(area,'div','',nodeNames(graph.nodes)(id)+' · currently in '+from)
    const options=laneOptions().filter(([key])=>key!==(owner(id)?.id||''))
    const to=field(area,'Destination lane',target??options[0][0],options)
    affected(area,[id])
    finish('Move step',()=>apply({op:'laneMove',id,target:to.value}))
    to.focus()
  }
  function removeLane(lane){
    const {area,finish}=form('Remove '+lane.name+'?')
    const destination=lane.steps.length?field(area,'Move steps to','?',[
      ['?','Choose a destination'],...laneOptions().filter(([key])=>key!==lane.id)
    ]):null
    affected(area,lane.steps)
    finish('Remove lane',()=>apply({op:'laneRemove',id:selected,lane:lane.id,target:destination?.value}))
    if(destination){
      const confirm=area.querySelector('.primary')
      confirm.disabled=true
      destination.onchange=()=>{confirm.disabled=destination.value==='?'}
    }
    area.querySelector('button').focus()
  }
  function manage(){
    managing=true
    panel.replaceChildren()
    const top=add(panel,'div','flowActions')
    add(top,'strong','stretch','Swimlanes')
    const close=button(top,'Back',()=>{managing=false;draw();panel.querySelector('[data-selection]').focus()},'ArrowLeft','outline')
    close.focus()
    button(panel,'Add lane',()=>laneName(),'Plus','outline')
    add(panel,'small','','Steps are arranged by flow. Removing all lanes restores manual positions.')
    lanes.forEach((lane,index)=>{
      const row=add(panel,'div','flowLane')
      add(row,'strong','',lane.name)
      add(row,'small','',lane.steps.length+(lane.steps.length===1?' step':' steps'))
      row.dataset.direction=graph.direction
      const controls=add(row,'div','flowActions')
      const action=(label,run,icon)=>{
        const b=button(controls,'',run,icon,'outline')
        b.title=label
        b.setAttribute('aria-label',label)
        return b
      }
      for(const delta of [-1,1]){
        const label=delta<0?'earlier':'later'
        action('Move '+lane.name+' '+label,()=>apply({op:'laneOrder',id:selected,lane:lane.id,delta}),delta<0?'ArrowLeft':'ArrowRight').disabled=!lanes[index+delta]
      }
      action('Rename '+lane.name,()=>laneName(lane),'Pencil')
      action('Remove '+lane.name,()=>removeLane(lane),'Trash2')
    })
    live.textContent='Lane order: '+lanes.map(l=>l.name).join(', ')
  }
  function shortcuts(enabled){
    for(const b of panel.querySelectorAll('.flowGrid [data-kind]')){
      const hint=b.querySelector('kbd')
      hint.hidden=!enabled
      if(enabled)b.setAttribute('aria-keyshortcuts',hint.dataset.key)
      else b.removeAttribute('aria-keyshortcuts')
    }
  }
  function draw(){
    if(!enabled||!graph)return
    panel.replaceChildren()
    const top=add(panel,'div','flowActions')
    add(top,'strong','stretch','Flowchart')
    button(top,'Done',()=>open(false),null,'outline')
    const grid=add(panel,'div','flowGrid')
    choices.forEach(([kind],i)=>{
      const b=button(grid,kind,()=>create(kind))
      b.setAttribute('aria-label',kind)
      b.dataset.kind=kind
      const hint=add(b,'kbd')
      hint.setAttribute('aria-hidden','true')
      hint.dataset.key=String(i+1)
      b.draggable=true
      b.ondragstart=e=>e.dataTransfer.setData(dragType,kind)
    })
    shortcuts(localStorage.getItem('studio.shortcuts')!=='off')
    const n=graph.nodes.get(selected),edge=graph.edges.find(e=>e.id===selected)
    button(grid,'Connect',()=>connection(n?.id),'Link').disabled=!options().length
    const dir=field(panel,'Layout',graph.direction||'down',
      [['down','Top to bottom'],['right','Left to right']])
    dir.onchange=()=>apply({op:'direction',value:dir.value,id:selected})
    const blocked=laneBlocker(graph.nodes,graph.direction)||(graph.boards?.size?'Use a single board for swimlanes.':'')
    if(blocked)add(panel,'small','',blocked)
    else{
      const controls=add(panel,'div','flowActions')
      button(controls,'Add lane',()=>laneName(),'Plus','outline')
      if(lanes.length)button(controls,'Manage lanes',manage,null,'outline')
    }
    const name=nodeNames(graph.nodes)
    const list=options().concat(graph.edges.map(e=>[e.id,edgeText(e,name)]))
    const pickItem=field(panel,'Selected item',selected||'',[['','Choose a step or connector'],...list])
    pickItem.dataset.selection=''
    pickItem.onchange=()=>pick(pickItem.value)
    live.textContent=n?.label||(edge?edgeText(edge):'')
    if(n&&lanes.length){
      const lane=owner(n.id)?.name||'Unassigned'
      const current=add(panel,'div','flowMembership')
      add(current,'span','stretch',lane)
      button(current,'Move to lane',()=>moveToLane(n.id),'ArrowLeftRight','outline')
      live.textContent=n.label+' · '+lane
    }
    if(n?.language){
      add(panel,'small','','Use the regular inspector to edit a Markdown or code label.')
      button(panel,'Open inspector',()=>open(false),'Pencil','outline')
    }else if(n&&!n.group){
      const type=field(panel,'Shape',role(n,roles)||'',[['','Assign a role'],...choices])
      const label=field(panel,'Step label',n.label)
      const actions=add(panel,'div','flowActions')
      const save=()=>apply({op:'update',id:n.id,kind:type.value,label:label.value})
      label.onkeydown=e=>{if(e.key==='Enter')save();if(e.key==='Escape')label.value=n.label}
      button(actions,'Apply',save,null,'primary')
      button(actions,'Next step',()=>create('Process',n.id),'Plus','outline')
      button(actions,'Delete',()=>remove(n),'Trash2')
    }else if(edge){
      button(panel,'Edit connector',()=>connection(edge.src,edge.dst,edge),'Pencil','outline')
      button(panel,'Insert step',()=>create('Process',null,edge.id),'Plus','outline')
      button(panel,'Remove connector',()=>apply({op:'unlink',id:edge.id}),'Trash2')
    }
    const checks=flowChecks(graph.nodes,graph.edges,roles)
    add(panel,'strong','','Process checks · '+checks.length)
    const items=new Map(list)
    for(const {id,message} of checks){
      if(id)button(panel,message+' · '+items.get(id),()=>pick(id),'LocateFixed','flowIssue')
      else button(panel,message,()=>create(message.endsWith('Start')?'Start':'End'),'Plus','flowIssue')
    }
  }
  function frameAt(x,y){
    return [...graph.world.querySelectorAll('[data-lane]')].find(el=>{
      const b=el.getBoundingClientRect()
      return b.left<=x&&x<=b.right&&b.top<=y&&y<=b.bottom
    })
  }
  canvas.addEventListener('move-to-lane',e=>{
    if(!graph||busy)return
    const {id,clientX,clientY}=e.detail
    const target=frameAt(clientX,clientY)?.dataset.lane
    if(target==null||target===(owner(id)?.id||''))return notify('Drag to a different lane to change ownership.')
    open(true)
    moveToLane(id,target)
  })
  canvas.addEventListener('dragover',e=>{if(enabled&&e.dataTransfer.types.includes(dragType))e.preventDefault()})
  canvas.addEventListener('drop',e=>{
    const kind=e.dataTransfer.getData(dragType)
    if(!enabled||!graph||!Object.hasOwn(kinds,kind))return
    e.preventDefault()
    const pt=new DOMPoint(e.clientX,e.clientY).matrixTransform(graph.world.getScreenCTM().inverse())
    create(kind,null,null,[pt.x,pt.y],frameAt(e.clientX,e.clientY)?.dataset.lane)
  })
  canvas.addEventListener('dblclick',e=>{
    const target=e.target.closest('g.node')
    if(!enabled||!graph||!target||target.dataset.editable!=='true')return
    const n=graph.nodes.get(target.dataset.id),kind=role(n,roles)
    if(!kind)return
    const rect=target.getBoundingClientRect()
    const input=add(canvas,'input','flowInline')
    input.setAttribute('aria-label','Edit step on canvas')
    input.value=n.label
    Object.assign(input.style,{left:rect.left+rect.width/2+'px',top:rect.top+rect.height/2+'px'})
    input.onblur=()=>queueMicrotask(()=>input.remove())
    input.onkeydown=event=>{
      if(event.key==='Escape')input.blur()
      if(event.key==='Enter'){
        input.blur()
        apply({op:'update',id:n.id,kind,label:input.value})
      }
    }
    input.select()
  })
  document.addEventListener('keydown',e=>{
    if(!enabled||!graph||panel.inert||panel.hidden||document.body.dataset.mode==='code'||$('#inspector').hidden||document.body.dataset.page!=='design'||
      e.ctrlKey||e.metaKey||e.altKey||e.target.closest('input,textarea,select,[contenteditable=true]')||document.querySelector('dialog[open]'))return
    if(managing&&e.key==='Escape'){managing=false;draw();panel.querySelector('[data-selection]').focus();return}
    if(localStorage.getItem('studio.shortcuts')!=='off'&&/^[1-5]$/.test(e.key)){e.preventDefault();create(choices[+e.key-1][0])}
  })
  return {
    select,shortcuts,
    connect(a,b){if(!enabled||!graph)return false;showPanel(true);connection(a,b);return true},
    // Flowchart steps keep their own checks for outcomes and lanes.
    remove(ids){
      if(!graph||!roles)return false
      if(ids.length>1){notify('Delete one flowchart step at a time.');return true}
      if(!enabled)open(true)
      // The keyboard asks first, as the panel's Delete button does.
      const n=graph.nodes.get(ids[0])
      if(n&&!n.group)remove(n)
      else apply({op:'delete',id:ids[0]})
      return true
    },
    invalidate(reset){
      canvas.querySelector('.flowInline')?.remove()
      graph=null;panel.inert=true;toggle.disabled=true
      if(reset){initial=true;selected=pending=null;focusNext=false;toggle.hidden=true;open(false)}
    },
    render(next,text){
      toggle.hidden=!nativeName(current())||!visual.canEdit()
      if(toggle.hidden)return open(false)
      try{roles=flowRoles(text);lanes=flowLanes(text)}catch(error){notify(error.message);toggle.hidden=true;return open(false)}
      graph=next;code=text;panel.inert=false;toggle.disabled=false
      if(initial){initial=false;open(!!roles)}
      if(!enabled)return
      if(pending&&graph.nodes.has(pending))visual.select(pending)
      selected=pending??selected
      pending=null
      if(!graph.nodes.has(selected)&&!graph.edges.some(e=>e.id===selected))selected=visual.selected
      if(managing&&lanes.length){focusNext=false;manage();return}
      managing=false
      draw()
      if(focusNext){panel.querySelector('[data-selection]')?.focus();focusNext=false}
    }
  }
}
