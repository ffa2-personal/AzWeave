// Routes every connector of one board at right angles and places its caption.
// Boxes never move. Tracks come from box edges plus clearance and from lanes
// in the gaps between them, so cost follows the number of shapes, not the
// canvas area. Coordinates are D2 layout units.

class Heap{
  constructor(){this.keys=[];this.values=[]}
  get size(){return this.keys.length}
  push(key,value){
    const {keys,values}=this
    let i=keys.length
    keys.push(key)
    values.push(value)
    while(i){
      const up=(i-1)>>1
      if(keys[up]<=key)break
      keys[i]=keys[up];values[i]=values[up]
      i=up
    }
    keys[i]=key;values[i]=value
  }
  pop(){
    const {keys,values}=this,top=values[0],key=keys.pop(),value=values.pop()
    const n=keys.length
    if(n){
      let i=0
      for(;;){
        let child=2*i+1
        if(child>=n)break
        if(child+1<n&&keys[child+1]<keys[child])child++
        if(keys[child]>=key)break
        keys[i]=keys[child];values[i]=values[child]
        i=child
      }
      keys[i]=key;values[i]=value
    }
    return top
  }
}

// Directions: 0 right, 1 down, 2 left, 3 up.
const DX=[1,0,-1,0],DY=[0,1,0,-1]
const sideDir={right:0,bottom:1,left:2,top:3}
const overlaps=(a,b,gap=0)=>a.x<b.x+b.width+gap&&a.x+a.width+gap>b.x&&a.y<b.y+b.height+gap&&a.y+a.height+gap>b.y
const contains=(a,b)=>b.x>=a.x&&b.y>=a.y&&b.x+b.width<=a.x+a.width&&b.y+b.height<=a.y+a.height
// An axis-aligned span against a box grown by pad.
const hits=(a,b,box,pad)=>Math.max(a.x,b.x)>box.x-pad&&Math.min(a.x,b.x)<box.x+box.width+pad&&
  Math.max(a.y,b.y)>box.y-pad&&Math.min(a.y,b.y)<box.y+box.height+pad
const first=(list,value)=>{
  let lo=0,hi=list.length
  while(lo<hi){
    const mid=(lo+hi)>>1
    if(list[mid]<value)lo=mid+1
    else hi=mid
  }
  return lo
}
const after=(list,value)=>{
  let lo=0,hi=list.length
  while(lo<hi){
    const mid=(lo+hi)>>1
    if(list[mid]<=value)lo=mid+1
    else hi=mid
  }
  return lo
}

// Keep the more important of two tracks that would sit closer than gap, then
// spread lanes over what is left between neighbours.
function tracks(base,{gap,lane,lanes}){
  const kept=[]
  for(const {v,rank} of base.sort((a,b)=>a.rank-b.rank||a.v-b.v)){
    const at=first(kept,v)
    if(kept[at]===v)continue
    if(rank&&((at<kept.length&&kept[at]-v<gap)||(at&&v-kept[at-1]<gap)))continue
    kept.splice(at,0,v)
  }
  const out=[]
  for(const [i,v] of kept.entries()){
    out.push(v)
    const next=kept[i+1]
    if(next===undefined)break
    const count=Math.min(lanes,Math.floor((next-v)/lane)-1)
    for(let k=1;k<=count;k++)out.push(Math.round(v+(next-v)*k/(count+1)))
  }
  return Float64Array.from(new Set(out)).sort()
}

const defaults={clear:10,gap:12,lane:22,lanes:6,margin:26,bend:40,cross:300,shared:4000,covered:1500,
  near:1,hug:2,along:6,band:16,aside:22,foreign:.25,offCentre:.2,weight:1,passes:2,stub:6,detours:4}

