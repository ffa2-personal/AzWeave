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
// Most connectors are nowhere near each other: compare extents before segments.
const extents=new WeakMap()
function extent(parts){
  let box=extents.get(parts)
  if(box)return box
  box={x0:Infinity,y0:Infinity,x1:-Infinity,y1:-Infinity}
  for(const part of parts)for(const {x,y} of part){
    if(x<box.x0)box.x0=x
    if(x>box.x1)box.x1=x
    if(y<box.y0)box.y0=y
    if(y>box.y1)box.y1=y
  }
  extents.set(parts,box)
  return box
}
function apart(parts,other){
  const a=extent(parts),b=extent(other)
  return a.x1<b.x0||b.x1<a.x0||a.y1<b.y0||b.y1<a.y0
}
const crossing=(parts,q)=>!apart(parts,q.parts)&&(parts.some(([a,b])=>q.parts.some(([c,d])=>intersects(a,b,c,d)))||
  vertexCrossing(parts,q.parts)||vertexCrossing(q.parts,parts))
// A crossing reads cleanly on two straight runs, not where either line turns.
// It turns if its heading 3 units before and after the crossing differ by
// over 30 degrees, which holds for a corner, sharp or rounded, and not for
// the sample points of a gentle curve.
function turnsAt(parts,index,p){
  function heading(step){
    let left=3,from=p
    for(let i=index;i>=0&&i<parts.length;i+=step){
      const [a,b]=parts[i],to=step>0?b:a,span=Math.hypot(to.x-from.x,to.y-from.y),whole=Math.hypot(b.x-a.x,b.y-a.y)
      if(whole&&(span>=left||!parts[i+step]))return {x:(b.x-a.x)/whole,y:(b.y-a.y)/whole}
      left-=span
      from=to
    }
  }
  const u=heading(-1),v=heading(1)
  return !!u&&!!v&&(u.x*v.x+u.y*v.y<0||Math.abs(u.x*v.y-u.y*v.x)>.5)
}
function crossingOnBend(parts,other){
  for(const [i,[a,b]] of parts.entries())for(const [j,[c,d]] of other.entries()){
    const ca=cross(c,d,a),cb=cross(c,d,b),ac=cross(a,b,c),ad=cross(a,b,d)
    if(ca*cb>0||ac*ad>0||ca===cb)continue
    const t=ca/(ca-cb),p={x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t}
    if(turnsAt(parts,i,p)||turnsAt(other,j,p))return true
  }
  return false
}
function sharedLength(parts,q){
  let total=0
  if(apart(parts,q.parts))return total
  for(const [a,b] of parts)for(const [c,d] of q.parts){
    if(cross(a,b,c)||cross(a,b,d))continue
    const k=Math.abs(a.x-b.x)>Math.abs(a.y-b.y)?'x':'y'
    total+=Math.max(0,Math.min(Math.max(a[k],b[k]),Math.max(c[k],d[k]))-
      Math.max(Math.min(a[k],b[k]),Math.min(c[k],d[k])))
  }
  return total
}
const numeric='[-+]?(?:\\d*\\.?\\d+)(?:e[+-]?\\d+)?'
const midpoint=(a,b)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2})
const length=(a,b)=>Math.hypot(b.x-a.x,b.y-a.y)

