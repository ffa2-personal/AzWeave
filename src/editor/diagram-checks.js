import {collisions,improveRoutes,insertDetour,pathPoints,placeCaptions} from '../core/collisions.mjs'

// Only transfer geometry between copies of the same drawing, never editor controls.
export function copyGeometry(from,to){
  const selector='path.connection,rect.edge-label-wash,rect.edge-label-wash + text,mask rect[fill="black"]'
  const source=from.querySelectorAll(selector),target=to.querySelectorAll(selector)
  if(source.length!==target.length)throw Error('Diagram changed. Reopen Explore.')
  target.forEach((el,i)=>{
    const key=el.localName==='path'?'d':'transform',value=source[i].getAttribute(key)
    if(value===null)el.removeAttribute(key)
    else el.setAttribute(key,value)
    if(key==='d'&&el.nextElementSibling?.matches('.edge-hit'))el.nextElementSibling.setAttribute('d',value)
  })
}

// Sample curves at a bounded cost and coalesce straight sections.
export function checkDrawing(svg,improve=false){
  const labels=[],nodes=[],paths=[],captions=new Map()
  const masks=[...svg.querySelectorAll('mask rect[fill="black"]')]
  const inverse=svg.getScreenCTM().inverse()
  function rect(el,id){
    const r=el.getBoundingClientRect()
    const start=new DOMPoint(r.left,r.top).matrixTransform(inverse)
    const end=new DOMPoint(r.right,r.bottom).matrixTransform(inverse)
    return {id,x:start.x,y:start.y,width:end.x-start.x,height:end.y-start.y}
  }
  function measure(group,id){
    for(const text of group.querySelectorAll('text'))labels.push(rect(text,id))
  }
  for(const el of svg.querySelectorAll('g[data-id]')){
    const id=el.dataset.id
    measure(el,id)
    if(el.classList.contains('node'))nodes.push(rect(el,id))
  }
  for(const {id,src,dst,group} of svg.d2.edges){
    const path=group?.querySelector('path.connection')
    if(!path)continue
    const wash=group.querySelector(':scope > rect.edge-label-wash')
    const text=wash?.nextElementSibling
    if(text?.localName==='text'&&group.querySelectorAll('text').length===1){
      const a=rect(wash,id),b=rect(text,id),x=Math.min(a.x,b.x),y=Math.min(a.y,b.y)
      labels.push({id,x,y,caption:true,width:Math.max(a.x+a.width,b.x+b.width)-x,height:Math.max(a.y+a.height,b.y+b.height)-y})
      const index=masks.findIndex(el=>['x','y','width','height'].every(key=>
        +wash.getAttribute(key)-Number(el.getAttribute(key))===(key==='x'||key==='y'?-1:2)))
      if(index>=0)captions.set(id,[text,wash,...masks.splice(index,1)])
    }else measure(group,id)
    const transform=inverse.multiply(path.getScreenCTM())
    const d=path.getAttribute('d'),lineOffsets=new Map(),parsed=pathPoints(d,lineOffsets)
    const points=parsed?.map(({x,y})=>new DOMPoint(x,y).matrixTransform(transform))||[]
    if(!parsed){
      lineOffsets.clear()
      const length=path.getTotalLength(),steps=Math.min(256,Math.max(1,Math.ceil(length/8)))
      for(let i=0;i<=steps;i++)points.push(path.getPointAtLength(length*i/steps).matrixTransform(transform))
    }
    paths.push({id,src,dst,path,transform,lineOffsets,masked:path.hasAttribute('mask'),parts:points.slice(1).map((p,i)=>[points[i],p])})
  }
  if(improve){
    const bounds=svg.viewBox.baseVal
    const placed=placeCaptions(paths,labels.map(l=>l.caption&&!captions.has(l.id)?{...l,caption:false}:l),nodes,bounds)
    const detours=new Map(),carried=new Map()
    improveRoutes(paths,placed.labels,nodes,bounds,detours,carried)
    // Measurements carry zoom-dependent float noise; written geometry must not.
    const round=n=>Math.round(n*100)/100
    for(const {id,path,transform} of paths){
      const moves=[placed.moved.get(id),carried.get(id)].filter(Boolean)
      if(moves.length){
        const move={x:moves.reduce((sum,m)=>sum+m.x,0),y:moves.reduce((sum,m)=>sum+m.y,0)}
        const local=transform.inverse(),dx=local.a*move.x+local.c*move.y,dy=local.b*move.x+local.d*move.y
        for(const el of captions.get(id))el.setAttribute('transform',`translate(${round(dx)},${round(dy)})`)
      }
      if(!detours.has(id))continue
      const local=transform.inverse()
      path.setAttribute('d',insertDetour(path.getAttribute('d'),detours.get(id),
        point=>{
          const {x,y}=new DOMPoint(point.x,point.y).matrixTransform(local)
          return {x:round(x),y:round(y)}
        }))
    }
    return checkDrawing(svg)
  }
  return collisions(paths,labels,nodes)
}