// boxes: {id,x,y,width,height,group,parent,round}. A round box takes lines at
// the middle of a side only. walls: titles and other text to keep off.
// edges: {id,src,dst,caption:{width,height}}. ports: edge id to [side,side].
// only: route these edge ids and keep every other edge's given route.
export function routeConnectors({boxes,walls=[],edges,ports=new Map()},{only,...custom}={}){
  const o={...defaults,...custom}
  const byId=new Map(boxes.map(b=>[b.id,b]))
  const leaves=boxes.filter(b=>!b.group),groups=boxes.filter(b=>b.group).sort((a,b)=>b.width*b.height-a.width*a.height||(a.id<b.id?-1:1))
  const routes=new Map(),unrouted=[]
  const todo=edges.filter(e=>byId.has(e.src)&&byId.has(e.dst)&&(!only||only.has(e.id)))
  if(!boxes.length||!todo.length)return {routes,unrouted}
  const ancestor=(a,b)=>{
    for(let id=byId.get(b)?.parent;id!==undefined&&id!==null;id=byId.get(id)?.parent)if(id===a)return true
    return false
  }
  const kept=only?edges.filter(e=>!only.has(e.id)&&e.route?.length>1):[]

  // A self-loop wraps a free corner of its box. Its outline joins the tracks.
  const loops=new Map(),loopCount=new Map()
  for(const edge of todo.filter(e=>e.src===e.dst).sort((a,b)=>a.id<b.id?-1:1)){
    const b=byId.get(edge.src),n=loopCount.get(b.id)||0
    loopCount.set(b.id,n+1)
    const reach=18+12*(n>>2),p=Math.min(24,b.width/3),q=Math.min(16,b.height/3)
    const corners=[0,1,2,3].map(k=>{
      const sx=k===0||k===1?1:-1,sy=k===1||k===2?1:-1
      const ex=sx>0?b.x+b.width:b.x,ey=sy>0?b.y+b.height:b.y
      return [{x:ex,y:ey-sy*q},{x:ex+sx*reach,y:ey-sy*q},{x:ex+sx*reach,y:ey+sy*reach},{x:ex-sx*p,y:ey+sy*reach},{x:ex-sx*p,y:ey}]
    })
    const free=points=>!points.slice(1).some((point,i)=>leaves.some(l=>l!==b&&hits(points[i],point,l,2))||walls.some(w=>hits(points[i],point,w,5)))
    const order=[0,1,2,3].map(k=>(k+n)%4)
    loops.set(edge.id,corners[order.find(k=>free(corners[k]))??order[0]])
  }

  const xb=[],yb=[]
  let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity
  for(const b of boxes){
    x0=Math.min(x0,b.x);y0=Math.min(y0,b.y);x1=Math.max(x1,b.x+b.width);y1=Math.max(y1,b.y+b.height)
    const rank=b.group?3:2,middle=b.group?3:b.round?0:1
    if(b.group){
      xb.push({v:b.x+o.clear,rank},{v:b.x+b.width-o.clear,rank})
      yb.push({v:b.y+o.clear,rank},{v:b.y+b.height-o.clear,rank})
      // Tracks a visible gap away from each border, for lines that run beside it.
      for(const d of [-o.aside,o.aside]){
        xb.push({v:b.x+d,rank:4},{v:b.x+b.width+d,rank:4})
        yb.push({v:b.y+d,rank:4},{v:b.y+b.height+d,rank:4})
      }
    }
    xb.push({v:b.x-o.clear,rank},{v:b.x+b.width+o.clear,rank},{v:b.x+b.width/2,rank:middle})
    yb.push({v:b.y-o.clear,rank},{v:b.y+b.height+o.clear,rank},{v:b.y+b.height/2,rank:middle})
  }
  for(const w of walls){
    xb.push({v:w.x-o.stub,rank:3},{v:w.x+w.width+o.stub,rank:3})
    yb.push({v:w.y-o.stub,rank:3},{v:w.y+w.height+o.stub,rank:3})
  }
  for(const points of [...loops.values(),...kept.map(e=>e.route)])for(const p of points){
    xb.push({v:p.x,rank:0})
    yb.push({v:p.y,rank:0})
  }
  for(const k of [1,2]){
    xb.push({v:x0-k*o.margin,rank:3},{v:x1+k*o.margin,rank:3})
    yb.push({v:y0-k*o.margin,rank:3},{v:y1+k*o.margin,rank:3})
  }
  const xs=tracks(xb,o),ys=tracks(yb,o),nx=xs.length,ny=ys.length,count=nx*ny

  // h arrays describe the span from a node to its right neighbour, v arrays
  // the span to the node below it.
  const hBlock=new Uint8Array(count),vBlock=new Uint8Array(count)
  const hRate=new Float32Array(count),vRate=new Float32Array(count)
  const hGroup=new Int16Array(count).fill(-1),vGroup=new Int16Array(count).fill(-1)
  const hUse=new Uint8Array(count),vUse=new Uint8Array(count),hCover=new Uint8Array(count),vCover=new Uint8Array(count)
  const nH=new Uint8Array(count),nV=new Uint8Array(count),bendAt=new Uint8Array(count)
  // Tracks closer than the usual gap put a crossing within a rounded bend's
  // reach: 1 for such a neighbour to the left or right, 2 for above or below.
  const close=new Uint8Array(count)
  for(let j=0;j<ny;j++)for(let i=0;i<nx;i++)close[j*nx+i]=((i&&xs[i]-xs[i-1]<o.gap)||(i<nx-1&&xs[i+1]-xs[i]<o.gap)?1:0)|
    ((j&&ys[j]-ys[j-1]<o.gap)||(j<ny-1&&ys[j+1]-ys[j]<o.gap)?2:0)
  function beside(at,uses){
    const i=at%nx
    let total=0
    for(let k=1;i-k>=0&&xs[i]-xs[i-k]<o.gap;k++)total+=uses[at-k]
    for(let k=1;i+k<nx&&xs[i+k]-xs[i]<o.gap;k++)total+=uses[at+k]
    return total
  }
  function above(at,uses){
    const j=(at/nx)|0
    let total=0
    for(let k=1;j-k>=0&&ys[j]-ys[j-k]<o.gap;k++)total+=uses[at-k*nx]
    for(let k=1;j+k<ny&&ys[j+k]-ys[j]<o.gap;k++)total+=uses[at+k*nx]
    return total
  }
  function zone(l,t,r,b,onH,onV){
    const i0=after(xs,l),i1=first(xs,r)-1,j0=after(ys,t),j1=first(ys,b)-1
    if(onH)for(let j=j0;j<=j1;j++)for(let i=Math.max(0,i0-1);i<=Math.min(nx-2,i1);i++)onH(j*nx+i)
    if(onV)for(let i=i0;i<=i1;i++)for(let j=Math.max(0,j0-1);j<=Math.min(ny-2,j1);j++)onV(j*nx+i)
  }
  const grown=(b,pad,onH,onV)=>zone(b.x-pad,b.y-pad,b.x+b.width+pad,b.y+b.height+pad,onH,onV)
  for(const b of leaves){
    grown(b,2,at=>hBlock[at]=1,at=>vBlock[at]=1)
    grown(b,o.clear,at=>hRate[at]=o.near,at=>vRate[at]=o.near)
  }
  for(const w of walls)grown(w,5,at=>hBlock[at]=1,at=>vBlock[at]=1)
  groups.forEach((b,index)=>{
    grown(b,0,at=>hGroup[at]=index,at=>vGroup[at]=index)
    // Running beside a border costs, and on it costs more; crossing it at a
    // right angle does not. A line keeps a visible gap wherever it has room.
    for(const [pad,rate] of [[o.band,o.hug],[o.stub,o.along]]){
      for(const y of [b.y,b.y+b.height])zone(b.x-pad,y-pad,b.x+b.width+pad,y+pad,at=>hRate[at]=Math.max(hRate[at],rate))
      for(const x of [b.x,b.x+b.width])zone(x-pad,b.y-pad,x+pad,b.y+b.height+pad,null,at=>vRate[at]=Math.max(vRate[at],rate))
    }
  })
  const cover=(box,by)=>grown(box,5,at=>hCover[at]+=by,at=>vCover[at]+=by)

  const portUse=new Map()
  const portKey=(id,p)=>id+'\n'+p.x+','+p.y
  // Record a drawn polyline on the tracks it follows.
  function mark(points,by){
    for(let k=1;k<points.length;k++){
      const a=points[k-1],b=points[k]
      if(a.y===b.y){
        const j=first(ys,a.y)
        if(ys[j]!==a.y)continue
        const i0=first(xs,Math.min(a.x,b.x)),i1=after(xs,Math.max(a.x,b.x))-1
        for(let i=i0;i<=i1;i++){
          nH[j*nx+i]+=by
          if(i<i1)hUse[j*nx+i]+=by
        }
      }else if(a.x===b.x){
        const i=first(xs,a.x)
        if(xs[i]!==a.x)continue
        const j0=first(ys,Math.min(a.y,b.y)),j1=after(ys,Math.max(a.y,b.y))-1
        for(let j=j0;j<=j1;j++){
          nV[j*nx+i]+=by
          if(j<j1)vUse[j*nx+i]+=by
        }
      }
      if(k>1){
        const i=first(xs,a.x),j=first(ys,a.y)
        if(xs[i]===a.x&&ys[j]===a.y)bendAt[j*nx+i]+=by
      }
    }
  }
  function place(edge,route,by){
    mark(route.points,by)
    for(const [id,p] of [[edge.src,route.points[0]],[edge.dst,route.points.at(-1)]]){
      const key=portKey(id,p)
      portUse.set(key,(portUse.get(key)||0)+by)
    }
    if(route.caption)cover(route.caption,by)
    if(route.loop)cover(route.loop,by)
  }

  // Where a line may leave a box: one door per track that meets a side.
  const doorCache=new Map()
  function doors(id,side,inward){
    const key=id+'\n'+side+'\n'+inward
    if(doorCache.has(key))return doorCache.get(key)
    const b=byId.get(id),out=[]
    const blockers=[...leaves.filter(l=>l!==b),...walls]
    for(const name of Object.hasOwn(sideDir,side)?[side]:Object.keys(sideDir)){
      const out0=sideDir[name],dir=inward?(out0+2)%4:out0,flat=out0%2===1
      const list=flat?xs:ys,from=flat?b.x:b.y,size=flat?b.width:b.height
      const inset=Math.min(12,size/4),centre=from+size/2
      const edge=name==='right'?b.x+b.width:name==='left'?b.x:name==='bottom'?b.y+b.height:b.y
      const across=flat?ys:xs,sign=flat?DY[dir]:DX[dir]
      const k=sign>0?first(across,edge+o.stub):after(across,edge-o.stub)-1
      if(k<0||k>=across.length)continue
      for(let t=first(list,from+inset);t<list.length&&list[t]<=from+size-inset;t++){
        if(b.round&&list[t]!==centre)continue
        const tip=flat?{x:list[t],y:edge}:{x:edge,y:list[t]}
        const node=flat?k*nx+t:t*nx+k,end=flat?{x:tip.x,y:across[k]}:{x:across[k],y:tip.y}
        if(blockers.some(w=>hits(tip,end,w,2)))continue
        out.push({node,dir,tip,length:Math.abs(across[k]-edge),off:Math.abs(list[t]-centre)*o.offCentre,key:portKey(id,tip)})
      }
    }
    doorCache.set(key,out)
    return out
  }

  const g=new Float64Array(count*4),from=new Int32Array(count*4),stamp=new Uint32Array(count*4),goalAt=new Uint32Array(count)
  const hx=new Float64Array(nx),hy=new Float64Array(ny)
  let run=0
  // strict forbids what relaxed only charges for: a shared track, a line
  // under a caption and a crossing on a bend.
  function search(edge,strict){
    const a=byId.get(edge.src),b=byId.get(edge.dst),pair=ports.get(edge.id)||[]
    const starts=doors(edge.src,pair[0],ancestor(edge.src,edge.dst))
    const goals=new Map()
    run++
    for(const door of doors(edge.dst,pair[1],ancestor(edge.dst,edge.src))){
      if(!goals.has(door.node))goals.set(door.node,[])
      goals.get(door.node).push(door)
      goalAt[door.node]=run
    }
    if(!starts.length||!goals.size)return null
    const home=groups.map(box=>box===a||box===b||contains(box,a)||contains(box,b))
    // Distance to the box, negative before it, plus the bend it takes to face it.
    for(let i=0;i<nx;i++)hx[i]=xs[i]<b.x?xs[i]-b.x:Math.max(0,xs[i]-b.x-b.width)
    for(let j=0;j<ny;j++)hy[j]=ys[j]<b.y?ys[j]-b.y:Math.max(0,ys[j]-b.y-b.height)
    const {bend,cross,weight}=o,shared=strict?Infinity:o.shared,covered=strict?Infinity:o.covered
    const heap=new Heap()
    let best=Infinity,end=null
    const visit=(state,cost,parent)=>{
      if(stamp[state]===run&&g[state]<=cost)return
      stamp[state]=run
      g[state]=cost
      from[state]=parent
      const at=state>>2,dir=state&3,dx=hx[at%nx],dy=hy[(at/nx)|0]
      const turn=dx&&dy?bend:dx?(dir===(dx<0?0:2)?0:bend):dy?(dir===(dy<0?1:3)?0:bend):0
      heap.push(cost+(Math.abs(dx)+Math.abs(dy)+turn)*weight,state)
    }
    const port=door=>portUse.get(door.key)?shared:0
    // Passing node at with travel direction dir and leaving by next. A bend
    // is rounded, so a crossing also keeps off the tracks right beside one.
    const through=(at,dir,next)=>{
      const tight=close[at]
      if(dir!==next)return bend+(nH[at]+nV[at]+(tight&1&&beside(at,nV))+(tight&2&&above(at,nH))?shared:0)
      if(!(dir&1?nH[at]:nV[at]))return bendAt[at]?shared:0
      return cross+(bendAt[at]+(dir&1?tight&1&&beside(at,bendAt):tight&2&&above(at,bendAt))?shared:0)
    }
    starts.forEach((door,index)=>{
      const cost=door.length+door.off+port(door)
      if(cost<Infinity)visit(door.node*4+door.dir,cost,-1-index)
    })
    while(heap.size&&heap.keys[0]<best){
      const state=heap.pop(),at=state>>2,dir=state&3,cost=g[state]
      if(goalAt[at]===run)for(const door of goals.get(at)){
        // Arrive moving into the box: the door's direction points out of it.
        if(dir===door.dir)continue
        const total=cost+through(at,dir,(door.dir+2)%4)+door.length+door.off+port(door)
        if(total<best){best=total;end={state,door}}
      }
      const i=at%nx,j=(at/nx)|0
      for(let next=0;next<4;next++){
        if(next===(dir+2)%4)continue
        const ni=i+DX[next],nj=j+DY[next]
        if(ni<0||nj<0||ni>=nx||nj>=ny)continue
        const to=nj*nx+ni,span=next<2?at:to
        let step=through(at,dir,next)
        if(next&1){
          if(vBlock[span])continue
          const group=vGroup[span]
          step+=Math.abs(ys[nj]-ys[j])*(1+vRate[span]+(group>=0&&!home[group]?o.foreign:0))+(vUse[span]?shared:0)+(vCover[span]?covered:0)
        }else{
          if(hBlock[span])continue
          const group=hGroup[span]
          step+=Math.abs(xs[ni]-xs[i])*(1+hRate[span]+(group>=0&&!home[group]?o.foreign:0))+(hUse[span]?shared:0)+(hCover[span]?covered:0)
        }
        if(step<Infinity)visit(to*4+next,cost+step,state)
      }
    }
    if(!end)return null
    const points=[end.door.tip]
    let state=end.state
    while(state>=0){
      points.push({x:xs[(state>>2)%nx],y:ys[((state>>2)/nx)|0]})
      state=from[state]
    }
    points.push(starts[-1-state].tip)
    return {points:simplify(points.reverse()),relaxed:!strict}
  }
  // Lines this path crosses, counted before it is recorded.
  function crossings(points){
    let total=0
    for(let k=1;k<points.length;k++){
      const a=points[k-1],b=points[k]
      if(a.y===b.y){
        const j=first(ys,a.y)
        if(ys[j]!==a.y)continue
        for(let i=after(xs,Math.min(a.x,b.x)),i1=first(xs,Math.max(a.x,b.x));i<i1;i++)if(nV[j*nx+i])total++
      }else if(a.x===b.x){
        const i=first(xs,a.x)
        if(xs[i]!==a.x)continue
        for(let j=after(ys,Math.min(a.y,b.y)),j1=first(ys,Math.max(a.y,b.y));j<j1;j++)if(nH[j*nx+i])total++
      }
    }
    return total
  }

  const drawn=()=>[...routes.values()].flatMap(r=>r.points.slice(1).map((p,i)=>[r.points[i],p,r]))
  // On its own line, preferably a level span near the middle. A span too
  // short to carry the caption is the fallback and is marked as missed.
  function caption(edge,route,parts){
    const size=edge.caption
    if(!size)return null
    const pts=route.points,taken=[...walls,...[...routes.values()].filter(r=>r!==route&&r.caption).map(r=>r.caption)]
    const lengths=pts.slice(1).map((p,i)=>Math.abs(p.x-pts[i].x)+Math.abs(p.y-pts[i].y))
    const total=lengths.reduce((sum,v)=>sum+v,0)
    let best=Infinity,winner,second=Infinity,fallback,walked=0
    for(const [k,len] of lengths.entries()){
      const a=pts[k],b=pts[k+1],flat=a.y===b.y
      const need=(flat?size.width:size.height)+12,fits=len>=need||!!route.loop
      const steps=len>need?Math.max(1,Math.floor((len-need)/12)):0
      for(let s=0;len&&s<=steps;s++){
        const along=steps?need/2+(len-need)*s/steps:len/2
        const score=Math.abs(walked+along-total/2)+(flat?0:40)
        if(score>=(fits?best:second))continue
        const x=a.x+Math.sign(b.x-a.x)*along,y=a.y+Math.sign(b.y-a.y)*along
        const box={x:x-size.width/2,y:y-size.height/2,width:size.width,height:size.height,percentage:(walked+along)/total}
        const clear=!leaves.some(n=>overlaps(n,box,4))&&!taken.some(l=>overlaps(l,box,4))&&
          !parts.some(([c,d,owner])=>owner!==route&&hits(c,d,box,5))&&
          (!fits||!!route.loop||!pts.slice(1).some((p,i)=>i!==k&&hits(pts[i],p,box,5)))
        if(fits&&clear){
          best=score
          winner=box
        }else if(!fits||!winner){
          const rank=score+(clear?0:1e6)
          if(rank<second){
            second=rank
            fallback=box
          }
        }
      }
      walked+=len
    }
    return winner||(fallback?{...fallback,missed:true}:null)
  }
  // Boxes closer than two clearances have no track between them.
  function direct(edge){
    const a=byId.get(edge.src),b=byId.get(edge.dst),pair=ports.get(edge.id)||[]
    if(a.group||b.group||a.round||b.round)return null
    for(const [name,low,high,from,size] of [['right','x','width','y','height'],['bottom','y','height','x','width']])for(const [p,q,flip] of [[a,b,false],[b,a,true]]){
      const gap=q[low]-p[low]-p[high]
      if(gap<=0||gap>=2*o.clear+o.gap)continue
      const lo=Math.max(p[from],q[from]),hi=Math.min(p[from]+p[size],q[from]+q[size])
      if(hi-lo<8)continue
      const other=name==='right'?'left':'top',sides=flip?[other,name]:[name,other]
      if(pair.some((side,i)=>side&&side!=='auto'&&side!==sides[i]))continue
      const at=Math.round((lo+hi)/2)
      const points=[{[low]:p[low]+p[high],[from]:at},{[low]:q[low],[from]:at}]
      if([...leaves.filter(l=>l!==a&&l!==b),...walls].some(w=>hits(points[0],points[1],w,2)))continue
      return {points:flip?points.reverse():points}
    }
    return null
  }

  const centre=id=>{const b=byId.get(id);return {x:b.x+b.width/2,y:b.y+b.height/2}}
  const span=e=>{const a=centre(e.src),b=centre(e.dst);return Math.abs(a.x-b.x)+Math.abs(a.y-b.y)}
  const order=todo.map(e=>({e,span:span(e)})).sort((a,b)=>a.span-b.span||(a.e.id<b.e.id?-1:a.e.id>b.e.id?1:0)).map(x=>x.e)
  for(const edge of kept){
    const route={points:edge.route,caption:edge.box||null}
    routes.set(edge.id,route)
    place(edge,route,1)
  }
  const failed=new Set()
  for(let pass=0;pass<(only?1:o.passes);pass++)for(const edge of order){
    const old=routes.get(edge.id)
    // A path that crosses nothing has little to gain from another search.
    if(old&&!old.crossings&&!old.relaxed&&!old.caption?.missed)continue
    if(old){
      place(edge,old,-1)
      routes.delete(edge.id)
    }
    let route
    if(loops.has(edge.id)){
      const points=loops.get(edge.id)
      const lx=Math.min(...points.map(p=>p.x)),ly=Math.min(...points.map(p=>p.y))
      route={points,loop:{x:lx,y:ly,width:Math.max(...points.map(p=>p.x))-lx,height:Math.max(...points.map(p=>p.y))-ly}}
    }else route=direct(edge)||search(edge,true)
    // Others have closed in since: the earlier path is still the clear one.
    if(!route&&old&&!old.relaxed){
      routes.set(edge.id,old)
      place(edge,old,1)
      continue
    }
    route||=search(edge,false)
    if(!route){
      failed.add(edge.id)
      continue
    }
    failed.delete(edge.id)
    if(edge.caption){
      const parts=drawn()
      route.caption=caption(edge,route,parts)
      // No room on this path: lengthen it by trying others that avoid it.
      const marked=[]
      for(let last=route;route.caption.missed&&!route.loop&&marked.length<o.detours;){
        mark(last.points,1)
        marked.push(last)
        last=search(edge,true)
        if(!last)break
        last.caption=caption(edge,last,parts)
        if(!last.caption.missed)route=last
      }
      for(const other of marked)mark(other.points,-1)
    }
    route.crossings=crossings(route.points)
    routes.set(edge.id,route)
    place(edge,route,1)
  }
  for(const edge of todo)if(failed.has(edge.id))unrouted.push(edge.id)
  for(const edge of kept)routes.delete(edge.id)
  return {routes,unrouted,size:[nx,ny]}
}

