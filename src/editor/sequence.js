import {nativeName} from '../core/formats.mjs'
import {isolateHistory} from '@codemirror/commands'
import {parseSequence,editSequence,verifySequence,ancestry,branchRange} from '../core/sequence.mjs'
import {$,add,button} from './studio-controls.js'

function field(area,title,value,options){
  const label=add(area,'label','',title)
  const input=add(label,options?'select':'input')
  input.setAttribute('aria-label',title)
  if(options)for(const [id,text] of options)input.add(new Option(text,id))
  input.value=value
  return input
}
const btn=(parent,label,run,cls='outline')=>button(parent,label,run,null,cls)
const row=el=>add(el,'div','seqRow')
export function setupSequence({source,current,api,editor,mode,showPanel,conflicted,focusItem}){
  const panel=add($('#inspector'),'section','seqPanel')
  panel.id='sequencePanel'
  panel.setAttribute('aria-label','Sequence editor')
  panel.hidden=true
  const live=add($('#inspector'),'div','seqLive')
  live.setAttribute('role','status')
  const drawing=$('#drawing')
  let root,code,model,selection,pending,drag
  const actors=()=>model.actors.map(a=>[a.id,model.actors.some(b=>b!==a&&b.name===a.name)?a.name+' ('+a.id+')':a.name])
  const messages=()=>root.d2.edges.filter(e=>e.srcArrow!=='none'||e.dstArrow!=='none')
  const headers=()=>model.actors.map(a=>[...root.querySelectorAll('g.node')].find(n=>n.dataset.id===a.id))
  const branchText=g=>g.name+' · '+g.guard
  function warn(message){
    panel.querySelector('.seqError')?.remove()
    const warning=add(panel,'div','seqError',message)
    warning.setAttribute('role','alert')
    btn(warning,'Go to Code',()=>mode('code'))
    warning.scrollIntoView({block:'nearest'})
  }
  function pick(kind,index,focus=true){
    if(!model)return
    if(index<0){kind='actor';index=0}
    selection={kind,index}
    showPanel(true)
    draw()
    const target=kind==='actor'?headers()[index]:messages()[index]?.group
    root.querySelector('.seqSelected')?.classList.remove('seqSelected')
    if(target){
      target.classList.add('seqSelected')
      const r=target.getBoundingClientRect(),c=$('#canvas').getBoundingClientRect()
      if(r.top<c.top+65||r.bottom>c.bottom-32||r.left<c.left||r.right>c.right)focusItem({element:target})
    }
    const item=panel.querySelector('[aria-pressed=true]')
    if(item&&focus){
      item.focus({preventScroll:true})
      const inspector=$('#inspector')
      const y=item.getBoundingClientRect().top-inspector.getBoundingClientRect().top
      if(y<48||y>inspector.clientHeight-240)inspector.scrollTop+=y-65
    }
    live.textContent=item?.textContent||'Sequence updated'
  }
  async function commit(action){
    const previous=root,file=current(),trigger=document.activeElement
    const stale=()=>!previous||root!==previous||code!==source()||current()!==file||conflicted()
    if(panel.inert)return
    panel.inert=true
    try{
      if(stale())throw Error('Resolve the conflict or wait for the current preview first.')
      const change=editSequence(code,action)
      const result=await api('d2',{text:change.code})
      if(stale())throw Error('The diagram changed. Try the edit again.')
      change.verify(result)
      if(change.code===code){panel.inert=false;return pick(change.selection.kind,change.selection.index)}
      pending=change.selection
      editor.dispatch({changes:{from:0,to:code.length,insert:change.code},annotations:isolateHistory.of('full')})
    }catch(error){if(root===previous)warn(error.message)}
    finally{
      panel.inert=!root
      if(root===previous&&panel.contains(trigger))trigger.focus({preventScroll:true})
    }
  }
  function form(title,submit,run,destructive=false){
    // Opening a form replaces the inspector controls. Restore the equivalent
    // trigger on cancel, even when there was no selected timeline entry.
    const trigger=[...panel.querySelectorAll('button')].indexOf(document.activeElement)
    panel.replaceChildren()
    add(panel,'strong','',title)
    const body=add(panel,'div','seqFields')
    const actions=row(panel)
    const cancel=btn(actions,'Cancel',()=>{
      draw()
      const target=panel.querySelectorAll('button')[trigger]||panel.querySelector('[aria-pressed=true]')||panel.querySelector('button')
      target.focus()
    })
    const save=btn(actions,submit,run,'primary')
    body.onkeydown=e=>{
      if(!destructive&&e.key==='Enter'&&e.target.tagName==='INPUT')save.click()
    }
    panel.onkeydown=e=>{if(e.key==='Escape'){e.preventDefault();cancel.click()}}
    if(destructive)cancel.focus()
    return body
  }
  function actor(index){
    const a=model.actors[index]
    const area=form(a?'Rename participant':'Add participant','Save participant',()=>commit({op:'actor',index,name:name.value}))
    const name=field(area,'Participant name',a?.name||'')
    name.select()
  }
  function message(index,src,dst,branch){
    const {messages:list,groups}=model
    const old=src?null:list[index]
    const area=form(branch?'Add branch':old?'Edit message':'Add message',branch?'Create branch':'Save message',()=>{
      const slot=position?.selectedOptions[0]
      const fields={src:from.value,dst:to.value,reply:style.value==='reply',label:label.value,group:destination?.value||slot?.dataset.group||''}
      commit({op:branch?'addBranch':old?'edit':'add',index:slot?+slot.value:index,fields,group:branch?.id,guard:guard?.value})
    })
    const guard=branch&&field(area,'New guard','')
    const from=field(area,'Sender',old?.src||src,actors()),to=field(area,'Receiver',old?.dst||dst,actors())
    btn(area,'Reverse direction',()=>{const a=from.value;from.value=to.value;to.value=a})
    const label=field(area,'Message label',old?.label||'')
    const style=field(area,'Line style',old?.reply?'reply':'request',[['request','Solid request'],['reply','Dashed reply']])
    let position,destination
    if(!branch&&!old){
      position=field(area,'Insert at','',[])
      const slot=(i,group,text)=>{
        const option=new Option(text,i)
        option.dataset.group=group
        position.add(option)
      }
      for(let i=0;i<=list.length;i++){
        const before=list[i-1]?.group,after=list[i]?.group
        if(!before||!after||before!==after&&groups.find(g=>g.id===before)?.family!==groups.find(g=>g.id===after)?.family)
          slot(i,'',i===list.length?'End of sequence':'Before '+(i+1)+' · '+list[i].label)
        if(after)slot(i,after,'In '+groups.find(g=>g.id===after).guard+' · Before '+(i+1))
        if(before&&before!==after)slot(i,before,'End of '+groups.find(g=>g.id===before).guard)
      }
      position.value=index
    }else if(old&&groups.length){
      destination=field(area,'Branch',old.group,[['','Outside alternative'],...groups.map(g=>[g.id,branchText(g)])])
      add(area,'small','','Changing branches moves the message to the end of the destination.')
    }
    ;(guard||label).select()
  }
  function alternative(index,group){
    const area=form(group?'Rename branch':'Wrap messages','Save alternative',()=>commit({
      op:group?'renameBranch':'wrap',index,group:group?.id,name:name.value,guard:guard.value,end:+end?.value}))
    const name=field(area,'Alternative name',group?.name||'Alternative')
    const guard=field(area,'Branch guard',group?.guard||'')
    let end
    if(!group){
      const choices=[]
      for(let i=index;i<model.messages.length&&model.messages[i].group===model.messages[index].group;i++)choices.push([i,i+1+' · '+model.messages[i].label])
      end=field(area,'Through message',index,choices)
    }
    guard.select()
  }
  function annotation(index,kind){
    const m=model.messages[index],old=m.annotations.find(a=>a.kind===kind)
    const area=form((old?'Edit ':'Add ')+kind,'Save '+kind,()=>commit({
      op:'annotation',index,kind,actor:participant.value,value:value.value}))
    const participant=field(area,'Participant',old?.actor||m.src,actors())
    const initial=old?.text||''
    const value=field(area,kind==='note'?'Note text':'Wait description',kind==='wait'?initial.replace(/^Wait · /,''):initial)
    add(area,'small','','Shown before message '+(index+1)+'. Moves with this message.')
    value.select()
  }
  function activation(index){
    const m=model.messages[index]
    const area=form('Add activation','Save activation',()=>commit({
      op:'span',index,actor:participant.value,end:+end.value}))
    const participant=field(area,'Active participant',m.dst,actors().filter(([id])=>[m.src,m.dst].includes(id)))
    const choices=[]
    for(let i=index;i<model.messages.length&&model.messages[i].group===m.group;i++)
      choices.push([i,i+1+' · '+model.messages[i].label])
    const end=field(area,'Through message',index,choices)
    add(area,'small','','Choose an end message involving this participant in the same branch.')
    participant.focus()
  }
  function remove(action,items,title){
    const area=form(title,'Confirm removal',()=>commit(action),true)
    add(area,'small','',items.length+' dependent messages will be removed.')
    for(const item of items)add(area,'div','',item.src+' → '+item.dst+' · '+item.label)
  }
  function tools(index,kind,group){
    const {messages:list,actors:people}=model
    let actions=row(panel)
    const act=(label,op,extra={},disabled=false)=>btn(actions,label,()=>commit({op,index,...extra})).disabled=disabled
    if(kind==='actor'){
      const a=people[index]
      btn(actions,'Rename',()=>actor(index))
      act('Move left','moveActor',{to:index-1},!index)
      act('Move right','moveActor',{to:index+1},index===people.length-1)
      btn(actions,'Remove',()=>remove({op:'removeActor',index},list.filter(m=>m.src===a.id||m.dst===a.id),'Remove '+a.name+'?')).disabled=people.length===1
      return
    }
    const m=list[index]
    btn(actions,'Edit message',()=>message(index))
    act('Duplicate','duplicate')
    act('Earlier','move',{delta:-1},list[index-1]?.group!==m.group)
    act('Later','move',{delta:1},list[index+1]?.group!==m.group)
    act('Delete message','delete')
    actions=row(panel)
    for(const kind of ['note','wait']){
      const old=m.annotations.find(a=>a.kind===kind)
      btn(actions,(old?'Edit ':'Add ')+kind,()=>annotation(index,kind))
      if(old)act('Remove '+kind,'removeAnnotation',{kind})
    }
    btn(actions,'Add activation',()=>activation(index))
    for(const {key,actor,start,end} of model.spans.filter(s=>s.start<=index&&s.end>=index)){
      const name=actors().find(([id])=>id===actor)[1]
      add(panel,'strong','seqGuard',name+' active · '+(start+1)+'–'+(end+1))
      actions=row(panel)
      actions.setAttribute('role','group')
      actions.setAttribute('aria-label',name+' activation')
      act('Span earlier','moveSpan',{key,delta:-1},list[start-1]?.group!==m.group)
      act('Span later','moveSpan',{key,delta:1},list[end+1]?.group!==m.group)
      act('Remove activation','removeSpan',{key})
    }
    btn(row(panel),group?'Nest alternative':'Wrap in alternative',()=>alternative(index))
    for(const g of ancestry(model.groups,m.group).reverse())branchTools(index,g)
  }
  function branchTools(index,group){
    const list=model.messages,m=list[index]
    add(panel,'strong','seqGuard',branchText(group))
    const actions=row(panel)
    actions.setAttribute('role','group')
    actions.setAttribute('aria-label',branchText(group))
    const {id,family}=group
    const {start,count}=branchRange(model,id)
    const siblings=model.groups.filter(g=>g.family===family)
    btn(actions,'Rename branch',()=>alternative(index,group))
    btn(actions,'Add branch',()=>message(index,m.src,m.dst,group))
    const move=delta=>commit({op:'moveBranch',group:id,delta})
    btn(actions,'Branch earlier',()=>move(-1)).disabled=siblings[0].id===id
    btn(actions,'Branch later',()=>move(1)).disabled=siblings.at(-1).id===id
    btn(actions,'Remove branch',()=>remove({op:'removeBranch',group:id},list.slice(start,start+count),'Remove '+group.guard+'?'))
  }
  function draw(){
    panel.replaceChildren()
    panel.onkeydown=null
    const {actors:people,messages:list,groups}=model
    const options=actors(),names=new Map(options)
    function item(kind,i,label,sub,group){
      const b=btn(panel,(i+1)+'. '+label,()=>pick(kind,i),'seqItem')
      if(sub)add(b,'small','',sub)
      const active=selection?.kind===kind&&i===selection.index
      b.setAttribute('aria-pressed',String(active))
      if(active)tools(i,kind,group)
    }
    const head=row(panel)
    add(head,'strong','stretch','Participants')
    btn(head,'Add participant',()=>actor(people.length))
    options.forEach(([,text],i)=>item('actor',i,text))
    const bar=row(panel)
    add(bar,'strong','stretch','Messages')
    btn(bar,'Add message',()=>message(list.length,people[0].id,(people[1]||people[0]).id),'primary')
    if(!list.length)add(panel,'small','','Add another participant or a message to this participant.')
    if(/^# (?:alt|else) /m.test(code))add(panel,'small','','This copy contains flattened notes. Reimport the original Mermaid or wrap messages in an alternative.')
    list.forEach((m,i)=>{
      const group=groups.find(g=>g.id===m.group)
      const path=ancestry(groups,m.group)
      if(group&&list[i-1]?.group!==m.group)add(panel,'strong','seqGuard',path.map(branchText).join(' › '))
      const detail=[names.get(m.src)+' → '+names.get(m.dst)]
      if(m.reply)detail.push('Reply')
      for(const n of m.annotations)detail.push(names.get(n.actor)+' · '+n.text)
      for(const span of model.spans)if(span.start===i)detail.push(names.get(span.actor)+' active through '+(span.end+1))
      item('message',i,m.label||'Untitled',detail.join(' · '),group)
    })
  }
  function interactions(){
    const nodes=headers(),edges=messages()
    nodes.forEach((el,i)=>{
      if(!el)return
      el.classList.add('seqHeader')
      el.onpointerdown=e=>start(e,i,true)
    })
    edges.forEach((edge,i)=>{
      if(!edge.group)return
      edge.group.classList.add('seqMessage')
      edge.group.onclick=()=>pick('message',i)
    })
    const lines=root.d2.edges.filter(e=>e.dstArrow==='none'&&e.srcArrow==='none')
    lines.forEach(line=>{
      const i=model.actors.findIndex(a=>a.id===line.src)
      if(!line.group||i<0)return
      line.group.classList.add('seqLife')
      // A dashed one-pixel line needs a continuous pointer target. It is
      // attached only after the export SVG has been serialized.
      const path=line.group.querySelector('path.connection')
      if(path){
        const hit=document.createElementNS('http://www.w3.org/2000/svg','path')
        hit.setAttribute('class','edge-hit')
        hit.setAttribute('d',path.getAttribute('d'))
        line.group.append(hit)
      }
      line.group.onpointerdown=e=>start(e,i,false)
    })
    function start(e,i,header){
      if(e.button||drag||e.target.closest('a'))return
      e.preventDefault()
      const indicator=add(document.body,'div','seqDrop')
      indicator.hidden=true
      let target=i,gap=edges.length
      const move=event=>{
        if(Math.hypot(event.clientX-e.clientX,event.clientY-e.clientY)<5)return
        const centers=nodes.map(n=>{const r=n.getBoundingClientRect();return r.x+r.width/2})
        target=centers.reduce((k,x,j)=>Math.abs(x-event.clientX)<Math.abs(centers[k]-event.clientX)?j:k,0)
        gap=edges.filter(edge=>edge.group?.getBoundingClientRect().bottom<event.clientY).length
        const rect=root.getBoundingClientRect()
        indicator.hidden=false
        indicator.textContent=header?'Move to position '+(target+1):'Message '+(gap+1)+' → '+model.actors[target].name
        Object.assign(indicator.style,header?{left:centers[target]+'px',top:rect.top+'px'}:{left:rect.left+'px',width:rect.width+'px',top:event.clientY+'px'})
      }
      const stop=()=>{
        window.removeEventListener('pointermove',move)
        window.removeEventListener('pointerup',finish)
        window.removeEventListener('pointercancel',stop)
        window.removeEventListener('keydown',escape)
        indicator.remove()
        drag=null
      }
      const escape=event=>{if(event.key==='Escape')stop()}
      const finish=()=>{
        stop()
        if(indicator.hidden)return pick('actor',i)
        if(header)return commit({op:'moveActor',index:i,to:target})
        showPanel(true)
        message(gap,model.actors[i].id,model.actors[target].id)
      }
      drag=stop
      window.addEventListener('pointermove',move)
      window.addEventListener('pointerup',finish)
      window.addEventListener('pointercancel',stop)
      window.addEventListener('keydown',escape)
    }
  }
  return {
    invalidate(reset){
      drag?.()
      panel.inert=true
      root=null;model=null
      if(reset){selection=pending=null;panel.hidden=true;live.textContent='';document.body.classList.remove('seqMode')}
    },
    render(svg,text){
      const active=!!svg.d2.sequence&&nativeName(current())
      const opening=active&&panel.hidden
      document.body.classList.toggle('seqMode',active)
      panel.hidden=!active
      if(!active)return
      if(opening&&document.body.classList.contains('v2')&&innerWidth>800)showPanel(true)
      $('#inspectorBody').hidden=true
      root=svg;code=text;panel.inert=false
      panel.replaceChildren()
      try{
        model=parseSequence(text)
        verifySequence(model,svg.d2)
      }catch(error){model=null;warn(error.message);return}
      interactions()
      if(pending){
        const {kind,index}=pending
        pending=null
        pick(kind,index)
      }else draw()
    }
  }
}
