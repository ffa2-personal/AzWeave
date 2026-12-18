// All coordinates are in SVG viewBox units. Contacts at shared tips don't cross.
function cross(a,b,p){
  return (b.x-a.x)*(p.y-a.y)-(b.y-a.y)*(p.x-a.x)
}
function intersects(a,b,c,d){
  return cross(a,b,c)*cross(a,b,d)<0&&cross(c,d,a)*cross(c,d,b)<0
}
// A subdivision point can lie exactly on the other path. Count only
// through-crossings (alternating rays), excluding tangencies and path tips.
function vertexCrossing(parts,other){
  for(let i=1;i<parts.length;i++){
    const [a,p]=parts[i-1],b=parts[i][1]
    for(let j=0;j<other.length;j++){
      const [c,d]=other[j]
      if(Math.abs(cross(c,d,p))>1e-7)continue
      if((p.x-c.x)*(p.x-d.x)+(p.y-c.y)*(p.y-d.y)<0){
        if(cross(c,d,a)*cross(c,d,b)<0)return true
      }else if(j&&p.x===c.x&&p.y===c.y){
        const rays=[a,b,other[j-1][0],d].map((q,k)=>({angle:Math.atan2(q.y-p.y,q.x-p.x),side:k<2}))
        rays.sort((u,v)=>u.angle-v.angle)
        if(rays.every((r,k)=>r.side!==rays[(k+1)%4].side&&r.angle!==rays[(k+1)%4].angle))return true
      }
    }
  }
  return false
}
const crossing=(parts,q)=>parts.some(([a,b])=>q.parts.some(([c,d])=>intersects(a,b,c,d)))||
  vertexCrossing(parts,q.parts)||vertexCrossing(q.parts,parts)
function sharedLength(parts,q){
  let total=0
  for(const [a,b] of parts)for(const [c,d] of q.parts){
    if(cross(a,b,c)||cross(a,b,d))continue
    const k=Math.abs(a.x-b.x)>Math.abs(a.y-b.y)?'x':'y'
    total+=Math.max(0,Math.min(Math.max(a[k],b[k]),Math.max(c[k],d[k]))-
      Math.max(Math.min(a[k],b[k]),Math.min(c[k],d[k])))
  }
  return total
}
const midpoint=(a,b)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2})
const length=(a,b)=>Math.hypot(b.x-a.x,b.y-a.y)

// D2 emits absolute M/L/C/S paths. Keep actual corner positions and flatten
// each Bézier independently so a short bend on a long path isn't skipped.
export function pathPoints(d,lineOffsets){
  const tokens=[]
  const offsets=[]
  for(const match of d.matchAll(/[a-z]|[-+]?(?:\d*\.?\d+)(?:e[+-]?\d+)?/gi)){
    if(tokens.length>=3600)return null
    tokens.push(match[0])
    offsets.push(match.index)
  }
  const points=[]
  let ctrl,i=0
  const point=()=>({x:Number(tokens[i++]),y:Number(tokens[i++])})
  function cubic(a,b,c,d,level){
    const chord=length(a,d)
    const tolerance=.5*Math.max(chord,1)
    if(level===7||(Math.abs(cross(a,d,b))<=tolerance&&Math.abs(cross(a,d,c))<=tolerance&&
      length(a,b)+length(b,c)+length(c,d)-chord<=.5)){
      points.push(d)
      return
    }
    const ab=midpoint(a,b),bc=midpoint(b,c),cd=midpoint(c,d)
    const left=midpoint(ab,bc),right=midpoint(bc,cd),mid=midpoint(left,right)
    cubic(a,ab,left,mid,level+1)
    cubic(mid,right,cd,d,level+1)
  }
  while(i<tokens.length){
    const cmd=tokens[i++],a=points.at(-1)
    if((!a&&cmd==='M')||(a&&cmd==='L')){
      // Only actual L commands are editable. Sampled curve chords have
      // no offset even when the chord happens to be horizontal or vertical.
      if(cmd==='L')lineOffsets?.set(points.length-1,offsets[i-1])
      points.push(point())
      ctrl=null
    }else if(a&&(cmd==='C'||cmd==='S')){
      const b=cmd==='C'?point():ctrl?{x:2*a.x-ctrl.x,y:2*a.y-ctrl.y}:a
      ctrl=point()
      cubic(a,b,ctrl,point(),0)
    }else return null
    if(points.length>512||!Number.isFinite(points.at(-1).x+points.at(-1).y))return null
  }
  return points.length>1?points:null
}

