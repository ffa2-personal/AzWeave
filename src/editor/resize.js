import {smallestSize,largestSize} from '../core/sizing.mjs'
import {groupKey} from '../core/group-source.mjs'
import {blockType} from '../core/content-blocks.mjs'
import {pin} from '../core/d2-source.mjs'
import {d2Positions} from './d2-view.js'

const NS='http://www.w3.org/2000/svg'
const make=(tag,attrs)=>{
  const el=document.createElementNS(NS,tag)
  for(const [key,value] of Object.entries(attrs))el.setAttribute(key,value)
  return el
}
// Corner handles for the component or group in the inspector. The edit itself
// is the shared `size` edit, so MCP reaches the same result.
export function setupResize({api,notify,format,view,source,current,toSvg,locks,blocked,commit,busy,setDrag}){
  const allowed=node=>{
    const svg=view()
    return !!svg?.d2&&!!node&&!node.src&&groupKey.test(node.id)&&!blocked()&&svg.d2.nodes.get(node.id)===node&&
      (!blockType(node)||!!svg.d2.model?.services.some(s=>s.id===node.id))
  }
  const clear=()=>view()?.querySelectorAll('.az-resize').forEach(el=>el.remove())
  async function apply(id,action){
    const original=source()
    if(!current())throw Error('Wait for the preview to finish.')
    // Every component keeps the place it has on screen, as after a drag.
    const text=pin(original,d2Positions(view()))
    const draft=await api('studioPreview',{text,format:format(),edit:{kind:'size',id,action}})
    if(source()!==original||!current())throw Error('The diagram changed. Select the component again.')
    commit(draft.text)
    return draft.size
  }
  // The handles have their own layer: inside the component they would change its
  // measured box, which centering, the minimap and connection points read.
  function show(node){
    clear()
    if(!allowed(node)||locks().has(node.id))return
    const {pos:{x,y},width,height}=node,layer=make('g',{class:'az-resize'})
    // A group starts at its first member, so only its far corner can move.
    for(const corner of node.group?['se']:['nw','ne','sw','se']){
      const handle=make('rect',{class:'resize-handle','data-corner':corner,width:9,height:9,rx:2,
        x:(corner.includes('e')?x+width:x)-4.5,y:(corner.includes('s')?y+height:y)-4.5})
      const title=make('title',{})
      title.textContent='Drag to resize'
      handle.append(title)
      handle.addEventListener('pointerdown',e=>start(e,node,corner,layer,handle))
      layer.append(handle)
    }
    view().d2.world.append(layer)
  }
  function start(e,node,corner,layer,handle){
    if(e.button||busy()||!current())return
    e.preventDefault()
    e.stopPropagation()
    const card=!!view().d2.model?.services.some(s=>s.id===node.id)
    const {pos,width,height}=node,nodes=[...view().d2.nodes.values()],from=toSvg(e.clientX,e.clientY),pointer=e.pointerId
    const outline=make('rect',{class:'resize-outline',x:pos.x,y:pos.y,width,height,rx:4}),label=make('text',{class:'resize-size'})
    layer.prepend(outline)
    layer.append(label)
    if(e.isTrusted)handle.setPointerCapture(pointer)
    let next
    const move=ev=>{
      if(ev.pointerId!==pointer)return
      if(!next&&Math.hypot(ev.clientX-e.clientX,ev.clientY-e.clientY)<4)return
      const p=toSvg(ev.clientX,ev.clientY),dx=(p.x-from.x)*(corner.includes('e')?1:-1),dy=(p.y-from.y)*(corner.includes('s')?1:-1)
      const least=smallestSize(node,nodes,{height:Math.round(height+dy),card})
      const w=Math.min(largestSize,Math.max(least.width,Math.round(width+dx))),h=Math.min(largestSize,Math.max(least.height,Math.round(height+dy)))
      const x=corner.includes('e')?pos.x:Math.round(pos.x+width-w),y=corner.includes('s')?pos.y:Math.round(pos.y+height-h)
      next={width:w,height:h,...(!node.group&&(x!==pos.x||y!==pos.y)&&{position:[x,y]})}
      for(const [key,value] of Object.entries({x,y,width:w,height:h}))outline.setAttribute(key,value)
      label.setAttribute('x',x+w/2)
      label.setAttribute('y',y+h+20)
      label.textContent=`${w} × ${h}`
    }
    const finish=()=>{
      window.removeEventListener('pointermove',move)
      window.removeEventListener('pointerup',up)
      window.removeEventListener('pointercancel',cancel)
      window.removeEventListener('blur',cancel)
      if(handle.hasPointerCapture(pointer))handle.releasePointerCapture(pointer)
      setDrag(null)
    }
    const restore=()=>{outline.remove();label.remove()}
    const cancel=()=>{finish();restore()}
    const up=async ev=>{
      if(ev.pointerId!==pointer)return
      finish()
      if(!next||next.width===Math.round(width)&&next.height===Math.round(height))return restore()
      try{await apply(node.id,{op:'set',...next})}
      catch(error){restore();notify(error.message)}
    }
    setDrag({cancel})
    window.addEventListener('pointermove',move)
    window.addEventListener('pointerup',up)
    window.addEventListener('pointercancel',cancel)
    window.addEventListener('blur',cancel)
  }
  return {show,clear,apply,allowed,locked:id=>locks().has(id)}
}
