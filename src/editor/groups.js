import {append,pin,unique} from '../core/d2-source.mjs'
import {serviceProperty} from '../intelligence/services.mjs'
import {groupTitle,groupIcon,groupKey} from '../core/group-source.mjs'
import {canvasState,setCanvasState} from '../core/canvas-source.mjs'

const $=s=>document.querySelector(s)
export function groupList(svg){
  return [...svg.querySelectorAll('g.cluster[data-id]')].map(g=>({
    id:g.dataset.id,title:g.d2Shape?.label||g.querySelector('.cluster-label')?.textContent.trim()||g.dataset.id,
    element:g,rect:(g.querySelector(':scope > rect,:scope > .shape > rect')||g).getBoundingClientRect()
  }))
}
export function groupAt(svg,x,y){
  return groupList(svg).filter(({rect:r})=>x>=r.left&&x<=r.right&&y>=r.top&&y<=r.bottom)
    .sort((a,b)=>a.rect.width*a.rect.height-b.rect.width*b.rect.height)[0]?.id
}
export function setupGroups({view,source,positions,selection,commit,api,openIcons,notify,world}){
  const modal=$('#groupDialog'),target=$('#groupTarget'),name=$('#groupName'),fill=$('#groupFill')
  const list=$('#groupMembers'),error=$('#groupError'),apply=$('#applyGroup')
  const dimensions=[$('#groupWidth'),$('#groupHeight')]
  // Empty semantic boundaries render as ordinary nodes until they have children.
  const groups=()=>{
    const svg=view(),items=groupList(svg)
    for(const {id} of svg.d2?.model?.boundaries||[]){
      const element=svg.querySelector('g.node[data-id="'+CSS.escape(id)+'"]')
      if(element)items.push({id,title:element.d2Shape?.label||id,element,rect:element.getBoundingClientRect()})
    }
    return items
  }
  const group=id=>groups().find(g=>g.id===id)
  function memberOf(g){
    return g.dataset.id.split('.').slice(0,-1).join('.')
  }
  function refresh(){
    const id=target.value,create=id===':new',g=group(id)
    $('#groupSettings').hidden=!id
    $('#groupIcons').hidden=!g
    $('#clearBadge').hidden=!g?.element.querySelector('image')
    name.value=g?.title||'New group'
    const {sizes,locks}=canvasState(source())
    dimensions.forEach((input,i)=>input.value=sizes.get(id)?.[i]||'')
    fill.value=''
    error.textContent=''
    $('#moveTitle').textContent=create?'Choose nodes for this group':id?'Move nodes here':'Move nodes out of a group'
    list.replaceChildren()
    for(const node of view().querySelectorAll('.node[data-id]')){
      const key=node.dataset.id,parent=memberOf(node)
      if(key===id||id===parent||!groupKey.test(key))continue
      const row=document.createElement('label'),check=document.createElement('input'),info=document.createElement('small')
      check.type='checkbox'
      check.value=key
      check.disabled=locks.has(key)
      check.checked=!check.disabled&&selection().has(key)
      info.textContent=check.disabled?'Locked':parent||'Canvas'
      const title=node.d2Shape?.language?key:node.d2Shape?.label||node.querySelector('text')?.textContent||key
      row.append(check,title===key?key:`${title} · ${key}`,info)
      list.append(row)
    }
    if(!list.children.length)list.textContent='No other nodes to move.'
    apply.textContent=create?'Create group':'Apply'
  }
  function open(id){
    const items=groups()
    target.replaceChildren(...items.map(g=>new Option(`${g.title} · ${g.id}`,g.id)),new Option('+ New group',':new'),new Option('Canvas · No group',''))
    const first=selection().values().next().value
    const node=first&&view().querySelector(`.node[data-id="${CSS.escape(first)}"]`)
    target.value=id||(node&&memberOf(node))||items[0]?.id||':new'
    refresh()
    modal.showModal()
  }
  target.onchange=refresh
  $('#groupBtn').onclick=()=>open()
  function room(id,index=0){
    const r=group(id).rect
    const left=world(r.left,r.top),right=world(r.right,r.bottom)
    return [Math.round(left.x+95+index*186),Math.round(right.y+62)]
  }
  async function save(action){
    const original=source(),d2=!!view().d2,create=target.value===':new'
    const id=create?unique(original,'group_1'):target.value
    const ids=action?[]:[...list.querySelectorAll('input:checked')].map(el=>el.value)
    const pos=positions()
    let code=original,nodeMoves
    try{
      apply.disabled=true
      if(create&&!ids.length)throw Error('Select at least one node for the new group.')
      if(id&&(create||name.value!==group(id).title||fill.value))code=groupTitle(code,id,name.value,fill.value,create)
      if(id){
        if(dimensions.some(input=>!input.validity.valid))throw Error('Enter whole dimensions from 1 to 10000, or leave blank for Auto.')
        const state=canvasState(code),size=dimensions.map(input=>Number(input.value))
        if(size.some(Boolean)||state.sizes.has(id)){
          if(size.some(Boolean))state.sizes.set(id,size)
          else state.sizes.delete(id)
          code=setCanvasState(code,d2,state)
        }
      }
      if(action==='clear')code=groupIcon(code,id,null)
      if(ids.length){
        if(id&&!create)ids.forEach((key,i)=>{pos[key]=room(id,i)})
        if(!id){
          const max=Math.max(...Object.values(pos).map(([x])=>x))
          ids.forEach((key,i)=>{pos[key]=[max+250,pos[key][1]+i*110]})
        }
        const data=await api('d2',{text:pin(code,pos),move:{ids,target:id}})
        code=data.text
        nodeMoves=data.nodeMoves
      }else if(code!==original)code=pin(code,pos)
      if(original!==source()||!modal.open)return
      modal.close()
      if(code!==original)commit(code,undefined,nodeMoves)
      if(action==='inside'||action==='badge')openIcons(`:${action}:${id}`)
    }catch(e){error.textContent=e.message}
    finally{apply.disabled=false}
  }
  apply.onclick=()=>save()
  $('#groupAdd').onclick=()=>save('inside')
  $('#groupBadge').onclick=()=>save('badge')
  $('#clearBadge').onclick=()=>save('clear')
  $('#drawing').addEventListener('click',e=>{
    const g=e.target.closest('.cluster[data-id]')
    if(g&&$('#preview').classList.contains('editing'))open(g.dataset.id)
  })
  const canvas=$('#canvas')
  let highlighted=null
  function clear(){
    highlighted?.classList.remove('drop-group')
    highlighted=null
  }
  canvas.addEventListener('dragover',e=>{
    if(!e.dataTransfer.types.includes('application/x-azweave-icon'))return
    const id=groupAt(view(),e.clientX,e.clientY)
    if(highlighted?.dataset.id===id)return
    clear()
    if(id){
      highlighted=group(id)?.element
      highlighted?.classList.add('drop-group')
    }
  })
  canvas.addEventListener('dragleave',e=>{if(!canvas.contains(e.relatedTarget))clear()})
  canvas.addEventListener('drop',clear)
  document.addEventListener('dragend',clear)
  function insert(mode,id,item,p){
    try{
      const d2=!!view().d2,code=source(),pos=positions()
      if(!groupKey.test(id))throw Error('Use a simple named group in Code.')
      if(mode==='badge'){
        const next=groupIcon(code,id,item.code)
        commit(pin(next,pos))
        return
      }
      const key=unique(code,'svc_'+item.key.replaceAll('-','_'))
      const full=`${id}.${key}`
      const [x,y]=p?[Math.round(p.x),Math.round(p.y)]:room(id)
      pos[full]=[x-32,y-32]
      const label=JSON.stringify(item.title)
      commit(pin(append(code,`${full}: ${label} {shape: image; ${serviceProperty(item.code,view().d2.model)}; width: 64; height: 64}`),pos),full)
      notify(`Added ${item.title} to ${group(id)?.title||id}`)
    }catch(e){notify(e.message)}
  }
  return {insert}
}