// Insert the detour before the original L. Retain the exact destination,
// adjacent Béziers (including S control reflection), and both marker tangents.
export function insertDetour(d,{offset,points},toLocal=p=>p){
  if(d[offset]!=='L')throw Error('The connector changed before routing.')
  const commands=points.map(point=>{
    const {x,y}=toLocal(point)
    return `L${x},${y} `
  })
  return d.slice(0,offset)+commands.join('')+d.slice(offset)
}
function hits(a,b,box,pad){
  let from=0,to=1
  for(const axis of ['x','y']){
    const lo=box[axis]-pad,hi=box[axis]+box[axis==='x'?'width':'height']+pad
    const step=b[axis]-a[axis]
    if(!step){
      if(a[axis]<=lo||a[axis]>=hi)return false
      continue
    }
    const t=(lo-a[axis])/step,u=(hi-a[axis])/step
    from=Math.max(from,Math.min(t,u))
    to=Math.min(to,Math.max(t,u))
  }
  return from<to
}
const overlaps=(a,b,gap=0)=>a.x<b.x+b.width+gap&&a.x+a.width+gap>b.x&&a.y<b.y+b.height+gap&&a.y+a.height+gap>b.y
const touch=(parts,b,pad=4)=>parts.some(([s,t])=>hits(s,t,b,pad))
export function collisions(paths,labels,nodes){
  const issues=[]
  for(const [i,a] of labels.entries()){
    for(const b of labels.slice(i+1)){
      if(a.id!==b.id&&overlaps(a,b))
        issues.push({kind:'Overlapping labels',ids:[a.id,b.id]})
    }
    if(a.caption)for(const node of nodes)if(overlaps(a,node))
      issues.push({kind:'Caption over node',ids:[a.id,node.id]})
  }
  for(const [i,p] of paths.entries()){
    for(const box of labels){
      if(box.id===p.id&&p.masked)continue
      if(p.parts.some(([a,b])=>hits(a,b,box,4)))issues.push({kind:'Line near label',ids:[p.id,box.id]})
    }
    for(const box of nodes){
      if(p.src===box.id||p.dst===box.id)continue
      if(p.parts.some(([a,b])=>hits(a,b,box,0)))issues.push({kind:'Line through node',ids:[p.id,box.id]})
    }
    for(const q of paths.slice(i+1)){
      if(crossing(p.parts,q))
        issues.push({kind:'Crossing',ids:[p.id,q.id]})
      if(sharedLength(p.parts,q)>30)issues.push({kind:'Shared route',ids:[p.id,q.id]})
    }
  }
  return issues
}

// Keep a caption close to its own path. Prefer a clear, nearby location
// beside a segment, retaining the existing position if none fits.
export function placeCaptions(paths,labels,nodes,bounds){
  const moved=new Map(),placed=labels.slice()
  let budget=2400
  for(const path of [...paths].sort((a,b)=>a.id.localeCompare(b.id))){
    const index=placed.findIndex(l=>l.id===path.id&&l.caption)
    if(index<0)continue
    const box=placed[index],others=placed.filter(l=>l!==box)
    if(!others.some(l=>overlaps(l,box))&&!nodes.some(n=>overlaps(n,box))&&
      !paths.some(p=>(p!==path||!p.masked)&&touch(p.parts,box)))continue
    const {width,height}=box
    let best=Infinity,winner
    const longest=path.parts.slice().sort(([a,b],[c,d])=>length(c,d)-length(a,b)).slice(0,8)
    for(const [a,b] of longest){
      const span=length(a,b)
      if(!span)continue
      const nx=(a.y-b.y)/span,ny=(b.x-a.x)/span
      const offset=8+(Math.abs(nx)*width+Math.abs(ny)*height)/2
      for(const t of [.5,.3,.7,.15,.85])for(const side of [-1,1]){
        if(!budget)break
        budget--
        const x=a.x+(b.x-a.x)*t+side*offset*nx-width/2
        const y=a.y+(b.y-a.y)*t+side*offset*ny-height/2
        const score=Math.hypot(box.x-x,box.y-y)+Math.abs(t-.5)*12
        if(score>=best||x<bounds.x+4||y<bounds.y+4||
          x+width>bounds.x+bounds.width-4||y+height>bounds.y+bounds.height-4)continue
        const candidate={...box,x,y}
        if(nodes.some(n=>overlaps(n,candidate,4))||others.some(l=>overlaps(l,candidate,4))||
          paths.some(p=>touch(p.parts,candidate)))continue
        best=score
        winner=candidate
      }
    }
    if(winner){
      placed[index]=winner
      moved.set(path.id,{x:winner.x-box.x,y:winner.y-box.y})
    }
    if(!budget)break
  }
  return {moved,labels:placed}
}