function simplify(points){
  const out=[]
  for(const p of points){
    const a=out.at(-2),b=out.at(-1)
    if(b&&b.x===p.x&&b.y===p.y)continue
    if(a&&((a.x===b.x&&b.x===p.x)||(a.y===b.y&&b.y===p.y)))out.pop()
    out.push(p)
  }
  return out
}

// Where D2 draws a shape's title: 5 units from the edge its position names,
// flush with the corner when outside, and astride the edge for a border one.
// The layout engine chooses the position, so it is read, never assumed.
export function labelBox(s){
  if(!s.label||!s.labelWidth||!s.labelHeight||!s.labelPosition)return null
  const [where,second,third]=s.labelPosition.split('_')
  if(where!=='INSIDE'&&where!=='OUTSIDE'&&where!=='BORDER')return null
  const w=s.labelWidth,h=s.labelHeight,{x,y}=s.pos,r=x+s.width,b=y+s.height
  const outside=where==='OUTSIDE',border=where==='BORDER'
  const pick=(key,low,mid,high)=>key==='TOP'||key==='LEFT'?low:key==='BOTTOM'||key==='RIGHT'?high:mid
  let lx,ly
  if(second==='LEFT'||second==='RIGHT'){
    lx=pick(second,outside?x-5-w:x-w/2,0,outside?r+5:r-w/2)
    ly=pick(third,y+5,y+s.height/2-h/2,b-5-h)
  }else{
    // Measured on D2 0.4.0: an outside top-left title starts 5 left of the box.
    lx=pick(third,outside&&second==='TOP'?x-5:x+5,x+s.width/2-w/2,r-5-w)
    ly=pick(second,outside?y-5-h:border?y-h/2:y+5,y+s.height/2-h/2,outside?b+5:border?b-h/2:b-5-h)
  }
  // The checker has no font metrics and estimates half an em per character
  // about the same centre; cover whichever is wider.
  const long=Math.max(...s.label.split('\n').map(line=>line.length))
  const width=Math.max(w,long*(s.fontSize||16)*.5)
  return {id:s.id,x:lx-(width-w)/2,y:ly,width,height:h}
}
const straightSided=new Set(['rectangle','square','page','document','cylinder','queue','package','step','callout','stored_data',
  'class','sql_table','code','text','image','parallelogram','hierarchy','sequence_diagram'])

