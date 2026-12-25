// Draw an SVG into a PNG without freezing the page.
const tile=512
// D2 gives every connection one shared mask as large as the diagram, so each
// connection costs a full-size layer. Limit each mask to the shape it covers.
// Only this copy changes: the preview and exported SVG keep the shared mask.
function limitMasks(xml){
  const host=document.createElement('div')
  host.style.cssText='position:absolute;width:0;height:0;overflow:hidden;visibility:hidden'
  // Measuring needs a rendered copy. A shadow root keeps its styles and IDs apart.
  const svg=document.importNode(new DOMParser().parseFromString(xml,'image/svg+xml').documentElement,true)
  host.attachShadow({mode:'open'}).append(svg)
  document.body.append(host)
  try{
    const masks=new Map([...svg.querySelectorAll('mask[id][maskUnits=userSpaceOnUse]')].map(m=>[m.id,m]))
    const uses=[]
    for(const el of svg.querySelectorAll('[mask]')){
      const mask=masks.get(el.getAttribute('mask').match(/^url\(["']?#(.+?)["']?\)$/)?.[1])
      const area=mask&&['x','y','width','height'].map(key=>Number(mask.getAttribute(key)))
      if(!area?.every(Number.isFinite)||!area[2]||!area[3])continue
      // The box leaves out strokes and arrowheads, which scale with the stroke.
      uses.push([el,mask,area,el.getBBox(),Math.max(100,parseFloat(getComputedStyle(el).strokeWidth)*20||0)])
    }
    for(const [i,[el,mask,[x,y,width,height],box,pad]] of uses.entries()){
      const left=Math.max(x,box.x-pad),top=Math.max(y,box.y-pad)
      const right=Math.min(x+width,box.x+box.width+pad),bottom=Math.min(y+height,box.y+box.height+pad)
      if(right<=left||bottom<=top)continue
      const own=mask.cloneNode(true)
      own.id=`${mask.id}-png-${i}`
      for(const [key,value] of Object.entries({x:left,y:top,width:right-left,height:bottom-top}))own.setAttribute(key,value)
      mask.after(own)
      el.setAttribute('mask',`url(#${own.id})`)
    }
    return new XMLSerializer().serializeToString(svg)
  }finally{host.remove()}
}
// Unlike a timer, a message is not slowed down in a background tab.
const pause=()=>new Promise(resolve=>{
  const {port1,port2}=new MessageChannel()
  port1.onmessage=()=>{port1.close();resolve()}
  port2.postMessage(null)
})
function canvas(width,height){
  const el=document.createElement('canvas')
  el.width=width
  el.height=height
  // Software drawing finishes each tile before the next pause.
  const ctx=el.getContext('2d',{willReadFrequently:true})
  ctx.fillStyle='white'
  ctx.fillRect(0,0,width,height)
  return [el,ctx]
}
export async function svgToPng(xml,width,height){
  const image=new Image()
  image.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(limitMasks(xml))
  await image.decode()
  const ratio=Math.min(2,8192/Math.max(width,height)),w=Math.ceil(width*ratio),h=Math.ceil(height*ratio)
  const [page,pageCtx]=canvas(w,h),[part,partCtx]=canvas(tile,tile)
  for(let y=0;y<h;y+=tile)for(let x=0;x<w;x+=tile){
    partCtx.fillRect(0,0,tile,tile)
    partCtx.drawImage(image,-x,-y,w,h)
    pageCtx.drawImage(part,x,y)
    await pause()
  }
  const blob=await new Promise(resolve=>page.toBlob(resolve))
  if(!blob)throw Error('The browser could not create this PNG. Export SVG instead.')
  return blob
}