// Try bounded orthogonal detours, retaining both port tips and their approach
// directions. Never detach an existing caption or introduce a new conflict.
export function improveRoutes(paths,labels,nodes,bounds,detours=new Map()){
  const routes=paths.slice(),changed=new Map()
  const inside=p=>p.x>=bounds.x+4&&p.x<=bounds.x+bounds.width-4&&p.y>=bounds.y+4&&p.y<=bounds.y+bounds.height-4
  let budget=600
  for(const original of [...paths].sort((a,b)=>a.id.localeCompare(b.id))){
    if(!budget)break
    if(original.src===original.dst)continue
    if(original.lineOffsets?!original.lineOffsets.size:original.curved||original.parts.length>12)continue
    const others=routes.filter(q=>q.id!==original.id)
    const obstacles=labels.filter(l=>l.id!==original.id)
    const own=labels.filter(l=>l.id===original.id)
    const conflicts=parts=>[
      nodes.filter(n=>n.id!==original.src&&n.id!==original.dst&&touch(parts,n,0)),
      obstacles.filter(l=>touch(parts,l)),
      others.filter(q=>crossing(parts,q)),
      others.filter(q=>sharedLength(parts,q)>30)
    ]
    const before=conflicts(original.parts)
    if(before.every(group=>!group.length))continue
    let best=before.map(group=>group.length),winner,detour
    for(const [i,[a,b]] of original.parts.entries()){
      if(original.lineOffsets&&!original.lineOffsets.has(i))continue
      const horizontal=a.y===b.y
      if(!horizontal&&a.x!==b.x)continue
      const along=horizontal?'x':'y',across=horizontal?'y':'x'
      if(Math.abs(a[along]-b[along])<48)continue
      const inset=14*Math.sign(b[along]-a[along])
      const start={x:a.x,y:a.y},end={x:b.x,y:b.y}
      start[along]+=inset
      end[along]-=inset
      for(const delta of [20,-20,36,-36,40,-40,80,-80,140,-140]){
        if(!budget)break
        budget--
        const p={...start,[across]:a[across]+delta},q={...end,[across]:b[across]+delta}
        if(!inside(p)||!inside(q))continue
        const bend=[[start,p],[p,q],[q,end]]
        if(nodes.some(n=>touch(bend,n,2)))continue
        const rest=original.parts.filter((_,j)=>j!==i)
        if(crossing(bend,{parts:rest.slice(0,i)})||crossing(bend,{parts:rest.slice(i)})||
          sharedLength(bend,{parts:rest})>0)continue
        const parts=[...original.parts.slice(0,i),[a,start],...bend,[end,b],...original.parts.slice(i+1)]
        if(own.some(l=>!touch(parts,l,12)||(!touch(original.parts,l)&&touch(parts,l))))continue
        const after=conflicts(parts)
        if(after.some((group,j)=>group.some(item=>!before[j].includes(item))))continue
        const score=after.map(group=>group.length)
        // Only trade geometry for a real reduction in conflicts. Among
        // equal improvements prefer less overlap, then the shortest detour.
        if(score.every((count,j)=>count===before[j].length))continue
        score.push(others.reduce((sum,path)=>sum+sharedLength(parts,path),0),Math.abs(delta))
        const first=score.findIndex((v,j)=>v!==best[j])
        if(first<0||score[first]>=best[first])continue
        winner={...original,parts}
        if(original.lineOffsets)detour={offset:original.lineOffsets.get(i),points:[start,p,q,end]}
        best=score
      }
    }
    if(winner){
      routes[routes.indexOf(original)]=winner
      changed.set(original.id,winner.parts)
      if(detour)detours.set(original.id,detour)
    }
  }
  return changed
}
