import {add,button} from './studio-controls.js'

const limit=8
// Zoom and pan one fitted picture inside a frame. Fit is the starting point, so
// the picture never gets smaller and its edges never leave the frame.
export function setupPanZoom(frame,picture){
  let scale=1,x=0,y=0,idle
  const controls=add(frame,'div','stageZoom')
  controls.setAttribute('role','group')
  controls.setAttribute('aria-label','Zoom')
  const control=(label,title,run,icon)=>{
    const el=button(controls,'',run,icon)
    el.title=title
    el.setAttribute('aria-label',label)
    return el
  }
  control('Zoom out','Zoom out · −',()=>zoom(1/1.4),'Minus')
  const reset=control('Fit scene','Fit scene · 0',()=>fit())
  const percent=add(reset,'span')
  control('Zoom in','Zoom in · +',()=>zoom(1.4),'Plus')
  picture.draggable=false
  function apply(){
    const maxX=frame.clientWidth*(scale-1)/2,maxY=frame.clientHeight*(scale-1)/2
    x=Math.max(-maxX,Math.min(maxX,x))
    y=Math.max(-maxY,Math.min(maxY,y))
    picture.style.transform=scale===1?'':`translate(${x}px,${y}px) scale(${scale})`
    frame.classList.toggle('zoomed',scale>1)
    percent.textContent=scale===1?'Fit':Math.round(scale*100)+'%'
    reset.setAttribute('aria-label',scale===1?'Fit scene':percent.textContent+' · Fit scene')
  }
  // Keep the point under the pointer, or the middle, where it is.
  function zoom(factor,clientX,clientY){
    const box=frame.getBoundingClientRect(),old=scale
    const px=clientX===undefined?0:clientX-box.left-box.width/2,py=clientY===undefined?0:clientY-box.top-box.height/2
    scale=Math.max(1,Math.min(limit,scale*factor))
    if(scale<1.01)scale=1
    x=px-(px-x)*scale/old
    y=py-(py-y)*scale/old
    apply()
  }
  function pan(dx,dy){x+=dx;y+=dy;apply()}
  function fit(){scale=1;x=y=0;apply()}
  function wake(){
    frame.classList.add('active')
    clearTimeout(idle)
    idle=setTimeout(()=>frame.classList.remove('active'),2500)
  }
  frame.addEventListener('wheel',e=>{
    const unit=e.deltaMode===1?16:e.deltaMode===2?frame.clientHeight:1
    if(e.ctrlKey||e.metaKey){
      e.preventDefault()
      // A trackpad pinch sends small deltas often; a wheel notch is about 100.
      zoom(Math.exp(-Math.max(-20,Math.min(20,e.deltaY*unit))*.01),e.clientX,e.clientY)
    }else if(scale>1){
      e.preventDefault()
      if(e.shiftKey&&!e.deltaX)pan(-e.deltaY*unit,0)
      else pan(-e.deltaX*unit,-e.deltaY*unit)
    }else return
    wake()
  },{passive:false})
  frame.addEventListener('pointermove',wake)
  frame.addEventListener('pointerdown',e=>{
    wake()
    if(e.button||scale===1||controls.contains(e.target))return
    let last=e
    frame.setPointerCapture(e.pointerId)
    frame.classList.add('panning')
    frame.onpointermove=m=>{
      pan(m.clientX-last.clientX,m.clientY-last.clientY)
      last=m
    }
    frame.onlostpointercapture=()=>{
      frame.onpointermove=null
      frame.classList.remove('panning')
    }
  })
  new ResizeObserver(apply).observe(frame)
  apply()
  return {
    fit,
    // Returns whether the key was used. Shift+arrow pans only while zoomed in,
    // so plain arrows and presentation remotes always change scene.
    key(e){
      if(e.ctrlKey||e.metaKey||e.altKey||e.target.closest('input,textarea,select'))return false
      const step={ArrowLeft:[1,0],ArrowRight:[-1,0],ArrowUp:[0,1],ArrowDown:[0,-1]}[e.key]
      if(e.key==='+'||e.key==='=')zoom(1.4)
      else if(e.key==='-'||e.key==='_')zoom(1/1.4)
      else if(e.key==='0')fit()
      else if(step&&e.shiftKey&&scale>1)pan(step[0]*frame.clientWidth/8,step[1]*frame.clientHeight/8)
      else return false
      e.preventDefault()
      wake()
      return true
    }
  }
}
