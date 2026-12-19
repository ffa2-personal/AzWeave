import {endpoints} from '../core/visibility.mjs'
import {$,add,button,input,link} from './studio-controls.js'

const describe=t=>t.node??(t.operation?'Operation · '+t.operation:t.src+' → '+t.dst)
const same=(a,b)=>b&&a.node===b.node&&a.operation===b.operation&&a.src===b.src&&a.dst===b.dst
// Prefer a named operation for new entries. Older pair attachments still
// refer to this edge if it is the only directed call between these endpoints.
function attachment(entity,graph){
  if(!entity||!graph)return {}
  if(!entity.src)return {target:{node:entity.id}}
  if((entity.srcArrow==='none')===(entity.dstArrow==='none'))return {}
  const [src,dst]=endpoints(entity)
  const siblings=graph.edges.filter(e=>{
    if((e.srcArrow==='none')===(e.dstArrow==='none'))return false
    const [from,to]=endpoints(e)
    return src===from&&dst===to
  })
  const pair=siblings.length===1?{src,dst}:undefined
  return {target:entity.operation?{operation:entity.operation}:pair,pair}
}

// A deliberately small Markdown subset. Untrusted text never becomes HTML,
// an image, executable code, a link, or part of the diagram's SVG.
function preview(parent,kind,content){
  parent.replaceChildren()
  if(kind==='code'){add(parent,'pre','',content);return}
  let list
  for(const line of content.split(/\r?\n/)){
    const heading=line.match(/^#{1,6}\s+(.+)$/)
    const bullet=line.match(/^[-*] (.+)$/)
    if(!bullet)list=null
    if(!line.trim())continue
    const row=bullet?add(list??=add(parent,'ul'),'li'):add(parent,heading?'h3':'p')
    const value=heading?.[1]??bullet?.[1]??line
    for(const part of value.split(/(\*\*[^*]+\*\*|\x60[^\x60]+\x60)/g)){
      if(part.startsWith('**')&&part.endsWith('**')&&part.length>4)add(row,'strong','',part.slice(2,-2))
      else if(part.startsWith('\x60')&&part.endsWith('\x60')&&part.length>2)add(row,'code','',part.slice(1,-1))
      else row.append(part)
    }
  }
}

export function setupDocumentation({api,current,revision,source,conflicted,flush,dialog,graph}){
  const popup=$('#studioDialog')
  let cache,refreshIndicator
  function indicator(parent,entity){
    const {target,pair}=attachment(entity,graph()),name=current(),hash=revision()
    const btn=button(parent,'Documentation',()=>open(entity),'BookOpen','textButton')
    const count=add(btn,'b','counter','…')
    refreshIndicator=data=>{
      if(!btn.isConnected||current()!==name)return
      const n=data.items.filter(item=>!entity||same(item.target,target)||same(item.target,pair)).length
      const broken=data.items.filter(item=>!item.resolved).length
      count.textContent=broken?n+' · '+broken+' unresolved':String(n)
    }
    if(cache?.name!==name||cache.hash!==hash||Date.now()-cache.time>3000){
      cache={name,hash,time:Date.now(),data:api('documentation',{action:'list',name})}
    }
    cache.data.then(refreshIndicator,()=>{count.textContent='?';cache=null})
  }

  async function open(entity){
    const name=current(),before=source(),{target,pair}=attachment(entity,graph())
    const root=dialog('Documentation')
    let state,version=0
    popup.addEventListener('close',()=>{
      if(!popup.open&&root.firstElementChild?.classList.contains('documentationPanel'))root.replaceChildren()
    },{once:true})
    function screen(){
      root.replaceChildren()
      const area=add(root,'div','dialogContents documentationPanel')
      popup.scrollTop=0
      return area
    }
    const loading=screen()
    add(loading,'p','','Reading documentation…')
    const mounted=el=>popup.open&&el.isConnected
    const changed=()=>current()!==name||source()!==before||conflicted()
    function check(data){
      if(changed()||data.revision!==revision())throw Error('The diagram changed. Resolve any save conflict and reopen documentation.')
    }
    function failure(area,error){
      let alert=area.querySelector('.error')
      if(!alert)alert=add(area,'div','error')
      alert.textContent=error.message
      alert.scrollIntoView({block:'nearest'})
    }
    async function reload(){
      const data=await api('documentation',{action:'list',name})
      check(data)
      state=data
      cache={name,hash:data.revision,time:Date.now(),data:Promise.resolve(data)}
      refreshIndicator?.(data)
    }
    async function run(area,action,params,done){
      if(area.inert)return
      const token=++version
      try{
        check(state)
        area.inert=true
        const {documentationRevision,revision}=state
        const result=await api('documentation',{action,name,revision,documentationRevision,...params})
        if(!mounted(area)||token!==version)return
        check(result)
        if(action==='get'&&result.documentationRevision!==documentationRevision)
          throw Error('Documentation changed. Reopen it to review the latest version.')
        if(action==='set'||action==='remove')await reload()
        if(mounted(area))done(result)
      }catch(e){if(mounted(area))failure(area,e)}
      finally{area.inert=false}
    }

    function list(){
      const area=screen()
      add(area,'p','',name+' · Saved separately. Notes and snippets stay out of diagram exports.')
      if(target){
        add(area,'b','',describe(target))
        const controls=add(area,'div','otherExports')
        button(controls,'Add note',()=>edit('markdown'),'FileText','outline')
        button(controls,'Add snippet',()=>edit('code'),'FileCode','outline')
      }else if(entity)add(area,'p','','Select a unique directed connection or assign it an Operation ID to attach documentation.')
      if(!state.items.length){add(area,'p','','No documentation yet. Select a node or connection in Design to add it.');return}
      const ids=new Set()
      const group=add(area,'div')
      const submit=button(area,'Preview selected',()=>run(area,'export',{ids:[...ids]},showExport),'Download','primary')
      submit.disabled=true
      const here=[],rest=[]
      for(const item of state.items){
        if(same(item.target,target)||same(item.target,pair))here.push(item)
        else rest.push(item)
      }
      for(const [label,items] of [['On this selection',here],[target?'Elsewhere in this diagram':'All documentation',rest]]){
        if(!items.length)continue
        add(group,'div','eyebrow',label)
        for(const item of items){
          const row=add(group,'div','labelOptions')
          const checkbox=add(row,'input')
          checkbox.type='checkbox'
          checkbox.disabled=!item.resolved
          checkbox.setAttribute('aria-label','Include '+item.title)
          checkbox.onchange=()=>{
            if(checkbox.checked)ids.add(item.id)
            else ids.delete(item.id)
            submit.disabled=!ids.size
          }
          const wrap=add(row,'div','stretch')
          const status=item.resolved?describe(item.target):'Unresolved · '+(item.reason||describe(item.target))
          link(wrap,item.title,[item.language||'Markdown',status].join(' · '),
            ()=>run(area,'get',{id:item.id},data=>view(data.items[0])),item.kind==='code'?'FileCode':'FileText')
        }
      }
    }
    function view(item){
      const area=screen()
      add(area,'b','',item.title)
      add(area,'small','',[item.id,describe(item.target),item.language||'Markdown'].join(' · '))
      if(!item.resolved)add(area,'p','error',item.reason||'Unresolved target')
      preview(add(area,'div','documentationPreview'),item.kind,item.content)
      button(area,'Edit',()=>edit(item.kind,item),'Pencil','outline')
      button(area,'Delete',()=>{
        const confirm=screen()
        add(confirm,'p','','Delete “'+item.title+'” from this diagram? This cannot be undone.')
        button(confirm,'Confirm deletion',()=>run(confirm,'remove',{id:item.id},list),'Trash2','primary')
        button(confirm,'Cancel',()=>view(item),null,'outline').focus()
      },'Trash2','textButton')
      button(area,'Back to documentation',list,null,'outline').focus()
    }
    function edit(kind,item){
      const area=screen()
      const id=input(area,'Document ID',item?.id)
      id.placeholder=kind==='markdown'?'design-notes':'sample-query'
      id.readOnly=!!item
      id.maxLength=64
      const title=input(area,'Title',item?.title)
      title.maxLength=160
      const language=kind==='code'?input(area,'Language',item?.language||'sql'):null
      if(language)language.maxLength=32
      const content=input(area,language?'Code':'Markdown',item?.content,'textarea')
      content.maxLength=32768
      content.spellcheck=!language
      const original=item?.target||target
      add(area,'small','','Attached to '+describe(original))
      let move
      if(item&&target&&!same(original,target)){
        const label=add(area,'label','checkRow')
        move=add(label,'input')
        move.type='checkbox'
        label.append('Move to '+describe(target))
      }
      const details=add(area,'details')
      add(details,'summary','','Preview')
      const sample=add(details,'div','documentationPreview')
      content.oninput=details.ontoggle=()=>{if(details.open)preview(sample,kind,content.value)}
      button(area,'Save documentation',()=>{
        const value={id:id.value.trim(),title:title.value.trim(),kind,content:content.value,target:move?.checked?target:original}
        if(language)value.language=language.value.trim()
        if(!item&&state.items.some(i=>i.id===value.id))return failure(area,Error('That document ID already exists. Choose a different ID.'))
        run(area,'set',{item:value},list)
      },null,'primary')
      button(area,'Cancel',()=>item?view(item):list(),null,'outline')
      ;(item?title:id).focus()
    }
    function showExport({items}){
      const area=screen()
      const data=JSON.stringify({version:1,items:items.map(({resolved,reason,...item})=>item)},null,2)+'\n'
      add(area,'p','','Review the exact file before sharing. Only your selected entries are included.')
      add(area,'pre','',data)
      button(area,'Download selected JSON',()=>{
        const a=document.createElement('a')
        a.href=URL.createObjectURL(new Blob([data],{type:'application/json'}))
        a.download=name+'.documentation.json'
        a.click()
        setTimeout(()=>URL.revokeObjectURL(a.href),30000)
      },'Download','primary')
      button(area,'Back to documentation',list,null,'outline').focus()
    }
    try{
      await flush()
      if(!mounted(loading)||changed())throw Error('Reopen documentation after saving the current diagram.')
      await reload()
      if(mounted(loading))list()
    }catch(e){if(mounted(loading))failure(loading,e)}
  }
  return {open,indicator}
}
