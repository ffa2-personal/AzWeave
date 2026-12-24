// Shared by the editor compiler and the browser's offline projection renderer.
import {clearance,routeConnectors,routingInput} from './connector-router.mjs'

export function boardInventory(diagram,groups){
  if(!groups){
    groups=new Set()
    const ids=new Set(diagram.shapes.map(n=>n.id))
    for(const {id} of diagram.shapes){
      for(let i=id.lastIndexOf('.');i>0;i=id.lastIndexOf('.',i-1)){
        const parent=id.slice(0,i)
        if(ids.has(parent)){groups.add(parent);break}
      }
    }
  }
  const shapes=diagram.shapes.map(({id,pos,width,height,type,label,language,icon})=>({
    id,pos,width,height,type,label,language,group:groups.has(id),
    icon:icon?(icon.Scheme==='data'?'embedded':`${icon.Scheme}:${icon.Opaque}`):undefined
  }))
  const edges=diagram.connections.map(({id,src,dst,label,srcArrow,dstArrow})=>({id,src,dst,label,srcArrow,dstArrow}))
  return {shapes,edges}
}

// D2 centres an UNLOCKED_MIDDLE caption at labelPercentage of the route's
// length, so the router's choice of place is drawn exactly. A connector with
// no clear path keeps the layout engine's route. left: the connectors D2
// draws itself, to a table row or class member.
// budget: the search steps the file has left, of which this board may take
// share. above: the routed parent board of a scenario or step.
export function routeBoard(board,ports,budget,above,share){
  const input=routingInput(board)
  // A sequence diagram is D2's to draw.
  if(!input)return null
  const same=(a,b)=>a&&b&&a.x===b.x&&a.y===b.y&&a.width===b.width&&a.height===b.height&&
    a.group===b.group&&a.round===b.round&&a.outline===b.outline&&a.sides===b.sides
  const meets=(p,q,box,pad)=>Math.max(p.x,q.x)>box.x-pad&&Math.min(p.x,q.x)<box.x+box.width+pad&&Math.max(p.y,q.y)>box.y-pad&&Math.min(p.y,q.y)<box.y+box.height+pad
  // A parent's line is kept where it joins the same two boxes in the same
  // places and still keeps its distance from every box and title here.
  const held=new Map()
  if(above){
    const now=new Map(input.boxes.map(b=>[b.id,b])),leaves=input.boxes.filter(b=>!b.group)
    for(const edge of input.edges){
      const was=above.edges.get(edge.id),route=above.routes.get(edge.id)
      if(!was||!route||route.tier||route.caption?.missed||was.src!==edge.src||was.dst!==edge.dst)continue
      if(!same(was.caption||{},edge.caption||{})||!same(above.boxes.get(edge.src),now.get(edge.src))||!same(above.boxes.get(edge.dst),now.get(edge.dst)))continue
      const spans=route.points.slice(1).map((p,i)=>[route.points[i],p]),text=route.caption
      if(spans.some(([p,q])=>leaves.some(l=>l.id!==edge.src&&l.id!==edge.dst&&meets(p,q,l,clearance))||input.walls.some(w=>meets(p,q,w,5))))continue
      if(text&&(leaves.some(l=>meets(text,{x:text.x+text.width,y:text.y+text.height},l,4))||input.walls.some(w=>meets(text,{x:text.x+text.width,y:text.y+text.height},w,4))))continue
      held.set(edge.id,route)
    }
  }
  const todo=input.edges.filter(e=>!held.has(e.id))
  const edges=input.edges.map(e=>held.has(e.id)?{...e,route:held.get(e.id).points,box:held.get(e.id).caption}:e)
  const out=!todo.length?{routes:new Map(),unrouted:[],reasons:new Map()}:
    share>=1?routeConnectors({...input,edges,ports},{budget:Math.floor(share),...(held.size?{only:new Set(todo.map(e=>e.id)),inherited:held}:{})}):
      {routes:new Map(),unrouted:todo.map(e=>e.id),reasons:new Map(todo.map(e=>[e.id,{reason:'budget'}])),spent:true}
  const {unrouted,reasons,work=0,spent=false}=out,routes=new Map([...held,...out.routes])
  budget.left-=work
  for(const edge of board.connections){
    const route=routes.get(edge.id)
    if(!route)continue
    edge.route=route.points
    edge.isCurve=false
    // Tracks are at least 12 apart, so a crossing stays clear of a rounded bend.
    edge.borderRadius=Math.min(edge.borderRadius||0,6)
    if(!route.caption)continue
    edge.labelPosition='UNLOCKED_MIDDLE'
    edge.labelPercentage=route.caption.percentage
  }
  const ids=test=>input.edges.filter(e=>routes.has(e.id)&&test(routes.get(e.id))).map(e=>e.id)
  // close: nearer a shape than the clearance. relaxed: along another line
  // or under a caption. missed: no room for the caption on the line.
  const report={unrouted,reasons:Object.fromEntries(reasons),left:input.left,
    close:ids(r=>r.tier===1),relaxed:ids(r=>r.tier===2),missed:ids(r=>r.caption?.missed),hurried:ids(r=>r.hurried),work,spent,reused:routes.size-out.routes.size}
  // Manual and fixed-side fallbacks can spend only this board's remaining share.
  function spend(n){
    if(report.spent||report.work+n>share){
      report.spent=true
      return false
    }
    report.work+=n
    budget.left-=n
    return true
  }
  return {report,input,routes,spend,boxes:new Map(input.boxes.map(b=>[b.id,b])),edges:new Map(input.edges.map(e=>[e.id,e]))}
}