// D2 emits absolute M/L/C/S paths; other tools add relative, H/V, Q/T and A
// commands. Keep actual corner positions and flatten each curve independently
// so a short bend on a long path isn't skipped. One open subpath only.
export function pathPoints(d,lineOffsets){
  const tokens=[]
  const offsets=[]
  for(const match of d.matchAll(RegExp('[a-z]|'+numeric,'gi'))){
    if(tokens.length>=3600)return null
    tokens.push(match[0])
    offsets.push(match.index)
  }
  const points=[]
  let ctrl,quad,cmd,i=0
  const number=()=>Number(tokens[i++])
  const toward=(p,q)=>({x:p.x+(q.x-p.x)*2/3,y:p.y+(q.y-p.y)*2/3})
  // Endpoint to centre form (SVG 1.1 F.6.5), sampled within half a unit.
  function arc(a,rx,ry,rotation,large,sweep,b){
    rx=Math.abs(rx)
    ry=Math.abs(ry)
    if(!rx||!ry||(a.x===b.x&&a.y===b.y))return points.push(b)
    const phi=rotation*Math.PI/180,cos=Math.cos(phi),sin=Math.sin(phi)
    const dx=(a.x-b.x)/2,dy=(a.y-b.y)/2,x=cos*dx+sin*dy,y=cos*dy-sin*dx
    const grow=Math.sqrt(x*x/(rx*rx)+y*y/(ry*ry))
    if(grow>1){
      rx*=grow
      ry*=grow
    }
    const k=(large===sweep?-1:1)*Math.sqrt(Math.max(0,rx*rx*ry*ry/(rx*rx*y*y+ry*ry*x*x)-1))
    const cx=k*rx*y/ry,cy=-k*ry*x/rx
    const centre={x:cos*cx-sin*cy+(a.x+b.x)/2,y:sin*cx+cos*cy+(a.y+b.y)/2}
    const from=Math.atan2((y-cy)/ry,(x-cx)/rx)
    let turn=Math.atan2((-y-cy)/ry,(-x-cx)/rx)-from
    if(sweep&&turn<0)turn+=2*Math.PI
    else if(!sweep&&turn>0)turn-=2*Math.PI
    const step=2*Math.acos(Math.max(0,1-.5/Math.max(rx,ry)))
    const steps=Math.min(64,Math.max(2,Math.ceil(Math.abs(turn)/step)))
    for(let s=1;s<steps;s++){
      const t=from+turn*s/steps,px=rx*Math.cos(t),py=ry*Math.sin(t)
      points.push({x:cos*px-sin*py+centre.x,y:sin*px+cos*py+centre.y})
    }
    points.push(b)
  }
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
    // Coordinates without a letter repeat the command; after a move they are lines.
    const explicit=/^[a-z]$/i.test(tokens[i])
    if(explicit)cmd=tokens[i++]
    else if(cmd==='M'||cmd==='m')cmd=cmd==='M'?'L':'l'
    const a=points.at(-1),type=cmd?.toUpperCase(),relative=cmd!==type
    if(a?type==='M':type!=='M'||!explicit)return null
    const origin=relative&&a?a:{x:0,y:0}
    const point=()=>({x:origin.x+number(),y:origin.y+number()})
    const mirror=c=>c?{x:2*a.x-c.x,y:2*a.y-c.y}:a
    let nextCtrl,nextQuad
    if(type==='M')points.push(point())
    else if(type==='L'){
      // Only written, absolute L commands are editable. Sampled curve chords
      // have no offset even when the chord happens to be horizontal or vertical.
      if(explicit&&!relative)lineOffsets?.set(points.length-1,offsets[i-1])
      points.push(point())
    }else if(type==='H')points.push({x:origin.x+number(),y:a.y})
    else if(type==='V')points.push({x:a.x,y:origin.y+number()})
    else if(type==='C'||type==='S'){
      const at=offsets[i-1],b=type==='C'?point():mirror(ctrl),count=points.length
      nextCtrl=point()
      const end=point()
      cubic(a,b,nextCtrl,end,0)
      // A cubic drawn as a straight line can be rewritten as one, unless a
      // following S or bare coordinates depend on it staying a curve.
      if(type==='C'&&explicit&&!relative&&points.length===count+1&&!cross(a,end,b)&&!cross(a,end,nextCtrl)&&
        (i>=tokens.length||/^[a-rt-z]$/i.test(tokens[i])))lineOffsets?.set(count-1,at)
    }else if(type==='Q'||type==='T'){
      nextQuad=type==='Q'?point():mirror(quad)
      const end=point()
      cubic(a,toward(a,nextQuad),toward(end,nextQuad),end,0)
    }else if(type==='A'){
      const rx=number(),ry=number(),rotation=number(),large=tokens[i++],sweep=tokens[i++]
      // Compact flags such as "01" would be misread as one number.
      if(!/^[01]$/.test(large)||!/^[01]$/.test(sweep))return null
      arc(a,rx,ry,rotation,large==='1',sweep==='1',point())
    }else return null
    ctrl=nextCtrl
    quad=nextQuad
    if(points.length>512||!Number.isFinite(points.at(-1).x+points.at(-1).y))return null
  }
  return points.length>1?points:null
}

