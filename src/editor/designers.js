import {isolateHistory} from '@codemirror/commands'
import {readDesign,planEntity,addRelationship,removeRelationship,verifyDesign,relations,constraints} from '../core/designers.mjs'
import {$,add,button,input} from './studio-controls.js'

function picker(parent,label,options,current){
  const select=input(parent,label,'','select')
  for(const [key,title] of options)select.add(new Option(title,key))
  if(current!=null)select.value=current
  return select
}
const visibility=[['+','Public'],['-','Private'],['#','Protected'],['','Default']]
const keys=constraints.map(c=>[c,c?c[0].toUpperCase()+c.slice(1).replace('-',' '):'None'])

export function setupDesigners({api,source,editor,conflicted,dialog,current,graph,notify}){
  for(const uml of [false,true]){
    const trigger=button($('#designTools'),uml?'UML classes':'Database tables',()=>{
      try{open(uml,trigger)}catch(e){notify(e.message)}
    },uml?'Blocks':'ListChecks')
    trigger.id=uml?'classDesigner':'tableDesigner'
  }
  function open(uml,trigger){
    const file=current(),text=source()
    if(!file||!graph()||graph().sequence||/^# @flowchart /m.test(text))return notify('Open an architecture or simple diagram first.')
    const {entities,links}=readDesign(text,uml)
    const noun=uml?'class':'table',member=uml?'member':'column'
    const before=document.activeElement
    const panel=dialog(uml?'UML class designer':'Database designer')
    const modal=$('#studioDialog')
    // The close event arrives a frame late. Leave focus alone if the user has
    // already moved on, or Enter would reopen this designer.
    modal.addEventListener('close',()=>{
      if(!modal.open&&[before,document.body].includes(document.activeElement))trigger.focus()
    },{once:true})
    const root=add(panel,'div','schemaDesigner')
    const choices=[['','New '+noun],...entities.map(e=>[e.id,e.label===e.id?e.id:e.label+' · '+e.id]),[':link','Relationships']]
    const selected=$('#drawing .selected[data-id]')?.dataset.id
    const select=picker(root,'Edit',choices,entities.some(e=>e.id===selected)?selected:'')
    const content=add(root,'div','schemaBody')
    const error=add(root,'div','error')
    const preview=add(root,'div','schemaPreview')
    const actions=add(root,'div','schemaActions')
    let pending=false
    function reset(){
      error.textContent=''
      preview.replaceChildren()
      actions.replaceChildren()
    }
    function render(){
      reset()
      content.replaceChildren()
      button(actions,'Cancel',()=>modal.close(),null,'outline')
      if(select.value===':link')relationship()
      else entity(entities.find(e=>e.id===select.value))
    }
    select.onchange=render
    root.oninput=()=>{error.textContent='';preview.replaceChildren()}
    function prepare(run){
      error.textContent=''
      preview.replaceChildren()
      try{run()}catch(e){error.textContent=e.message}
    }
    function confirm(changes,run){
      if(!changes.length)return run()
      add(preview,'strong','','Affected relationships')
      const list=add(preview,'ul')
      for(const item of changes)add(list,'li','',item)
      button(preview,'Confirm changes',run,'CheckCircle2','primary').focus()
    }
    async function apply(next,options){
      if(pending)return
      pending=true
      root.inert=true
      root.setAttribute('aria-busy','true')
      const check=code=>api('d2',{text:code,check:true,previewLayout:'elk',includeMembers:true})
      try{
        const before=await check(text),after=await check(next)
        if(!modal.open||!root.isConnected)return
        if(file!==current()||text!==source()||conflicted())throw Error('Diagram changed. Reopen the designer.')
        verifyDesign(before,after,{...options,uml})
        modal.close()
        editor.dispatch({changes:{from:0,to:text.length,insert:next},annotations:isolateHistory.of('full')})
      }catch(e){error.textContent=e.message}
      finally{
        root.inert=false
        root.removeAttribute('aria-busy')
        pending=false
        if(error.textContent){error.tabIndex=-1;error.focus()}
      }
    }
    function entity(original){
      if(original?.locked)return add(content,'p','','Use Code for this custom declaration.')
      const caps=uml?'Class':'Table'
      const id=input(content,caps+' ID',original?.id)
      id.readOnly=!!original
      id.placeholder=uml?'Order':'orders'
      const label=input(content,'Display name',original?.label)
      label.placeholder='Use the ID'
      const jump=picker(content,uml?'Find member':'Find column',[['','Choose a '+member]])
      const list=add(content,'div','schemaMembers')
      const rows=[]
      jump.onchange=()=>{
        const item=rows[jump.selectedIndex-1]
        if(item){item.name.focus();item.name.select()}
        jump.selectedIndex=0
      }
      function row(data={}){
        preview.replaceChildren()
        const group=add(list,'fieldset')
        const legend=add(group,'legend')
        const name=input(group,uml?'Name or signature':'Column name',data.name)
        name.placeholder=uml?'id or submit()':'id'
        const type=input(group,uml?'Return or field type':'Data type',data.type)
        type.placeholder=uml?'int or void':'int'
        const option=uml?picker(group,'Visibility',visibility,data.visibility):picker(group,'Constraint',keys,data.constraint)
        const item={data,name,type,option,legend}
        rows.push(item)
        name.oninput=()=>jump.options[rows.indexOf(item)+1].text=name.value||legend.textContent
        item.remove=button(group,'Remove',()=>{
          const i=rows.indexOf(item)
          rows.splice(i,1)
          group.remove()
          number()
          preview.replaceChildren()
          const target=rows[i]?.name||rows.at(-1)?.name||another
          target.focus()
        },'Trash2','textButton')
        number()
        return name
      }
      function number(){
        jump.parentElement.hidden=rows.length<2
        jump.length=1
        rows.forEach(({legend,remove,name},i)=>{
          legend.textContent=(uml?'Member ':'Column ')+(i+1)
          remove.setAttribute('aria-label','Remove '+member+' '+(i+1))
          jump.add(new Option(name.value||legend.textContent,String(i)))
        })
      }
      const another=button(content,'Add '+member,()=>row().focus(),'Plus','outline')
      if(original)original.members.forEach(row)
      else row()
      button(actions,'Save '+noun,()=>prepare(()=>{
        const members=rows.map(({data,name,type,option})=>({
          field:data.field,name:name.value.trim(),type:type.value.trim(),
          visibility:uml?option.value:'',constraint:uml?'':option.value
        }))
        const draft={id:id.value.trim(),label:label.value.trim(),members}
        if(!original&&graph()?.nodes.has(draft.id))throw Error('That ID is already in use.')
        const plan=planEntity(text,uml,original,draft)
        confirm(plan.affected,()=>apply(plan.text,{draft,plan}))
      }),'CheckCircle2','primary')
    }
    function relationship(){
      const choices=entities.filter(e=>!e.locked).flatMap(e=>uml?[[e.id,e.id]]:
        e.members.map(m=>[e.id+'.'+m.name,e.id+'.'+m.name+(m.constraint?' · '+m.constraint:'')]))
      if(choices.length<2)return add(content,'p','',uml?'Add two classes first.':'Add at least two columns first.')
      const src=picker(content,uml?'From class':'From column',choices)
      const dst=picker(content,uml?'To class':'Referenced column',choices,choices[1][0])
      const kind=uml?picker(content,'Relationship type',Object.keys(relations).filter(k=>k!=='References').map(k=>[k,k])):null
      const label=input(content,'Relationship label')
      button(actions,'Add relationship',()=>prepare(()=>{
        const next=addRelationship(text,uml,src.value,dst.value,kind?.value||'References',label.value.trim())
        apply(next,{added:[src.value,dst.value]})
      }),'Plus','primary')
      const known=new Set(choices.map(c=>c[0]))
      const existing=links.filter(l=>known.has(l.src)&&known.has(l.dst))
      if(existing.length)add(content,'strong','','Existing relationships')
      for(const link of existing){
        const line=add(content,'div','schemaLink')
        add(line,'span','',link.entry.key+(link.entry.value?' · '+link.entry.value:''))
        button(line,'Remove',()=>prepare(()=>confirm(['Remove '+link.entry.key],()=>prepare(()=>{
          apply(removeRelationship(text,link),{deleted:[link.src,link.dst]})
        }))),'Trash2','textButton').setAttribute('aria-label','Remove '+link.entry.key)
      }
    }
    render()
    select.focus()
  }
}
