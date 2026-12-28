// Routes every connector of one board at right angles and places its caption.
// Boxes never move. Tracks come from box edges plus clearance, from the places
// lines may meet each box and from lanes in the gaps between boxes, so cost
// follows the number of shapes, not the canvas area. Coordinates are D2
// layout units.

import {route as plain} from './routing.mjs'
import {textWidth} from './text-width.mjs'

class Heap{
  constructor(){this.keys=[];this.values=[];this.key=0}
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
  // The popped entry's key is left in this.key.
  pop(){
    const {keys,values}=this,top=values[0]
    this.key=keys[0]
    const key=keys.pop(),value=values.pop(),n=keys.length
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
// The left half of the figure D2 0.4.0 draws for a person, from its base up to
// the top of the head, as three curves in a box 68.3 wide and 77.4 high; the
// right half mirrors it. How far in from the box's side the figure is at y.
const personEdge=[[0,76.3,0,63.1,7.5,51.2,19.3,45.5],[19.3,45.5,12.8,40.9,8.9,33.4,8.9,25.2],[8.9,25.2,8.9,11.3,20.2,0,34.1,0]]
function personSink(y){
  const c=personEdge.find(c=>y>=c[7])
  if(!c||y>=c[1])return 0
  const at=(t,k)=>(1-t)**3*c[k]+3*(1-t)**2*t*c[k+2]+3*(1-t)*t*t*c[k+4]+t**3*c[k+6]
  let low=0,high=1
  for(let i=0;i<24;i++){
    const t=(low+high)/2
    if(at(t,1)>y)low=t
    else high=t
  }
  return at(low,0)
}
const sideOf=(b,p)=>p.x===b.x?'left':p.x===b.x+b.width?'right':p.y===b.y?'top':p.y===b.y+b.height?'bottom':null

// Keep the more important of two tracks that would sit closer than gap, then
// spread lanes over what is left between neighbours. Rank 0 is always kept.
function tracks(base,{gap,lane},lanes){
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

// budget and strict count search steps, not time, so the same board always
// gets the same routes. budget bounds one call, and the caller shares one
// between the boards of a file; drag is the budget for the lines of a box
// being moved, split between them (each) so that one hard line cannot take
// it all. strict bounds one search under the full rules before the
// next, looser one is tried.
const defaults={clear:10,keep:6,gap:12,spread:20,lane:22,lanes:6,margin:26,bend:40,cross:300,shared:4000,covered:1500,
  near:1,hug:2,along:6,band:16,aside:22,foreign:.25,offCentre:.2,weight:1,passes:2,stub:6,
  budget:3000000,drag:250000,each:Infinity,hurry:2.5,rush:4,strict:100000,probe:400,cells:1000000}

// boxes: {id,x,y,width,height,group,parent,round,sides}. A round box takes
// lines at the middle of a side only; sides names a rule per side instead:
// 'all', 'mid' or 'none'. walls: titles and other text to keep off.
// edges: {id,src,dst,caption:{width,height}}. ports: edge id to [side,side].
// only: route these edge ids and keep every other edge's given route.
// Returns routes, the ids left unrouted with the reason for each ('budget',
// 'places' on a box with no free place for another line end, or 'path'),
// and work: the search steps taken.
export const fileBudget=defaults.budget
export const clearance=defaults.keep
export function routeConnectors({boxes,walls=[],edges,ports=new Map()},{only,inherited,...custom}={}){
  const o={...defaults,...custom}
  boxes=boxes.filter(b=>[b.x,b.y,b.width,b.height].every(Number.isFinite))
  const byId=new Map(boxes.map(b=>[b.id,b]))
  const leaves=boxes.filter(b=>!b.group),groups=boxes.filter(b=>b.group).sort((a,b)=>b.width*b.height-a.width*a.height||(a.id<b.id?-1:1))
  const routes=new Map(),unrouted=[]
  const todo=edges.filter(e=>byId.has(e.src)&&byId.has(e.dst)&&(!only||only.has(e.id)))
  const why=new Map()
  if(!boxes.length||!todo.length)return {routes,unrouted,reasons:why,work:0}
  const ancestor=(a,b)=>{
    for(let id=byId.get(b)?.parent;id!==undefined&&id!==null;id=byId.get(id)?.parent)if(id===a)return true
    return false
  }
  const kept=only?edges.filter(e=>!only.has(e.id)&&e.route?.length>1):[]

  const ends=new Map()
  for(const e of edges)if(e.src!==e.dst&&byId.has(e.src)&&byId.has(e.dst))for(const id of [e.src,e.dst])ends.set(id,(ends.get(id)||0)+1)
  const rule=(b,side)=>b.sides?.[side]??(b.outline?'curve':b.round?'mid':'all')

  // Line ends in use on each box: a side and the place along it.
  const tips=new Map()
  function tip(id,p,by,end){
    const side=end?.side??sideOf(byId.get(id),p)
    if(!side)return
    const v=side==='left'||side==='right'?p.y:p.x
    if(!tips.has(id))tips.set(id,[])
    const list=tips.get(id)
    if(by>0)list.push({side,v})
    else{
      const at=list.findIndex(t=>t.side===side&&t.v===v)
      if(at>=0)list.splice(at,1)
    }
  }
  const busy=(id,side,v)=>tips.get(id)?.some(t=>t.side===side&&Math.abs(t.v-v)<o.gap)

  // A self-loop wraps a corner of its box, further out at each turn. Its
  // place is chosen after the box's other lines have theirs; the tracks are
  // laid here for every corner it may take.
  const turns=3
  function corner(b,k,turn){
    const reach=18+12*turn,p=Math.round(Math.min(24,b.width/3))+12*turn,q=Math.round(Math.min(16,b.height/3))+12*turn
    if(p>b.width-6||q>b.height-6)return null
    const sx=k===0||k===1?1:-1,sy=k===1||k===2?1:-1
    const ex=sx>0?b.x+b.width:b.x,ey=sy>0?b.y+b.height:b.y
    return [{x:ex,y:ey-sy*q},{x:ex+sx*reach,y:ey-sy*q},{x:ex+sx*reach,y:ey+sy*reach},{x:ex-sx*p,y:ey+sy*reach},{x:ex-sx*p,y:ey}]
  }
  const looped=new Map()
  for(const e of todo)if(e.src===e.dst)looped.set(e.src,(looped.get(e.src)||0)+1)
  const loopTracks=[]
  for(const [id,total] of looped)for(let turn=0;turn<Math.min(turns,Math.ceil(total/4)+1);turn++)for(let k=0;k<4;k++)loopTracks.push(...corner(byId.get(id),k,turn)||[])

  const xb=[],yb=[]
  let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity
  for(const b of boxes){
    x0=Math.min(x0,b.x);y0=Math.min(y0,b.y);x1=Math.max(x1,b.x+b.width);y1=Math.max(y1,b.y+b.height)
    const rank=b.group?3:2
    if(b.group){
      xb.push({v:b.x+o.clear,rank},{v:b.x+b.width-o.clear,rank})
      yb.push({v:b.y+o.clear,rank},{v:b.y+b.height-o.clear,rank})
      // Tracks a visible gap away from each border, for lines that run beside it.
      for(const d of [-o.aside,o.aside]){
        xb.push({v:b.x+d,rank:4},{v:b.x+b.width+d,rank:4})
        yb.push({v:b.y+d,rank:4},{v:b.y+b.height+d,rank:4})
      }
    }
    xb.push({v:b.x-o.clear,rank},{v:b.x+b.width+o.clear,rank},{v:b.x+b.width/2,rank:b.group?3:1})
    yb.push({v:b.y-o.clear,rank},{v:b.y+b.height+o.clear,rank},{v:b.y+b.height/2,rank:b.group?3:1})
  }
  for(const w of walls){
    xb.push({v:w.x-o.stub,rank:3},{v:w.x+w.width+o.stub,rank:3})
    yb.push({v:w.y-o.stub,rank:3},{v:w.y+w.height+o.stub,rank:3})
  }
  for(const points of [loopTracks,...kept.map(e=>e.route)])for(const p of points){
    xb.push({v:p.x,rank:0})
    yb.push({v:p.y,rank:0})
  }
  for(const k of [1,2]){
    xb.push({v:x0-k*o.margin,rank:3},{v:x1+k*o.margin,rank:3})
    yb.push({v:y0-k*o.margin,rank:3},{v:y1+k*o.margin,rank:3})
  }
  // A board too large for its lanes goes without them, and one too large
  // even then is left to the layout engine.
  let xs=tracks(xb,o,o.lanes),ys=tracks(yb,o,o.lanes)
  if(xs.length*ys.length>o.cells){
    xs=tracks(xb,o,0)
    ys=tracks(yb,o,0)
  }
  // A line meets a box where a track meets its side. A side needs as many
  // such places as the box has connector ends, at least gap apart, or ends
  // would stack; where the tracks so far give fewer, the box gets its own,
  // spread from the middle. The middle is always one, so that lines between
  // boxes in a row stay straight.
  const own={x:[],y:[]},middle=new Map()
  function places(b,axis,list,mode){
    const size=axis==='x'?b.width:b.height,low=b[axis],more=own[axis]
    // An oval or diamond falls away from its box towards the corners.
    const inset=mode==='curve'||mode==='inner'?size/4:Math.min(12,size/4),usable=size-2*inset,room=Math.floor(usable/o.gap)+1
    let n=mode==='mid'?1:Math.min(room,Math.max(1,ends.get(b.id)||0))
    if(n%2===0&&n<room)n++
    const have=[]
    for(const from of [list,more])for(let t=first(from,low+inset);t<from.length&&from[t]<=low+size-inset;t++)have.push(from[t])
    have.sort((p,q)=>p-q)
    const add=v=>{
      const at=first(more,v)
      if(more[at]!==v)more.splice(at,0,v)
      have.splice(first(have,v),0,v)
    }
    const apart=()=>{
      let last=-Infinity,total=0
      for(const v of have)if(v-last>=o.gap){
        total++
        last=v
      }
      return total
    }
    // A track almost through the middle stands in for it, except where only
    // the middle is exact or the track runs close by another box.
    let centre=low+size/2
    const tight=v=>leaves.some(l=>l!==b&&v>l[axis]-o.keep&&v<l[axis]+(axis==='x'?l.width:l.height)+o.keep&&overlaps(l,b,60))
    const near=mode==='mid'?centre:have.filter(v=>Math.abs(v-centre)<=Math.min(5,inset/2)&&!tight(v)).sort((p,q)=>Math.abs(p-centre)-Math.abs(q-centre)||p-q)[0]
    if(near===undefined||!have.includes(near))add(centre)
    else centre=near
    middle.set(b.id+axis,centre)
    // An even count sits either side of the middle, so that all of them fit.
    let step=n>1?Math.floor(Math.min(o.spread,usable/(n-1))):0
    if(step%2&&step>o.gap)step--
    const from=n%2?centre:low+size/2
    for(let k=1;step&&k<=n>>1&&apart()<n;k++)for(const v of [from-(n%2?k:k-.5)*step,from+(n%2?k:k-.5)*step])
      if(v>=low+inset&&v<=low+size-inset&&!have.some(u=>Math.abs(u-v)<o.gap/2))add(v)
    // Tracks from a slightly offset neighbour can be close to every
    // desired point yet leave too little room for the last end.
    // The extra midpoint of an odd grid is optional; only add tracks
    // when there are fewer places than actual ends.
    if(apart()<Math.min(n,ends.get(b.id)||0))for(let k=0;k<n;k++){
      const v=low+size/2+(k-(n-1)/2)*step
      if(!have.includes(v))add(v)
    }
  }
  for(const b of [...leaves].sort((p,q)=>p.id<q.id?-1:p.id>q.id?1:0))for(const [axis,list,sides] of [['x',xs,['top','bottom']],['y',ys,['left','right']]]){
    const modes=sides.map(side=>rule(b,side)),mode=['all','inner','curve','mid'].find(m=>modes.includes(m))
    if(mode)places(b,axis,list,mode)
  }
  const merged=(list,more)=>more.length?Float64Array.from(new Set([...list,...more])).sort():list
  xs=merged(xs,own.x)
  ys=merged(ys,own.y)
  const nx=xs.length,ny=ys.length,count=nx*ny
  if(count>o.cells)return {routes,unrouted:todo.map(e=>e.id),reasons:new Map(todo.map(e=>[e.id,{reason:'budget'}])),size:[nx,ny],work:0,spent:true}

  // h arrays describe the span from a node to its right neighbour, v arrays
  // the span to the node below it.
  const hBlock=new Uint8Array(count),vBlock=new Uint8Array(count),hNear=new Uint8Array(count),vNear=new Uint8Array(count)
  const hRate=new Float32Array(count),vRate=new Float32Array(count)
  const hGroup=new Int32Array(count).fill(-1),vGroup=new Int32Array(count).fill(-1)
  const hUse=new Uint16Array(count),vUse=new Uint16Array(count),hCover=new Uint16Array(count),vCover=new Uint16Array(count)
  const nH=new Uint16Array(count),nV=new Uint16Array(count),bendAt=new Uint16Array(count)
  // Tracks closer than the usual gap: lines on both would read as one, and a
  // crossing would fall within a rounded bend's reach.
  const colClose=new Uint8Array(nx),rowClose=new Uint8Array(ny)
  for(let i=0;i<nx;i++)colClose[i]=(i&&xs[i]-xs[i-1]<o.gap)||(i<nx-1&&xs[i+1]-xs[i]<o.gap)?1:0
  for(let j=0;j<ny;j++)rowClose[j]=(j&&ys[j]-ys[j-1]<o.gap)||(j<ny-1&&ys[j+1]-ys[j]<o.gap)?1:0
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
  // Uses on the nodes less than gap from a node, looking one way along its track.
  function ahead(at,i,j,d,uses){
    let total=0
    if(d&1){
      if(!rowClose[j])return 0
      for(let s=DY[d],k=j+s;k>=0&&k<ny&&Math.abs(ys[k]-ys[j])<o.gap;k+=s)total+=uses[at+(k-j)*nx]
    }else{
      if(!colClose[i])return 0
      for(let s=DX[d],k=i+s;k>=0&&k<nx&&Math.abs(xs[k]-xs[i])<o.gap;k+=s)total+=uses[at+k-i]
    }
    return total
  }
  function zone(l,t,r,b,onH,onV){
    const i0=after(xs,l),i1=first(xs,r)-1,j0=after(ys,t),j1=first(ys,b)-1
    if(onH)for(let j=j0;j<=j1;j++)for(let i=Math.max(0,i0-1);i<=Math.min(nx-2,i1);i++)onH(j*nx+i)
    if(onV)for(let i=i0;i<=i1;i++)for(let j=Math.max(0,j0-1);j<=Math.min(ny-2,j1);j++)onV(j*nx+i)
  }
  const grown=(b,pad,onH,onV)=>zone(b.x-pad,b.y-pad,b.x+b.width+pad,b.y+b.height+pad,onH,onV)
  // No line passes through a box. Within keep of one it does not connect, a
  // line runs only when nothing else reaches; within clear it pays.
  const halo=(b,by)=>grown(b,o.keep,at=>hNear[at]+=by,at=>vNear[at]+=by)
  for(const b of leaves){
    grown(b,2,at=>hBlock[at]=1,at=>vBlock[at]=1)
    halo(b,1)
    grown(b,o.clear,at=>hRate[at]=o.near,at=>vRate[at]=o.near)
  }
  // Group titles can render a few units wider than D2 measured. Allow
  // for that overhang while keeping the five-unit gap between an external
  // label and its shape available for an explicit connector port.
  for(const w of walls)grown(w,byId.get(w.id)?.group?8:5,at=>hBlock[at]=1,at=>vBlock[at]=1)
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
    tip(edge.src,route.points[0],by,route.ends?.[0])
    tip(edge.dst,route.points.at(-1),by,route.ends?.[1])
    if(route.caption)cover(route.caption,by)
    if(route.loop)cover(route.loop,by)
  }

  // A door is one place a line may leave a box, with the short stub that
  // takes it to the first track. A group takes lines wherever a track meets
  // its border, at least gap apart.
  const doorCache=new Map()
  function doors(id,side,inward){
    const key=id+'\n'+side+'\n'+inward
    if(doorCache.has(key))return doorCache.get(key)
    const b=byId.get(id),out=[]
    const others=leaves.filter(l=>l!==b)
    for(const name of Object.hasOwn(sideDir,side)?[side]:Object.keys(sideDir)){
      const out0=sideDir[name],dir=inward?(out0+2)%4:out0,flat=out0%2===1
      const list=flat?xs:ys,from=flat?b.x:b.y,size=flat?b.width:b.height,centre=middle.get(id+(flat?'x':'y'))??from+size/2
      const edge=name==='right'?b.x+b.width:name==='left'?b.x:name==='bottom'?b.y+b.height:b.y
      const across=flat?ys:xs,sign=flat?DY[dir]:DX[dir]
      const k=sign>0?first(across,edge+o.stub):after(across,edge-o.stub)-1
      if(k<0||k>=across.length)continue
      // Any track that meets the side will do; the places made for this box
      // are among them, and ends in use keep the gap between themselves.
      const mode=b.group?'all':rule(b,name),inset=mode==='curve'||mode==='inner'?size/4:Math.min(12,size/4)
      const at=[]
      if(mode==='mid')at.push(middle.get(id+(flat?'x':'y')))
      else if(mode!=='none')for(let t=first(list,from+inset);t<list.length&&list[t]<=from+size-inset;t++)at.push(list[t])
      for(const v of at){
        const t=first(list,v)
        if(list[t]!==v)continue
        // D2 does not trim a given route, so the line stops on the outline itself.
        const lean=(v-centre)/(size/2),deep=(flat?b.height:b.width)/2
        const sink=b.outline==='ellipse'?Math.round(deep*(1-Math.sqrt(1-lean*lean))*10)/10:b.outline==='diamond'?Math.round(deep*Math.abs(lean)*10)/10:
          b.outline==='person'&&!flat?Math.round(personSink((v-b.y)/b.height*77.4)*b.width/68.3*10)/10:0
        const rim=edge-Math.sign(DX[out0]+DY[out0])*sink
        const point=flat?{x:v,y:rim}:{x:rim,y:v}
        const node=flat?k*nx+t:t*nx+k,end=flat?{x:v,y:across[k]}:{x:across[k],y:v}
        if(others.some(w=>hits(point,end,w,2))||walls.some(w=>hits(point,end,w,2)))continue
        out.push({node,dir,tip:point,side:name,v,length:Math.abs(across[k]-rim),off:Math.abs(v-centre)*o.offCentre,
          tight:others.some(w=>hits(point,end,w,o.keep))})
      }
    }
    doorCache.set(key,out)
    return out
  }

  // A state is a node, the direction of travel into it, and whether the path
  // already has the straight span its caption needs.
  const g=new Float64Array(count*8),fk=new Float64Array(count*8),from=new Int32Array(count*8),stamp=new Uint32Array(count*8),goalAt=new Uint32Array(count)
  const hx=new Float64Array(nx),hy=new Float64Array(ny),back=new Uint32Array(count*4),startAt=new Uint32Array(count*4)
  const budget=o.budget
  let run=0,work=0,spent=false,capped=false,fault=null,haste=1,packing=false
  function charge(n){
    if(work+n>budget){
      spent=true
      return false
    }
    work+=n
    return true
  }
  // tier 0 keeps every rule. Tier 1 lets a line pass close to a box where
  // nothing else reaches. Tier 2 also charges for, and no longer forbids,
  // a shared track, a line under a caption and a crossing on a bend.
  // need: the caption the path must make a straight span for.
  function search(edge,tier,need){
    capped=false
    if(spent){
      fault={reason:'budget'}
      return null
    }
    const a=byId.get(edge.src),b=byId.get(edge.dst),pair=ports.get(edge.id)||[]
    // On a retry, use a maximal set of spaced points on each side. In
    // particular, a midpoint on a short side can block both usable ends.
    const available=(id,list)=>{
      const last=packing?new Map():null
      return list.filter(door=>{
        if((tier===0&&door.tight)||busy(id,door.side,door.v))return false
        if(last){
          if(door.v-(last.get(door.side)??-Infinity)<o.gap)return false
          last.set(door.side,door.v)
        }
        return true
      })
    }
    const out=doors(edge.src,pair[0],ancestor(edge.src,edge.dst)),into=doors(edge.dst,pair[1],ancestor(edge.dst,edge.src))
    const starts=available(edge.src,out)
    const goals=new Map()
    run++
    for(const door of available(edge.dst,into)){
      if(!goals.has(door.node))goals.set(door.node,[])
      goals.get(door.node).push(door)
      goalAt[door.node]=run
    }
    // A box whose places are all in use is full. shape: it takes lines only
    // at certain points of its outline. A box no line can reach has no path.
    const full=starts.length?b:a,shape=!!(full.sides||full.round)
    fault=(starts.length?into:out).length||shape?{reason:'places',box:full.id,...(shape?{shape}:{})}:{reason:'path'}
    if(!starts.length||!goals.size)return null
    const home=groups.map(box=>box===a||box===b||contains(box,a)||contains(box,b))
    // Distance to the box, negative before it, plus the bend it takes to face it.
    for(let i=0;i<nx;i++)hx[i]=xs[i]<b.x?xs[i]-b.x:Math.max(0,xs[i]-b.x-b.width)
    for(let j=0;j<ny;j++)hy[j]=ys[j]<b.y?ys[j]-b.y:Math.max(0,ys[j]-b.y-b.height)
    const {bend,cross}=o,weight=o.weight*haste,shared=tier<2?Infinity:o.shared,covered=tier<2?Infinity:o.covered,wide=tier===0
    const limit=Math.min(tier<2?o.strict:Infinity,o.each)
    const heap=new Heap()
    let best=Infinity,end=null,steps=0
    const visit=(state,cost,parent,i,j)=>{
      if(stamp[state]===run&&g[state]<=cost)return
      stamp[state]=run
      g[state]=cost
      from[state]=parent
      const dir=(state>>1)&3,dx=hx[i],dy=hy[j]
      const turn=dx&&dy?bend:dx?(dir===(dx<0?0:2)?0:bend):dy?(dir===(dy<0?1:3)?0:bend):0
      heap.push(fk[state]=cost+(Math.abs(dx)+Math.abs(dy)+turn)*weight,state)
    }
    // Passing node at with travel direction dir and leaving by next. A bend
    // is rounded, so a crossing also keeps off the tracks right beside one.
    const through=(at,i,j,dir,next)=>{
      if(dir!==next)return bend+(nH[at]+nV[at]||((colClose[i]||rowClose[j])&&ahead(at,i,j,(dir+2)%4,dir&1?nH:nV)+ahead(at,i,j,next,next&1?nH:nV))?shared:0)
      if(!(dir&1?nH[at]:nV[at]))return bendAt[at]?shared:0
      return cross+(bendAt[at]+(dir&1?colClose[i]&&beside(at,bendAt):rowClose[j]&&above(at,bendAt))?shared:0)
    }
    // The cost of leaving node at by next, or Infinity where no line may go.
    const step=(at,i,j,dir,next)=>{
      const ni=i+DX[next],nj=j+DY[next]
      if(ni<0||nj<0||ni>=nx||nj>=ny)return Infinity
      const span=next<2?at:nj*nx+ni
      if(next&1){
        if(vBlock[span]||(wide&&vNear[span]))return Infinity
        const group=vGroup[span]
        return through(at,i,j,dir,next)+Math.abs(ys[nj]-ys[j])*(1+vRate[span]+(group>=0&&!home[group]?o.foreign:0))+
          (vUse[span]||(colClose[i]&&beside(span,vUse))?shared:0)+(vCover[span]?covered:0)
      }
      if(hBlock[span]||(wide&&hNear[span]))return Infinity
      const group=hGroup[span]
      return through(at,i,j,dir,next)+Math.abs(xs[ni]-xs[i])*(1+hRate[span]+(group>=0&&!home[group]?o.foreign:0))+
        (hUse[span]||(rowClose[j]&&above(span,hUse))?shared:0)+(hCover[span]?covered:0)
    }
    // One straight run long enough for the caption, with room for it in the
    // middle and no other line through it.
    const leap=(state,at,dir,next,cost)=>{
      if(need.level&&next&1)return
      const want=(next&1?need.height:need.width)+12
      let cur=at,heading=dir,total=0,length=0
      for(;;){
        if(!charge(1))return
        const i=cur%nx,j=(cur/nx)|0,c=step(cur,i,j,heading,next)
        if(!(c<Infinity))return
        total+=c
        length+=next&1?Math.abs(ys[j+DY[next]]-ys[j]):Math.abs(xs[i+DX[next]]-xs[i])
        cur+=DX[next]+DY[next]*nx
        heading=next
        if(length>=want)break
        if(nH[cur]||nV[cur])return
      }
      const x=(xs[at%nx]+xs[cur%nx])/2,y=(ys[(at/nx)|0]+ys[(cur/nx)|0])/2
      const box={x:x-need.width/2,y:y-need.height/2,width:need.width,height:need.height}
      if(leaves.some(n=>overlaps(n,box,4))||need.taken.some(l=>overlaps(l,box,4))||need.parts.some(([c,d])=>hits(c,d,box,5)))return
      // An upright span is the second choice, as it is when the caption is placed.
      visit((cur*4+next)*2+1,cost+total+(next&1?40:0),state,cur%nx,(cur/nx)|0)
    }
    // Walking back from the doors of the far box shows early that it is shut
    // in, before the search forward has covered the board to learn the same.
    const sealed=()=>{
      for(const door of starts)startAt[door.node*4+door.dir]=run
      const queue=[]
      for(const [node,list] of goals)for(const door of list)for(let d=0;d<4;d++){
        if(d===door.dir||back[node*4+d]===run||!(through(node,node%nx,(node/nx)|0,d,(door.dir+2)%4)<Infinity))continue
        back[node*4+d]=run
        queue.push(node*4+d)
      }
      for(let k=0;k<queue.length;k++){
        const state=queue[k],d=state&3,at=(state>>2)-DX[d]-DY[d]*nx,i=(state>>2)%nx-DX[d],j=(((state>>2)/nx)|0)-DY[d]
        if(k>=o.probe||startAt[state]===run)return false
        if(!charge(1))return true
        if(i<0||j<0||i>=nx||j>=ny)continue
        for(let from=0;from<4;from++){
          if(from===(d+2)%4||back[at*4+from]===run||!(step(at,i,j,from,d)<Infinity))continue
          back[at*4+from]=run
          queue.push(at*4+from)
        }
      }
      return true
    }
    // A line may run close to the two boxes it joins.
    for(const box of [a,b])if(!box.group)halo(box,-1)
    if(tier===2||!sealed())starts.forEach((door,index)=>visit((door.node*4+door.dir)*2+(need?0:1),door.length+door.off,-1-index,door.node%nx,(door.node/nx)|0))
    while(heap.size&&heap.keys[0]<best){
      const state=heap.pop()
      // An entry a cheaper way has since replaced.
      if(heap.key>fk[state])continue
      if(++steps>limit||spent||!charge(1)){
        capped=true
        break
      }
      const at=state>>3,dir=(state>>1)&3,flag=state&1,cost=g[state],i=at%nx,j=(at/nx)|0
      if(flag&&goalAt[at]===run)for(const door of goals.get(at)){
        // Arrive moving into the box: the door's direction points out of it.
        if(dir===door.dir)continue
        const total=cost+through(at,i,j,dir,(door.dir+2)%4)+door.length+door.off
        if(total<best){best=total;end={state,door}}
      }
      for(let next=0;next<4;next++){
        if(next===(dir+2)%4)continue
        const c=step(at,i,j,dir,next)
        if(c<Infinity)visit(((at+DX[next]+DY[next]*nx)*4+next)*2+flag,cost+c,state,i+DX[next],j+DY[next])
        if(!flag)leap(state,at,dir,next,cost)
      }
    }
    for(const box of [a,b])if(!box.group)halo(box,1)
    fault={reason:spent?'budget':'path'}
    if(!end)return null
    const points=[end.door.tip]
    let state=end.state
    while(state>=0){
      points.push({x:xs[(state>>3)%nx],y:ys[((state>>3)/nx)|0]})
      state=from[state]
    }
    const start=starts[-1-state]
    points.push(start.tip)
    return {points:simplify(points.reverse()),ends:[start,end.door].map(({side,v})=>({side,v})),tier,relaxed:tier===2}
  }
  const drawn=()=>[...routes.values()].flatMap(r=>r.points.slice(1).map((p,i)=>[r.points[i],p,r]))
  const lettered=route=>[...walls,...[...routes.values()].filter(r=>r!==route&&r.caption).map(r=>r.caption)]
  // On its own line, preferably a level span near the middle. A span too
  // short to carry the caption is the fallback and is marked as missed.
  function caption(edge,route,parts){
    const size=edge.caption
    if(!size)return null
    const pts=route.points
    const lengths=pts.slice(1).map((p,i)=>Math.abs(p.x-pts[i].x)+Math.abs(p.y-pts[i].y))
    const total=lengths.reduce((sum,v)=>sum+v,0)
    // Only what lies near the path can be in the caption's way.
    const reach=Math.max(size.width,size.height)+10
    const area={x:Math.min(...pts.map(p=>p.x))-reach,y:Math.min(...pts.map(p=>p.y))-reach}
    area.width=Math.max(...pts.map(p=>p.x))+reach-area.x
    area.height=Math.max(...pts.map(p=>p.y))+reach-area.y
    const taken=lettered(route).filter(l=>overlaps(l,area)),boxes=leaves.filter(l=>overlaps(l,area))
    parts=parts.filter(([c,d,owner])=>owner!==route&&hits(c,d,area,0))
    const starts=[]
    let best=Infinity,winner,second=Infinity,fallback,sum=0
    for(const len of lengths){
      starts.push(sum)
      sum+=len
    }
    const spans=lengths.map((len,k)=>{
      const flat=pts[k].y===pts[k+1].y,need=(flat?size.width:size.height)+12
      return {k,len,flat,need,fits:len>=need||!!route.loop}
    })
    // Spans long enough first: a short one is only looked at when none of them is free.
    for(const {k,len,flat,need,fits} of [...spans.filter(s=>s.fits),...spans.filter(s=>!s.fits)]){
      if(!fits&&winner)break
      const a=pts[k],b=pts[k+1],walked=starts[k]
      // A distant manual pin must not create millions of caption candidates.
      const steps=len>need?Math.min(512,Math.max(1,Math.floor((len-need)/12))):0
      for(let s=0;len&&s<=steps;s++){
        if(!charge(1))return winner||null
        const along=steps?need/2+(len-need)*s/steps:len/2
        const score=Math.abs(walked+along-total/2)+(flat?0:40)
        if(score>=(fits?best:second))continue
        const x=a.x+Math.sign(b.x-a.x)*along,y=a.y+Math.sign(b.y-a.y)*along
        const box={x:x-size.width/2,y:y-size.height/2,width:size.width,height:size.height,percentage:(walked+along)/total}
        const clear=!boxes.some(n=>overlaps(n,box,4))&&!taken.some(l=>overlaps(l,box,4))&&
          !parts.some(([c,d])=>hits(c,d,box,5))&&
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
    }
    return winner||(fallback?{...fallback,missed:true}:null)
  }
  // Boxes closer than two clearances have no track between them.
  function direct(edge){
    const a=byId.get(edge.src),b=byId.get(edge.dst),pair=ports.get(edge.id)||[]
    if(a.group||b.group||a.round||b.round||a.sides||b.sides)return null
    for(const [name,low,high,from,size] of [['right','x','width','y','height'],['bottom','y','height','x','width']])for(const [p,q,flip] of [[a,b,false],[b,a,true]]){
      const gap=q[low]-p[low]-p[high]
      if(gap<=0||gap>=2*o.clear+o.gap)continue
      const lo=Math.max(p[from],q[from]),hi=Math.min(p[from]+p[size],q[from]+q[size])
      if(hi-lo<8)continue
      const other=name==='right'?'left':'top',sides=flip?[other,name]:[name,other]
      if(pair.some((side,i)=>side&&side!=='auto'&&side!==sides[i]))continue
      // The middle of what the two sides share, or the nearest free place to it.
      const at=[0,1,-1,2,-2,3,-3].map(k=>Math.round((lo+hi)/2)+k*o.gap).find(v=>v>=lo+4&&v<=hi-4&&!busy(p.id,name,v)&&!busy(q.id,other,v))
      if(at===undefined)continue
      const points=[{[low]:p[low]+p[high],[from]:at},{[low]:q[low],[from]:at}]
      if(leaves.some(l=>l!==a&&l!==b&&hits(points[0],points[1],l,o.keep))||lettered().some(w=>hits(points[0],points[1],w,2)))continue
      return {points:flip?points.reverse():points,tier:0}
    }
    return null
  }

  const centre=id=>{const b=byId.get(id);return {x:b.x+b.width/2,y:b.y+b.height/2}}
  const span=e=>{const a=centre(e.src),b=centre(e.dst);return Math.abs(a.x-b.x)+Math.abs(a.y-b.y)}
  // Shortest first; self-loops last, so a box's other lines have first choice of its places.
  const order=todo.map(e=>({e,span:e.src===e.dst?Infinity:span(e)})).sort((a,b)=>a.span-b.span||(a.e.id<b.e.id?-1:a.e.id>b.e.id?1:0)).map(x=>x.e)
  // Whether a drawn line already runs along any span of this path.
  function occupied(points){
    for(let k=1;k<points.length;k++){
      const a=points[k-1],b=points[k]
      if(a.y===b.y){
        const j=first(ys,a.y)
        if(ys[j]!==a.y)continue
        for(let i=first(xs,Math.min(a.x,b.x)),i1=after(xs,Math.max(a.x,b.x))-1;i<i1;i++)if(hUse[j*nx+i]||(rowClose[j]&&above(j*nx+i,hUse)))return true
      }else{
        const i=first(xs,a.x)
        if(xs[i]!==a.x)continue
        for(let j=first(ys,Math.min(a.y,b.y)),j1=after(ys,Math.max(a.y,b.y))-1;j<j1;j++)if(vUse[j*nx+i]||(colClose[i]&&beside(j*nx+i,vUse)))return true
      }
    }
    return false
  }
  // The nearest corner of its box a loop can wrap: both ends on a straight
  // side, 12 units from any other end, clear of boxes, titles and lines.
  function loop(b){
    const reserved=lettered()
    for(let turn=0;turn<turns;turn++)for(let k=0;k<4;k++){
      const points=corner(b,k,turn)
      if(!points)continue
      const ends=[points[0],points.at(-1)].map(p=>({side:sideOf(b,p),v:p.x===b.x||p.x===b.x+b.width?p.y:p.x}))
      if(ends.some(end=>rule(b,end.side)!=='all'||busy(b.id,end.side,end.v)))continue
      if(points.slice(1).some((point,i)=>leaves.some(l=>l!==b&&hits(points[i],point,l,o.keep))||reserved.some(w=>hits(points[i],point,w,5)))||occupied(points))continue
      return points
    }
    return null
  }
  for(const edge of kept){
    const route=inherited?.get(edge.id)??{points:edge.route,caption:edge.box||null}
    routes.set(edge.id,route)
    place(edge,route,1)
  }
  // The path and caption for one line among those drawn so far, or null with the reason in fault.
  function find(edge,old){
    let route
    fault=null
    if(edge.src===edge.dst){
      const points=loop(byId.get(edge.src))||old?.points
      if(!points){
        fault={reason:'places',box:edge.src,loop:true}
        return null
      }
      const lx=Math.min(...points.map(p=>p.x)),ly=Math.min(...points.map(p=>p.y))
      route={points,tier:0,loop:{x:lx,y:ly,width:Math.max(...points.map(p=>p.x))-lx,height:Math.max(...points.map(p=>p.y))-ly}}
    }else{
      // A search that ran out of steps says nothing about a looser one succeeding sooner.
      route=direct(edge)||search(edge,0)||(capped?null:search(edge,1))
      // Others have closed in since: the earlier path is still the clear one.
      if(!route&&old&&!old.relaxed)route=old
      route||=search(edge,2)||old
    }
    if(!route)return null
    if(route!==old&&edge.caption){
      const parts=drawn()
      route.caption=caption(edge,route,parts)
      if(!route.caption){
        fault={reason:spent?'budget':'path'}
        return old
      }
      // No room on this path: look for one with a span made to carry it.
      if(route.caption.missed&&!route.loop){
        // An upright span may turn out to be crossed by the path's own
        // next span; a level one is then the only kind asked for.
        for(const level of [false,true]){
          const need={...edge.caption,taken:lettered(route),parts,level}
          const longer=search(edge,0,need)||(capped?null:search(edge,1,need))
          if(!longer)continue
          longer.caption=caption(edge,longer,parts)
          if(!longer.caption||longer.caption.missed)continue
          route=longer
          break
        }
      }
    }
    if(route!==old&&haste>1)route.hurried=true
    return route
  }
  // Give a line first choice of the places on a full box, then draw the
  // box's other lines again. Everything goes back as it was unless all fit.
  function make(edge,full){
    // A step may need to move an inherited end to make room for a new
    // connection. During a drag, unrelated lines must stay where they are.
    const candidates=inherited?[...order,...kept]:order
    const rivals=candidates.filter(e=>e!==edge&&e.src!==e.dst&&(e.src===full.box||e.dst===full.box)&&routes.has(e.id))
    const before=rivals.map(e=>routes.get(e.id)),done=[]
    const set=(e,route)=>{
      routes.set(e.id,route)
      place(e,route,1)
    }
    const unset=e=>{
      place(e,routes.get(e.id),-1)
      routes.delete(e.id)
    }
    rivals.forEach(unset)
    packing=true
    for(const e of rivals.length?[edge,...rivals]:[]){
      const route=find(e)
      if(!route)break
      set(e,route)
      done.push(e)
    }
    packing=false
    if(done.length>rivals.length)return true
    done.forEach(unset)
    rivals.forEach((e,i)=>set(e,before[i]))
    fault=spent?{reason:'budget'}:full
    return false
  }
  // The first pass may spend half the budget and the second the rest, each
  // in step with the lines done. A first pass that falls behind hurries: its
  // searches lean towards the far box, which finds a path that keeps every
  // rule in far fewer steps but with more bends. A second pass that falls
  // behind leaves a line as the first drew it.
  for(let pass=0;pass<o.passes&&!spent;pass++)for(const [index,edge] of order.entries()){
    if(spent)break
    const old=routes.get(edge.id)
    // A straight crossing is readable. Spend the second pass on tight
    // clearance, shared tracks, missing paths and captions that did not fit.
    if(old&&!old.tier&&!old.caption?.missed)continue
    const due=budget*(.05+.45*index/order.length+(pass ? .5 : 0))
    if(old&&work>due)continue
    haste=work<=due?1:work<=2*due?o.hurry:o.rush
    if(old){
      place(edge,old,-1)
      routes.delete(edge.id)
    }
    let route=find(edge,old)
    // Its box is full, perhaps only because a line took the middle of a
    // side: the lines of that box are routed again after this one.
    if(!route&&!spent&&fault?.reason==='places'&&!fault.loop&&make(edge,fault))continue
    if(!route){
      why.set(edge.id,fault||{reason:'path'})
      continue
    }
    routes.set(edge.id,route)
    place(edge,route,1)
  }
  const reasons=new Map()
  for(const edge of todo)if(!routes.has(edge.id)){
    unrouted.push(edge.id)
    reasons.set(edge.id,why.get(edge.id)||{reason:'budget'})
  }
  for(const edge of kept)if(!inherited||routes.get(edge.id)===inherited.get(edge.id))routes.delete(edge.id)
  return {routes,unrouted,reasons,size:[nx,ny],work,spent}
}

// A drag: the lines named by only are routed again with the boxes in ids
// moved by dx,dy. A title travels with its box, so the wall for it does too.
// A line the drag's small budget cannot route still follows its box, by the
// plain route used before the router; it is routed properly on release.
export function rerouted(routing,ids,dx,dy,ports,only,options){
  const shift=b=>ids.has(b.id)?{...b,x:b.x+dx,y:b.y+dy}:b
  const boxes=routing.boxes.map(shift)
  const {routes}=routeConnectors({boxes,walls:routing.walls.map(shift),edges:routing.edges,ports},{only,budget:defaults.drag,each:Math.ceil(defaults.drag/2/Math.max(1,only.size)),passes:1,...options})
  const shape=b=>({id:b.id,pos:{x:b.x,y:b.y},width:b.width,height:b.height}),byId=new Map(boxes.map(b=>[b.id,b]))
  for(const edge of routing.edges){
    if(!only.has(edge.id)||routes.has(edge.id)||!byId.has(edge.src)||!byId.has(edge.dst))continue
    const a=byId.get(edge.src),x=a.x+a.width,y=a.y+a.height/2
    // Keep the frame cheap after the budget is spent: avoid just the two ends.
    const points=edge.src===edge.dst?[{x,y},{x:x+32,y},{x:x+32,y:y-16},{x,y:y-16}]:plain(shape(a),shape(byId.get(edge.dst)),[],ports?.get(edge.id))
    // Its caption rides on the middle bend or span.
    const mid=points[points.length>>1],prev=points[(points.length>>1)-1],at=points.length%2?mid:{x:(mid.x+prev.x)/2,y:(mid.y+prev.y)/2}
    routes.set(edge.id,{plain:true,points,caption:edge.box?{...edge.box,x:at.x-edge.box.width/2,y:at.y-edge.box.height/2}:null})
  }
  return routes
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
  // The checker has no font to measure with and adds up character widths
  // about the same centre; cover whichever is wider.
  const width=Math.max(w,...s.label.split('\n').map(line=>textWidth(line,s.fontSize||16,s.bold,s.fontFamily==='mono')))
  return {id:s.id,x:lx-(width-w)/2,y:ly,width,height:h}
}
const straightSided=new Set(['rectangle','square','class','sql_table','sql-table','code','text','image','hierarchy','sequence_diagram'])
// D2 does not trim a given route, so a line may end only where the box's side
// is the drawn outline: anywhere along it ('all'), at its middle ('mid') or
// nowhere ('none'), or along its middle half ('inner'). Sides not named take lines anywhere. Seen by drawing each
// shape with D2 0.4.0. A shape in neither list takes lines at mid-side. A person's
// title sits under it and can close its bottom edge, so its left and right take
// lines too ('curve'), each ending on the figure where the outline is at that height.
const sidesOf={
  page:{top:'mid',right:'mid'},
  document:{bottom:'mid'},
  cylinder:{top:'mid',bottom:'mid'},
  queue:{left:'mid',right:'mid'},
  package:{top:'none',right:'mid'},
  parallelogram:{top:'mid',bottom:'mid',left:'none',right:'none'},
  step:{top:'mid',bottom:'mid',left:'none',right:'mid'},
  callout:{left:'none',right:'none',bottom:'none'},
  'stored-data':{top:'mid',bottom:'mid',left:'mid',right:'none'},
  person:{top:'mid',left:'curve',right:'curve'},
  'c4-person':{top:'mid',left:'none',right:'none'},
  hexagon:{top:'inner',bottom:'inner',left:'mid',right:'mid'}
}
// Outlines whose edge is known exactly, so lines may end off the middle too.
const outlines={oval:'ellipse',circle:'ellipse',diamond:'diamond',person:'person'}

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
  // D2 0.12 marks a sequence drawn inside a diagram with sequenceRole. The legacy shape is its own type.
  const opaque=new Set(diagram.shapes.filter(s=>s.type==='sequence_diagram'||s.sequenceRole==='container'||/^sql[_-]table$/.test(s.type)||s.type==='class').map(s=>s.id))
  const hidden=id=>{
    for(let p=parents.get(id);p!==undefined;p=parents.get(p))if(opaque.has(p))return true
    return false
  }
  // A lifeline has no shape at its far end: the whole board is a sequence diagram.
  if(diagram.connections.some(e=>(!ids.has(e.src)||!ids.has(e.dst))&&![e.src,e.dst].some(id=>ids.has(id)&&hidden(id))))return null
  const boxes=[],walls=[]
  for(const s of diagram.shapes){
    if(hidden(s.id))continue
    const group=grouped.has(s.id)&&!opaque.has(s.id),sides=group?undefined:sidesOf[s.type]
    boxes.push({id:s.id,x:s.pos.x,y:s.pos.y,width:s.width,height:s.height,group,parent:parents.get(s.id)??null,
      round:!group&&!sides&&!straightSided.has(s.type),...(sides?{sides}:{}),...(!group&&outlines[s.type]?{outline:outlines[s.type]}:{})})
    const label=labelBox(s)
    if(label&&(group||!/^INSIDE/.test(s.labelPosition)))walls.push(label)
  }
  const shown=new Set(boxes.map(b=>b.id)),edges=[],left=[]
  for(const e of diagram.connections){
    // D2 ends a line on the row or member it names, which only D2 can find.
    if(!shown.has(e.src)||!shown.has(e.dst)||opaque.has(e.src)||opaque.has(e.dst))left.push(e.id)
    else edges.push({id:e.id,src:e.src,dst:e.dst,caption:e.label&&e.labelWidth?{width:e.labelWidth+10,height:e.labelHeight+4}:null})
  }
  return {boxes,walls,edges,left}
}