// Insert the detour before the original L. Retain the exact destination,
// adjacent Béziers (including S control reflection), and both marker tangents.
// A straight cubic becomes a line to its endpoint as written.
const straightCubic=RegExp(`^C(?:[\\s,]*${numeric}){4}[\\s,]*(${numeric})[\\s,]*(${numeric})`,'i')
export function insertDetour(d,{offset,points},toLocal=p=>p){
  const curve=d[offset]==='C'&&straightCubic.exec(d.slice(offset))
  if(d[offset]!=='L'&&!curve)throw Error('The connector changed before routing.')
  const commands=points.map(point=>{
    const {x,y}=toLocal(point)
    return `L${x},${y} `
  })
  return d.slice(0,offset)+commands.join('')+(curve?`L${curve[1]},${curve[2]}`+d.slice(offset+curve[0].length):d.slice(offset))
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
function touch(parts,b,pad=4){
  const e=extent(parts)
  return e.x1>b.x-pad&&e.x0<b.x+b.width+pad&&e.y1>b.y-pad&&e.y0<b.y+b.height+pad&&parts.some(([s,t])=>hits(s,t,b,pad))
}
// A plain crossing is information, not a conflict: the line stays readable.
export const isConflict=issue=>issue.kind!=='Crossing'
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
      if(touch(p.parts,box))issues.push({kind:'Line near label',ids:[p.id,box.id]})
    }
    for(const box of nodes){
      if(p.src===box.id||p.dst===box.id)continue
      if(touch(p.parts,box,0))issues.push({kind:'Line through node',ids:[p.id,box.id]})
    }
    for(const q of paths.slice(i+1)){
      if(crossing(p.parts,q))
        issues.push({kind:crossingOnBend(p.parts,q.parts)?'Crossing on bend':'Crossing',ids:[p.id,q.id]})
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
// A caption on the moved span travels with it; moved records that shift.
export function improveRoutes(paths,labels,nodes,bounds,detours=new Map(),moved=new Map()){
  const routes=paths.slice(),changed=new Map(),placed=labels.slice()
  const fits=b=>b.x>=bounds.x+4&&b.y>=bounds.y+4&&b.x+b.width<=bounds.x+bounds.width-4&&b.y+b.height<=bounds.y+bounds.height-4
  const inside=p=>p.x>=bounds.x+4&&p.x<=bounds.x+bounds.width-4&&p.y>=bounds.y+4&&p.y<=bounds.y+bounds.height-4
  let budget=600
  for(const original of [...paths].sort((a,b)=>a.id.localeCompare(b.id))){
    if(!budget)break
    if(original.src===original.dst)continue
    if(original.lineOffsets?!original.lineOffsets.size:original.curved||original.parts.length>12)continue
    const others=routes.filter(q=>q.id!==original.id)
    const obstacles=placed.filter(l=>l.id!==original.id)
    const own=placed.filter(l=>l.id===original.id)
    const conflicts=parts=>[
      nodes.filter(n=>n.id!==original.src&&n.id!==original.dst&&touch(parts,n,0)),
      obstacles.filter(l=>touch(parts,l)),
      others.filter(q=>crossing(parts,q)),
      others.filter(q=>sharedLength(parts,q)>30)
    ]
    const before=conflicts(original.parts)
    if(before.every(group=>!group.length))continue
    let best=before.map(group=>group.length),winner,detour,shift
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
      const riding=own.filter(l=>l.caption&&hits(start,end,l,0))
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
        const clear=(box,route)=>fits(box)&&!touch(route,box)&&!nodes.some(n=>overlaps(n,box,4))&&
          !obstacles.some(o=>overlaps(o,box,4))&&!others.some(r=>touch(r.parts,box))
        // Keep the caption on the moved span, or failing that right beside it.
        const carried=riding.map(l=>{
          const ride={...l,[across]:l[across]+delta}
          if(clear(ride,[bend[0],bend[2],...rest]))return ride
          const wide=horizontal?l.width:l.height,deep=horizontal?l.height:l.width
          for(const t of [.5,.3,.7])for(const side of [1,-1]){
            const box={...l,[along]:p[along]+(q[along]-p[along])*t-wide/2,[across]:p[across]+side*(8+deep/2)-deep/2}
            if(clear(box,parts))return box
          }
        })
        if(carried.includes(undefined))continue
        if(own.some(l=>!riding.includes(l)&&(!touch(parts,l,12)||(!touch(original.parts,l)&&touch(parts,l)))))continue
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
        shift=carried.length?{from:riding,to:carried,x:carried[0].x-riding[0].x,y:carried[0].y-riding[0].y}:null
        if(original.lineOffsets)detour={offset:original.lineOffsets.get(i),points:[start,p,q,end]}
        best=score
      }
    }
    if(winner){
      routes[routes.indexOf(original)]=winner
      changed.set(original.id,winner.parts)
      if(detour)detours.set(original.id,detour)
      if(shift){
        shift.from.forEach((l,j)=>placed[placed.indexOf(l)]=shift.to[j])
        moved.set(original.id,{x:shift.x,y:shift.y})
      }
    }
  }
  return changed
}
