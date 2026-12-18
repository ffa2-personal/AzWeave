import test from 'node:test'
import assert from 'node:assert/strict'
import {collisions,improveRoutes,insertDetour,pathPoints,placeCaptions} from '../src/core/collisions.mjs'

const bounds={x:0,y:0,width:400,height:300}
function path(id,d){
  const lineOffsets=new Map(),points=pathPoints(d,lineOffsets)
  return {id,src:`${id}-from`,dst:`${id}-to`,lineOffsets,parts:points.slice(1).map((p,i)=>[points[i],p])}
}

test('a straight span between rounded corners detours without redrawing either curve',()=>{
  const d='M10 80 C10 100 25 100 40 100 L320 100 S350 100 350 120'
  const original=path('a',d),other=path('b','M180 70 L180 130')
  const edits=new Map()
  assert.deepEqual(collisions([original,other],[],[]),[{kind:'Crossing',ids:['a','b']}])
  const result=improveRoutes([original,other],[],[],bounds,edits)
  assert.deepEqual([...edits.keys()],['a'])
  const updated=insertDetour(d,edits.get('a'))
  assert.ok(updated.startsWith('M10 80 C10 100 25 100 40 100 '))
  assert.ok(updated.endsWith('L320 100 S350 100 350 120'))
  const routed=path('a',updated)
  assert.deepEqual(routed.parts,result.get('a'))
  assert.deepEqual(collisions([routed,other],[],[]),[])
})

test('a curve chord is never editable and an obstructed line stays visible',()=>{
  const curve=path('a','M10 100 C80 70 160 130 300 100')
  const label={id:'caption',x:140,y:90,width:20,height:20}
  const edits=new Map()
  assert.equal(improveRoutes([curve],[label],[],bounds,edits).size,0)
  const line=path('b','M10 100 L300 100')
  const wall={id:'wall',x:120,y:0,width:100,height:300}
  assert.equal(improveRoutes([line],[label],[wall],bounds,edits).size,0)
  assert.equal(edits.size,0)
  assert.deepEqual(collisions([line],[label],[wall]).map(i=>i.kind),['Line near label','Line through node'])
})

test('relative, shorthand and arc commands flatten to the drawn geometry',()=>{
  const absolute=pathPoints('M10 20 L50 20 L50 60 C50 80 70 80 90 80 S130 100 130 120')
  assert.deepEqual(pathPoints('m10 20 h40 v40 c0 20 20 20 40 20 s40 20 40 40'),absolute)
  assert.deepEqual(pathPoints('M10,20 50,20 50,60C50,80,70,80,90,80S130,100,130,120'),absolute)
  assert.deepEqual(pathPoints('M0 0 Q30 60 60 0 T120 0'),pathPoints('M0 0 C20 40 40 40 60 0 C80 -40 100 -40 120 0'))
  // A quarter circle of radius 50 about (0,50), clockwise on screen.
  const quarter=pathPoints('M0 0 A50 50 0 0 1 50 50')
  assert.deepEqual(quarter.at(-1),{x:50,y:50})
  assert.ok(quarter.length>4)
  for(const p of quarter)assert.ok(Math.abs(Math.hypot(p.x,p.y-50)-50)<1e-9)
  assert.ok(quarter.every(p=>p.x>=-1e-9&&p.y<=50+1e-9))
  // The large arc goes the long way round, and too-small radii scale up to fit.
  const long=pathPoints('M0 0 a50 50 0 1 1 50 50')
  assert.ok(Math.min(...long.map(p=>p.y))<-49&&Math.max(...long.map(p=>p.x))>99)
  const half=pathPoints('M0 0 A10 10 0 0 1 100 0')
  assert.ok(Math.abs(Math.min(...half.map(p=>p.y))+50)<.5)
  assert.deepEqual(pathPoints('M0 0 A0 10 0 0 1 100 0'),[{x:0,y:0},{x:100,y:0}])
  const offsets=new Map()
  pathPoints('M0 0 L10 0 20 0 l10 0 H50 L60 0',offsets)
  assert.deepEqual([...offsets],[[0,5],[4,26]])
  for(const d of ['M0 0 A50 50 0 01 50 50','L0 0 L5 5','M0 0 L5 5 M9 9 L1 1','M0 0 L5 5 Z','M0 0 L5','0 0 L5 5'])
    assert.equal(pathPoints(d),null,d)
})

