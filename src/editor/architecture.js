import {isolateHistory} from '@codemirror/commands'
import {append,unique} from '../core/d2-source.mjs'
import {$,add,button,icon,input} from './studio-controls.js'

export function setupArchitecture({api,current,source,editor,conflicted,dialog,openView}){
  const tools=button($('#designTools'),'Add a boundary',boundary,'Box')
  tools.id='addBoundary'
  const region=add($('#canvas'),'section')
  region.id='blankArchitecture'
  region.setAttribute('aria-labelledby','architectureHeading')
  const card=add(region,'div','architectureCard')
  icon(card,'Network')
  add(card,'h2','','Start your architecture').id='architectureHeading'
  button(card,'Add a service',()=>openView('catalog'),'Plus','primary')
  button(card,'Add a boundary',boundary,'Box','outline')
  button(card,'Define requirements',()=>openView('requirements'),'ListChecks','outline')

  function boundary(){
    const before=source(),file=current(),panel=dialog('Add a boundary')
    const name=input(panel,'Boundary name'),kind=input(panel,'Boundary type')
    name.placeholder='Production'
    kind.placeholder='Subscription'
    name.maxLength=kind.maxLength=100
    const error=add(panel,'p','error')
    const save=button(panel,'Add boundary',apply,'Plus','primary')
    name.focus()
    for(const field of [name,kind])field.onkeydown=e=>{
      if(e.key==='Enter'&&!e.isComposing){e.preventDefault();save.click()}
    }
    async function apply(){
      const label=name.value.trim(),type=kind.value.trim()
      if(!label||!type){
        error.textContent='Enter a boundary name and type.'
        return (!label?name:kind).focus()
      }
      save.disabled=name.disabled=kind.disabled=true
      try{
        const id=unique(before,'zone'),quote=value=>JSON.stringify(value).replaceAll('$','\\$')
        const next=append(before,id+': '+quote(label)+' {boundary: '+quote(type)+'}')
        const result=await api('d2',{text:next,check:true,previewLayout:'elk'})
        if(!$('#studioDialog').open||!save.isConnected)return
        if(current()!==file||source()!==before||conflicted())throw Error('Diagram changed. Reopen Add a boundary.')
        if(!result.model.boundaries.some(b=>b.id===id&&b.boundary===type)||
          !result.shapes.some(s=>s.id===id&&s.label===label))throw Error('Check the boundary name and type.')
        $('#studioDialog').close()
        editor.dispatch({changes:{from:before.length,insert:next.slice(before.length)},annotations:isolateHistory.of('full')})
      }catch(e){error.textContent=e.message}
      finally{save.disabled=name.disabled=kind.disabled=false}
    }
  }
  function render(graph,code){
    tools.hidden=!graph?.model||graph.sequence||/^# @flowchart /m.test(code)
    region.hidden=tools.hidden||graph.nodes.size>0
  }
  render()
  return {render}
}
