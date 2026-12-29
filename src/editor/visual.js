import {add,button,connectionLabel} from './studio-controls.js'
import {nodeMove} from './documentation-moves.js'
import {d2Connectors,d2Positions} from './d2-view.js'
import {append,layoutOf,pin,pins,unpin,unique} from '../core/d2-source.mjs'
import {isolateHistory} from '@codemirror/commands'
import {setupPalette} from '../core/azure.js'
import {serviceProperty} from '../intelligence/services.mjs'
import {setPorts} from '../core/routing.mjs'
import {setupGroups,groupAt} from './groups.js'
import {setupResize} from './resize.js'
import {arrange,snapDrag} from './canvas-tools.js'
import {canvasState,setCanvasState,copyNodes,pasteNodes} from '../core/canvas-source.mjs'

const $=s=>document.querySelector(s)
const NS='http://www.w3.org/2000/svg'
const esc=value=>window.CSS?.escape?CSS.escape(value):value.replace(/["\\]/g,'\\$&')

export function setupVisual(editor,{notify,api,openIcons,getCanvas,holdViewport,panBy,refit,flowConnect,flowRemove,format,onConnect,onSelect,onEdge,inspected,dialog,arrangeAgain}){
  let editMode=false,selected=null,svg=null,drag=null,link=null,renderedCode=''
  let offset=[0,0],anchor=null
  let selection=new Set()
  const preview=$('#preview'),bar=$('#visualBar'),hint=$('#editHint'),tools=$('#selectionTools'),labelInput=$('#nodeLabel')
  const source=()=>editor.state.doc.toString()
  const actions=$('#nodeActions')
  let removing=false
  let clipboard=null,pasteCount=0,locks=new Set()
  const inLanes=()=>!!svg?.querySelector('[data-lane]')
  const laneNotice='Swimlanes arrange steps automatically. Use Move to lane or remove all lanes to resume manual layout.'
  const laneTools=[$('#groupBtn'),$('#d2Layout'),$('#d2Routing'),$('#d2Insert'),$('#snapMode')].map(el=>[el,el.title])
  const locked=()=>[...selection].some(id=>locks.has(id))
  const positionsNow=()=>d2Positions(svg)
  function commitPositions(code,positions){
    holdViewport()
    replace(pin(code,positions),true)
  }
  async function removeSelected(){
    const original=source(),ids=[...selection]
    if(removing||!ids.length||flowRemove(ids))return
    const label=ids.length===1?nodeEl(ids[0]).d2Shape.label?.split('\n')[0]||ids[0]:ids.length+' components'
    removing=true
    try{
      const draft=await api('studioPreview',{text:original,format:format(),edit:{kind:'component',action:{op:'remove',ids}}})
      if(!editMode||drag||link||source()!==original||renderedCode!==original)throw Error('The diagram changed. Select the component again.')
      const count=draft.removedConnections.length
      // Fix the remaining components in place, as other canvas edits do.
      const positions=positionsNow()
      for(const id of ids)delete positions[id]
      select(null)
      if(inLanes()||!Object.keys(positions).length)replace(draft.text,true)
      else commitPositions(draft.text,positions)
      notify([`Removed ${label}`+(count?` and ${count} connection${count===1?'':'s'}`:'')+'.',
        draft.affected.length?'Updated '+draft.affected.join(', ')+'.':'','Undo restores it.'].filter(Boolean).join(' '))
    }catch(e){notify(e.message)}
    finally{removing=false}
  }
  // Delete acts on the arrow or group in the inspector when no service is selected.
  async function removeInspected({id,src,group}){
    const original=source(),edge=src&&svg.d2.edges.find(e=>e.id===id)
    if(removing||svg.d2.sequence||(src?!edge:!group))return
    const title=id=>nodeEl(id)?.d2Shape.label?.split('\n')[0]||id
    if(!edge)return notify(`${svg.d2.nodes.get(id)?.label?.split('\n')[0]||id} is a group. Delete the services inside it first.`)
    removing=true
    try{
      const draft=await api('studioPreview',{text:original,format:format(),edit:{kind:'connection',action:{op:'remove',ids:[id]}}})
      if(!editMode||drag||link||source()!==original||renderedCode!==original)throw Error('The diagram changed. Select the connection again.')
      if(inLanes())replace(draft.text,true)
      else commitPositions(draft.text,positionsNow())
      notify(`Removed the connection ${connectionLabel(edge,title)}. Undo restores it.`)
    }catch(e){notify(e.message)}
    finally{removing=false}
  }
  function nodeAction(action){
    if(!editMode||drag||link||source()!==renderedCode)return
    const code=source(),d2=!!svg.d2,positions=positionsNow()
    if(!selection.size&&action!=='paste')return
    if(action==='remove')return void removeSelected()
    if(inLanes()&&action==='lock')return notify(laneNotice)
    try{
      if(action==='lock'){
        const state=canvasState(code),unlock=locked()
        for(const id of selection)unlock?state.locks.delete(id):state.locks.add(id)
        commitPositions(setCanvasState(code,d2,state),positions)
        return
      }
      let clip=clipboard
      if(action!=='paste'){
        if(!svg.d2.fragments)throw Error('Copy semantic declarations in Code.')
        clip=copyNodes(code,positions,selection,svg.d2.fragments,d2)
        clip.semantic=!!svg.d2.model
        if(action==='copy'){
          clipboard=clip
          pasteCount=0
          updateBar()
          notify(`Copied ${selection.size} to the canvas clipboard.`)
          return
        }
      }
      if(!clip||clip.d2!==d2||clip.semantic!==!!svg.d2.model)return notify('Copy nodes from a diagram in this format first.')
      let offset=action==='paste'?48*(++pasteCount):48
      const occupied=Object.values(positions)
      while(clip.nodes.some(({pos:[x,y]})=>occupied.some(([a,b])=>Math.abs(x+offset-a)<8&&Math.abs(y+offset-b)<8)))offset+=48
      const next=pasteNodes(code,positions,clip,offset)
      selection=new Set(next.ids)
      selected=next.ids.at(-1)
      if(inLanes())replace(next.code,true)
      else commitPositions(next.code,positions)
    }catch(e){notify(e.message)}
  }
  actions.onchange=()=>{
    const action=actions.value
    actions.value=''
    getCanvas().focus({preventScroll:true})
    nodeAction(action)
  }
  document.addEventListener('keydown',e=>{
    if(e.defaultPrevented||!editMode||drag||link||e.altKey||preview.closest('[inert]')||document.body.dataset.mode==='code'||document.querySelector('dialog[open]')||
      e.target.closest('input,textarea,select,[contenteditable=true],.cm-editor,#minimap,#palette'))return
    if(e.ctrlKey||e.metaKey){
      const action={c:'copy',v:'paste',d:'duplicate'}[e.key.toLowerCase()]
      if(!action||e.shiftKey||(action==='paste'?!clipboard:!selection.size))return
      // Text selected on the page, such as an ID in the inspector, is what Copy means.
      if(action==='copy'&&!getSelection().isCollapsed)return
      e.preventDefault()
      if(!e.repeat)nodeAction(action)
      return
    }
    if(['Delete','Backspace'].includes(e.key)&&!e.shiftKey){
      const item=!selection.size&&inspected()
      if(!selection.size&&!item)return
      e.preventDefault()
      if(e.repeat)return
      if(!item)nodeAction('remove')
      else if(source()===renderedCode)removeInspected(item)
      return
    }
    const dir={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key]
    if(!dir||!selection.size||inLanes())return
    e.preventDefault()
    if(locked())return notify('Unlock the selection in Actions to move it.')
    const code=source()
    const pos=code===renderedCode?positionsNow():pins(code)
    if(!pos||[...selection].some(id=>!Object.hasOwn(pos,id)))return
    for(const id of selection)pos[id]=pos[id].map((n,i)=>Math.round(n)+dir[i]*(e.shiftKey?10:1))
    commitPositions(code,pos)
  })
  const snapMode=$('#snapMode'),arranger=$('#arrange')
  snapMode.value=localStorage.getItem('snapMode')||'off'
  snapMode.onchange=()=>localStorage.setItem('snapMode',snapMode.value)
  arranger.onchange=()=>{
    const action=arranger.value
    arranger.value=''
    if(drag||locked()||source()!==renderedCode)return
    const positions=d2Positions(svg)
    arrange(svg,selection,positions,action)
    holdViewport()
    replace(pin(source(),positions),true)
  }
  const replace=(next,reset=false,moves)=>{
    if(next===source())return
    if(!reset&&svg?.d2&&!inLanes())next=pin(next,d2Positions(svg))
    editor.dispatch({changes:{from:0,to:editor.state.doc.length,insert:next},effects:moves?.length?nodeMove.of(moves):[],annotations:isolateHistory.of('full')})
  }
  const canEdit=()=>{
    return !!svg?.d2&&!svg.d2.sequence&&![...svg.d2.nodes.values()].some(s=>s.type.startsWith('sequence'))
  }
  const nodeEl=id=>svg?.querySelector(`g.node[data-id="${esc(id)}"]`)
  const transformOf=g=>g?.transform.baseVal.consolidate()?.matrix

  function toSvg(clientX,clientY){
    const matrix=(svg.d2?.world||svg).getScreenCTM()
    if(!matrix)return {x:0,y:0}
    return new DOMPoint(clientX,clientY).matrixTransform(matrix.inverse())
  }
  function updateBar(){
    bar.hidden=!editMode
    preview.classList.toggle('editing',editMode)
    tools.hidden=!selected||selection.size>1
    actions.hidden=!selected&&!clipboard
    for(const opt of actions.options)if(opt.value)opt.disabled=opt.value==='paste'?clipboard?.d2!==!!svg?.d2:!selected
    actions.querySelector('[value="lock"]').textContent=locked()?'Unlock position':'Lock position'
    actions.options[0].textContent=locked()?'Locked':'Actions'
    const lanes=inLanes()
    actions.querySelector('[value="lock"]').disabled=lanes||!selected
    arranger.disabled=lanes||locked()
    $('#selectionCount').hidden=selection.size<2
    $('#selectionCount').textContent=`${selection.size} selected`
    arranger.hidden=selection.size<2
    for(const option of arranger.querySelectorAll('option[value$="3"]'))option.disabled=selection.size<3
    hint.hidden=!!selected
    $('#resetLayoutBtn').hidden=lanes||!/^# @azweave /m.test(source())&&svg?.dataset.kept===undefined
    hint.textContent=lanes?laneNotice:'Shift+click or Shift+drag to select. Click an arrow to adjust.'
    if(selected){
      const node=nodeEl(selected)
      labelInput.disabled=$('#nodeIconBtn').disabled=!!svg?.d2&&node?.dataset.editable!=='true'
      labelInput.value=labelInput.disabled?(node?.d2Shape.language?'Edit in inspector':'Edit in Code'):node?.d2Shape.label||''
      $('#nodeIdLabel').textContent=selected
    }
  }
  function clearDecorations(){
    if(!svg)return
    svg.querySelectorAll('.az-edit-port').forEach(el=>el.remove())
    resize.clear()
    svg.querySelectorAll('.connect-target').forEach(el=>el.classList.remove('connect-target'))
    svg.querySelectorAll('g.node.selected').forEach(el=>el.classList.remove('selected'))
  }
  function decorate(){
    if(!svg)return
    clearDecorations()
    if(!editMode||!selected)return
    for(const id of selection)nodeEl(id)?.classList.add('selected')
    if(selection.size>1)return
    const g=nodeEl(selected)
    if(!g){selected=null;updateBar();return}
    g.classList.add('selected')
    const bbox=g.getBBox()
    const card=g.classList.contains('serviceCard')
    const port=document.createElementNS(NS,'g')
    port.setAttribute('class','az-edit-port')
    port.setAttribute('transform',`translate(${bbox.x+bbox.width+(card?0:11)},${bbox.y+bbox.height/2})`)
    const title=document.createElementNS(NS,'title')
    title.textContent='Drag to another node to connect'
    const ring=document.createElementNS(NS,'circle')
    ring.setAttribute('r','10')
    ring.setAttribute('class','port-ring')
    const plus=document.createElementNS(NS,'path')
    plus.setAttribute('d','M-4 0H4M0 -4V4')
    plus.setAttribute('class','port-plus')
    port.append(title,ring,plus)
    if(card){
      for(const [cx,cy] of [[-bbox.width,0],[-bbox.width/2,-bbox.height/2],[-bbox.width/2,bbox.height/2]]){
        const knob=ring.cloneNode()
        knob.setAttribute('cx',cx)
        knob.setAttribute('cy',cy)
        port.append(knob)
      }
    }
    port.addEventListener('pointerdown',e=>startLink(e,selected,port))
    g.append(port)
  }
  function selectMany(ids){
    selection=new Set([...ids].filter(id=>editMode&&nodeEl(id)))
    selected=[...selection].at(-1)||null
    decorate()
    updateBar()
    onSelect?.(selected)
  }
  function select(id){selectMany(id?[id]:[])}
  function edges(){
    if(!svg)return []
    const items=svg.d2.edges.map(e=>({...e,path:e.group?.querySelector('path.connection')}))
    return items.filter(e=>e.path&&e.src!==e.dst)
  }
  const edgePicker=$('#portEdge'),startSide=$('#portFrom'),endSide=$('#portTo')
  for(const select of [startSide,endSide]){
    for(const side of ['Auto','Top','Right','Bottom','Left'])select.add(new Option(side,side.toLowerCase()))
  }
  edgePicker.onchange=()=>{
    const [a,b]=svg.ports.get(edgePicker.value)||['auto','auto']
    startSide.value=a
    endSide.value=b
  }
  function editPorts(id){
    if(source()!==renderedCode)return
    const options=edges()
    if(!options.length)return notify('Connect two nodes first.')
    edgePicker.replaceChildren(...options.map((e,i)=>new Option(`${i+1}. ${e.src} → ${e.dst}`,e.id)))
    edgePicker.value=id||options.find(e=>selection.has(e.src)||selection.has(e.dst))?.id||options[0].id
    edgePicker.onchange()
    $('#portsDialog').showModal()
  }
  $('#portsBtn').onclick=()=>editPorts()
  $('#savePorts').onclick=()=>{
    const next=setPorts(source(),!!svg.d2,edgePicker.value,[startSide.value,endSide.value])
    $('#portsDialog').close()
    replace(next)
  }
  function edgeTargets(){
    svg.querySelectorAll('.edge-hit').forEach(el=>el.remove())
    for(const {path,id} of edges()){
      const hit=document.createElementNS(NS,'path')
      hit.setAttribute('class','edge-hit')
      hit.setAttribute('d',path.getAttribute('d'))
      hit.onpointerdown=e=>{
        e.stopPropagation()
        if(onEdge&&!e.altKey)onEdge(id)
        else editPorts(id)
      }
      path.after(hit)
    }
  }
  const world=(x,y)=>{
    const p=toSvg(x,y)
    return {x:p.x-offset[0],y:p.y-offset[1]}
  }
  const groups=setupGroups({
    api,notify,openIcons,world,source,view:()=>svg,selection:()=>selection,
    positions:()=>d2Positions(svg),
    commit:(code,id,moves)=>{
      selection=new Set(id?[id]:[])
      selected=id||null
      replace(code,true,moves)
    }
  })
  const resize=setupResize({
    api,notify,format,toSvg,source,view:()=>svg,current:()=>!!svg?.isConnected&&source()===renderedCode,locks:()=>locks,
    blocked:()=>inLanes()||!canEdit(),busy:()=>!!(drag||link),setDrag:value=>drag=value,
    commit:code=>{holdViewport();replace(code,true)}
  })
  const closePalette=setupPalette(getCanvas(),(item,event)=>{
    if(!editMode||source()!==renderedCode)return notify('Wait for the preview to finish.')
    const target=event&&groupAt(svg,event.clientX,event.clientY)
    if(target)return groups.insert('inside',target,item,world(event.clientX,event.clientY))
    const code=source(),id=unique(code,'svc_'+item.key.replaceAll('-','_'))
    const rect=getCanvas().getBoundingClientRect()
    const p=toSvg(event?.clientX??rect.left+rect.width/2,event?.clientY??rect.top+rect.height/2)
    const positions=d2Positions(svg)
    const x=Math.round(p.x-offset[0]),y=Math.round(p.y-offset[1])
    const label=JSON.stringify(item.title)
    const line=`${id}: ${label} {shape: image; ${serviceProperty(item.code,svg.d2.model)}; width: 64; height: 64}`
    positions[id]=[x-32,y-32]
    const next=append(code,line)
    selection=new Set([id])
    selected=id
    replace(inLanes()?next:pin(next,positions),true)
  })
  function exit(){
    editMode=false
    selected=null
    selection.clear()
    closePalette()
    svg?.querySelectorAll('.edge-hit').forEach(el=>el.remove())
    link?.cancel?.()
    drag?.cancel?.()
    anchor=null
    clearDecorations()
    updateBar()
  }
  // Keep the world origin fixed, including when a left/up move changes the
  // renderer's padding. Read the camera just before swapping, not at pointerup.
  function beforeRender(code){
    anchor=null
    if(!editMode||!svg?.isConnected)return
    if(!inLanes()&&Object.keys(pins(code)).length){
      holdViewport()
      anchor=new DOMPoint(0,0).matrixTransform(svg.d2.world.getScreenCTM())
    }else refit()
  }
  function afterRender(svgEl,code){
    svg=svgEl
    const lanes=inLanes()
    for(const [control,title] of laneTools){
      control.disabled=lanes
      control.title=lanes?laneNotice:title
    }
    if(lanes)$('#d2Routing').value='clear'
    locks=canvasState(code).locks
    for(const id of locks)nodeEl(id)?.classList.add('position-locked')
    renderedCode=code
    offset=[0,0]
    if(anchor){
      const point=new DOMPoint(...offset).matrixTransform((svg.d2?.world||svg).getScreenCTM())
      panBy(anchor.x-point.x,anchor.y-point.y)
      anchor=null
    }
    const editable=canEdit(code)
    if(!editable){if(editMode)exit();return}
    if(editMode){
      edgeTargets()
      selectMany(selection)
    }
    updateBar()
  }
  function enter(){
    if(editMode)return
    if(!svg?.isConnected||!canEdit(source()))return notify('Visual editing is available for D2 architecture diagrams.')
    editMode=true
    edgeTargets()
    updateBar()
  }

  function startDrag(e,g){
    const id=g.dataset.id,m=transformOf(g)||{e:0,f:0}
    e.preventDefault()
    e.stopPropagation()
    holdViewport()
    if(e.shiftKey||e.ctrlKey||e.metaKey){
      if(selection.has(id))selection.delete(id)
      else selection.add(id)
      selectMany(selection)
      return
    }
    if(!selection.has(id))select(id)
    if(!inLanes()&&locked())return notify('Unlock the selection in Actions to move it.')
    const moving=[...selection].map(key=>{
      const el=nodeEl(key)
      return {el,original:el.getAttribute('transform'),m:transformOf(el)||{e:0,f:0}}
    })
    const connectors=d2Connectors(svg,selection)
    const inverse=g.parentElement.getScreenCTM()?.inverse()
    if(!inverse)return
    const start=new DOMPoint(e.clientX,e.clientY).matrixTransform(inverse)
    const matrix=(svg.d2?.world||svg).getScreenCTM()
    const zero=new DOMPoint(...offset).matrixTransform(matrix)
    const origin=[g.d2Shape.pos.x,g.d2Shape.pos.y]
    const snap=snapDrag(svg,selection,getCanvas(),snapMode.value,origin,1/inverse.a,zero)
    const down={clientX:e.clientX,clientY:e.clientY,baseX:m.e,baseY:m.f,moved:false,cancelled:false}
    // Do not let the browser start native image dragging after pointerdown.
    const pointer=e.pointerId
    if(e.isTrusted)g.setPointerCapture(pointer)
    const move=ev=>{
      if(ev.pointerId!==pointer)return
      if(!down.moved&&Math.hypot(ev.clientX-down.clientX,ev.clientY-down.clientY)<4)return
      const point=new DOMPoint(ev.clientX,ev.clientY).matrixTransform(inverse)
      const [dx,dy]=snap(point.x-start.x,point.y-start.y,ev.altKey)
      down.dx=dx
      down.dy=dy
      down.moved=true
      for(const {el,m} of moving){
        el.classList.add('az-dragging')
        el.setAttribute('transform',`translate(${m.e+dx},${m.f+dy})`)
      }
      connectors.move(dx,dy)
    }
    const cleanup=()=>{
      $('#guides').replaceChildren()
      $('#guides').classList.remove('grid')
      window.removeEventListener('pointermove',move)
      window.removeEventListener('pointerup',up)
      window.removeEventListener('pointercancel',cancel)
      window.removeEventListener('blur',cancel)
      g.removeEventListener('lostpointercapture',cancel)
      if(g.hasPointerCapture(pointer))g.releasePointerCapture(pointer)
      for(const {el} of moving)el.classList.remove('az-dragging')
      drag=null
    }
    const up=ev=>{
      if(ev.pointerId!==pointer)return
      const moved=down.moved&&!down.cancelled
      cleanup()
      if(!moved)return select(id)
      if(inLanes()){
        restore()
        getCanvas().dispatchEvent(new CustomEvent('move-to-lane',{detail:{id,clientX:ev.clientX,clientY:ev.clientY}}))
        return
      }
      try{
        const positions=d2Positions(svg)
        for(const {el} of moving){
          const {id,pos}=el.d2Shape
          positions[id]=[Math.round(pos.x+down.dx),Math.round(pos.y+down.dy)]
        }
        const next=pin(source(),positions)
        if(next===source())return restore()
        replace(next,true)
      }
      catch(error){restore();notify(error.message)}
    }
    const restore=()=>{
      connectors.restore()
      for(const {el,original} of moving){
        if(original===null)el.removeAttribute('transform')
        else el.setAttribute('transform',original)
      }
    }
    const cancel=()=>{down.cancelled=true;restore();cleanup()}
    drag={cancel}
    window.addEventListener('pointermove',move)
    window.addEventListener('pointerup',up)
    window.addEventListener('pointercancel',cancel)
    window.addEventListener('blur',cancel)
    g.addEventListener('lostpointercapture',cancel)
  }

  function connect(from,to,ordinary=false){
    try{
      if(!editMode||source()!==renderedCode)throw Error('Wait for the preview to finish.')
      if(![from,to].every(k=>/^[\w.-]+$/.test(k)&&nodeEl(k)))throw Error('Connect quoted D2 keys in Code.')
      if(flowConnect?.(from,to,ordinary))return
      if(svg.d2.edges.some(e=>e.src===from&&e.dst===to))throw Error('These nodes are already connected.')
      replace(append(source(),`${from} -> ${to}`))
      const [a,b]=[from,to].map(id=>nodeEl(id).d2Shape.label?.split('\n')[0]||id)
      onConnect(from,to)
      notify(`Connected ${a} → ${b}.`+(localStorage.getItem('studio.shortcuts')==='off'?'':' Press F2 to name it.'))
    }catch(error){notify(error.message)}
  }
  function startLink(e,from,port){
    if(!editMode||!svg)return
    e.preventDefault()
    e.stopPropagation()
    const start=toSvg(e.clientX,e.clientY)
    const line=document.createElementNS(NS,'line')
    line.setAttribute('class','az-link-preview')
    line.setAttribute('x1',start.x);line.setAttribute('y1',start.y)
    line.setAttribute('x2',start.x);line.setAttribute('y2',start.y)
    ;(svg.d2?.world||svg).append(line)
    let target=null
    port.classList.add('linking')
    const move=ev=>{
      const p=toSvg(ev.clientX,ev.clientY)
      line.setAttribute('x2',p.x);line.setAttribute('y2',p.y)
      const hit=document.elementFromPoint(ev.clientX,ev.clientY)?.closest?.('g.node[data-id]')
      const next=hit&&svg.contains(hit)&&hit.dataset.id!==from?hit:null
      if(next!==target){
        target?.classList.remove('connect-target')
        target=next
        target?.classList.add('connect-target')
      }
    }
    const cleanup=()=>{
      window.removeEventListener('pointermove',move)
      window.removeEventListener('pointerup',up)
      window.removeEventListener('pointercancel',cancel)
      line.remove();port.classList.remove('linking');target?.classList.remove('connect-target');link=null
    }
    const up=()=>{
      const to=target?.dataset.id
      cleanup()
      if(to)connect(from,to)
    }
    const cancel=()=>cleanup()
    link={cancel}
    window.addEventListener('pointermove',move)
    window.addEventListener('pointerup',up)
    window.addEventListener('pointercancel',cancel)
  }

  function onPointerDown(e){
    if(!editMode||e.button!==0||!svg||drag||link)return
    if(e.target.closest('a')||e.target.closest('.az-edit-port,.az-resize'))return
    const g=e.target.closest('g.node[data-id]')
    if(!g||!svg.contains(g))return
    getCanvas().focus({preventScroll:true})
    if(source()!==renderedCode){e.preventDefault();e.stopPropagation();return}
    startDrag(e,g)
  }
  $('#drawing').addEventListener('pointerdown',onPointerDown)
  $('#drawing').addEventListener('dragstart',e=>{if(editMode)e.preventDefault()})
  getCanvas().addEventListener('pointerdown',e=>{
    const canvas=getCanvas()
    if(!editMode||e.target!==canvas||drag||link)return
    if(!e.shiftKey)return select(null)
    e.preventDefault()
    const initial=new Set(selection),bounds=canvas.getBoundingClientRect()
    canvas.focus({preventScroll:true})
    const box=document.createElement('div')
    box.id='marquee'
    canvas.append(box)
    canvas.setPointerCapture(e.pointerId)
    const move=ev=>{
      const x=Math.min(e.clientX,ev.clientX),y=Math.min(e.clientY,ev.clientY)
      const w=Math.abs(ev.clientX-e.clientX),h=Math.abs(ev.clientY-e.clientY)
      Object.assign(box.style,{left:x-bounds.left+'px',top:y-bounds.top+'px',width:w+'px',height:h+'px'})
      const ids=new Set(initial)
      for(const node of svg.querySelectorAll('g.node[data-id]')){
        const r=node.getBoundingClientRect()
        if(r.right>x&&r.left<x+w&&r.bottom>y&&r.top<y+h)ids.add(node.dataset.id)
      }
      selectMany(ids)
    }
    const done=()=>{
      box.remove()
      canvas.removeEventListener('pointermove',move)
      canvas.removeEventListener('lostpointercapture',done)
      if(canvas.hasPointerCapture(e.pointerId))canvas.releasePointerCapture(e.pointerId)
      drag=null
    }
    drag={cancel:()=>{done();selectMany(initial)}}
    canvas.addEventListener('pointermove',move)
    canvas.addEventListener('lostpointercapture',done)
  })
  $('#addNodeBtn').onclick=()=>{
    const code=source()
    try{
      const id=unique(code,'node')
      const positions=d2Positions(svg)
      const canvas=getCanvas(),rect=canvas.getBoundingClientRect()
      const center=toSvg(rect.left+rect.width/2,rect.top+rect.height/2)
      let px=Math.round(center.x-offset[0]),py=Math.round(center.y-offset[1])
      for(let i=0;i<30;i++){
        const overlap=Object.values(positions).some(([x,y])=>Math.abs(x-px)<130&&Math.abs(y-py)<60)
        if(!overlap)break
        px+=34;py+=28
      }
      positions[id]=[px,py]
      const added=append(code,`${id}: New node`)
      const next=inLanes()?added:pin(added,positions)
      selected=id
      selection=new Set([id])
      replace(next,true)
      notify('New node added. Edit its label above, or drag it into place.')
    }catch(error){notify(error.message)}
  }
  labelInput.addEventListener('keydown',e=>{
    if(e.key==='Enter'){e.preventDefault();labelInput.blur()}
    if(e.key==='Escape'){updateBar();labelInput.blur()}
  })
  labelInput.addEventListener('change',()=>{
    if(!selected)return
    try{
      replace(append(source(),`${selected}.label: ${JSON.stringify(labelInput.value)}`))
    }
    catch(error){
      notify(error.message)
      updateBar()
    }
  })
  $('#nodeIconBtn').onclick=()=>{if(selected)openIcons(selected)}
  // Edits keep the arrangement on screen. Arranging again is a separate,
  // confirmed step because it discards every position set by hand.
  $('#resetLayoutBtn').onclick=()=>{
    if([...locks].some(id=>nodeEl(id)))return notify('Unlock fixed nodes before reapplying the layout.')
    const code=source(),count=Object.keys(pins(code)).length,engine=layoutOf(code).toUpperCase()
    if(!count&&svg?.dataset.kept===undefined)return
    const panel=dialog(`Reapply the ${engine} layout?`)
    if(count){
      add(panel,'p','',`${engine} arranges the whole diagram again. The ${count} position${count===1?'':'s'} set by dragging or inserting will be discarded, `+
        'so components may move far from where you put them. A large diagram can take a while to arrange.')
      add(panel,'p','fine','Connection points, routing and sizes stay. Undo restores your positions.')
    }else{
      add(panel,'p','',`Edits since this diagram was arranged were drawn where they fit, without arranging it again. ${engine} arranges the whole diagram, `+
        'so components may move. A large diagram can take a while to arrange.')
      add(panel,'p','fine','Connection points, routing and sizes stay. The source does not change.')
    }
    const row=add(panel,'div','labelActions')
    button(row,'Keep my positions',()=>$('#studioDialog').close(),null,'outline')
    button(row,'Reapply layout',()=>{
      $('#studioDialog').close()
      if(source()!==code)return notify('The diagram changed. Choose Reapply layout again.')
      const next=unpin(code)
      arrangeAgain(next)
      replace(next,true)
      notify(count?`Arranging with ${engine}. Undo restores your positions.`:`Arranging with ${engine}.`)
    },null,'primary').dataset.reapply=''
  }
  document.addEventListener('keydown',e=>{
    if(editMode&&e.key==='Escape'&&!preview.closest('[inert]')&&!document.querySelector('dialog[open]')&&!e.target.closest('input,textarea,select,[contenteditable=true]')){
      drag?.cancel()
      link?.cancel()
      select(null)
    }
  })
  return {beforeRender,afterRender,enter,exit,canEdit,select,connect,editPorts,insertGroup:groups.insert,get selected(){return selected},nodeAction,
    dropPoint(x,y){
      if(!svg?.isConnected)return
      const point=toSvg(x,y)
      return [Math.round(point.x-offset[0]),Math.round(point.y-offset[1])]
    },
    resize,get single(){return selection.size<2},
    get active(){return editMode},get busy(){return !!(drag||link)}}
}
