const $=s=>document.querySelector(s)

export function setupMinimap(canvas,drawing,pan){
  const map=$('#minimap'),button=$('#mapBtn'),img=map.querySelector('img'),frame=map.querySelector('div')
  let svg,url,queued=false
  function geometry(){
    const r=drawing.firstElementChild?.getBoundingClientRect()
    if(!r?.width||!r.height||!map.clientWidth)return
    const k=Math.min((map.clientWidth-12)/r.width,(map.clientHeight-12)/r.height)
    return {r,k,x:(map.clientWidth-r.width*k)/2,y:(map.clientHeight-r.height*k)/2}
  }
  function paint(){
    queued=false
    if(map.hidden)return
    const g=geometry()
    if(!g)return
    const {r,k,x,y}=g,c=canvas.getBoundingClientRect()
    const place=(el,l,t,w,h)=>Object.assign(el.style,{left:l+'px',top:t+'px',width:w+'px',height:h+'px'})
    place(img,x,y,r.width*k,r.height*k)
    const clamp=(v,max)=>Math.max(0,Math.min(max,v))
    const left=clamp(c.left-r.left,r.width),top=clamp(c.top-r.top,r.height)
    place(frame,x+left*k,y+top*k,Math.max(2,(clamp(c.right-r.left,r.width)-left)*k),
      Math.max(2,(clamp(c.bottom-r.top,r.height)-top)*k))
  }
  function update(){
    if(!map.hidden&&!queued){queued=true;requestAnimationFrame(paint)}
  }
  function render(text){
    svg=text
    if(url){URL.revokeObjectURL(url);url=null}
    if(map.hidden||!svg)return
    url=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml'}))
    img.src=url
    update()
  }
  button.onclick=()=>{
    map.hidden=!map.hidden
    button.setAttribute('aria-pressed',String(!map.hidden))
    render(svg)
  }
  const observer=new ResizeObserver(update)
  observer.observe(canvas)
  observer.observe(map)
  function navigate(e){
    const g=geometry()
    if(!g)return
    const {r,k,x,y}=g,c=canvas.getBoundingClientRect(),m=map.getBoundingClientRect()
    const at=(v,size)=>Math.max(0,Math.min(size,v/k))
    pan(c.left+c.width/2-r.left-at(e.clientX-m.left-map.clientLeft-x,r.width),
      c.top+c.height/2-r.top-at(e.clientY-m.top-map.clientTop-y,r.height))
  }
  map.onpointerdown=e=>{
    if(e.button!==0)return
    map.setPointerCapture(e.pointerId)
    navigate(e)
  }
  map.onpointermove=e=>{if(map.hasPointerCapture(e.pointerId))navigate(e)}
  map.onkeydown=e=>{
    const dir={ArrowLeft:[1,0],ArrowRight:[-1,0],ArrowUp:[0,1],ArrowDown:[0,-1]}[e.key]
    if(dir){e.preventDefault();pan(dir[0]*canvas.clientWidth/4,dir[1]*canvas.clientHeight/4)}
  }
  return {render,update}
}

// Use artwork bounds rather than captions or temporary connection handles.
function boxes(svg){
  return [...svg.querySelectorAll('g.node[data-id]')].map(node=>{
    const r=(node.querySelector('image')||node).getBoundingClientRect()
    return {id:node.dataset.id,x:[r.left,r.left+r.width/2,r.right],y:[r.top,r.top+r.height/2,r.bottom]}
  })
}
export function arrange(svg,selection,positions,action){
  const [axis,kind]=action,index=Number(kind)
  const scale=(svg.d2?.world||svg).getScreenCTM().a
  const items=boxes(svg).filter(b=>selection.has(b.id)&&Object.hasOwn(positions,b.id))
  if(items.length<(index===3?3:2))return
  items.sort((a,b)=>a[axis][0]-b[axis][0])
  const start=items[0][axis][0],end=Math.max(...items.map(b=>b[axis][2]))
  const size=b=>b[axis][2]-b[axis][0]
  const gap=Math.max(0,(end-start-items.reduce((sum,b)=>sum+size(b),0))/(items.length-1))
  let cursor=start
  for(const b of items){
    const delta=index===3?cursor-b[axis][0]:[start,(start+end)/2,end][index]-b[axis][index]
    const i=axis==='x'?0:1
    positions[b.id][i]=Math.round(positions[b.id][i]+delta/scale)
    cursor+=size(b)+gap
  }
}

export function snapDrag(svg,selection,canvas,mode,origin,scale,zero){
  const guides=$('#guides'),rect=canvas.getBoundingClientRect()
  const nodes=mode==='guides'?boxes(svg):[]
  const fixed=nodes.filter(b=>!selection.has(b.id)),moving=nodes.filter(b=>selection.has(b.id))
  if(mode==='grid'){
    const step=16*scale
    guides.style.backgroundSize=`${step}px ${step}px`
    guides.style.backgroundPosition=`${zero.x-rect.left-step/2}px ${zero.y-rect.top-step/2}px`
  }
  function snap(axis,delta,i){
    if(mode==='grid')return Math.round((origin[i]+delta)/16)*16-origin[i]
    let closest=6,line
    for(const b of moving)for(const other of fixed){
      for(let j=0;j<3;j++){
        const error=other[axis][j]-b[axis][j]-delta*scale
        if(Math.abs(error)<Math.abs(closest)){closest=error;line=other[axis][j]}
      }
    }
    if(line===undefined)return delta
    const mark=document.createElement('i')
    mark.style.cssText=axis==='x'?`left:${line-rect.left}px;width:1px;height:100%`:
      `top:${line-rect.top}px;height:1px;width:100%`
    guides.append(mark)
    return delta+closest/scale
  }
  return (dx,dy,bypass)=>{
    guides.replaceChildren()
    guides.classList.toggle('grid',mode==='grid'&&!bypass)
    return bypass||mode==='off'?[dx,dy]:[snap('x',dx,0),snap('y',dy,1)]
  }
}
