const sides={left:[-1,0],right:[1,0],top:[0,-1],bottom:[0,1]}
const meta=/^(?:%%|#) @ports (\{[^\r\n]*\})[ \t]*\r?$/m
export function readPorts(code){
  try{
    const data=JSON.parse(code.match(meta)?.[1]||'{}')
    return new Map(Object.entries(data).filter(([,v])=>Array.isArray(v)&&v.length===2&&v.every(s=>s==='auto'||Object.hasOwn(sides,s))))
  }catch{return new Map()}
}
export function setPorts(code,d2,key,pair){
  const data=readPorts(code)
  if(pair.every(s=>s==='auto'))data.delete(key)
  else data.set(key,pair)
  // Remove the whole line so repeated edits don't leave blank lines behind.
  const clean=code.replace(/^(?:%%|#) @ports \{[^\r\n]*\}[ \t]*(?:\r?\n|$)/m,'').replace(/\n+$/,'')
  return clean+'\n'+(data.size?`${d2?'#':'%%'} @ports ${JSON.stringify(Object.fromEntries(data))}\n`:'')
}
function ports(b,side){
  // A D2 table row or class member supplies its exact point on the shape.
  if(b.anchor){
    const {x,y}=b.anchor
    const gaps={left:x-b.pos.x,right:b.pos.x+b.width-x,top:y-b.pos.y,bottom:b.pos.y+b.height-y}
    side=Object.keys(gaps).sort((a,b)=>Math.abs(gaps[a])-Math.abs(gaps[b]))[0]
  }
  return (Object.hasOwn(sides,side)?[side]:Object.keys(sides)).map(key=>{
    const [dx,dy]=sides[key]
    const tip=b.anchor??{x:b.pos.x+(1+dx)*b.width/2,y:b.pos.y+(1+dy)*b.height/2}
    return {tip,x:tip.x+dx*14,y:tip.y+dy*14,axis:dx?1:2}
  })
}
const distance=(a,b)=>Math.abs(a.x-b.x)+Math.abs(a.y-b.y)
function simplify(points){
  const out=[]
  for(const p of points){
    const a=out.at(-2),b=out.at(-1)
    if(b&&!distance(b,p))continue
    if(a&&((a.x===b.x&&b.x===p.x)||(a.y===b.y&&b.y===p.y)))out.pop()
    out.push({x:p.x,y:p.y})
  }
  return out
}
// Search a rectilinear visibility grid. Direction is part of the state so
// short paths with fewer bends win. Container backgrounds are traversable.
export function route(a,b,obstacles=[],pair=[],spend){
  // The clear router may have very little work left for a fixed-side
  // fallback. A grid with just the two endpoints has constant size.
  if(spend&&!spend(obstacles.length))return route(a,b,[],pair)
  const starts=ports(a,pair[0]),ends=ports(b,pair[1])
  const blocks=[a,b,...obstacles.filter(n=>n.id!==a.id&&n.id!==b.id&&!n.group)]
  for(const padding of [9,1,0]){
    const rects=blocks.map(({pos,width,height})=>({
      l:pos.x-padding,r:pos.x+width+padding,t:pos.y-padding,b:pos.y+height+padding
    }))
    function clear(p,q){
      if(p.x===q.x)return !rects.some(r=>p.x>r.l&&p.x<r.r&&Math.max(p.y,q.y)>r.t&&Math.min(p.y,q.y)<r.b)
      return !rects.some(r=>p.y>r.t&&p.y<r.b&&Math.max(p.x,q.x)>r.l&&Math.min(p.x,q.x)<r.r)
    }
    const available=p=>clear(p,p)&&!rects.slice(2).some(r=>Math.max(p.x,p.tip.x)>r.l&&Math.min(p.x,p.tip.x)<r.r&&Math.max(p.y,p.tip.y)>r.t&&Math.min(p.y,p.tip.y)<r.b)
    const from=starts.filter(available),to=ends.filter(available)
    if(!from.length||!to.length)continue
    const all=[...from,...to]
    const sorted=items=>[...new Set(items)].sort((a,b)=>a-b)
    const xs=sorted([...all.map(p=>p.x),...rects.flatMap(r=>[r.l,r.r])])
    const ys=sorted([...all.map(p=>p.y),...rects.flatMap(r=>[r.t,r.b])])
    const heap=[],best=new Map()
    function push(i,j,axis,cost,prev,start){
      const key=(j*xs.length+i)*3+axis
      if(cost>=(best.get(key)??Infinity))return
      const p={x:xs[i],y:ys[j],axis,i,j,prev,start,cost,key}
      if(prev&&!clear(prev,p))return
      best.set(key,cost)
      p.score=cost+Math.min(...to.map(end=>distance(p,end)))
      let k=heap.length
      while(k&&heap[(k-1)>>1].score>p.score){
        heap[k]=heap[(k-1)>>1]
        k=(k-1)>>1
      }
      heap[k]=p
    }
    for(const p of from)push(xs.indexOf(p.x),ys.indexOf(p.y),p.axis,0,null,p)
    let winner,limit=Infinity
    while(heap.length&&heap[0].score<limit){
      // Unlike the clear router's grid, each step scans the obstacles.
      if(spend&&!spend(rects.length))return route(a,b,[],pair)
      const p=heap[0],last=heap.pop()
      if(heap.length){
        let i=0
        while(i*2+1<heap.length){
          let child=i*2+1
          if(heap[child+1]?.score<heap[child].score)child++
          if(heap[child].score>=last.score)break
          heap[i]=heap[child]
          i=child
        }
        heap[i]=last
      }
      if(best.get(p.key)<p.cost)continue
      for(const end of to){
        if(p.prev&&(p.prev.x-end.x)*(end.x-end.tip.x)+(p.prev.y-end.y)*(end.y-end.tip.y)<0)continue
        const cost=p.cost+(p.axis===end.axis?0:24)
        if(!distance(p,end)&&cost<limit){
          limit=cost
          winner={p,end}
        }
      }
      for(const [di,dj] of Object.values(sides)){
        if(!p.prev&&di*(p.x-p.start.tip.x)+dj*(p.y-p.start.tip.y)<0)continue
        const i=p.i+di,j=p.j+dj,axis=di?1:2
        if(xs[i]===undefined||ys[j]===undefined)continue
        push(i,j,axis,p.cost+Math.abs(xs[i]-p.x)+Math.abs(ys[j]-p.y)+(p.axis===axis?0:24),p,p.start)
      }
    }
    if(winner){
      const path=[winner.end.tip]
      for(let p=winner.p;p;p=p.prev)path.push(p)
      path.push(winner.p.start.tip)
      return simplify(path.reverse())
    }
  }
  // Overlapping boxes can make a clear path impossible.
  const s=starts[0],t=ends[0]
  return simplify([s.tip,s,{x:t.x,y:s.y},t,t.tip])
}
