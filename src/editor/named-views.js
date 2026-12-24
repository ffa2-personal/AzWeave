import {isolateHistory} from '@codemirror/commands'
import {presets,readViews,writeViews,resolveNamed} from '../core/named-views.mjs'
import {readStory} from '../core/story-source.mjs'
import {selectView} from '../core/architecture-views.mjs'
import {$,add,button,input} from './studio-controls.js'

export function setupNamedViews({source,editor,conflicted,dialog,page,current,explorer}){
  const picker=$('#perspective'),modal=$('#studioDialog')
  const manage=button($('#explorer .panelHead'),'Save view',edit,'Pencil','outline')
  manage.id='manageViews'
  picker.after(manage)
  const group=add(picker,'optgroup')
  group.label='Saved views'
  let views=[],pending
  function selected(id){return views.find(v=>v.id===id)}
  const snapshot=explorer.configureViews({
    resolve(graph,id,extra){
      const view=selected(id)
      return view&&resolveNamed(graph,view,extra)
    },
    update(){
      const before=picker.value
      try{views=readViews(source())}catch{views=[]}
      group.replaceChildren(...views.map(v=>new Option(v.name,v.id)))
      group.disabled=group.hidden=!views.length
      const resume=pending
      pending=null
      const value=resume?.id??before
      picker.value=value
      if(!picker.value)picker.value='full'
      if(resume&&resume.file===current()&&resume.code===source()){
        explorer.open(null,true)
        page('explore')
        picker.focus()
      }
    }
  })
  function edit(){
    const before=source(),file=current(),{graph,selection,collapsed}=snapshot()
    const original=selected(picker.value)
    const panel=dialog('Save view')
    const box=add(panel,'div','viewForm')
    const name=input(box,'View name',original?.name)
    name.maxLength=64
    name.placeholder='Deployment'
    const rule=input(box,'Visibility rule','','select')
    for(const key of presets)rule.add(new Option(key==='selection'?'Selected components only':key[0].toUpperCase()+key.slice(1)+' + adjustments',key))
    rule.value=original?.preset||'selection'
    add(box,'p','','Choose components to include. Groups containing them stay visible. The current folds are saved with the view.')
    const actions=add(box,'div','viewActions')
    const choices=add(box,'div','viewChoices')
    choices.setAttribute('role','group')
    choices.setAttribute('aria-label','Included components')
    const boxes=new Map()
    const summary=add(box,'small')
    summary.setAttribute('role','status')
    function count(){
      const size=[...boxes.values()].filter(el=>el.checked).length
      summary.textContent=size+' of '+boxes.size+' selected · '+collapsed.size+' folded'
    }
    function select(ids){
      for(const [id,el] of boxes)el.checked=ids.has(id)
      count()
    }
    function matching(){
      return rule.value==='selection'?new Set():selectView(graph,rule.value).included
    }
    button(actions,'All',()=>select(graph.nodes),null,'outline')
    button(actions,'None',()=>select(new Set()),null,'outline')
    button(actions,'Current view',()=>select(selection.included),null,'outline')
    rule.onchange=()=>{if(rule.value!=='selection')select(matching())}
    for(const [id,node] of graph.nodes){
      const row=add(choices,'label','checkRow')
      const el=add(row,'input')
      el.type='checkbox'
      el.value=id
      el.onchange=count
      add(row,'span','',node.label&&node.label!==id?node.label+' · '+id:id)
      boxes.set(id,el)
    }
    select(selection.included)
    if(original){
      const notice=resolveNamed(graph,original).notice
      if(notice)add(box,'p','',notice+' Saving records the current selection.')
    }
    const error=add(box,'p','error')
    const footer=add(box,'div','viewActions')
    function apply(next,id){
      if(current()!==file||source()!==before||conflicted())throw Error('Diagram changed. Reopen Save view.')
      readViews(before)
      const code=writeViews(before,next)
      modal.close()
      if(code===before)return
      pending={file,code,id}
      editor.dispatch({changes:{from:0,to:before.length,insert:code},annotations:isolateHistory.of('full')})
    }
    function save(copy){
      try{
        const label=name.value.trim()
        if(!label)throw Error('Enter a view name.')
        const changed=copy?null:original
        if(views.some(v=>v!==changed&&v.name.toLowerCase()===label.toLowerCase())||
          presets.includes(label.toLowerCase()))throw Error('Choose a distinct view name.')
        const ids=new Set([...boxes].filter(([,el])=>el.checked).map(([id])=>id))
        if(!ids.size)throw Error('Select at least one component.')
        let n=1
        while(selected('view-'+n))n++
        const base=matching()
        const view={id:changed?.id||'view-'+n,name:label,preset:rule.value,
          include:[...ids].filter(id=>!base.has(id)),exclude:[...base].filter(id=>!ids.has(id)),collapsed:[...collapsed]}
        apply(changed?views.map(v=>v===changed?view:v):[...views,view],view.id)
      }catch(e){error.textContent=e.message}
    }
    button(footer,original?'Update view':'Save view',()=>save(false),'CheckCircle2','primary')
    if(original){
      button(footer,'Save as new',()=>save(true),'Plus','outline')
      button(footer,'Delete view',()=>{
        try{
          if(readStory(before).some(scene=>scene.view===original.id))throw Error('Choose another view for the linked story scenes before deleting.')
          if(confirm('Delete “'+original.name+'” from this diagram?'))apply(views.filter(v=>v!==original),'full')
        }catch(e){error.textContent=e.message}
      },'Trash2','outline')
    }
    name.focus()
    name.select()
  }
}