test('an arc through a caption is reported and the caption moves clear of it',()=>{
  const arc=path('a','M20 150 A130 130 0 0 1 280 150')
  const line={...path('b','M20 250 L380 250'),masked:true}
  const caption={id:'b',caption:true,x:130,y:10,width:40,height:20}
  assert.deepEqual(collisions([arc,line],[caption],[]),[{kind:'Line near label',ids:['a','b']}])
  const edits=new Map()
  assert.equal(improveRoutes([arc,line],[caption],[],bounds,edits).size,0)
  assert.equal(edits.size,0)
  const placed=placeCaptions([arc,line],[caption],[],bounds)
  assert.deepEqual([...placed.moved.keys()],['b'])
  assert.deepEqual(collisions([arc,line],placed.labels,[]),[])
})

test('parallel, reverse and self-loop connections stay distinct and reproducible',()=>{
  const nodes=[{id:'a',x:0,y:80,width:60,height:60},{id:'b',x:300,y:80,width:60,height:60}]
  const edge=(id,src,dst,d)=>({...path(id,d),src,dst})
  const paths=[edge('(a -> b)[0]','a','b','M60 95 L300 95'),edge('(a -> b)[1]','a','b','M60 110 L300 110'),
    edge('(b -> a)[0]','b','a','M300 125 L60 125'),
    edge('(a -> a)[0]','a','a','M20 80 C20 40 40 40 40 80'),edge('(c -> d)[0]','c','d','M180 60 L180 160')]
  const kinds=collisions(paths,[],nodes).map(i=>`${i.kind}: ${i.ids.join(' / ')}`)
  assert.deepEqual(kinds,['(a -> b)[0]','(a -> b)[1]','(b -> a)[0]'].map(id=>`Crossing: ${id} / (c -> d)[0]`))
  assert.deepEqual(collisions([paths[0],{...paths[2],id:'reverse',parts:[[{x:300,y:95},{x:60,y:95}]]}],[],nodes),
    [{kind:'Shared route',ids:['(a -> b)[0]','reverse']}])
  const edits=new Map(),routes=improveRoutes(paths,[],nodes,bounds,edits)
  assert.ok(routes.size&&!routes.has('(a -> a)[0]'))
  const routed=paths.map(p=>routes.has(p.id)?{...p,parts:routes.get(p.id)}:p)
  // The middle line can't leave without crossing a neighbour, so it stays put.
  assert.deepEqual(collisions(routed,[],nodes),[{kind:'Crossing',ids:['(a -> b)[1]','(c -> d)[0]']}])
  for(const [i,p] of paths.entries()){
    assert.deepEqual(routed[i].parts[0][0],p.parts[0][0])
    assert.deepEqual(routed[i].parts.at(-1)[1],p.parts.at(-1)[1])
  }
  // Input order must not change the chosen geometry.
  const again=new Map(),reversed=improveRoutes([...paths].reverse(),[],[...nodes].reverse(),bounds,again)
  assert.deepEqual(reversed,routes)
  assert.deepEqual(again,edits)
})

test('a straight cubic detours as a line and carries its own caption past a title',()=>{
  const d='M 154 45 C 154 90.699997 154 171 154 208',edge={...path('e',d),src:'client',dst:'api',masked:true}
  assert.deepEqual([...edge.lineOffsets],[[0,9]])
  const title={id:'azure',x:90,y:150,width:128,height:30}
  const caption={id:'e',caption:true,x:104,y:80,width:100,height:20}
  const area={x:0,y:0,width:500,height:300}
  assert.deepEqual(collisions([edge],[title,caption],[]),[{kind:'Line near label',ids:['e','azure']}])
  const edits=new Map(),moved=new Map()
  const routes=improveRoutes([edge],[title,caption],[],area,edits,moved)
  const updated=insertDetour(d,edits.get('e'))
  assert.ok(updated.startsWith('M 154 45 L154,59 ')&&updated.endsWith('L154,194 L154,208'),updated)
  const routed={...path('e',updated),masked:true}
  assert.deepEqual(routed.parts,routes.get('e'))
  const shift=moved.get('e')
  assert.ok(shift.x&&!shift.y)
  assert.deepEqual(collisions([routed],[title,{...caption,x:caption.x+shift.x}],[]),[])
  // Between walls the caption sits beside the moved span; one too wide for
  // any seat keeps the line where it is.
  const walls=[{id:'left',x:0,y:0,width:60,height:300},{id:'right',x:230,y:0,width:270,height:300}]
  const beside=new Map()
  assert.equal(improveRoutes([edge],[title,caption],walls,area,new Map(),beside).size,1)
  assert.ok(beside.get('e').y)
  assert.equal(improveRoutes([edge],[title,{...caption,x:74,width:160}],walls,area).size,0)
  // A following S reflects the cubic's control point, so that cubic stays a curve.
  assert.equal(path('s','M0 0 C0 10 0 20 0 30 S10 60 20 60').lineOffsets.size,0)
  assert.throws(()=>insertDetour('M0 0 Q1 1 2 2',{offset:5,points:[]}),/changed before routing/)
})