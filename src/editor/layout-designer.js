import {isolateHistory} from '@codemirror/commands'
import {layoutSignature} from '../core/layout-options.mjs'
import {contrast,gridDraft,gridPins,inspectLayout,styleDraft,styleProps} from '../core/layout-designer.mjs'
import {buildD2} from './d2-view.js'
import {$,add,button,input,connectionLabel,nodeNames} from './studio-controls.js'

function choose(parent,label,choices){
  const select=input(parent,label,'','select')
  for(const [id,title] of choices)select.add(new Option(title,id))
  return select
}

export function setupCanvasTools({graph,dialog,api,current,source,editor,conflicted,notify}){
  const tools=$('#designTools')
  button(tools,'Shared styles',()=>open('Shared styles',styles),'Blocks')
  button(tools,'Grid layout',()=>open('Grid layout',grid),'Box')
  function open(title,designer){
    const base=graph(),before=source(),file=current()
    if(!base||!base.nodes.size)return notify('Add items to the diagram first.')
    if(base.sequence)return notify('Edit sequence diagrams through the Sequence panel.')
    if(designer===grid&&/^# @flowchart .*"lanes":\s*\[\s*\{/m.test(before))return notify('Remove swimlanes before applying a grid.')
    const popup=$('#studioDialog'),fields=add(dialog(title),'div','layoutDesigner')
    const status=add(fields,'p','error')
    try{
      const form=add(fields,'div','layoutFields')
      const layout=inspectLayout(before,base.edges)
      const draft=designer({form,before,base,layout,reset})
      if(!draft)return
      const result=add(fields,'div','layoutResult'),actions=add(fields,'div','layoutActions')
      result.setAttribute('role','status')
      button(actions,'Cancel',()=>popup.close(),null,'outline')
      const preview=button(actions,'Preview',show,'Search','outline')
      const save=button(actions,'Apply',apply,'CheckCircle2','primary')
      let version=0,next
      form.addEventListener('input',reset)
      form.addEventListener('change',reset)
      reset()
      function reset(){
        version++
        next=null
        status.textContent=''
        save.disabled=true
        result.replaceChildren()
      }
      function check(){
        if(before!==source()||current()!==file||conflicted())throw Error('Diagram changed. Close and reopen this tool.')
      }
      async function show(){
        reset()
        const ticket=version
        preview.disabled=true
        try{
          check()
          const {text,summary,verify,blocked}=draft()
          result.textContent='Rendering preview…'
          // A grid arranges shapes again; shared styles keep the arrangement shown.
          const response=await api('d2',{text,...designer===grid?{fresh:true}:{}})
          if(ticket!==version||!fields.isConnected||!popup.open)return
          check()
          if(layoutSignature({shapes:[...base.nodes.values()],edges:base.edges})!==layoutSignature({...response,model:undefined}))
            throw Error('This edit changes diagram items or connections. Check the declarations in Code.')
          verify?.(response)
          const drawing=buildD2(response)
          drawing.setAttribute('aria-hidden','true')
          drawing.setAttribute('inert','')
          result.replaceChildren()
          add(result,'p','',summary)
          add(result,'div','layoutImage').append(drawing)
          if(blocked)throw Error(blocked)
          next=text
          save.disabled=false
          save.focus()
        }catch(e){
          if(ticket===version){
            if(!result.children.length)result.replaceChildren()
            status.textContent=e.message
            status.scrollIntoView({block:'nearest'})
          }
        }finally{preview.disabled=false}
      }
      function apply(){
        if(!next)return
        try{
          check()
          popup.close()
          if(before!==next)editor.dispatch({changes:{from:0,to:before.length,insert:next},annotations:isolateHistory.of('full')})
        }catch(e){status.textContent=e.message}
      }
    }catch(e){status.textContent=e.message}
  }
}

function styles({form,before,base,layout}){
  const names=nodeNames(base.nodes)
  const choices=[...base.nodes.values(),...base.edges]
  const selected=new Set([...document.querySelectorAll('#drawing g.selected,#drawing g.inspected')].map(g=>g.dataset.id))
  const available=choose(form,'Style',[['','New style'],...[...layout.styles].map(name=>[name,name])])
  const name=input(form,'Style name')
  name.placeholder='Example: primary_step'
  const colors=add(form,'div','layoutColors')
  const inputs=styleProps.map((field,i)=>{
    const label=['Fill','Line','Text'][i]
    const stack=add(colors,'div')
    const el=input(stack,label)
    el.placeholder='#225588'
    const swatch=add(stack,'input','layoutSwatch')
    swatch.type='color'
    swatch.setAttribute('aria-label',label+' picker')
    swatch.oninput=()=>el.value=swatch.value
    return [field,el,swatch]
  })
  const warning=add(form,'p','layoutHint')
  warning.setAttribute('role','status')
  const scope=choose(form,'Match',[['selection','Selected items'],['nodes','All shapes'],['connectors','All connectors']])
  const items=add(form,'div','layoutItems')
  const rows=choices.map(item=>{
    const {id}=item,edge=!!item.src
    const row=add(items,'label','layoutItem')
    const pick=add(row,'input')
    pick.type='checkbox'
    const title=add(row,'span','',edge?connectionLabel(item,names):names(id))
    const detail=add(title,'small')
    const existing=layout.get(id+'.class')
    const local=styleProps.filter(field=>layout.get(id+'.style.'+field))
    return {id,edge,pick,detail,existing,local,selected:selected.has(id)||item.group?.classList?.contains('inspected')}
  })
  function refresh(){
    for(const [,el,swatch] of inputs){
      const valid=/^#[\da-f]{6}$/i.test(el.value)
      swatch.hidden=!valid
      if(valid)swatch.value=el.value
    }
    const fill=inputs[0][1].value.trim(),ink=inputs[2][1].value.trim()
    const ratio=contrast(fill,ink)
    let low=ratio!==null&&ratio<4.5
    for(const {id,detail,pick,existing,local} of rows){
      const source=existing||name.value.trim()||'new style'
      const props=inputs.filter(([field,el])=>el.value.trim()&&!local.includes(field)).map(([field])=>field)
      detail.textContent=[id,existing&&existing!==name.value?existing:pick.checked&&props.length?source+' → '+props.join(', '):'',local.length?'Local → '+local.join(', '):''].filter(Boolean).join(' · ')
      if(pick.checked){
        const actual=contrast(layout.get(id+'.style.fill')||fill,layout.get(id+'.style.font-color')||ink)
        if(actual!==null&&actual<4.5)low=true
      }
    }
    warning.textContent=low?'Low contrast. Choose text and fill colors with at least 4.5:1 contrast.':'Local properties take precedence over shared colors.'
  }
  function match(){
    for(const row of rows){
      row.pick.disabled=!!row.existing
      row.pick.checked=row.existing?row.existing===available.value:
        scope.value==='selection'?!!row.selected:(scope.value==='connectors')===row.edge
    }
    refresh()
  }
  function load(){
    const style=available.value
    name.value=style
    name.readOnly=!!style
    scope.value='selection'
    inputs.forEach(([key,el],i)=>el.value=style?layout.get('classes.'+style+'.style.'+key):['#e8f0ff','#1755c5','#182436'][i])
    match()
  }
  load()
  available.onchange=load
  scope.onchange=match
  form.addEventListener('input',refresh)
  name.focus()
  return ()=>{
    const targets=rows.filter(r=>r.pick.checked).map(r=>r.id)
    const style=name.value.trim()
    if(!available.value&&layout.styles.has(style))throw Error('Choose the existing style from the Style list.')
    const properties=Object.fromEntries(inputs.map(([field,el])=>[field,el.value.trim()]))
    for(const field of styleProps)if(!properties[field]&&layout.get('classes.'+style+'.style.'+field))
      throw Error('Enter a replacement color for '+field+'.')
    return {text:styleDraft(before,layout,{name:style,properties,targets}),summary:style+' · '+targets.length+' matching items. '+warning.textContent}
  }
}

function grid({form,before,base,layout,reset}){
  const groups=[...base.nodes.values()].filter(item=>item.group)
  if(!groups.length){
    add(form,'p','','Use Groups to create a group first. Then arrange its items in rows or columns.')
    return
  }
  const names=nodeNames(base.nodes)
  const group=choose(form,'Group',groups.map(({id})=>[id,names(id)]))
  const selected=$('#drawing g.cluster.inspected')?.dataset.id
  if(selected)group.value=selected
  const axis=choose(form,'Arrange by',[['grid-columns','Columns'],['grid-rows','Rows'],['remove','Remove grid']])
  const count=input(form,'Count'),gap=input(form,'Gap (px)')
  for(const el of [count,gap])el.type='number'
  count.min=1;gap.min=0;gap.max=500
  const hint=add(form,'p','layoutHint')
  const orderList=add(form,'div','layoutOrder')
  const list=input(orderList,'Item order','','select')
  const move=add(orderList,'div','layoutActions')
  const up=button(move,'Move up',()=>shift(-1),null,'outline')
  const down=button(move,'Move down',()=>shift(1),null,'outline')
  const feedback=add(form,'small')
  feedback.setAttribute('role','status')
  let order,blocked
  function limits(){
    up.disabled=list.selectedIndex<=0
    down.disabled=list.selectedIndex>=order.length-1
  }
  list.onchange=limits
  function shift(step){
    const i=list.selectedIndex,j=i+step
    if(i<0||j<0||j>=order.length)return
    const option=list.options[i]
    option.remove()
    list.add(option,j)
    list.selectedIndex=j
    limits()
    order=[...list.options].map(o=>o.value)
    feedback.textContent=names(option.value)+' · item '+(j+1)+' of '+order.length
    list.focus()
    reset()
  }
  function sync(){
    count.disabled=gap.disabled=orderList.hidden=axis.value==='remove'
    hint.textContent=[axis.value==='grid-columns'?'Items flow down each column.':axis.value==='grid-rows'?'Items flow across each row.':'Keep the current order and manual positions.',blocked].filter(Boolean).join(' ')
  }
  function load(){
    const id=group.value
    order=[...base.nodes.keys()].filter(key=>key.slice(0,key.lastIndexOf('.'))===id&&key.includes('.'))
    const rows=layout.get(id+'.grid-rows'),cols=layout.get(id+'.grid-columns')
    axis.value=rows?'grid-rows':'grid-columns'
    count.max=order.length
    count.value=rows||cols||Math.min(order.length,2)
    gap.value=layout.get(id+'.grid-gap')||32
    list.replaceChildren(...order.map(key=>new Option(names(key),key)))
    list.size=Math.min(6,Math.max(2,order.length))
    list.selectedIndex=0
    limits()
    const pins=gridPins(before,id)
    blocked=pins.length?'Manual positions override layout. Unpin '+pins.join(', ')+' before applying a grid.':''
    feedback.textContent=''
    sync()
  }
  group.onchange=load
  axis.onchange=sync
  load()
  group.focus()
  return ()=>{
    const remove=axis.value==='remove'
    const text=gridDraft(before,{group:group.value,axis:axis.value,count:count.valueAsNumber,gap:gap.valueAsNumber,order,remove})
    return {text,summary:remove?'Remove grid from '+names(group.value):names(group.value)+' · '+count.value+' '+axis.selectedOptions[0].text.toLowerCase()+' · '+gap.value+' px gap',
      blocked:!remove&&blocked,verify:({shapes})=>{
        const ids=new Set(order),actual=shapes.filter(n=>ids.has(n.id)).map(n=>n.id)
        if(!remove&&actual.some((v,i)=>order[i]!==v))throw Error('Declare each group item before its connections to enable this order.')
      }}
  }
}