// Router input for one D2 board. Shapes drawn by another shape (a sequence
// diagram's actors, a table's rows) are left to D2 along with their lines.
export function routingInput(diagram){
  const ids=new Set(diagram.shapes.map(s=>s.id)),parents=new Map(),grouped=new Set()
  for(const {id} of diagram.shapes){
    // Dots inside quoted key segments do not introduce an ancestor.
    let end=id.lastIndexOf('.')
    while(end>0&&!ids.has(id.slice(0,end)))end=id.lastIndexOf('.',end-1)
    if(end>0){
      parents.set(id,id.slice(0,end))
      grouped.add(id.slice(0,end))
    }
  }
  const opaque=new Set(diagram.shapes.filter(s=>s.type==='sequence_diagram'||s.type==='sql_table'||s.type==='class').map(s=>s.id))
  const hidden=id=>{
    for(let p=parents.get(id);p!==undefined;p=parents.get(p))if(opaque.has(p))return true
    return false
  }
  // A lifeline has no shape at its far end: the whole board is a sequence diagram.
  if(diagram.connections.some(e=>(!ids.has(e.src)||!ids.has(e.dst))&&![e.src,e.dst].some(id=>ids.has(id)&&hidden(id))))return null
  const boxes=[],walls=[]
  for(const s of diagram.shapes){
    if(hidden(s.id))continue
    const group=grouped.has(s.id)&&!opaque.has(s.id)
    boxes.push({id:s.id,x:s.pos.x,y:s.pos.y,width:s.width,height:s.height,group,parent:parents.get(s.id)??null,round:!group&&!straightSided.has(s.type)})
    const label=labelBox(s)
    if(label&&(group||!/^INSIDE/.test(s.labelPosition)))walls.push(label)
  }
  const shown=new Set(boxes.map(b=>b.id))
  const edges=diagram.connections.filter(e=>shown.has(e.src)&&shown.has(e.dst)).map(e=>({id:e.id,src:e.src,dst:e.dst,
    caption:e.label&&e.labelWidth?{width:e.labelWidth+10,height:e.labelHeight+4}:null}))
  return {boxes,walls,edges}
}
