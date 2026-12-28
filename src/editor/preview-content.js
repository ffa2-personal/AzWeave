import {isolateHistory} from '@codemirror/commands'
import {isAzWeave,sourceFormat} from '../core/formats.mjs'
import {unique,pin,pins} from '../core/d2-source.mjs'
import {d2Icon} from '../core/azure.js'
import {serviceProperty,services} from '../intelligence/services.mjs'
import {editLabel} from './node-label.js'
import {$,add,button,input,tool} from './studio-controls.js'

const definitions={
  text:['Text','Section heading','FileText'],
  markdown:['Markdown','## Business objective\n\nDescribe the outcome here.\n\n- First success criterion','BookOpen'],
  table:['Markdown table','| Measure | Definition |\n| --- | --- |\n| Orders | Distinct order IDs |','ListChecks'],
  code:['Code','SELECT Region, SUM(NetSales) AS Revenue\nFROM dbo.Orders\nGROUP BY Region;','FileCode'],
  note:['Sticky note','Discuss with the team','Pencil']
}
export function setupContent(app){
  const {dialog,api,current,source,editor,visual,notify,graph,added,conflicted,mode,insertService}=app
  const popup=$('#studioDialog')
  const data=()=>graph()?.content||{}
  const block=id=>data().blocks?.find(b=>b.id===id)
  const title=b=>definitions[b.format]?.[0]||'Content'
  const supported=()=>current()&&!graph()?.sequence&&!/^# @flowchart /m.test(source())
  const check=(text,name)=>{
    if(current()!==name||source()!==text||conflicted())throw Error('The diagram changed. Reopen this action against the latest preview.')
  }
  function commit(next,id){
    if(id)added(id)
    editor.dispatch({changes:{from:0,to:editor.state.doc.length,insert:next},annotations:isolateHistory.of('full')})
  }
  function preview(text,edit){
    return api('studioPreview',{text,format:sourceFormat(current()),edit})
  }
  // A block added in Studio goes where it was dropped, or beside the drawing,
  // and every shape keeps the place it has on screen. The arrangement is not
  // laid out again; Reapply layout does that when asked.
  function beside(text){
    const nodes=[...graph()?.nodes?.values()||[]]
    if(!nodes.length||$('#drawing [data-lane]'))return {text}
    const positions=Object.fromEntries(nodes.filter(n=>!n.group).map(n=>[n.id,[Math.round(n.pos.x),Math.round(n.pos.y)]]))
    return {text:pin(text,{...pins(text),...positions}),
      position:[Math.round(Math.max(...nodes.map(n=>n.pos.x+n.width))+64),Math.round(Math.min(...nodes.map(n=>n.pos.y)))]}
  }
  function create(kind,position){
    if(!supported())return notify('Standalone blocks require a simple diagram or architecture.')
    const [label,content]=definitions[kind]
    const original=source(),file=current()
    const id=unique(original,kind==='note'?'sticky_note':kind+'_block')
    const format=kind==='note'?'text':kind==='table'?'markdown':kind
    const kept=beside(original)
    position??=kept.position
    editLabel({id},{...app,create:{title:label,content,format,language:format==='code'?'sql':null,
      preview:fields=>preview(kept.text,{kind:'content',action:{...fields,op:'create',format:kind==='note'?'note':fields.format,position}})},
      commit(next){check(original,file);commit(next,id)}})
  }
  async function apply(edit,guard,button){
    const text=source(),name=current()
    if(button)button.disabled=true
    try{
      const next=await preview(text,edit)
      if(guard&&!guard())return
      check(text,name)
      commit(next.text)
      return true
    }finally{if(button)button.disabled=false}
  }
  function explain(from,to,reverse=false){
    const b=block(from)
    if(!b)return false
    const original=source(),file=current()
    const panel=dialog('Link an explanation')
    add(panel,'p','',from+' explains another item. A dotted line stays out of the runtime graph.')
    const target=input(panel,'Explains','','select')
    for(const n of graph().nodes.values())if(n.id!==from)target.add(new Option((n.label||n.id).slice(0,60)+' · '+n.id,n.id))
    if(to)target.value=to
    const normal=button(panel,'Draw a regular arrow instead',()=>{
      try{check(original,file);popup.close();visual.connect(reverse?target.value:from,reverse?from:target.value,true)}
      catch(e){notify(e.message)}
    },'MoveRight','textButton')
    const error=add(panel,'p','error')
    const save=button(panel,'Add explanatory link',async()=>{
      try{
        check(original,file)
        if(await apply({kind:'explanation',action:{op:'add',from,to:target.value}},()=>popup.open&&save.isConnected,save))popup.close()
      }catch(e){error.textContent=e.message}
    },'Link','primary')
    if(!target.length){
      error.textContent='Add another object first.'
      normal.disabled=save.disabled=true
    }
    target.focus()
    return true
  }
  function controls(piece,n,b,edit){
    button(piece,'Edit content',edit,'Pencil','outline')
    const width=input(piece,'Width',Math.round(n.width))
    width.type='number';width.min=40;width.max=4000
    const originalWidth=width.value
    width.onkeydown=e=>{if(e.key==='Escape')width.value=originalWidth}
    const err=add(piece,'small','error')
    const change=button(piece,'Apply width',async()=>{
      try{await apply({kind:'content',action:{op:'resize',id:n.id,width:width.valueAsNumber}},()=>piece.isConnected,change)}
      catch(e){err.textContent=e.message}
    },'PanelRight','textButton')
    add(piece,'p','','Height follows the content. Visible in the diagram and its exports.')
    const links=add(piece,'div','explanationList')
    for(const item of data().explanations||[]){
      if(item.from!==n.id&&item.to!==n.id)continue
      const row=add(links,'div')
      add(row,'span','',(item.broken?'Missing · ':'')+(item.from===n.id?'Explains '+item.to:'Explained by '+item.from))
      const remove=tool(row,'Remove explanation',()=>apply({kind:'explanation',action:{op:'remove',from:item.from,to:item.to}},()=>piece.isConnected,remove).catch(e=>err.textContent=e.message),'Trash2')
    }
    button(piece,'Link explanation',()=>explain(n.id),'Link','outline')
    button(piece,'Duplicate block',()=>{visual.select(n.id);visual.nodeAction('duplicate')},'FileText','textButton')
    button(piece,'Remove block',()=>{
      const text=source(),file=current()
      const host=dialog('Remove '+n.id+'?')
      add(host,'p','','Check private documentation before removal. You can undo the source change in Design.')
      const message=add(host,'div','error')
      button(host,'Cancel',()=>popup.close(),null,'outline')
      const confirm=button(host,'Remove block',async()=>{
        try{
          check(text,file)
          if(await apply({kind:'content',action:{op:'remove',id:n.id}},()=>popup.open&&confirm.isConnected,confirm))popup.close()
        }catch(e){message.textContent=e.message}
      },'Trash2','outline')
    },'Trash2','textButton')
    if(data().notice)err.textContent=data().notice
  }
  async function service(s,position){
    const original=source(),file=current()
    const id=unique(original,s.icon.split(':')[1].replaceAll('-','_'))
    const declaration=id+': '+JSON.stringify(s.title)+' {'+serviceProperty(s.icon,isAzWeave(file))+'}'
    let next=insertService(original,id,declaration)
    if(position)next=pin(next,{...pins(next),[id]:position})
    const result=await api('checkDraft',{text:next})
    check(original,file)
    if(!result.shapes.some(n=>n.id===id&&n.icon===s.icon))throw Error('Could not verify service. Inspect Code.')
    commit(next,id)
  }
  const panel=add($('#work'),'section','insertPanel')
  panel.hidden=true
  panel.setAttribute('aria-label','Insert objects')
  const head=add(panel,'div','insertHead')
  add(head,'strong','','Insert')
  const hide=()=>{panel.hidden=true;$('#insertObjects')?.setAttribute('aria-expanded','false')}
  tool(head,'Close Insert',()=>{hide();$('#insertObjects').focus()},'PanelRight')
  const search=add(panel,'input')
  search.type='search';search.placeholder='Search services, content, shapes…'
  search.setAttribute('aria-label','Search insert tools')
  const cats=add(panel,'div','insertCats'),list=add(panel,'div','insertGrid')
  let cat='All',commands=[],drag,context
  const entries=Object.entries(definitions).map(([k,[name,,ic]])=>({name,ic,kind:'Content',drop:pos=>create(k,pos)}))
  for(const s of services)entries.push({name:s.title,kind:'Services',terms:[s.service,s.icon,s.role,s.resource?.type,s.description].join(' '),image:d2Icon(s.icon)?.src,drop:pos=>service(s,pos)})
  function run(item,point){
    let latest=[]
    try{latest=JSON.parse(localStorage.getItem('preview.recent')||'[]')}catch{}
    localStorage.setItem('preview.recent',JSON.stringify([...new Set([item.name,...latest])].slice(0,4)))
    hide()
    if(item.drop)Promise.resolve(item.drop(point)).catch(e=>notify(e.message))
    else item.run()
  }
  function refresh(){
    list.replaceChildren()
    for(const el of cats.children)el.setAttribute('aria-pressed',String(el.textContent===cat))
    const query=search.value.toLowerCase().trim()
    const items=[...entries,...commands]
    const rows=items.filter(item=>(cat==='All'||cat===item.kind)&&query.split(/\s+/).every(k=>(item.name+' '+(item.terms||'')).toLowerCase().includes(k)))
    function group(name,values){
      if(!values.length)return
      add(list,'h3','',name)
      for(const item of values){
        const btn=button(list,item.name,()=>run(item,context),item.ic,'insertTile')
        if(item.image){
          const image=document.createElement('img');image.src=item.image;image.alt='';btn.prepend(image)
        }
        if(item.drop&&document.body.dataset.mode!=='code'){
          btn.draggable=true
          btn.ondragstart=e=>{drag=item;e.dataTransfer.setData('application/x-azweave-insert','insert');e.dataTransfer.effectAllowed='copy'}
          btn.ondragend=()=>drag=null
        }
      }
    }
    if(!query&&cat==='All'){
      let recent=[]
      try{recent=JSON.parse(localStorage.getItem('preview.recent')||'[]')}catch{}
      group('Recently used',recent.map(name=>rows.find(x=>x.name===name)).filter(Boolean))
    }
    for(const kind of ['Content','Shapes','Structure','Services'])group(kind,rows.filter(item=>item.kind===kind))
    if(!rows.length)add(list,'p','','No matches. Try another name or All.')
  }
  for(const k of ['All','Services','Content','Shapes','Structure'])button(cats,k,()=>{cat=k;refresh()})
  search.oninput=()=>{cat='All';refresh()}
  search.onkeydown=e=>{if(e.key==='Enter')list.querySelector('button')?.click()}
  panel.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();hide();$('#insertObjects').focus()}})
  const canvas=$('#canvas')
  canvas.addEventListener('dragover',e=>{if(drag){e.preventDefault();e.stopPropagation()}},true)
  canvas.addEventListener('drop',e=>{
    if(!drag)return
    e.preventDefault();e.stopImmediatePropagation()
    const item=drag;drag=null
    run(item,visual.dropPoint(e.clientX,e.clientY))
  },true)
  canvas.addEventListener('contextmenu',e=>{
    if(e.target.closest('g.node,g.cluster,a,button')||!supported())return
    e.preventDefault();show(visual.dropPoint(e.clientX,e.clientY))
  })
  function show(point){
    if(!supported())return notify('Use the diagram-specific tools for this document.')
    context=point;cat='All';search.value='';panel.hidden=false
    $('#insertObjects').setAttribute('aria-expanded','true')
    refresh();search.focus()
  }
  function manage(){
    const box=dialog('Explanatory links')
    if(data().notice)add(box,'p','error',data().notice)
    else if(!data().explanations?.length)add(box,'p','','Select a block and choose Link explanation to connect it to another object.')
    for(const {from,to,broken} of data().explanations||[]){
      const row=add(box,'div','explanationList')
      add(row,'p','',from+' explains '+to+(broken?' · Target missing or content changed':''))
      const remove=button(row,'Remove',async()=>{
        try{if(await apply({kind:'explanation',action:{op:'remove',from,to}},()=>remove.isConnected&&popup.open,remove))popup.close()}
        catch(e){add(box,'p','error',e.message)}
      },'Trash2','outline')
    }
    button(box,'Show source',()=>{popup.close();mode('split')},'FileCode','textButton')
  }
  function incoming(piece,id,choose){
    for(const item of data().explanations||[]){
      if(item.broken||item.to!==id)continue
      const from=block(item.from)
      const first=from.content.split('\n')[0].replace(/^#+\s*/,'').slice(0,48)
      button(piece,'Explained by '+(first||item.from),()=>choose(graph().nodes.get(item.from)),'BookOpen','textButton')
    }
  }
  return {manage,create,block,title,controls,incoming,explain,hide,show,entries,visible:()=>!panel.hidden,setCommands:value=>commands=value}
}
